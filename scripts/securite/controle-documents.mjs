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

/**
 * Suite de 32 caracteres au moins melangee comme une cle (base64 ou hexadecimal).
 * 30 dec. 2026 : un chiffre n'est plus exige. Une cle de 32 octets en base64
 * (43 caracteres) n'en contient parfois aucun, et passait alors sans etre vue.
 */
function auHasard(s) {
  if (/^[0-9a-f]{32,}$/i.test(s)) return /\d/.test(s) && /[a-f]/i.test(s);
  const passages = [...s].filter((c, i) => i > 0 && genre(c) !== genre(s[i - 1])).length;
  return /[a-z]/.test(s) && /[A-Z]/.test(s) && passages >= s.length / 10&& !lisible(s);
}
/** Chemin de fichier ou nom compose de vrais mots : presque tout tient dans des mots prononcables, des nombres et des separateurs. */
function lisible(s) {
  const morceaux = s.match(/[A-Z]?[a-z]{3,}|[A-Z]{4,}|\d{2,}|[/_-]/g) ?? [];
  const gardes = morceaux.filter((m) => !/[a-z]{3}/i.test(m) || PRONONCABLE.test(m));
  const mots = gardes.filter((m) => /[a-z]/i.test(m));
  // Lettres rares en francais et en anglais : plus d'un quart d'une suite au hasard, tres peu dans un nom.
  // Sans aucun separateur (cas de presque toutes les cles), le controle est plus strict.
  const rares = (s.match(/[jkqwxyz]/gi) ?? []).length;
  const [part, plafond] = /[/_-]/.test(s) ? [0.75, 0.12] : [0.85, 0.1];
  return gardes.join("").length >= s.length * part && mots.join("").length >= mots.length * 4.5 && rares <= s.length * plafond;
}
/** Un mot : au moins une voyelle, jamais plus de trois consonnes ni trois voyelles de suite. */
const PRONONCABLE = /^(?=.*[aeiouy])[^aeiouy]{0,3}(?:[aeiouy]{1,3}[^aeiouy]{1,3})*[aeiouy]{0,3}$/i;
const genre = (c) => (/\d/.test(c) ? "chiffre" : /[a-z]/.test(c) ? "min" : /[A-Z]/.test(c) ? "maj" : "autre");
