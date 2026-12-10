// Chantier 2B (dec. 2026) : captures de 5 pages existantes du back-office,
// pour verifier le nouveau theme (plus de beige) sur de vraies donnees.
// Ces pages lisent Supabase et demandent la double authentification : elles
// ne peuvent pas etre rendues hors ligne comme les ecrans 2B.
//
// A lancer par Julien, avec le site local demarre (pnpm dev) :
//   1. node scripts/captures-2b/capturer-existant.mjs connexion
//      Une fenetre s'ouvre sur /admin/login : se connecter normalement
//      (mot de passe + code), attendre le tableau de bord, puis fermer la
//      fenetre. La session est gardee dans le dossier temporaire du Mac,
//      jamais dans le projet.
//   2. node scripts/captures-2b/capturer-existant.mjs
//      Navigateur invisible, 1440 px et 390 px.
// Sortie : docs/chantier2b/captures/existant-<page>-<largeur>.png
import { existsSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { chromium } from "@playwright/test";

const BASE = process.env.CAPTURE_BASE ?? "http://localhost:3000";
const SESSION = path.join(os.tmpdir(), "mapa-captures-2b-session.json");
const SORTIE = path.join(process.cwd(), "docs/chantier2b/captures");
const PAGES = [
  ["tableau-de-bord", "/admin"],
  ["demandes", "/admin/leads"],
  ["biens", "/admin/properties"],
  ["reglages", "/admin/settings"],
  ["journal", "/admin/journal"],
];

if (process.argv[2] === "connexion") {
  const nav = await chromium.launch({ headless: false });
  const ctx = await nav.newContext();
  const page = await ctx.newPage();
  await page.goto(`${BASE}/admin/login`);
  await page.waitForURL((u) => u.pathname === "/admin", { timeout: 10 * 60 * 1000 });
  await ctx.storageState({ path: SESSION });
  await nav.close();
  console.log("Session gardee. Lancer maintenant : node scripts/captures-2b/capturer-existant.mjs");
} else {
  if (!existsSync(SESSION)) {
    console.log("Pas de session. Lancer d'abord : node scripts/captures-2b/capturer-existant.mjs connexion");
    process.exit(1);
  }
  const nav = await chromium.launch({ headless: true });
  try {
    for (const largeur of [1440, 390]) {
      const ctx = await nav.newContext({ storageState: SESSION, viewport: { width: largeur, height: largeur === 390 ? 844 : 900 } });
      const page = await ctx.newPage();
      for (const [nom, chemin] of PAGES) {
        await page.goto(`${BASE}${chemin}`, { waitUntil: "networkidle" });
        const sortie = path.join(SORTIE, `existant-${nom}-${largeur}.png`);
        await page.screenshot({ path: sortie, fullPage: true });
        console.log(path.relative(process.cwd(), sortie));
      }
      await ctx.close();
    }
  } finally {
    await nav.close();
  }
}
