// scripts/proof-etape0.mjs : controle visuel de l'etape 0 (dec. 2026), en
// mode invisible (Playwright headless), a 375, 768 et 1440 px.
// Pages : accueil de l'admin, Sante du site, formulaire d'un bien, fiche
// d'un bien publiee, pages SEO modifiees (agence, Luxembourg-Ville, Qui
// sommes-nous, page auteur) en FR, EN, DE, page de preferences e-mail.
// Controles a chaque page : aucun texte coupe (element texte plus large que
// sa boite, ou ellipse), aucun fond noir, bandeaux rouges visibles (bord
// rouge, texte lisible), aucun debordement lateral.
// Lancement (machine de Julien, jamais en production) :
//   pnpm dev   (dans un autre onglet)
//   BASE=http://localhost:3000 PROPERTY=<adresse d'une fiche, ex. /fr/biens/xxx> \
//   PROPERTY_ID=<id du bien dans l'admin> PREF_TOKEN=<jeton de preferences> \
//   ADMIN_STATE=<fichier storageState d'une session admin, facultatif> \
//   node scripts/proof-etape0.mjs
// Sans ADMIN_STATE, les pages de l'admin sont ignorees (connexion exigee).
import { chromium } from "@playwright/test";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { confirmerEnvoi } from "./test-helpers/confirmer-envoi.mjs";

const BASE = process.env.BASE ?? "http://localhost:3000";
if (process.env.ADMIN_STATE) confirmerEnvoi(BASE, "ouvre l'admin avec une session");
const OUT = path.join("docs", "qa", "captures-etape0-2026-12");
await mkdir(OUT, { recursive: true });
const WIDTHS = [375, 768, 1440];

const publicPages = [
  ...["fr", "en", "de"].flatMap((l) => [`/${l}/agence-immobiliere-luxembourg`, `/${l}/villes/luxembourg-ville`, `/${l}/qui-sommes-nous`, `/${l}/auteur/julien-brebion`]),
  ...(process.env.PROPERTY ? [process.env.PROPERTY] : []),
  ...(process.env.PREF_TOKEN ? ["fr", "en", "de"].map((l) => `/${l}/preferences-email/${process.env.PREF_TOKEN}`) : []),
];
const adminPages = process.env.ADMIN_STATE ? ["/admin", "/admin/sante", "/admin/elena-questions", ...(process.env.PROPERTY_ID ? [`/admin/properties/${process.env.PROPERTY_ID}`] : [])] : [];

/** Controles executes dans la page. */
function audit() {
  const issues = [];
  const isDark = (c) => {
    const m = c.match(/rgba?\(([\d.]+), ([\d.]+), ([\d.]+)(?:, ([\d.]+))?\)/);
    if (!m || (m[4] !== undefined && Number(m[4]) < 0.5)) return false;
    const [r, g, b] = [m[1], m[2], m[3]].map(Number);
    return 0.2126 * r + 0.7152 * g + 0.0722 * b < 60;
  };
  if (isDark(getComputedStyle(document.body).backgroundColor)) issues.push("fond de page noir");
  if (document.documentElement.scrollWidth > window.innerWidth + 1) issues.push(`debordement lateral ${document.documentElement.scrollWidth}px`);
  for (const el of document.querySelectorAll("h1,h2,h3,p,li,span,a,button,label,td,th,dd,dt,summary,legend")) {
    const s = getComputedStyle(el);
    if (s.display === "none" || s.visibility === "hidden" || !el.textContent.trim() || el.closest("[aria-hidden=true],.sr-only")) continue;
    if (s.textOverflow === "ellipsis" && el.scrollWidth > el.clientWidth + 1) issues.push(`texte coupe (ellipse) : ${el.textContent.trim().slice(0, 50)}`);
    if (s.overflow === "hidden" && (el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 2) && el.children.length === 0) issues.push(`texte coupe : ${el.textContent.trim().slice(0, 50)}`);
    if (Number.parseInt(s.webkitLineClamp || "0", 10) > 0 && el.scrollHeight > el.clientHeight + 2) issues.push(`texte tronque (line-clamp) : ${el.textContent.trim().slice(0, 50)}`);
  }
  for (const b of document.querySelectorAll("[data-email-outage],[data-outage-requests],[data-claude-overuse],[data-backup-freshness=old]")) {
    const s = getComputedStyle(b);
    if (!/rgb\(220, 38, 38\)|rgb\(185, 28, 28\)/.test(s.borderTopColor)) issues.push("bandeau sans bord rouge");
    if (b.getBoundingClientRect().height < 20) issues.push("bandeau invisible");
  }
  return issues;
}

const browser = await chromium.launch({ headless: true });
const failures = [];
let shots = 0;
for (const [pages, state] of [[publicPages, undefined], [adminPages, process.env.ADMIN_STATE]]) {
  for (const width of WIDTHS) {
    const ctx = await browser.newContext({ viewport: { width, height: 900 }, colorScheme: "light", ...(state ? { storageState: state } : {}) });
    const page = await ctx.newPage();
    for (const p of pages) {
      const res = await page.goto(`${BASE}${p}`, { waitUntil: "networkidle" });
      const issues = res && res.status() >= 400 ? [`statut ${res.status()}`] : await page.evaluate(audit);
      const name = `${p.replace(/[^a-z0-9]+/gi, "_")}-${width}`;
      await page.screenshot({ path: path.join(OUT, `${name}.png`), fullPage: true });
      shots++;
      if (issues.length) failures.push(`${p} @${width}px : ${issues.slice(0, 5).join(" ; ")}`);
    }
    await ctx.close();
  }
}
await browser.close();
console.log(`${shots} captures dans ${OUT}`);
if (failures.length) {
  console.log(`ECHECS (${failures.length}) :\n${failures.join("\n")}`);
  process.exit(1);
}
console.log("Aucun texte coupe, aucun fond noir, bandeaux rouges visibles.");
