// Confort visuel (dec. 2026) : controle de chaque page en navigateur
// invisible (headless) a 1600, 1440, 1366, 1280, 1024, 768, 390, 360 et
// 320 px (1366 et 1600 : paliers du menu du haut ; 360 et 320 : petits
// telephones, formulaires). Regles dans
// scripts/controle-visuel/regles.mjs.
// Rapport : docs/confort-visuel/rapport.md (reunit les derniers resultats de
// chaque mode ; detail par mode dans rapport-<mode>.md et .json).
//
// REGLE (10 dec. 2026) : cet outil ne touche JAMAIS a l'admin reel (vraies
// donnees clients), meme en local, meme en lecture : aucune connexion,
// aucune session, aucune page /admin du site. Il controle le site public
// et les ecrans de l'admin rendus hors ligne avec des donnees fictives.
// Toute requete vers /admin ou /api/admin est bloquee. Garde-fou :
// scripts/test-regle-admin.mts.
//
// A lancer par Julien (le bac a sable de Claude ne peut pas demarrer
// Chrome), depuis ~/Projects-Claude/mapa-property-nextjs :
//
//   Site public (site local lance par « pnpm dev -p 3100 » ; sinon
//   CONTROLE_BASE=http://localhost:3000 pour le port par defaut de pnpm dev) :
//     node scripts/controle-visuel/controler.mjs public
//   Ecrans de l'admin rendus hors ligne avec des donnees fictives :
//     node --import tsx scripts/captures-2b/construire.tsx
//     node scripts/controle-visuel/controler.mjs html docs/chantier2b/captures/html
//   Tout (site public + ecrans hors ligne, rien d'autre) :
//     node scripts/controle-visuel/controler.mjs tout
//
// Options (variables d'environnement) :
//   CONTROLE_BASE=http://localhost:3100   adresse du site local
//   CONTROLE_BIENS=4                      fiches biens controlees par langue
//   CONTROLE_VILLES=4                     pages villes controlees par langue
//   CONTROLE_LARGEURS=1440,390            limiter les largeurs
//   CONTROLE_FILTRE=biens                 ne garder que les adresses qui contiennent ce texte
//   CONTROLE_CAPTURES=1                   capture PNG de chaque page avec probleme
//
// Aucun site externe n'est contacte : toute requete hors du site local
// (ou hors fichier local en mode html) est bloquee.
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { chromium } from "@playwright/test";
import { coupureMotComposeExcusee, detecterProblemes } from "./regles.mjs";

const RACINE = process.cwd();
const BASE = (process.env.CONTROLE_BASE ?? "http://localhost:3100").replace(/\/$/, "");
const SORTIE = path.join(RACINE, "docs/confort-visuel");
const LARGEURS = (process.env.CONTROLE_LARGEURS ?? "1600,1440,1366,1280,1024,768,390,360,320").split(",").map(Number);
const FILTRE = process.env.CONTROLE_FILTRE ?? "";
const N_BIENS = Number(process.env.CONTROLE_BIENS ?? 4);
const N_VILLES = Number(process.env.CONTROLE_VILLES ?? 4);
const MODES = ["public", "html", "tout"];
const mode = process.argv[2] ?? "public";
if (!MODES.includes(mode)) {
  console.error(`Mode inconnu : ${mode}. Modes : ${MODES.join(", ")}.`);
  process.exit(2);
}

// Partie admin du site : jamais ouverte (regle du 10 dec. 2026).
const estAdmin = (u) => {
  try {
    return /^\/(api\/)?admin(\/|$)/.test(new URL(u).pathname);
  } catch {
    return false;
  }
};

async function pagesPubliques(page) {
  const reponse = await page.goto(`${BASE}/sitemap.xml`);
  const xml = (await reponse?.text()) ?? "";
  const toutes = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => new URL(m[1]).pathname);
  // Le plan du site local peut etre vide (adresse beta) : pages de base en plus.
  const base = ["/fr", "/en", "/de", "/fr/biens", "/en/biens", "/de/biens", "/fr/off-market", "/fr/services", "/fr/services/estimer", "/fr/services/capacite-emprunt", "/fr/contact", "/en/contact", "/de/contact", "/fr/agence-immobiliere-luxembourg", "/fr/qui-sommes-nous", "/fr/blog", "/fr/faq", "/fr/mandats/recherche", "/fr/legal/mentions-legales"];
  const uniques = [...new Set([...base, ...toutes])].filter((p) => !estAdmin(`${BASE}${p}`));
  const estBien = (p) => /^\/(fr|en|de)\/biens\/[^/]+$/.test(p);
  const estVille = (p) => /^\/(fr|en|de)\/villes\/[^/]+$/.test(p);
  const parLangue = (liste, n) => ["fr", "en", "de"].flatMap((l) => liste.filter((p) => p.startsWith(`/${l}/`) || p === `/${l}`).slice(0, n));
  const fixes = uniques.filter((p) => !estBien(p) && !estVille(p));
  return [...new Set([...fixes, ...parLangue(uniques.filter(estBien), N_BIENS), ...parLangue(uniques.filter(estVille), N_VILLES)])];
}

async function controler(navigateur, cibles) {
  const resultats = [];
  for (const largeur of LARGEURS) {
    const ctx = await navigateur.newContext({ viewport: { width: largeur, height: 900 } });
    const page = await ctx.newPage();
    await page.route("**/*", (r) => {
      const u = r.request().url();
      if (estAdmin(u)) return r.abort();
      return u.startsWith(BASE) || u.startsWith("file:") || u.startsWith("data:") || u.startsWith("blob:") ? r.continue() : r.abort();
    });
    for (const cible of cibles) {
      const url = cible.startsWith("file:") ? cible : `${BASE}${cible}`;
      try {
        const rep = await page.goto(url, { waitUntil: "networkidle", timeout: 60000 });
        if (rep && rep.status() >= 400) {
          resultats.push({ cible, largeur, erreur: `HTTP ${rep.status()}`, problemes: [] });
          continue;
        }
        await page.evaluate(() => document.fonts.ready);
        const problemes = await page.evaluate(`(${detecterProblemes.toString()})(${coupureMotComposeExcusee.toString()})`);
        resultats.push({ cible, largeur, problemes });
        if (problemes.length && process.env.CONTROLE_CAPTURES === "1") {
          mkdirSync(path.join(SORTIE, "problemes"), { recursive: true });
          const nom = `${cible.replace(/^file:.*\//, "").replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "") || "accueil"}-${largeur}.png`;
          await page.screenshot({ path: path.join(SORTIE, "problemes", nom), fullPage: true });
        }
        process.stdout.write(`${problemes.length ? "!" : "."}`);
      } catch (err) {
        resultats.push({ cible, largeur, erreur: err instanceof Error ? err.message.split("\n")[0] : String(err), problemes: [] });
        process.stdout.write("x");
      }
    }
    await ctx.close();
  }
  process.stdout.write("\n");
  return resultats;
}

function rapport(resultats, titre) {
  const total = resultats.reduce((n, r) => n + r.problemes.length, 0);
  const parType = {};
  for (const r of resultats) for (const p of r.problemes) parType[p.type] = (parType[p.type] ?? 0) + 1;
  const erreurs = resultats.filter((r) => r.erreur);
  const lignes = [
    `# Controle visuel : ${titre}`,
    "",
    `Date : ${new Date().toISOString().slice(0, 16).replace("T", " ")}. Largeurs : ${LARGEURS.join(", ")} px. Pages : ${new Set(resultats.map((r) => r.cible)).size}.`,
    "",
    `**Problemes : ${total}**${total ? "" : " (aucun)"}${erreurs.length ? ` ; **pages non controlees : ${erreurs.length}** (le zero ne vaut pas pour elles)` : ""}`,
    "",
    ...Object.entries(parType).map(([t, n]) => `- ${t} : ${n}`),
    "",
  ];
  if (erreurs.length) {
    lignes.push("## Pages non controlees", "");
    for (const r of erreurs) lignes.push(`- ${r.cible} a ${r.largeur} px : ${r.erreur}`);
    lignes.push("");
  }
  const avec = resultats.filter((r) => r.problemes.length);
  if (avec.length) {
    lignes.push("## Detail", "");
    for (const r of avec) {
      lignes.push(`### ${r.cible} a ${r.largeur} px`, "");
      for (const p of r.problemes) lignes.push(`- **${p.type}** : ${p.detail} ; \`${p.element}\`${p.texte ? ` ; « ${p.texte} »` : ""}`);
      lignes.push("");
    }
  }
  return { texte: lignes.join("\n"), total, erreurs: erreurs.length };
}

async function main() {
  mkdirSync(SORTIE, { recursive: true });
  const navigateur = await chromium.launch({ headless: true });
  const morceaux = [];
  const bruts = [];
  let total = 0;
  let nonControlees = 0;
  const ajouter = (res, titre) => {
    bruts.push(...res);
    const r = rapport(res, titre);
    morceaux.push(r.texte);
    total += r.total;
    nonControlees += r.erreurs;
  };
  try {
    if (mode === "public" || mode === "tout") {
      const page = await navigateur.newPage();
      const cibles = (await pagesPubliques(page)).filter((c) => c.includes(FILTRE));
      await page.close();
      console.log(`Site public : ${cibles.length} pages`);
      ajouter(await controler(navigateur, cibles), "site public");
    }
    if (mode === "html" || mode === "tout") {
      const dossier = path.resolve(process.argv[3] ?? "docs/chantier2b/captures/html");
      const cibles = readdirSync(dossier).filter((f) => f.endsWith(".html") && f.includes(FILTRE)).sort().map((f) => pathToFileURL(path.join(dossier, f)).href);
      console.log(`Ecrans hors ligne (donnees fictives) : ${cibles.length}`);
      ajouter(await controler(navigateur, cibles), `ecrans hors ligne, donnees fictives (${path.relative(RACINE, dossier)})`);
    }
  } finally {
    await navigateur.close();
  }
  // Un fichier par mode (rapport-public.md, rapport-hors-ligne.md,
  // rapport-tout.md), puis un seul rapport.md qui reunit les derniers
  // resultats de chaque mode.
  const nom = `rapport-${mode === "html" ? "hors-ligne" : mode}.md`;
  writeFileSync(path.join(SORTIE, nom), morceaux.join("\n\n---\n\n") + "\n");
  writeFileSync(path.join(SORTIE, nom.replace(/\.md$/, ".json")), JSON.stringify(bruts, null, 2) + "\n");
  const parties = (mode === "tout" ? ["rapport-tout.md"] : ["rapport-public.md", "rapport-hors-ligne.md"]).filter((f) => existsSync(path.join(SORTIE, f)));
  const entete = `# Controle visuel : rapport\n\nReunit : ${parties.join(", ")}. Detail et JSON dans les fichiers du meme nom.\n\n---\n\n`;
  writeFileSync(path.join(SORTIE, "rapport.md"), entete + parties.map((f) => readFileSync(path.join(SORTIE, f), "utf8")).join("\n\n---\n\n"));
  console.log(`${total} probleme(s), ${nonControlees} page(s) non controlee(s). Rapport : docs/confort-visuel/rapport.md (et ${nom})`);
  // Une page non controlee (erreur, 404) empeche aussi de conclure a zero.
  if (total || nonControlees) process.exitCode = 1;
}

await main();
