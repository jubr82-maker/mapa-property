// Chantier 2B (dec. 2026) : onglet « Mes couleurs » (7 themes), ronds du
// menu retires, SQL 51. Sans reseau.
// Lancement : node --import tsx scripts/test-mes-couleurs.mts
import { strict as assert } from "node:assert";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

process.env.NEXT_PUBLIC_SUPABASE_URL = "http://127.0.0.1:9";
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "test";
delete process.env.SUPABASE_SERVICE_ROLE_KEY;

const fonds = await import("../lib/admin/fonds");
const listes = await import("../lib/conformite/listes");
const prefs = await import("../lib/admin/nav-prefs");
// 27 dec. 2026 : menu en six espaces ; « Mes couleurs » est dans le bloc Compte et securite.
const menu = await import("../components/admin/admin-menu");

const root = join(import.meta.dirname, "..");
const read = (p: string) => readFileSync(join(root, p), "utf8");
let ok = 0;
let ko = 0;
const test = async (name: string, fn: () => void | Promise<void>) => {
  try {
    await fn();
    ok++;
    console.log(`OK   ${name}`);
  } catch (e) {
    ko++;
    console.log(`FAIL ${name}\n     ${e instanceof Error ? e.message : String(e)}`);
  }
};

const CODES = ["creme", "gris", "blanc", "perle", "brume", "sauge", "rose"] as const;
const PALETTE_ACTUELLE = { menu: "#E8E8E5", puce: "#DEDEDA", texte: "#111111" };
const ATTENDU: Record<(typeof CODES)[number], { fond: string; menu: string; puce: string; texte: string }> = {
  // Creme : ancienne palette (app/globals.css au tag avant-chantier2b-20261210) :
  // fond --bg, menu sur le meme fond (bg-bg), puces --bg-deep, texte --ink.
  creme: { fond: "#F0E6CC", menu: "#F0E6CC", puce: "#E5DBC0", texte: "#1F221A" },
  gris: { fond: "#F4F4F2", ...PALETTE_ACTUELLE },
  blanc: { fond: "#FFFFFF", ...PALETTE_ACTUELLE },
  perle: { fond: "#E9EAEC", ...PALETTE_ACTUELLE },
  brume: { fond: "#EEF2F6", ...PALETTE_ACTUELLE },
  sauge: { fond: "#EFF3EE", ...PALETTE_ACTUELLE },
  rose: { fond: "#F6F0EF", ...PALETTE_ACTUELLE },
};
const ALERTES = { "--k-orange": "#FF6B2C", "--k-jaune": "#FFD23F", "--k-vert": "#CFE8C9", "--k-vert-encre": "#1D4A26", "--k-rouge": "#B42318", "--k-lien": "#7A5428" };

const css = read("app/admin/admin-theme.css");
const cssPage = read("app/admin/couleurs/_components/couleurs.css");
const sql51 = read("supabase/sql/51_avant_mise_en_ligne.sql");
const sql51Code = sql51.replace(/^\s*--.*$/gm, "");
const norm = (v: string) => v.replace(/\s+/g, "").toLowerCase();
/** Declarations « --nom: valeur; » d'un bloc CSS. */
const decls = (bloc: string) => Object.fromEntries([...bloc.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]));
/** Contenu du bloc dont le selecteur contient `sel` (premier trouve). */
const bloc = (src: string, sel: string) => {
  const i = src.indexOf(sel);
  assert.ok(i >= 0, `bloc ${sel}`);
  const a = src.indexOf("{", i);
  return src.slice(a + 1, src.indexOf("}", a));
};

await test("les 7 themes existent dans lib/admin/fonds.ts, lib/conformite/listes.ts, le CSS, la page, les traductions et le SQL 51", () => {
  assert.deepEqual([...fonds.FONDS], [...CODES]);
  assert.deepEqual(listes.FONDS_ECRAN.map((x) => x.code), [...CODES], "FONDS_ECRAN aligne sur fonds.ts");
  assert.deepEqual([...listes.LISTES_SQL.admin_fond_ecran], [...CODES], "LISTES_SQL aligne");
  for (const c of CODES) {
    assert.ok(css.includes(`[data-fond="${c}"]`), `regle data-fond ${c}`);
    assert.ok(cssPage.includes(`[data-apercu="${c}"]`), `apercu ${c}`);
  }
  for (const l of ["fr", "en", "de"]) {
    const m = JSON.parse(read(`messages/${l}.json`));
    for (const c of CODES) {
      const v = m.admin_couleurs?.[`theme_${c}`];
      assert.ok(typeof v === "string" && v.length > 0 && !/[–—]/.test(v), `${l}.admin_couleurs.theme_${c}`);
    }
    for (const k of ["titre", "surtitre", "intro", "groupe", "apercu_texte", "apercu_pastille", "choisi", "enregistre", "non_enregistre", "note"]) {
      assert.ok(typeof m.admin_couleurs[k] === "string" && !/[–—]/.test(m.admin_couleurs[k]), `${l}.admin_couleurs.${k}`);
    }
    assert.ok(typeof m.admin_nav.colors === "string" && m.admin_nav.colors, `${l}.admin_nav.colors`);
    assert.ok(!Object.keys(m.admin_nav).some((k) => k.startsWith("fond_")), `${l} : anciens libelles des ronds retires`);
  }
  assert.equal(read("messages/fr.json").includes('"theme_creme": "Crème d\'origine"'), true);
  const m = sql51Code.match(/\('admin_fond_ecran', ARRAY\[([^\]]*)\]\)/);
  assert.ok(m, "domaine dans le SQL 51");
  assert.deepEqual([...m[1].matchAll(/'([^']*)'/g)].map((x) => x[1]), [...CODES]);
});

await test("chaque theme definit fond, menu, puces et texte avec les valeurs exactes (lues dans le CSS)", () => {
  const palette = decls(bloc(css, "html:has(> body[data-admin]) {"));
  for (const c of CODES) {
    for (const r of ["fond", "menu", "puce", "texte"] as const) {
      assert.equal(palette[`--k-theme-${c}-${r}`]?.toUpperCase(), ATTENDU[c][r], `--k-theme-${c}-${r}`);
    }
    // La regle du theme pose bien ces quatre valeurs sur la palette de l'admin.
    const regle = decls(bloc(css, `body[data-admin] [data-fond="${c}"], body[data-admin]:has([data-fond="${c}"])`));
    assert.deepEqual(regle, {
      "--k-fond": `var(--k-theme-${c}-fond)`,
      "--k-bande": `var(--k-theme-${c}-menu)`,
      "--k-puce": `var(--k-theme-${c}-puce)`,
      "--k-encre": `var(--k-theme-${c}-texte)`,
    }, `regle ${c}`);
    const apercu = decls(bloc(cssPage, `[data-apercu="${c}"]`));
    assert.deepEqual(apercu, { "--a-fond": `var(--k-theme-${c}-fond)`, "--a-menu": `var(--k-theme-${c}-menu)`, "--a-puce": `var(--k-theme-${c}-puce)`, "--a-texte": `var(--k-theme-${c}-texte)` }, `apercu ${c}`);
  }
  // Sans choix (pages de connexion) : theme gris.
  const base = decls(bloc(css, "body[data-admin] {"));
  assert.equal(base["--k-fond"], "var(--k-theme-gris-fond)");
  assert.equal(base["--k-encre"], "var(--k-theme-gris-texte)");
  // Aucun code couleur dans les composants de la page.
  for (const f of ["app/admin/couleurs/page.tsx", "app/admin/couleurs/_components/CouleursView.tsx", "app/admin/couleurs/_components/ChoixCouleurs.tsx"]) {
    assert.ok(!/#[0-9a-fA-F]{3,8}\b/.test(read(f)), `${f} sans hexadecimal`);
  }
});

await test("« Creme d'origine » redonne exactement la palette d'avant le chantier 2B", () => {
  // Source : app/globals.css au commit du tag avant-chantier2b-20261210, lu dans
  // git. Le numero du commit est ecrit ici (audit H25) : un tag est propre a ce
  // Mac, le commit est dans l'historique de toute copie complete. Historique
  // absent : echec clair, jamais une comparaison reduite.
  const AVANT_2B = "a813201526e6c087136ab55c57705225b5665074";
  const ancienFichier = (f: string): string => {
    try {
      return execFileSync("git", ["show", `${AVANT_2B}:${f}`], { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
    } catch {
      throw new Error(`${f} : commit ${AVANT_2B.slice(0, 7)} absent, relancer dans une copie complete du depot`);
    }
  };
  const avant = ancienFichier("app/globals.css");
  const FIGEES: Record<string, string> = {
    "--bg": "#F0E6CC", "--bg-deep": "#E5DBC0", "--bg-soft": "#EBE2C7", "--bg-warm": "#F0E6CC", "--ink": "#1F221A", "--text": "#1F221A",
    "--ink-mid": "rgba(31, 34, 26, 0.78)", "--ink-soft": "rgba(31, 34, 26, 0.55)", "--gold": "#e0af6e", "--gold-text": "#7A5428",
    "--line": "rgba(31, 34, 26, 0.14)", "--line-strong": "rgba(31, 34, 26, 0.26)", "--text-contrast": "#F0E6CC", "--bg-contrast": "#1F221A",
  };
  const ancien: Record<string, string> = { ...FIGEES };
  // Blocs :root du mode jour (pas :root.dark), dans l'ordre : le dernier l'emporte.
  for (const m of avant.matchAll(/(^|\n):root\s*\{([^}]*)\}/g)) Object.assign(ancien, decls(m[2].replace(/\/\*[\s\S]*?\*\//g, "")));
  for (const [k, v] of Object.entries(FIGEES)) assert.equal(norm(ancien[k]), norm(v), `valeur figee ${k} = git`);
  const creme = decls(bloc(css, 'body[data-admin]:has([data-fond="creme"]),\nbody[data-admin] [data-admin-shell][data-fond="creme"]'));
  const communs = Object.keys(creme).filter((k) => !k.startsWith("--k-"));
  assert.ok(communs.length >= 25, "toutes les variables remplacees au point 1 sont rendues");
  for (const k of communs) {
    const v = ancien[k];
    assert.ok(v, `${k} existait avant`);
    // var(--bg) ou var(--ink) d'avant : valeur resolue.
    const resolu = v.startsWith("var(") ? ancien[v.slice(4, -1).trim()] : v;
    // Seule exception voulue (lancement, 10 dec. 2026) : --ink-soft passe de
    // 0,55 a 0,66 d'opacite pour le contraste AA (4,5:1), comme sur le site.
    if (k === "--ink-soft") { assert.equal(norm(creme[k]), norm("rgba(31, 34, 26, 0.66)"), k); continue; }
    assert.equal(norm(creme[k]), norm(resolu), k);
  }
  // Toutes les variables du theme remplacees par le point 1 sont rendues en creme.
  const point1 = decls(bloc(css, "body[data-admin],\nbody[data-admin] [data-admin-shell] {"));
  for (const k of Object.keys(point1)) assert.ok(k in creme, `${k} rendue en creme`);
  // Fond et texte du theme creme = ancien fond et ancien texte.
  const palette = decls(bloc(css, "html:has(> body[data-admin]) {"));
  assert.equal(norm(palette["--k-theme-creme-fond"]), norm(ancien["--bg"]));
  assert.equal(norm(palette["--k-theme-creme-texte"]), norm(ancien["--ink"]));
  // Menu : meme fond que la page, comme l'ancienne barre laterale (bg-bg) ;
  // puces : ancienne elevation basse (--bg-deep) ; aucune valeur inventee.
  assert.equal(norm(palette["--k-theme-creme-menu"]), norm(ancien["--bg"]), "menu sur le fond de la page");
  assert.equal(norm(palette["--k-theme-creme-puce"]), norm(ancien["--bg-deep"]), "puces = ancien --bg-deep");
  const valeursAnciennes = new Set(Object.values(ancien).map(norm));
  for (const k of ["fond", "menu", "puce", "texte"]) assert.ok(valeursAnciennes.has(norm(palette[`--k-theme-creme-${k}`])), `creme ${k} tiree de l'historique`);
  // Ancienne barre laterale : filet fin a droite (border-ink/10), lu dans git.
  const barre = ancienFichier("components/admin/AdminSidebar.tsx");
  assert.ok(/border-r border-ink\/10/.test(barre) && /bg-bg/.test(barre), "ancienne barre : bg-bg et border-r border-ink/10");
  // 27 dec. 2026 : le filet de droite du menu ne depend plus du theme (meme
  // couleur dans les 7 themes, app/admin/admin-menu.css) ; aucun theme ne le remplace.
  assert.ok(!/\[data-admin-sidebar\][^{]*\{[^}]*border-right/.test(css), "aucun theme ne change le filet du menu");
  assert.match(read("app/admin/admin-menu.css"), /\.km-barre \{[^}]*border-right: 1px solid var\(--km-filet\);/, "filet du menu, couleur fixe");
  // Point 3 (couleurs en dur ramenees sur les gris) : coupe en creme, sans changer la priorite des regles.
  const p3 = css.slice(css.indexOf("/* 3. Anciens ecrans"), css.indexOf("4. Boite a outils"));
  const regles = p3.split("\n").filter((l) => l.startsWith("body[data-admin]"));
  assert.ok(regles.length >= 15);
  for (const l of regles) assert.ok(l.startsWith('body[data-admin]:where(:not(:has([data-fond="creme"]))) '), l.slice(0, 90));
  for (const piece of l2(p3)) assert.ok(piece.startsWith('body[data-admin]:where(:not(:has([data-fond="creme"])))'), piece.slice(0, 90));
});
/** Chaque selecteur (separe par des virgules en debut de ligne) du point 3. */
function l2(p3: string): string[] {
  return p3.split(/\n/).filter((l) => /^body\[data-admin\]/.test(l)).flatMap((l) => l.split(/,\s*(?=body\[)/));
}

await test("couleurs d'alerte identiques dans les 7 themes (jamais redefinies par un theme)", () => {
  const base = decls(bloc(css, "body[data-admin] {"));
  for (const [k, v] of Object.entries(ALERTES)) {
    assert.equal(base[k]?.toUpperCase(), v.toUpperCase(), k);
    const n = [...(css + cssPage).matchAll(new RegExp(`${k}\\s*:`, "g"))].length;
    assert.equal(n, 1, `${k} defini une seule fois`);
  }
  for (const c of CODES) {
    const regle = bloc(css, `body[data-admin] [data-fond="${c}"], body[data-admin]:has([data-fond="${c}"])`);
    assert.ok(!/--k-(orange|jaune|vert|rouge|lien)/.test(regle), c);
  }
  const creme = bloc(css, 'body[data-admin]:has([data-fond="creme"]),\nbody[data-admin] [data-admin-shell][data-fond="creme"]');
  assert.ok(!/--k-(orange|jaune|vert|rouge|lien)/.test(creme));
  // Liens d'avant (--gold-text) = liens de l'admin : meme couleur en creme.
  assert.equal(norm(decls(creme)["--gold-text"]), norm(ALERTES["--k-lien"]));
  // La pastille orange de l'apercu utilise l'orange d'alerte.
  assert.match(bloc(cssPage, ".k-theme-apercu-pastille {"), /background: var\(--k-orange\)/);
});

await test("page gardee (requireAdminPage), action gardee (requireAdmin en tete), menu Compte", () => {
  const page = read("app/admin/couleurs/page.tsx");
  assert.ok(!/["']use client["']/.test(page), "Server Component");
  const corps = page.slice(page.indexOf("export default async function"));
  assert.match(corps, /\{\s*await requireAdminPage\(\);/, "garde en premiere ligne");
  assert.match(page, /export const dynamic = "force-dynamic"/);
  const act = read("app/admin/nav-actions.ts");
  const f = act.slice(act.indexOf("export async function saveFondAction"));
  assert.ok(f.indexOf("requireAdmin()") > 0 && f.indexOf("requireAdmin()") < f.indexOf("saveFond("), "requireAdmin avant saveFond");
  assert.match(f, /if \(!admin\.ok\) return \{ ok: false \};/);
  const choix = read("app/admin/couleurs/_components/ChoixCouleurs.tsx");
  assert.match(choix, /^"use client";/);
  assert.match(choix, /role="radiogroup"/);
  assert.match(choix, /role="radio"/);
  assert.match(choix, /aria-checked=\{actif\}/);
  assert.match(choix, /tabIndex=\{actif \? 0 : -1\}/);
  assert.match(choix, /ArrowRight/);
  assert.match(choix, /useAdminNav\(\)/);
  assert.match(cssPage, /\.k-theme:focus-visible \{ outline: 3px solid/);
  assert.match(cssPage, /@media \(max-width: 760px\) \{\s*body\[data-admin\] \.k-themes \{ grid-template-columns: minmax\(0, 1fr\); \}/);
  assert.match(cssPage, /\.k-theme-nom \{[^}]*overflow-wrap: anywhere/);
  assert.ok(!/text-overflow|ellipsis|white-space: nowrap[^}]*k-theme-nom/.test(cssPage), "aucun nom coupe");
  assert.equal(menu.MENU_COMPTE.find((p) => p.id === "compte.couleurs")?.href, "/admin/couleurs");
});

await test("les ronds « Fond de l'ecran » ont disparu du menu", () => {
  assert.ok(!existsSync(join(root, "components/admin/FondSelector.tsx")));
  const side = read("components/admin/AdminSidebar.tsx");
  assert.ok(!/FondSelector|k-fondsel|data-fond-selector/.test(side));
  assert.ok(!/k-fondsel/.test(css), "CSS des ronds retire");
  for (const f of ["components/admin/AdminMobileNav.tsx", "app/admin/layout.tsx"]) assert.ok(!/FondSelector/.test(read(f)), f);
});

await test("defaut « gris » si la valeur enregistree est absente ou inconnue ; « creme » refuse par l'ancienne base : echec propre", async () => {
  assert.equal(fonds.FOND_PAR_DEFAUT, "gris");
  const lecture = (data: unknown, error: unknown = null) =>
    ({ from: () => { const q = { select: () => q, eq: () => q, maybeSingle: () => Promise.resolve({ data, error }) }; return q; } }) as never;
  assert.equal(await prefs.loadFond(lecture(null), "exemple172@domaine-test.lu"), "gris", "aucune ligne");
  assert.equal(await prefs.loadFond(lecture({ fond: null }), "exemple172@domaine-test.lu"), "gris", "valeur absente");
  assert.equal(await prefs.loadFond(lecture({ fond: "violet" }), "exemple172@domaine-test.lu"), "gris", "valeur inconnue");
  assert.equal(await prefs.loadFond(lecture(null, { code: "42703" }), "exemple172@domaine-test.lu"), "gris", "colonne absente (sans SQL 50)");
  assert.equal(await prefs.loadFond(lecture({ fond: "creme" }), "exemple172@domaine-test.lu"), "creme");
  assert.equal(await prefs.loadFond(lecture({ fond: "gris" }), ""), "gris", "sans adresse");
  // Ecriture : base sans le SQL 51, la regle du domaine refuse « creme » (23514).
  const erreurs: unknown[] = [];
  const err = console.error;
  console.error = (...a: unknown[]) => void erreurs.push(a);
  try {
    let upserts = 0;
    const ecriture = (error: unknown) => ({ from: () => ({ upsert: () => (upserts++, Promise.resolve({ error })) }) }) as never;
    assert.equal(await prefs.saveFond(ecriture({ code: "23514" }), "exemple172@domaine-test.lu", "creme"), false, "refus de l'ancienne base");
    assert.equal(await prefs.saveFond(ecriture(null), "exemple172@domaine-test.lu", "creme"), true, "base a jour");
    const n = upserts;
    assert.equal(await prefs.saveFond(ecriture(null), "exemple172@domaine-test.lu", "violet"), false, "valeur hors liste refusee avant la base");
    assert.equal(upserts, n, "rien envoye a la base");
    const jette = { from: () => ({ upsert: () => Promise.reject(new Error("reseau")) }) } as never;
    assert.equal(await prefs.saveFond(jette, "exemple172@domaine-test.lu", "creme"), false, "erreur reseau : false, rien ne jette");
  } finally {
    console.error = err;
  }
  // Cote ecran : setFond rend false sans jeter, la page affiche « pas enregistre ».
  const prov = read("components/admin/AdminNavProvider.tsx");
  assert.match(prov, /try \{\s*return \(await saveFondAction\(f\)\)\.ok;\s*\} catch \{\s*return false;\s*\}/);
  assert.match(read("app/admin/layout.tsx"), /loadFond\(supabase, user\.email\)\.catch\(\(\) => "gris" as const\)/);
});

await test("la page se rend : 7 cartes, theme choisi coche, aucun texte en dur", async () => {
  // Meme exemplaire de next-intl que les composants (charges en CommonJS par tsx).
  const { NextIntlClientProvider } = createRequire(import.meta.url)("next-intl") as typeof import("next-intl");
  const { AdminNavProvider } = await import("../components/admin/AdminNavProvider");
  const { CouleursView } = await import("../app/admin/couleurs/_components/CouleursView");
  const messages = JSON.parse(read("messages/fr.json"));
  for (const f of ["creme", "gris"] as const) {
    const html = renderToStaticMarkup(
      // Props sans children (passes en troisieme argument) : types forces.
      createElement(
        NextIntlClientProvider,
        { locale: "fr", messages, timeZone: "Europe/Luxembourg" } as never,
        createElement(
          AdminNavProvider,
          { initialDisposition: null, disponible: false, initialCounts: {}, initialSecurite: { etat: "inconnu", alertes: 0, precedente: null }, initialFond: f } as never,
          createElement(CouleursView),
        ),
      ),
    );
    assert.equal([...html.matchAll(/role="radio"/g)].length, 7);
    assert.match(html, /role="radiogroup" aria-label="Couleurs de l&#x27;administration"/);
    assert.match(html, new RegExp(`role="radio" aria-checked="true" tabindex="0" class="k-theme" data-theme-choix="${f}"`));
    assert.equal([...html.matchAll(/aria-checked="true"/g)].length, 1);
    assert.ok(html.includes("Crème d&#x27;origine") && html.includes("Rosé poudré") && html.includes("Mes couleurs"));
    assert.equal([...html.matchAll(/k-theme-apercu-pastille/g)].length, 7);
  }
});

console.log(`\n${ok} reussi(s), ${ko} echec(s)`);
process.exit(ko ? 1 : 0);
