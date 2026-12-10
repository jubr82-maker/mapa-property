// Confort visuel (dec. 2026) : controle de chaque page en navigateur
// invisible (headless) a 1440, 1280, 1024, 768 et 390 px. Regles dans
// scripts/controle-visuel/regles.mjs.
// Rapport : docs/confort-visuel/rapport.md (reunit les derniers resultats de
// chaque mode ; detail par mode dans rapport-<mode>.md et .json).
//
// A lancer par Julien (le bac a sable de Claude ne peut pas demarrer
// Chrome), depuis ~/Projects-Claude/mapa-property-nextjs :
//
//   Site public (site local lance par « pnpm dev -p 3100 » ; sinon
//   CONTROLE_BASE=http://localhost:3000 pour le port par defaut de pnpm dev) :
//     node scripts/controle-visuel/controler.mjs public
//   Back-office reel (pnpm dev lance) :
//     node scripts/controle-visuel/controler.mjs connexion   (une fois :
//       une fenetre s'ouvre, se connecter normalement, attendre le tableau
//       de bord ; la session reste dans le dossier temporaire du Mac)
//     node scripts/controle-visuel/controler.mjs admin
//   Ecrans de l'admin rendus hors ligne avec des donnees fictives :
//     node --import tsx scripts/captures-2b/construire.tsx
//     node scripts/controle-visuel/controler.mjs html docs/chantier2b/captures/html
//   Tout (public + admin) :
//     node scripts/controle-visuel/controler.mjs tout
//
// Options (variables d'environnement) :
//   CONTROLE_BASE=http://localhost:3100   adresse du site local
//   CONTROLE_BIENS=4                      fiches biens controlees par langue
//   CONTROLE_VILLES=4                     pages villes controlees par langue
//   CONTROLE_LARGEURS=1440,390            limiter les largeurs
//   CONTROLE_FILTRE=ventes                ne garder que les adresses qui contiennent ce texte
//   CONTROLE_CAPTURES=1                   capture PNG de chaque page avec probleme
//
// Aucun site externe n'est contacte : toute requete hors du site local
// (ou hors fichier local en mode html) est bloquee.
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { chromium } from "@playwright/test";
import { detecterProblemes } from "./regles.mjs";

const RACINE = process.cwd();
const BASE = (process.env.CONTROLE_BASE ?? "http://localhost:3100").replace(/\/$/, "");
const SESSION = path.join(os.tmpdir(), "mapa-controle-visuel-session.json");
const SORTIE = path.join(RACINE, "docs/confort-visuel");
const LARGEURS = (process.env.CONTROLE_LARGEURS ?? "1440,1280,1024,768,390").split(",").map(Number);
const FILTRE = process.env.CONTROLE_FILTRE ?? "";
const N_BIENS = Number(process.env.CONTROLE_BIENS ?? 4);
const N_VILLES = Number(process.env.CONTROLE_VILLES ?? 4);
const mode = process.argv[2] ?? "public";

// Pages fixes du back-office (sans parametre). Les pages de detail sont
// trouvees en suivant le premier lien de chaque liste.
const ADMIN = [
  "/admin", "/admin/activite", "/admin/affaires", "/admin/affaires/nouvelle", "/admin/analytics", "/admin/arcova", "/admin/blog", "/admin/blog/new",
  "/admin/conformite", "/admin/conformite/alertes", "/admin/conformite/alertes/nouvelle", "/admin/conformite/dossiers", "/admin/conformite/journal", "/admin/conformite/reglages",
  "/admin/connexions", "/admin/contacts", "/admin/contacts/doublons", "/admin/contacts/nouveau", "/admin/contacts/reprise", "/admin/contenu", "/admin/controle-google",
  "/admin/couleurs", "/admin/documents", "/admin/elena-questions", "/admin/estimations", "/admin/estimations/new", "/admin/faq", "/admin/faq/new", "/admin/journal",
  "/admin/journal-securite", "/admin/leads", "/admin/liste-attente", "/admin/mandats", "/admin/offmarket", "/admin/offmarket/new", "/admin/offmarket/requests",
  "/admin/pages-villes", "/admin/performance", "/admin/properties", "/admin/properties/new", "/admin/recherches", "/admin/recherches/new", "/admin/remuneration",
  "/admin/remuneration/reglages", "/admin/reviews", "/admin/reviews/new", "/admin/sante", "/admin/securite", "/admin/settings", "/admin/settings/modeles",
  "/admin/trafic", "/admin/ventes-realisees", "/admin/visiteurs",
];
const ADMIN_LISTES_AVEC_DETAIL = ["/admin/properties", "/admin/leads", "/admin/ventes-realisees", "/admin/mandats", "/admin/estimations", "/admin/offmarket", "/admin/contacts", "/admin/affaires", "/admin/conformite/dossiers", "/admin/reviews", "/admin/blog", "/admin/recherches"];

async function pagesPubliques(page) {
  const reponse = await page.goto(`${BASE}/sitemap.xml`);
  const xml = (await reponse?.text()) ?? "";
  const toutes = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => new URL(m[1]).pathname);
  // Le plan du site local peut etre vide (adresse beta) : pages de base en plus.
  const base = ["/fr", "/en", "/de", "/fr/biens", "/fr/off-market", "/fr/services", "/fr/services/estimer", "/fr/services/capacite-emprunt", "/fr/contact", "/fr/agence-immobiliere-luxembourg", "/fr/qui-sommes-nous", "/fr/blog", "/fr/faq", "/fr/mandats", "/fr/legal/mentions-legales"];
  const uniques = [...new Set([...base, ...toutes])];
  const estBien = (p) => /^\/(fr|en|de)\/biens\/[^/]+$/.test(p);
  const estVille = (p) => /^\/(fr|en|de)\/villes\/[^/]+$/.test(p);
  const parLangue = (liste, n) => ["fr", "en", "de"].flatMap((l) => liste.filter((p) => p.startsWith(`/${l}/`) || p === `/${l}`).slice(0, n));
  const fixes = uniques.filter((p) => !estBien(p) && !estVille(p));
  return [...new Set([...fixes, ...parLangue(uniques.filter(estBien), N_BIENS), ...parLangue(uniques.filter(estVille), N_VILLES)])];
}

async function pagesAdmin(page) {
  const details = [];
  for (const liste of ADMIN_LISTES_AVEC_DETAIL) {
    try {
      await page.goto(`${BASE}${liste}`, { waitUntil: "domcontentloaded" });
      const lien = await page.evaluate((prefixe) => {
        const re = new RegExp(`^${prefixe}/[^/?#]+$`);
        const a = Array.from(document.querySelectorAll("main a[href]")).map((x) => new URL(x.href).pathname).find((h) => re.test(h) && !/\/(new|nouvelle|nouveau|doublons|reprise|requests|reglages|journal|alertes)$/.test(h));
        return a ?? null;
      }, liste);
      if (lien) details.push(lien);
    } catch {
      // liste vide ou erreur : rien a suivre
    }
  }
  return [...ADMIN, ...details];
}

async function controler(navigateur, cibles, avecSession) {
  const resultats = [];
  for (const largeur of LARGEURS) {
    const ctx = await navigateur.newContext({ viewport: { width: largeur, height: 900 }, ...(avecSession ? { storageState: SESSION } : {}) });
    const page = await ctx.newPage();
    await page.route("**/*", (r) => {
      const u = r.request().url();
      return u.startsWith(BASE) || u.startsWith("file:") || u.startsWith("data:") || u.startsWith("blob:") ? r.continue() : r.abort();
    });
    for (const cible of cibles) {
      const url = cible.startsWith("file:") ? cible : `${BASE}${cible}`;
      try {
        const rep = await page.goto(url, { waitUntil: "networkidle", timeout: 60000 });
        // Session expiree : l'admin renvoie vers la connexion, qui ne doit
        // pas compter comme une page sans probleme.
        const arrivee = new URL(page.url());
        if (avecSession && /^\/admin\/(login|mfa)/.test(arrivee.pathname) && !/^\/admin\/(login|mfa)/.test(cible)) {
          resultats.push({ cible, largeur, erreur: "renvoye vers la connexion (session expiree : relancer le mode connexion)", problemes: [] });
          process.stdout.write("x");
          continue;
        }
        if (rep && rep.status() >= 400) {
          resultats.push({ cible, largeur, erreur: `HTTP ${rep.status()}`, problemes: [] });
          continue;
        }
        await page.evaluate(() => document.fonts.ready);
        const problemes = await page.evaluate(detecterProblemes);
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
  if (mode === "connexion") {
    const nav = await chromium.launch({ headless: false });
    const ctx = await nav.newContext();
    const page = await ctx.newPage();
    await page.goto(`${BASE}/admin/login`);
    await page.waitForURL((u) => u.pathname === "/admin", { timeout: 10 * 60 * 1000 });
    await ctx.storageState({ path: SESSION });
    await nav.close();
    console.log("Session gardee. Lancer : node scripts/controle-visuel/controler.mjs admin");
    return;
  }
  const navigateur = await chromium.launch({ headless: true });
  const morceaux = [];
  const bruts = [];
  let total = 0;
  let nonControlees = 0;
  try {
    const page = await navigateur.newPage();
    if (mode === "public" || mode === "tout") {
      const cibles = (await pagesPubliques(page)).filter((c) => c.includes(FILTRE));
      console.log(`Site public : ${cibles.length} pages`);
      const res = await controler(navigateur, cibles, false);
      bruts.push(...res);
      const r = rapport(res, "site public");
      morceaux.push(r.texte);
      total += r.total;
      nonControlees += r.erreurs;
    }
    const sansSession = !existsSync(SESSION);
    if (mode === "admin" && sansSession) throw new Error("Pas de session admin : lancer d'abord le mode connexion.");
    if (mode === "tout" && sansSession) console.log("Pas de session admin : back-office controle sur les ecrans hors ligne (donnees fictives).");
    if (mode === "admin" || (mode === "tout" && !sansSession)) {
      const ctx = await navigateur.newContext({ storageState: SESSION });
      const cibles = (await pagesAdmin(await ctx.newPage())).filter((c) => c.includes(FILTRE));
      await ctx.close();
      console.log(`Back-office : ${cibles.length} pages`);
      const res = await controler(navigateur, cibles, true);
      bruts.push(...res);
      const r = rapport(res, "back-office (vraies donnees)");
      morceaux.push(r.texte);
      total += r.total;
      nonControlees += r.erreurs;
    }
    if (mode === "html" || (mode === "tout" && !existsSync(SESSION))) {
      const dossier = path.resolve(process.argv[3] ?? "docs/chantier2b/captures/html");
      const cibles = readdirSync(dossier).filter((f) => f.endsWith(".html") && f.includes(FILTRE)).sort().map((f) => pathToFileURL(path.join(dossier, f)).href);
      console.log(`Ecrans hors ligne : ${cibles.length}`);
      const res = await controler(navigateur, cibles, false);
      bruts.push(...res);
      const r = rapport(res, `ecrans hors ligne (${path.relative(RACINE, dossier)})`);
      morceaux.push(r.texte);
      total += r.total;
      nonControlees += r.erreurs;
    }
  } finally {
    await navigateur.close();
  }
  // Un fichier par mode (rapport-public.md, rapport-admin.md,
  // rapport-hors-ligne.md, rapport-tout.md), puis un seul rapport.md qui
  // reunit les derniers resultats de chaque mode.
  const nom = `rapport-${mode === "html" ? "hors-ligne" : mode}.md`;
  writeFileSync(path.join(SORTIE, nom), morceaux.join("\n\n---\n\n") + "\n");
  writeFileSync(path.join(SORTIE, nom.replace(/\.md$/, ".json")), JSON.stringify(bruts, null, 2) + "\n");
  const parties = (mode === "tout" ? ["rapport-tout.md"] : ["rapport-public.md", "rapport-admin.md", "rapport-hors-ligne.md"]).filter((f) => existsSync(path.join(SORTIE, f)));
  const entete = `# Controle visuel : rapport\n\nReunit : ${parties.join(", ")}. Detail et JSON dans les fichiers du meme nom.\n\n---\n\n`;
  writeFileSync(path.join(SORTIE, "rapport.md"), entete + parties.map((f) => readFileSync(path.join(SORTIE, f), "utf8")).join("\n\n---\n\n"));
  console.log(`${total} probleme(s), ${nonControlees} page(s) non controlee(s). Rapport : docs/confort-visuel/rapport.md (et ${nom})`);
  // Une page non controlee (erreur, session expiree) empeche aussi de conclure a zero.
  if (total || nonControlees) process.exitCode = 1;
}

await main();
