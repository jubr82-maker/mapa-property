// Audit du 28 dec. 2026, lot 8 : une lecture en panne ne doit jamais ouvrir un
// formulaire vide ou d'origine, qui effacerait ensuite les vraies donnees.
// IA90 et IA91 (ventes), I133 (modeles d'annonces), I204 (menu), I206
// (reglages de la remuneration), IA93 (date du jour).
// Pages et composants executes pour de vrai, fausse base, donnees inventees.
// Lancement :
//   node --import ./scripts/test-helpers/no-network.mjs --import tsx scripts/test-audit-8-lectures.mts
import { as } from "./test-helpers/fake-next";
import { strict as assert } from "node:assert";
import { FAKE_SUPABASE_URL, installFakeSupabase } from "./test-helpers/fake-supabase";
import { installerPanneLecture } from "./test-helpers/panne-lecture";
import { rendre } from "./test-helpers/mini-rendu";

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
// Reponses imposees aux lectures d'une table, dans l'ordre : null laisse passer.
type Reponse = { code: string; message: string } | null;
const imposees: Record<string, (url: URL) => Reponse> = {};
const suite = globalThis.fetch;
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url);
  const table = url.pathname.replace("/rest/v1/", "");
  if (url.origin === FAKE_SUPABASE_URL && (init?.method ?? "GET") === "GET" && imposees[table]) {
    const e = imposees[table](url);
    if (e) return new Response(JSON.stringify(e), { status: 400, headers: { "content-type": "application/json" } });
  }
  return suite(input, init);
}) as typeof fetch;

const Modifier = (await import("../app/admin/ventes-realisees/[id]/edit/page")).default;
const Ventes = (await import("../app/admin/ventes-realisees/page")).default;
const { SaleForm } = await import("../app/admin/ventes-realisees/SaleForm");
const { VentesTableau } = await import("../app/admin/ventes-realisees/VentesTableau");
const { AdminNotice } = await import("../components/admin/AdminNotice");
const Modeles = (await import("../app/admin/settings/modeles/page")).default;
const FicheBien = (await import("../app/admin/properties/[id]/page")).default;
const { ListingTemplatesEditor } = await import("../components/admin/ListingTemplatesEditor");
const { chargerMenu } = await import("../lib/admin/menu-prefs");
const R = await import("../lib/admin/remuneration-reglages");
const Remuneration = (await import("../app/admin/remuneration/page")).default;
const ReglagesRemuneration = (await import("../app/admin/remuneration/reglages/page")).default;
const { SettingsForm } = await import("../app/admin/remuneration/reglages/SettingsForm");
const { supabaseService } = await import("../lib/supabase-service");
Object.assign(globalThis, { window: { addEventListener() {}, removeEventListener() {}, confirm: () => true, matchMedia: () => ({ matches: false }) } });
as("admin");

type Element = { props: Record<string, unknown> };
const tous = (v: unknown, type: unknown, vus = new Set<unknown>()): Element[] => {
  if (!v || typeof v !== "object" || vus.has(v)) return [];
  vus.add(v);
  const ici = (v as { type?: unknown }).type === type ? [v as Element] : [];
  return [...ici, ...(Array.isArray(v) ? v : Object.values((v as { props?: object }).props ?? {})).flatMap((x) => tous(x, type, vus))];
};
const textes = (v: unknown, vus = new Set<unknown>()): string => {
  if (typeof v === "string") return v;
  if (!v || typeof v !== "object" || vus.has(v)) return "";
  vus.add(v);
  return (Array.isArray(v) ? v : Object.values((v as { props?: object }).props ?? {})).map((x) => textes(x, vus)).join(" ");
};
const DELAI = { code: "57014", message: "canceling statement due to statement timeout" };
const COLONNE = (c: string) => ({ code: "42703", message: `column mapa_historical_sales.${c} does not exist` });
const vider = () => {
  panne.tables.clear();
  db.missing.clear();
  for (const k of Object.keys(imposees)) delete imposees[k];
  for (const k of Object.keys(db.tables)) delete db.tables[k];
};
const VENTE = "00000000-0000-4000-8000-000000008900";
const vente = (n = 0): Ligne => ({ id: n ? `00000000-0000-4000-8000-${String(890000 + n).padStart(12, "0")}` : VENTE, property_type: "maison", surface_habitable: 120, surface_terrain: 300, chambres: 3, classe_energie: "C", annee_construction: 1990, etat: "bon", adresse: "1 rue de l'Exemple", commune: "Mamer", prix_vente: 800000, date_acte: "2026-06-01", agent: "julien", notes: null, created_at: "2026-06-01T08:00:00Z", comparable_override: null, commission_mode: "pourcentage", commission_taux: 3, commission_ht: 24000, tva_taux: 17 });
const modifier = () => Modifier({ params: Promise.resolve({ id: VENTE }) });
const ventes = () => Ventes({ searchParams: Promise.resolve({}) });
/** Erreur pour toute lecture qui demande cette colonne. */
const sans = (colonne: string, e: Reponse) => (u: URL) => ((u.searchParams.get("select") ?? "").includes(colonne) ? e : null);

await test("IA90 : une lecture en panne n'ouvre pas la fiche de vente sans sa commission", async () => {
  vider();
  db.tables.mapa_historical_sales = [vente()];
  imposees.mapa_historical_sales = sans("commission_mode", DELAI);
  assert.equal(tous(await modifier(), SaleForm).length, 0, "formulaire ouvert sans la commission");
});
await test("IA90 : colonnes de commission absentes de la base, la vente reste modifiable", async () => {
  vider();
  db.tables.mapa_historical_sales = [vente()];
  imposees.mapa_historical_sales = sans("commission_mode", COLONNE("commission_mode"));
  assert.equal(tous(await modifier(), SaleForm).length, 1);
});
await test("IA91 : ventes, une lecture en panne est dite ; elle ne passe pas pour une base sans commission", async () => {
  vider();
  db.tables.mapa_historical_sales = [vente()];
  imposees.mapa_historical_sales = sans("commission_mode", DELAI);
  const p = await ventes();
  assert.equal(tous(p, VentesTableau).length, 0);
  assert.equal(tous(p, AdminNotice).length, 0);
});
await test("IA91 : ventes, colonne absente : la liste reste lisible, l'avertissement juste", async () => {
  for (const [colonne, attendu] of [["commission_mode", "commission"], ["comparable_override", "comparable"]]) {
    vider();
    db.tables.mapa_historical_sales = [vente()];
    imposees.mapa_historical_sales = sans(colonne, COLONNE(colonne));
    const p = await ventes();
    assert.equal(tous(p, VentesTableau).length, 1, colonne);
    assert.deepEqual(tous(p, AdminNotice).map((n) => n.props.kind), [attendu]);
  }
});
await test("IA91 : ventes, au-dela de 500 lignes toutes sont lues, les totaux sont justes", async () => {
  vider();
  db.tables.mapa_historical_sales = Array.from({ length: 1203 }, (_, i) => vente(i + 1));
  const t = tous(await ventes(), VentesTableau);
  assert.equal((t[0].props.lignes as unknown[]).length, 1203);
});
await test("IA93 : la date d'une nouvelle vente est celle du jour a Luxembourg, a l'ouverture", () => {
  const Vraie = globalThis.Date;
  // 27 mars a 23 h 30 en temps universel : deja le 28 a Luxembourg.
  const fige = Vraie.parse("2027-03-27T23:30:00Z");
  globalThis.Date = class extends Vraie {
    constructor(...a: unknown[]) {
      super(...((a.length ? a : [fige]) as [number]));
    }
    static now() { return fige; }
  } as DateConstructor;
  try {
    const r = rendre(SaleForm, { luPlaces: [] });
    assert.ok(JSON.stringify(r.proprietes("DateField")?.value).includes("2027-03-28"), String(r.proprietes("DateField")?.value));
  } finally {
    globalThis.Date = Vraie;
  }
});

await test("I133 : modeles d'annonces illisibles, l'editeur ne s'ouvre pas sur les modeles d'origine", async () => {
  vider();
  panne.tables.add("listing_templates");
  assert.equal(tous(await Modeles(), ListingTemplatesEditor).length, 0);
});
await test("I133 : table des modeles absente ou vide, l'editeur s'ouvre", async () => {
  vider();
  assert.equal(tous(await Modeles(), ListingTemplatesEditor).length, 1);
  db.missing.add("listing_templates");
  assert.equal(tous(await Modeles(), ListingTemplatesEditor).length, 1);
});
await test("I133 : fiche d'un bien, modeles illisibles : la page le dit", async () => {
  vider();
  const id = "00000000-0000-4000-8000-000000008901";
  db.tables.properties = [{ id, slug: "bien-exemple", title_fr: "Maison exemple", transaction: "sale", property_type: "maison", country: "LU", city: "Mamer", price: 1, status: "draft", is_published: false }];
  const page = () => FicheBien({ params: Promise.resolve({ id }), searchParams: Promise.resolve({}) });
  assert.doesNotMatch(textes(await page()), /modèles d'annonces n'ont pas pu/);
  panne.tables.add("listing_templates");
  assert.match(textes(await page()), /modèles d'annonces n'ont pas pu/);
});

await test("I204 : menu illisible : ni « menu d'origine » enregistrable, ni confondu avec un menu jamais enregistre", async () => {
  vider();
  const svc = supabaseService();
  assert.deepEqual(await chargerMenu(svc, "u1"), { disponible: true, disposition: null });
  panne.tables.add("admin_menu_preferences");
  const m = (await chargerMenu(svc, "u1")) as { disponible: boolean; illisible?: boolean };
  assert.equal(m.disponible, false);
  assert.equal(m.illisible, true);
  panne.tables.clear();
  db.missing.add("admin_menu_preferences");
  const absente = (await chargerMenu(svc, "u1")) as { disponible: boolean; illisible?: boolean };
  assert.equal(absente.disponible, false);
  assert.ok(!absente.illisible);
});

await test("I206 : reglages de la remuneration en panne : jamais les valeurs par defaut comme si rien n'etait enregistre", async () => {
  vider();
  const svc = supabaseService();
  panne.tables.add("mapa_sales_agents");
  panne.tables.add("mapa_employer_settings");
  assert.equal((await R.loadSalesAgents(svc)).source, "erreur");
  assert.equal((await R.loadEmployerSettings(svc)).source, "erreur");
  panne.tables.clear();
  db.missing.add("mapa_sales_agents");
  assert.equal((await R.loadSalesAgents(svc)).source, "unavailable");
});
await test("I206 : remuneration, reglages ou ventes en panne : la page le dit, aucun montant ni formulaire", async () => {
  vider();
  assert.equal(tous(await ReglagesRemuneration(), SettingsForm).length, 1);
  panne.tables.add("mapa_sales_agents");
  assert.equal(tous(await ReglagesRemuneration(), SettingsForm).length, 0);
  assert.deepEqual(tous(await ReglagesRemuneration(), AdminNotice).map((n) => n.props.kind), ["read_error"]);
  const { RemunerationScreen } = await import("../app/admin/remuneration/RemunerationScreen");
  const page = () => Remuneration({ searchParams: Promise.resolve({}) });
  assert.equal(tous(await page(), RemunerationScreen).length, 0);
  vider();
  assert.equal(tous(await page(), RemunerationScreen).length, 1);
  panne.tables.add("mapa_historical_sales");
  const p = await page();
  assert.equal(tous(p, RemunerationScreen).length, 0);
  assert.deepEqual(tous(p, AdminNotice).map((n) => n.props.kind), ["read_error"]);
});

console.log(`\n${ok} PASS, ${ko} FAIL`);
process.exit(ko ? 1 : 0);
