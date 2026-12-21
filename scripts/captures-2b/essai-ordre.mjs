// Ordre d'affichage (21 dec. 2026) : captures (1440 et 393 px), recherche de
// texte coupe a sept largeurs, puis essai reel de l'ecran dans un navigateur
// invisible : souris, appui long au doigt, defilement, clavier, fleches,
// « Annuler », refus du serveur, ordre automatique. Biens FICTIFS seulement :
// aucun serveur, aucun reseau, seuls des fichiers locaux sont ouverts.
//
// A lancer par Julien (le bac a sable de Claude ne peut pas demarrer Chrome) :
//   node scripts/captures-2b/essai-ordre.mjs
// Sortie : scripts/output/ordre-affichage/ (hors git).
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { coupureMotComposeExcusee, detecterProblemes } from "../controle-visuel/regles.mjs";

const RACINE = process.cwd();
const SORTIE = path.join(RACINE, "scripts/output/ordre-affichage");
const HTML = path.join(SORTIE, "html");
mkdirSync(HTML, { recursive: true });
execFileSync(process.execPath, ["--import", "tsx", "scripts/captures-2b/construire.tsx", "ordre-"], { cwd: RACINE, stdio: "inherit", env: { ...process.env, CAPTURES_DOSSIER: SORTIE } });

// Ecran assemble pour le navigateur (esbuild est fourni avec tsx).
const requerir = createRequire(import.meta.url);
const esbuild = createRequire(requerir.resolve("tsx"))("esbuild");
const DOUBLURE = `
const note = (nom) => async (liste, lignes) => {
  window.__appels.push({ nom, liste, lignes: (lignes ?? []).map((l) => l.source + ":" + l.item_id + "=" + l.position) });
  await new Promise((f) => setTimeout(f, 60));
  return window.__refus ? { ok: false, error: "Refus Exemple" } : { ok: true };
};
window.__appels = [];
export const enregistrerOrdre = note("enregistrer");
export const reinitialiserOrdre = note("reinitialiser");`;
await esbuild.build({
  entryPoints: [path.join(RACINE, "scripts/captures-2b/essai-ordre-client.tsx")],
  outfile: path.join(HTML, "essai.js"),
  bundle: true,
  format: "iife",
  jsx: "automatic",
  define: { "process.env.NODE_ENV": '"production"', "process.env": "{}" },
  logLevel: "error",
  plugins: [{
    name: "doublures",
    setup(b) {
      b.onResolve({ filter: /^\.\.\/actions$/ }, () => ({ path: "actions", namespace: "doublure" }));
      b.onLoad({ filter: /.*/, namespace: "doublure" }, () => ({ contents: DOUBLURE, loader: "js" }));
    },
  }],
});
writeFileSync(path.join(HTML, "essai.html"), readFileSync(path.join(HTML, "ordre-accueil.html"), "utf8").replace("</body>", '<script src="essai.js"></script></body>'));
if (process.argv[2] === "preparer") process.exit(0);

const { chromium } = await import("@playwright/test");
const url = (f) => pathToFileURL(path.join(HTML, f)).href;
let ok = 0;
let ko = 0;
const verifier = (nom, cond, detail = "") => {
  if (cond) ok++;
  else ko++;
  console.log(`${cond ? "OK   " : "ECHEC"} ${nom}${cond ? "" : ` ${detail}`}`);
};
const navigateur = await chromium.launch({ headless: true });
const ouvrir = async (options) => {
  const ctx = await navigateur.newContext(options);
  ctx.setDefaultTimeout(8000);
  const page = await ctx.newPage();
  await page.route("**/*", (r) => (/^(file|data):/.test(r.request().url()) ? r.continue() : r.abort()));
  return { ctx, page };
};

/** Un groupe de verifications ; une panne compte comme un echec, sans arreter la suite. */
const groupe = async (nom, options, fn) => {
  const { ctx, page } = await ouvrir(options);
  try {
    await fn(page, ctx);
  } catch (e) {
    verifier(nom, false, String(e?.message ?? e).split("\n")[0]);
  } finally {
    await ctx.close();
  }
};
const essai = async (page) => {
  const erreurs = [];
  page.on("pageerror", (e) => erreurs.push(e.message));
  await page.goto(url("essai.html"));
  await page.waitForSelector(".ko-ligne");
  return erreurs;
};
const ordre = (page) => page.$$eval(".ko-titre", (l) => l.map((e) => (e.textContent.startsWith("Bienexemple") ? "6" : e.textContent.match(/Bien Exemple (\d)/)[1])).join(""));
const appels = (page) => page.evaluate(() => window.__appels);
const enregistre = (page) => page.getByText("Ordre enregistré", { exact: true }).waitFor();
const centre = async (page, i) => {
  const b = await page.locator(".ko-ligne").nth(i).boundingBox();
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
};

try {
  const captures = [1440, 1280, 1024, 768, 393, 360, 320].map((largeur) =>
    groupe(`captures ${largeur} px`, { viewport: { width: largeur, height: 900 } }, async (page) => {
      const colonnes = {};
      for (const nom of ["ordre-accueil", "ordre-biens", "ordre-offmarket", "ordre-inactif"]) {
        await page.goto(url(`${nom}.html`));
        await page.evaluate(() => document.fonts.ready);
        const p = await page.evaluate(`(${detecterProblemes.toString()})(${coupureMotComposeExcusee.toString()})`);
        const deborde = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
        verifier(`${nom} a ${largeur} px : aucun texte coupe, aucun debordement`, p.length === 0 && deborde <= 0, JSON.stringify(p.slice(0, 4)) + ` debordement ${deborde}`);
        if (nom !== "ordre-inactif") colonnes[nom] = await page.$$eval(".ko-texte", (l) => l.map((e) => Math.round(e.getBoundingClientRect().width)));
        if (largeur === 1440 || largeur === 393) await page.screenshot({ path: path.join(SORTIE, `${nom}-${largeur}.png`), fullPage: true });
      }
      const mesures = Object.values(colonnes).flat();
      verifier(`colonne de texte a ${largeur} px : meme largeur dans les trois listes`, mesures.length === 14 && new Set(mesures).size === 1, JSON.stringify(colonnes));
    }),
  );
  await Promise.all(captures);

  const bureau = { viewport: { width: 1440, height: 1400 } };
  await Promise.all([
    groupe("souris", bureau, async (page) => {
      const erreurs = await essai(page);
      verifier("depart : vendus et loues a la fin", (await ordre(page)) === "123456789", await ordre(page));
      verifier("« Nouveau » : seulement sur le bien jamais place", (await page.locator(".ko-ligne .k-todo").count()) === 1);
      verifier("trait apres le 6e bien", await page.evaluate(() => [...document.querySelectorAll(".ko-liste > li")].findIndex((l) => l.hasAttribute("data-limite-accueil")) === 6));
      const a = await centre(page, 0);
      const c = await centre(page, 2);
      await page.mouse.move(a.x, a.y);
      await page.mouse.down();
      await page.mouse.move(a.x, a.y + 20, { steps: 4 });
      await page.mouse.move(c.x, c.y + 10, { steps: 12 });
      await page.mouse.up();
      await enregistre(page);
      verifier("souris : 1 glisse apres 3", (await ordre(page)) === "231456789", await ordre(page));
      const l = await appels(page);
      verifier("souris : un enregistrement, liste complete", l.length === 1 && l[0].liste === "accueil" && l[0].lignes.length === 9 && l[0].lignes[0] === "offmarket:exemple-2=1", JSON.stringify(l));
      await page.screenshot({ path: path.join(SORTIE, "essai-enregistre-1440.png"), fullPage: true });
      await page.getByRole("button", { name: "Annuler", exact: true }).click();
      await page.getByText("Changement annulé", { exact: true }).waitFor();
      const s = await appels(page);
      verifier("« Annuler » : ordre et positions d'avant, bien 1 de nouveau « Nouveau »", (await ordre(page)) === "123456789" && s[1].lignes.length === 8 && (await page.locator(".ko-ligne .k-todo").count()) === 1);
      verifier("aucune erreur dans la page", erreurs.length === 0, erreurs.join(" | "));
    }),
    groupe("fleches et vendus", bureau, async (page) => {
      await essai(page);
      await page.getByRole("button", { name: "Descendre : Bien Exemple 1", exact: true }).click();
      await enregistre(page);
      verifier("fleche : 1 descend d'un rang", (await ordre(page)) === "213456789", await ordre(page));
      await page.getByRole("button", { name: "Monter : Bien Exemple 8", exact: true }).click();
      await page.waitForTimeout(300);
      verifier("un bien vendu ne passe pas avant un disponible", (await ordre(page)) === "213456789" && (await appels(page)).length === 1);
      await page.waitForTimeout(8200);
      const avant = await page.getByRole("button", { name: "Annuler", exact: true }).count();
      await page.waitForTimeout(2500);
      verifier("« Annuler » encore la apres 8 s, disparu apres 10 s", avant === 1 && (await page.getByRole("button", { name: "Annuler", exact: true }).count()) === 0);
    }),
    groupe("clavier", bureau, async (page) => {
      await essai(page);
      await page.getByRole("button", { name: "Déplacer : Bien Exemple 3", exact: true }).focus();
      await page.keyboard.press("Space");
      await page.waitForTimeout(200);
      await page.keyboard.press("ArrowUp");
      await page.waitForTimeout(350);
      await page.keyboard.press("Space");
      await enregistre(page);
      verifier("clavier : 3 monte d'un rang", (await ordre(page)) === "132456789", await ordre(page));
    }),
    groupe("refus du serveur", bureau, async (page) => {
      await essai(page);
      await page.evaluate(() => { window.__refus = true; });
      await page.getByRole("button", { name: "Descendre : Bien Exemple 1", exact: true }).click();
      await page.getByText("Refus Exemple").waitFor();
      verifier("refus : motif affiche, ordre d'avant remis", (await ordre(page)) === "123456789", await ordre(page));
    }),
    groupe("ordre automatique", bureau, async (page) => {
      await essai(page);
      await page.getByRole("button", { name: "Revenir à l'ordre automatique", exact: true }).click();
      verifier("ordre automatique : confirmation demandee, rien d'envoye", (await appels(page)).length === 0 && (await page.locator("dialog[open]").count()) === 1);
      await page.screenshot({ path: path.join(SORTIE, "essai-confirmation-1440.png") });
      await page.getByRole("button", { name: "Oui, revenir à l'ordre automatique", exact: true }).click();
      await page.getByText("Ordre automatique rétabli", { exact: true }).waitFor();
      verifier("ordre automatique : positions effacees", (await appels(page))[0].nom === "reinitialiser" && (await page.locator(".ko-ligne .k-todo").count()) === 9);
    }),
    groupe("telephone", { viewport: { width: 393, height: 852 }, hasTouch: true, isMobile: true }, async (page, ctx) => {
      await essai(page);
      const cdp = await ctx.newCDPSession(page);
      const doigt = (type, x, y) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x, y }] });
      await page.locator(".ko-ligne").nth(3).scrollIntoViewIfNeeded();
      verifier("telephone : fleches visibles, 44 px au moins", await page.locator(".ko-fleche").evaluateAll((l) => l.length === 18 && l.every((e) => { const r = e.getBoundingClientRect(); return r.width >= 44 && r.height >= 44 && r.right <= innerWidth; })));
      const h = await page.evaluate(() => scrollY);
      const g = await centre(page, 3);
      await doigt("touchStart", g.x, g.y);
      for (let i = 1; i <= 8; i++) await doigt("touchMove", g.x, g.y - i * 25);
      await doigt("touchEnd");
      await page.waitForTimeout(500);
      verifier("telephone : un balayage rapide fait defiler, sans deplacer de bien", (await page.evaluate(() => scrollY)) > h && (await appels(page)).length === 0);
      await page.evaluate(() => scrollTo(0, document.querySelector(".ko-liste").getBoundingClientRect().top + scrollY - 60));
      await page.waitForTimeout(200);
      const a = await centre(page, 0);
      const c = await centre(page, 1);
      await doigt("touchStart", a.x, a.y);
      await page.waitForTimeout(400);
      for (let i = 1; i <= 12; i++) {
        await doigt("touchMove", a.x, a.y + ((c.y - a.y + 30) * i) / 12);
        await page.waitForTimeout(25);
      }
      await page.screenshot({ path: path.join(SORTIE, "essai-appui-long-393.png") });
      await doigt("touchEnd");
      await enregistre(page);
      verifier("telephone : appui long puis glisse, 1 passe apres 2", (await ordre(page)) === "213456789", await ordre(page));
    }),
  ]);
} finally {
  await navigateur.close();
}
console.log(`\n${ok} OK, ${ko} echec(s). Captures : ${path.relative(RACINE, SORTIE)}`);
process.exit(ko ? 1 : 0);
