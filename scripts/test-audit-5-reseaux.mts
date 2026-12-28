// Audit du 28 dec. 2026, lot 5 : publications, quiz, notifications, panne des e-mails.
//  - I137 a I139, I188, I190, IA89 : une panne n'est ni un zero, ni « introuvable » ;
//  - C11 : une action qui ne change aucune ligne le dit ;
//  - C13 : quiz et prix annonces laissent une ligne au journal ;
//  - H32, I191 : un seul jour de Luxembourg, prix insecables ;
//  - IA94 : enregistrer une langue garde le texte tape dans les autres.
// Fausse base en memoire, donnees inventees, aucun reseau.
// Lancement : node --import ./scripts/test-helpers/no-network.mjs --import tsx scripts/test-audit-5-reseaux.mts
import { as } from "./test-helpers/fake-next";
import { installFakeSupabase } from "./test-helpers/fake-supabase";
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const lire = (p: string) => readFileSync(join(import.meta.dirname, "..", p), "utf8");
const vraiLog = console.log;
const muet = () => {};
const traces: string[] = [];
const noter = (...x: unknown[]) => void traces.push(JSON.stringify(x));
Object.assign(console, { log: muet, info: muet, error: noter, warn: noter });
let ok = 0;
let ko = 0;
const test = async (nom: string, fn: () => void | Promise<void>) => {
  try {
    await fn();
    ok++;
    vraiLog(`PASS ${nom}`);
  } catch (e) {
    ko++;
    vraiLog(`FAIL ${nom}\n  ${e instanceof Error ? e.message.slice(0, 500) : e}`);
  }
};

const db = installFakeSupabase({});
let panne: (url: string, methode: string) => boolean = () => false;
const base = globalThis.fetch;
globalThis.fetch = (async (u: string | URL | Request, i?: RequestInit) => {
  if (panne(String(u instanceof Request ? u.url : u), (i?.method ?? "GET").toUpperCase())) return new Response(JSON.stringify({ code: "57014", message: "simule" }), { status: 500, headers: { "content-type": "application/json" } });
  return base(u, i);
}) as typeof fetch;

const P = await import("../lib/reseaux/publications");
const S = await import("../lib/reseaux/semaine");
const D = await import("../lib/quiz/donnees");
const Q = await import("../lib/quiz/quiz");
const L = await import("../lib/reseaux/liens");
const AQ = await import("../app/admin/reseaux/quiz/actions");
const { importerPrixAction } = await import("../app/admin/estimations/prix-annonces/actions");
const { GET: image } = await import("../app/admin/reseaux/quiz/[id]/image/[langue]/[piece]/route");
const { listerAppareils, notifier } = await import("../lib/push/envoi");
const { loadEmailOutage } = await import("../lib/email/outage-store");
const { apercuFictif } = await import("../lib/email/apercu-fictif");
const { texteValide } = await import("../lib/email/modeles-clients");
const { resetJournalMemory } = await import("../lib/security/journal");
const { supabaseService } = await import("../lib/supabase-service");
const sb = supabaseService();

const ID = "00000000-0000-4000-8000-000000000001";
const ID2 = "00000000-0000-4000-8000-000000000002";
const journal: Record<string, unknown>[] = [];
db.rpc.security_journal_add = (a) => void journal.push(a);
const { contenu, bonne, source } = structuredClone(Q.QUIZ_EXEMPLE);
const depart = () => {
  for (const k of Object.keys(db.tables)) delete db.tables[k];
  db.missing.clear();
  panne = () => false;
  traces.length = 0;
  journal.length = 0;
  resetJournalMemory();
  as("admin");
  db.tables.quiz = [{ id: ID, code: "question-fictive-abcd", statut: "valide", contenu, bonne, source }];
  db.tables.publications_semaine = [{ id: ID2, code: "abc2345", quiz_id: ID, titre: "", format: "story_quiz", langue: "fr", mode: "instagram_main", jour: "2027-01-06", heure: "18:00", etapes: [], publiee_le: null, resultats: null, resultats_le: null }];
};
/** Trace technique : un code, jamais le message de la base ni une donnee. */
const trace = (quoi: string) => assert.ok(traces.some((x) => x.includes("57014") && !x.includes("simule")), `${quoi} : trace avec le code`);

await test("I137 : une lecture en panne : resultats illisibles, jamais un total partiel", async () => {
  depart();
  db.tables.estimation_requests = [{ id: "d1", status: "new", campagne: "pub-prix_question-mamer-fr", inputs: { origine: { campagne: "pub-prix_question-mamer-fr" } } }];
  db.tables.leads = [];
  assert.equal((await P.resultatsParPublication(sb))?.get("prix_question-mamer")?.estimations, 1, "temoin");
  for (const t of ["origine", "attribution", "/leads"]) {
    panne = (u) => u.includes(t);
    assert.equal(await P.resultatsParPublication(sb), null, t);
  }
  trace("resultats");
  assert.match(lire("app/admin/reseaux/page.tsx"), /e\.erreur \|\| !resultats/);
});
await test("I138 : annonce envoyee mais pas notee : dit comme un echec", async () => {
  depart();
  const NOW = new Date("2027-01-10T23:30:00Z");
  db.tables.reseaux_publications = [{ cle: "carrousel_vendeurs-steinfort", prevue_le: "2027-01-11", statut: "validee", notifiee_le: null }];
  panne = (_, m) => m === "PATCH";
  assert.deepEqual(await P.annoncerPublicationsDuJour(sb, NOW, (async () => 1) as never), { ok: false, detail: "note_impossible" });
});
await test("I138 : notifications : une lecture en panne laisse une trace", async () => {
  depart();
  panne = (u) => u.includes("push_abonnements");
  assert.equal((await listerAppareils()).disponible, false);
  trace("liste des appareils");
  traces.length = 0;
  Object.assign(process.env, { VAPID_PUBLIC_KEY: "fictif", VAPID_PRIVATE_KEY: "fictif" });
  assert.equal(await notifier("publication", "/admin/reseaux"), 0);
  delete process.env.VAPID_PUBLIC_KEY;
  delete process.env.VAPID_PRIVATE_KEY;
  trace("envoi");
});
await test("I139 : quiz et calendrier : une panne n'est pas « introuvable »", async () => {
  depart();
  panne = (_, m) => m === "GET";
  assert.deepEqual(await D.changerStatutQuiz(sb, ID, true), { ok: false, erreur: "enregistrement" });
  assert.deepEqual(await S.cocherEtape(sb, ID2, "publier", true), { ok: false, erreur: "enregistrement" });
  assert.deepEqual(await S.noterResultat(sb, ID2, [50, 50]), { ok: false, erreur: "enregistrement" });
  assert.deepEqual(await S.retirerPublication(sb, ID2), { ok: false, erreur: "enregistrement" });
  assert.equal((await image(new Request("http://x"), { params: Promise.resolve({ id: ID, langue: "fr", piece: "story" }) })).status, 503);
  trace("lecture");
  panne = () => false;
  const absent = "00000000-0000-4000-8000-000000000009";
  assert.deepEqual(await D.changerStatutQuiz(sb, absent, true), { ok: false, erreur: "introuvable" });
  assert.deepEqual(await S.cocherEtape(sb, absent, "publier", true), { ok: false, erreur: "introuvable" });
  assert.equal((await image(new Request("http://x"), { params: Promise.resolve({ id: absent, langue: "fr", piece: "story" }) })).status, 404);
});
await test("IA89 : page publique d'un quiz et lien court : la panne laisse une trace", async () => {
  depart();
  panne = (u) => u.includes("/quiz");
  assert.equal(await D.quizPublic("question-fictive-abcd"), null);
  trace("quiz public");
  traces.length = 0;
  panne = (u) => u.includes("/publications_semaine");
  assert.equal(await L.resoudreLien(sb, "abc2345"), null);
  trace("lien court");
});
await test("C11 : quiz ou publication retires entre la lecture et l'ecriture : dit clairement", async () => {
  for (const f of [() => D.changerStatutQuiz(sb, ID, true), () => S.cocherEtape(sb, ID2, "publier", true), () => S.retirerPublication(sb, ID2)]) {
    depart();
    panne = (_, m) => {
      if (m !== "GET") db.tables.quiz = db.tables.publications_semaine = [];
      return false;
    };
    assert.deepEqual(await f(), { ok: false, erreur: "introuvable" });
  }
});
await test("C13 : quiz et prix annonces : une ligne au journal apres un succes, rien apres un echec", async () => {
  depart();
  const details = async (f: () => Promise<{ ok: boolean }>) => {
    journal.length = 0;
    resetJournalMemory();
    const r = await f();
    return [r.ok, journal.map((x) => x.p_detail)];
  };
  assert.deepEqual(await details(() => AQ.enregistrerQuizAction(ID, { contenu, bonne, source })), [true, ["quiz_enregistre"]]);
  assert.deepEqual(await details(() => AQ.statutQuizAction(ID, true)), [true, ["quiz_valide"]]);
  assert.deepEqual(await details(() => AQ.statutQuizAction(ID, false)), [true, ["quiz_retire"]]);
  panne = (_, m) => m === "PATCH";
  assert.deepEqual(await details(() => AQ.statutQuizAction(ID, true)), [false, []]);
  assert.ok(!/fictif|porte/i.test(JSON.stringify(journal)));
  assert.equal((await importerPrixAction(new FormData())).ok, false);
  assert.match(lire("app/admin/estimations/prix-annonces/actions.ts"), /if \(error\) return[^\n]*\n\s*await logSensitive\(\{[^\n]*prix_annonces/);
});
await test("I188, I190 : panne des e-mails : plus de 1 000 lignes lues, une source en panne laisse une trace", async () => {
  depart();
  const NOW = new Date("2027-01-10T10:00:00Z");
  // 1 500 lignes recentes et bonnes ; la panne, plus ancienne, est apres la premiere page.
  const il_y_a = (min: number) => new Date(NOW.getTime() - min * 60_000).toISOString();
  db.tables.email_log = [
    ...Array.from({ length: 1500 }, (_, i) => ({ id: i, created_at: il_y_a(i + 1), success: true, failure_reason: null, kind: "lead_client", source: "production" })),
    ...Array.from({ length: 10 }, (_, i) => ({ id: 2000 + i, created_at: il_y_a(3000 + i * 10), success: false, failure_reason: "EAUTH", kind: "lead_client", source: "production" })),
  ];
  // Comme la vraie base : 1 000 lignes au plus par reponse.
  const avant = globalThis.fetch;
  globalThis.fetch = (async (u: string | URL | Request, i?: RequestInit) => {
    const r = await avant(u, i);
    if (!String(u instanceof Request ? u.url : u).includes("/email_log")) return r;
    return new Response(JSON.stringify(((await r.json()) as unknown[]).slice(0, 1000)), { status: r.status, headers: { "content-type": "application/json" } });
  }) as typeof fetch;
  try {
    panne = (u) => u.includes("/leads");
    const e = await loadEmailOutage(NOW, sb);
    assert.equal(e.windows.length, 1, "la panne ancienne est vue");
    trace("demandes");
  } finally {
    globalThis.fetch = avant;
  }
});
await test("H32, I191 : jour de Luxembourg commun, prix d'exemple sans espace secable", () => {
  assert.equal(P.jourLuxembourg(new Date("2027-01-10T23:30:00Z")), "2027-01-11");
  for (const f of ["lib/reseaux/publications.ts", "app/admin/reseaux/page.tsx"]) assert.ok(!lire(f).includes("Intl.DateTimeFormat"), f);
  const r = apercuFictif("selection", "fr", texteValide("selection", "fr")!);
  assert.ok(r.ok && /900.000.€/.test(r.email.text) && !/\d (000|€)/.test(r.email.text));
});
await test("IA94 : enregistrer une langue ne recree pas l'ecran ; IA104 : styles sans usage retires", () => {
  const page = lire("app/admin/reseaux/[cle]/page.tsx");
  assert.match(page, /<Atelier key=\{p\.cle\}/);
  const s = lire("app/admin/reseaux/_components/Atelier.tsx");
  assert.match(s, /setLangue\(l\); setMessage\(null\)/);
  assert.match(s, /setFormat\(f\); setMessage\(null\)/);
  assert.match(s, /const prets = valide && /, "validation retiree : images de nouveau fermees sans recharger");
  assert.ok(!lire("app/admin/emails/_components/emails.css").includes("ke-editeur"));
});
await test("aucun appel reseau exterieur", () => assert.deepEqual(db.blocked, []));

vraiLog(`\n${ok} OK, ${ko} ECHEC`);
process.exit(ko ? 1 : 0);
