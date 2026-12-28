// Colonnes de chaque table, lues dans les fichiers SQL du depot (audit du 28
// dec. 2026, H12). La fausse base (fake-supabase.ts) refuse, comme la vraie, une
// colonne qu'aucun fichier SQL ne cree : le controle entier sort en echec.
// Rien n'est ecrit a la main ici : une table est connue seulement si un CREATE
// TABLE du depot la donne en entier. Les tables creees hors du depot
// (HORS_DEPOT) ne sont PAS verifiees : leur liste de colonnes n'est nulle part
// dans le projet, l'inventer donnerait de fausses certitudes.
// Limites : la reunion de tous les fichiers est prise, sans dire si Julien les a
// executes ; une colonne lue par « * » n'est pas vue.
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";

const RACINE = join(__dirname, "../..");
const DOSSIERS = ["supabase/migrations", "supabase/sql", "supabase/manual", "supabase/manual/execution"];
/**
 * Creees a la main dans Supabase avant le depot : aucune liste, aucune verification.
 * arcova_waitlist : le SQL 56 dit « creee hors depot » ; le CREATE TABLE IF NOT
 * EXISTS du 10 mai 2026 n'a pas les colonnes que le site ecrit (first_name,
 * last_name, phone, company, role, message, country, source). A confirmer avec
 * docs/audit-20261228/lecture-structure.sql.
 */
export const HORS_DEPOT = ["leads", "properties", "property_images", "reviews", "blog_posts", "estimations", "arcova_waitlist"];

// Aucun SQL ne cree estimation_requests.admin_notes et le site ne l'ecrit pas ; le chiffrement la protege d'avance.
const PREVUE = { colonnes: ["estimation_requests.admin_notes"], raison: "la reprise du chiffrement lit chaque champ protege et passe celui que la base n'a pas (scripts/chiffrement/outils-reprise.ts, ABSENT)" };
/** Colonnes absentes acceptees pour un seul controle, avec la raison. Toutes les autres y restent verifiees. */
export const EXCEPTIONS: Record<string, { colonnes: string[]; raison: string }> = {
  "scripts/test-audit-1-mandats.mts": PREVUE,
  "scripts/test-audit-2-chiffrement.mts": PREVUE,
  "scripts/test-audit-5-preferences.mts": PREVUE,
  "scripts/test-audit-6-fichiers.mts": PREVUE,
  "scripts/test-audit-r4-chiffrement.mts": PREVUE,
  "scripts/test-barriere-ia.mts": { colonnes: ["estimation_requests.admin_notes", "estimation_requests.workflow_history", "nda_requests.workflow_history", "property_search_private.workflow_history"], raison: "le controle ecrit lui-meme une ligne avec tous les champs proteges, pas le site" },
  "scripts/test-audit-8-pages.mts": { colonnes: ["ordre_affichage.id", "ordre_affichage.created_at"], raison: "le jeu d'essai donne ces deux colonnes a ses lignes ; le site ne lit que source, item_id, position et updated_at" },
  "scripts/test-fiche-kyc4.mts": { colonnes: ["crm_controles.le"], raison: "le jeu d'essai ajoute « le » a chaque ligne creee ; le site ecrit et lit fait_le" },
};

const nu = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, " ").replace(/--[^\n]*/g, " ");
/** Contenu entre la parenthese ouverte en `debut` et la sienne. */
function parenthese(s: string, debut: number): string {
  let prof = 0;
  for (let i = debut; i < s.length; i++) {
    if (s[i] === "(") prof++;
    else if (s[i] === ")" && --prof === 0) return s.slice(debut + 1, i);
  }
  return "";
}
function morceaux(s: string): string[] {
  const out: string[] = [];
  let prof = 0;
  let mot = "";
  for (const c of s) {
    if (c === "(") prof++;
    if (c === ")") prof--;
    if (c === "," && prof === 0) { out.push(mot); mot = ""; } else mot += c;
  }
  return [...out, mot].map((m) => m.trim()).filter(Boolean);
}
const PAS_UNE_COLONNE = /^(?:constraint|primary|unique|check|foreign|exclude)\b/i;

/** Colonnes par table, d'apres ces textes SQL. Fonction pure. */
export function lireColonnes(textes: readonly string[]): Map<string, Set<string>> {
  const tables = new Map<string, Set<string>>();
  const incompletes = new Set<string>();
  const sql = textes.map(nu);
  for (const s of sql) {
    for (const m of s.matchAll(/\bcreate\s+table\s+(?:if\s+not\s+exists\s+)?(?:public\.)?"?(\w+)"?\s*\(/gi)) {
      const cols = tables.get(m[1]) ?? new Set<string>();
      for (const p of morceaux(parenthese(s, m.index + m[0].length - 1))) {
        // Copie d'une autre table : sa liste n'est pas dans ce fichier.
        if (/^like\b/i.test(p)) incompletes.add(m[1]);
        else if (!PAS_UNE_COLONNE.test(p)) cols.add(p.match(/^"?(\w+)"?/)?.[1] ?? "");
      }
      tables.set(m[1], cols);
    }
  }
  for (const s of sql) {
    for (const m of s.matchAll(/\balter\s+table\s+(?:if\s+exists\s+)?(?:only\s+)?(?:public\.)?"?(\w+)"?\s+([^;]*)/gi)) {
      const cols = tables.get(m[1]);
      if (!cols) continue;
      for (const c of m[2].matchAll(/\badd\s+column\s+(?:if\s+not\s+exists\s+)?"?(\w+)"?/gi)) cols.add(c[1]);
      for (const c of m[2].matchAll(/\brename\s+column\s+"?\w+"?\s+to\s+"?(\w+)"?/gi)) cols.add(c[1]);
    }
    // Meme ajout sur plusieurs tables : FOREACH t IN ARRAY ARRAY['a','b'] ... format('ALTER TABLE public.%I ADD COLUMN ...', t).
    for (const m of s.matchAll(/\bforeach\s+(\w+)\s+in\s+array\s+array\s*\[([^\]]*)\]([\s\S]*?)\bend\s+loop\b/gi)) {
      for (const a of m[3].matchAll(/alter\s+table\s+(?:public\.)?%I\s+([^;]*)/gi)) {
        for (const c of a[1].matchAll(/\badd\s+column\s+(?:if\s+not\s+exists\s+)?"?(\w+)"?/gi)) for (const t of m[2].matchAll(/'(\w+)'/g)) tables.get(t[1])?.add(c[1]);
      }
    }
  }
  for (const t of [...incompletes, ...HORS_DEPOT]) tables.delete(t);
  return tables;
}

let connues: Map<string, Set<string>> | null = null;
export function colonnesDuDepot(): Map<string, Set<string>> {
  connues ??= lireColonnes(DOSSIERS.flatMap((d) => readdirSync(join(RACINE, d)).filter((f) => f.endsWith(".sql") && !/ROLLBACK/i.test(f)).sort().map((f) => readFileSync(join(RACINE, d, f), "utf8"))));
  return connues;
}

/** Colonne absente acceptee pour le controle lance (EXCEPTIONS). */
export const colonneAcceptee = (table: string, colonne: string, script = process.argv[1] ?? ""): boolean => {
  const f = relative(RACINE, script);
  return Object.hasOwn(EXCEPTIONS, f) && EXCEPTIONS[f].colonnes.includes(`${table}.${colonne}`);
};
