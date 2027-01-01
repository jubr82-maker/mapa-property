// Liste des contacts du nouvel admin (janv. 2027) : etiquettes, filtres, tri,
// apercu sans ouvrir la fiche, ancienne liste intacte. Vraie page, fausse
// base, aucun reseau, donnees inventees.
// Lancement : pnpm test:contacts-2027
import { strict as assert } from "node:assert";
import { randomBytes, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { as, session } from "./test-helpers/fake-next";
import { installFakeSupabase } from "./test-helpers/fake-supabase";
import { installerPanneLecture } from "./test-helpers/panne-lecture";
import { compteur } from "./test-helpers/compteur";

const { test, fin } = compteur();
const lire = (p: string) => readFileSync(join(import.meta.dirname, "..", p), "utf8");
process.env.FIELD_ENCRYPTION_KEY = randomBytes(32).toString("base64");
const db = installFakeSupabase({});
const panne = installerPanneLecture();
const journal: Record<string, unknown>[] = [];
db.rpc.security_journal_add = (a) => void journal.push(a);
const { rendre, LANGUES, textes } = await import("./test-helpers/rendu-page");
const L = await import("../lib/crm/liste-2027");
const V = await import("../lib/crm/apercus-contacts");
const { enregistrerContact } = await import("../lib/crm/contacts");
const { Contacts } = await import("../components/admin/a27/Contacts");
const { COOKIE_ACTIF } = await import("../lib/admin2027/themes");
const { ADRESSE_LISTE_CONTACTS, pagesDuReste } = await import("../lib/admin2027/menu");
const { supabaseService } = await import("../lib/supabase-service");
const Page = (await import("../app/admin/contacts/page")).default;
type Ligne = Parameters<typeof L.filtrerContacts>[0][number];
type Vu = import("../components/admin/a27/Contacts").ContactVu;

const svc = supabaseService();
const ID = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const jour = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString();
let numero = 0;
db.defauts.crm_contacts = () => ({ reference: `C-2027-${String(++numero).padStart(4, "0")}`, cree_le: new Date().toISOString(), fusionne_dans: null });
const TABLES = ["crm_contacts", "crm_historique", "crm_demandes", "crm_parties", "crm_affaires", "kyc_dossiers", "kyc_beneficiaires", "email_preferences", "email_reglages", "email_envois", "email_envoi_destinataires", "email_vues", "journal_acces_conformite", "properties", "leads", "rendez_vous", "crm_doublons_ecartes", "estimations", "vendeurs_suivi", "vendeurs_relances"];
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
/** Contact d'exemple ; rend son identifiant, un uuid comme dans la vraie base. */
const contact = async (x: Record<string, unknown> = {}) => {
  const n = numero + 1;
  const r = await enregistrerContact(svc, "test", { type_contact: "personne_physique", nom: `Exemple ${n}`, prenom: "Client", telephone: `+352 000 000 00${n}`, email: `exemple${n}@domaine-test.lu`, langue: "fr", roles: [], ...x } as never);
  assert.ok(r.ok, JSON.stringify(r));
  const ligne = db.tables.crm_contacts.at(-1)!;
  const avant = ligne.id;
  ligne.id = randomUUID();
  for (const h of db.tables.crm_historique) if (h.contact_id === avant) h.contact_id = ligne.id;
  return String(ligne.id);
};
const ouvrir = (sp: Record<string, string> = {}) => Page({ searchParams: Promise.resolve(sp) });
const texteDe = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/&amp;/g, "&").replace(/[\u00a0\u202f]/g, " ").replace(/\s+/g, " ").trim();
/** Apercu a droite de l'ecran : { cle: texte }. */
const apercuDe = (html: string) => Object.fromEntries([...html.slice(html.indexOf("<aside")).matchAll(/data-apercu="(\w+)"><dt>([\s\S]*?)<\/dt><dd>([\s\S]*?)<\/dd>/g)].map((m) => [m[1], texteDe(m[3])]));
const type = (e: unknown) => (e as { type?: unknown }).type;
const ligne = (x: Partial<Ligne>): Ligne => ({ id: "x", reference: "C-2027-0001", nom: null, prenom: null, langue: "fr", roles: [], projet: null, projet_deduit: false, telephone: null, email: null, recherche: { types: [], communes: [], chambres_min: null, budget_min: null, budget_max: null }, vend: { types: [], commune: null, prix: null }, demande: null, etape: "nouveau", compatibles: [], prochaine_action: null, prochaine_action_le: null, retard: false, anonymise: false, dernier_contact_le: null, cree_le: null, empreinte_telephone: null, type_contact: "personne_physique", ...x }) as Ligne;

// -------------------------------------------------------------- regles pures
await test("etiquettes : achat, location, vente ; plusieurs projets ; un bailleur ne cherche pas a louer", () => {
  const e = (x: Partial<Ligne>) => L.etiquettesDe(ligne(x)).join();
  assert.deepEqual([e({ projet: "achat" }), e({ projet: "location" }), e({ roles: ["vendeur"], projet: "vente" }), e({ roles: ["vendeur", "acheteur"], projet: "achat" }), e({ roles: ["investisseur"], projet: "achat" }), e({})], ["achat", "location", "vente", "achat,vente", "achat", ""]);
  assert.equal(e({ roles: ["bailleur"], projet: "location" }), "bailleur");
  assert.equal(e({ roles: ["bailleur"], projet: "location", recherche: { types: ["maison"], communes: [], chambres_min: null, budget_min: null, budget_max: null } }), "location,bailleur");
});
await test("filtres : valeurs fermees ; anciens filtres vers l'ancienne liste ; adresses exactes", () => {
  assert.deepEqual(L.lireFiltresContacts({ projet: "drop", tri: "x", etape: "faux", q: " a ", commune: "Mamer" }), { q: "a", projet: null, etape: null, commune: "Mamer", tri: "recent" });
  for (const x of [{ liste: "complete" }, { vue: "vendeurs" }, { bien: ID(1) }, { accord: "oui" }, { tri: "kyc" }, { sens: "asc" }]) assert.ok(L.demandeAncienneListe(x), JSON.stringify(x));
  for (const x of [{}, { projet: "achat" }, { q: "x", tri: "nom" }, { n: "200" }]) assert.ok(!L.demandeAncienneListe(x), JSON.stringify(x));
  const f = L.lireFiltresContacts({ q: "a b", tri: "nom" });
  assert.equal(L.adresseContacts(f, { projet: "vente" }), "/admin/contacts?q=a+b&projet=vente&tri=nom");
  assert.equal(L.adresseContacts(L.lireFiltresContacts({})), "/admin/contacts");
});
await test("tri et nombres : l'inconnu a la fin, retards d'abord, nombres par projet sous les autres filtres", () => {
  const l = [
    ligne({ reference: "a", nom: "Demo 3", projet: "vente", demande: { le: jour(-9), origine: null, bien: null }, prochaine_action: "x", prochaine_action_le: jour(3) }),
    ligne({ reference: "b", nom: "Démo 2", projet: "achat", demande: { le: jour(-1), origine: null, bien: null }, prochaine_action: "x" }),
    ligne({ reference: "c", projet: null, roles: [] }),
    ligne({ reference: "d", nom: "Client 1", projet: "location", prochaine_action: "x", prochaine_action_le: jour(-2), vend: { types: [], commune: "Mamer", prix: null } }),
    ligne({ reference: "e", nom: "Ancien", projet: "achat", anonymise: true }),
  ];
  const ids = (sp: Record<string, string>) => L.filtrerContacts(l, L.lireFiltresContacts(sp)).lignes.map((x) => x.reference).join("");
  assert.deepEqual([ids({}), ids({ tri: "nom" }), ids({ tri: "projet" }), ids({ tri: "action" }), ids({ projet: "achat" }), ids({ commune: "Mamer" })], ["bacd", "dbac", "bdac", "dabc", "b", "d"]);
  assert.deepEqual(L.filtrerContacts(l, L.lireFiltresContacts({ projet: "achat" })).nombres, { tous: 4, achat: 1, location: 1, vente: 1, bailleur: 0 });
});

// ------------------------------------------------------------------- lecture
await test("apercu : derniere action, rendez-vous fait compris ; fiches reunies ; note technique ignoree ; a venir dans l'ordre", async () => {
  vider();
  const h = (n: number, contact_id: string, le: string, type_echange: string) => ({ id: ID(n), contact_id, le, type_echange });
  const r = (n: number, contact_id: string, debut: string, etat: string, t = "appel") => ({ id: ID(n), contact_id, type: t, etat, debut });
  db.tables.crm_contacts = [{ id: ID(3), fusionne_dans: ID(1) }, { id: ID(4), fusionne_dans: ID(3) }];
  db.tables.crm_historique = [h(10, ID(1), jour(-9), "appel"), h(11, ID(4), jour(-5), "email_recu"), h(12, ID(1), jour(-1), "fusion"), h(13, ID(2), jour(-7), "visite"), h(14, ID(9), jour(-1), "appel")];
  db.tables.rendez_vous = [r(20, ID(2), jour(-2), "fait", "visite_acquereur"), r(21, ID(3), jour(6), "prevu"), r(22, ID(1), jour(2), "prevu", "acte"), r(23, ID(1), jour(1), "annule"), r(24, ID(1), jour(-1), "prevu"), r(25, ID(2), jour(4), "reporte")];
  const a = await V.lireApercus(svc, [ID(1), ID(2), ID(5)]);
  assert.ok(typeof a.actions !== "string" && typeof a.rdv !== "string");
  assert.deepEqual([a.actions.get(ID(1))?.type, a.actions.get(ID(2)), a.actions.get(ID(5))], ["email_recu", { le: db.tables.rendez_vous[0].debut, type: "visite_acquereur", rdv: true }, undefined]);
  assert.deepEqual([a.rdv.get(ID(1))?.map((x) => x.type), a.rdv.get(ID(2))], [["acte", "appel"], undefined]);
  db.missing.add("rendez_vous");
  const sans = await V.lireApercus(svc, [ID(1)]);
  assert.ok(sans.rdv === "absent" && typeof sans.actions !== "string" && sans.actions.size === 1);
  db.missing.clear();
  panne.tables.add("rendez_vous");
  assert.deepEqual(await V.lireApercus(svc, [ID(1)]), { actions: "panne", rdv: "panne" });
});

// --------------------------------------------------------------------- page
await test("page : refusee sans session complete, rien n'est lu", async () => {
  vider();
  for (const qui of ["anonymous", "no_second_factor", "stranger"] as const) {
    as(qui);
    db.calls.length = 0;
    await assert.rejects(ouvrir(), /REDIRECT/, qui);
    assert.ok(!db.calls.some((c) => /^(crm_|rendez_vous|properties)/.test(c)), qui);
  }
});
await test("page : etiquettes, apercu complet, journal sans nom, rien vers l'exterieur", async () => {
  vider();
  const un = await contact({ roles: ["acheteur", "vendeur"], projet: "achat", types_bien: ["maison"], communes: ["Mamer"], budget_max: 900000, prochaine_action: "Rappeler", prochaine_action_le: jour(-1) });
  await contact({ roles: ["locataire"], projet: "location" });
  db.tables.crm_historique = [{ id: ID(10), contact_id: un, le: "2026-12-20T09:00:00.000Z", type_echange: "appel" }];
  db.tables.rendez_vous = [{ id: ID(20), contact_id: un, type: "visite_acquereur", etat: "prevu", debut: "2099-01-05T09:30:00.000Z" }];
  session.cookies.set(COOKIE_ACTIF, { value: "1" });
  const el = await ouvrir({ tri: "projet" });
  assert.equal(type(el), Contacts);
  const html = await rendre(el, "fr");
  const t = textes("fr").admin_2027;
  const premier = html.slice(html.indexOf('data-contact="C-2027-0001"')).split("</li>")[0];
  assert.deepEqual([...premier.matchAll(/data-etiquette="(\w+)"/g)].map((m) => m[1]), ["achat", "vente"]);
  const a = apercuDe(html);
  assert.deepEqual([a.projet, a.cherche, a.budget, a.commune, a.compatibles], ["Achat, Vente", "Maison", "Jusqu'à 900 000 €", "Mamer", "Aucun"]);
  assert.match(a.derniere, /^Appel, le 20 décembre 2026/);
  assert.match(a.prochaine, /^Rappeler, le .+ En retard$/);
  assert.match(a.rdv, /5 janvier 2099.*10 h 30/);
  assert.equal(a.telephone, "+352000000001");
  assert.ok(html.includes('href="/admin/contacts/C-2027-0001"') && html.includes(`href="${ADRESSE_LISTE_CONTACTS}"`));
  for (const x of ["Tous (2)", "Achat (1)", "Location (1)", "Vente (1)"]) assert.ok(texteDe(html).includes(x), x);
  assert.equal(journal.filter((j) => JSON.stringify(j).includes("contacts")).length >= 1, true);
  assert.doesNotMatch(JSON.stringify(journal), /Exemple|domaine-test/);
  assert.equal(db.externalCalls.length, 0);
  const loc = await rendre(await ouvrir({ projet: "location" }), "fr");
  assert.equal(loc.match(/data-contact=/g)?.length, 1);
  assert.ok(texteDe(await rendre(await ouvrir({ q: "introuvable" }), "fr")).includes(t.contacts_vide_filtre));
});
await test("page : panne et SQL 94 absent dits, jamais « aucun » ; ancienne liste inchangee", async () => {
  vider();
  await contact({ projet: "achat", roles: ["acheteur"] });
  session.cookies.set(COOKIE_ACTIF, { value: "1" });
  const t = textes("fr").admin_2027;
  db.missing.add("rendez_vous");
  assert.equal(apercuDe(await rendre(await ouvrir(), "fr")).rdv, texteDe(t.agenda_sql));
  db.missing.clear();
  panne.tables.add("rendez_vous");
  const a = apercuDe(await rendre(await ouvrir(), "fr"));
  assert.deepEqual([a.rdv, a.derniere], [t.contact_panne, t.contact_panne]);
  panne.tables.clear();
  panne.tables.add("crm_contacts");
  assert.ok(texteDe(await rendre(await ouvrir(), "fr")).includes(t.contacts_panne));
  panne.tables.clear();
  const complete = await ouvrir({ liste: "complete" });
  assert.notEqual(type(complete), Contacts);
  const html = await rendre(createElement("div", null, (complete as { props: { children: React.ReactNode[] } }).props.children.at(-1)), "fr");
  assert.ok([...html.matchAll(/href="(\/admin\/contacts\?[^"]*)"/g)].every((m) => m[1].includes("liste=complete")), "les liens de la liste complete y restent");
  assert.match(html, /name="liste" value="complete"/);
  session.cookies.clear();
  const ancien = await ouvrir();
  assert.notEqual(type(ancien), Contacts);
  assert.ok(!(await rendre(createElement("div", null, (ancien as { props: { children: React.ReactNode[] } }).props.children.at(-1)), "fr")).includes("liste=complete"), "ancien admin : aucune adresse changee");
});
await test("ecran : trois langues, un « ? », cibles, rien vers une IA, page dans le menu et la recherche", async () => {
  const vide: Vu = { reference: "C-2027-0002", nom: null, langue: "lb", etiquettes: [], deduit: false, types: [], communes: [], chambres: null, budgetMin: null, budgetMax: null, vend: { types: [], commune: null, prix: null }, etape: "nouveau", demande: null, compatibles: 0, prochaine: null, derniere: null, rdv: [], telephone: null, email: null };
  const plein: Vu = { ...vide, reference: "C-2027-0001", nom: "Client Exemple 1", etiquettes: ["achat", "location", "vente", "bailleur"], deduit: true, types: ["maison"], communes: ["Mamer", "Capellen"], chambres: 3, budgetMin: 500000, budgetMax: 900000, vend: { types: ["appartement"], commune: "Steinfort", prix: 400000 }, etape: "offre", demande: { le: jour(-3), origine: "Site", bien: "Maison exemple" }, compatibles: 2, prochaine: { texte: "Rappeler", le: null, retard: false }, derniere: { le: jour(-2), type: "note", rdv: false }, rdv: [{ le: jour(2), type: "acte" }] };
  for (const l of LANGUES) for (const c of [plein, vide]) {
    const html = await rendre(createElement(Contacts, { contacts: [c], total: 150, nombres: { tous: 150, achat: 1, location: 1, vente: 1, bailleur: 1 }, communes: ["Mamer"], filtres: L.lireFiltresContacts({}), n: 100, doublons: 2 }), l);
    assert.doesNotMatch(texteDe(html), /[\u2013\u2014]|\{\w+\}|admin_2027\.|admin_listes|undefined|NaN|plural/, l);
    assert.equal(html.match(/class="a27-aide-bouton"/g)?.length, 1);
    assert.ok(Object.keys(apercuDe(html)).length >= 13, l);
    assert.match(html, /aria-expanded="false"/);
  }
  for (const f of ["lib/crm/liste-2027.ts", "lib/crm/apercus-contacts.ts", "components/admin/a27/Contacts.tsx"]) assert.doesNotMatch(lire(f), /claude\/client|versia|mistral|fetch\(|sendMail|localStorage/i, f);
  // Ni note, ni message, ni lieu : les colonnes lues sont comptees.
  assert.deepEqual([...lire("lib/crm/apercus-contacts.ts").matchAll(/\.select\("([^"]+)"\)/g)].map((m) => m[1]), ["id,fusionne_dans", "id,contact_id,le,type_echange", "id,contact_id,type,etat,debut"]);
  assert.ok(pagesDuReste().some((g) => g.liens.some((x) => x.href === ADRESSE_LISTE_CONTACTS)));
  assert.match(lire("components/admin/a27/Recherche.tsx"), /ADRESSE_LISTE_CONTACTS, noms/);
});

await fin();
