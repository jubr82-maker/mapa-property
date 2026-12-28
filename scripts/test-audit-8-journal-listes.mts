// Audit du 28 dec. 2026, lot 8, defauts IA1 et IA63 : deux ecrans de l'admin
// montraient des noms de clients dechiffres sans ligne au journal des acces
// (page Activite, contacts compatibles sur la fiche d'un bien).
// Fausse base en memoire, personnes inventees, aucun reseau.
// Lancement :
//   node --import ./scripts/test-helpers/no-network.mjs --import tsx scripts/test-audit-8-journal-listes.mts
import { ADMIN, as } from "./test-helpers/fake-next";
import { strict as assert } from "node:assert";
import { randomBytes } from "node:crypto";
import { installFakeSupabase } from "./test-helpers/fake-supabase";

let ok = 0;
let ko = 0;
const test = async (nom: string, fn: () => void | Promise<void>) => {
  try {
    await fn();
    ok++;
    console.log(`PASS ${nom}`);
  } catch (e) {
    ko++;
    console.log(`FAIL ${nom}\n  ${e instanceof Error ? e.message.slice(0, 400) : e}`);
  }
};

process.env.FIELD_ENCRYPTION_KEY = randomBytes(32).toString("base64");
const db = installFakeSupabase({});
db.evalOr = true;
type Ligne = Record<string, unknown>;
const journal: Ligne[] = [];
db.rpc.security_journal_add = (a) => {
  journal.push(a);
  return null;
};
const { scellerFormulaire } = await import("../lib/security/formulaires-crypto");
const { sceller } = await import("../lib/conformite/chiffrement");
const { resetJournalMemory } = await import("../lib/security/journal");
const Activite = (await import("../app/admin/activite/page")).default;
const { CompatiblesBien } = await import("../app/admin/properties/[id]/_compatibles/CompatiblesBien");
as("admin");

const vider = () => {
  for (const k of Object.keys(db.tables)) delete db.tables[k];
  journal.length = 0;
  resetJournalMemory();
};
const hier = new Date(Date.now() - 86_400_000).toISOString();
const lead = (n: number): Ligne => ({ id: `00000000-0000-4000-8000-0000000081${String(n).padStart(2, "0")}`, created_at: hier, type: "contact", source: "contact", workflow_history: [], ...scellerFormulaire("leads", { first_name: "Client", last_name: `Exemple ${n}`, email: `exemple8${n}@domaine-test.lu` }) });

await test("page Activite : des noms affiches donnent une ligne « liste » avec leur nombre", async () => {
  vider();
  db.tables.leads = [lead(1), lead(2), lead(3)];
  await Activite();
  const l = journal.filter((x) => x.p_action === "list");
  assert.equal(l.length, 1, `${l.length} ligne(s) au journal`);
  assert.equal(l[0].p_actor, ADMIN.email);
  assert.equal(l[0].p_count, 3);
  assert.equal(l[0].p_target_type, "leads");
  assert.ok(!JSON.stringify(journal).includes("Exemple"), "un nom est dans le journal");
});
await test("page Activite : jamais plus que les 50 lignes montrees", async () => {
  vider();
  db.tables.leads = Array.from({ length: 60 }, (_, i) => lead(i));
  await Activite();
  assert.equal(journal.find((x) => x.p_action === "list")?.p_count, 50);
});
await test("page Activite sans demande : aucun nom, aucune ligne", async () => {
  vider();
  await Activite();
  assert.equal(journal.length, 0);
});

const BIEN = "00000000-0000-4000-8000-000000008200";
const contact = (n: number): Ligne => ({
  id: `00000000-0000-4000-8000-00000000830${n}`, reference: `C-2026-083${n}`, cree_le: hier, type_contact: "personne_physique", langue: "fr", roles: ["acheteur"], projet: "acheter", types_bien: ["maison"], communes: ["Mamer"], options_bien: [],
  budget_min: null, budget_max: 900000, fusionne_dans: null, consentement_offres: true, consentement_le: hier, anonymise_le: null, saluer_prenom: false,
  ...sceller("crm_contacts", { nom: `Exemple ${n}`, prenom: "Client", telephone: null, email: `exemple83${n}@domaine-test.lu` }),
});
/** Textes et adresses d'un rendu, sans suivre les composants. */
const textes = (v: unknown, vus = new Set<unknown>()): string[] => {
  if (typeof v === "string") return [v];
  if (!v || typeof v !== "object" || vus.has(v)) return [];
  vus.add(v);
  if (Array.isArray(v)) return v.flatMap((x) => textes(x, vus));
  return textes(Object.values((v as { props?: object }).props ?? {}), vus);
};
await test("fiche d'un bien : les contacts compatibles montres sont notes au journal", async () => {
  vider();
  db.tables.properties = [{ id: BIEN, slug: "bien-exemple", title_fr: "Maison exemple", transaction: "sale", property_type: "maison", city: "Mamer", country: "LU", price: 800000, bedrooms: 3, living_surface: 150, status: "published", is_published: true }];
  db.tables.crm_contacts = [contact(1), contact(2)];
  const vue = await CompatiblesBien({ bienId: BIEN, publie: true });
  const montres = [1, 2].filter((n) => textes(vue).includes(`/admin/contacts/C-2026-083${n}`)).length;
  assert.ok(montres > 0, "jeu d'essai sans contact compatible");
  const l = journal.filter((x) => x.p_action === "list" && x.p_target_type === "contacts");
  assert.equal(l.length, 1, `${l.length} ligne(s) au journal`);
  assert.equal(l[0].p_count, montres);
  assert.equal(l[0].p_target_id, BIEN);
});
await test("fiche d'un bien sans contact compatible : aucune ligne", async () => {
  vider();
  db.tables.properties = [{ id: BIEN, slug: "bien-exemple", title_fr: "Maison exemple", transaction: "sale", property_type: "maison", city: "Mamer", country: "LU", price: 800000, status: "published", is_published: true }];
  await CompatiblesBien({ bienId: BIEN, publie: true });
  assert.equal(journal.length, 0);
});

console.log(`\n${ok} PASS, ${ko} FAIL`);
process.exit(ko ? 1 : 0);
