// Protections du site compile servi par les controles (28 dec. 2026, D7, H7).
// Le serveur Next charge lui-meme les fichiers de cles du projet. Une variable
// deja posee, meme vide, n'est jamais remplacee (node_modules/@next/env) : on
// pose donc vide chaque variable du serveur AVANT next(). Un controle ne peut
// alors ni ecrire dans la vraie base, ni envoyer un e-mail, ni appeler une IA.
import fs from "node:fs";
import { join, resolve, sep } from "node:path";

/** Adresse publique sans secret, utile au rendu. */
const GARDEES = new Set(["R2_PUBLIC_URL"]);

/**
 * Chaque variable du serveur, vide. Liste lue dans .env.example ; les
 * NEXT_PUBLIC_* sont deja inscrites dans le build et ne sont pas des secrets.
 * @param {string} root
 * @returns {Record<string, string>}
 */
export function variablesServeurVides(root) {
  const noms = [...fs.readFileSync(join(root, ".env.example"), "utf8").matchAll(/^([A-Z][A-Z0-9_]*)=/gm)]
    .map((m) => m[1])
    .filter((n) => !n.startsWith("NEXT_PUBLIC_") && !GARDEES.has(n));
  for (const n of ["SUPABASE_SERVICE_ROLE_KEY", "SMTP_PASSWORD", "ANTHROPIC_API_KEY", "FIELD_ENCRYPTION_KEY"]) {
    if (!noms.includes(n)) throw new Error(`.env.example : ${n} absente, liste des variables a relire`);
  }
  return Object.fromEntries(noms.map((n) => [n, ""]));
}

/**
 * Le site servi par un controle n'ecrit rien dans .next : une page rendue
 * pendant l'essai ne remplace jamais une page du build.
 * `sansCache` : les lectures de la base gardees par un ancien lancement ne sont
 * pas relues (a appeler avant de charger next).
 * @param {string} root
 * @param {{ sansCache?: boolean }} [opts]
 */
export function protegerBuild(root, { sansCache = false } = {}) {
  const build = resolve(root, ".next") + sep;
  const dansBuild = (/** @type {unknown} */ f) => resolve(String(f)).startsWith(build);
  const p = /** @type {Record<string, (...a: unknown[]) => Promise<unknown>>} */ (/** @type {unknown} */ (fs.promises));
  for (const nom of ["writeFile", "mkdir", "link", "rename", "unlink", "rm"]) {
    const vrai = p[nom].bind(fs.promises);
    p[nom] = async (...a) => (dansBuild(a[0]) ? undefined : vrai(...a));
  }
  if (!sansCache) return;
  const lire = p.readFile.bind(fs.promises);
  const cache = join(build, "cache", "fetch-cache") + sep;
  p.readFile = async (...a) => {
    if (resolve(String(a[0])).startsWith(cache)) throw Object.assign(new Error("cache ignore par le controle"), { code: "ENOENT" });
    return lire(...a);
  };
}
