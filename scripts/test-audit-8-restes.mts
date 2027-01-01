// Audit du 28 dec. 2026, lot 8, derniers points de l'admin : I12, I135, I205,
// I213, I214, IA2, IA9, IA40, IA96. Pages et composants executes pour de vrai,
// fausse base, donnees inventees.
// Lancement :
//   node --import ./scripts/test-helpers/no-network.mjs --import tsx scripts/test-audit-8-restes.mts
import { as } from "./test-helpers/fake-next";
import { strict as assert } from "node:assert";
import { FAKE_SUPABASE_URL, installFakeSupabase } from "./test-helpers/fake-supabase";
import { installerPanneLecture } from "./test-helpers/panne-lecture";
import { rendre, texteDe } from "./test-helpers/mini-rendu";

let ok = 0;
let ko = 0;
const db = installFakeSupabase({});
const panne = installerPanneLecture();
db.rpc.security_journal_add = () => null;
// Comme la vraie base : 1 000 lignes au plus par lecture.
const suite = globalThis.fetch;
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url);
  const r = await suite(input, init);
  if (url.origin !== FAKE_SUPABASE_URL || !url.pathname.startsWith("/rest/v1/") || (init?.method ?? "GET") !== "GET" || !r.ok) return r;
  const lignes = (await r.clone().json().catch(() => null)) as unknown;
  if (!Array.isArray(lignes) || lignes.length <= 1000) return r;
  return new Response(JSON.stringify(lignes.slice(0, 1000)), { status: r.status, headers: r.headers });
}) as typeof fetch;

const test = async (nom: string, fn: () => void | Promise<void>) => {
  panne.tables.clear();
  db.missing.clear();
  for (const k of Object.keys(db.tables)) delete db.tables[k];
  as("admin");
  try {
    await fn();
    ok++;
    console.log(`PASS ${nom}`);
  } catch (e) {
    ko++;
    console.log(`FAIL ${nom}\n  ${e instanceof Error ? e.message.slice(0, 300) : e}`);
  }
};
// Un morceau absent (avant correction) fait echouer ses verifications seulement.
const charger = async (p: string) => (await import(p).catch(() => ({}))) as Record<string, unknown>;
const textes = (v: unknown, vus = new Set<unknown>()): string => {
  if (typeof v === "string") return v;
  if (!v || typeof v !== "object" || vus.has(v)) return "";
  vus.add(v);
  return (Array.isArray(v) ? v : Object.values((v as { props?: object }).props ?? {})).map((x) => textes(x, vus)).join(" ");
};
const id = (n: number) => `00000000-0000-4000-8000-${String(880000 + n).padStart(12, "0")}`;

const { loadVisitorIntelligence } = await import("../lib/admin/visitor-intelligence");
const Activite = (await import("../app/admin/activite/page")).default;
const Remuneration = (await import("../app/admin/remuneration/page")).default;
const { ErreurExpliquee } = await import("../components/admin/aide/ErreurExpliquee");
const { DocumentsManager } = await import("../components/admin/DocumentsManager");
const retour = await charger("../lib/admin/retour");
const cartes = await charger("../lib/admin/cartes-tableau");
const pageErreur = await charger("../app/admin/error");
const { LEXIQUE } = await import("../lib/admin/aide/lexique");
const { PAGES_ESTIMATIONS } = await import("../lib/admin/aide/pages/estimations");
const { honoraires } = await import("../lib/legal/honoraires");

const compter = (v: unknown, type: unknown, vus = new Set<unknown>()): number => {
  if (!v || typeof v !== "object" || vus.has(v)) return 0;
  vus.add(v);
  return ((v as { type?: unknown }).type === type ? 1 : 0) + (Array.isArray(v) ? v : Object.values((v as { props?: object }).props ?? {})).reduce((s: number, x) => s + compter(x, type, vus), 0);
};

// ---------------------------------------------------------------- I205
await test("I205 : activite, plus de 1 000 actions sont toutes comptees", async () => {
  db.tables.tracking_events = Array.from({ length: 1203 }, (_, i) => ({ id: id(i), event_type: "estimation_compute", event_data: null, created_at: new Date(Date.now() - (i + 1) * 60_000).toISOString() }));
  assert.equal((await loadVisitorIntelligence()).volumeByType.counts90d.estimation, 1203);
});
for (const table of ["tracking_events", "property_views", "leads", "properties"]) {
  await test(`I205 : activite, ${table} en panne : la page dit que la lecture est impossible`, async () => {
    db.tables.leads = [{ id: id(1), created_at: new Date().toISOString(), type: "contact", property_ref: id(2) }];
    const avant = compter(await Activite(), ErreurExpliquee);
    panne.tables.add(table);
    const vi = (await loadVisitorIntelligence()).available as Record<string, boolean>;
    assert.ok(Object.values(vi).some((x) => !x), `annonce comme lu : ${JSON.stringify(vi)}`);
    assert.ok(compter(await Activite(), ErreurExpliquee) > avant);
  });
}

// ------------------------------------------------------------ IA9, I12
await test("IA9 : retour arriere, la liste des pages visitees revient au meme endroit", () => {
  const suivre = retour.suivrePages as (p: string[], url: string, arriere: boolean) => string[];
  assert.equal(typeof suivre, "function");
  const l = "/admin/contacts?q=exemple";
  const c = "/admin/contacts/C-2026-0003";
  const a = "/admin/affaires/A-2026-0001";
  assert.deepEqual(suivre([l, c, a], c, true), [l, c]);
  // Un lien vers une page deja vue n'est pas un retour : la page d'avant est l'affaire.
  assert.deepEqual(suivre([l, c, a], c, false), [l, c, a, c]);
  // Memes filtres changes : remplacee ; meme page : inchangee ; avance : ajoutee.
  assert.deepEqual(suivre([l], "/admin/contacts?q=autre", false), ["/admin/contacts?q=autre"]);
  assert.deepEqual(suivre([l, c], c, false), [l, c]);
  assert.deepEqual(suivre([l, c], a, true), [l, c, a]);
});

// ---------------------------------------------------------------- I135
await test("I135 : remuneration, en 2027 la page dit que les baremes sont ceux de 2026", async () => {
  const page = () => Remuneration({ searchParams: Promise.resolve({}) } as never);
  const Vraie = globalThis.Date;
  // Les deux annees sont figees : le test donne le meme resultat quel que soit le jour.
  let fige = Vraie.parse("2026-12-10T10:00:00Z");
  globalThis.Date = class extends Vraie {
    constructor(...a: unknown[]) {
      super(...((a.length ? a : [fige]) as [number]));
    }
    static now() { return fige; }
  } as DateConstructor;
  try {
    assert.doesNotMatch(textes(await page()), /barèmes de 2026/);
    fige = Vraie.parse("2027-01-10T10:00:00Z");
    assert.match(textes(await page()), /barèmes de 2026/);
  } finally {
    globalThis.Date = Vraie;
  }
});

// ---------------------------------------------------------------- IA40
await test("IA40 : documents sur telephone, un echec est annonce et explique", async () => {
  Object.assign(globalThis, { window: { addEventListener() {}, removeEventListener() {}, confirm: () => true, matchMedia: () => ({ matches: true }) }, confirm: () => true });
  const doc = { id: id(7), title: "Document exemple", category: "autre", file_url: "x", signed_url: null, is_public: false, created_at: "2026-12-01T10:00:00Z" };
  const r = rendre(DocumentsManager, { documents: [doc] });
  const carte = r.un((n) => n.props["data-admin-list-card"] !== undefined, "carte");
  const bouton = r.tous((n) => n.type === "button" && texteDe(n).trim() === "Supprimer").find((n) => { for (let p = n.parent; p; p = p.parent) if (p === carte) return true; return false; });
  assert.ok(bouton, "bouton Supprimer de la carte");
  as("anonymous");
  r.agir(bouton, "onClick");
  await r.attendre();
  const alertes = r.tous((n) => n.props.role === "alert").filter((n) => { for (let p = n.parent; p; p = p.parent) if (p.props["data-admin-list-card"] !== undefined) return true; return false; });
  assert.equal(alertes.length, 1);
  assert.match(texteDe(alertes[0]), /Quoi faire/);
});

// ---------------------------------------------------------------- IA96
await test("IA96 : tableau en cartes, le detail s'ouvre aussi au clavier, sur telephone seulement", () => {
  const attributs = cartes.attributsCarte as (e: { telephone: boolean; repliees: number; ouverte: boolean }) => Record<string, string | null>;
  assert.equal(typeof attributs, "function");
  assert.deepEqual(attributs({ telephone: true, repliees: 2, ouverte: false }), { tabindex: "0", "aria-expanded": "false" });
  assert.deepEqual(attributs({ telephone: true, repliees: 2, ouverte: true }), { tabindex: "0", "aria-expanded": "true" });
  assert.deepEqual(attributs({ telephone: false, repliees: 2, ouverte: false }), { tabindex: null, "aria-expanded": null });
  assert.deepEqual(attributs({ telephone: true, repliees: 0, ouverte: false }), { tabindex: null, "aria-expanded": null });
  const touche = cartes.toucheOuvre as (k: string) => boolean;
  assert.deepEqual(["Enter", " ", "Tab", "a"].map(touche), [true, true, false, false]);
});

// ----------------------------------------------------------------- IA2
await test("IA2 : une page de l'admin en panne propose de recommencer, sans detail technique", () => {
  let essais = 0;
  const r = rendre(pageErreur.default, { error: new Error("secret exemple88@domaine-test.lu"), reset() {}, retry: () => void essais++ });
  assert.doesNotMatch(texteDe(r.racine), /domaine-test/);
  assert.match(texteDe(r.racine), /Quoi faire/);
  assert.equal(r.tous((n) => n.props.role === "alert").length, 1);
  r.agir(r.bouton("Réessayer"), "onClick");
  assert.equal(essais, 1);
});

// ---------------------------------------------------------- I213, I214
await test("I213 : aide, aucun tarif de visite recopie ; les taux des mandats sont ceux des honoraires", () => {
  const aide = JSON.stringify([LEXIQUE, PAGES_ESTIMATIONS]);
  assert.doesNotMatch(aide, /\b(350|500|650)[\s\u00a0]€/);
  const pages = honoraires.fr.sections.flatMap((s) => s.paragraphs ?? []).map((p) => p.replace(/[\u00a0\u202f]/g, " "));
  const taux = (debut: string) => pages.find((p) => p.startsWith(debut))?.match(/: (\d+ %(?: à \d+ %)? HT)/)?.[1];
  const mots = new Map(LEXIQUE.map((m) => [m.cle, m.definition.replace(/\u00a0/g, " ")]));
  for (const [cle, debut] of [["mandat-exclusif", "Mandat Exclusif"], ["mandat-semi-exclusif", "Mandat Semi-Exclusif"], ["mandat-simple", "Mandat Simple"], ["mandat-autonome", "Mandat Autonome"], ["mandat-de-recherche", "Luxembourg : 3 %"]]) {
    const t = taux(debut);
    assert.ok(t, `honoraires : ${debut}`);
    assert.ok(mots.get(cle)?.includes(t), `${cle} : ${t}`);
  }
});
await test("I214 : aide, la meme reponse partout sur la lecture des notes par le client", async () => {
  const { PAGES_BIENS_SITE } = (await import("../lib/admin/aide/pages/biens-site")) as { PAGES_BIENS_SITE: readonly { questions: readonly { question: string; reponse: string }[] }[] };
  const q = [...PAGES_BIENS_SITE, ...PAGES_ESTIMATIONS].flatMap((p) => p.questions as readonly { question: string; reponse: string }[]).filter((x) => /lire mes notes/.test(x.question));
  assert.ok(q.length >= 2);
  for (const x of q) assert.match(x.reponse, /demande ses données/);
});

console.log(`\n${ok} PASS, ${ko} FAIL`);
process.exit(ko ? 1 : 0);
