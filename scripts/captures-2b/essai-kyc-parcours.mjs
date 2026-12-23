// Refonte KYC, etape 3 (23 dec. 2026) : captures et controles du parcours en
// questions, dans un navigateur invisible, avec les VRAIS composants et des
// donnees FICTIVES (« Client Exemple 1 »). Actions serveur remplacees par des
// doublures : aucun serveur, aucune base, aucun reseau ; seuls des fichiers
// locaux sont ouverts.
//
// A lancer par Julien (le bac a sable de Claude ne peut pas demarrer Chrome) :
//   node scripts/captures-2b/essai-kyc-parcours.mjs
// Sortie : scripts/output/kyc-parcours/ (hors git) : captures PNG a 1440,
// 1024 et 393 px, et resultats-essai.txt.
//
// Controles : aucun texte coupe, aucun debordement, aucune erreur de page,
// boutons et liens d'au moins 44 px sur telephone ; un choix enregistre passe
// tout seul a la suite ; le niveau de risque se calcule en direct ;
// « Aucun de ces signaux » enregistre les 8 a Non en un envoi.
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { coupureMotComposeExcusee, detecterProblemes } from "../controle-visuel/regles.mjs";

const RACINE = process.cwd();
const SORTIE = path.join(RACINE, "scripts/output/kyc-parcours");
const HTML = path.join(SORTIE, "html");
mkdirSync(HTML, { recursive: true });
execFileSync(process.execPath, ["--import", "tsx", "scripts/captures-2b/construire.tsx", "parcours-"], { cwd: RACINE, stdio: "inherit", env: { ...process.env, CAPTURES_DOSSIER: SORTIE } });

// Doublures des actions serveur : memes noms que les vrais fichiers
// « actions.ts », chaque appel est note dans window.__appels et reussit.
const requerir = createRequire(import.meta.url);
const esbuild = createRequire(requerir.resolve("tsx"))("esbuild");
const doublure = (fichier) => {
  const noms = [...readFileSync(fichier, "utf8").matchAll(/export async function (\w+)\s*\(/g)].map((m) => m[1]);
  return `window.__appels = window.__appels || [];
const note = (nom) => async (arg) => {
  const valeur = typeof FormData !== "undefined" && arg instanceof FormData ? Object.fromEntries([...arg.keys()].map((k) => [k, String(arg.get(k))])) : arg;
  window.__appels.push({ nom, valeur });
  await new Promise((f) => setTimeout(f, 30));
  return { ok: true };
};
${noms.map((n) => `export const ${n} = note(${JSON.stringify(n)});`).join("\n")}`;
};
await esbuild.build({
  entryPoints: [path.join(RACINE, "scripts/captures-2b/essai-kyc-parcours-client.tsx")],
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
      // Garde-fou propre a Next.js, sans objet dans cette page d'essai.
      b.onResolve({ filter: /^server-only$/ }, () => ({ path: "server-only", namespace: "vide" }));
      b.onLoad({ filter: /.*/, namespace: "vide" }, () => ({ contents: "", loader: "js" }));
    },
  }],
});
writeFileSync(path.join(HTML, "essai.html"), readFileSync(path.join(HTML, "parcours-question-choix.html"), "utf8").replace("</body>", '<script src="essai.js"></script></body>'));
// « preparer » : page d'essai construite, sans navigateur (verification du bac a sable).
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
const ECRANS = ["parcours-question-choix", "parcours-signaux-eleve", "parcours-attente", "parcours-decision-bloquee", "parcours-recap", "parcours-pays-piece", "parcours-decision-fiche-rouge", "parcours-recap-fiche-rouge"];
const navigateur = await chromium.launch({ headless: true });

/** Ouvre un ecran de la page d'essai ; une panne compte comme un echec, sans arreter la suite. */
const groupe = async (nom, largeur, ecran, fn) => {
  const ctx = await navigateur.newContext({ viewport: { width: largeur, height: largeur <= 640 ? 844 : 900 }, deviceScaleFactor: 1 });
  ctx.setDefaultTimeout(8000);
  const page = await ctx.newPage();
  await page.route("**/*", (r) => (/^(file|data):/.test(r.request().url()) ? r.continue() : r.abort()));
  const erreurs = [];
  page.on("pageerror", (e) => erreurs.push(e.message));
  page.on("console", (m) => {
    if (m.type() === "error") erreurs.push(m.text());
  });
  try {
    await page.goto(`${pathToFileURL(path.join(HTML, "essai.html")).href}#${ecran}`);
    await page.waitForSelector(".pq .pq-titre");
    await page.evaluate(() => document.fonts.ready);
    await fn(page, erreurs);
  } catch (e) {
    verifier(nom, false, String(e?.message ?? e).split("\n")[0]);
  } finally {
    await ctx.close();
  }
};

try {
  // 1. Captures et controles a trois largeurs.
  await Promise.all([1440, 1024, 393].flatMap((largeur) => ECRANS.map((ecran) =>
    groupe(`${ecran} a ${largeur} px`, largeur, ecran, async (page, erreurs) => {
      const nom = `${ecran} a ${largeur} px`;
      const p = await page.evaluate(`(${detecterProblemes.toString()})(${coupureMotComposeExcusee.toString()})`);
      verifier(`${nom} : aucun texte coupe`, p.length === 0, JSON.stringify(p.slice(0, 4)));
      const deborde = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      verifier(`${nom} : aucun debordement`, deborde <= 0, `debordement ${deborde} px`);
      if (largeur <= 640) {
        const petits = await page.$$eval(".pq a, .pq button, .pq select, .pq input:not([type=hidden]), .pq textarea, .pq [role=button]", (l) =>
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
        verifier(`${nom} : boutons et liens d'au moins 44 px`, petits.length === 0, petits.slice(0, 6).join(" ; "));
      }
      await page.screenshot({ path: path.join(SORTIE, `${ecran}-${largeur}.png`), fullPage: true });
      verifier(`${nom} : aucune erreur de page`, erreurs.length === 0, erreurs.slice(0, 3).join(" | "));
    }),
  )));

  // 2. Contenu attendu de chaque ecran.
  await groupe("contenus", 1440, "parcours-signaux-eleve", async (page) => {
    verifier("signaux : niveau Eleve affiche avec un Oui", (await page.locator(".pq-niveau strong").textContent()).trim() === "Élevé");
    verifier("signaux : bouton « Aucun de ces signaux »", (await page.getByRole("button", { name: "Aucun de ces signaux" }).count()) === 1);
  });
  await groupe("attente", 1440, "parcours-attente", async (page) => {
    verifier("attente : « En attente depuis le 22/12/2026 »", (await page.getByText("En attente depuis le 22/12/2026").count()) >= 1);
    verifier("attente : segment E en cuivre (en attente)", (await page.locator('.pq-seg[data-etat="en_attente"]').count()) === 1);
  });
  await groupe("decision", 1440, "parcours-decision-bloquee", async (page) => {
    verifier("decision : bloquee, 3 points manquent", (await page.getByText("La décision est bloquée : 3 points manquent.").count()) === 1);
    verifier("decision : aucun bouton d'enregistrement tant que bloquee", (await page.getByRole("button", { name: "Enregistrer la décision" }).count()) === 0);
  });
  await groupe("recap", 1440, "parcours-recap", async (page) => {
    verifier("recap : zone « Reste à faire »", (await page.getByText(/^Reste à faire \(\d+\)$/).count()) === 1);
    verifier("recap : zone « Fait et enregistré »", (await page.getByText(/^Fait et enregistré \(\d+\)$/).count()) === 1);
    verifier("recap : « Reprendre au premier point manquant »", (await page.getByText("Reprendre au premier point manquant").count()) >= 1);
    verifier("recap : pas de « Valider le dossier » tant qu'il reste a faire", (await page.getByText("Valider le dossier").count()) === 0);
  });
  await groupe("pays", 1440, "parcours-pays-piece", async (page) => {
    verifier("pays : question « Quel pays a délivré la pièce ? »", (await page.getByText("Quel pays a délivré la pièce ?").count()) >= 1);
    verifier("pays : liste fermee avec le Luxembourg", (await page.locator("select option", { hasText: "Luxembourg" }).count()) >= 1);
    verifier("pays : pas de « Je n'ai pas encore l'info »", (await page.getByText("Je n'ai pas encore l'info", { exact: true }).count()) === 0);
  });
  await groupe("fiche rouge", 1440, "parcours-decision-fiche-rouge", async (page) => {
    verifier("fiche rouge : 2 points listes", (await page.locator("[data-fiche-kyc] .pq-ligne").count()) === 2);
    verifier("fiche rouge : un bouton « Régler » par point", (await page.locator("[data-fiche-kyc] a", { hasText: "Régler" }).count()) === 2);
    const liens = await page.locator("[data-fiche-kyc] a").evaluateAll((l) => l.map((a) => a.getAttribute("href")));
    verifier("fiche rouge : vers la question piece et vers l'ecran Documents de la fiche KYC", liens[0]?.endsWith("/parcours/piece") && liens[1] === "/admin/contacts/C-2026-0001/kyc/documents", JSON.stringify(liens));
    verifier("fiche rouge : ni Accepter ni sous conditions", (await page.getByText(/^Accepter/).count()) === 0);
  });
  await groupe("recap rouge", 1440, "parcours-recap-fiche-rouge", async (page) => {
    verifier("recap fiche rouge : pas de « Valider le dossier »", (await page.getByText("Valider le dossier").count()) === 0);
    verifier("recap fiche rouge : « Voir ce qui manque »", (await page.getByText("Voir ce qui manque").count()) >= 1);
  });
  for (const largeur of [1440, 393]) {
    await groupe(`barre ${largeur}`, largeur, "parcours-question-choix", async (page) => {
      const n = await page.locator(".pq-seg").count();
      verifier(`barre a ${largeur} px : 8 segments A a H`, n === 8, `${n}`);
      for (const nom of ["Retour", "Je n'ai pas encore l'info", "Récapitulatif"]) verifier(`a ${largeur} px : « ${nom} » visible`, await page.getByText(nom, { exact: true }).first().isVisible());
    });
  }

  // 3. Comportement : un choix passe tout seul a la suite ; niveau en direct ; « Aucun de ces signaux ».
  await groupe("choix", 1440, "parcours-question-choix", async (page) => {
    await page.getByRole("button", { name: "En personne" }).click();
    await page.waitForFunction(() => window.__routes.length > 0);
    const appels = await page.evaluate(() => window.__appels);
    const routes = await page.evaluate(() => window.__routes);
    verifier("choix : reponse envoyee au serveur", appels.length === 1 && appels[0].nom === "repondreAction" && appels[0].valeur.valeur === "en_personne", JSON.stringify(appels));
    verifier("choix : passe tout seul a la question suivante", routes[0] === "/admin/conformite/dossiers/KYC-2026-0001/parcours/rencontre?apres=1", JSON.stringify(routes));
  });
  await groupe("pas encore", 1440, "parcours-question-choix", async (page) => {
    await page.getByRole("button", { name: "Je n'ai pas encore l'info" }).click();
    await page.waitForFunction(() => window.__routes.length > 0);
    const appels = await page.evaluate(() => window.__appels);
    verifier("« Je n'ai pas encore l'info » : mise en attente envoyee", appels.length === 1 && appels[0].nom === "mettreEnAttenteAction" && appels[0].valeur.question === "rencontre", JSON.stringify(appels));
  });
  await groupe("niveau direct", 1440, "parcours-signaux-eleve", async (page) => {
    const ligne = page.locator(".pq-signal").filter({ hasText: "Paiement par un tiers" });
    await ligne.getByRole("button", { name: "Non" }).click();
    await page.waitForFunction(() => window.__appels.length > 0);
    verifier("signaux : le Oui passe a Non, niveau Faible calcule en direct", (await page.locator(".pq-niveau strong").textContent()).trim() === "Faible");
    const appels = await page.evaluate(() => window.__appels);
    verifier("signaux : un envoi par reponse", appels.length === 1 && appels[0].nom === "enregistrerSignauxAction" && JSON.stringify(appels[0].valeur.signaux) === '{"signal_paiement_tiers":false}', JSON.stringify(appels));
    verifier("signaux : l'ecran reste affiche apres une reponse", (await page.evaluate(() => window.__routes)).every((r) => r === "rafraichir"));
  });
  await groupe("aucun signal", 1440, "parcours-signaux-eleve", async (page) => {
    await page.getByRole("button", { name: "Aucun de ces signaux" }).click();
    await page.waitForFunction(() => window.__appels.length > 0);
    const appels = await page.evaluate(() => window.__appels);
    const s = appels[0]?.valeur?.signaux ?? {};
    verifier("« Aucun de ces signaux » : les 8 a Non en un envoi", appels.length === 1 && Object.keys(s).length === 8 && Object.values(s).every((v) => v === false), JSON.stringify(appels));
  });
} finally {
  await navigateur.close();
}
const bilan = `${ok} OK, ${ko} echec(s). Captures : scripts/output/kyc-parcours`;
console.log(`\n${bilan}`);
writeFileSync(path.join(SORTIE, "resultats-essai.txt"), `${lignes.join("\n")}\n\n${bilan}\n`);
process.exit(ko ? 1 : 0);
