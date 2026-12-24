// E-mails clients utilisables (24 dec. 2026) : captures et controles de la
// liste d'envoi et de l'edition d'un modele, dans un navigateur invisible,
// avec les VRAIS composants et des donnees FICTIVES (« Client Exemple 1 »).
// Actions serveur remplacees par des doublures : aucun serveur, aucune base,
// aucun reseau ; seuls des fichiers locaux sont ouverts.
//
// A lancer par Julien (le bac a sable de Claude ne peut pas demarrer Chrome) :
//   node scripts/captures-2b/essai-envois-clients.mjs
// Sortie : scripts/output/envois-clients/ (hors git) : captures PNG a 1440,
// 1024 et 393 px, et resultats-essai.txt.
//
// Controles : aucun texte coupe, aucun debordement, aucune erreur de page,
// boutons, liens et cases d'au moins 44 px sur telephone ; recherche ;
// selection des ecartes « pas client » (jamais un refus) et confirmation
// « Marquer comme clients » ; « M'envoyer un test » actif ; version d'un
// contact changee en un clic ; deux versions du modele cote a cote.
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { coupureMotComposeExcusee, detecterProblemes } from "../controle-visuel/regles.mjs";

const RACINE = process.cwd();
const SORTIE = path.join(RACINE, "scripts/output/envois-clients");
const HTML = path.join(SORTIE, "html");
mkdirSync(HTML, { recursive: true });
execFileSync(process.execPath, ["--import", "tsx", "scripts/captures-2b/construire.tsx", "envois-clients-"], { cwd: RACINE, stdio: "inherit", env: { ...process.env, CAPTURES_DOSSIER: SORTIE } });

// Doublures des actions serveur : memes noms que les vrais fichiers
// « actions.ts », chaque appel est note dans window.__appels et reussit.
const requerir = createRequire(import.meta.url);
const esbuild = createRequire(requerir.resolve("tsx"))("esbuild");
const doublure = (fichier) => {
  const noms = [...readFileSync(fichier, "utf8").matchAll(/export async function (\w+)\s*\(/g)].map((m) => m[1]);
  return `window.__appels = window.__appels || [];
const note = (nom) => async (...args) => {
  window.__appels.push({ nom, valeur: args.length > 1 ? args : args[0] });
  await new Promise((f) => setTimeout(f, 30));
  const n = Array.isArray(args[1]) ? args[1].length : 1;
  return { ok: true, marques: n, a_envoyer: n, n, objet: "Objet exemple", html: "<p>Exemple</p>" };
};
${noms.map((n) => `export const ${n} = note(${JSON.stringify(n)});`).join("\n")}`;
};
await esbuild.build({
  entryPoints: [path.join(RACINE, "scripts/captures-2b/essai-envois-clients-client.tsx")],
  outfile: path.join(HTML, "essai.js"),
  bundle: true,
  format: "iife",
  jsx: "automatic",
  tsconfig: path.join(RACINE, "tsconfig.json"),
  define: { "process.env.NODE_ENV": '"production"', "process.env": "{}" },
  logLevel: "error",
  plugins: [{
    name: "doublures",
    setup(b) {
      b.onResolve({ filter: /(^|\/)actions$/ }, (a) => {
        const reel = a.path.startsWith("@/") ? path.join(RACINE, a.path.slice(2)) : path.resolve(a.resolveDir, a.path);
        return { path: `${reel}.ts`, namespace: "doublure" };
      });
      b.onLoad({ filter: /.*/, namespace: "doublure" }, (a) => ({ contents: doublure(a.path), loader: "js" }));
      b.onResolve({ filter: /^server-only$/ }, () => ({ path: "server-only", namespace: "vide" }));
      b.onLoad({ filter: /.*/, namespace: "vide" }, () => ({ contents: "", loader: "js" }));
    },
  }],
});
writeFileSync(path.join(HTML, "essai.html"), readFileSync(path.join(HTML, "envois-clients-liste.html"), "utf8").replace("</body>", '<script src="essai.js"></script></body>'));
if (process.argv[2] === "preparer") process.exit(0);

const { chromium } = await import("@playwright/test");
const lignes = [];
let ok = 0;
let ko = 0;
const verifier = (nom, cond, detail = "") => {
  if (cond) ok++;
  else ko++;
  const l = `${cond ? "OK   " : "ECHEC"} ${nom}${cond ? "" : ` ${detail}`}`;
  lignes.push(l);
  console.log(l);
};
const navigateur = await chromium.launch({ headless: true });

const groupe = async (nom, largeur, ecran, fn) => {
  const ctx = await navigateur.newContext({ viewport: { width: largeur, height: largeur <= 640 ? 844 : 900 }, deviceScaleFactor: 1 });
  ctx.setDefaultTimeout(8000);
  const page = await ctx.newPage();
  // Images des e-mails (logo, embleme, photo de signature, bandeau de fete) : demandees a
  // https://mapaproperty.lu/email/..., servies ici depuis public/email (meme fichier, sans reseau).
  // Toute autre ressource externe reste bloquee et compte comme une erreur.
  await page.route("**/*", (r) => {
    const url = r.request().url();
    if (/^(file|data|about):/.test(url)) return r.continue();
    const m = /^https:\/\/mapaproperty\.lu\/(email\/[a-z0-9/_-]+\.(?:png|gif|jpg))$/i.exec(url);
    const local = m ? path.join(RACINE, "public", m[1]) : null;
    if (local && existsSync(local)) return r.fulfill({ path: local });
    return r.abort();
  });
  const erreurs = [];
  page.on("pageerror", (e) => erreurs.push(e.message));
  page.on("console", (m) => {
    if (m.type() === "error") erreurs.push(m.text());
  });
  try {
    await page.goto(`${pathToFileURL(path.join(HTML, "essai.html")).href}#${ecran}`);
    await page.waitForSelector("[data-admin-main] .k-h1");
    await page.evaluate(() => document.fonts.ready);
    await fn(page, erreurs);
  } catch (e) {
    verifier(nom, false, String(e?.message ?? e).split("\n")[0]);
  } finally {
    await ctx.close();
  }
};

/** Controles communs : texte coupe, debordement, 44 px sur telephone, erreurs de page ; puis capture. */
const controler = async (page, erreurs, nom, largeur, fichier) => {
  const p = await page.evaluate(`(${detecterProblemes.toString()})(${coupureMotComposeExcusee.toString()})`);
  verifier(`${nom} : aucun texte coupe`, p.length === 0, JSON.stringify(p.slice(0, 4)));
  const deborde = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  verifier(`${nom} : aucun debordement`, deborde <= 0, `debordement ${deborde} px`);
  if (largeur <= 640) {
    const petits = await page.$$eval("[data-admin-main] a, [data-admin-main] button, [data-admin-main] select, [data-admin-main] input:not([type=hidden]):not([type=checkbox]), [data-admin-main] label.ke-case", (l) =>
      l
        .filter((e) => {
          const s = getComputedStyle(e);
          const r = e.getBoundingClientRect();
          return s.display !== "none" && s.visibility !== "hidden" && r.width > 0 && r.height > 0;
        })
        .map((e) => ({ e, r: e.getBoundingClientRect() }))
        .filter(({ r }) => Math.round(r.height) < 44 || Math.round(r.width) < 44)
        .map(({ e, r }) => `${e.tagName.toLowerCase()} « ${(e.textContent || e.getAttribute("aria-label") || e.getAttribute("type") || "").trim().slice(0, 30)} » ${Math.round(r.width)}x${Math.round(r.height)}`),
    );
    verifier(`${nom} : boutons, liens et cases d'au moins 44 px`, petits.length === 0, petits.slice(0, 6).join(" ; "));
  }
  await page.screenshot({ path: path.join(SORTIE, `${fichier}-${largeur}.png`), fullPage: true });
  verifier(`${nom} : aucune erreur de page`, erreurs.length === 0, erreurs.slice(0, 3).join(" | "));
};

try {
  for (const largeur of [1440, 1024, 393]) {
    // 1. Liste d'envoi : noms fictifs.
    await groupe(`liste a ${largeur} px`, largeur, "envois-clients-liste", async (page, erreurs) => {
      const nom = `liste a ${largeur} px`;
      verifier(`${nom} : vrais noms affiches (fictifs ici)`, (await page.getByText("Client Exemple 2", { exact: true }).count()) === 1);
      verifier(`${nom} : e-mail affiche`, (await page.getByText("exemple2@domaine-test.lu").count()) === 1);
      verifier(`${nom} : lien vers la fiche`, (await page.locator('a[href="/admin/contacts/C-2026-0002"]').count()) === 1);
      verifier(`${nom} : « M'envoyer un test » actif`, await page.getByRole("button", { name: "M'envoyer un test" }).isEnabled());
      await controler(page, erreurs, nom, largeur, "liste");
    });
    // 2. Recherche.
    await groupe(`recherche a ${largeur} px`, largeur, "envois-clients-liste", async (page, erreurs) => {
      const nom = `recherche a ${largeur} px`;
      await page.getByRole("searchbox").fill("exemple3@");
      verifier(`${nom} : un seul contact affiche`, (await page.locator(".ke-dest-ligne").count()) === 1);
      await page.getByRole("searchbox").fill("");
      await page.getByRole("button", { name: /^Refus \(/ }).click();
      verifier(`${nom} : filtre Refus`, (await page.locator(".ke-dest-ligne").count()) === 1);
      await page.getByRole("button", { name: /^Pas client \(/ }).click();
      await controler(page, erreurs, nom, largeur, "recherche");
    });
    // 3. Selection et confirmation « Marquer comme clients ».
    await groupe(`selection a ${largeur} px`, largeur, "envois-clients-liste", async (page, erreurs) => {
      const nom = `selection a ${largeur} px`;
      const refus = page.locator(".ke-dest-ligne").filter({ hasText: "Client Exemple 4" });
      verifier(`${nom} : un refus n'a pas de case a cocher`, (await refus.locator("input[type=checkbox]").count()) === 0);
      await page.getByRole("checkbox", { name: "Choisir Client Exemple 2" }).check();
      await page.getByRole("checkbox", { name: /^Choisir Client Exemple 3/ }).check();
      await page.getByRole("button", { name: /^Marquer comme clients \(transaction conclue avec MAPA Property\)/ }).click();
      verifier(`${nom} : rappel de confirmation`, (await page.getByText("À utiliser seulement pour une vente, un achat ou une location réellement conclus avec MAPA Property.", { exact: false }).count()) === 1);
      await controler(page, erreurs, `${nom} (confirmation)`, largeur, "selection-confirmation");
      await page.getByRole("button", { name: /^Confirmer : 2 contacts/ }).click();
      await page.waitForFunction(() => (window.__appels || []).length > 0);
      const appels = await page.evaluate(() => window.__appels);
      verifier(`${nom} : marquage envoye au serveur pour les 2 contacts choisis`, appels.length === 1 && appels[0].nom === "marquerClientsAction" && JSON.stringify(appels[0].valeur[1]) === JSON.stringify(["c0000000-0000-4000-8000-000000000002", "c0000000-0000-4000-8000-000000000003"]), JSON.stringify(appels));
    });
  }
  // 4. Version d'un contact en un clic.
  await groupe("version", 1440, "envois-clients-liste", async (page) => {
    const l = page.locator(".ke-dest-ligne").filter({ hasText: "Client Exemple 2" });
    await l.getByRole("button", { name: "Général" }).click();
    await page.waitForFunction(() => (window.__appels || []).length > 0);
    const appels = await page.evaluate(() => window.__appels);
    verifier("version : changee en un clic (General vers Personnel)", appels[0]?.nom === "choisirVersionAction" && appels[0].valeur[2] === "personnel", JSON.stringify(appels));
  });
  // 5. Edition d'un modele : deux versions cote a cote.
  for (const largeur of [1440, 1024, 393]) {
    await groupe(`modele a ${largeur} px`, largeur, "envois-clients-modele", async (page, erreurs) => {
      const nom = `modele a ${largeur} px`;
      verifier(`${nom} : versions Personnel et General`, (await page.locator(".ke-version-bloc").count()) === 2);
      verifier(`${nom} : objet Personnel`, (await page.locator('input[value="Joyeux Noël, [prénom] !"]').count()) === 1);
      verifier(`${nom} : « Revenir a la version validee » pour une version modifiee`, (await page.getByRole("button", { name: "Revenir à la version validée" }).count()) >= 1);
      if (largeur === 1440) {
        const [a, b] = await page.locator(".ke-version-bloc").evaluateAll((l) => l.map((e) => e.getBoundingClientRect().top));
        verifier(`${nom} : cote a cote`, Math.abs(a - b) < 2, `${a} ${b}`);
      }
      await controler(page, erreurs, nom, largeur, "modele");
    });
  }
} finally {
  await navigateur.close();
}
const bilan = `${ok} OK, ${ko} echec(s). Captures : scripts/output/envois-clients`;
console.log(`\n${bilan}`);
writeFileSync(path.join(SORTIE, "resultats-essai.txt"), `${lignes.join("\n")}\n\n${bilan}\n`);
process.exit(ko ? 1 : 0);
