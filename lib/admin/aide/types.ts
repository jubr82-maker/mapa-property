// Aide du back-office (nuit du 28 dec. 2026) : formes des textes. Tous les
// textes d'aide vivent dans lib/admin/aide/, nulle part ailleurs :
//   - pages/<groupe>.ts   : l'aide de chaque page (AidePage, ColonneAide) ;
//   - statuts/<groupe>.ts : « Que veut dire ce statut ? » (StatutExplique) ;
//   - fermes/<groupe>.ts  : « Ferme pour l'instant » (BoutonFerme) ;
//   - vides/<groupe>.ts   : listes vides (ListeVide) ;
//   - erreurs/<groupe>.ts : ce qui s'est passe et quoi faire (ErreurExpliquee) ;
//   - lexique.ts, premiers-pas.ts, rubriques.ts, libelles.ts.
// Francais simple, tutoiement, aucun tiret long ni moyen. Un nombre et son
// unite sont separes par une espace insecable (\u00a0).
import type { RubriqueId } from "@/components/admin/admin-rubriques";

export type QuestionAide = {
  question: string;
  reponse: string;
  /** Mot du lexique (cle de LEXIQUE) vers lequel renvoyer. */
  lexique?: string;
  /** Page a ouvrir. */
  lien?: { href: string; texte: string };
};

export type AideDePage = {
  /** Adresse de la page, telle que dans app/admin : « /admin/leads/[id] ». */
  route: string;
  titre: string;
  rubrique: RubriqueId;
  /** « A quoi sert cette page » : une phrase. Sert aussi a l'accueil de la rubrique. */
  but: string;
  /** 2 ou 3 etapes, dans l'ordre ou on les fait. */
  etapes: readonly string[];
  /** 3 a 5 questions d'un nouvel agent. */
  questions: readonly QuestionAide[];
  /** Page reservee au responsable du controle : absente des listes pour les autres. */
  responsable?: true;
  /** Page vue sans etre connecte (connexion, mot de passe) : absente des listes. */
  horsMenu?: true;
};

export type StatutAide = {
  nom: string;
  veutDire: string;
  /** Ce qui le fait changer. */
  change: string;
  /** Delai promis au client, seulement s'il y en a un. */
  delai?: string;
};

/** Liste des valeurs d'un statut affiche : cles `<prefixe>.<valeur>` de STATUTS. `ou` : ecran ou fichier. */
export type SourceDeStatut = { prefixe: string; valeurs: readonly string[]; ou: string };

/** `raison` complete « Ferme pour l'instant : » ; `ouvrir` : comment l'ouvrir. */
export type FermeAide = { raison: string; ouvrir: string };

export type VideAide = {
  titre: string;
  /** Est-ce normal ? */
  normal: string;
  /** D'ou viendront les elements. */
  origine: string;
  action?: { href: string; texte: string };
};

export type ErreurAide = { passe: string; faire: string };
