// Corrections du 2 janv. 2027, phases 4 et 5 : menu de l'admin 2027 (aucune
// entree sans nom visible, pastilles au bout de la ligne, bouton Rechercher),
// fiches de biens en cas de panne, taux d'un seul mois, onglets des simulateurs,
// page Vendre sans cadre ni trait, commune lue au bon endroit.
// Vrais composants, fausse base, donnees inventees, aucun reseau.
// Lancement : pnpm test:corrections-0102
import { strict as assert } from "node:assert";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import postcss from "postcss";
import tailwind from "@tailwindcss/postcss";
import { createElement } from "react";
import "./test-helpers/fake-next";
import { compteur } from "./test-helpers/compteur";
import { installFakeSupabase } from "./test-helpers/fake-supabase";
import { installerPanneLecture } from "./test-helpers/panne-lecture";
import { LANGUES, rendre, rendrePage, textes } from "./test-helpers/rendu-page";
import { lignesTarifs } from "./test-helpers/tarifs";
import { Moteur, classes, elements, lireFeuilles, type El } from "./test-helpers/cascade";

const { test, fin } = compteur();
const racine = join(import.meta.dirname, "..");
const lire = (p: string) => readFileSync(join(racine, p), "utf8");
const muet = async <T,>(fn: () => Promise<T>) => {
  const avant = console.error;
  console.error = () => {};
  try { return await fn(); } finally { console.error = avant; }
};
const clair = (h: string) => h.replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/&amp;/g, "&").replace(/[\u00a0\u202f]/g, " ").replace(/\s+/g, " ");

const rates = await import("../lib/rates");
type Cle = (typeof rates.OFFICIAL_RATE_KEYS)[number];
// Taux inventes, visiblement faux : 1,01 a 1,08, puis 2,01 a 2,08.
const inventes = (base: number) => Object.fromEntries(rates.OFFICIAL_RATE_KEYS.map((k, i) => [k, base + (i + 1) / 100])) as Record<Cle, number>;
const ligne = (mois: string, base: number, sans?: Cle) => {
  const r = rates.buildRatesJson(inventes(base)) as Record<string, number>;
  if (sans) delete r[sans];
  return { id: mois, reference_month: mois, source: rates.ECB_SOURCE, rates: r };
};
const BIEN = "11111111-1111-4111-8111-111111111111";
const db = installFakeSupabase({
  interest_rates: [ligne("2026-10", 1)],
  properties: [{ id: BIEN, slug: "12345678", reference: "B-2027-001", is_published: true, is_featured: true, transaction: "sale", property_type: "maison", city: "Hostert", country: "LU", title_fr: "Maison Exemple", price: 900000, bedrooms: 3, created_at: "2026-01-01T00:00:00Z", property_images: [], listing_data: { facts: { city_commune: "Rambrouch" } } }],
  property_images: [], ordre_affichage: [], reglages_prix: lignesTarifs(),
  property_searches: [{ id: "s", reference: "R-2026-900", status: "published", communes: ["Mamer"], transaction: "sale", property_type: "maison", published_at: "2026-01-01", title_fr: "Recherche Exemple" }],
  faqs: [{ id: "f", page_key: "vendre", published: true, question_fr: "Question exemple une ?", answer_fr: "Reponse exemple une.", position: 1 }, { id: "g", page_key: "vendre", published: true, question_fr: "Question exemple deux ?", answer_fr: "Reponse exemple deux.", position: 2 }],
});
const panne = installerPanneLecture();

// --------------------------------------------- phase 5, point 1 : fiches de biens
type Page = (p: { params: Promise<Record<string, string>> }) => Promise<unknown>;
const { canonicalPropertyPaths } = await import("../lib/listing/property-paths");
const fiche = (await import("../app/[locale]/biens/[slug]/page")).default as unknown as Page;
const slug = (canonicalPropertyPaths(db.tables.properties[0] as never) as Record<string, string>).fr.replace(/^\/biens\//, "");
const ouvrirFiche = () => fiche({ params: Promise.resolve({ locale: "fr", slug }) });
await test("fiche d'un bien : chaque lecture en panne leve une erreur, la page precedente reste en place", async () => {
  assert.ok(await ouvrirFiche());
  for (const t of ["interest_rates", "properties", "property_images", "property_searches", "listing_templates"]) {
    panne.tables = new Set([t]);
    try {
      await muet(() => assert.rejects(ouvrirFiche, (e) => !/NOT_FOUND|;404/i.test(`${(e as Error).message} ${(e as { digest?: string }).digest ?? ""}`), t));
    } finally {
      panne.tables = new Set();
    }
  }
});
await test("fiche d'un bien : aucune ligne de taux en base n'est pas une panne, la page se fait", async () => {
  const avant = db.tables.interest_rates;
  db.tables.interest_rates = [];
  try { assert.ok(await ouvrirFiche()); } finally { db.tables.interest_rates = avant; }
});

// ------------------------------------------------ phase 5, point 2 : taux BCE
const { getRateForDuration } = await import("../lib/finance-sim");
await test("taux : une seule serie manque, le dernier mois complet est garde avec sa date", async () => {
  const { fetchLatestInterestRatesStrict } = await import("../lib/data");
  const avant = db.tables.interest_rates;
  const Simulateurs = (await import("../app/[locale]/services/simulateurs/page")).default;
  try {
    for (const k of rates.OFFICIAL_RATE_KEYS) {
      db.tables.interest_rates = [ligne("2026-10", 1), ligne("2026-11", 2, k)];
      const lu = await fetchLatestInterestRatesStrict();
      assert.equal(lu?.reference_month, "2026-10", k);
      assert.deepEqual(rates.effectiveRates(lu), { rates: rates.buildRatesJson(inventes(1)), month: "2026-10", isFallback: false }, k);
    }
    const t = clair(await rendrePage(Simulateurs, "fr"));
    assert.ok(t.includes("octobre 2026") && !t.includes("novembre 2026"));
  } finally {
    db.tables.interest_rates = avant;
  }
});
await test("taux : un mois incomplet n'est jamais complete par un autre mois", () => {
  for (const k of rates.OFFICIAL_RATE_KEYS) {
    const r = ligne("2026-11", 2, k);
    assert.deepEqual(rates.effectiveRates(r), { rates: rates.FALLBACK_RATES, month: rates.FALLBACK_MONTH, isFallback: true }, k);
    for (const ans of [5, 7, 10, 12, 30]) assert.equal(getRateForDuration(ans, "fixed", r), getRateForDuration(ans, "fixed", null), `${k} ${ans}`);
    assert.equal(getRateForDuration(20, "variable", r), rates.FALLBACK_RATES.variable, k);
  }
  assert.equal(getRateForDuration(5, "fixed", ligne("2026-11", 2)), 2.02);
});
await test("taux : une serie en retard de plusieurs mois laisse le dernier mois commun aux 8", () => {
  for (const u of rates.ECB_REQUEST_URLS) assert.ok(Number(/lastNObservations=(\d+)/.exec(u)?.[1]) >= 4, u);
  const mois = ["2026-06", "2026-07", "2026-08", "2026-09", "2026-10", "2026-11"];
  const obs = new Map(rates.OFFICIAL_RATE_KEYS.map((k, i) => [rates.ECB_SERIES[k], new Map(mois.slice(0, k === "average_renegotiated" ? 3 : 6).map((m, j) => [m, j + i / 100]))]));
  const r = rates.latestCompleteMonth(obs);
  assert.equal(r?.month, "2026-08");
  assert.deepEqual(Object.values(r!.official), rates.OFFICIAL_RATE_KEYS.map((_, i) => 2 + i / 100));
});

// --------------------------------------- phase 5, point 3 : onglets sur telephone
await test("simulateurs : les trois choix sont visibles sans defilement, et pilotables au clavier", async () => {
  const { SimulatorTabs } = await import("../components/simulators/SimulatorTabs");
  for (const l of LANGUES) {
    const h = await rendre(createElement(SimulatorTabs, { rates: null } as never), l);
    const m = textes(l).simulators;
    const groupe = /<div role="group" aria-label="([^"]+)" class="([^"]+)">([\s\S]*?)<\/div>/.exec(h)!;
    assert.equal(groupe[1], m.tabs_label, l);
    assert.doesNotMatch(groupe[2], /overflow|nowrap|snap/, l);
    assert.match(groupe[2], /(?:^| )grid /, "une ligne par choix sur telephone");
    assert.match(groupe[2], /sm:flex-wrap/, "retour a la ligne au dela");
    const boutons = [...groupe[3].matchAll(/<button type="button" aria-pressed="(true|false)" class="([^"]*)">([^<]*)<\/button>/g)];
    assert.deepEqual(boutons.map((b) => b[3].replace(/&#x27;/g, "'")), [m.tab_mortgage, m.tab_yield, m.tab_capacity], l);
    assert.deepEqual(boutons.map((b) => b[1]), ["true", "false", "false"], l);
    for (const b of boutons) assert.ok(/min-h-11/.test(b[2]) && !/outline-none|truncate|whitespace-nowrap/.test(b[2]), b[2]);
    assert.doesNotMatch(groupe[3], /tabindex/i);
  }
});

// --------------------------------------------- phase 5, point 4 : page Vendre
/** Cadre ou trait ; un bouton arrondi (rounded-full) garde son contour. */
const cadres = (h: string) => [...h.matchAll(/class="([^"]*)"/g)].map((m) => m[1]).filter((c) => {
  const l = c.split(/\s+/).map((x) => x.replace(/^(?:[\w-]+:)+/, ""));
  return !l.includes("rounded-full") && l.some((x) => /^(?:border(?!-(?:0|none|transparent)$)|divide-|ring-)/.test(x) || /^(?:h|w)-(?:px|0\.5)$/.test(x));
});
await test("page Vendre : ni carte encadree ni trait, textes et questions inchanges", async () => {
  assert.equal(cadres('<li class="rounded-xl border border-line p-6"><div class="divide-y divide-line"><a class="rounded-full border px-5">').length, 2);
  const h = await rendrePage((await import("../app/[locale]/services/vendre/page")).default, "fr");
  // Seul reste : le sommaire replie du telephone (components/layout/Sommaire.tsx), commun a toutes les pages.
  assert.deepEqual(cadres(h), ["group border-b border-line pb-2 lg:hidden"]);
  const t = clair(h);
  const m = textes("fr").page_sell;
  const propre = (s: string) => clair(s);
  for (const k of ["title", "intro", "steps_title", "step_one_title", "step_one_text", "step_two_text", "step_three_text", "choose_mandate", "estimate_title", "estimate_text"]) assert.ok(t.includes(propre(m[k])), k);
  for (const q of ["Question exemple une ?", "Reponse exemple une.", "Question exemple deux ?", "Recherche Exemple"]) assert.ok(t.includes(q), q);
  assert.equal(h.match(/<details class="group py-4"/g)?.length, 2);
  assert.ok((h.match(/href="[^"]*\/mandats\//g)?.length ?? 0) >= 3, "les mandats restent des liens");
});

// ------------------------------------------- phase 5, point 5 : commune du bien
await test("anciens contacts et ancien croisement : la commune est lue dans listing_data, comme la vraie base la range", async () => {
  const suite = globalThis.fetch;
  const lectures: string[] = [];
  // Comme la vraie base : pas de colonne city_commune, l'alias vient de listing_data.
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url);
    const select = url.searchParams.get("select") ?? "";
    if (!url.pathname.endsWith("/properties")) return suite(input, init);
    lectures.push(select);
    if (/(?:^|,)city_commune(?:,|$)/.test(select)) return new Response(JSON.stringify({ code: "42703", message: "column properties.city_commune does not exist" }), { status: 400, headers: { "content-type": "application/json" } });
    const r = await suite(input, init);
    if (!select.includes("city_commune:listing_data->facts->>city_commune")) return r;
    const poser = (x: Record<string, { facts?: { city_commune?: string } }>) => ({ ...x, city_commune: x.listing_data?.facts?.city_commune ?? null });
    const corps = await r.json();
    return new Response(JSON.stringify(Array.isArray(corps) ? corps.map(poser) : poser(corps)), { status: r.status, headers: { "content-type": "application/json" } });
  }) as typeof fetch;
  try {
    const { supabaseService } = await import("../lib/supabase-service");
    const { chargerBiens } = await import("../lib/crm/contacts");
    const { bienCandidat } = await import("../lib/crm/croisements");
    const { lieuCherche, situerBien, verdictLieu } = await import("../lib/crm/biens-proximite");
    const svc = supabaseService();
    const [liste, seul] = [await chargerBiens(svc), await bienCandidat(svc, BIEN)];
    assert.equal(lectures.length, 2, "lu du premier coup, sans essai de repli");
    for (const b of [liste[0], seul!]) {
      assert.equal(b.commune, "Rambrouch");
      // Deux localites s'appellent Hostert : seule la commune dit laquelle.
      assert.equal(verdictLieu(["Rambrouch"].map(lieuCherche), situerBien(b), { memePays: true }).retenu, true);
      assert.equal(verdictLieu(["Niederanven"].map(lieuCherche), situerBien(b), { memePays: true }).retenu, false);
    }
  } finally {
    globalThis.fetch = suite;
  }
});
await test("aucune autre lecture ne cite la commune comme une colonne du bien", () => {
  const fichiers = (d: string): string[] => readdirSync(join(racine, d), { withFileTypes: true }).flatMap((f) => (f.isDirectory() ? fichiers(`${d}/${f.name}`) : /\.tsx?$/.test(f.name) ? [`${d}/${f.name}`] : []));
  const fautifs = ["app", "lib", "components"].flatMap(fichiers).filter((f) => [...lire(f).matchAll(/["'`]([^"'`\n]*)["'`]/g)].some((m) => /(?:^|,)\s*city_commune\s*,/.test(m[1]) || /,\s*city_commune\s*$/.test(m[1])));
  assert.deepEqual(fautifs, []);
});

// ------------------------------------------------- phase 4 : libelles et menu
await test("libelles : Rechercher, Type, et plus de « sorte » ni d'« agir » dans l'admin 2027", () => {
  const m = Object.fromEntries(LANGUES.map((l) => [l, textes(l).admin_2027]));
  assert.deepEqual(LANGUES.map((l) => m[l].chercher), ["Rechercher", "Search", "Suchen"]);
  assert.deepEqual(LANGUES.map((l) => m[l].rdv_type), ["Type", "Type", "Art"]);
  assert.match(lire("components/admin/a27/FormulaireRdv.tsx"), /t\("rdv_type"\)/);
  assert.deepEqual(Object.entries(m.fr).filter(([, v]) => typeof v === "string" && /\bsortes?\b|ou agir/i.test(v)).map(([k]) => k), []);
  for (const l of LANGUES) assert.deepEqual(Object.keys(m[l]), Object.keys(m.fr), l);
});

const ordreCss = [...lire("app/admin/layout.tsx").matchAll(/^import "(\.\.?\/[\w-]+\.css)";/gm)].map((x) => join("app/admin", x[1]));
const css = await Promise.all(ordreCss.map(async (f, i) => ({ nom: f, texte: i < 2 ? (await postcss([tailwind({ base: racine, optimize: false }) as postcss.AcceptedPlugin]).process(lire(f), { from: join(racine, f) })).css : lire(f) })));
const moteur = (l: number, souris = true) => { const e = { l, h: 900, souris }; return new Moteur(lireFeuilles(css, e), e); };
const { etatsDuNavigateur } = await import("./test-helpers/etats-admin-2027");
const etats = await etatsDuNavigateur();
const arbre = (nom: string): El => {
  const e = etats.find((x) => x.nom === nom)!;
  const r: El = { tag: "#page", attrs: {}, parent: null, enfants: e.enfants };
  for (const x of e.enfants) if (typeof x !== "string") x.parent = r;
  return r;
};
const de = (e: El, c: string) => elements(e).filter((x) => classes(x).has(c));
const un = (e: El, c: string) => { const l = de(e, c); assert.equal(l.length, 1, `${c} : ${l.length}`); return l[0]; };
const affiche = (m: Moteur, e: El) => m.chaine(e, {}).every((x) => x.s.affiche && x.s.opacite > 0 && !x.s.invisible);
const texteVisible = (m: Moteur, e: El): string => e.enfants.map((x) => (typeof x === "string" ? x : affiche(m, x) ? texteVisible(m, x) : "")).join(" ").replace(/\s+/g, " ").trim();
const sansNom = (m: Moteur, zone: El) => de(zone, "a27-entree").filter((e) => affiche(m, e) && !/\p{L}{2}/u.test(texteVisible(m, e))).map((e) => e.attrs["aria-label"] ?? e.attrs.class);
const entrees = (m: Moteur, zone: El) => de(zone, "a27-entree").filter((e) => affiche(m, e));

await test("barre depliee et feuille « Tout piloter » : aucune entree sans nom visible", () => {
  const large = moteur(1440);
  for (const nom of ["Recherche ouverte", "Menu en cours de rangement"]) {
    const barre = un(arbre(nom), "a27-barre");
    assert.ok(entrees(large, barre).length > 10, nom);
    assert.deepEqual(sansNom(large, barre), [], nom);
    assert.equal(affiche(large, un(barre, "a27-ouvre-tout")), false, "« Tout piloter » fait doublon avec « Le reste »");
  }
  const feuille = un(arbre("Tout piloter"), "a27-tout");
  for (const m of [large, moteur(390, false)]) {
    assert.ok(entrees(m, feuille).length > 10);
    assert.deepEqual(sansNom(m, feuille), []);
    assert.ok(de(feuille, "a27-ouvre-tout").every((e) => !affiche(m, e)));
  }
});
await test("barre repliee (icones seules) : chaque entree garde son nom dans la bulle et pour la lecture a voix haute", () => {
  const replier = (): El => { const a = arbre("Recherche ouverte"); un(a, "a27-coque").attrs["data-a27-repliee"] = ""; return a; };
  for (const [m, a] of [[moteur(1440), replier()], [moteur(1100), arbre("Recherche ouverte")]] as const) {
    const barre = un(a, "a27-barre");
    assert.ok(affiche(m, un(barre, "a27-ouvre-tout")));
    for (const e of entrees(m, barre)) assert.ok(/\p{L}{2}/u.test(e.attrs.title ?? "") && /\p{L}{2}/u.test(e.attrs["aria-label"] ?? ""), e.attrs.class);
    delete un(a, "a27-coque").attrs["data-a27-repliee"];
  }
});
await test("pastilles : toujours le dernier element de la ligne, apres le nom, poussees a droite", () => {
  const barre = un(arbre("Recherche ouverte"), "a27-barre");
  const cases = de(barre, "a27-case");
  assert.ok(cases.length >= 3, `${cases.length} pastilles`);
  for (const c of cases) {
    const freres = c.parent!.enfants.filter((x) => typeof x !== "string") as El[];
    assert.equal(freres.at(-1), c);
    assert.ok(classes(freres.at(-2)!).has("a27-entree-nom"));
  }
  const s = lire("app/admin/admin-2027.css");
  assert.match(s, /body\[data-admin\] \.a27-entree-nom \{ flex: 1;/);
  assert.match(s, /body\[data-admin\] \.a27-case \{[^}]*margin-left: auto;/);
});
await test("bouton de recherche : « Rechercher » sur une ligne, le raccourci a droite", () => {
  const b = un(un(arbre("Recherche ouverte"), "a27-barre"), "a27-chercher");
  const e = b.enfants.filter((x) => typeof x !== "string") as El[];
  assert.deepEqual(e.map((x) => x.tag), ["svg", "span", "kbd"]);
  assert.deepEqual(e[1].enfants, ["Rechercher"]);
  assert.match(String(e[2].enfants[0]), /^(?:Cmd|Ctrl) K$/);
  assert.match(lire("app/admin/admin-2027.css"), /\.a27-touche \{ flex: none;/);
  for (const l of LANGUES) assert.ok(/ K$/.test(textes(l).admin_2027.touche_mac) && / K$/.test(textes(l).admin_2027.touche_autre), l);
});

assert.deepEqual(db.blocked, [], "aucun appel reseau");
await fin();
