// Audit du 28 dec. 2026, lot 8 : estimations de l'admin.
// A35 (corbeille puis effacement reel), I68 (fourchette a l'envers), IA47
// (liste coupee), IA48 (panne), IA53 a IA56 (statut, messages, etiquettes).
// Routes, pages et composants executes pour de vrai, fausse base, personnes
// inventees. Lancement :
//   node --import ./scripts/test-helpers/no-network.mjs --import tsx scripts/test-audit-8-estimations.mts
import { as } from "./test-helpers/fake-next";
import { strict as assert } from "node:assert";
import { installFakeSupabase } from "./test-helpers/fake-supabase";
import { installerPanneLecture } from "./test-helpers/panne-lecture";
import { MiniRendu, rendre, texteDe } from "./test-helpers/mini-rendu";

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
type Ligne = Record<string, unknown>;
const db = installFakeSupabase({});
const panne = installerPanneLecture();
// Les adresses relatives viennent de l'ecran : le controle choisit la reponse.
let ecran: (url: string, init?: RequestInit) => Promise<Response> = async () => new Response("{}", { status: 200 });
const appels: { url: string; method: string }[] = [];
const suite = globalThis.fetch;
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  if (typeof input === "string" && input.startsWith("/")) {
    appels.push({ url: input, method: init?.method ?? "GET" });
    return ecran(input, init);
  }
  return suite(input, init);
}) as typeof fetch;

const Route = await import("../app/api/admin/estimations/[id]/route");
const { POST } = await import("../app/api/admin/estimations/route");
const Liste = (await import("../app/admin/estimations/page")).default;
const Fiche = (await import("../app/admin/estimations/[id]/page")).default;
const { EstimationsTableau } = await import("../app/admin/estimations/EstimationsTableau");
const { EstimationDetailClient } = await import("../app/admin/estimations/[id]/EstimationDetailClient");
const { NewEstimationForm } = await import("../app/admin/estimations/new/NewEstimationForm");
Object.assign(globalThis, { window: { addEventListener() {}, removeEventListener() {}, confirm: () => true, matchMedia: () => ({ matches: false }) } });
as("admin");

type Element = { props: Record<string, unknown> };
const tousPar = (v: unknown, filtre: (type: unknown) => boolean, vus = new Set<unknown>()): Element[] => {
  if (!v || typeof v !== "object" || vus.has(v)) return [];
  vus.add(v);
  const ici = filtre((v as { type?: unknown }).type) ? [v as Element] : [];
  return [...ici, ...(Array.isArray(v) ? v : Object.values((v as { props?: object }).props ?? {})).flatMap((x) => tousPar(x, filtre, vus))];
};
const nomme = (nom: string) => (t: unknown) => typeof t === "function" && t.name === nom;
const textes = (v: unknown, vus = new Set<unknown>()): string => {
  if (typeof v === "string") return v;
  if (!v || typeof v !== "object" || vus.has(v)) return "";
  vus.add(v);
  return (Array.isArray(v) ? v : Object.values((v as { props?: object }).props ?? {})).map((x) => textes(x, vus)).join(" ");
};

const ID = "00000000-0000-4000-8000-000000008350";
const uuid = (n: number) => `00000000-0000-4000-8000-${String(835000 + n).padStart(12, "0")}`;
const estimation = (x: Ligne = {}): Ligne => ({
  id: ID, inputs: { type: "appartement", commune: "Mamer", delaiVente: "vente_6_mois", contactName: "Personne Inventee" },
  client_output: { price_low: 450000, price_mid: 500000, price_high: 550000, confidence: "HIGH" }, internal_output: { methods: {} },
  contact_name: "Personne Inventee", contact_email: "exemple350@domaine-test.lu", contact_phone: "+352000000350", notes: null, consent: true,
  engine: "evs_5_methods", status: "new", locale: "fr", created_at: "2026-06-01T08:00:00Z", updated_at: null, ...x,
});
const vider = (...lignes: Ligne[]) => {
  panne.tables.clear();
  db.missing.clear();
  for (const k of Object.keys(db.tables)) delete db.tables[k];
  db.tables.estimation_requests = lignes;
  appels.length = 0;
};
const ctx = (id = ID) => ({ params: Promise.resolve({ id }) });
const supprimer = (suffixe = "", id = ID) => Route.DELETE(new Request(`https://exemple.test/api/admin/estimations/${id}${suffixe}`, { method: "DELETE" }), ctx(id));
const json = (url: string, method: string, body: unknown) => new Request(url, { method, headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
const patch = (body: unknown) => Route.PATCH(json(`https://exemple.test/api/admin/estimations/${ID}`, "PATCH", body), ctx());
const creer = (body: Ligne) => POST(json("https://exemple.test/api/admin/estimations", "POST", { delaiVente: RAISON, type: "maison", price_mid: 500000, ...body }));
const { RAISONS } = await import("../lib/estimation/tarifs-visite");
const RAISON = RAISONS[0];
const alerte = (r: MiniRendu) => r.tous((n) => n.props.role === "alert").map(texteDe).join(" ");
const enBase = () => db.tables.estimation_requests[0];

await test("A35 : supprimer met a la corbeille, sans rien effacer", async () => {
  vider(estimation());
  assert.equal((await supprimer()).status, 200);
  assert.equal(enBase().status, "deleted");
  assert.ok(enBase().contact_email);
});
await test("A35 : effacement definitif refuse hors corbeille, sans confirmation ou pour un autre identifiant", async () => {
  vider(estimation());
  assert.equal((await supprimer(`?definitif=${ID}`)).status, 409);
  assert.equal(enBase().status, "new", "la demande est partie a la corbeille au lieu d'etre refusee");
  vider(estimation({ status: "deleted" }));
  assert.equal((await supprimer("?definitif=oui")).status, 400);
  assert.equal((await supprimer("?definitif=")).status, 400);
  assert.ok(enBase().contact_email);
});
await test("A35 : effacement definitif confirme : plus aucune donnee de la personne, le calcul reste", async () => {
  vider(estimation({ status: "deleted" }));
  assert.equal((await supprimer(`?definitif=${ID}`)).status, 200);
  const reste = JSON.stringify(enBase());
  for (const x of ["Inventee", "exemple350", "000350"]) assert.ok(!reste.includes(x), x);
  assert.equal((enBase().client_output as Ligne).price_mid, 500000);
});
await test("A35 : une panne pendant l'effacement est dite, jamais « fait »", async () => {
  vider(estimation({ status: "deleted" }));
  panne.tables.add("estimation_requests");
  assert.ok((await supprimer(`?definitif=${ID}`)).status >= 500);
});
await test("A35 : la corbeille a sa liste, et la liste normale ne la montre pas", async () => {
  vider(estimation(), estimation({ id: uuid(1), status: "deleted" }));
  const ids = async (sp: Ligne) => (tousPar(await Liste({ searchParams: Promise.resolve(sp) }), (t) => t === EstimationsTableau)[0].props.rows as Ligne[]).map((r) => r.id);
  assert.deepEqual(await ids({}), [ID]);
  assert.deepEqual(await ids({ corbeille: "1" }), [uuid(1)]);
});
await test("A35 : la fiche d'une estimation supprimee propose l'effacement, pas la fiche normale", async () => {
  vider(estimation());
  assert.equal(tousPar(await Fiche(ctx()), nomme("EffacerEstimation")).length, 0);
  vider(estimation({ status: "deleted" }));
  assert.equal(tousPar(await Fiche(ctx()), nomme("EffacerEstimation")).length, 1);
});
await test("A35 : a l'ecran, un seul clic n'efface rien ; un refus est dit", async () => {
  const { EffacerEstimation } = await import("../app/admin/estimations/[id]/EffacerEstimation");
  vider();
  const r = rendre(EffacerEstimation, { id: ID });
  r.agir(r.bouton(/Effacer/), "onClick");
  assert.equal(appels.length, 0);
  ecran = async () => new Response(JSON.stringify({ error: "journal" }), { status: 500 });
  r.agir(r.bouton(/Oui, effacer/), "onClick");
  await r.attendre();
  assert.deepEqual(appels, [{ url: `/api/admin/estimations/${ID}?definitif=${ID}`, method: "DELETE" }]);
  assert.ok(alerte(r));
});

await test("I68 : une fourchette a l'envers est refusee, a la creation et a la modification", async () => {
  vider(estimation());
  assert.equal((await creer({ price_low: 600000 })).status, 400);
  assert.equal((await creer({ price_high: 400000 })).status, 400);
  assert.equal(db.tables.estimation_requests.length, 1);
  assert.equal((await creer({ price_low: 450000, price_high: 550000 })).status, 200);
  assert.equal((await creer({})).status, 200);
  assert.equal((await patch({ client_output_override: { price_low: 5, price_mid: 4, price_high: 6 } })).status, 400);
  assert.equal((await patch({ client_output_override: { price_low: 4, price_mid: 5, price_high: 6 } })).status, 200);
});
await test("IA47 : au-dela de 100 estimations, la liste dit qu'elle est coupee", async () => {
  vider(...Array.from({ length: 101 }, (_, i) => estimation({ id: uuid(i) })));
  const p = await Liste({ searchParams: Promise.resolve({}) });
  assert.equal((tousPar(p, (t) => t === EstimationsTableau)[0].props.rows as unknown[]).length, 100);
  const alertes = (x: unknown) => tousPar(x, nomme("ListeCoupee")).length;
  assert.equal(alertes(p), 1);
  vider(...Array.from({ length: 100 }, (_, i) => estimation({ id: uuid(i) })));
  assert.equal(alertes(await Liste({ searchParams: Promise.resolve({}) })), 0);
});
await test("IA48 : une panne de lecture n'est pas une estimation introuvable", async () => {
  vider(estimation());
  panne.tables.add("estimation_requests");
  assert.equal(tousPar(await Fiche(ctx()), nomme("LectureImpossible")).length, 1);
  vider();
  await assert.rejects(async () => Fiche(ctx()));
});

const detail = (x: Ligne = {}) => rendre(EstimationDetailClient, {
  id: ID, status: "new", notes: null, contactEmail: "exemple350@domaine-test.lu", contactPhone: null, contactName: null, consent: true, refinementSentAt: null,
  refinementEnvoi: { etat: "pret" }, refinementJournal: [], copieActive: false, weightsInitial: {},
  methods: { observatoire: { applicable: true, price: 500000, details: {}, warnings: [] } },
  statusLabels: { new: "Nouvelle", in_progress: "En cours", avis_sent: "Avis", mandate_signed: "Mandat", closed: "Close" },
  methodLabels: { observatoire: "M1", hedonic: "M2", statec_reference: "M3", sales_comparison: "M4", depreciated_replacement: "M5", income_capitalization: "M6" }, ...x,
});
const actif = (r: MiniRendu) => r.tous((n) => n.props["aria-pressed"] === true).map((n) => texteDe(n).trim());
const vraiDelai = globalThis.setTimeout;
await test("IA53 : statut non enregistre : l'ancien revient, le message reste, pres des notes", async () => {
  ecran = async () => new Response("{}", { status: 500 });
  const longs: number[] = [];
  globalThis.setTimeout = ((f: () => void, ms?: number) => { if ((ms ?? 0) > 1000) longs.push(ms!); return vraiDelai(f, ms); }) as typeof setTimeout;
  try {
    const r = detail();
    r.agir(r.bouton("En cours"), "onClick");
    await r.attendre();
    assert.deepEqual(actif(r), ["Nouvelle"]);
    assert.ok(alerte(r));
    assert.deepEqual(longs, [], "le message s'efface tout seul");
    let boite = r.un((n) => n.type === "textarea").parent;
    while (boite && !/section/.test(boite.type)) boite = boite.parent;
    const dedans = (n: MiniRendu["racine"]): boolean => n.props.role === "alert" || n.enfants.some((e) => typeof e !== "string" && dedans(e));
    assert.ok(boite && dedans(boite), "message loin des notes");
  } finally {
    globalThis.setTimeout = vraiDelai;
  }
});
await test("IA54 : coupure de reseau : message en francais, jamais le texte du navigateur", async () => {
  ecran = async () => { throw new TypeError("Failed to fetch"); };
  const r = detail();
  r.agir(r.bouton("En cours"), "onClick");
  await r.attendre();
  assert.ok(alerte(r));
  assert.doesNotMatch(alerte(r), /Failed to fetch/);
  const n = rendre(NewEstimationForm, { raisons: [[RAISON, "Vendre"]] });
  n.agir(n.tous((x) => x.type === "select")[0], "onChange", { target: { value: RAISON } });
  n.taper(n.tous((x) => x.type === "input" && x.props.type === "number").at(-2)!, "500000");
  n.agir(n.tous((x) => x.type === "button")[0], "onClick");
  await n.attendre();
  assert.ok(alerte(n));
  assert.doesNotMatch(alerte(n), /Failed to fetch/);
});
await test("IA54 : affinage, reponse perdue : l'ecran dit que l'e-mail est peut-etre parti", async () => {
  const r = detail();
  as("admin");
  db.tables.estimation_requests = [estimation()];
  // Session perdue pendant l'action : la garde leve, comme une reponse perdue.
  const { session } = await import("./test-helpers/fake-next");
  const avant = session.user;
  Object.defineProperty(session, "user", { configurable: true, get() { throw new TypeError("Failed to fetch"); } });
  try {
    r.agir(r.bouton(/affinage/i), "onClick");
    await r.attendre();
  } finally {
    Object.defineProperty(session, "user", { configurable: true, writable: true, value: avant });
  }
  assert.deepEqual(r.erreurs, []);
  assert.match(alerte(r), /peut-être|parti/);
});
await test("IA55 : les notes et chaque curseur ont une etiquette reliee", () => {
  const r = detail();
  const cibles = new Set(r.tous((n) => n.type === "label").map((n) => n.props.htmlFor));
  for (const c of r.tous((n) => n.type === "textarea" || n.props.type === "range")) assert.ok(c.props.id && cibles.has(c.props.id), String(c.type));
});
await test("IA56 : une ligne du tableau qui ne fait rien ne montre pas la main", () => {
  const t = (c: string) => c;
  const r = rendre(EstimationsTableau, { rows: [estimation()], t, tDate: t, unknown: "?", dateCell: () => "date" });
  for (const l of r.tous((n) => n.type === "tr")) assert.doesNotMatch(String(l.props.className ?? ""), /cursor-pointer/);
});

const { ValueOpinionGenerator } = await import("../components/admin/ValueOpinionGenerator");
await test("I3 : avis de valeur, chaque bouton ouvre son propre champ, un fichier refuse est dit", async () => {
  const r = rendre(ValueOpinionGenerator, { estimationId: ID, defaultLang: "fr" });
  const boutons = r.tous((n) => n.type === "button").slice(0, 4);
  for (const b of boutons) r.agir(b, "onClick");
  assert.deepEqual(r.clics.map((p) => [p.accept === "application/pdf" ? "pdf" : String(p.accept).includes("pdf") ? "plan" : "photo", p.capture ?? null, !!p.multiple]), [["photo", "environment", false], ["photo", null, true], ["plan", null, true], ["pdf", null, true]]);
  const champ = r.tous((n) => n.props.type === "file")[3];
  r.agir(champ, "onChange", { target: { files: [new File(["x"], "essai.txt", { type: "text/plain" })], value: "" } });
  await r.attendre();
  assert.match(alerte(r) + texteDe(r.racine), /essai\.txt/);
  r.demonter();
});
await test("IA99 : avis de valeur, assemblage rate : message en francais, sans detail technique", async () => {
  const r = rendre(ValueOpinionGenerator, { estimationId: ID, defaultLang: "fr" });
  ecran = async () => { throw new Error("detail technique du navigateur"); };
  r.agir(r.tous((n) => n.type === "button").at(-1)!, "onClick");
  await r.attendre();
  assert.match(alerte(r), /annexes a échoué/);
  assert.doesNotMatch(alerte(r), /technique/);
});

console.log(`\n${ok} PASS, ${ko} FAIL`);
process.exit(ko ? 1 : 0);
