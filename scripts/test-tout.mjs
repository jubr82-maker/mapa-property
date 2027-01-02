// Lance tous les tests du projet qui tournent sans reseau, sans serveur et sans
// fichier de cles, l'un apres l'autre, et affiche un resume (etape 1, dec.
// 2026). Le reseau est coupe dans chaque test (scripts/test-helpers/no-network.mjs).
// Audit du 28 dec. 2026 (D6, H14) : les scripts reserves a Julien ne sont plus
// jamais lances ici ; ils sont affiches un par un avec la raison. Un test qui
// ouvrirait un fichier de cles, meme par un import, fait echouer. Un nombre
// minimal de tests est exige : une recherche ratee ne passe plus pour un succes.
// Preuve : scripts/test-audit-6-tout.mts.
// Lancement (Julien) : node scripts/test-tout.mjs   (ou avec un mot du nom : node scripts/test-tout.mjs etape1)
// En plusieurs lots lances en meme temps : pnpm test:tout --lot=1/4, puis 2/4, 3/4 et 4/4.
import { spawnSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { pathToFileURL } from "node:url";

const RACINE = join(import.meta.dirname, "..");
/** Jamais lances d'ici : chacun se lance seul, par Julien. */
export const RESERVES = {
  "scripts/security/test-security.ts": "lit le fichier de cles, demande une compilation et demarre le site : pnpm test:security",
  "scripts/test-fuites.mjs": "vise le vrai site et la vraie base",
  "scripts/test-etape1-documents.mts": "lance par Julien, sur sa consigne",
  "scripts/securite/test-attaque-exterieure.mjs": "vise la vraie base",
  "scripts/seo/test-rendu-build.mjs": "demande une compilation et un serveur",
};
/** Modules qui ne lisent les cles que lances a la main (dans main), jamais a l'import. */
export const CLES_DANS_MAIN = ["scripts/restore-backup.mjs", "scripts/restauration/verifier-sauvegarde.mjs", "scripts/restauration/rejouer-effacements.mts"];
/** Tests qui citent des commandes interdites comme exemples, en texte, sans jamais les executer. */
export const EXEMPLES_EN_TEXTE = ["scripts/test-garde-ia.mts"];
/**
 * Texte exact permis, une fois. test-serveur-protege charge un FAUX fichier, ecrit
 * dans un dossier temporaire ; test-regle-admin retire ce nom du texte des scripts
 * qu'il relit. Tout autre appel des memes tests reste refuse.
 */
export const FAUX_FICHIER = {
  "scripts/test-serveur-protege.mts": "nextEnv.loadEnvConfig" + "(faux, false, ",
  "scripts/test-regle-admin.mts": '.replaceAll("aucun .env' + '.local", "")',
};
/** Sous ce nombre, la recherche des tests est cassee. A monter avec le projet. */
export const MINIMUM = 250;
/** Temps laisse a chaque test : certains (estimation, tous les cas) durent plusieurs minutes. */
export const DELAI_MS = 10 * 60_000;

/** Tous les test-*.(mts|mjs|ts) de scripts/, sauf les outils et ce fichier. */
export function trouverTests(racine = RACINE) {
  const out = [];
  const walk = (dir) => {
    for (const e of readdirSync(join(racine, dir))) {
      const p = `${dir}/${e}`;
      if (statSync(join(racine, p)).isDirectory()) {
        if (!/test-helpers|stubs|node_modules/.test(p)) walk(p);
      } else if (/^test-.*\.(mts|mjs|ts)$/.test(e) && p !== "scripts/test-tout.mjs") out.push(p);
    }
  };
  walk("scripts");
  return out.sort();
}

const OUVRE_CLES = /\bfrom\s+["']dotenv["']|import\(\s*["']dotenv["']|import\s+["']dotenv\/config["']|require\(\s*["']dotenv|loadEnvConfig\(|loadEnvFile\(|(?:readFileSync|readFile|createReadStream|openSync)\([^;\n]*(?:\.env\.(?:local|production)|mapa\.env)/;
/** Le script, ou un module du projet qu'il importe, ouvre-t-il un fichier de cles ? Rend le chemin fautif. */
export function ouvreLesCles(fichier, racine = RACINE, vus = new Set()) {
  if (vus.has(fichier) || CLES_DANS_MAIN.includes(fichier) || EXEMPLES_EN_TEXTE.includes(fichier)) return null;
  vus.add(fichier);
  const lu = readFileSync(join(racine, fichier), "utf8");
  const src = FAUX_FICHIER[fichier] ? lu.replace(FAUX_FICHIER[fichier], "") : lu;
  if (OUVRE_CLES.test(src.replace(/(^|\s)\/\/[^\n]*/g, "$1"))) return fichier;
  for (const m of src.matchAll(/(?:\bfrom\s+|\bimport\s+|\bimport\(\s*)["'](\.{1,2}\/[^"']+|@\/[^"']+)["']/g)) {
    const base = m[1].startsWith("@/") ? join(racine, m[1].slice(2)) : join(racine, dirname(fichier), m[1]);
    const abs = [base, `${base}.ts`, `${base}.tsx`, `${base}.mts`, `${base}.mjs`, join(base, "index.ts")].find((p) => existsSync(p) && statSync(p).isFile());
    if (!abs || !/\.(?:[cm]?[jt]s|tsx)$/.test(abs)) continue;
    const r = ouvreLesCles(relative(racine, abs), racine, vus);
    if (r) return r;
  }
  return null;
}

/** Repartition : ce qui est lance, ce qui est saute avec sa raison, et ce qui bloque. */
export function choisir(tests, mot = "", { racine = RACINE, minimum = MINIMUM } = {}) {
  const vises = tests.filter((f) => !mot || f.includes(mot));
  const sautes = vises.filter((f) => RESERVES[f]).map((f) => ({ fichier: f, raison: RESERVES[f] }));
  const lances = vises.filter((f) => !RESERVES[f]);
  const erreurs = [];
  for (const f of Object.keys(RESERVES)) if (!tests.includes(f)) erreurs.push(`script reserve introuvable (deplace ou renomme ?) : ${f}`);
  if (!mot && lances.length < minimum) erreurs.push(`${lances.length} test(s) trouve(s), ${minimum} attendus au moins`);
  if (mot && !vises.length) erreurs.push(`aucun test ne contient « ${mot} »`);
  for (const f of lances) {
    const par = ouvreLesCles(f, racine);
    if (par) erreurs.push(`${f} ouvre un fichier de cles${par === f ? "" : ` (par ${par})`} : le corriger, ou l'ajouter a RESERVES`);
  }
  return { lances, sautes, erreurs };
}

/** Phrase de fin : dit toujours ce qui n'a pas ete lance. */
export function resume(lances, echecs, sautes) {
  const fin = sautes.length ? ` ; ${sautes.length} NON lance(s), reserve(s) a Julien` : "";
  return echecs ? `${echecs} fichier(s) de test en echec sur ${lances}${fin}` : `${lances} test(s) reussi(s)${fin}`;
}

/**
 * Un lot sur plusieurs (« 2/4 »), pour lancer les lots en meme temps. Chaque
 * test est dans un lot et un seul ; un lot mal ecrit rend null.
 */
export function lotDe(lances, lot) {
  const m = /^(\d+)\/(\d+)$/.exec(lot);
  const [i, n] = m ? [Number(m[1]), Number(m[2])] : [0, 0];
  if (i < 1 || i > n) return null;
  return lances.filter((_, k) => k % n === i - 1);
}

function main() {
  const args = process.argv.slice(2);
  const lot = args.find((a) => a.startsWith("--lot="))?.slice(6);
  const choix = choisir(trouverTests(), args.find((a) => !a.startsWith("--")) ?? "");
  const { sautes, erreurs } = choix;
  const lances = lot === undefined ? choix.lances : lotDe(choix.lances, lot);
  if (!lances) erreurs.push(`lot incompris : ${lot} (exemple : --lot=1/4)`);
  if (erreurs.length) {
    console.log(`Rien n'est lance :\n${erreurs.map((e) => `  ${e}`).join("\n")}`);
    process.exit(1);
  }
  let bad = 0;
  for (const f of lances) {
    const r = spawnSync(process.execPath, ["--import", "./scripts/test-helpers/no-network.mjs", "--import", "tsx", f], { cwd: RACINE, env: { ...process.env, TESTS_SANS_RESEAU: "1" }, encoding: "utf8", timeout: DELAI_MS, maxBuffer: 64 * 1024 * 1024 });
    const out = `${r.stdout ?? ""}\n${r.stderr ?? ""}`;
    const ok = r.status === 0;
    if (!ok) bad++;
    if (r.error?.code === "ETIMEDOUT") console.log(`ECHEC  ${f} : arrete apres ${DELAI_MS / 60_000} minutes`);
    const last = (r.stdout?.trim() || out).trim().split("\n").filter((l) => l.trim()).pop() ?? "";
    console.log(`${ok ? "OK    " : "ECHEC "} ${f} : ${last.slice(0, 140)}`);
    if (!ok) {
      const lines = out.split("\n");
      const i = lines.map((l, k) => (/^\s*(FAIL|ECHEC|KO|✗|not ok)/.test(l) ? k : -1)).filter((k) => k >= 0);
      const show = i.length ? i.slice(0, 12).flatMap((k) => lines.slice(k, k + 9)) : lines.slice(-15);
      console.log(show.map((l) => `        ${l.slice(0, 300)}`).join("\n"));
    }
  }
  for (const s of sautes) console.log(`SAUTE, reserve a Julien : ${s.fichier} (${s.raison})`);
  console.log(`\n${resume(lances.length, bad, sautes)}`);
  process.exit(bad ? 1 : 0);
}

// Importer ce fichier (son controle) ne lance rien.
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
