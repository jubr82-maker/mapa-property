// Audit du 28 dec. 2026, lot 8, fiche off-market : IA42 (saisie perdue en
// changeant d'onglet), IA43 (lien du mandat signe jamais enregistre), IA44
// (prix refuse s'il n'est pas un multiple de 1000), IA45 (prix sur demande
// impossible a publier), IA46 (aucun message apres l'enregistrement).
// Composant et action executes pour de vrai, fausse base, biens inventes.
// Lancement :
//   node --import ./scripts/test-helpers/no-network.mjs --import tsx scripts/test-audit-8-offmarket.mts
import { as } from "./test-helpers/fake-next";
import { strict as assert } from "node:assert";
import { installFakeSupabase } from "./test-helpers/fake-supabase";
import { estCache, rendre, texteDe, type MiniRendu, type Noeud } from "./test-helpers/mini-rendu";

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
const O = await import("../app/admin/offmarket/actions");
const { OffmarketForm } = await import("../components/admin/OffmarketForm");
const B = await import("../components/admin/ClaudeTranslateButton");
as("admin");

const BIEN = "00000000-0000-4000-8000-000000000842";
const ligne = (l: Ligne = {}): Ligne => ({ id: BIEN, reference: "OM-EXEMPLE-8", title: "Bien exemple", country: "LU", property_type: "maison", price_mode: "exact", price_estimate: 900000, status: "draft", is_published: false, short_pitch: "Phrase courte", description: "<p>Texte</p>", highlights: ["Jardin"], prestations: ["Jardin"], ...l });
const semer = (l: Ligne = {}) => {
  for (const k of Object.keys(db.tables)) delete db.tables[k];
  db.tables.properties_offmarket = [ligne(l)];
};
const om = () => db.tables.properties_offmarket[0];
/** Champs que le navigateur enverrait, comme FormData (ecran cache compris). */
const champs = (r: MiniRendu): FormData => {
  const f = new FormData();
  for (const n of r.tous((x) => ["input", "select", "textarea"].includes(x.type) && typeof x.props.name === "string" && !x.props.disabled)) {
    if (n.props.type === "checkbox" && !(n.props.checked ?? n.props.defaultChecked)) continue;
    f.append(String(n.props.name), String(n.props.type === "checkbox" ? "on" : (n.props.value ?? n.props.defaultValue ?? "")));
  }
  return f;
};
/** L'action peut finir par une redirection : elle a alors enregistre. */
const envoyer = async (f: FormData): Promise<{ ok: boolean; error?: string; url?: string }> =>
  O.updateOffmarket(BIEN, f).catch((e: Error) => {
    if (e.message.startsWith("NEXT_REDIRECT")) return { ok: true, url: e.message };
    throw e;
  });
const visible = (r: MiniRendu, name: string): Noeud | undefined => r.tous((n) => n.props.name === name && !estCache(n))[0];

await test("IA42 : creation, les champs des quatre onglets restent dans la page ; un seul onglet est montre", () => {
  const r = rendre(OffmarketForm, { row: null, mode: "create" });
  for (const n of ["city_real", "surface_habitable", "title", "price_mode", "exclusive_until"]) assert.ok(r.tous((x) => x.props.name === n).length > 0, `champ ${n} absent de la page`);
  assert.ok(visible(r, "city_real") && !visible(r, "title"), "onglet de depart");
  r.agir(r.bouton(/Contenu/), "onClick");
  assert.ok(visible(r, "title") && !visible(r, "city_real"), "apres le changement d'onglet");
  assert.deepEqual(r.recrees, []);
});
await test("IA42 : un champ obligatoire vide dans un onglet cache : l'onglet s'ouvre tout seul", () => {
  const r = rendre(OffmarketForm, { row: null, mode: "create" });
  const titre = { closest: () => ({ getAttribute: () => "content" }) };
  r.agir(r.un((n) => n.type === "form"), "onInvalid", { target: titre, currentTarget: { querySelector: () => titre } });
  assert.ok(visible(r, "title"));
});
await test("IA42 : fiche enregistree avec ses quatre onglets : rien n'est perdu ni change", async () => {
  semer({ city_real: "Ville exemple", garage: 2, dressing: true, price_estimate: 749500 });
  const avant = { ...om() };
  assert.equal((await envoyer(champs(rendre(OffmarketForm, { row: om(), mode: "edit" })))).ok, true);
  for (const k of ["title", "city_real", "garage", "dressing", "price_estimate", "status", "short_pitch"]) assert.deepEqual(om()[k], avant[k], k);
});
await test("textes francais inchanges : aucune traduction demandee, aucune redirection vers un avertissement", async () => {
  semer();
  const r = await envoyer(champs(rendre(OffmarketForm, { row: om(), mode: "edit" })));
  assert.equal(r.url, undefined);
});
await test("IA43 : le lien du mandat signe est enregistre ; une adresse non https est refusee", async () => {
  semer();
  const f = champs(rendre(OffmarketForm, { row: om(), mode: "edit" }));
  f.set("signed_mandate_url", "https://exemple.test/mandat.pdf");
  assert.equal((await envoyer(f)).ok, true);
  assert.equal(om().signed_mandate_url, "https://exemple.test/mandat.pdf");
  f.set("signed_mandate_url", "javascript:alert(1)");
  assert.equal((await envoyer(f)).ok, false);
  assert.equal(om().signed_mandate_url, "https://exemple.test/mandat.pdf");
});
await test("IA44 : les prix acceptent tous les montants", () => {
  for (const price_mode of ["exact", "range"]) {
    const r = rendre(OffmarketForm, { row: ligne({ price_mode }), mode: "edit" });
    for (const n of r.tous((x) => x.props.type === "number" && /^price_/.test(String(x.props.name)))) assert.equal(n.props.step, "any", String(n.props.name));
  }
});
await test("IA45 : « prix sur demande » et prix maximum seul suffisent pour publier ; sans aucun prix, refus", async () => {
  for (const [l, attendu] of [[{ price_mode: "on_demand", price_on_demand: true, price_estimate: null }, true], [{ price_mode: "range", price_estimate: null, price_max: 1200000 }, true], [{ price_estimate: null }, false]] as [Ligne, boolean][]) {
    semer(l);
    const vue = rendre(OffmarketForm, { row: om(), mode: "edit" });
    assert.equal(/Publication bloquée|Prix/.test(texteDe(vue.racine)) && vue.tous((n) => String(n.props.className).includes("border-emerald-300")).length === 1, attendu, `ecran ${JSON.stringify(l)}`);
    const f = champs(vue);
    f.set("status", "published");
    assert.equal((await envoyer(f)).ok, attendu, `action ${JSON.stringify(l)}`);
  }
});
await test("IA46 : apres un enregistrement reussi, l'ecran le dit", async () => {
  semer();
  const r = rendre(OffmarketForm, { row: om(), mode: "edit" });
  (r.un((n) => n.type === "form").props.action as (f: FormData) => void)(champs(r));
  await r.attendre();
  assert.match(texteDe(r.un((n) => n.props.role === "status", "message")), /enregistr/i);
});
await test("B11 : les textes anglais et allemands se saisissent et s'enregistrent ; sans eux, un texte francais change est signale", async () => {
  semer();
  const r = rendre(OffmarketForm, { row: om(), mode: "edit" });
  r.taper(r.champ("title"), "Nouveau titre");
  const sans = await envoyer(champs(r));
  assert.match(sans.url ?? "", /traduction=bloquee/);
  semer();
  const v = rendre(OffmarketForm, { row: om(), mode: "edit" });
  v.taper(v.champ("title"), "Nouveau titre");
  v.taper(v.champ("title_en"), "New title");
  v.taper(v.champ("title_de"), "Neuer Titel");
  assert.equal((await envoyer(champs(v))).url, undefined, "avertissement a tort");
  assert.deepEqual([om().title, om().title_en, om().title_de], ["Nouveau titre", "New title", "Neuer Titel"]);
});
await test("B11 : bouton de traduction sur une fiche existante ; les textes recus remplissent les champs, rien n'est enregistre", () => {
  semer();
  const usage = { ready: false, usdPerEur: null, monthUsd: 0, budget: { usd: 200 } } as never;
  const { ClaudeTranslateButton } = B;
  (globalThis as { window?: unknown }).window ??= { addEventListener() {}, removeEventListener() {}, confirm: () => true };
  let props: Record<string, unknown> = {};
  const vue = rendre(OffmarketForm, { row: om(), mode: "edit", claudeUsage: usage });
  assert.ok(vue.tous((n) => "data-claude-translate" in n.props).length === 1, "bouton absent");
  assert.ok(typeof ClaudeTranslateButton === "function");
  props = vue.proprietes("ClaudeTranslateButton")!;
  const x = { title: "T", description: "<p>D</p>", short: "S" };
  assert.equal((props.onTranslated as (a: unknown, b: unknown) => number)(x, { ...x, short: "" }), 5);
  vue.stabiliser();
  assert.equal(vue.champ("title_en").props.value, "T");
  assert.equal(vue.champ("description_de").props.value, "<p>D</p>");
  assert.equal(om().title_en, undefined);
  delete (globalThis as { window?: unknown }).window;
});
await test("colonne absente en base : retiree et nouvel essai (message reel de Supabase)", async () => {
  semer();
  const fetchBase = globalThis.fetch;
  let refus = 0;
  globalThis.fetch = (async (u: RequestInfo | URL, i?: RequestInit) => {
    if (i?.method === "PATCH" && String(u).includes("/properties_offmarket") && String(i.body).includes("highlights_en")) {
      refus++;
      return new Response(JSON.stringify({ code: "PGRST204", message: "Could not find the 'highlights_en' column of 'properties_offmarket' in the schema cache" }), { status: 400, headers: { "content-type": "application/json" } });
    }
    return fetchBase(u, i);
  }) as typeof fetch;
  try {
    const f = champs(rendre(OffmarketForm, { row: om(), mode: "edit" }));
    f.set("region", "Centre");
    assert.equal((await envoyer(f)).ok, true);
    assert.deepEqual([refus, om().region], [1, "Centre"]);
  } finally {
    globalThis.fetch = fetchBase;
  }
});

console.log(`\n${ok} PASS, ${ko} FAIL`);
process.exit(ko ? 1 : 0);
