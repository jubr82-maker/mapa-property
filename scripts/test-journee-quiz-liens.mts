// Controles de la page Aujourd'hui, des quiz, du calendrier et des liens
// suivis (nuit du 27 dec. 2026). En memoire : fausse session, fausse base.
// Aucun reseau, aucun .env.local, donnees fictives seulement.
// Lancement : node --import tsx scripts/test-journee-quiz-liens.mts
import { strict as assert } from "node:assert";
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { as } from "./test-helpers/fake-next";
import { installFakeSupabase } from "./test-helpers/fake-supabase";

const root = join(import.meta.dirname, "..");
const lire = (p: string) => readFileSync(join(root, p), "utf8");
let ok = 0;
let ko = 0;
const vraiLog = console.log;
Object.assign(console, { error: () => {}, warn: () => {}, info: () => {} });
const test = async (nom: string, fn: () => void | Promise<void>) => {
  try {
    await fn();
    ok++;
    vraiLog(`PASS ${nom}`);
  } catch (e) {
    ko++;
    vraiLog(`FAIL ${nom}\n  ${e instanceof Error ? e.message : e}`);
  }
};
process.env.FIELD_ENCRYPTION_KEY = randomBytes(32).toString("base64");
const TABLES = { quiz: [], publications_semaine: [], liens_clics: [], admin_taches: [], admin_taches_cochees: [], estimation_avis: [], estimation_requests: [], leads: [], crm_affaires: [], kyc_dossiers: [], reseaux_publications: [] };
const db = installFakeSupabase(TABLES);
const clics: string[] = [];
db.rpc.lien_clic = (a) => void clics.push(String(a.p_code));

const Q = await import("../lib/quiz/quiz");
const D = await import("../lib/quiz/donnees");
const S = await import("../lib/reseaux/semaine");
const L = await import("../lib/reseaux/liens");
const R = await import("../lib/reseaux/leads");
const J = await import("../lib/pilotage/journee");
const AQ = await import("../app/admin/reseaux/quiz/actions");
const AS = await import("../app/admin/reseaux/semaine/actions");
const AJ = await import("../app/admin/journee-actions");
const { GET: court } = await import("../app/l/[code]/route");
const { GET: image } = await import("../app/admin/reseaux/quiz/[id]/image/[langue]/[piece]/route");
const { supabaseService } = await import("../lib/supabase-service");
const { buildPayload, INITIAL_STATE } = await import("../components/forms/estimate-questionnaire-logic");
const { luxembourgInstant } = await import("../lib/datetime");
const sb = supabaseService();

const vider = () => {
  as("admin");
  db.missing.clear();
  clics.length = 0;
  for (const k of Object.keys(TABLES)) db.tables[k] = [];
};
const ID = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;
const saisie = (x: Record<string, unknown> = {}) => {
  const { contenu, bonne, source } = structuredClone(Q.QUIZ_EXEMPLE);
  return { contenu, bonne, source, ...x } as Parameters<typeof AQ.enregistrerQuizAction>[1];
};
const LIGNE_QUIZ = { id: ID(1), code: "question-fictive-abcd", statut: "valide", ...saisie() };
const pub = (x: Record<string, unknown> = {}) => ({ id: ID(2), code: "abc2345", quiz_id: ID(1), titre: "", format: "story_quiz", langue: "fr", mode: "instagram_main", jour: "2027-01-06", heure: "18:00", etapes: [], publiee_le: null, resultats: null, resultats_le: null, ...x });

await test("sans session admin complete : aucune action, aucune image, rien d'ecrit", async () => {
  vider();
  for (const qui of ["anonymous", "no_second_factor", "stranger"] as const) {
    as(qui);
    const r: { ok: boolean; erreur?: string }[] = [
      await AQ.enregistrerQuizAction(null, saisie()),
      await AQ.statutQuizAction(ID(1), true),
      await AS.ajouterPublicationAction({ titre: "x", quiz_id: null, format: "reel", langue: "fr", mode: "business_suite", jour: "2027-01-06", heure: "18:00" }),
      await AS.etapeAction(ID(2), "publier", true),
      await AS.resultatAction(ID(2), [50, 50]),
      await AS.retirerPublicationAction(ID(2)),
      await AJ.cocherTacheAction(`main:${ID(3)}`, true),
      await AJ.ajouterTacheAction("Tache fictive"),
      await AJ.retirerTacheAction(ID(3)),
    ];
    for (const x of r) assert.deepEqual([x.ok, x.erreur], [false, "session"], qui);
    assert.equal((await image(new Request("http://x"), { params: Promise.resolve({ id: "exemple", langue: "fr", piece: "story" }) })).status, 401);
  }
  assert.equal(Object.keys(TABLES).reduce((n, k) => n + db.tables[k].length, 0), 0);
});

// --- Quiz -------------------------------------------------------------------
await test("quiz : source exigee des qu'un chiffre est ecrit, 2 a 4 reponses, tirets longs refuses", () => {
  const e = (x: unknown, complet = true) => {
    const r = Q.verifierQuiz(x, complet);
    return r.ok ? "ok" : r.erreur;
  };
  assert.equal(e(saisie()), "ok");
  const avecChiffre = saisie();
  avecChiffre.contenu.fr.question = "Exemple fictif : 12 portes ?";
  avecChiffre.source = "";
  assert.equal(e(avecChiffre), "source");
  const une = saisie();
  for (const l of Q.LANGUES_QUIZ) une.contenu[l].reponses = ["Seule"];
  assert.equal(e(une), "reponses");
  const cinq = saisie();
  for (const l of Q.LANGUES_QUIZ) cinq.contenu[l].reponses = ["a", "b", "c", "d", "e"];
  assert.equal(e(cinq), "reponses");
  const tiret = saisie();
  tiret.contenu.en.explication = "Texte \u2014 fictif";
  assert.equal(e(tiret), "tiret");
  assert.equal(e(saisie({ bonne: 3 })), "bonne");
  const fr = saisie();
  fr.contenu.de = { question: "", reponses: [], explication: "" };
  assert.deepEqual([e(fr, false), e(fr, true)], ["ok", "langue"]);
});
await test("quiz : brouillon a la creation, public seulement apres validation, modifie = brouillon", async () => {
  vider();
  const r = await AQ.enregistrerQuizAction(null, saisie());
  assert.ok(r.ok, JSON.stringify(r));
  const l = db.tables.quiz[0];
  assert.equal(l.statut, "brouillon");
  assert.match(String(l.code), /^[a-z0-9][a-z0-9-]{2,58}[a-z0-9]$/);
  Object.assign(l, { id: ID(1) });
  assert.equal(await D.quizPublic(String(l.code)), null, "brouillon jamais public");
  assert.ok((await AQ.statutQuizAction(ID(1), true)).ok);
  assert.equal(db.tables.quiz[0].statut, "valide");
  assert.ok(await D.quizPublic(String(l.code)));
  assert.ok((await AQ.enregistrerQuizAction(ID(1), saisie({ bonne: 0 }))).ok);
  assert.equal(db.tables.quiz[0].statut, "brouillon");
});
await test("quiz : l'exemple ne peut etre ni valide, ni ecrit, ni public ; SQL 72 absent dit clairement", async () => {
  vider();
  assert.deepEqual(await AQ.statutQuizAction("exemple", true), { ok: false, erreur: "introuvable" });
  assert.deepEqual(await AQ.enregistrerQuizAction("exemple", saisie()), { ok: false, erreur: "introuvable" });
  assert.equal(await D.quizPublic(Q.QUIZ_EXEMPLE.code), null);
  db.missing.add("quiz");
  assert.deepEqual(await AQ.enregistrerQuizAction(null, saisie()), { ok: false, erreur: "sql72" });
});
await test("textes a copier : sticker de 30 caracteres au plus, ESTIMER, signature", () => {
  for (const l of Q.LANGUES_QUIZ) {
    const t = Q.textesACopier(Q.QUIZ_EXEMPLE, l);
    assert.ok(t.sticker.length <= 30, `${l} : ${t.sticker.length}`);
    assert.ok(t.commentez.includes("ESTIMER"));
    assert.ok(t.legende.includes("Julien Brebion"));
    assert.ok(!/[\u2013\u2014{}]/.test(Object.values(t).join("")), l);
  }
  assert.equal(Q.textesACopier(Q.QUIZ_EXEMPLE, "fr").sticker, "Estimer mon bien gratuitement");
  assert.deepEqual(Q.DUREES_REEL.slice(1, 4), [1, 1, 1], "3 secondes de suspense");
});
await test("images : chaque piece dans chaque langue, aux bonnes dimensions", async () => {
  as("admin");
  const taches = Q.LANGUES_QUIZ.flatMap((l) => Q.PIECES.map((p) => [l, p] as const));
  await Promise.all(
    taches.map(async ([langue, piece]) => {
      const r = await image(new Request("http://x"), { params: Promise.resolve({ id: "exemple", langue, piece }) });
      assert.equal(r.status, 200, `${langue} ${piece}`);
      const b = Buffer.from(await r.arrayBuffer());
      const t = Q.taillePiece(piece);
      assert.deepEqual([b.subarray(1, 4).toString(), b.readUInt32BE(16), b.readUInt32BE(20)], ["PNG", t.width, t.height], `${langue} ${piece}`);
    }),
  );
  assert.equal((await image(new Request("http://x"), { params: Promise.resolve({ id: "exemple", langue: "lb", piece: "story" }) })).status, 404);
});

// --- Calendrier ---------------------------------------------------------------
await test("calendrier : semaine, mode par defaut, etapes, resultat avant 24 heures", async () => {
  vider();
  assert.deepEqual([S.lundiDe("2027-01-10"), S.lundiDe("2027-01-04")], ["2027-01-04", "2027-01-04"]);
  assert.deepEqual([S.modeParDefaut("story_quiz"), S.modeParDefaut("reel")], ["instagram_main", "business_suite"]);
  assert.ok((await AS.ajouterPublicationAction({ titre: "Story fictive", quiz_id: null, format: "story_quiz", langue: "fr", mode: "instagram_main", jour: "2027-01-06", heure: "18:00" })).ok);
  assert.match(String(db.tables.publications_semaine[0].code), L.CODE_LIEN);
  for (const x of [{ jour: "2027-02-30" }, { heure: "25:00" }, { format: "video" }, { langue: "lb" }, { titre: "" }])
    assert.deepEqual(await AS.ajouterPublicationAction({ titre: "Fictif", quiz_id: null, format: "reel", langue: "fr", mode: "business_suite", jour: "2027-01-06", heure: "18:00", ...x }), { ok: false, erreur: "valeurs" }, JSON.stringify(x));
  db.tables.publications_semaine = [pub()];
  assert.deepEqual(await AS.resultatAction(ID(2), [20, 80]), { ok: false, erreur: "pas_publiee" });
  assert.ok((await AS.etapeAction(ID(2), "publier", true)).ok);
  const p = db.tables.publications_semaine[0] as unknown as Parameters<typeof S.resultatANoter>[0];
  const t0 = Date.parse(p.publiee_le!);
  assert.equal(S.resultatANoter(p, new Date(t0 + 23 * 3_600_000)), true);
  assert.equal(S.resultatANoter(p, new Date(t0 + 25 * 3_600_000)), false);
  assert.deepEqual(await AS.resultatAction(ID(2), [20, 20]), { ok: false, erreur: "pourcentages" });
  assert.ok((await AS.resultatAction(ID(2), [33, 33, 33])).ok, "arrondi accepte");
  assert.deepEqual(await AS.retirerPublicationAction(ID(2)), { ok: false, erreur: "valeurs" }, "publiee : jamais retiree");
});

// --- Liens suivis -------------------------------------------------------------
const TELEPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)";
const aller = (code: string, agent: string | null = TELEPHONE) => court(new Request(`https://mapaproperty.lu/l/${code}`, { headers: { ...(agent ? { "user-agent": agent } : {}), "x-forwarded-for": "203.0.113.9" } }), { params: Promise.resolve({ code }) });
await test("lien court : bonne page et campagne, code inconnu vers l'estimateur, robot jamais compte, aucune IP", async () => {
  vider();
  db.tables.quiz = [structuredClone(LIGNE_QUIZ)];
  db.tables.publications_semaine = [pub()];
  const r = await aller("abc2345");
  assert.equal(r.status, 302);
  assert.equal(r.headers.get("location"), "/fr/quiz/question-fictive-abcd?utm_source=reseaux&utm_medium=social&utm_campaign=lien-abc2345");
  assert.equal(r.headers.get("cache-control"), "no-store");
  await aller("abc2345", "facebookexternalhit/1.1");
  await aller("abc2345", null);
  assert.deepEqual(clics, ["abc2345"]);
  assert.equal((await aller("inconnu99")).headers.get("location"), L.PAGE_DE_SECOURS);
  assert.equal((await aller("//evil.example")).headers.get("location"), L.PAGE_DE_SECOURS);
  assert.match((await aller("prix_question-mamer-en")).headers.get("location")!, /^\/en\/services\/estimer\?.*utm_campaign=pub-prix_question-mamer-en$/);
  assert.deepEqual(clics, ["abc2345", "prix_question-mamer-en"]);
  db.tables.quiz[0].statut = "brouillon";
  assert.match((await aller("abc2345")).headers.get("location")!, /^\/fr\/services\/estimer\?/, "quiz brouillon : jamais montre");
  assert.ok(!/forwarded|clientIp|ip_hash/i.test(lire("app/l/[code]/route.ts") + lire("lib/reseaux/liens.ts")));
  assert.ok(!/\bip\b|user_agent|appareil text/i.test(lire("supabase/manual/73_clics_des_liens_suivis.sql").replace(/^--.*$/gm, "")));
});
await test("proxy : /l/<code> passe avant next-intl, sans toucher aux autres adresses", () => {
  const p = lire("proxy.ts");
  const re = new RegExp(/if \(\/(.+?)\/i\.test\(pathname\)\) return NextResponse\.next\(\)/.exec(p)![1], "i");
  assert.ok(re.test("/l/abc2345") && re.test("/l/prix_question-mamer-fr"));
  for (const x of ["/l", "/l/", "/l/a/b", "/lu/abc", "/fr/l/abc2345", "/admin"]) assert.ok(!re.test(x), x);
  assert.ok(p.indexOf("^\\/l\\/") > p.indexOf("wwwRedirectTarget(request") && p.indexOf("^\\/l\\/") < p.indexOf('pathname === "/admin"'));
});
await test("source d'une demande : campagne connue gardee, tout le reste ignore", () => {
  assert.deepEqual(L.lireOrigine("lien-abc2345"), { campagne: "lien-abc2345", lien: "abc2345" });
  assert.deepEqual(L.lireOrigine("pub-prix_question-mamer-fr"), { campagne: "pub-prix_question-mamer-fr", lien: "prix_question-mamer-fr" });
  for (const x of [undefined, 4, "", "newsletter", "lien-<script>", "pub-inconnue-fr", "exemple1@domaine-test.lu"]) assert.equal(L.lireOrigine(x), null, String(x));
  const ctx = { attribution: null, sessionId: "x", locale: "fr", captchaToken: null };
  assert.equal(buildPayload(INITIAL_STATE, { ...ctx, origine: "lien-abc2345" }).origine, "lien-abc2345");
  assert.equal(buildPayload(INITIAL_STATE, { ...ctx, origine: "" }).origine, undefined);
  assert.ok(/"attribution", "origine"/.test(lire("app/api/estimate/route.ts")));
});
await test("reseaux et leads : totaux par publication et par semaine ; source illisible = null, jamais zero", async () => {
  vider();
  db.tables.publications_semaine = [pub({ publiee_le: "2027-01-06T17:00:00Z", resultats: { pcts: [20, 50, 30] } })];
  db.tables.liens_clics = [{ code: "abc2345", jour: "2027-01-06", nombre: 7 }, { code: "abc2345", jour: "2026-12-30", nombre: 2 }, { code: "prix_question-mamer-fr", jour: "2027-01-05", nombre: 3 }];
  db.tables.estimation_requests = [
    { id: "d1", status: "new", created_at: "2027-01-06T20:00:00Z", origine: "lien-abc2345", attribution: "pub-prix_question-mamer-fr" },
    { id: "d2", status: "new", created_at: "2027-01-06T21:00:00Z", origine: null, attribution: null },
    { id: "d3", status: "deleted", created_at: "2027-01-06T21:00:00Z", origine: "lien-abc2345", attribution: null },
  ];
  const maintenant = new Date("2027-01-07T09:00:00Z");
  const r = await R.chargerResultats(sb, maintenant);
  assert.deepEqual(r.lignes.map((l) => [l.code, l.clics, l.demandes, l.pcts]), [["abc2345", 9, 1, [20, 50, 30]], ["prix_question-mamer-fr", 3, 0, null]]);
  assert.equal(r.semaines.length, 8);
  assert.deepEqual(r.semaines.at(-1), { lundi: "2027-01-04", clics: 10, demandes: 1, publiees: 1 });
  assert.equal(r.semaines.at(-2)!.clics, 2);
  db.missing.add("liens_clics");
  const s = await R.chargerResultats(sb, maintenant);
  assert.deepEqual([s.semaines.at(-1)!.clics, s.lignes[0].clics], [null, null]);
});
await test("Meta : quatre emplacements, tous eteints, aucune adresse", () => {
  const m = lire("lib/reseaux/meta.ts");
  assert.equal(m.match(/actif: false/g)?.length, 4);
  assert.ok(!/actif: true|https?:|process\.env|fetch\(/.test(m));
});

// --- Aujourd'hui --------------------------------------------------------------
const MIDI = new Date("2027-01-06T11:00:00Z");
await test("Aujourd'hui : heures de Luxembourg, ete et hiver", () => {
  assert.equal(luxembourgInstant("2027-01-06").toISOString(), "2027-01-05T23:00:00.000Z");
  assert.equal(luxembourgInstant("2027-07-06", "18:00").toISOString(), "2027-07-06T16:00:00.000Z");
  assert.equal(luxembourgInstant("2027-03-28", "12:00").toISOString(), "2027-03-28T10:00:00.000Z");
});
await test("Aujourd'hui : taches de toutes les sources, dans l'ordre d'urgence, sans nom de client", async () => {
  vider();
  const avis = (n: number, x: Record<string, unknown>) => ({ estimation_id: ID(n), avis: { type: "appartement", commune: "Steinfort" }, statut: "a_faire", echeance: "2027-01-06T15:00:00Z", valide_le: null, ...x });
  db.tables.estimation_avis = [avis(4, {}), avis(5, { statut: "envoye", valide_le: "2027-01-06T09:00:00Z" }), avis(6, { statut: "envoye", valide_le: "2027-01-04T09:00:00Z" })];
  db.tables.estimation_requests = [{ id: ID(4), status: "new", created_at: "2027-01-05T10:00:00Z", contact_name: "Client Exemple 1", inputs: { delaiVente: "3_mois" } }, { id: "vieux", status: "new", created_at: "2027-01-02T10:00:00Z", inputs: { delaiVente: "3_mois" } }];
  db.tables.crm_affaires = [{ id: "a", reference: "AF-FICTIF-1", statut: "en_cours", date_compromis_prevue: "2027-01-08" }, { id: "b", reference: "AF-FICTIF-2", statut: "en_cours", date_compromis_prevue: "2027-03-01" }];
  db.tables.kyc_dossiers = [{ id: "k", reference: "KYC-FICTIF-1", decision: null }];
  db.tables.quiz = [structuredClone(LIGNE_QUIZ)];
  db.tables.publications_semaine = [pub(), pub({ id: ID(7), code: "hier234", jour: "2027-01-05", publiee_le: "2027-01-05T17:00:00Z", etapes: ["publier"] })];
  const j = await J.chargerJournee(sb, MIDI);
  assert.deepEqual(j.taches.map((t) => [t.cle, t.faite]), [
    // Le 6 janvier 2027, le catalogue existant propose aussi « prix_reponse-pays » (sans heure : fin du jour).
    [`avis:${ID(4)}`, false], [`publi:${ID(2)}`, false], [`story:${ID(7)}`, false], ["publi:prix_reponse-pays", false], ["affaire:AF-FICTIF-1", false], ["kyc:KYC-FICTIF-1", false], [`avis:${ID(5)}`, true],
  ], "ordre");
  assert.deepEqual(j.chiffres, { demandes: 1, avis: 1, avisUrgent: "2027-01-06T15:00:00Z", leads: 0, points: 2, publications: 2 });
  assert.ok(!JSON.stringify(j).includes("Client Exemple"));
  for (const t of j.taches) assert.ok(t.href?.startsWith("/admin/"), t.cle);
  for (const t of j.taches) assert.match(t.cle, J.CLE_TACHE);
});
await test("Aujourd'hui : demande supprimee retiree, publication oubliee gardee, avis jamais coche a la main", async () => {
  vider();
  const avis = (n: number) => ({ estimation_id: ID(n), avis: { type: "appartement", commune: "Steinfort" }, statut: "a_faire", echeance: "2027-01-06T15:00:00Z", valide_le: null });
  db.tables.estimation_avis = [avis(4), avis(5)];
  db.tables.estimation_requests = [{ id: ID(4), status: "deleted", created_at: "2027-01-05T10:00:00Z" }, { id: ID(5), status: "new", created_at: "2027-01-05T10:00:00Z" }];
  db.tables.admin_taches_cochees = [{ cle: `avis:${ID(5)}`, jour: "2027-01-06" }];
  db.tables.quiz = [structuredClone(LIGNE_QUIZ)];
  db.tables.publications_semaine = [
    pub({ id: ID(6), code: "oubli23", jour: "2027-01-04" }),
    pub({ id: ID(7), code: "vieux23", jour: "2026-12-20" }),
    // Prevue le 28 decembre, publiee le 5 janvier : son resultat est encore a noter.
    pub({ id: ID(8), code: "tardi23", jour: "2026-12-28", publiee_le: "2027-01-05T17:00:00Z", etapes: ["publier"] }),
  ];
  const j = await J.chargerJournee(sb, MIDI);
  const cles = j.taches.map((t) => t.cle);
  assert.ok(!cles.includes(`avis:${ID(4)}`) && j.chiffres.avis === 1);
  assert.equal(j.taches.find((t) => t.cle === `avis:${ID(5)}`)?.faite, false, "une ancienne coche ne vaut pas un envoi");
  assert.deepEqual(await AJ.cocherTacheAction(`avis:${ID(5)}`, true), { ok: false, erreur: "avis" });
  const oubli = j.taches.find((t) => t.cle === `publi:${ID(6)}`)?.detail;
  assert.equal(oubli?.genre === "publi" && oubli.retard, "2027-01-04");
  assert.ok(!cles.includes(`publi:${ID(7)}`) && cles.includes(`story:${ID(8)}`));
});
await test("Aujourd'hui : source absente = null (pas encore de donnees), jamais une erreur", async () => {
  vider();
  for (const k of ["estimation_avis", "publications_semaine", "reseaux_publications", "quiz", "admin_taches", "admin_taches_cochees", "leads", "kyc_dossiers"]) db.missing.add(k);
  const j = await J.chargerJournee(sb, MIDI);
  assert.deepEqual(j.chiffres, { demandes: 0, avis: null, avisUrgent: null, leads: null, points: null, publications: null });
  assert.deepEqual([j.coches, j.incomplete, j.taches.length], [false, true, 0]);
  assert.deepEqual(await AJ.ajouterTacheAction("Tache fictive"), { ok: false, erreur: "sql71" });
});
await test("Aujourd'hui : coche gardee pour le jour, tache manuelle chiffree, publication cochee = publiee", async () => {
  vider();
  assert.ok((await AJ.cocherTacheAction("kyc:KYC-FICTIF-1", true)).ok);
  assert.equal(db.tables.admin_taches_cochees.length, 1);
  assert.ok((await AJ.cocherTacheAction("kyc:KYC-FICTIF-1", false)).ok);
  assert.equal(db.tables.admin_taches_cochees.length, 0);
  for (const c of ["autre:1", "kyc:", "kyc:a b", "x", ""]) assert.deepEqual(await AJ.cocherTacheAction(c, true), { ok: false, erreur: "introuvable" }, c);
  assert.ok((await AJ.ajouterTacheAction("  Rappeler   Client Exemple 1 ")).ok);
  const l = String(db.tables.admin_taches[0].libelle);
  assert.ok(l.startsWith("f1:") && !l.includes("Client"));
  Object.assign(db.tables.admin_taches[0], { id: ID(3), cree_le: "2027-01-06T08:00:00Z" });
  const j = await J.chargerJournee(sb, MIDI);
  assert.deepEqual(j.taches.find((t) => t.detail.genre === "main")?.detail, { genre: "main", id: ID(3), libelle: "Rappeler Client Exemple 1" });
  assert.ok((await AJ.cocherTacheAction(`main:${ID(3)}`, true)).ok);
  assert.ok(db.tables.admin_taches[0].faite_le);
  assert.deepEqual(await AJ.ajouterTacheAction(" "), { ok: false, erreur: "texte" });
  db.tables.publications_semaine = [pub()];
  assert.ok((await AJ.cocherTacheAction(`publi:${ID(2)}`, true)).ok);
  assert.ok(db.tables.publications_semaine[0].publiee_le);
  const cle = process.env.FIELD_ENCRYPTION_KEY;
  delete process.env.FIELD_ENCRYPTION_KEY;
  const sans = await AJ.ajouterTacheAction("Tache fictive");
  process.env.FIELD_ENCRYPTION_KEY = cle;
  assert.deepEqual(sans, { ok: false, erreur: "chiffrement" }, "jamais en clair");
});
await test("bonjour : prenom du profil, sinon adresse prenom.nom, sinon rien", () => {
  assert.deepEqual(["Clientine Exemple", "clientine.exemple@domaine-test.lu", "contact@domaine-test.lu", ""].map(J.prenomDe), ["Clientine", "Clientine", "", ""]);
});

// --- Textes et SQL --------------------------------------------------------------
await test("textes : memes cles et memes variables en fr, en, de ; aucun tiret long ni moyen", () => {
  const plat = (o: unknown, p = ""): [string, string][] => Object.entries(o as Record<string, unknown>).flatMap(([k, v]) => (typeof v === "string" ? [[p + k, v] as [string, string]] : plat(v, `${p}${k}.`)));
  const m = Object.fromEntries(["fr", "en", "de"].map((l) => [l, JSON.parse(lire(`messages/${l}.json`))]));
  for (const ns of ["quiz_page", "admin_journee", "admin_quiz", "admin_semaine", "admin_reseaux_leads"]) {
    const fr = plat(m.fr[ns]);
    for (const l of ["en", "de"]) {
      assert.deepEqual(plat(m[l][ns]).map((x) => x[0]), fr.map((x) => x[0]), `${ns} ${l}`);
      const variables = (s: string) => [...s.matchAll(/\{(\w+)/g)].map((x) => x[1]).filter((x) => !/^(one|other)$/.test(x)).sort().filter((x, i, a) => a.indexOf(x) === i).filter((x) => ["n", "x", "y", "prenom", "titre", "jour", "date", "heure", "liste", "type", "commune", "reference", "format", "langue", "total", "s", "lettre", "source", "quoi"].includes(x));
      for (const [k, v] of plat(m[l][ns])) assert.deepEqual(variables(v), variables(fr.find((x) => x[0] === k)![1]), `${ns}.${k} ${l}`);
    }
    for (const l of ["fr", "en", "de"]) for (const [k, v] of plat(m[l][ns])) assert.ok(!/[\u2013\u2014]/.test(v), `${l} ${ns}.${k}`);
  }
});
await test("textes : chaque erreur possible a son message", () => {
  const fr = JSON.parse(lire("messages/fr.json"));
  for (const e of ["session", "vide", "longueur", "reponses", "bonne", "source", "langue", "tiret", "sql72", "enregistrement", "introuvable"]) assert.ok(fr.admin_quiz[`erreur_${e}`], e);
  for (const e of ["session", "valeurs", "sql72", "enregistrement", "introuvable", "pourcentages", "pas_publiee"]) assert.ok(fr.admin_semaine[`erreur_${e}`], e);
  for (const e of ["session", "texte", "sql71", "chiffrement", "enregistrement", "introuvable", "avis"]) assert.ok(fr.admin_journee[`erreur_${e}`], e);
});
await test("SQL 71 a 73 : transaction, RLS, droits retires, controle final, retour en arriere", () => {
  for (const f of ["71_taches_du_jour", "72_quiz_et_semaine", "73_clics_des_liens_suivis"]) {
    const s = lire(`supabase/manual/${f}.sql`);
    const code = s.replace(/^--.*$/gm, "");
    assert.ok(/BEGIN;[\s\S]*COMMIT;[\s\S]*SELECT/.test(code), f);
    assert.ok(/'present'/.test(code) && /'absent'/.test(code), f);
    for (const t of [...code.matchAll(/CREATE TABLE IF NOT EXISTS public\.(\w+)/g)].map((x) => x[1])) assert.ok(new RegExp(`ALTER TABLE public\\.${t} ENABLE ROW LEVEL SECURITY`).test(code), t);
    for (const r of ["PUBLIC", "anon", "authenticated"]) assert.ok(new RegExp(`REVOKE ALL ON TABLE [^;]* FROM ${r};`).test(code), `${f} ${r}`);
    assert.ok(!/\bDROP TABLE|TRUNCATE public|DELETE FROM/.test(code), f);
    assert.ok(/^-- .*DROP TABLE/m.test(s), `${f} retour en arriere`);
  }
});
await test("aucune IA et aucun reseau dans les modules de la nuit", () => {
  for (const f of ["lib/quiz/quiz.ts", "lib/quiz/image.tsx", "lib/quiz/donnees.ts", "lib/reseaux/semaine.ts", "lib/reseaux/liens.ts", "lib/reseaux/leads.ts", "lib/pilotage/journee.ts"]) assert.ok(!/anthropic|mistral|openai|lib\/claude|lib\/ai|\bfetch\(/i.test(lire(f)), f);
  // next/og charge son module de dessin par une adresse « data: » : interne, pas un reseau.
  assert.deepEqual(db.externalCalls.filter((c) => !c.url.startsWith("data:")).map((c) => c.url), []);
});

vraiLog(`\n${ok} OK, ${ko} ECHEC`);
process.exit(ko ? 1 : 0);
