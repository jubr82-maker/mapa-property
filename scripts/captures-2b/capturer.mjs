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
//
// Corrections n° 5 (27 dec. 2026) : les animations sont reduites et terminees
// avant la photo (les chiffres d'Aujourd'hui etaient pris en plein fondu), et
// un apercu d'e-mail vide arrete le programme avec une erreur.
import { existsSync, readdirSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { chromium } from "@playwright/test";

const RACINE = process.cwd();
// CAPTURES_DOSSIER et CAPTURES_TELEPHONE (21 dec. 2026) : autre dossier, autre
// largeur de telephone. CAPTURES_ECRANS (27 dec. 2026) : noms exacts, separes
// par une virgule.
const SORTIE = process.env.CAPTURES_DOSSIER ?? path.join(RACINE, "docs/chantier2b/captures");
const HTML = path.join(SORTIE, "html");
const TELEPHONE = Number(process.env.CAPTURES_TELEPHONE ?? 390);
// CAPTURES_LARGEURS (27 dec. 2026) : largeurs separees par une virgule, ex. 1440,1920,390.
const LARGEURS = (process.env.CAPTURES_LARGEURS ?? `1440,${TELEPHONE}`).split(",").map(Number).filter((n) => n >= 280 && n <= 3840);
const filtre = process.argv[2] ?? "";
const liste = (process.env.CAPTURES_ECRANS ?? "").split(",").map((x) => x.trim()).filter(Boolean);

const manquants = liste.filter((n) => !existsSync(path.join(HTML, `${n}.html`)));
if (manquants.length) throw new Error(`Page pas encore fabriquee : ${manquants.join(", ")}`);
const fichiers = readdirSync(HTML).filter((f) => f.endsWith(".html") && (liste.length ? liste.includes(f.replace(/\.html$/, "")) : f.includes(filtre))).sort();

/** Polices, images et animations terminees, puis deux dessins complets de l'ecran. */
const attendre = (page) =>
  page.evaluate(async () => {
    await document.fonts.ready;
    await Promise.all([...document.images].map((i) => i.decode().catch(() => {})));
    // Une animation sans fin (attente) ne se termine jamais : elle est ignoree.
    const finies = document.getAnimations().filter((a) => a.effect?.getComputedTiming().endTime !== Infinity);
    await Promise.all(finies.map((a) => a.finished.catch(() => {})));
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  });

let vides = 0;
const navigateur = await chromium.launch({ headless: true });
try {
  for (const largeur of LARGEURS) {
    const contexte = await navigateur.newContext({ viewport: { width: largeur, height: largeur < 700 ? 844 : 900 }, deviceScaleFactor: 1, reducedMotion: "reduce" });
    const page = await contexte.newPage();
    // Fichiers de ce dossier et pages internes du navigateur (about:) ; jamais le reseau.
    await page.route("**/*", (r) => (/^(file|about|data):/.test(r.request().url()) ? r.continue() : r.abort()));
    for (const f of fichiers) {
      await page.goto(pathToFileURL(path.join(HTML, f)).href, { waitUntil: "load" });
      await attendre(page);
      for (const cadre of page.frames().slice(1)) {
        const texte = await cadre.evaluate(() => document.body?.innerText.trim() ?? "").catch(() => "");
        if (texte) continue;
        vides++;
        console.error(`APERCU VIDE : ${f}, ${largeur} px`);
      }
      const sortie = path.join(SORTIE, `${f.replace(/\.html$/, "")}-${largeur}.png`);
      await page.screenshot({ path: sortie, fullPage: true, animations: "disabled" });
      console.log(path.relative(RACINE, sortie));
    }
    await contexte.close();
  }
} finally {
  await navigateur.close();
}
if (vides) {
  console.error(`${vides} apercu(s) vide(s) : captures a refaire.`);
  process.exit(1);
}
