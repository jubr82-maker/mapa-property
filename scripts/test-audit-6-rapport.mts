// Audit du 28 decembre 2026, lot 6 : rapport du jour (I148, I190) et controle
// de sante du site (I8, F19, D17). Une lecture ratee, un nombre absent ou un
// controle trop ancien donnent orange, jamais vert.
// Sans reseau, fausse base en memoire, donnees inventees.
// Lancement :
//   node --import ./scripts/test-helpers/no-network.mjs --import tsx scripts/test-audit-6-rapport.mts
import { as } from "./test-helpers/fake-next";
import { strict as assert } from "node:assert";
import { randomBytes } from "node:crypto";
import { installFakeSupabase } from "./test-helpers/fake-supabase";
import { installerPanneLecture } from "./test-helpers/panne-lecture";

process.env.FIELD_ENCRYPTION_KEY = randomBytes(32).toString("base64");
delete process.env.SMTP_HOST;
const vides = ["securite_evenements", "security_journal", "admin_connections", "admin_auth_log", "controles_fuite", "claude_usage", "cron_runs", "controle_runs", "sanctions_listes", "kyc_alertes", "kyc_dossiers", "kyc_copies_hors_ligne", "crm_contacts", "email_envois", "bo_audit_log", "properties"];
const db = installFakeSupabase(Object.fromEntries(vides.map((t) => [t, []])));
// La vraie base rend 1 000 lignes au plus par lecture, meme avec un limit plus grand.
const suite = globalThis.fetch;
globalThis.fetch = (async (u: RequestInfo | URL, init?: RequestInit) => {
  const r = await suite(u, init);
  if ((init?.method ?? "GET") !== "GET" || !r.headers.get("content-type")?.includes("json")) return r;
  const corps = await r.clone().json();
  return Array.isArray(corps) && corps.length > 1000 ? new Response(JSON.stringify(corps.slice(0, 1000)), { status: r.status, headers: r.headers }) : r;
}) as typeof fetch;
const panne = installerPanneLecture();
const rq = await import("../lib/security/rapport-quotidien");
const { supabaseService } = await import("../lib/supabase-service");
const { CONTROLES_FUITE } = await import("../lib/security/controle-fuite");

let reussis = 0;
let echecs = 0;
const test = async (nom: string, fn: () => void | Promise<void>) => {
  panne.tables.clear();
  try {
    await fn();
    reussis++;
    console.log(`OK   ${nom}`);
  } catch (e) {
    echecs++;
    console.log(`FAIL ${nom}\n     ${(e instanceof Error ? e.message : String(e)).slice(0, 400)}`);
  }
};

const MAINTENANT = new Date("2026-12-15T06:00:00Z");
const ilYA = (heures: number) => new Date(MAINTENANT.getTime() - heures * 3_600_000).toISOString();
const fuite = (heures: number) => {
  db.tables.controles_fuite = CONTROLES_FUITE.map((controle, i) => ({ id: i + 1, controle, etat: "vert", fait_le: ilYA(heures), detail: {} }));
};
const site = (heures: number) => {
  db.tables.controle_runs = ["site", "google"].map((kind, i) => ({ id: i + 1, kind, state: "done", started_at: ilYA(heures), finished_at: ilYA(heures), counters: { aCorriger: 0 } }));
};
fuite(1);
site(24);
const etat = async (cle: string) => {
  const r = await rq.construireRapport(supabaseService(), MAINTENANT);
  assert.ok(rq.rapportSansDonnee(r));
  return r.blocs.flatMap((b) => b.lignes).find((l) => l.cle === cle)!;
};

await test("I148 : tout est lu et recent, les lignes sont vertes (le controle ne force pas orange)", async () => {
  for (const c of ["alertes", "connexions", "exports", "fiche_piege", "controle_fuite", "cles_code", "controle_site", "controle_google", "fetes_brouillon", "biens_contacts"]) assert.equal((await etat(c)).etat, "vert", c);
});
await test("I148 : une lecture en panne donne orange, jamais vert ni zero", async () => {
  for (const [table, cles] of [
    ["securite_evenements", ["alertes", "exports", "fiche_piege"]],
    ["admin_connections", ["connexions"]],
    ["admin_auth_log", ["connexions"]],
    ["controles_fuite", ["controle_fuite", "cles_code", "fiche_piege"]],
    ["email_envois", ["fetes_brouillon"]],
    ["bo_audit_log", ["biens_contacts"]],
  ] as const) {
    panne.tables.clear();
    panne.tables.add(table);
    for (const c of cles) assert.equal((await etat(c)).etat, "orange", `${c} avec ${table} en panne`);
  }
  panne.tables.clear();
  panne.tables.add("email_envois");
  assert.equal((await etat("fetes_brouillon")).valeurs.nombre, null, "une panne n'est pas « zero brouillon »");
  panne.tables.clear();
  panne.tables.add("bo_audit_log");
  assert.equal((await etat("biens_contacts")).valeurs.biens, null);
});
await test("Lot 1 : bien publie, contacts ou bien illisibles : orange et non disponible, jamais « aucun contact »", async () => {
  const bien = "00000000-0000-4000-8000-000000000201";
  db.tables.bo_audit_log = [{ id: 1, action: "property_published", target_id: bien, created_at: ilYA(2) }];
  db.tables.properties = [{ id: bien, reference: "B-2026-0001", title_fr: "Maison exemple", city: "Mamer", country: "LU", price: 1, bedrooms: 3, property_type: "maison", transaction: "sale", is_published: true }];
  try {
    assert.deepEqual([(await etat("biens_contacts")).etat, (await etat("biens_contacts")).valeurs.biens], ["vert", 0]);
    for (const table of ["crm_contacts", "properties"]) {
      panne.tables.clear();
      panne.tables.add(table);
      assert.deepEqual([(await etat("biens_contacts")).etat, (await etat("biens_contacts")).valeurs], ["orange", { biens: null, contacts: null }], table);
    }
  } finally {
    db.tables.bo_audit_log = [];
    db.tables.properties = [];
  }
});
await test("I148 : un controle vert mais trop ancien donne orange", async () => {
  fuite(60);
  for (const c of ["fiche_piege", "controle_fuite", "cles_code"]) assert.equal((await etat(c)).etat, "orange", c);
  fuite(1);
  // Un seul des quatre controles de fuite est ancien : la ligne n'est pas verte.
  db.tables.controles_fuite.find((l) => l.controle === "pages_publiques")!.fait_le = ilYA(60);
  assert.equal((await etat("controle_fuite")).etat, "orange");
  fuite(1);
  site(24 * 40);
  assert.equal((await etat("controle_site")).etat, "orange");
  assert.equal((await etat("controle_google")).etat, "orange");
  site(24);
});
await test("I148 : un controle rouge ancien reste rouge", async () => {
  fuite(60);
  db.tables.controles_fuite.find((l) => l.controle === "cles_publiques")!.etat = "rouge";
  assert.equal((await etat("cles_code")).etat, "rouge");
  fuite(1);
});
await test("I190 : la depense de l'IA est comptee au-dela de 1 000 lignes", async () => {
  db.tables.claude_usage = Array.from({ length: 2500 }, (_, i) => ({ id: i + 1, created_at: ilYA(0.5), cost_usd: 0.01 }));
  const cout = await etat("cout");
  assert.equal(cout.valeurs.jour, 25);
  assert.equal((await etat("appels")).valeurs.appels, 2500);
  db.tables.claude_usage = [];
});

// Demande du lot 2 : dossiers KYC dont les 5 ans de conservation sont finis.
const { sceller } = await import("../lib/conformite/chiffrement");
const CLIENT = { nom: "Exemplaire", prenom: "Clientine", email: "clientine.exemplaire@domaine-test.lu", telephone: "+352 621 000 011" };
const dossier = (n: number, fin: string | null) => ({
  id: `00000000-0000-4000-8000-00000000000${n}`, reference: `KYC-2020-000${n}`, partie_id: `00000000-0000-4000-8000-00000000010${n}`, kyc_filtrages: [], prochaine_revue: null, piece_expiration: null, fin_conservation: fin,
  crm_parties: { role: "vendeur", contact: { reference: `C-2020-000${n}`, ...sceller("crm_contacts", CLIENT) }, crm_affaires: { reference: "A-2020-0001", type_affaire: "vente", prix: 1, date_acte: null, fin_relation: null } },
});
await test("Lot 2 : le rapport compte les dossiers a effacer, sans aucune donnee de client, dans les trois langues", async () => {
  db.tables.kyc_dossiers = [dossier(1, "2026-12-14"), dossier(2, "2026-12-16"), dossier(3, null)];
  const demandes: string[] = [];
  const avant = globalThis.fetch;
  globalThis.fetch = ((i: RequestInfo | URL, o?: RequestInit) => (demandes.push(decodeURIComponent(String(i instanceof Request ? i.url : i))), avant(i, o))) as typeof fetch;
  let r: Awaited<ReturnType<typeof rq.construireRapport>>;
  try {
    r = await rq.construireRapport(supabaseService(), MAINTENANT);
  } finally {
    globalThis.fetch = avant;
  }
  const l = r.blocs.find((b) => b.cle === "kyc")!.lignes.find((x) => x.cle === "a_effacer");
  assert.ok(l, "aucune ligne « a effacer »");
  assert.deepEqual([l.etat, l.valeurs, l.refs], ["orange", { nombre: 1 }, ["KYC-2020-0001 : 2026-12-14"]]);
  assert.equal(l.lien, "/admin/conformite/dossiers?filtre=a_effacer");
  assert.ok(rq.rapportSansDonnee(r));
  // Le nom n'est meme pas demande a la base.
  const lectures = demandes.filter((x) => x.includes("/kyc_dossiers"));
  assert.ok(lectures.length > 0);
  assert.ok(!lectures.some((x) => /\bnom\b|prenom|email|telephone|\*/.test(x)), "donnee du client demandee a la base");
  const { createTranslator } = await import("next-intl");
  for (const langue of ["fr", "en", "de"]) {
    const messages = (await import(`../messages/${langue}.json`)).default;
    assert.ok(messages.admin_rapport.l_a_effacer, `${langue} : texte absent`);
    const traduit = createTranslator({ locale: langue, messages, namespace: "admin_rapport" }) as unknown as (c: string, v?: Record<string, string>) => string;
    const corps = rq.corpsEmailRapport(rq.afficherRapport(r, traduit), traduit);
    assert.match(corps.texte, /KYC-2020-0001 : 14\/12\/2026/);
    for (const [quoi, sortie] of [["contenu", JSON.stringify(r)], ["texte", corps.texte], ["html", corps.html]]) {
      for (const [champ, secret] of Object.entries(CLIENT)) assert.ok(!sortie.toLowerCase().includes(secret.toLowerCase()), `${langue}, ${quoi} : ${champ} du client`);
      // Reference du contact (C-...), a ne pas confondre avec celle du dossier (KYC-...).
      assert.doesNotMatch(sortie, /(^|[^Y])C-2020-/, `${langue}, ${quoi} : reference du contact`);
    }
  }
});
await test("Lot 2 : aucun dossier a effacer = vert ; lecture en panne = orange et non disponible, jamais zero", async () => {
  db.tables.kyc_dossiers = [dossier(2, "2026-12-16")];
  assert.deepEqual([(await etat("a_effacer"))?.etat, (await etat("a_effacer"))?.valeurs.nombre], ["vert", 0]);
  panne.tables.add("kyc_dossiers");
  assert.deepEqual([(await etat("a_effacer"))?.etat, (await etat("a_effacer"))?.valeurs.nombre], ["orange", null]);
  db.tables.kyc_dossiers = [];
});

const sante = async () => {
  const { GET } = await import("../app/api/health/route");
  const r = await GET();
  const texte = await r.text();
  return { status: r.status, texte, corps: JSON.parse(texte) as Record<string, unknown> };
};
await test("I8, F19 : le controle de sante ne dit plus que le stockage va bien sans l'avoir regarde", async () => {
  as("anonymous");
  const r = await sante();
  assert.equal(r.status, 200);
  assert.ok(!("supabase_storage" in r.corps));
  panne.tables.add("properties");
  const p = await sante();
  assert.deepEqual([p.status, p.corps.status, p.corps.db], [503, "error", false]);
});
// 28 dec. 2026 (demande de Julien) : avant, l'admin connecte voyait la version
// du code. Maintenant, personne : trois champs exacts, base joignable ou non.
await test("D17 : status, timestamp et db, rien d'autre, pour tout le monde : base joignable, refusee, sans reglage, ou exception", async () => {
  process.env.VERCEL_GIT_COMMIT_SHA = "abcdef0123456789";
  const adresse = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const { reponseSante } = (await import("./test-fuites.mjs")) as unknown as { reponseSante: (statut: number, corps: string) => string };
  const { supabaseServer } = await import("../lib/supabase-server");
  try {
    for (const qui of ["anonymous", "no_second_factor", "stranger", "admin"] as const) {
      for (const cas of ["base joignable", "lecture refusee", "reglage absent", "exception"]) {
        as(qui);
        panne.tables.clear();
        if (cas === "lecture refusee") panne.tables.add("properties");
        if (cas === "reglage absent") delete process.env.NEXT_PUBLIC_SUPABASE_URL;
        else process.env.NEXT_PUBLIC_SUPABASE_URL = cas === "exception" ? "pas une adresse" : adresse;
        if (cas === "exception") assert.throws(() => supabaseServer(), "ce cas doit vraiment lever une exception");
        const r = await sante();
        const bon = cas === "base joignable";
        assert.deepEqual([r.status, r.corps.status, r.corps.db], bon ? [200, "ok", true] : [503, "error", false], `${qui}, ${cas}`);
        assert.deepEqual(Object.keys(r.corps).sort(), ["db", "status", "timestamp"], `${qui}, ${cas}`);
        assert.equal(reponseSante(r.status, r.texte), "", `${qui}, ${cas}`);
      }
    }
  } finally {
    process.env.NEXT_PUBLIC_SUPABASE_URL = adresse;
    delete process.env.VERCEL_GIT_COMMIT_SHA;
  }
});

console.log(`\n${reussis} reussis, ${echecs} echoues`);
process.exit(echecs ? 1 : 0);
