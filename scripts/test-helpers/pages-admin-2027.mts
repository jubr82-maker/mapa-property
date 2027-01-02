// Programme lance par scripts/test-rendu-admin-2027.mts avec
// --conditions=react-server : rend CHAQUE page de l'admin 2027 comme le serveur
// de Next.js, avec la fausse base et des donnees inventees, et ecrit les flux
// dans le fichier recu en argument. Aucun reseau.
import { strict as assert } from "node:assert";
import { randomBytes, randomUUID } from "node:crypto";
import { existsSync, readdirSync, writeFileSync } from "node:fs";
import * as nodeModule from "node:module";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { createElement } from "react";
import { ADMIN, as, session } from "./fake-next";
import { installFakeSupabase } from "./fake-supabase";
import { installerPanneLecture } from "./panne-lecture";
import { rendreFlux, type Flux } from "./rendu-serveur";

const { registerHooks } = nodeModule as unknown as { registerHooks: (h: unknown) => void };
registerHooks({ resolve: (s: string, c: unknown, suite: (s: string, c: unknown) => unknown) => (s === "next/font/google" ? { url: pathToFileURL(join(import.meta.dirname, "stubs/next-font.cjs")).href, format: "commonjs", shortCircuit: true } : suite(s, c)) });

process.env.FIELD_ENCRYPTION_KEY = randomBytes(32).toString("base64");
const db = installFakeSupabase({});
const panne = installerPanneLecture();
db.rpc.security_journal_add = () => null;

const { COOKIE_ACTIF, COOKIE_THEME } = await import("../../lib/admin2027/themes");
const { supabaseService } = await import("../../lib/supabase-service");
const { enregistrerContact } = await import("../../lib/crm/contacts");
const { sealLead } = await import("../../lib/security/lead-crypto");
const R = await import("../../lib/crm/rendez-vous");
const G = await import("../../lib/proprietaire/gestion");
const { luxembourgInstant, luxembourgIsoDate } = await import("../../lib/datetime");
const pages = {
  layout: (await import("../../app/admin/layout")).default,
  briefing: (await import("../../app/admin/page")).default,
  agenda: (await import("../../app/admin/agenda/page")).default,
  biens: (await import("../../app/admin/properties/page")).default,
  bien: (await import("../../app/admin/properties/[id]/page")).default,
  suivi: (await import("../../app/admin/properties/[id]/suivi/page")).default,
  contacts: (await import("../../app/admin/contacts/page")).default,
  reglages: (await import("../../app/admin/settings/page")).default,
  apercu: (await import("../../app/admin/apercu-2027/page")).default,
  proprietaire: (await import("../../app/[locale]/espace-proprietaire/[jeton]/page")).default,
  faq: (await import("../../app/admin/faq/new/page")).default,
};

const svc = supabaseService();
const ID = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const J = 86_400_000;
const dans = (n: number) => new Date(Date.now() + n * J).toISOString();
const AUJOURDHUI = luxembourgIsoDate(new Date());
const CONTACT = { id: ID(500), reference: "C-2027-0500", nom: "Exemple 5", prenom: "Client", fusionne_dans: null };
const phrase = (n: number) => `<p>${Array.from({ length: n }, () => "exemple").join(" ")}</p>`;
const maison = (n: number, x: Record<string, unknown> = {}) => ({
  id: ID(n), slug: `maison-exemple-${n}`, reference: `B-2027-00${n}`, transaction: "sale", property_type: "maison", country: "LU", city: "Mamer", city_commune: "Mamer", price: 900000, price_on_demand: false,
  surface: 150, living_surface: 150, usable_surface: null, land_surface: null, bedrooms: 3, energy: "B", video_url: null, title_fr: `Maison Exemple ${n}`, title_en: "Example house", title_de: "Beispielhaus",
  description_fr: phrase(150), description_en: phrase(20), description_de: "", is_published: true, created_at: `2027-01-0${n}T08:00:00Z`, archived_at: null, status_banner: null, status: "published", listing_data: null, video_attribution: null,
  property_images: Array.from({ length: 4 }, (_, i) => ({ id: ID(800 + n * 10 + i), url: `https://exemple.supabase.co/p${i}.jpg`, sort: i, alt_fr: "Salon", alt_en: null, alt_de: null })), ...x,
});
const heure = (h: string) => luxembourgInstant(AUJOURDHUI, h).toISOString();
/** Un rendez-vous de chaque sorte, puis un de chaque etat, tous aujourd'hui. */
const rendezVous = () => {
  const rdv = (n: number, type: string, etat: string, h: string, h2: string) => ({ id: ID(n), type, etat, debut: heure(h), fin: heure(h2), lieu: null, note: null, contact_id: ID(500), property_id: ID(1), affaire_id: null, estimation_id: n % 2 ? ID(40) : null, contact: CONTACT, bien: { id: ID(1), reference: "B-2027-001", title_fr: "Maison Exemple 1" }, affaire: n % 2 ? { reference: "A-2027-0001" } : null });
  return [
    ...R.TYPES_RDV.map((type, i) => rdv(100 + i, type, "prevu", `${String(8 + i).padStart(2, "0")}:00`, `${String(8 + i).padStart(2, "0")}:${i % 2 ? "30" : "45"}`)),
    rdv(120, "visite_acquereur", "prevu", "17:00", "18:30"), rdv(121, "appel", "prevu", "19:00", "20:00"),
    ...R.ETATS_RDV.map((etat, i) => rdv(130 + i, "visite_estimation", etat, "20:00", "21:00")),
  ];
};

let numero = 0;
db.defauts.crm_contacts = () => ({ reference: `C-2027-${String(++numero).padStart(4, "0")}`, cree_le: new Date().toISOString(), fusionne_dans: null });
db.defauts.liens_proprietaires = () => ({ revoque_le: null, derniere_ouverture_le: null });
async function remplir() {
  for (const k of Object.keys(db.tables)) delete db.tables[k];
  db.missing.clear();
  panne.tables.clear();
  session.cookies.clear();
  session.cookies.set(COOKIE_ACTIF, { value: "1" });
  numero = 0;
  as("admin");
  for (const [i, x] of [{ roles: ["acheteur", "vendeur"], projet: "achat", types_bien: ["maison"], communes: ["Mamer"], budget_max: 950000, prochaine_action: "Rappeler", prochaine_action_le: dans(-1) }, { roles: ["locataire"], projet: "location" }, { roles: ["bailleur"], projet: "location" }].entries()) {
    const r = await enregistrerContact(svc, "test", { type_contact: "personne_physique", nom: `Exemple ${i + 1}`, prenom: "Client", telephone: `+352 000 000 00${i + 1}`, email: `exemple${i + 1}@domaine-test.lu`, langue: "fr", ...x } as never);
    assert.ok(r.ok, JSON.stringify(r));
    db.tables.crm_contacts.at(-1)!.id = randomUUID();
  }
  db.tables.crm_contacts.push({ ...CONTACT, type_contact: "personne_physique", roles: [], langue: "fr", cree_le: dans(-3) });
  db.tables.crm_historique = [{ id: ID(10), contact_id: db.tables.crm_contacts[0].id, le: dans(-9), type_echange: "appel" }];
  db.tables.properties = [maison(1), maison(2, { transaction: "rent", price: 2000 }), maison(3, { status_banner: "sold", is_published: false })];
  db.tables.property_views = [dans(-2), dans(-40)].map((viewed_at) => ({ property_id: ID(1), viewed_at }));
  db.tables.rendez_vous = rendezVous();
  db.tables.leads = [sealLead({ id: ID(50), created_at: dans(-1), type: "contact", workflow_status: null, first_name: "Client", last_name: "Exemple 9", phone: "+352 000 000 009", email: "exemple9@domaine-test.lu", property_ref: "maison-exemple-1" })];
  const demande = (n: number, x: object) => ({ id: ID(n), status: "new", locale: "fr", created_at: dans(-1), contact_name: `Client Exemple ${n}`, contact_email: `exemple${n}@domaine-test.lu`, contact_phone: `+352 000 000 0${n}`, consent: true, inputs: { type: "maison", commune: "Mamer", livingSurface: 150, delaiVente: "3_mois" }, ...x });
  db.tables.estimation_requests = [demande(40, {}), demande(41, { created_at: dans(-20), status: "avis_sent" })];
  db.tables.estimation_envois = [{ id: 1, estimation_id: ID(41), genre: "avis", etat: "envoye", le: dans(-8) }];
}

type Cas = { nom: string; page: unknown; props: Record<string, unknown>; langue: "fr" | "en" | "de"; attendu: string[]; /** Avec le menu et le fond du nouvel admin. */ coque: boolean; public?: boolean };
const sortie: (Flux & Omit<Cas, "page" | "props">)[] = [];
async function cas(nom: string, page: unknown, props: Record<string, unknown>, attendu: string[], o: { langue?: "fr" | "en" | "de"; coque?: boolean; public?: boolean } = {}) {
  const langue = o.langue ?? "fr";
  const pose = { ...(props.params ? { params: Promise.resolve(props.params) } : {}), searchParams: Promise.resolve(props.sp ?? {}) };
  const f = o.coque ? await rendreFlux(pages.layout, { children: createElement(page as never, pose) }, langue) : await rendreFlux(page, pose, langue);
  sortie.push({ nom, langue, attendu, coque: Boolean(o.coque), public: o.public, ...f });
}

await remplir();
const LANGUES = ["fr", "en", "de"] as const;
await cas("Briefing", pages.briefing, {}, ['data-bloc="', "Client Exemple 5"], { coque: true });
await cas("Agenda, jour", pages.agenda, { sp: { date: AUJOURDHUI } }, ['data-bloc="agenda"', 'data-rdv="fait"', 'data-bloc="a-replacer"', 'data-bloc="annules"', "Client Exemple 5"], { coque: true });
for (const langue of LANGUES) {
  await cas(`Agenda, jour (${langue})`, pages.agenda, { sp: { date: AUJOURDHUI } }, ['data-bloc="agenda"', 'data-rdv="prevu"'], { langue });
  await cas(`Agenda, semaine (${langue})`, pages.agenda, { sp: { date: AUJOURDHUI, vue: "semaine" } }, ['data-bloc="agenda"', 'data-rdv="prevu"'], { langue });
  await cas(`Nouveau rendez-vous (${langue})`, pages.agenda, { sp: { nouveau: "1", contact: "C-2027-0500", bien: ID(1) } }, ["a27-formulaire", "<textarea", 'type="time"'], { langue });
}
for (const r of db.tables.rendez_vous) await cas(`Modifier un rendez-vous : ${r.type}, ${r.etat}`, pages.agenda, { sp: { rdv: String(r.id) } }, ["a27-formulaire", 'name="etat"', `<option value="${r.type}" selected=""`], {});
await cas("Agenda d'un autre jour, vide", pages.agenda, { sp: { date: "2026-03-29" } }, ['data-bloc="agenda"']);
await cas("Agenda, rendez-vous introuvable", pages.agenda, { sp: { rdv: ID(999) } }, ['role="status"']);
await cas("Biens", pages.biens, {}, ['data-bien="', "Maison Exemple 1"], { coque: true });
await cas("Fiche d'un bien", pages.bien, { params: { id: ID(1) } }, ["Maison Exemple 1", 'data-rendez-vous-fiche="ok"'], { coque: true });
await cas("Suivi d'un bien", pages.suivi, { params: { id: ID(1) } }, ['data-bloc="qualite"', 'data-bloc="proprietaire"', 'data-rendez-vous-fiche="ok"'], { coque: true });
await cas("Suivi d'un bien loue", pages.suivi, { params: { id: ID(2) } }, ['data-bloc="qualite"']);
await cas("Contacts", pages.contacts, {}, ['data-contact="C-2027-0001"', "<aside"], { coque: true });
await cas("Contacts, filtre location", pages.contacts, { sp: { projet: "location" } }, ['data-contact="C-2027-0002"']);
await cas("Réglages", pages.reglages, {}, ['id="a27-reglages"'], { coque: true });
await cas("Aperçu", pages.apercu, {}, ['data-bloc="'], { coque: true });
await cas("Nouvelle question fréquente", pages.faq, { sp: {} }, ["<textarea"], { coque: true });

// Toutes les autres pages sans numero dans l'adresse : les anciens ecrans,
// affiches dans le nouvel admin avec son menu, ses fonds et ses regles. La
// liste est lue dans app/admin : une page ajoutee demain y entre seule.
const admin = join(import.meta.dirname, "../../app/admin");
const DEJA_VUES = ["", "agenda", "properties", "contacts", "settings", "apercu-2027", "faq/new"];
/** Ecrans de connexion : hors de l'admin, sans menu ni theme. */
const CONNEXION = ["login", "mfa", "forgot-password", "reset-password"];
const dossiers = (d: string): string[] => [...(existsSync(join(admin, d, "page.tsx")) ? [d] : []), ...readdirSync(join(admin, d), { withFileTypes: true }).filter((x) => x.isDirectory() && !/^[_[]/.test(x.name)).flatMap((x) => dossiers(d ? `${d}/${x.name}` : x.name))];
// Une ligne par etat dans chaque liste : sans lignes, ni tableau ni pastille a mesurer.
const { WORKFLOW_STATUSES } = await import("../../components/admin/WorkflowBadge");
const { OFFMARKET_STATUSES, REQUEST_STATUSES } = await import("../../lib/admin/offmarket");
const { STATUTS_AFFAIRE } = await import("../../lib/conformite/listes");
const { SEARCH_STATUSES } =await import("../../lib/searches/search");
const personne = (n: number) => ({ first_name: "Client", last_name: `Exemple ${n}`, phone: `+352 000 000 ${n}`, email: `exemple${n}@domaine-test.lu` });
const parEtat = (n: number, type: string) => WORKFLOW_STATUSES.map((workflow_status, i) => sealLead({ id: ID(n + i), created_at: dans(-i), type, workflow_status, next_follow_up: i % 2 ? luxembourgIsoDate(new Date(Date.now() - J)) : null, workflow_history: [{ at: dans(-1), from: "new", to: workflow_status }], ...personne(n + i), message: "Message exemple", source: i % 2 ? "chatbot" : "site", country: "LU", city: "Mamer", status: "new", property_ref: null }));
db.tables.leads.push(...parEtat(1100, "contact"), ...parEtat(1200, "waitlist"), ...parEtat(1300, "estimation"));
db.tables.arcova_waitlist = WORKFLOW_STATUSES.map((workflow_status, i) => ({ id: ID(1400 + i), created_at: dans(-i), ...personne(1400 + i), company: "Societe Exemple", role: "agent", message: "Message exemple", status: "new", notes: null, workflow_status, next_follow_up: null }));
db.tables.properties_offmarket = OFFMARKET_STATUSES.map((status, i) => ({ id: ID(1500 + i), reference: `OM-EXEMPLE-${i}`, title: "Bien exemple", status, is_published: status === "published", property_type: "maison", transaction: "sale", country: "LU", city_label: "Mamer", price_mode: "exact", price_estimate: 900000, price_display: "900000", surface_habitable: 150, chambres: 3, classe_energetique: "B", views_count: 3, requests_count: 2, created_at: dans(-i), updated_at: dans(-i) }));
db.tables.offmarket_requests = [...REQUEST_STATUSES.map((status, i) => ({ status, workflow_status: WORKFLOW_STATUSES[i % WORKFLOW_STATUSES.length] })), ...WORKFLOW_STATUSES.map((workflow_status) => ({ status: "pending", workflow_status }))].map((x, i) => ({ id: ID(1600 + i), created_at: dans(-i), property_id: ID(1500), prenom: "Client", nom: `Exemple ${1600 + i}`, email: `exemple${1600 + i}@domaine-test.lu`, telephone: null, next_follow_up: null, properties_offmarket: { id: ID(1500), reference: "OM-EXEMPLE-0", title: "Bien exemple" }, ...x }));
db.tables.mandats = ["actif", "vendu", "loue", "expire", "resilie"].map((status, i) => ({ id: ID(1700 + i), created_at: dans(-i), client_name: `Client Exemple ${1700 + i}`, client_email: `exemple${1700 + i}@domaine-test.lu`, client_phone: null, client_city: "Mamer", client_country: "LU", type_transaction: i % 2 ? "recherche" : "vente", status, workflow_status: WORKFLOW_STATUSES[i % WORKFLOW_STATUSES.length], workflow_history: [], zones: ["Mamer"], property_type: "maison", budget_max: 900000 }));
db.tables.reviews = [5, 3].map((rating, i) => ({ id: ID(1800 + i), name: `Client Exemple ${1800 + i}`, rating, review_date: "2026-11-02", comment: "Avis exemple", comment_en: null, comment_de: null, source_lang: "fr", is_published: !i, reviewed_at: i ? null : dans(-1) }));
db.tables.blog_posts = [true, false].map((is_published, i) => ({ id: ID(1810 + i), slug: `article-exemple-${i}`, title_fr: "Article exemple", primary_tag: "conseils", is_published, published_at: "2026-11-02", cover_image: null }));
db.tables.faqs = [true, false].map((published, i) => ({ id: ID(1820 + i), page_key: "vendre", question_fr: "Question exemple ?", answer_fr: "Reponse exemple.", question_en: null, question_de: null, position: i + 1, published, created_at: dans(-i) }));
db.tables.property_searches = SEARCH_STATUSES.map((status, i) => ({ id: ID(1830 + i), reference: `R-EXEMPLE-${i}`, status, property_type: "maison", communes: ["Mamer"], consent_anonymous: i % 2 === 0, updated_at: dans(-i) }));
db.tables.documents = [true, false].map((is_public, i) => ({ id: ID(1840 + i), title: "Document exemple", category: "modele", file_url: "https://exemple.supabase.co/d.pdf", is_public, created_at: dans(-i) }));
db.tables.elena_unanswered = [null, dans(-1)].map((handled_at, i) => ({ id: ID(1850 + i), question_masked: "Question exemple ?", locale: "fr", reason: "no_match", created_at: dans(-i), handled_at }));
db.tables.crm_affaires = STATUTS_AFFAIRE.map(({ code: statut }, i) => ({ id: ID(1860 + i), reference: `A-2027-000${i + 1}`, type_affaire: i % 2 ? "location" : "vente", prix: 500000, statut, cree_le: dans(-i), property_id: ID(1), properties: { reference: "B-2027-001", title_fr: "Maison Exemple 1", city: "Mamer" }, date_compromis_prevue: luxembourgIsoDate(new Date(Date.now() - J)), crm_parties: [] }));

// Conformite : un acquereur a risque eleve qui agit pour autrui, un vendeur a
// risque faible, une societe ; registres, alertes internes, ventes, e-mails.
const { ouvrir, sceller, estTableChiffree } = await import("../../lib/conformite/chiffrement");
const L = await import("../../lib/conformite/listes");
const { REGISTRES, SLUGS_REGISTRES } = await import("../../lib/conformite/ecrans/espace");
const { CODES_QUESTIONS } = await import("../../lib/conformite/parcours/questions");
type Ligne = Record<string, unknown>;
const jourIso = (n: number) => luxembourgIsoDate(new Date(Date.now() + n * J));
db.tables.conformite_reglages = [{ id: 1, responsable_email: ADMIN.email, responsable_nom: "Responsable Exemple", suppleant_email: null, suppleant_nom: "Suppleant Exemple", goaml_acces_le: "2026-06-01", seuil_ressemblance: 0.85 }];
const societe = await enregistrerContact(svc, "test", { type_contact: "societe", nom: "Societe Exemple", telephone: "+352 000 000 008", email: "exemple8@domaine-test.lu", langue: "fr", roles: ["vendeur"] } as never);
assert.ok(societe.ok, JSON.stringify(societe));
const personneMorale = db.tables.crm_contacts.at(-1)!;
personneMorale.id = ID(508);
const clients = [db.tables.crm_contacts[0], db.tables.crm_contacts[1], personneMorale];
const AFFAIRE = { id: ID(1900), property_id: ID(1), reference: "A-2027-0900", type_affaire: "vente", prix: 500000, statut: "en_cours", cree_le: dans(-9), date_compromis_prevue: jourIso(10), date_acte_prevue: jourIso(60), compromis_etat: null, date_acte: null, notaire: null, fin_relation: null, properties: { id: ID(1), reference: "B-2027-001", title_fr: "Maison Exemple 1", city: "Mamer" } };
const parties = clients.map((contact, i) => {
  const eleve = i === 0;
  const filtrages = L.SOURCES_FILTRAGE.map(({ code: source }, k) => ({ id: ID(1950 + i * 10 + k), dossier_id: ID(1920 + i), contact_id: contact.id, source, fait_le: dans(-1 - i * 200), resultat: eleve && k === 0 ? "a_examiner" : eleve && k === 1 ? "confirmee" : "aucune_correspondance", version_liste: "v1", revue: null, revue_le: null }));
  const pieces = L.TYPES_PIECE.map(({ code: type_piece }, k) => ({ id: ID(2000 + i * 100 + k), dossier_id: ID(1920 + i), type_piece, statut: L.STATUTS_PIECE[k % L.STATUTS_PIECE.length].code, bloquante: k % 2 === 0, date_reception: k % 3 ? null : jourIso(-3), fichier_chemin: null, cree_le: dans(-3) }));
  const dossier: Ligne = {
    id: ID(1920 + i), reference: `KYC-2027-000${i + 1}`, partie_id: ID(1910 + i), cree_le: dans(-5), niveau_risque: eleve ? "eleve" : i === 1 ? "faible" : null, niveau_risque_mode: eleve || i === 1 ? "auto" : null, pour_autrui: eleve, mode_rencontre: eleve ? "a_distance" : "en_personne",
    decision: i === 1 ? "accepter" : null, valide_le: i === 1 ? dans(-2) : null, piece_expiration: eleve ? jourIso(5) : null, piece_vue_original_le: null, prochaine_revue: jourIso(i ? 200 : -5), fin_conservation: null, ppe_preuve_chemin: null, ppe_controle_fait: !eleve, etat_e_origine_fonds: eleve ? "a_faire" : "sans_objet", vr_accord_gerant: false,
  };
  db.tables.kyc_pieces = [...(db.tables.kyc_pieces ?? []), ...pieces];
  db.tables.kyc_filtrages = [...(db.tables.kyc_filtrages ?? []), ...filtrages];
  const role = eleve ? "acquereur" : "vendeur";
  return { id: ID(1910 + i), role, avec_pret: eleve, affaire_id: AFFAIRE.id, contact_id: contact.id, societe_representee_id: null, societe: null, contact, crm_affaires: AFFAIRE, kyc_dossiers: { ...dossier, kyc_pieces: pieces, kyc_filtrages: filtrages } };
});
db.tables.crm_parties = parties;
db.tables.kyc_dossiers = parties.map((p) => ({ ...p.kyc_dossiers, crm_parties: { role: p.role, contact: p.contact, crm_affaires: AFFAIRE } }));
db.tables.crm_affaires.push({ ...AFFAIRE, crm_parties: parties });
db.tables.kyc_alertes = L.DECISIONS_ALERTE.map(({ code: decision }, i) => sceller("kyc_alertes", { id: ID(2400 + i), reference: `AL-2027-00${i + 1}`, statut: i ? "close" : "ouverte", cloture_le: i ? jourIso(-1) : null, decision, signale_le: dans(-i - 1), signale_par: ADMIN.email, dossier_id: ID(1920), affaire_id: AFFAIRE.id, personnes_concernees: [clients[0].id], operation_suspendue: i === 0, echeance_operation: jourIso(3), declaration_goaml_le: i === 1 ? jourIso(-1) : null, reference_goaml: null, faits: "Faits inventes", operation_montant: "500000", motifs: i ? "Motif invente" : null }));
for (const slug of SLUGS_REGISTRES) {
  const def = REGISTRES[slug];
  const valeurDe = (c: (typeof def.champs)[number], i: number) => (c.type === "date" ? jourIso(-i) : c.type === "nombre" || c.type === "entier" ? Math.max(2, c.min ?? 0) : c.type === "booleen" ? i === 0 : c.type === "references" ? ["C-2027-0001"] : c.type === "liste" ? c.liste![i % c.liste!.length] : "Texte exemple");
  db.tables[def.table] = [0, 1, 2].map((i) => {
    const brute: Ligne = { id: ID(2500 + SLUGS_REGISTRES.indexOf(slug) * 10 + i), ...Object.fromEntries(def.champs.filter((c) => c.type !== "affaire").map((c) => [c.nom, valeurDe(c, i)])), ...(slug === "reprise-dossiers" ? { crm_affaires: { reference: "A-2027-0900" } } : {}) };
    return estTableChiffree(def.table) ? sceller(def.table, brute) : brute;
  });
}
assert.ok(ouvrir("kyc_alertes", db.tables.kyc_alertes[0]).faits === "Faits inventes");
db.tables.mapa_historical_sales = ["pourcentage", "montant_fixe", null].map((commission_mode, i) => ({ id: ID(2600 + i), property_type: "maison", surface_habitable: 150, surface_terrain: 300, chambres: 3, classe_energie: "B", annee_construction: 2000, etat: "bon", adresse: "1 Rue Exemple", commune: "Mamer", prix_vente: 500000, date_acte: jourIso(i === 2 ? 20 : -30), agent: "julien", notes: "Note exemple", commission_mode, commission_taux: i ? null : 3, commission_ht: i === 2 ? null : 15000, tva_taux: 17, created_at: dans(-30) }));
db.tables.securite_alertes = ["leak_detected", "export_unusual", "mass_access", "login_burst", "new_device", "trap_touched", "ai_blocked", "backup_failed", "daily_missing", "essai"].map((type, i) => ({ id: ID(2700 + i), type, ouverte_le: dans(-i), derniere_le: dans(-i), occurrences: 2, notifications: 1, relais_mode: null, vu_le: i % 2 ? dans(-1) : null, vu_par: i % 2 ? ADMIN.email : null, resolu_le: i % 3 === 1 ? dans(-1) : null, resolu_par: i % 3 === 1 ? ADMIN.email : null, note: i % 3 === 1 ? "Note exemple" : null }));
db.tables.email_reglages = [{ id: 1 }];
db.tables.email_envois = ["brouillon", "brouillon", "en_cours", "termine"].map((statut, i) => ({ id: ID(2800 + i), modele: "selection", origine: "manuel", bien_ids: [ID(1)], statut, cree_le: dans(-i), cree_par: ADMIN.email, test_le: i > 1 ? dans(-1) : null, fete_cle: null, termine_le: i === 3 ? dans(-1) : null }));
db.tables.email_envoi_destinataires = [1, 2, 3].flatMap((n) => ["a_envoyer", "envoye", "ecarte", "echec"].map((etat, i) => ({ id: 2900 + n * 10 + i, envoi_id: ID(2800 + n), contact_id: db.tables.crm_contacts[i].id, langue: "fr", etat, raison: etat === "ecarte" ? "sans_accord" : null, envoye_le: etat === "envoye" ? dans(-1) : null, choix: etat === "envoye" ? "oui" : null, echec_code: etat === "echec" ? "smtp" : null, version: "general" })));

/** Anciennes adresses : la page renvoie vers une autre, rien a afficher. */
const RENVOIS: Record<string, string> = { analytics: "/admin/trafic", performance: "/admin/sante", visiteurs: "/admin/activite" };
for (const [d, vers] of Object.entries(RENVOIS)) {
  const r = await rendreFlux((await import(pathToFileURL(join(admin, d, "page.tsx")).href)).default, { params: Promise.resolve({}), searchParams: Promise.resolve({}) });
  assert.ok(r.erreurs.length === 1 && r.erreurs[0].startsWith(`NEXT_REDIRECT;`) && r.erreurs[0].includes(vers), `${d} : ${r.erreurs}`);
}
/** Pages avec un numero dans l'adresse, pour lesquelles la fausse base a une ligne ; et pages qui attendent un choix. */
const AVEC_CHOIX: [string, { params?: object; sp?: object }][] = [
  ["leads/[id]", { params: { id: ID(50) } }], ["estimations/[id]", { params: { id: ID(40) } }], ["estimations/[id]", { params: { id: ID(41) } }], ["contacts/[ref]", { params: { ref: "C-2027-0500" } }], ["contacts/[ref]/modifier", { params: { ref: "C-2027-0001" } }],
  ["rendez-vous-vendeur", { sp: { estimation: ID(40) } }], ["properties/[id]/espace-vendeur", { params: { id: ID(1) } }], ["reglages-prix", { sp: { partie: "criteres" } }], ["reglages-prix", { sp: { partie: "visite" } }], ["reglages-prix", { sp: { partie: "import" } }], ["reglages-prix", { sp: { partie: "historique" } }],
  ["pages-villes/[slug]", { params: { slug: "mamer" } }],
  ["liste-attente/[id]", { params: { id: ID(1200) } }], ["arcova/[id]", { params: { id: ID(1400) } }], ["mandats/[id]", { params: { id: ID(1700) } }], ["offmarket/[id]/edit", { params: { id: ID(1500) } }], ["offmarket/[id]/requests", { params: { id: ID(1500) } }], ["offmarket/requests/[id]", { params: { id: ID(1600) } }],
  ["reviews/[id]/edit", { params: { id: ID(1800) } }], ["blog/[id]/edit", { params: { id: ID(1810) } }], ["faq/[id]", { params: { id: ID(1820) } }], ["affaires/[ref]", { params: { ref: "A-2027-0001" } }], ["affaires/[ref]/partie", { params: { ref: "A-2027-0001" } }], ["affaires/[ref]/envoi", { params: { ref: "A-2027-0001" } }], ["recherches/[id]", { params: { id: ID(1830) } }],
];
const simples = dossiers("").filter((x) => ![...DEJA_VUES, ...CONNEXION, ...Object.keys(RENVOIS), "rendez-vous-vendeur"].includes(x)).map((d): [string, { params?: object; sp?: object }] => [d, {}]);
async function pageDe(d: string) {
  let Page = (await import(pathToFileURL(join(admin, d, "page.tsx")).href)).default as (p: object) => unknown;
  // Mises en page de la rubrique, de la plus proche a la plus haute.
  for (let p = d; p; p = p.includes("/") ? p.slice(0, p.lastIndexOf("/")) : "") {
    if (!existsSync(join(admin, p, "layout.tsx"))) continue;
    const Cadre = (await import(pathToFileURL(join(admin, p, "layout.tsx")).href)).default as never;
    const Dedans = Page;
    Page = (x) => createElement(Cadre, null, createElement(Dedans as never, x));
  }
  return Page;
}
for (const [d, choix] of [...simples, ...AVEC_CHOIX]) {
  const Page = await pageDe(d);
  await cas(`/admin/${d}${choix.sp ? `, ${Object.values(choix.sp)[0]}` : ""}${choix.params && Object.values(choix.params)[0] === ID(41) ? ", avis envoyé" : ""}`, Page, choix, [], { coque: d === "reviews" }); // Avis : sa liste lit les compteurs du menu.
}

// Pages de travail avec un numero : conformite, alertes, registres, e-mails, ventes, securite, rubriques.
const { RUBRIQUES } = await import("../../components/admin/admin-rubriques");
const REFS = ["KYC-2027-0001", "KYC-2027-0002", "KYC-2027-0003"];
const contactsKyc = clients.map((c) => String(c.reference));
const NUMEROTEES: [string, object, string[]][] = [
  ...REFS.map((ref): [string, object, string[]] => ["conformite/dossiers/[ref]", { ref }, [ref, "k-"]]),
  ...REFS.map((ref): [string, object, string[]] => ["conformite/dossiers/[ref]/parcours/recap", { ref }, [ref]]),
  ...contactsKyc.flatMap((ref) => ["client", "controles", "documents", "decision"].map((etape): [string, object, string[]] => ["contacts/[ref]/kyc/[etape]", { ref, etape }, [ref]])),
  ...["AL-2027-001", "AL-2027-002", "AL-2027-003"].map((ref): [string, object, string[]] => ["conformite/alertes/[ref]", { ref }, [ref, "<textarea"]]),
  ...SLUGS_REGISTRES.map((registre): [string, object, string[]] => ["conformite/registres/[registre]", { registre }, ["Texte exemple"]]),
  ...db.tables.securite_alertes.map((a): [string, object, string[]] => ["alertes-securite/[id]", { id: a.id }, ["ks-liste"]]),
  ...db.tables.mapa_historical_sales.map((v): [string, object, string[]] => ["ventes-realisees/[id]/edit", { id: v.id }, ["1 Rue Exemple"]]),
  ...db.tables.email_envois.filter((e) => String(e.id).startsWith("00000000-")).map((e): [string, object, string[]] => ["emails/envoi/[id]", { id: e.id }, ["k-section"]]),
  ...["selection", "piece-manquante"].map((id): [string, object, string[]] => ["emails/modeles/[id]/[langue]", { id, langue: "fr" }, ["ke-versions"]]),
  ...RUBRIQUES.map((r): [string, object, string[]] => ["rubrique/[nom]", { nom: r.slug }, ["ka-liste"]]),
  ["reseaux/quiz/[id]", { id: "nouveau" }, ["kn-page", "<textarea"]],
];
for (const [d, params, attendu] of NUMEROTEES) await cas(`/admin/${d} (${Object.values(params).join(", ")})`, await pageDe(d), { params }, attendu);
// Une question du parcours par ecran ; une question sans objet pour ce client renvoie a la suivante.
const questionsVues = new Set<string>();
for (const ref of REFS)
  for (const question of CODES_QUESTIONS) {
    if (questionsVues.has(question)) continue;
    await cas(`/admin/conformite/dossiers/[ref]/parcours/[question] (${ref}, ${question})`, await pageDe("conformite/dossiers/[ref]/parcours/[question]"), { params: { ref, question } }, [ref]);
    if (sortie.at(-1)!.erreurs[0]?.startsWith("NEXT_REDIRECT;")) sortie.pop();
    else questionsVues.add(question);
  }
assert.deepEqual(CODES_QUESTIONS.filter((q) => !questionsVues.has(q)), [], "questions du parcours jamais affichees");
// Publications et quiz : les liens de leurs propres listes.
for (const [liste, motif, d, cle] of [["reseaux", /\/admin\/reseaux\/(?!quiz"|semaine")([\w-]+)"/g, "reseaux/[cle]", "cle"], ["reseaux/quiz", /\/admin\/reseaux\/quiz\/(?!nouveau)([\w-]+)"/g, "reseaux/quiz/[id]", "id"]] as const) {
  const flux = Buffer.from(sortie.find((s) => s.nom === `/admin/${liste}`)!.flux, "base64").toString("utf8");
  const liens = [...new Set([...flux.matchAll(motif)].map((m) => m[1]))];
  assert.ok(liens.length > 0, `${liste} : aucun lien`);
  for (const x of liens.slice(0, 6)) await cas(`/admin/${d} (${x})`, await pageDe(d), { params: { [cle]: x } }, [d === "reseaux/[cle]" ? "k-page" : "kn-page"]);
}
// Pages qui ne font que renvoyer.
for (const [d, params] of [["contacts/[ref]/kyc", { ref: contactsKyc[0] }], ["conformite/dossiers/[ref]/kyc", { ref: REFS[0] }], ["conformite/dossiers/[ref]/parcours", { ref: REFS[0] }]] as const) {
  const r = await rendreFlux(await pageDe(d), { params: Promise.resolve(params), searchParams: Promise.resolve({}) });
  assert.ok(r.erreurs.length === 1 && r.erreurs[0].startsWith("NEXT_REDIRECT;"), `${d} : ${r.erreurs}`);
}
/** Aucune page de l'admin oubliee : chacune est rendue, renvoie ailleurs, ou fait partie de la connexion. */
const toutes = readdirSync(admin, { recursive: true }).map((f) => String(f)).filter((f) => f.endsWith("page.tsx")).map((f) => f.replace(/\/?page\.tsx$/, ""));
const VUES = new Set([...DEJA_VUES, ...CONNEXION, ...Object.keys(RENVOIS), ...simples.map(([d]) => d), ...AVEC_CHOIX.map(([d]) => d), ...NUMEROTEES.map(([d]) => d), "properties/[id]", "properties/[id]/suivi", "reseaux/[cle]", "contacts/[ref]/kyc", "conformite/dossiers/[ref]/kyc", "conformite/dossiers/[ref]/parcours", "conformite/dossiers/[ref]/parcours/[question]"]);
assert.deepEqual(toutes.filter((d) => !VUES.has(d)), [], "pages de l'admin jamais rendues par ce test");
// Alertes internes : ecran de refus (autre personne), puis base en panne, qui ne dit jamais « reserve ».
const alertes = await pageDe("conformite/alertes");
const reglagesConformite = db.tables.conformite_reglages;
db.tables.conformite_reglages = [];
await cas("/admin/conformite/alertes, autre personne", alertes, {}, ["Accès réservé"]);
db.tables.conformite_reglages = reglagesConformite;
const journalAvant = db.tables.journal_acces_conformite.length;
panne.tables.add("conformite_reglages");
await cas("/admin/conformite/alertes, base en panne", alertes, {}, ["pas pu être lue. Rien"]);
panne.tables.clear();
assert.equal(db.tables.journal_acces_conformite.length, journalAvant, "une panne ne note aucun refus au journal");

// Page du proprietaire, avec un vrai lien cree dans la fausse base.
const avis = await G.enregistrerAvisPrix(svc, ID(1), { fr: "Avis exemple.", en: "", de: "" });
assert.ok(avis.ok);
const lien = await G.creerLienProprietaire(svc, ID(1), 3, "fr");
assert.ok(lien.ok);
db.tables.liens_proprietaires.at(-1)!.id = ID(901);
const jeton = lien.adresse.split("/").at(-1)!;
for (const langue of LANGUES) await cas(`Page du propriétaire (${langue})`, pages.proprietaire, { params: { locale: langue, jeton } }, ['data-chiffre="vues"', "Avis exemple."], { langue, public: true });
await cas("Page du propriétaire, lien faux", pages.proprietaire, { params: { locale: "fr", jeton: "faux" } }, ['role="alert"'], { public: true });
await cas("Suivi d'un bien avec un lien ouvert", pages.suivi, { params: { id: ID(1) } }, ['data-lien="ouvert"']);

// Autres etats : SQL 94 et 95 absents, panne de lecture, base vide, ancien admin, autres themes.
db.missing.add("rendez_vous").add("liens_proprietaires").add("avis_prix_proprietaires");
await cas("Agenda sans le SQL 94", pages.agenda, {}, ['data-agenda="sql94"']);
await cas("Briefing sans le SQL 94", pages.briefing, {}, ["a27-page"]);
await cas("Suivi sans les SQL 94 et 95", pages.suivi, { params: { id: ID(1) } }, ['data-bloc="proprietaire"']);
db.missing.clear();
panne.tables.add("rendez_vous").add("leads").add("crm_contacts");
await cas("Agenda en panne", pages.agenda, {}, ['data-agenda="lecture"']);
await cas("Briefing en panne", pages.briefing, {}, ["a27-page"]);
await cas("Contacts en panne", pages.contacts, {}, ["a27-page"]);
panne.tables.clear();
// Lecture trop lente d'une seule table : l'ecran dit « base », pas seulement « lecture ratee ».
for (const [table, d, choix] of [["properties", "properties/[id]/suivi", { params: { id: ID(1) } }], ["properties_offmarket", "offmarket", {}], ["properties_offmarket", "offmarket/[id]/edit", { params: { id: ID(1500) } }], ["properties_offmarket", "offmarket/[id]/requests", { params: { id: ID(1500) } }], ["controle_google_quota", "controle-google", {}], ["controle_runs", "controle-google", {}]] as const) {
  panne.tables.add(table);
  await cas(`/admin/${d}, base trop lente (${table})`,(await import(pathToFileURL(join(admin, d, "page.tsx")).href)).default, choix, ['data-erreur="base"']);
  panne.tables.clear();
}
// Rapport du jour : une lecture ratee ne demande pas de lancer un SQL ; une table absente, si.
panne.tables.add("rapports_quotidiens");
await cas("/admin/rapport-du-jour, historique illisible", await pageDe("rapport-du-jour"), {}, ["pas pu être lus. Réessaie", "instant : les rapports enregistrés"]);
panne.tables.clear();
db.missing.add("rapports_quotidiens").add("controle_runs");
await cas("/admin/rapport-du-jour, sans le SQL 56", await pageDe("rapport-du-jour"), {}, ["SQL 56"]);
await cas("/admin/controle-google, sans le SQL 39", await pageDe("controle-google"), {}, ["SQL 39"]);
db.missing.clear();
for (const theme of ["chaux", "gris"]) {
  session.cookies.set(COOKIE_THEME, { value: theme });
  await cas(`Agenda, thème ${theme}`, pages.agenda, {}, [`data-a27-theme="${theme}"`, 'data-bloc="agenda"'], { coque: true });
}
session.cookies.clear();
await cas("Agenda dans l'ancien admin", pages.agenda, {}, ["a27-scene-seule", 'data-bloc="agenda"'], { coque: true });
await cas("Aperçu dans l'ancien admin", pages.apercu, {}, ["a27-scene-seule"]);
session.cookies.set(COOKIE_ACTIF, { value: "1" });
for (const k of Object.keys(db.tables)) db.tables[k] = [];
for (const [nom, p] of [["Briefing", pages.briefing], ["Agenda", pages.agenda], ["Biens", pages.biens], ["Contacts", pages.contacts], ["Réglages", pages.reglages]] as const) await cas(`${nom}, base vide`, p, {}, []);

// Preuves que ce moteur voit les deux pannes possibles.
const { FormulaireRdv } = await import("../../components/admin/a27/FormulaireRdv");
const { DateField } = await import("../../components/ui/DateField");
const fautes = [
  await rendreFlux(() => (FormulaireRdv as unknown as (x: object) => null)({}), {}),
  await rendreFlux(() => createElement(DateField as never, { id: "x", onChange: () => undefined } as never), {}),
].map((f) => f.erreurs.join("\n"));
// Seul appel tente : le taux de change public de la BCE, refuse ici, sans aucune donnee.
assert.deepEqual(db.externalCalls.filter((c) => c.body || new URL(c.url).hostname !== "sdw-wsrest.ecb.europa.eu"), [], "aucun appel vers l'exterieur");
writeFileSync(process.argv[2], JSON.stringify({ cas: sortie, fautes }));
