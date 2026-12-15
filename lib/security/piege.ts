// Barriere IA (15 dec. 2026) : fiche piege. Contact fictif, visiblement
// faux, cree par le SQL 56 (reference fixe C-1999-9999) et rempli chiffre
// par le site (lib/security/controle-fuite.ts), cache des listes de l'admin.
// Personne n'a de raison de le lire : s'il est lu ailleurs que sur la page
// de controle, s'il figure dans un export, un e-mail, un envoi vers une IA
// ou une page publique, une alerte part tout de suite.
// Fonctions pures, sans import serveur : utilisables par versIA et les tests.

export const ID_PIEGE = "00000000-0000-4000-8000-000000009999";
export const REF_PIEGE = "C-1999-9999";

/** Valeurs inventees de la fiche (aucune personne reelle). */
export const VALEURS_PIEGE = {
  prenom: "Contrôle",
  nom: "Piège",
  email: "exemple990099@domaine-test.lu",
  telephone: "+352 000 000 999",
  adresse_rue: "1, rue de l'Exemple",
  adresse_code_postal: "L-0000",
  adresse_ville: "Ville-Test",
  adresse_pays: "LU",
} as const;

const sansAccents = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

// Nom complet, aussi en colonnes separees (JSON, CSV : « "prenom":"Controle","nom":"Piege »).
const NOM_COMPLET = [
  /\bcontrole[\s,._-]+piege\b/,
  /\bpiege[\s,._-]+controle\b/,
  /["']controle["']\s*[,;:]\s*(?:["'][\w ]{0,20}["']\s*:\s*)?["']piege["']/,
  /["']piege["']\s*[,;:]\s*(?:["'][\w ]{0,20}["']\s*:\s*)?["']controle["']/,
];
const TELEPHONE = /(?:\+|\b00)?352[\s.()-]*0{3}[\s.()-]*0{3}[\s.()-]*999(?!\d)/;

/**
 * Le texte contient-il une valeur de la fiche piege ? Nom complet, e-mail
 * ou telephone ; la reference seulement si `reference` (un e-mail d'alerte
 * cite la reference, jamais les valeurs).
 */
export function contientPiege(texte: unknown, opts: { reference?: boolean } = {}): boolean {
  if (texte === null || texte === undefined) return false;
  const s = typeof texte === "string" ? texte : JSON.stringify(texte);
  if (!s) return false;
  const n = sansAccents(s);
  if (NOM_COMPLET.some((r) => r.test(n))) return true;
  if (n.includes(VALEURS_PIEGE.email)) return true;
  if (TELEPHONE.test(s)) return true;
  if (opts.reference && (s.includes(REF_PIEGE) || s.includes(ID_PIEGE))) return true;
  return false;
}

/** Ligne de contact (dechiffree ou non) qui est la fiche piege. */
export function estFichePiege(ligne: Record<string, unknown> | null | undefined): boolean {
  if (!ligne) return false;
  if (ligne.id === ID_PIEGE || ligne.reference === REF_PIEGE) return true;
  return ligne.nom === VALEURS_PIEGE.nom && ligne.prenom === VALEURS_PIEGE.prenom;
}
