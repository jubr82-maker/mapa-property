// Programme lance par scripts/test-rendu-admin-2027.mts avec
// --conditions=react-server : rend CHAQUE page de l'admin 2027 comme le serveur
// de Next.js, avec la fausse base et des donnees inventees, et ecrit les flux
// dans le fichier recu en argument. Aucun reseau.
import { strict as assert } from "node:assert";
import { randomBytes, randomUUID } from "node:crypto";
import { writeFileSync } from "node:fs";
import * as nodeModule from "node:module";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { createElement } from "react";
import { as, session } from "./fake-next";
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
