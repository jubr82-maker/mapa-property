// Outils communs a la sauvegarde manuelle et a la restauration (audit du
// 28 dec. 2026, D20, E15, E23). Aucune variable lue a l'import, aucun reseau.
import { access } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";

/** Variables sans secret dont pg_dump et psql ont besoin. */
const UTILES = ["PATH", "HOME", "LANG", "TMPDIR"];

/**
 * Environnement de pg_dump et de psql : l'adresse y est decoupee, le mot de
 * passe n'apparait donc plus dans la ligne de commande, lisible par les autres
 * programmes du Mac. Aucune autre variable (cles du site) n'est transmise.
 */
export function environnementPg(adresse) {
  let u;
  try {
    u = new URL(adresse);
  } catch {
    throw new Error("adresse de base illisible (attendu : postgresql://...)");
  }
  if (!/^postgres(ql)?:$/.test(u.protocol) || !u.hostname) throw new Error("adresse de base invalide (attendu : postgresql://...)");
  const clair = (v) => {
    try {
      return decodeURIComponent(v);
    } catch {
      return v;
    }
  };
  const env = Object.fromEntries(UTILES.filter((k) => process.env[k]).map((k) => [k, process.env[k]]));
  env.PGHOST = u.hostname.replace(/^\[|\]$/g, "");
  if (u.port) env.PGPORT = u.port;
  if (u.username) env.PGUSER = clair(u.username);
  if (u.password) env.PGPASSWORD = clair(u.password);
  env.PGDATABASE = clair(u.pathname.slice(1)) || "postgres";
  const ssl = u.searchParams.get("sslmode");
  if (ssl) env.PGSSLMODE = ssl;
  return env;
}

/**
 * Cible d'une restauration : --target, ou la variable RESTORE_DB_URL. Une
 * adresse avec mot de passe tapee dans la commande est refusee : elle resterait
 * dans l'historique du Terminal.
 */
export function lireCible(argument, variable) {
  const v = variable?.trim() || undefined;
  if (argument && v) throw new Error("deux cibles donnees : garder --target ou RESTORE_DB_URL, pas les deux.");
  if (argument && /^postgres(?:ql)?:\/\/[^@/]*:[^@]*@/.test(argument)) throw new Error("--target contient un mot de passe, qui resterait dans l'historique du Terminal. Mettre l'adresse dans la variable RESTORE_DB_URL (docs/sauvegarde.md).");
  return argument ?? v;
}

/** Refuse d'ecrire des donnees en clair dans le dossier d'un projet (git ou Vercel pourrait les prendre). */
export async function refuserDansUnProjet(sortie) {
  for (let d = dirname(resolve(sortie)); ; d = dirname(d)) {
    for (const marque of [".git", "package.json"]) {
      const la = await access(join(d, marque)).then(() => true, () => false);
      if (la) throw new Error(`refus d'ecrire dans le dossier d'un projet (${d}) : ce fichier contient toutes les donnees en clair. Choisir un autre dossier, par exemple ~/restauration.sql.`);
    }
    if (dirname(d) === d) return;
  }
}
