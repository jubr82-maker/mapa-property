/**
 * Audit, défaut A5 : aucune table privée ne garde une règle d'ajout ouverte aux
 * visiteurs anonymes. Le site écrit avec la clé du serveur : une telle règle ne
 * sert qu'à un robot, qui passerait à côté de l'anti-robots.
 *
 * Le contrôle rejoue, dans l'ordre et hors commentaires, toutes les règles
 * créées et retirées par les fichiers SQL du dépôt. Aucune base, aucun réseau.
 *
 *   node --import ./scripts/test-helpers/no-network.mjs --import tsx scripts/test-audit-1-ajout-anonyme.mts
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

let reussis = 0;
let echecs = 0;
function verifier(nom: string, ok: boolean, detail = "") {
  if (ok) reussis += 1;
  else echecs += 1;
  console.log(`${ok ? "PASS" : "FAIL"}  ${nom}${!ok && detail ? `\n      ${detail}` : ""}`);
}

const FICHIER_78C = "supabase/manual/78c_fermer_ajouts_anonymes.sql";

/** Ordre d'exécution connu : migrations par date, blocs, corrections, fichiers numérotés. */
const DOSSIERS = ["supabase/migrations", "supabase/manual/execution", "supabase/sql", "supabase/manual"];
const fichiers = DOSSIERS.flatMap((d) =>
  readdirSync(d)
    .filter((f) => f.endsWith(".sql") && !f.includes("ROLLBACK"))
    .sort()
    .map((f) => join(d, f)),
).filter((f) => f !== FICHIER_78C);

const sansCommentaires = (sql: string) => sql.replace(/\/\*[\s\S]*?\*\//g, " ").replace(/--[^\n]*/g, " ");
const nu = (nom: string) => nom.replace(/"/g, "").replace(/^public\./i, "").toLowerCase();

type Regle = { table: string; nom: string; fichier: string };
const ouvertes = new Map<string, Regle>();

function rejouer(fichier: string) {
  const sql = sansCommentaires(readFileSync(fichier, "utf8"));
  const instructions = /(CREATE\s+POLICY|DROP\s+POLICY(?:\s+IF\s+EXISTS)?)\s+("[^"]+"|\w+)\s+ON\s+((?:"?\w+"?\.)?"?\w+"?)([^;]*);/gi;
  for (const m of sql.matchAll(instructions)) {
    const nom = nu(m[2]);
    const table = nu(m[3]);
    const cle = `${table}.${nom}`;
    if (/^DROP/i.test(m[1])) {
      ouvertes.delete(cle);
      continue;
    }
    const corps = m[4];
    const commande = /\bFOR\s+(\w+)/i.exec(corps)?.[1]?.toUpperCase() ?? "ALL";
    const roles = /\bTO\s+([\w\s,"]+?)(?=\bUSING\b|\bWITH\b|$)/i.exec(corps)?.[1] ?? "public";
    const pourTous = /\b(anon|public)\b/i.test(roles);
    const reserve = /is_mapa_admin|auth\.uid|auth\.role|auth\.jwt|auth\.email|current_setting/i.test(corps);
    if ((commande === "INSERT" || commande === "ALL") && pourTous && !reserve) ouvertes.set(cle, { table, nom, fichier });
  }
  // Règles créées ou retirées par une boucle : les couples ('table', 'règle').
  const couples = [...sql.matchAll(/\('(\w+)', '([\w ]+)'(?:, (?:'\w+'|NULL))?\)/g)].map((m) => ({ table: m[1], nom: m[2].toLowerCase() }));
  if (/format\('DROP POLICY(?: IF EXISTS)? %I/.test(sql)) for (const c of couples) ouvertes.delete(`${c.table}.${c.nom}`);
  if (/format\('CREATE POLICY %I ON public\.%I FOR INSERT TO anon/.test(sql)) {
    for (const c of couples.filter((x) => x.nom === `${x.table}_insert_borne`))ouvertes.set(`${c.table}.${c.nom}`, { ...c, fichier });
  }
}
fichiers.forEach(rejouer);

const avant = [...ouvertes.values()];
verifier("le contrôle voit bien les anciennes règles ouvertes", avant.some((r) => r.table === "leads") && avant.some((r) => r.table === "nda_requests"));

if (existsSync(FICHIER_78C)) rejouer(FICHIER_78C);
verifier(
  "après le SQL 78c, plus aucune règle d'ajout ouverte aux visiteurs",
  ouvertes.size === 0,
  [...ouvertes.values()].map((r) => `${r.table} : ${r.nom} (${r.fichier})`).join("\n      "),
);

const texte = existsSync(FICHIER_78C) ? sansCommentaires(readFileSync(FICHIER_78C, "utf8")) : "";
for (const table of new Set(avant.map((r) => r.table))) {
  verifier(`${table} : le droit d'ajout est retiré aux visiteurs`, new RegExp(`'${table}'`).test(texte) && /REVOKE INSERT, UPDATE, DELETE ON public\.%I FROM anon/.test(texte));
}
verifier("le fichier est rejouable, dans une transaction, et supporte une table absente", /BEGIN;/.test(texte) && /COMMIT;/.test(texte) && /to_regclass/.test(texte));
verifier("il ne touche à aucune donnée", texte !== "" && !/\b(DELETE FROM|TRUNCATE|DROP TABLE|INSERT INTO|UPDATE\s+public\.)/i.test(texte));

console.log(`\n${reussis} réussis, ${echecs} échec${echecs > 1 ? "s" : ""}`);
process.exit(echecs === 0 ? 0 : 1);
