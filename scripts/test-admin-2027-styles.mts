// Nouvel admin 2027, apparence : contraste de chaque texte dans chaque theme,
// aucune bordure ni ligne decorative, aucun texte coupe, couleurs ecrites a un
// seul endroit. Lit les fichiers du depot, sans reseau ni navigateur.
// Lancement : pnpm test:admin-2027-styles
import { strict as assert } from "node:assert";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { compteur } from "./test-helpers/compteur";
import { THEMES } from "../lib/admin2027/themes";

const { test, fin } = compteur();
const root = join(import.meta.dirname, "..");
const css = readFileSync(join(root, "app/admin/admin-2027.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");

type Couleur = [number, number, number, number];
const lireCouleur = (v: string): Couleur => {
  const h = v.trim().match(/^#([0-9a-f]{6})$/i);
  if (h) return [0, 2, 4].map((i) => parseInt(h[1].slice(i, i + 2), 16)).concat(1) as Couleur;
  const r = v.trim().match(/^rgba\((\d+), (\d+), (\d+), ([\d.]+)\)$/);
  assert.ok(r, `couleur illisible : ${v}`);
  return [Number(r[1]), Number(r[2]), Number(r[3]), Number(r[4])];
};
const poser = (dessus: Couleur, fond: Couleur): Couleur => [0, 1, 2].map((i) => dessus[i] * dessus[3] + fond[i] * (1 - dessus[3])).concat(1) as Couleur;
const luminance = (c: Couleur) => {
  const [r, g, b] = c.slice(0, 3).map((x) => (x / 255 <= 0.04045 ? x / 255 / 12.92 : ((x / 255 + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contraste = (texte: Couleur, fond: Couleur) => {
  const [a, b] = [luminance(poser(texte, fond)), luminance(fond)].sort((x, y) => y - x);
  return (a + 0.05) / (b + 0.05);
};
const variables = (theme: string) => {
  const bloc = css.match(new RegExp(`\\[data-a27-theme="${theme}"\\] \\{([^}]*)\\}`))?.[1];
  assert.ok(bloc, theme);
  return Object.fromEntries([...bloc.matchAll(/--a27-([\w-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]));
};

await test("contraste : chaque paire texte et fond de chaque theme atteint 4,5 pour 1", () => {
  assert.ok(Math.abs(contraste([0, 0, 0, 1], [255, 255, 255, 1]) - 21) < 0.01, "calcul du contraste");
  for (const theme of THEMES) {
    const v = variables(theme);
    const c = (nom: string) => lireCouleur(v[nom]);
    const fond = c("fond");
    const sur = (nom: string, dessous = fond) => poser(c(nom), dessous);
    const carte = c("carte");
    const teinte = (pct: number) => poser([...c("carte-texte").slice(0, 3), pct] as unknown as Couleur, carte);
    const barre = sur("barre");
    const plein = c("barre-pleine");
    const paires: [string, string, Couleur][] = [
      ...(["texte", "texte2", "accent-texte"] as const).flatMap((t) => [["le fond", fond], ["un bloc", sur("bloc")], ["un survol", sur("voile")], ["un survol dans un bloc", sur("voile", sur("bloc"))]].map(([n, f]) => [t, n, f] as [string, string, Couleur])),
      ...(["carte-texte", "carte-texte2"] as const).flatMap((t) => [["la carte", carte], ["le brouillon", teinte(0.06)], ["un bouton doux", teinte(0.09)]].map(([n, f]) => [t, n, f] as [string, string, Couleur])),
      ...(["barre-texte", "barre-texte2"] as const).flatMap((t) => [["la barre", barre], ["l'entree active", sur("barre-voile", barre)], ["la feuille du telephone", plein], ["une entree de la feuille", sur("barre-voile", plein)]].map(([n, f]) => [t, n, f] as [string, string, Couleur])),
      ["sur-accent", "le cuivre", c("accent")],
      ["heure-texte", "l'heure du prochain rendez-vous", sur("heure-fond", sur("bloc"))],
    ];
    for (const [t, n, f] of paires) {
      const r = contraste(c(t), f);
      assert.ok(r >= 4.5, `${theme} : ${t} sur ${n} = ${r.toFixed(2)}`);
    }
  }
});

await test("contour du clavier : 3 pour 1 au moins sur chaque fond de chaque theme", () => {
  for (const theme of THEMES) {
    const v = variables(theme);
    const c = (nom: string) => lireCouleur(v[nom]);
    const fond = c("fond");
    const paires: [string, string, Couleur][] = [
      ["contour", "le fond", fond], ["contour", "un bloc", poser(c("bloc"), fond)], ["contour", "un survol", poser(c("voile"), fond)],
      ["accent", "la barre", poser(c("barre"), fond)], ["accent", "la feuille du telephone", c("barre-pleine")],
      ["barre-pleine", "la carte", c("carte")], ["barre-pleine", "la feuille", c("feuille")], ["barre-pleine", "une alerte", c("accent")],
    ];
    for (const [t, n, f] of paires) assert.ok(contraste(c(t), f) >= 3, `${theme} : ${t} sur ${n} = ${contraste(c(t), f).toFixed(2)}`);
  }
  // Les regles du fichier suivent bien ces couples.
  assert.match(css, /\.a27-coque, \.a27-page[^{]*:focus-visible \{ outline: 3px solid var\(--a27-contour\)/);
  assert.match(css, /:is\(\.a27-barre, \.a27-tout, \.a27-pouce\)[^{]*:focus-visible \{ outline-color: var\(--a27-accent\)/);
  assert.match(css, /:is\(\.a27-carte, [^{]*:focus-visible,\s*[^{]*:focus-visible \{ outline-color: var\(--a27-barre-pleine\)/);
});

await test("couleurs demandees par Julien, mot pour mot, dans chaque theme", () => {
  const s = variables("sapin");
  assert.deepEqual([s.fond, s.barre, s.texte, s.texte2, s.accent, s.bloc, s.carte, s["carte-texte"]], ["#1F221A", "rgba(16, 19, 14, 0.78)", "#F6EFDD", "rgba(240, 230, 204, 0.74)", "#E0AF6E", "rgba(240, 230, 204, 0.06)", "#FAF5E9", "#1F221A"]);
  assert.equal(s.ombre, "0 2px 6px rgba(10, 12, 8, 0.10), 0 24px 60px rgba(10, 12, 8, 0.16)");
  assert.deepEqual([s.grain, s["grain-barre"]], ["0.10", "0.15"]);
  const c = variables("chaux");
  assert.deepEqual([c.fond, c.barre, c.texte, c.accent, c.bloc, c.carte], ["#E8E1D2", "rgba(31, 34, 26, 0.94)", "#1F221A", "#E0AF6E", "rgba(255, 253, 247, 0.62)", "#FFFDF8"]);
  const g = variables("gris");
  assert.deepEqual([g.fond, g.texte, g.accent, g.barre], ["#F1F0ED", "#111111", "#E0AF6E", "#1F221A"]);
  const permises = new Set(["#1F221A", "#F0E6CC", "#E0AF6E", "#F6EFDD", "#FAF5E9", "#E8E1D2", "#FFFDF8", "#F1F0ED", "#111111"]);
  for (const m of css.matchAll(/#[0-9a-fA-F]{3,8}\b/g)) assert.ok(permises.has(m[0].toUpperCase()), `couleur hors palette : ${m[0]}`);
});

await test("couleurs : ecrites seulement dans les themes et le fond de la page", () => {
  const reste = css.replace(/\[data-a27-theme="\w+"\] \{[^}]*\}/g, "").replace(/^html:has.*$/gm, "").replace(/url\("data:[^"]*"\)/g, "");
  assert.deepEqual(reste.match(/#[0-9a-fA-F]{6}\b/g) ?? [], []);
});

const fichiers = (dossier: string): string[] =>
  !existsSync(join(root, dossier)) ? [] : readdirSync(join(root, dossier), { withFileTypes: true }).flatMap((f) => (f.isDirectory() ? fichiers(`${dossier}/${f.name}`) : /\.tsx?$/.test(f.name) ? [`${dossier}/${f.name}`] : []));
const composants = [...fichiers("components/admin/a27"), ...fichiers("app/admin/apercu-2027"), ...fichiers("app/admin/agenda"), ...fichiers("app/admin/properties/[id]/suivi")];

await test("aucune bordure ni ligne decorative dans le nouvel admin", () => {
  for (const m of css.matchAll(/(?<![\w.-])border(?!-radius|-spacing)[\w-]*\s*:\s*([^;}]+)/g)) assert.match(m[1].trim(), /^(0|none|transparent)( !important)?$/, `bordure : ${m[0]}`);
  for (const m of css.matchAll(/([^{}]+)\{([^}]*outline\s*:[^}]*)\}/g)) assert.match(m[1], /:focus-visible/, "contour hors du focus du clavier");
  // Texte lu par les lecteurs d'ecran seulement (clip-path) : rien a l'ecran.
  for (const m of css.replace(/\{[^{}]*clip-path: inset[^{}]*\}/g, "{}").matchAll(/(?<![\w-])(height|width)\s*:\s*([1-4])px/g)) assert.equal(m[0], "width: 3px", "trait fin autre que le repere de l'entree active");
  assert.equal(css.match(/width: 3px/g)?.length, 1);
  for (const f of composants) {
    const s = readFileSync(join(root, f), "utf8");
    assert.doesNotMatch(s, /className=[^>]*(?<![\w-])(border(?!-radius)|divide-|ring-|outline-)[\w-]*/, f);
    assert.doesNotMatch(s, /<hr\b|borderTop|borderBottom|borderLeft|border:/, f);
  }
});

await test("aucun texte coupe ni tronque dans le nouvel admin", () => {
  assert.doesNotMatch(css, /text-overflow|line-clamp|white-space:\s*nowrap/);
  for (const f of composants) assert.doesNotMatch(readFileSync(join(root, f), "utf8"), /truncate|ellipsis|line-clamp|whitespace-nowrap|#[0-9a-fA-F]{6}\b/, f);
});

await test("mouvement coupe quand l'appareil le demande, zones de toucher de 44 px", () => {
  assert.match(css, /@media \(prefers-reduced-motion: reduce\)[\s\S]*animation: none !important; transition: none !important/);
  for (const c of ["entree", "chercher", "rond", "poignee", "btn", "pouce-item", "fleche", "aide-bouton", "lien", "ligne", "resultat", "champ", "epingler", "central", "saisie"]) {
    const regles = [...css.matchAll(new RegExp(`\\.a27-${c} \\{([^}]*)\\}`, "g"))].map((m) => m[1]).join(" ");
    const tailles = [...regles.matchAll(/(?:min-height|height): (\d+)px/g)].map((m) => Number(m[1]));
    assert.ok(Math.max(0, ...tailles) >= 44, `.a27-${c}`);
  }
});

await fin();
