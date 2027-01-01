// Biens du nouvel admin (janv. 2027) : note de qualite, propositions,
// recherches compatibles, chiffres du site, liste et suivi. Vraies pages,
// fausse base, aucun reseau, donnees inventees.
// Lancement : pnpm test:biens-2027
import { strict as assert } from "node:assert";
import { randomBytes, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { as, session } from "./test-helpers/fake-next";
import { installFakeSupabase } from "./test-helpers/fake-supabase";
import { installerPanneLecture } from "./test-helpers/panne-lecture";
import { compteur } from "./test-helpers/compteur";

const { test, fin } = compteur();
const root = join(import.meta.dirname, "..");
const lire = (p: string) => readFileSync(join(root, p), "utf8");
const LANGUES = ["fr", "en", "de"] as const;
type Langue = (typeof LANGUES)[number];
const messages = Object.fromEntries(LANGUES.map((l) => [l, JSON.parse(lire(`messages/${l}.json`))])) as Record<Langue, Record<string, Record<string, string>>>;

process.env.FIELD_ENCRYPTION_KEY = randomBytes(32).toString("base64");
const db = installFakeSupabase({});
const panne = installerPanneLecture();
const journal: Record<string, unknown>[] = [];
db.rpc.security_journal_add = (a) => void journal.push(a);
const Q = await import("../lib/biens/qualite");
const L = await import("../lib/biens/liste");
const D = await import("../lib/biens/donnees");
const { SuiviBien } = await import("../components/admin/a27/SuiviBien");
const { enregistrerContact } = await import("../lib/crm/contacts");
const { COOKIE_ACTIF } = await import("../lib/admin2027/themes");
const { perMonthSuffix } = await import("../lib/format/numbers");
const { supabaseService } = await import("../lib/supabase-service");
const Liste = (await import("../app/admin/properties/page")).default;
const Suivi = (await import("../app/admin/properties/[id]/suivi/page")).default;
const { NextIntlClientProvider } = createRequire(import.meta.url)("next-intl") as typeof import("next-intl");

const svc = supabaseService();
const ID = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const phrase = (n: number) => `<p>${Array.from({ length: n }, () => "exemple").join(" ")}</p>`;
const photos = (n: number, x: object = {}) => Array.from({ length: n }, (_, i) => ({ url: `https://exemple.supabase.co/p${i}.jpg`, sort: i, alt_fr: i === n - 1 ? "Plan du premier étage" : "Salon", alt_en: null, alt_de: null, ...x }));
/** Maison d'exemple complete. */
const maison = (n: number, x: Record<string, unknown> = {}) => ({
  id: ID(n), slug: `maison-exemple-${n}`, reference: `B-2027-00${n}`, transaction: "sale", property_type: "maison", country: "LU", city: "Mamer", city_commune: "Mamer" /* rendue par l'alias de la lecture */, price: 900000, price_on_demand: false,
  surface: 150, living_surface: 150, usable_surface: null, land_surface: null, bedrooms: 3, energy: "B", video_url: "https://exemple.test/v", title_fr: `Maison Exemple ${n}`, title_en: "Example house", title_de: "Beispielhaus",
  description_fr: phrase(150), description_en: phrase(150), description_de: phrase(150), is_published: true, created_at: `2027-01-0${n}T08:00:00Z`, archived_at: null, status_banner: null, property_images: photos(10), ...x,
});
const annonce = (x: Record<string, unknown> = {}) => {
  const { property_images, ...m } = maison(1, x);
  return { ...m, photos: property_images, textesPhotos: true, ...("textesPhotos" in x ? { textesPhotos: x.textesPhotos } : {}) } as unknown as Parameters<typeof Q.noterAnnonce>[0];
};
let numero = 0;
db.defauts.crm_contacts = () => ({ id: randomUUID(), reference: `C-2027-${String(++numero).padStart(4, "0")}`, cree_le: new Date().toISOString(), fusionne_dans: null });
const TABLES = ["crm_contacts", "crm_historique", "crm_demandes", "crm_parties", "crm_affaires", "email_preferences", "email_envois", "email_envoi_destinataires", "journal_acces_conformite", "properties", "leads", "property_views", "tracking_events", "rendez_vous", "kyc_beneficiaires", "crm_doublons_ecartes"];
const vider = () => {
  for (const k of Object.keys(db.tables)) delete db.tables[k];
  for (const k of TABLES) db.tables[k] = [];
  db.missing.clear();
  panne.tables.clear();
  db.calls.length = 0;
  journal.length = 0;
  session.cookies.clear();
  numero = 0;
  as("admin");
};
const nouvelAdmin = () => void session.cookies.set(COOKIE_ACTIF, { value: "1" });
const contact = async (x: Record<string, unknown>) => {
  const r = await enregistrerContact(svc, "test", { type_contact: "personne_physique", nom: `Exemple ${numero + 1}`, prenom: "Client", telephone: `+352 000 000 00${numero + 1}`, email: `exemple${numero + 1}@domaine-test.lu`, langue: "fr", roles: ["acheteur"], projet: "achat", types_bien: ["maison"], communes: ["Mamer"], ...x } as never);
  assert.ok(r.ok, JSON.stringify(r));
};
const rendre = (l: Langue, n: ReactNode) => {
  const manquants: string[] = [];
  const html = renderToStaticMarkup(createElement(NextIntlClientProvider, { locale: l, messages: messages[l], timeZone: "Europe/Luxembourg", onError: (e: Error) => void manquants.push(e.message), children: n } as never));
  assert.deepEqual(manquants, [], `${l} : textes absents`);
  return html;
};
const texteDe = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/&amp;/g, "&").replace(/[\u00a0\u202f]/g, " ").replace(/\s+/g, " ");
const ouvrirListe = (sp: Record<string, string> = {}) => Liste({ searchParams: Promise.resolve(sp) });
const ouvrirSuivi = (id: string) => Suivi({ params: Promise.resolve({ id }) });
const noms = (q: ReturnType<typeof Q.noterAnnonce>) => Q.aCorriger(q).map((p) => (p.langue ? `${p.nom}_${p.langue}` : p.nom));

// --------------------------------------------------------- note de qualite
await test("note : annonce complete, tous les points ; annonce vide, tout est a corriger", () => {
  const q = Q.noterAnnonce(annonce());
  assert.deepEqual([q.remplis, q.demandes, noms(q)], [16, 16, []]);
  const vide = Q.noterAnnonce({ photos: [], textesPhotos: true });
  assert.equal(vide.remplis, 0);
  assert.equal(noms(vide).length, vide.demandes);
});
await test("note : chaque champ manquant donne son point et l'endroit exact", () => {
  for (const [x, nom, ancre] of [
    [{ property_type: null }, "type", "champ-property_type"], [{ country: " " }, "pays", "champ-country"], [{ city: null }, "ville", "champ-city"], [{ price: 0 }, "prix", "champ-price"],
    [{ surface: null, living_surface: null }, "surface", "champ-surface"], [{ bedrooms: null }, "chambres", "champ-bedrooms"], [{ energy: null }, "energie", "champ-energy"], [{ property_images: photos(9) }, "photos", "champ-photos"],
    [{ property_images: photos(10, { alt_fr: "Plan de travail" }) }, "plan", "champ-photos"], [{ video_url: null }, "video", "champ-video"], [{ title_de: "" }, "titre_de", "champ-title_de"], [{ description_en: phrase(149) }, "description_en", "champ-description_en"],
  ] as const) {
    const q = Q.noterAnnonce(annonce(x));
    assert.deepEqual(noms(q), [nom], JSON.stringify(x).slice(0, 60));
    assert.equal(Q.aCorriger(q)[0].ancre, ancre);
  }
  // Prix sur demande : rempli. Studio a 0 chambre : rempli. Textes de photos illisibles : le plan n'est pas demande.
  assert.deepEqual(noms(Q.noterAnnonce(annonce({ price: null, price_on_demand: true, bedrooms: 0 }))), []);
  assert.equal(Q.noterAnnonce(annonce({ textesPhotos: false })).points.some((p) => p.nom === "plan"), false);
});
await test("note : un terrain n'a ni chambres, ni energie, ni plan, et 3 photos suffisent", () => {
  const q = Q.noterAnnonce(annonce({ property_type: "terrain", bedrooms: null, energy: null, living_surface: null, surface: null, land_surface: 500, property_images: photos(3, { alt_fr: "Terrain" }) }));
  assert.deepEqual(noms(q), []);
  assert.ok(!q.points.some((p) => ["chambres", "energie", "plan"].includes(p.nom)));
});
await test("plan : reconnu a son texte dans les trois langues, pas un plan de travail ni un plan d'eau", () => {
  const p = (x: object) => Q.estPlan({ url: "u", ...x });
  for (const ok of [{ alt_fr: "Plan du rez-de-chaussée" }, { alt_fr: "Plans" }, { alt_en: "First floor plan" }, { alt_de: "Grundriss Erdgeschoss" }]) assert.ok(p(ok), JSON.stringify(ok));
  for (const non of [{}, { alt_fr: "Cuisine avec plan de travail" }, { alt_fr: "Plan de travail" }, { alt_fr: "Plan d'eau" }, { alt_fr: "Plancher" }]) assert.ok(!p(non), JSON.stringify(non));
});
await test("propositions : chaque ancre existe dans la fiche du bien", () => {
  const form = lire("components/admin/PropertyEditForm.tsx");
  const page = lire("app/admin/properties/[id]/page.tsx");
  assert.ok(form.includes("`champ-${mark ?? field}`"));
  for (const a of new Set(Q.noterAnnonce({ photos: [], textesPhotos: true, property_type: "maison" }).points.map((p) => p.ancre))) {
    const champ = a.slice("champ-".length);
    assert.ok(page.includes(`id="${a}"`) || new RegExp(`(mark|field)="${champ}"`).test(form), a);
  }
});

// ------------------------------------------------------------ liste pure
await test("liste : etat du bandeau, filtres fermes, recherche sans accents, tris, l'inconnu a la fin", async () => {
  const etat = (b: unknown, transaction = "sale") => L.etatDuBien({ status_banner: b, transaction });
  assert.deepEqual([etat(null), etat(null, "rent"), etat("under_compromise"), etat("sold"), etat("rented", "rent")], ["a_vendre", "a_louer", "compromis", "vendu", "loue"]);
  assert.deepEqual(L.lireFiltresBiens({ etat: "faux", ligne: "x", tri: "drop", q: " a " }), { q: "a", etat: null, ligne: null, tri: "recent" });
  const b = (id: string, x: object) => ({ id, reference: null, slug: null, titre: null, ville: null, transaction: "sale", etat: "a_vendre", enLigne: true, prix: null, surDemande: false, photo: null, qualite: { remplis: 1, demandes: 2, points: [] }, demandes: 0, compatibles: 0, creeLe: null, ...x }) as Parameters<typeof L.trierEtFiltrer>[0][number];
  const l = [b("a", { titre: "Pétange", demandes: null, prix: 5 }), b("b", { demandes: 2, prix: 9, surDemande: true }), b("c", { etat: "vendu", enLigne: false, qualite: { remplis: 0, demandes: 2, points: [] }, compatibles: undefined })];
  const ids = (sp: Record<string, string>) => L.trierEtFiltrer(l, L.lireFiltresBiens(sp)).map((x) => x.id).join("");
  assert.deepEqual([ids({ q: "petange" }), ids({ etat: "vendu" }), ids({ ligne: "brouillon" }), ids({ tri: "demandes" }), ids({ tri: "qualite" }), ids({ tri: "compatibles" }), ids({ tri: "prix" })], ["a", "c", "c", "bca", "cab", "abc", "abc"]);
});

// ------------------------------------------------------------- croisement
await test("recherches : type, budget, chambres et lieu comptes ; loin, autre projet ou bien vendu exclus", async () => {
  vider();
  await contact({ budget_max: 1000000, chambres_min: 3 });
  await contact({ communes: ["Clervaux"] });
  await contact({ projet: "location", roles: ["locataire"] });
  await contact({ types_bien: ["appartement"], budget_max: 300000 });
  db.tables.properties = [maison(1), maison(2, { status_banner: "sold" })];
  const s = await D.chargerSuiviDuBien(svc, ID(1));
  assert.ok(s && s !== "absent" && s.recherches);
  assert.deepEqual(s.recherches.map((r) => [r.reference, r.score, r.communes, r.budgetMax, r.chambresMin]), [["C-2027-0001", 100, ["Mamer"], 1000000, 3]]);
  const vendu = await D.chargerSuiviDuBien(svc, ID(2));
  assert.ok(vendu && vendu !== "absent" && vendu.recherches === undefined);
  const liste = await D.chargerBiensSuivis(svc);
  assert.deepEqual(liste?.map((b) => [b.id, b.compatibles]), [[ID(1), 1], [ID(2), undefined]]);
  assert.equal(db.externalCalls.length, 0);
  // La commune est rangee dans listing_data : citee comme une colonne, la vraie
  // base refuserait la lecture et l'etat vendu ou archive serait perdu.
  assert.match(lire("lib/biens/donnees.ts"), /reference,city_commune:listing_data->facts->>city_commune,archived_at,status_banner/);
  // Deux localites portent ce nom : seule la commune dit laquelle.
  await contact({ communes: ["Rambrouch"] });
  const hostert = async (city_commune: string) => {
    db.tables.properties = [maison(1, { city: "Hostert", city_commune })];
    return (await D.chargerBiensSuivis(svc))?.[0].compatibles;
  };
  assert.deepEqual([await hostert("Rambrouch"), await hostert("Niederanven")], [1, 0]);
});

// --------------------------------------------------------------- chiffres
await test("chiffres : seulement ce que le site a enregistre pour ce bien ; clics au premier affichage", async () => {
  vider();
  const now = new Date("2027-01-31T12:00:00Z");
  db.tables.properties = [maison(1)];
  db.tables.property_views = [{ property_id: ID(1), viewed_at: "2027-01-30T08:00:00Z" }, { property_id: ID(1), viewed_at: "2026-11-01T08:00:00Z" }, { property_id: ID(9), viewed_at: "2027-01-30T08:00:00Z" }];
  const clic = (event_type: string, event_data: object) => ({ id: randomUUID(), event_type, event_data });
  db.tables.tracking_events = [clic("contact_reveal", { property_id: "maison-exemple-1", target: "reveal" }), clic("contact_reveal", { property_id: "maison-exemple-1", target: "phone" }), clic("sibling_carousel_click", { property_id: ID(1) }), clic("contact_reveal", { property_id: "autre", target: "reveal" })];
  assert.deepEqual(await D.lireStatsBien(svc, ID(1), "maison-exemple-1", now), { vues: 2, vuesMois: 1, telephone: 1, suggestions: 1 });
  // Table absente : la librairie ne rend ni erreur ni nombre. Inconnu, jamais zero.
  const muette: Record<string, unknown> = { then: (f: (x: object) => void) => f({ count: null, error: null }) };
  for (const k of ["select", "eq", "gte"]) muette[k] = () => muette;
  assert.deepEqual(await D.lireStatsBien({ from: () => muette } as never, ID(1), null, now), { vues: null, vuesMois: null, telephone: null, suggestions: null });
});
await test("aucun nombre sans donnee : rien d'enregistre dit en une phrase, une panne n'est jamais un zero", async () => {
  vider();
  nouvelAdmin();
  db.tables.properties = [maison(1)];
  const t = messages.fr.admin_2027;
  const bloc = (h: string, nom: string) => texteDe(h.slice(h.indexOf(`data-bloc="${nom}"`)).split("</section>")[0]);
  const vide = rendre("fr", await ouvrirSuivi(ID(1)));
  assert.ok(bloc(vide, "statistiques").includes(t.stat_rien));
  assert.ok(bloc(vide, "demandes").includes(t.demandes_vide) && bloc(vide, "recherches").includes(t.recherches_vide));
  for (const x of ["property_views", "leads", "crm_demandes"]) panne.tables.add(x);
  const casse = rendre("fr", await ouvrirSuivi(ID(1)));
  assert.ok(bloc(casse, "statistiques").includes(t.stat_panne) && !bloc(casse, "statistiques").includes(t.stat_rien));
  assert.ok(bloc(casse, "demandes").includes(t.demandes_panne) && !bloc(casse, "demandes").includes(t.demandes_vide));
  assert.ok(bloc(casse, "recherches").includes(t.recherches_panne));
  const liste = texteDe(rendre("fr", await ouvrirListe()));
  assert.ok(liste.includes(t.bien_demandes_panne) && liste.includes(t.bien_recherches_panne));
  panne.tables.add("properties");
  assert.ok(texteDe(rendre("fr", await ouvrirListe())).includes(t.biens_panne));
});

// ------------------------------------------------------------------ pages
await test("pages : refusees sans session complete, rien n'est lu", async () => {
  vider();
  for (const qui of ["anonymous", "no_second_factor", "stranger"] as const) {
    as(qui);
    db.calls.length = 0;
    await assert.rejects(ouvrirSuivi(ID(1)), /REDIRECT/, qui);
    await assert.rejects(ouvrirListe(), /REDIRECT/, qui);
    assert.ok(!db.calls.some((c) => /^(properties|leads|crm_|property_views)/.test(c)), qui);
  }
});
await test("liste : note, demandes, recherches et liens ; archive absent ; ancienne liste toujours ouverte", async () => {
  vider();
  db.tables.properties = [maison(1, { video_url: null }), maison(2, { transaction: "rent", price: 2000 }), maison(3, { archived_at: "2026-12-01T00:00:00Z" })];
  db.tables.leads = [{ id: ID(50), created_at: "2027-01-04T08:00:00Z", first_name: "Client", last_name: "Exemple 9", property_ref: "maison-exemple-1" }];
  const { Biens } = await import("../components/admin/a27/Biens");
  const type = (e: unknown) => (e as { type?: unknown }).type;
  assert.notEqual(type(await ouvrirListe()), Biens, "ancien admin inchange");
  nouvelAdmin();
  for (const [k, v] of [["vue", "gestion"], ["tab", "archived"], ["featured", "1"], ["transaction", "rent"]]) assert.notEqual(type(await ouvrirListe({ [k]: v })), Biens, k);
  const el = await ouvrirListe();
  assert.equal(type(el), Biens);
  const html = rendre("fr", el);
  const txt = texteDe(html);
  assert.equal(html.match(/data-bien=/g)?.length, 2);
  for (const x of ["2 biens", "Annonce : 15 points remplis sur 16", "1 demande reçue", "Aucune demande reçue", "À louer", perMonthSuffix("fr").replace(/[\u00a0\u202f]/g, " ").trim()]) assert.ok(txt.includes(x), x);
  for (const a of ["qualite", "demandes", "recherches"]) assert.ok(html.includes(`href="/admin/properties/${ID(1)}/suivi#${a}"`), a);
  assert.ok(texteDe(rendre("fr", await ouvrirListe({ etat: "vendu" }))).includes(messages.fr.admin_2027.biens_vide_filtre));
});
await test("suivi : tout sur une page, noms comptes au journal et jamais ecrits, lien du site si publie, bien inconnu", async () => {
  vider();
  nouvelAdmin();
  await contact({});
  db.tables.properties = [maison(1, { energy: null }), maison(2, { is_published: false })];
  // Noms chiffres en base, comme dans la vraie : la page les ouvre.
  const { sealLead } = await import("../lib/security/lead-crypto");
  db.tables.leads = [sealLead({ id: ID(50), created_at: "2027-01-04T08:00:00Z", first_name: "Client", last_name: "Exemple 9", property_ref: "maison-exemple-1" })];
  assert.notEqual(db.tables.leads[0].last_name, "Exemple 9");
  db.tables.rendez_vous = [{ id: ID(60), type: "visite_acquereur", etat: "prevu", debut: "2099-01-05T09:30:00.000Z", fin: "2099-01-05T10:30:00.000Z", lieu: null, note: null, contact_id: null, property_id: ID(1), affaire_id: null, estimation_id: null, contact: { id: ID(500), reference: "C-2027-0500", nom: "Exemple 5", prenom: "Client", fusionne_dans: null }, bien: null, affaire: null }];
  const html = rendre("fr", await ouvrirSuivi(ID(1)));
  const blocs = [...html.matchAll(/data-bloc="([\w-]+)"/g)].map((m) => m[1]);
  assert.deepEqual(blocs.slice(0, 4), ["qualite", "recherches", "statistiques", "demandes"]);
  assert.match(html, /class="a27-zone" data-rendez-vous-fiche="ok"/);
  for (const x of [`/admin/properties/${ID(1)}#champ-energy`, "/admin/contacts/C-2027-0001", `/admin/leads/${ID(50)}`, `/admin/emails/envoi/nouveau?modele=selection&amp;bien=${ID(1)}`]) assert.ok(html.includes(`href="${x}"`), x);
  assert.match(html, /href="\/fr\/[^"]*maison-exemple-1[^"]*"/);
  assert.ok(texteDe(html).includes("Client Exemple 9") && texteDe(html).includes("Client Exemple 5"));
  assert.ok(journal.length >= 2);
  assert.doesNotMatch(JSON.stringify(journal), /Exemple/);
  assert.ok(!rendre("fr", await ouvrirSuivi(ID(2))).includes(messages.fr.admin_2027.bien_voir_site));
  for (const faux of [ID(99), "pas-un-id"]) await assert.rejects(ouvrirSuivi(faux), /NOT_FOUND|404/, faux);
  session.cookies.clear();
  assert.match(rendre("fr", await ouvrirSuivi(ID(1))), /a27-scene-seule/);
});
await test("ecran : trois langues, toutes les propositions ecrites, un « ? » par bloc, aucun tiret long", async () => {
  vider();
  db.tables.properties = [maison(1)];
  const s = await D.chargerSuiviDuBien(svc, ID(1));
  assert.ok(s && s !== "absent");
  const manque = Q.noterAnnonce({ photos: [], textesPhotos: true, property_type: "maison", description_fr: phrase(20) });
  const sansType = Q.noterAnnonce({ photos: [], textesPhotos: true }).points.filter((p) => p.nom === "type");
  const suivi = { ...s, bien: { ...s.bien, qualite: { ...manque, points: [...manque.points.filter((p) => p.nom !== "type"), ...sansType] } }, stats: { vues: 12, vuesMois: 0, telephone: 1, suggestions: 2 }, recherches: [{ reference: "C-2027-0001", nom: "Exemple 1", prenom: "Client", langue: "fr", score: 83, distance_km: 3.4, accord: "oui" as const, communes: ["Mamer", "Capellen"], budgetMax: 900000, chambresMin: 2 }], demandes: [{ id: ID(50), le: "2027-01-04T08:00:00Z", nom: null }] };
  for (const l of LANGUES) {
    const html = rendre(l, createElement(SuiviBien, { suivi, lienSite: null, rendezVous: null }));
    const txt = texteDe(html);
    assert.equal(html.match(/data-manque=/g)?.length, Q.POINTS.length + 4, l);
    assert.equal(html.match(/class="a27-aide-bouton"/g)?.length, 4, l);
    assert.ok(txt.includes("83") && txt.includes("Mamer, Capellen") && txt.includes(messages[l].admin_2027.demande_sans_nom), l);
    assert.doesNotMatch(txt, /[\u2013\u2014]|\{\w+\}|admin_2027\.|undefined|NaN|plural/, l);
  }
  for (const f of ["lib/biens/qualite.ts", "lib/biens/liste.ts", "lib/biens/donnees.ts"]) assert.doesNotMatch(lire(f), /claude\/client|versia|mistral|fetch\(/i, f);
});

await fin();
