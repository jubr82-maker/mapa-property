// Audit du 28 dec. 2026 (D3, D29) : regles du controle des documents de
// securite, partagees par scripts/test-etape1-documents.mts (lance par Julien)
// et scripts/test-audit-6-documents.mts (qui prouve ces regles).
// N'ouvre aucun fichier de cles : les cles sont cherchees par leurs motifs
// (lib/security/motifs-cles.mjs). Aucune valeur n'est rendue.
import { chercherCles, NOMS_CLES_SECRETES } from "../../lib/security/motifs-cles.mjs";

/** Donnees par la plateforme ou reglages locaux d'un essai : rien a changer en cas de vol. */
export const PLATEFORME = /^(NODE_ENV|CI|VERCEL(_ENV|_URL|_GIT_[A-Z_]+|_REGION)?|BUILD_TIMESTAMP|NEXT_RUNTIME|NEXT_PHASE|PORT|HOME|PATH|TMPDIR|TESTS_SANS_RESEAU)$/;

/** Noms de variables lues par un texte de code, sous toutes les formes du projet. */
export function variablesLues(source) {
  const noms = new Set();
  // Commentaires : pas du code lu (« https:// » n'en est pas un).
  const code = source.replace(/^\s*(?:\*|\/\*).*$/gm, "").replace(/(^|\s)\/\/.*$/gm, "");
  for (const m of code.matchAll(/(?:process\.env|\benv)(?:\?\.|\.|\[["'`])([A-Z][A-Z0-9_]{2,})/g)) noms.add(m[1]);
  // const { A, B: b } = process.env
  for (const m of code.matchAll(/\{([^{}]*)\}\s*=\s*process\.env\b/g)) for (const n of m[1].matchAll(/(?:^|,)\s*([A-Z][A-Z0-9_]{2,})/g)) noms.add(n[1]);
  return [...noms].filter((n) => !PLATEFORME.test(n)).sort();
}

/** Variables du code, et noms secrets connus, qui ne sont pas citees entre accents graves dans le document. */
export function variablesAbsentes(document, codes) {
  const noms = new Set([...codes.flatMap(variablesLues), ...NOMS_CLES_SECRETES.filter((n) => !ANCIENS_NOMS.has(n))]);
  return [...noms].filter((n) => !document.includes(`\`${n}\``)).sort();
}
/** Autres ecritures cherchees par prudence, jamais lues par le site. */
const ANCIENS_NOMS = new Set(["AWS_SECRET_ACCESS_KEY", "SMTP_PASS", "SMTP_PWD"]);

/** Lignes avec un tiret long ou moyen : « fichier:ligne ». */
export function tiretsLongs(fichier, texte) {
  return texte.split("\n").flatMap((l, i) => (/[\u2013\u2014]/.test(l) ? [`${fichier}:${i + 1}`] : []));
}

/**
 * Types de cles d'un document, jamais la valeur. Un document ne contient
 * aucun exemple de cle : le debut d'un jeton ou d'une cle privee suffit, et
 * toute longue suite au hasard compte, meme sans nom de variable devant.
 */
export function clesDansDocument(texte) {
  const types = new Set(chercherCles(texte));
  if (/eyJ[A-Za-z0-9_-]{20,}|sk-ant-|sb_secret_|sbp_|-----BEGIN/.test(texte)) types.add("debut_de_cle");
  for (const m of texte.matchAll(/[A-Za-z0-9+/_-]{32,}={0,2}/g)) if (auHasard(m[0])) types.add("suite_au_hasard");
  return [...types];
}

/** Suite de 32 caracteres au moins melangeant lettres et chiffres comme une cle (base64 ou hexadecimal). */
function auHasard(s) {
  // Un chemin de fichier ou un nom compose de mots : morceaux courts et lisibles.
  const morceaux = s.split(/[/_-]/);
  if (/^[0-9a-f]{32,}$/i.test(s)) return /\d/.test(s) && /[a-f]/i.test(s);
  if (Math.max(...morceaux.map((m) => m.length)) < 12 && morceaux.length > 2 && !/[A-Z].*\d.*[a-z].*[A-Z]/.test(s)) return false;
  const passages = [...s].filter((c, i) => i > 0 && genre(c) !== genre(s[i - 1])).length;
  return /\d/.test(s) && /[a-z]/.test(s) && /[A-Z]/.test(s) && passages >= s.length / 4;
}
const genre = (c) => (/\d/.test(c) ? "chiffre" : /[a-z]/.test(c) ? "min" : /[A-Z]/.test(c) ? "maj" : "autre");
