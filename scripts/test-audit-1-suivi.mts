// Audit du 28 dec. 2026, lot 1 : leads, mandats et recherches.
// IA82 (notes d'un lead), IA58 et C11 (mandat disparu), A21 et C13 (journal),
// IA59, IA60, D32, IA47, IA91, IA48, C22, IA62, IA84.
// Actions et pages s'executent sur la fausse base : aucun reseau, aucune cle,
// personnes inventees.
//   node --import ./scripts/test-helpers/no-network.mjs --import tsx scripts/test-audit-1-suivi.mts
import { as } from "./test-helpers/fake-next";
import { strict as assert } from "node:assert";
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { installFakeSupabase } from "./test-helpers/fake-supabase";
import { installerPanneLecture } from "./test-helpers/panne-lecture";

const lire = (p: string) => readFileSync(join(import.meta.dirname, "..", p), "utf8");
let ok = 0;
let ko = 0;
const test = async (nom: string, fn: () => void | Promise<void>) => {
  try {
    await fn();
    ok++;
    console.log(`PASS ${nom}`);
  } catch (e) {
    ko++;
    console.log(`FAIL ${nom}\n  ${e instanceof Error ? e.message.slice(0, 500) : e}`);
  }
};

type Ligne = Record<string, unknown>;
process.env.FIELD_ENCRYPTION_KEY = randomBytes(32).toString("base64");
const db = installFakeSupabase({ leads: [], mandats: [], property_searches: [], property_search_private: [], security_journal: [], bo_audit_log: [], admin_alerts: [], alertes: [] });
const panne = installerPanneLecture();
const journal = () => db.tables.security_journal;
db.rpc.security_journal_add = (a) => void journal().push({ action: a.p_action, detail: a.p_detail, target_type: a.p_target_type, target_id: a.p_target_id, item_count: a.p_count, created_at: new Date().toISOString() });

const J = await import("../lib/security/journal");
const leads = (await import("../app/admin/leads/actions")) as Record<string, (...a: unknown[]) => Promise<Ligne>>;
const mandats = await import("../app/admin/mandats/actions");
const recherches = await import("../app/admin/recherches/actions");
const { default: PageLeads } = await import("../app/admin/leads/page");
const { default: PageLead } = await import("../app/admin/leads/[id]/page");
const { default: PageMandats } = await import("../app/admin/mandats/page");
const { default: PageMandat } = await import("../app/admin/mandats/[id]/page");
const { default: PageRecherches } = await import("../app/admin/recherches/page");

const ID = "00000000-0000-4000-8000-000000000401";
const ABSENT = "00000000-0000-4000-8000-000000000499";
const uuid = (n: number) => `00000000-0000-4000-9000-${String(n).padStart(12, "0")}`;
const lead = (plus: Ligne = {}): Ligne => ({ id: ID, created_at: "2026-12-01T08:00:00Z", first_name: "Personne", last_name: "Inventee", email: "exemple401@domaine-test.lu", phone: "+352 000 000 401", country: "LU", city: "Villefictive", type: "mandate_simple", source: "site", subject: null, message: "Texte invente", status: "new", property_ref: null, notes: null, workflow_status: "new", admin_notes: null, workflow_history: [], next_follow_up: null, rgpd_consent_at: null, ...plus });
const mandat = (plus: Ligne = {}): Ligne => ({ id: ID, created_at: "2026-12-01T08:00:00Z", client_name: "Personne Inventee", client_email: "exemple401@domaine-test.lu", type_transaction: "vente", status: "actif", workflow_status: "new", workflow_history: [], zones: [], ...plus });
const remettre = () => {
  for (const t of ["leads", "mandats", "property_searches", "property_search_private", "security_journal"]) db.tables[t] = [];
  db.missing.clear();
  panne.tables.clear();
  J.resetJournalMemory();
  as("admin");
};
function textes(n: unknown, out: string[] = [], vus = new Set<object>()): string[] {
  if (typeof n === "string") out.push(n);
  else if (typeof n === "number") out.push(String(n));
  else if (n && typeof n === "object" && !vus.has(n)) {
    vus.add(n);
    for (const [k, v] of Object.entries(n)) if (k !== "_owner" && k !== "_store") textes(v, out, vus);
  }
  return out;
}
const ouvrir = (page: unknown, sp: Ligne = {}) => (page as (p: unknown) => Promise<unknown>)({ params: Promise.resolve({ id: ID }), searchParams: Promise.resolve(sp) });
/** Rend « introuvable », ou les textes de la page. */
const issue = async (p: Promise<unknown>): Promise<string> => {
  try {
    return textes(await p).join("\n");
  } catch {
    return "introuvable";
  }
};
const composants = (n: unknown, out: string[] = [], vus = new Set<object>()): string[] => {
  if (n && typeof n === "object" && !vus.has(n)) {
    vus.add(n);
    const type = (n as { type?: unknown }).type;
    if (typeof type === "function") out.push(type.name);
    for (const [k, v] of Object.entries(n)) if (k !== "_owner" && k !== "_store") composants(v, out, vus);
  }
  return out;
};

await test("IA82 : plus aucune action ne remplace la note d'un lead ; la liste ajoute au suivi", async () => {
  remettre();
  assert.equal("updateLeadNotes" in leads, false);
  const table = lire("components/admin/LeadsTable.tsx");
  assert.ok(!table.includes("updateLeadNotes"));
  assert.equal((table.match(/addAdminNote\(lead\.id/g) ?? []).length, 2, "ordinateur et telephone");
  db.tables.leads.push(lead({ notes: "Ancienne note inventee" }));
  assert.equal((await leads.addAdminNote(ID, "Premiere note")).ok, true);
  assert.equal((await leads.addAdminNote(ID, "Seconde note")).ok, true);
  assert.equal((db.tables.leads[0].workflow_history as unknown[]).length, 2);
  assert.equal(db.tables.leads[0].notes, "Ancienne note inventee");
});
await test("IA82 : l'ancienne note reste visible sur la fiche apres une note de suivi", async () => {
  remettre();
  db.tables.leads.push(lead({ notes: "Ancienne note inventee", admin_notes: "Note de suivi" }));
  const t = await issue(ouvrir(PageLead));
  assert.ok(t.includes("Ancienne note inventee") && t.includes("Note de suivi"));
});
await test("IA58, C11 : modifier ou supprimer un mandat qui n'existe plus n'est jamais « enregistre »", async () => {
  remettre();
  assert.equal((await mandats.updateMandat(ABSENT, { notes: "x" })).ok, false);
  assert.equal((await mandats.deleteMandat(ABSENT)).ok, false);
  assert.equal(journal().length, 0, "rien n'a change : aucune ligne au journal");
});
await test("A21, C13 : conversion d'un lead et modification d'un mandat notees au journal, sans donnee", async () => {
  remettre();
  db.tables.leads.push(lead());
  const r = await leads.convertLeadToMandat(ID);
  assert.equal(r.ok, true);
  db.tables.mandats[0].id = uuid(1);
  assert.equal((await mandats.updateMandat(uuid(1), { notes: "Note inventee" })).ok, true);
  assert.deepEqual(journal().map((l) => [l.detail, l.target_type]), [["lead_converti", "mandats"], ["mandat_modifie", "mandats"]]);
  assert.ok(!/Inventee|exemple401|Villefictive/.test(JSON.stringify(journal())));
  for (const l of ["fr", "en", "de"]) {
    const ns = JSON.parse(lire(`messages/${l}.json`));
    for (const k of ["detail_lead_converti", "detail_mandat_modifie"]) assert.ok(ns.admin_security_journal[k], `${l} ${k}`);
    assert.ok(ns.admin_workflow.list_cut, `${l} list_cut`);
    assert.ok(ns.admin_contacts.refus.lecture, `${l} refus.lecture`);
  }
});
await test("IA59 : la ville du client n'est plus recopiee comme adresse du bien", async () => {
  remettre();
  db.tables.leads.push(lead());
  await leads.convertLeadToMandat(ID);
  const { ouvrirFormulaire } = await import("../lib/security/formulaires-crypto");
  const m = ouvrirFormulaire("mandats", db.tables.mandats[0]) as Ligne;
  assert.deepEqual([m.client_city, m.bien_adresse ?? null], ["Villefictive", null]);
});
await test("IA60 : un accord date en base n'est plus affiche « sans accord »", async () => {
  remettre();
  db.tables.leads.push(lead({ rgpd_consent_at: "2026-12-01T08:00:00Z" }));
  const { default: fr } = await import("../messages/fr.json");
  const t = await issue(ouvrir(PageLeads));
  assert.ok(!t.split("\n").includes((fr as never as { admin_leads: { rgpd_no: string } }).admin_leads.rgpd_no));
  // La fausse base rend toutes les colonnes : la colonne doit aussi etre demandee.
  assert.ok(/subject,rgpd_consent_at`/.test(lire("app/admin/leads/page.tsx")), "colonne demandee");
});
await test("D32 : un echec d'export ne montre jamais le message technique brut", async () => {
  remettre();
  db.tables.leads.push(lead());
  db.tables.mandats.push(mandat());
  const avant = db.rpc.security_journal_add;
  const vrai = globalThis.fetch;
  globalThis.fetch = (async (i: RequestInfo | URL, init?: RequestInit) => {
    if (String(i instanceof Request ? i.url : i).includes("rpc/")) throw new Error("Key (email)=(exemple401@domaine-test.lu)");
    return vrai(i, init);
  }) as typeof fetch;
  try {
    for (const r of [await leads.exportLead(ID), await mandats.exportMandat(ID)] as { ok: boolean; error?: string }[]) {
      assert.equal(r.ok, false);
      assert.ok(!/exemple401|Key \(|journal_unavailable/.test(String(r.error)), String(r.error));
    }
  } finally {
    globalThis.fetch = vrai;
    db.rpc.security_journal_add = avant;
  }
  assert.ok(!/detail: \(e as Error\)|detail\.slice\(0, 200\)/.test(["leads", "mandats", "recherches"].map((d) => lire(`app/admin/${d}/actions.ts`)).join("")));
});
await test("IA47 : 1 200 leads et 1 200 mandats, totaux justes, et la coupure de l'affichage est dite", async () => {
  remettre();
  for (let i = 0; i < 1200; i++) {
    db.tables.leads.push(lead({ id: uuid(i), created_at: new Date(Date.UTC(2026, 0, 1) + i * 60_000).toISOString() }));
    db.tables.mandats.push(mandat({ id: uuid(i), created_at: new Date(Date.UTC(2026, 0, 1) + i * 60_000).toISOString() }));
  }
  const l = await issue(ouvrir(PageLeads));
  const m = await issue(ouvrir(PageMandats));
  assert.ok(/1200/.test(l) && /1200/.test(m));
  assert.ok(journal().every((x) => x.item_count === 1200), JSON.stringify(journal().map((x) => x.item_count)));
  assert.ok(composants(await ouvrir(PageLeads)).includes("ListeCoupee"), "leads : la coupure est dite");
});
await test("IA48 : une panne de lecture n'est pas une page introuvable ; une fiche absente l'est", async () => {
  remettre();
  db.tables.leads.push(lead());
  db.tables.mandats.push(mandat());
  panne.tables.add("leads").add("mandats");
  for (const p of [PageLead, PageMandat]) assert.ok(composants(await ouvrir(p).catch(() => null)).includes("LectureImpossible"));
  panne.tables.clear();
  db.tables.leads = [];
  db.tables.mandats = [];
  for (const p of [PageLead, PageMandat]) assert.equal(await issue(ouvrir(p)), "introuvable");
});
await test("C22, IA91 : la page Recherches note aussi les noms de mandats montres, et les lit tous", async () => {
  remettre();
  for (let i = 0; i < 60; i++) db.tables.mandats.push(mandat({ id: uuid(i), type_transaction: "recherche" }));
  await ouvrir(PageRecherches);
  assert.deepEqual(journal().map((l) => [l.action, l.target_type, l.item_count]), [["list", "property_searches", 0], ["list", "mandats", 60]]);
  panne.tables.add("mandats");
  assert.ok(composants(await ouvrir(PageRecherches)).includes("ErreurExpliquee"), "mandats illisibles : dit");
});
await test("IA62 : une relance du jour n'est pas « en retard » entre minuit et 2 h", async () => {
  assert.ok(!/setHours\(0, 0, 0, 0\)/.test(lire("app/admin/mandats/MandatsListe.tsx")));
});

const t3 = { fr: "", en: "", de: "" };
const saisie = (plus: Ligne = {}) => ({ transaction: "sale", property_type: "maison", communes: ["Mamer"], bedrooms_min: null, surface_min: null, land_min: null, delay: null, criteria: t3, titles: t3, descriptions: t3, auto: {}, consent: true, client: { name: "Personne Inventee", email: "", phone: "", budget_exact: 800000, current_address: "", notes: "", source_mandate_id: null }, version: null, ...plus }) as never;
await test("IA84 : la partie client echoue, la recherche a moitie creee est retiree ; pas de doublon au second essai", async () => {
  remettre();
  db.missing.add("property_search_private");
  assert.equal((await recherches.saveSearch(null, saisie())).ok, false);
  assert.equal(db.tables.property_searches.length, 0);
  db.missing.clear();
  assert.equal((await recherches.saveSearch(null, saisie())).ok, true);
  assert.equal(db.tables.property_searches.length, 1);
});
await test("IA84 : references illisibles, rien n'est cree ; la date de l'accord d'origine est gardee", async () => {
  remettre();
  panne.tables.add("property_searches");
  assert.equal((await recherches.saveSearch(null, saisie())).ok, false);
  assert.equal(db.tables.property_searches.length, 0);
  panne.tables.clear();
  const r = await recherches.saveSearch(null, saisie());
  assert.ok(r.ok);
  db.tables.property_searches[0].id = ID;
  db.tables.property_search_private[0].search_id = ID;
  db.tables.property_searches[0].consent_at = "2026-11-01T08:00:00.000Z";
  const r2 = await recherches.saveSearch(ID, saisie({ version: (r as { version: string }).version }));
  assert.ok(r2.ok, JSON.stringify(r2));
  assert.equal(db.tables.property_searches[0].consent_at, "2026-11-01T08:00:00.000Z");
  const r3 = await recherches.saveSearch(ID, saisie({ version: (r2 as { version: string }).version, consent: false }));
  assert.ok(r3.ok);
  const r4 = await recherches.saveSearch(ID, saisie({ version: (r3 as { version: string }).version }));
  assert.ok(r4.ok);
  assert.notEqual(db.tables.property_searches[0].consent_at, "2026-11-01T08:00:00.000Z", "accord retire puis redonne : nouvelle date");
});

console.log(`\n${ok} PASS, ${ko} FAIL`);
process.exit(ko ? 1 : 0);
