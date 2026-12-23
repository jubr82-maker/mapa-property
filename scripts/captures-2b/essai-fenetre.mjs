// Fenetre commune de l'admin (22 dec. 2026) : ouverte sur deux vrais ecrans
// (Ordre d'affichage, Affaires), donnees FICTIVES, navigateur invisible,
// sans serveur ni reseau. A 1440, 1024 et 393 px : centree a 2 px pres sur
// ordinateur et tablette, plein ecran sur telephone, aucun texte coupe.
//
// A lancer par Julien (le bac a sable de Claude ne peut pas demarrer Chrome) :
//   node scripts/captures-2b/essai-fenetre.mjs
// Sortie : scripts/output/deux-corrections/ (hors git). Argument « preparer » :
// assemblage seul, sans navigateur.
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { coupureMotComposeExcusee, detecterProblemes } from "../controle-visuel/regles.mjs";

const RACINE = process.cwd();
const SORTIE = path.join(RACINE, "scripts/output/deux-corrections");
const HTML = path.join(SORTIE, "html");
mkdirSync(HTML, { recursive: true });
// Cadre de l'admin avec le CSS actuel du site (admin-theme.css compris).
execFileSync(process.execPath, ["--import", "tsx", "scripts/captures-2b/construire.tsx", "ordre-accueil"], { cwd: RACINE, stdio: "inherit", env: { ...process.env, CAPTURES_DOSSIER: SORTIE } });

const requerir = createRequire(import.meta.url);
const esbuild = createRequire(requerir.resolve("tsx"))("esbuild");
const DOUBLURE = `
const ok = async () => { await new Promise((f) => setTimeout(f, 30)); return { ok: true }; };
export const enregistrerOrdre = ok;
export const reinitialiserOrdre = ok;
export const enregistrerDetailsAffaireAction = ok;`;
await esbuild.build({
  entryPoints: [path.join(RACINE, "scripts/captures-2b/essai-fenetre-client.tsx")],
  outfile: path.join(HTML, "essai-fenetre.js"),
  bundle: true,
  format: "iife",
  jsx: "automatic",
  define: { "process.env.NODE_ENV": '"production"', "process.env": "{}" },
  logLevel: "error",
  plugins: [{
    name: "doublures",
    setup(b) {
      b.onResolve({ filter: /^\.\.\/actions$/ }, () => ({ path: "actions", namespace: "doublure" }));
      b.onResolve({ filter: /^server-only$/ }, () => ({ path: "server-only", namespace: "doublure" }));
      b.onLoad({ filter: /.*/, namespace: "doublure" }, () => ({ contents: DOUBLURE, loader: "js" }));
    },
  }],
});
writeFileSync(path.join(HTML, "essai-fenetre.html"), readFileSync(path.join(HTML, "ordre-accueil.html"), "utf8").replace("</body>", '<script src="essai-fenetre.js"></script></body>'));
if (process.argv[2] === "preparer") process.exit(0);

const { chromium } = await import("@playwright/test");
let ok = 0;
let ko = 0;
const verifier = (nom, cond, detail = "") => {
  if (cond) ok++;
  else ko++;
  console.log(`${cond ? "OK   " : "ECHEC"} ${nom}${cond ? "" : ` ${detail}`}`);
};
const ECRANS = [
  { nom: "ordre", ouvrir: (p) => p.getByRole("button", { name: "Revenir à l'ordre automatique" }).click() },
  { nom: "affaire", ouvrir: (p) => p.getByText("Créer le document (exemple)").click() },
];
const navigateur = await chromium.launch({ headless: true });
try {
  await Promise.all([1440, 1024, 393].flatMap((largeur) => ECRANS.map(async (e) => {
    const nom = `fenetre ${e.nom} a ${largeur} px`;
    const ctx = await navigateur.newContext({ viewport: { width: largeur, height: 900 } });
    ctx.setDefaultTimeout(8000);
    const page = await ctx.newPage();
    await page.route("**/*", (r) => (/^(file|data):/.test(r.request().url()) ? r.continue() : r.abort()));
    const erreurs = [];
    page.on("pageerror", (x) => erreurs.push(x.message));
    try {
      if (e.nom === "ordre") await page.goto(pathToFileURL(path.join(HTML, "essai-fenetre.html")).href);
      else await page.goto(`${pathToFileURL(path.join(HTML, "essai-fenetre.html")).href}#affaire`);
      await page.evaluate(() => document.fonts.ready);
      await e.ouvrir(page);
      await page.waitForSelector("dialog.k-fenetre[open]");
      await page.waitForTimeout(150);
      const m = await page.evaluate(() => {
        const r = document.querySelector("dialog.k-fenetre[open]").getBoundingClientRect();
        return { g: r.left, d: innerWidth - r.right, h: r.top, b: innerHeight - r.bottom, l: r.width, vw: innerWidth };
      });
      const telephone = largeur <= 640;
      const place = telephone
        ? Math.abs(m.g) <= 1 && Math.abs(m.d) <= 1 && Math.abs(m.h) <= 1 && Math.abs(m.b) <= 1
        : Math.abs(m.g - m.d) <= 2 && Math.abs(m.h - m.b) <= 2 && m.g > 0 && m.h > 0;
      verifier(`${nom} : ${telephone ? "plein ecran" : "centree a 2 px pres"}`, place, JSON.stringify(m));
      const p = await page.evaluate(`(${detecterProblemes.toString()})(${coupureMotComposeExcusee.toString()})`);
      const dansFenetre = p.filter((x) => /dialog|k-fenetre/.test(x.element ?? ""));
      verifier(`${nom} : aucun texte coupe dans la fenetre`, dansFenetre.length === 0, JSON.stringify(dansFenetre.slice(0, 4)));
      verifier(`${nom} : aucune erreur de page`, erreurs.length === 0, erreurs.join(" | "));
      await page.screenshot({ path: path.join(SORTIE, `fenetre-${e.nom}-${largeur}.png`) });
    } catch (x) {
      verifier(nom, false, String(x?.message ?? x).split("\n")[0]);
    } finally {
      await ctx.close();
    }
  })));
} finally {
  await navigateur.close();
}
console.log(`\n${ok} OK, ${ko} echec(s). Captures : scripts/output/deux-corrections`);
process.exit(ko ? 1 : 0);
