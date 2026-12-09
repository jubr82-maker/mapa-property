// Chantier 2A (dec. 2026) : modele commun des documents client. Chaque
// document est decrit UNE fois sous forme de blocs, puis rendu en PDF a
// remplir (pdf.ts, champs de formulaire et cases a cocher) et en Word
// (docx.ts). Aucun texte d'ecran : ce sont des documents remis au client.

export type Option = { code: string; libelle: string };

export type Champ = {
  /** Nom du champ de formulaire (unique dans le document). */
  id: string;
  libelle: string;
  valeur?: string | null;
  /** Nombre de lignes de saisie (1 par defaut). */
  lignes?: number;
};

export type Colonne = { libelle: string; largeur: number; type: "texte" | "case" | "fixe" };

export type Bloc =
  | { t: "titre"; texte: string }
  | { t: "sous_titre"; texte: string }
  | { t: "section"; texte: string }
  | { t: "paragraphe"; texte: string; gras?: boolean; petit?: boolean }
  | { t: "champs"; champs: Champ[]; colonnes?: 1 | 2 }
  | { t: "choix"; id: string; question?: string; options: Option[]; coches?: string[]; precision?: Champ }
  | { t: "tableau"; id: string; colonnes: Colonne[]; lignes: (string | null)[][]; }
  | { t: "liste"; items: string[]; numerotee?: boolean }
  | { t: "encadre"; texte: string };

export type Document = {
  /** Titre du fichier (proprietes) et de la premiere page. */
  titre: string;
  langue: "fr" | "en" | "de";
  blocs: Bloc[];
  /** Document interne (jamais remis au client) : mention en tete. */
  interne?: boolean;
};

/** Case a cocher : identifiant de champ stable pour une option. */
export function idCase(id: string, code: string): string {
  return `${id}_${code}`;
}
