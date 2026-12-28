// scripts/proof-etape1c.mjs : controle visuel de l'etape 1C (dec. 2026), en
// navigateur INVISIBLE (Playwright headless), jamais en production.
// Captures : fiche bien (ordinateur et iPhone 17 Pro Max), menu ordinateur et
// telephone, glisser-deposer, pastilles, Controle Google. Controles : aucun
// texte coupe dans le menu avec les pastilles, a toutes les largeurs ; titre
// de l'onglet « (n) ... » ; requete envoyee par « Enregistrer » (interceptee,
// JAMAIS envoyee au serveur : rien n'est enregistre).
//
// Lancement (machine de Julien) :
//   pnpm build && pnpm start        (dans un autre onglet, ou pnpm dev)
//   BASE=http://localhost:3000 ADMIN_STATE=<fichier storageState d'une session admin> \
//   PROPERTY_ID=<id d'un bien> node scripts/proof-etape1c.mjs
// Facultatif : BASE_AVANT=<serveur lance sur la branche etape1b-20261207>
//   compare la requete d'enregistrement avant et apres le chantier.
// Le glisser-deposer enregistre l'ordre du menu (table admin_nav_prefs, SQL
// 47) puis le script remet l'ordre d'origine.
import { chromium } from "@playwright/test";
import { mkdir, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { confirmerEnvoi } from "./test-helpers/confirmer-envoi.mjs";

const BASE = process.env.BASE ?? "http://localhost:3000";
const STATE = process.env.ADMIN_STATE;
const PROPERTY_ID = process.env.PROPERTY_ID;
if (!STATE) {
  console.error("ADMIN_STATE manquant : une session admin est necessaire.");
  process.exit(2);
}
confirmerEnvoi(BASE, "ouvre l'admin avec une session et enregistre l'ordre du menu");
if (process.env.BASE_AVANT) confirmerEnvoi(process.env.BASE_AVANT, "ouvre l'admin avec une session");
const OUT = path.join(os.homedir(), "Projects-Claude", "Backups-MAPA-a-deplacer", "captures-etape1c");
await mkdir(OUT, { recursive: true });

const IPHONE_17_PRO_MAX = { viewport: { width: 440, height: 956 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true };
const DESKTOP_WIDTHS = [768, 1024, 1280, 1440, 1920];
const PHONE_WIDTHS = [320, 375, 390, 440];

/** Texte coupe dans une zone (element texte plus large que sa boite, ellipse, line-clamp). */
function auditZone(selector) {
  const issues = [];
  for (const root of document.querySelectorAll(selector)) {
    for (const el of root.querySelectorAll("p,span,a,button,h2,li,label")) {
      const s = getComputedStyle(el);
      if (s.display === "none" || s.visibility === "hidden" || !el.textContent.trim() || el.closest(".sr-only")) continue;
      const r = el.getBoundingClientRect();
      if (r.width === 0) continue;
      if (s.textOverflow === "ellipsis" && el.scrollWidth > el.clientWidth + 1) issues.push(`ellipse : ${el.textContent.trim().slice(0, 40)}`);
      if ((s.overflow === "hidden" || s.overflowX === "hidden") && el.children.length === 0 && (el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 2)) issues.push(`coupe : ${el.textContent.trim().slice(0, 40)}`);
      if (Number.parseInt(s.webkitLineClamp || "0", 10) > 0 && el.scrollHeight > el.clientHeight + 2) issues.push(`tronque : ${el.textContent.trim().slice(0, 40)}`);
    }
    // Pastille entiere, visible, dans sa ligne.
    for (const b of root.querySelectorAll("[data-nav-badge]")) {
      const r = b.getBoundingClientRect();
      const s = getComputedStyle(b);
      if (b.scrollWidth > b.clientWidth + 1 || r.width < 16) issues.push(`pastille coupee : ${b.textContent}`);
      if (!/rgb\(220, 38, 38\)/.test(s.backgroundColor) || !/rgb\(255, 255, 255\)/.test(s.color)) issues.push(`pastille sans rouge et blanc : ${s.backgroundColor} ${s.color}`);
      const host = b.closest("a,button");
      if (host) {
        const h = host.getBoundingClientRect();
        if (r.right > h.right + 14 || r.left < h.left - 2) issues.push(`pastille hors de sa ligne : ${b.textContent}`);
      }
    }
  }
  if (document.documentElement.scrollWidth > window.innerWidth + 1) issues.push(`debordement lateral ${document.documentElement.scrollWidth}px`);
  return issues;
}

// Navigateur de Playwright installe dans le projet, toujours invisible. Si la
// version « headless shell » manque, Chromium complet en mode invisible.
const browser = await chromium.launch({ headless: true }).catch(() => chromium.launch({ headless: true, channel: "chromium" }));
const failures = [];
let shots = 0;
const shot = async (page, name, opts = {}) => {
  await page.screenshot({ path: path.join(OUT, `${name}.png`), ...opts });
  shots++;
};
const navOrder = (page) => page.$$eval("aside [data-nav-item]", (els) => els.map((e) => e.getAttribute("data-nav-item")));

// 1. Menu ordinateur et pastilles, a chaque largeur.
for (const width of DESKTOP_WIDTHS) {
  const ctx = await browser.newContext({ viewport: { width, height: 1100 }, storageState: STATE, colorScheme: "light" });
  const page = await ctx.newPage();
  await page.goto(`${BASE}/admin`, { waitUntil: "networkidle" });
  const zone = width >= 768 ? "aside" : "[data-admin-bottom-nav]";
  const issues = await page.evaluate(auditZone, zone);
  if (issues.length) failures.push(`menu ${width}px : ${issues.join(" ; ")}`);
  const aside = page.locator("aside").first();
  if (await aside.isVisible()) {
    await aside.screenshot({ path: path.join(OUT, `menu-ordinateur-${width}.png`) });
    shots++;
  }
  if (width === 1440) {
    await shot(page, "pastilles-tableau-de-bord-1440", { fullPage: false });
    const title = await page.title();
    const total = await page.$$eval("aside [data-nav-badge]", (els) => els.reduce((a, e) => a + Number(e.getAttribute("data-nav-badge") || 0), 0));
    if (total > 0 && !title.startsWith(`(${total}) `)) failures.push(`titre de l'onglet « ${title} » sans « (${total}) »`);
    if (total === 0 && /^\(\d+\)/.test(title)) failures.push(`titre « ${title} » alors qu'aucun point n'est en attente`);
    console.log(`titre de l'onglet : ${title} (total des pastilles ${total})`);
    // 2. Glisser-deposer : premier module de Gestion lache dans le groupe Compte.
    const before = await navOrder(page);
    const first = page.locator('aside [data-nav-item]').first();
    await first.hover();
    const handle = first.locator("[data-nav-handle]");
    await shot(page, "glisser-1-poignee-au-survol", { clip: (await aside.boundingBox()) ?? undefined });
    const hb = await handle.boundingBox();
    const target = await page.locator('aside [data-nav-group="group_compte"] [data-nav-item]').nth(1).boundingBox();
    if (hb && target) {
      await page.mouse.move(hb.x + hb.width / 2, hb.y + hb.height / 2);
      await page.mouse.down();
      for (let i = 1; i <= 25; i++) await page.mouse.move(hb.x + hb.width / 2, hb.y + ((target.y + target.height / 2 - hb.y) * i) / 25, { steps: 2 });
      await shot(page, "glisser-2-pendant", { clip: (await aside.boundingBox()) ?? undefined });
      await page.mouse.up();
      await page.waitForTimeout(800);
      await shot(page, "glisser-3-apres", { clip: (await aside.boundingBox()) ?? undefined });
      const after = await navOrder(page);
      const inCompte = await page.$$eval('aside [data-nav-group="group_compte"] [data-nav-item]', (els) => els.map((e) => e.getAttribute("data-nav-item")));
      if (JSON.stringify(after) === JSON.stringify(before) || !inCompte.includes(before[0])) failures.push(`glisser-deposer sans effet (${before[0]} pas dans Compte)`);
      // L'ordre est garde apres un rechargement (enregistre en base, SQL 47).
      await page.reload({ waitUntil: "networkidle" });
      const reloaded = await navOrder(page);
      if (JSON.stringify(reloaded) !== JSON.stringify(after)) console.log("note : ordre non garde apres rechargement (SQL 47 pas encore execute ?)");
      // Ranger le menu : fleches, puis ordre d'origine (remis en base aussi).
      await page.getByRole("button", { name: "Ranger le menu" }).click();
      await shot(page, "menu-ranger-fleches-1440", { clip: (await aside.boundingBox()) ?? undefined });
      await page.getByRole("button", { name: "Remettre l'ordre d'origine" }).click();
      // Attendre la fin de l'enregistrement de l'ordre d'origine avant de fermer.
      await page.waitForLoadState("networkidle");
      await page.waitForTimeout(1500);
      const reset = await navOrder(page);
      if (reset[0] !== "properties") failures.push(`ordre d'origine non remis (premier module : ${reset[0]})`);
      await page.getByRole("button", { name: "Terminer le rangement" }).click();
    } else failures.push("poignee ou groupe Compte introuvable");
  }
  await ctx.close();
}

// 3. Telephone : barre du pouce, menu complet, rangement, a chaque largeur.
for (const width of PHONE_WIDTHS) {
  const device = width === 440 ? IPHONE_17_PRO_MAX : { viewport: { width, height: 850 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true };
  const ctx = await browser.newContext({ ...device, storageState: STATE, colorScheme: "light" });
  const page = await ctx.newPage();
  await page.goto(`${BASE}/admin`, { waitUntil: "networkidle" });
  let issues = await page.evaluate(auditZone, "[data-admin-bottom-nav]");
  if (issues.length) failures.push(`barre du pouce ${width}px : ${issues.join(" ; ")}`);
  await page.locator("[data-admin-bottom-nav]").screenshot({ path: path.join(OUT, `telephone-barre-du-pouce-${width}.png`) });
  shots++;
  await page.getByRole("button", { name: "Menu" }).click();
  await page.waitForSelector("#admin-mobile-menu");
  issues = await page.evaluate(auditZone, "#admin-mobile-menu");
  if (issues.length) failures.push(`menu telephone ${width}px : ${issues.join(" ; ")}`);
  await shot(page, `telephone-menu-${width}`, { fullPage: true });
  if (width === 440) {
    await page.locator("#admin-mobile-menu").getByRole("button", { name: "Ranger le menu" }).click();
    issues = await page.evaluate(auditZone, "#admin-mobile-menu");
    if (issues.length) failures.push(`menu telephone (rangement) ${width}px : ${issues.join(" ; ")}`);
    await shot(page, "telephone-menu-ranger-440", { fullPage: true });
    await page.locator("#admin-mobile-menu").getByRole("button", { name: "Terminer le rangement" }).click();
  }
  await ctx.close();
}

// 4. Fiche bien : ordinateur et iPhone 17 Pro Max, requete d'enregistrement interceptee.
async function captureSave(base, label) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 }, storageState: STATE, colorScheme: "light" });
  const page = await ctx.newPage();
  let body = null;
  await page.route("**/admin/properties/**", async (route) => {
    const req = route.request();
    if (req.method() === "POST" && req.headers()["next-action"]) {
      body = req.postData();
      await route.abort(); // jamais envoyee : rien n'est enregistre
    } else await route.continue();
  });
  await page.goto(`${base}/admin/properties/${PROPERTY_ID}`, { waitUntil: "networkidle" });
  if (label === "apres") {
    await page.evaluate(() => document.querySelectorAll("details[data-admin-section]").forEach((d) => (d.open = true)));
    await shot(page, "fiche-bien-ordinateur-1440", { fullPage: true });
    const s2 = page.locator("details[data-admin-section]").nth(1);
    await s2.screenshot({ path: path.join(OUT, "fiche-bien-section-2-ordinateur.png") });
    shots++;
  }
  await page.locator('[data-admin-sticky-save] button[type="submit"]').click();
  await page.waitForTimeout(1500);
  await ctx.close();
  return body;
}
if (PROPERTY_ID) {
  const after = await captureSave(BASE, "apres");
  await writeFile(path.join(OUT, "requete-enregistrement-apres.json"), after ?? "");
  if (!after) failures.push("requete d'enregistrement non vue");
  if (process.env.BASE_AVANT) {
    const before = await captureSave(process.env.BASE_AVANT, "avant");
    await writeFile(path.join(OUT, "requete-enregistrement-avant.json"), before ?? "");
    if (before !== after) failures.push("requete d'enregistrement differente avant et apres le chantier");
    else console.log("requete d'enregistrement identique avant et apres (bandeau et etiquette compris)");
  }
  const ctx = await browser.newContext({ ...IPHONE_17_PRO_MAX, storageState: STATE, colorScheme: "light" });
  const page = await ctx.newPage();
  await page.goto(`${BASE}/admin/properties/${PROPERTY_ID}`, { waitUntil: "networkidle" });
  await page.evaluate(() => document.querySelectorAll("details[data-admin-section]").forEach((d) => (d.open = true)));
  const issues = await page.evaluate(auditZone, "main[data-admin-main]");
  if (issues.length) failures.push(`fiche bien iPhone 17 Pro Max : ${issues.slice(0, 6).join(" ; ")}`);
  await shot(page, "fiche-bien-iphone-17-pro-max", { fullPage: true });
  await ctx.close();
}

// 5. Controle Google.
for (const [name, opts] of [["ordinateur-1440", { viewport: { width: 1440, height: 1000 } }], ["iphone-17-pro-max", IPHONE_17_PRO_MAX]]) {
  const ctx = await browser.newContext({ ...opts, storageState: STATE, colorScheme: "light" });
  const page = await ctx.newPage();
  await page.goto(`${BASE}/admin/controle-google`, { waitUntil: "networkidle" });
  const issues = await page.evaluate(auditZone, "main[data-admin-main]");
  if (issues.length) failures.push(`Controle Google ${name} : ${issues.slice(0, 6).join(" ; ")}`);
  const states = await page.$$eval("[data-controle-open-run], [data-controle-live]", (els) => els.length);
  const quotas = await page.$$eval("[data-controle-quota]", (els) => els.length);
  const live = await page.$$eval("[data-controle-live]", (els) => els.length);
  if (quotas > 1 || (live > 0 && states > live) || live > 1) failures.push(`Controle Google : plusieurs etats affiches (${states} etats, ${quotas} compteurs)`);
  await shot(page, `controle-google-${name}`, { fullPage: true });
  await ctx.close();
}

await browser.close();
console.log(`${shots} captures dans ${OUT}`);
if (failures.length) {
  console.log(`ECHECS (${failures.length}) :\n${failures.join("\n")}`);
  process.exit(1);
}
console.log("Aucun texte coupe dans le menu avec les pastilles ; glisser-deposer, ordre d'origine et Controle Google conformes.");
