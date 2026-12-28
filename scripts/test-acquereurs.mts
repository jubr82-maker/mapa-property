// Acquereurs et avant-premiere (25 dec. 2026) : formulaire a choix ferme,
// accord date, attente de 24 h, desinscription, fiche « Rendez-vous vendeur ».
// Fausse base, aucun reseau. Lancement : node --import tsx scripts/test-acquereurs.mts
import { as } from "./test-helpers/fake-next";
import { strict as assert } from "node:assert";
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { installFakeSupabase } from "./test-helpers/fake-supabase";

const lire = (p: string) => readFileSync(join(import.meta.dirname, "..", p), "utf8");
let ok = 0;
let ko = 0;
const test = async (nom: string, fn: () => void | Promise<void>) => {
  try { await fn(); ok++; console.log(`OK   ${nom}`); } catch (e) { ko++; console.log(`FAIL ${nom}\n     ${e instanceof Error ? e.message : String(e)}`); }
};
for (const k of ["SMTP_HOST", "SMTP_USER", "SMTP_PASSWORD", "TURNSTILE_SECRET_KEY"]) delete process.env[k];
// Sans cle, le refus d'une adresse ne se lit pas et rien n'est cree (G1).
process.env.FIELD_ENCRYPTION_KEY = randomBytes(32).toString("base64");
const db = installFakeSupabase();
const R = await import("@/lib/crm/recherche-acquereur");
const AP = await import("@/lib/crm/avant-premiere");
const F = await import("@/lib/crm/rendez-vous-vendeur");
const route = await import("@/app/api/liste-attente/route");
const biens = await import("@/app/admin/properties/actions");
const { adminLuPlaces } = await import("@/lib/admin/property-location");
const { estCommune } = await import("@/lib/crm/contacts");
const { supabaseService } = await import("@/lib/supabase-service");
const { openLead } = await import("@/lib/security/lead-crypto");
const vider = () => { for (const k of Object.keys(db.tables)) delete db.tables[k]; db.missing.clear(); db.calls.length = 0; };
const places = adminLuPlaces();
const lieu = (n: string) => { const p = places.find((x) => x.name === n)!; return { name: p.name, commune: p.commune }; };
const BONNE = { projet: "achat", types: ["maison"], lieux: [lieu("Kleinbettingen"), lieu("Mamer")], budget: 900000, chambres: 3, delai: "annee" };
const NOW = new Date("2026-12-25T08:00:00.000Z");
const BIEN = "00000000-0000-4000-8000-000000000101";
const ENVOI = "00000000-0000-4000-8000-000000000201";
const LEAD = "00000000-0000-4000-8000-000000000301";

await test("recherche : listes fermees, localites officielles seulement", () => {
  assert.deepEqual(R.lireRecherche(BONNE, places), BONNE);
  for (const [k, v] of Object.entries({ projet: "echange", types: [], lieux: [{ name: "Atlantide", commune: "Mamer" }], budget: 12.5, chambres: 40, delai: "demain" })) assert.equal(R.lireRecherche({ ...BONNE, [k]: v }, places), null, k);
  assert.equal(R.lireRecherche({ ...BONNE, lieux: Array(11).fill(lieu("Mamer")) }, places), null);
  assert.deepEqual(R.communesDe(R.lireRecherche(BONNE, places)!), ["Steinfort", "Mamer"]);
});

await test("chaque localite proposee mene a une commune acceptee par la fiche contact", () => {
  const perdues = places.filter((p) => { const c = R.communesDe({ ...BONNE, lieux: [p] } as never); return c.length !== 1 || !estCommune(c[0]); });
  assert.deepEqual(perdues.map((p) => p.name), []);
});

const envoyer = (corps: Record<string, unknown>) => route.POST(new Request("http://test/api/liste-attente", { method: "POST", headers: { "content-type": "application/json", "x-forwarded-for": `203.0.113.${Math.floor(Math.random() * 250)}` }, body: JSON.stringify({ first_name: "Client", last_name: "Exemple 1", email: "exemple1@domaine-test.lu", lang: "fr", rgpd_consent: true, ...corps }) }));
await test("inscription : criteres et accord date enregistres ; sans accord ou critere faux, refus", async () => {
  vider();
  assert.equal((await envoyer({ recherche: BONNE, rgpd_consent: false })).status, 400);
  assert.equal((await envoyer({ recherche: { ...BONNE, delai: "x" } })).status, 400);
  assert.equal((db.tables.leads ?? []).length, 0);
  const r = await envoyer({ recherche: BONNE });
  assert.equal(r.status, 200);
  const range = db.tables.leads[0] as { message: string };
  // Chiffre dans la base, puis rouvert comme le fait l'admin : les criteres
  // sont toujours controles, jamais sautes.
  assert.match(range.message, /^f1:/, "message chiffre dans la base");
  const l = openLead(range);
  assert.deepEqual(R.criteresDuMessage(l.message, places), BONNE);
  assert.match(l.message, /^\[AVANT_PREMIERE\] accord donné le 20\d\d-/m);
  assert.match(l.message, /Kleinbettingen, Mamer/);
  assert.doesNotMatch(l.message, /BUDGET_VALIDE/);
});

const attente = (envoi: Record<string, unknown> | null, plus: Record<string, unknown> = {}) => { vider(); db.tables.bien_avant_premiere = [{ bien_id: BIEN, envoi_id: envoi ? ENVOI : null, statut: "en_attente", publier_apres: "2026-12-25T09:00:00.000Z", ...plus }]; if (envoi) db.tables.email_envois = [{ id: ENVOI, statut: "termine", lance_le: null, ...envoi }]; };
await test("24 heures comptees depuis le DEPART de l'e-mail, pas sa preparation", async () => {
  const etat = async () => AP.attenteAvantPremiere(supabaseService(), BIEN, NOW);
  attente({ lance_le: "2026-12-24T20:00:00.000Z" }); assert.deepEqual(await etat(), { etat: "attente", jusqua: "2026-12-25T20:00:00.000Z" });
  attente({ lance_le: "2026-12-24T07:59:00.000Z" }); assert.deepEqual(await etat(), { etat: "libre" });
  attente({ statut: "brouillon" }); assert.deepEqual(await etat(), { etat: "a_envoyer" });
  // Defaut 8 du controle : compte depuis le DERNIER e-mail, et rien tant que l'envoi n'est pas fini.
  attente({ statut: "en_cours", lance_le: "2026-12-23T20:00:00.000Z" }); assert.deepEqual(await etat(), { etat: "en_cours" }, "envoi pas fini : le bien attend");
  attente({ lance_le: "2026-12-23T20:00:00.000Z", dernier_envoi_le: "2026-12-24T16:00:00.000Z", termine_le: "2026-12-24T16:01:00.000Z" }); assert.deepEqual(await etat(), { etat: "attente", jusqua: "2026-12-25T16:01:00.000Z" }, "repris 20 h apres : 24 h depuis la fin");
  attente({ statut: "annule" }); assert.deepEqual(await etat(), { etat: "libre" });
  attente(null); assert.equal((await etat()).etat, "attente");
  attente(null, { statut: "annule" }); assert.deepEqual(await etat(), { etat: "libre" });
  vider(); db.missing.add("bien_avant_premiere"); assert.deepEqual(await etat(), { etat: "libre" }, "sans SQL 60 : comme avant");
});

await test("publication refusee pendant l'attente, possible apres annulation", async () => {
  attente({ lance_le: new Date().toISOString() });
  db.tables.properties = [{ id: BIEN, slug: "bien-exemple", is_published: false }];
  as("admin");
  const r = await biens.setPropertyPublished(BIEN, true);
  assert.equal(r.ok, false);
  assert.equal(db.tables.properties[0].is_published, false);
  assert.ok(await AP.annulerAvantPremiere(supabaseService(), BIEN));
  assert.deepEqual(await AP.attenteAvantPremiere(supabaseService(), BIEN), { etat: "libre" });
  const src = lire("app/admin/properties/actions.ts");
  assert.equal((src.match(/refusAvantPremiere\(id\)/g) ?? []).length, 3, "bouton, formulaire du bien et restauration");
});

await test("defaut 7 du controle : restaurer un bien archive ne contourne pas l'attente", async () => {
  attente({ lance_le: new Date().toISOString() });
  db.tables.properties = [{ id: BIEN, slug: "bien-exemple", is_published: false, archived_at: "2026-12-20T00:00:00.000Z" }];
  as("admin");
  const r = await biens.restoreProperty(BIEN);
  assert.equal(r.ok, false);
  assert.equal(db.tables.properties[0].is_published, false, "toujours hors ligne");
});

await test("inscription vers contact : recherche et date de l'accord reprises ; desinscrit ou doublon : rien", async () => {
  const recu: Record<string, unknown>[] = [];
  const enregistrer = (async (_s: unknown, _q: string, x: Record<string, unknown>) => { recu.push(x); db.tables.crm_contacts = [{ id: "1", reference: "C-2026-0001" }]; return { ok: true, valeur: { reference: "C-2026-0001", sql50: true } }; }) as never;
  const poser = (message: string) => { vider(); recu.length = 0; db.tables.leads = [{ id: LEAD, type: "waitlist", email: "exemple1@domaine-test.lu", first_name: "Client", last_name: "Exemple 1", lang: "de", message, source: "waitlist-home", rgpd_consent_at: "2026-12-01T10:00:00.000Z" }]; };
  const msg = `[BUDGET] 900 000 €\n\n${R.ligneCriteres(BONNE as never)}\n[AVANT_PREMIERE] accord donné le 2026-12-01T10:00:00.000Z\n[OBJET] x`;
  poser(msg);
  assert.deepEqual(await AP.contactDepuisInscription(supabaseService(), "admin", LEAD, enregistrer), { ok: true, reference: "C-2026-0001" });
  assert.deepEqual([recu[0].projet, recu[0].types_bien, recu[0].communes, recu[0].chambres_min, recu[0].budget_max, recu[0].consentement_offres, recu[0].langue], ["achat", ["maison"], ["Steinfort", "Mamer"], 3, 900000, true, "de"]);
  assert.equal(db.tables.crm_contacts[0].consentement_le, "2026-12-01");
  const { validerSaisie } = await import("@/lib/crm/contacts");
  assert.equal(validerSaisie(recu[0] as never).ok, true, "accepte par la fiche contact");
  // F11 : une date ecrite dans le message, par n'importe qui, n'est pas un accord.
  poser(msg); db.tables.leads[0].rgpd_consent_at = null;
  assert.equal((await AP.contactDepuisInscription(supabaseService(), "admin", LEAD, enregistrer)).ok, true);
  assert.equal("consentement_offres" in recu[0], false, "sans date du serveur : a demander");
  poser(msg); db.tables.email_preferences = [{ email: "exemple1@domaine-test.lu", unsubscribed_all: true }];
  assert.deepEqual(await AP.contactDepuisInscription(supabaseService(), "admin", LEAD, enregistrer), { ok: false, erreur: "desinscrit" });
  poser("[RECHERCHE]\nancien texte libre");
  assert.deepEqual(await AP.contactDepuisInscription(supabaseService(), "admin", LEAD, enregistrer), { ok: false, erreur: "sans_criteres" });
  assert.equal(recu.length, 0);
});

await test("desinscription du site : la fiche contact passe en refus ; jeton encore abonne : rien", async () => {
  vider();
  const { reporterRefus } = await import("@/lib/email/refus");
  const { empreinteEmail } = await import("@/lib/conformite/chiffrement");
  db.tables.email_preferences = [{ token: "a", email: "exemple1@domaine-test.lu", unsubscribed_all: true }, { token: "b", email: "exemple2@domaine-test.lu", unsubscribed_all: false }];
  db.rpc.email_preferences_get = (a) => db.tables.email_preferences.filter((l) => l.token === a.p_token);
  db.tables.crm_contacts = [1, 2].map((n) => ({ id: String(n), empreinte_email: empreinteEmail(`exemple${n}@domaine-test.lu`), consentement_offres: true }));
  assert.equal(await reporterRefus(supabaseService(), "a"), true);
  assert.equal(await reporterRefus(supabaseService(), "b"), false);
  assert.deepEqual(db.tables.crm_contacts.map((c) => c.consentement_offres), [false, true]);
  for (const f of ["app/api/email-preferences/route.ts", "app/api/email-preferences/un-clic/[token]/route.ts"]) assert.match(lire(f), /reporterRefus\(supabaseService\(\)/, f);
});

const liste = (n: number, plus: (i: number) => Record<string, unknown> = () => ({})) => {
  const l = Array.from({ length: n }, (_, i) => ({ id: String(i), reference: `C-2026-${1000 + i}`, nom: `Exemple ${i}`, prenom: "Client", langue: "fr", projet: "achat", accord: "oui", anonymise: false, a_anonymiser: false, dernier_contact_le: "2026-11-01", cree_le: "2026-11-01", recherche: { types: ["maison"], communes: ["Mamer"], chambres_min: 3, budget_min: null, budget_max: 912345 + i }, ...plus(i) }));
  return { lignes: l, contacts: new Map(l.map((x) => [x.id, { projet: x.projet, types_bien: ["maison"], communes: ["Mamer"], chambres_min: 3, budget_min: null, budget_max: 912345 }])) } as never;
};
const bien = { id: "b", reference: "B", titre: null, commune: "Mamer", ville: "Mamer", prix: 850000, chambres: 4, type_slug: "maison", transaction: "sale", pays: "LU" };
await test("fiche vendeur : zero reste zero, sous trois aucun detail, jamais d'identite", () => {
  assert.deepEqual(F.ficheRendezVous(liste(0), bien, NOW), { total: 0, detail: null });
  assert.deepEqual(F.ficheRendezVous(liste(2), bien, NOW), { total: 2, detail: null });
  const f = F.ficheRendezVous(liste(4), bien, NOW);
  assert.equal(f.total, 4);
  assert.deepEqual(f.detail, { types: [{ cle: "maison", n: 4 }], chambres: [{ cle: "3", n: 4 }], budgets: [{ max: 1000000, n: 4 }] });
  assert.doesNotMatch(JSON.stringify(f), /Exemple|C-2026/);
});
await test("fiche vendeur : recherches anciennes, refusees ou de location exclues ; petit groupe masque", () => {
  assert.equal(F.ficheRendezVous(liste(4, (i) => (i === 0 ? { dernier_contact_le: "2025-06-01" } : {})), bien, NOW).total, 3);
  assert.equal(F.ficheRendezVous(liste(4, (i) => (i === 0 ? { accord: "non" } : {})), bien, NOW).total, 3);
  assert.equal(F.ficheRendezVous(liste(4, (i) => (i < 2 ? { projet: "location" } : {})), bien, NOW).total, 2);
  const f = F.ficheRendezVous(liste(4, (i) => (i === 0 ? { recherche: { types: ["terrain"], communes: ["Mamer"], chambres_min: 6, budget_min: null, budget_max: 5000000 } } : {})), bien, NOW);
  assert.deepEqual(f.detail!.types, [{ cle: "maison", n: 3 }]);
  assert.deepEqual(f.detail!.budgets.map((b) => b.max), [1000000]);
});

console.log(`\n${ok} OK, ${ko} ECHEC`);
if (ko) process.exit(1);
