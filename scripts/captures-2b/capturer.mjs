// Chantier 2B (dec. 2026) : captures des ecrans du back-office, en
// navigateur invisible (headless), a 1440 px et 390 px de large.
//
// A lancer par Julien depuis ce dossier (le bac a sable de Claude ne peut
// pas demarrer Chrome) :
//   node --import tsx scripts/captures-2b/construire.tsx
//   node scripts/captures-2b/capturer.mjs
// Sortie : docs/chantier2b/captures/<ecran>-1440.png et <ecran>-390.png
//
// Aucune page du site n'est ouverte : seuls les fichiers HTML produits par
// construire.tsx sont lus, sans reseau.
import { readdirSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { chromium } from "@playwright/test";

const RACINE = process.cwd();
const HTML = path.join(RACINE, "docs/chantier2b/captures/html");
const SORTIE = path.join(RACINE, "docs/chantier2b/captures");
const filtre = process.argv[2] ?? "";

const fichiers = readdirSync(HTML).filter((f) => f.endsWith(".html") && f.includes(filtre)).sort();
const navigateur = await chromium.launch({ headless: true });
try {
  for (const largeur of [1440, 390]) {
    const page = await navigateur.newPage({ viewport: { width: largeur, height: largeur === 390 ? 844 : 900 }, deviceScaleFactor: 1 });
    await page.route("**/*", (r) => (r.request().url().startsWith("file:") ? r.continue() : r.abort()));
    for (const f of fichiers) {
      await page.goto(pathToFileURL(path.join(HTML, f)).href);
      await page.evaluate(() => document.fonts.ready);
      const sortie = path.join(SORTIE, `${f.replace(/\.html$/, "")}-${largeur}.png`);
      await page.screenshot({ path: sortie, fullPage: true });
      console.log(path.relative(RACINE, sortie));
    }
    await page.close();
  }
} finally {
  await navigateur.close();
}
