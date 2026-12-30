// Suite de securite permanente (audit oct. 2026). Une commande :
//
//   pnpm test:security
//   (= node --import tsx scripts/security/test-security.ts)
//
// Pre-requis : un build de production (npx next build --webpack) pour les
// controles du bundle client et les requetes en memoire. Aucune ecriture en
// base : les seules requetes envoyees sont anonymes (ou avec un faux secret)
// vers des routes qui refusent AVANT toute lecture ou ecriture, ce que la
// partie statique verifie d'abord. Une route non prouvee n'est pas appelee.
//
// Depuis le 28 dec. 2026 (H13), en trois morceaux :
//   - controles-statiques.ts : tout ce qui ne demande ni cle, ni reseau, ni
//     build (sections A a R). Le meme code est essaye sans cle par
//     scripts/test-securite-statique.mts ;
//   - moteur.ts : une partie qui plante compte comme un echec, les autres
//     continuent, le resume sort toujours ;
//   - cles-comparees.ts : le fichier de cles de Julien, donne par
//     MAPA_FICHIER_CLES, sinon $HOME/Coffre-MAPA/mapa.env. Aucune valeur n'est
//     jamais affichee, seulement le nom de la variable et le fichier ;
//   - ce fichier : la comparaison des cles, le build, les vraies requetes.
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { creerMoteur } from "./moteur";
import { AUCUNE_VALEUR, chargerCles, fichierAffichable, nomsTrouves } from "./cles-comparees";
import { methodesExportees, PAGES_CONNEXION } from "./gardes.mjs";

const ROOT = path.resolve(__dirname, "../..");
const read = (p: string) => fs.readFileSync(path.join(ROOT, p), "utf8");
const m = creerMoteur();
const { check, partie } = m;
type Statique = typeof import("./controles-statiques");

const hasBuild = fs.existsSync(path.join(ROOT, ".next/BUILD_ID"));

/** Parties qui lisent le fichier de cles ou le build. */
async function partiesDuBuild(s: Statique) {
  // Fichier de Julien : MAPA_FICHIER_CLES, sinon le coffre (cles-comparees.ts).
  // Seuls des noms de variables et de fichiers sortent, jamais une valeur.
  const { secrets: envSecrets, nonComparees, probleme } = chargerCles();
  if (nonComparees.length) console.log(`Cles NON comparees en entier (valeur de moins de 12 caracteres, ou sur plusieurs lignes sans guillemets) : ${nonComparees.join(", ")}`);
  let depotLu = false;
  let valeursTrouvees = 0;
  await partie("G. Secrets dans le depot (fichier de cles)", () => {
    check("valeurs du fichier de cles comparees au depot et au build", probleme === null, probleme ?? undefined);
    const hits: string[] = [];
    const lus = s.textesSuivis(execFileSync("git", ["ls-files", "-z"], { cwd: ROOT }).toString().split("\0").filter(Boolean), (f, text) => {
      for (const nom of nomsTrouves(envSecrets, `${f}\n${text}`)) hits.push(`${fichierAffichable(envSecrets, f)} : valeur de ${nom}`);
    });
    depotLu = lus > 1000;
    valeursTrouvees += hits.length;
    check("aucune valeur du fichier de cles dans les fichiers suivis", depotLu && hits.length === 0, `${lus} fichiers lus ; ${hits.join(" ; ")}`);
  });

  await partie("H. Build client", () => {
    check("build de production present (npx next build --webpack)", hasBuild, "lancer le build avant la suite");
    if (!hasBuild) return;
    const clientFiles = [
      ...s.walk(".next/static", (p) => /\.(js|css|json|html|txt)$/.test(p)),
      ...s.walk(".next/server/app", (p) => /\.(html|rsc|body|meta)$/.test(p)),
    ];
    check("fichiers servis au navigateur trouves", clientFiles.length > 0);
    const hits: string[] = [];
    for (const chemin of clientFiles) {
      const text = read(chemin);
      const f = fichierAffichable(envSecrets, chemin);
      for (const nom of nomsTrouves(envSecrets, `${chemin}\n${text}`)) hits.push(`${f} : valeur de ${nom}`);
      for (const role of s.jwtRoles(text)) if (role !== "anon") hits.push(`${f} : JWT role=${role}`);
      for (const [label, re] of s.SECRET_PATTERNS) if (re.test(text)) hits.push(`${f} : ${label}`);
    }
    check(`aucune cle serveur dans ${clientFiles.length} fichiers servis au navigateur`, hits.length === 0, hits.slice(0, 10).join(" ; "));
    // Dit seulement quand tout a vraiment ete compare.
    valeursTrouvees += hits.length;
    if (probleme === null && nonComparees.length === 0 && depotLu && clientFiles.length > 0 && valeursTrouvees === 0) console.log(`Cles : ${AUCUNE_VALEUR}`);
  });

  if (!hasBuild) return;
  await partie("M. Coordonnees dans le HTML prerendu", () => {
    const htmlFiles = s.walk(".next/server/app", (x) => /\.(html|rsc)$/.test(x) && !/[\\/]admin[\\/]|[\\/]admin\.(html|rsc)$/.test(x));
    const hits = htmlFiles.flatMap((f) => s.coordonneesRefusees(f, read(f)).map((l) => `${fichierAffichable(envSecrets, f)} : ${l}`));
    check(`HTML prerendu : aucune coordonnee en clair (${htmlFiles.length} fichiers)`, htmlFiles.length > 0 && hits.length === 0, hits.slice(0, 10).join(" ; "));
  });
  await partie("P. Feuille de l'admin hors du site public", () => {
    // Feuilles CSS : .next/static/css (webpack) ou .next/static/chunks
    // (Turbopack, build par defaut de Next 16).
    const adminCss = [".next/static/css", ".next/static/chunks"]
      .flatMap((d) => s.walk(d, (x) => x.endsWith(".css")))
      // Feuilles de l admin reconnues a leurs selecteurs propres (la feuille
      // publique cite seulement body:not([data-admin]) pour s exclure).
      .filter((f) => s.SELECTEURS_ADMIN.test(read(f)))
      .map((f) => path.basename(f));
    const publicHtml = s.walk(".next/server/app", (x) => x.endsWith(".html") && !/[\\/]admin([\\/.]|$)/.test(x));
    const leaks = publicHtml.filter((f) => adminCss.some((c) => read(f).includes(c)));
    check(`site public : feuille mobile de l'admin absente de ${publicHtml.length} pages`, adminCss.length > 0 && publicHtml.length > 0 && leaks.length === 0, `${adminCss.length} feuille(s) de l'admin ; ${leaks.slice(0, 5).join(", ")}`);
  });
  await partie("Q. Accueil compile", () => {
    const accueil = fs.existsSync(path.join(ROOT, ".next/server/app/fr.html"));
    check("accueil compile trouve", accueil, "page d'accueil absente du build : ses controles n'ont pas eu lieu");
    if (!accueil) return;
    const home = read(".next/server/app/fr.html");
    const preloads = (home.match(/<link rel="preload" as="image"/g) ?? []).length;
    check("accueil : une seule image prechargee (image principale)", preloads === 1 && /mapa-showcase-poster/.test(home.match(/<link rel="preload" as="image"[^>]*>/)?.[0] ?? ""), `${preloads} images prechargees`);
    check("accueil : aucun message de l'admin dans le HTML", !/"admin_[a-z]+":/.test(home));
    check("accueil : banniere cookies presente dans le HTML servi", /data-consent-banner/.test(home));
  });
}

// ===========================================================================
// I. Requetes reelles en memoire (build de production)
// ===========================================================================
const DEMARRAGE_MS = 120_000;
async function runtime(s: Statique) {
  // Sans reseau (scripts/test-tout.mjs) : cette partie demarre le site compile
  // dans un autre processus, qui peut appeler la base. Elle se lance seule,
  // apres une compilation : node --import tsx scripts/security/test-security.ts
  if (process.env.TESTS_SANS_RESEAU === "1" || !hasBuild) {
    await partie("I. Requetes en memoire", () => check("requetes en memoire", false, hasBuild ? "NON lancees (TESTS_SANS_RESEAU) : lancer pnpm test:security seul, apres une compilation" : "build absent"));
    return;
  }
  type Serveur = Awaited<ReturnType<typeof import("../../tests/seo/server-client").startServerProcess>>;
  let demarre: Serveur | null = null;
  await partie("I. Requetes en memoire", async () => {
    const { startServerProcess } = await import("../../tests/seo/server-client");
    let minuterie: ReturnType<typeof setTimeout> | undefined;
    try {
      demarre = await Promise.race([
        startServerProcess(),
        new Promise<never>((_, non) => (minuterie = setTimeout(() => non(new Error(`site compile pas pret apres ${DEMARRAGE_MS / 1000} secondes`)), DEMARRAGE_MS))),
      ]);
    } finally {
      clearTimeout(minuterie);
    }
    check("site compile demarre", demarre !== null);
  });
  const server = demarre as Serveur | null;
  if (!server) return;
  const fill = (route: string) =>
    route
      .replace(/^app/, "")
      .replace(/\/(?:route\.ts|page\.tsx)$/, "")
      .replace(/\[\.\.\.[^\]]+\]/g, "test")
      .replace(/\[[^\]]+\]/g, "00000000-0000-0000-0000-000000000000");
  // Securite de la suite elle-meme : aucune requete vers une route dont la
  // garde n'est pas PROUVEE par la partie statique (sinon, avec un acces
  // reseau, une requete anonyme pourrait agir sur la production). Une partie
  // statique interrompue ne prouve rien : aucun echec note ne suffit pas.
  const prouvees = (f: string) => {
    const lignes = m.resultats.filter((r) => r.name.startsWith(`${f} `));
    return lignes.length > 0 && lignes.every((r) => r.ok);
  };
  try {
    await partie("I. Requetes : routes de l'admin", async () => {
      for (const f of s.routesAdmin()) {
        if (!prouvees(f)) {
          check(`${f} : requete non envoyee (garde statique en echec)`, false);
          continue;
        }
        for (const { nom: method } of methodesExportees(read(f)).methodes) {
          const url = fill(f);
          const r = await server.request(url, { method, body: method === "GET" ? undefined : "{}" });
          check(`${method} ${url} anonyme : refuse`, r.status === 401 || r.status === 403, `statut ${r.status}`);
        }
      }
    });
    await partie("I. Requetes : taches planifiees", async () => {
      for (const f of s.routesPlanifiees()) {
        if (!prouvees(f)) {
          check(`${f} : requete non envoyee (secret statique en echec)`, false);
          continue;
        }
        const url = fill(f);
        // Chaque methode exportee par la route (GET pour Vercel, POST pour les
        // rappels d'alertes appeles par Supabase) : une methode absente
        // repondrait 405 sans prouver la garde.
        for (const { nom: method } of methodesExportees(read(f)).methodes) {
          const body = method === "GET" ? undefined : "{}";
          const a = await server.request(url, { method, body });
          check(`${method} ${url} sans secret : 401`, a.status === 401, `statut ${a.status}`);
          const b = await server.request(url, { method, body, headers: { authorization: "Bearer undefined" } });
          check(`${method} ${url} avec 'Bearer undefined' : 401`, b.status === 401, `statut ${b.status}`);
          const c = await server.request(url, { method, body, headers: { authorization: "Bearer faux-secret-0123456789abcdef0123456789" } });
          check(`${method} ${url} avec un faux secret : 401`, c.status === 401, `statut ${c.status}`);
        }
      }
    });
    await partie("I. Requetes : pages de l'admin", async () => {
      // C5 : toutes les pages de l'admin, plus une liste de huit ecrite a la main.
      const pagesAdmin = s.walk("app/admin", (p) => /[\\/]page\.tsx$/.test(p)).filter((f) => !Object.hasOwn(PAGES_CONNEXION, f)).sort();
      check("pages de l'admin trouvees", pagesAdmin.length > 100, `${pagesAdmin.length} trouvees`);
      for (const p of pagesAdmin.map(fill)) {
        const r = await server.request(p);
        const loc = r.headers["location"] ?? "";
        check(`${p} anonyme : redirection vers la connexion`, r.status >= 300 && r.status < 400 && /\/admin\/login/.test(loc), `statut ${r.status} location ${loc}`);
        check(`${p} : jamais en cache, jamais indexe`, /no-store/.test(r.headers["cache-control"] ?? "") && /noindex/.test(r.headers["x-robots-tag"] ?? ""));
      }
    });
    await partie("I. Requetes : pages publiques", async () => {
      // Pages publiques servies : aucune coordonnee en clair dans le HTML.
      let verified = 0;
      const unverified: string[] = [];
      for (const p of ["/fr", "/en", "/de", "/fr/contact", "/fr/qui-sommes-nous", "/fr/biens", "/fr/off-market", "/fr/legal/mentions-legales", "/fr/legal/cgv", "/fr/legal/rgpd", "/fr/services/vendre", "/fr/services/estimer", "/fr/services/simulateurs/financement", "/fr/liste-attente", "/fr/biens/86388715"]) {
        const r = await server.request(p);
        // 598/599 : page non rendue (delai depasse sans acces a la base,
        // ex. bac a sable hors reseau) : non verifiee, jamais comptee OK.
        if (r.status >= 590) {
          unverified.push(`${p} (${r.status})`);
          continue;
        }
        const hits = s.coordonneesRefusees(p, r.body ?? "");
        check(`${p} : aucune coordonnee en clair dans le HTML (statut ${r.status})`, hits.length === 0, hits.join(", "));
        verified++;
      }
      check(`pages publiques verifiees : ${verified}`, verified >= 10 && unverified.length === 0, `non rendues, donc NON verifiees : ${unverified.join(", ")}`);
    });
    await partie("I. Requetes : en-tetes servis", async () => {
      const h = await server.request("/api/health");
      for (const name of s.REQUIRED_HEADERS) {
        check(`en-tete servi : ${name}`, Boolean(h.headers[name.toLowerCase()]), `absent de /api/health (statut ${h.status})`);
      }
      check("en-tete servi : CSP frame-ancestors", /frame-ancestors/.test(h.headers["content-security-policy"] ?? ""));
    });
  } finally {
    await server.close();
  }
}

// ---------------------------------------------------------------------------
// Fin : le resume sort toujours, meme apres une erreur hors de toute partie ou
// une attente qui ne finit jamais (Node sortirait alors sans rien dire, code 0).
// ---------------------------------------------------------------------------
let termine = false;
function terminer(): void {
  if (termine) return;
  termine = true;
  process.exitCode = m.resumer((l) => console.log(l), process.env.SECURITY_VERBOSE === "1");
}
const imprevu = (e: unknown) => {
  check("erreur hors de toute partie", false, e instanceof Error ? e.message : String(e));
  terminer();
  process.exit(1);
};
process.on("uncaughtException", imprevu);
process.on("unhandledRejection", imprevu);
process.on("exit", () => {
  if (termine) return;
  check("suite arretee avant la fin", false, "une attente n'a jamais fini");
  terminer();
});

async function main() {
  // Charge ici, pas en tete : un import casse est un echec nomme, pas un arret.
  const charge: { s?: Statique } = {};
  await partie("Chargement des controles", async () => {
    charge.s = await import("./controles-statiques");
    check("controles statiques charges", typeof charge.s.controlesStatiques === "function");
  });
  if (!charge.s) return;
  await charge.s.controlesStatiques(m);
  await partiesDuBuild(charge.s);
  await runtime(charge.s);
}

main()
  .catch((e) => check("suite interrompue", false, e instanceof Error ? e.message : String(e)))
  .finally(() => {
    terminer();
    process.exit(process.exitCode ?? 1);
  });
