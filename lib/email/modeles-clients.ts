// E-mails clients (16 dec. 2026) : les 17 modeles valides par Julien
// (docs/emails/modeles-emails.json, source unique, jamais reecrite ici).
// Ce fichier ne fait que lire le JSON et l'exposer avec des types. Les
// passages entre crochets sont remplis par le code (lib/email/publipostage.ts),
// jamais par une IA. Aucun import serveur : lisible par un composant client.
import SOURCE from "@/docs/emails/modeles-emails.json";

export const LANGUES_EMAIL = ["fr", "en", "de", "lb"] as const;
export type LangueEmail = (typeof LANGUES_EMAIL)[number];
export const estLangueEmail = (v: unknown): v is LangueEmail => typeof v === "string" && (LANGUES_EMAIL as readonly string[]).includes(v);
/** Langue d'un contact vers la langue de l'e-mail (francais par defaut). */
export const langueEmailDe = (v: unknown): LangueEmail => (estLangueEmail(v) ? v : "fr");

type ParLangue<T> = Record<LangueEmail, T>;

export type ModeleBrut = {
  id: string;
  groupe: string;
  nom: string;
  quand: string;
  public: string;
  note: string | null;
  /** true : le texte annonce deja les deux choix, la question grise n'est pas ajoutee. */
  boutons_garder_contact: boolean;
  bandeau_gif?: string | null;
  bandeau_alt?: ParLangue<string> | null;
  objet: ParLangue<string>;
  paragraphes: ParLangue<string[]>;
};

type Source = {
  version: string;
  note: string;
  langues: string[];
  salutations: { formel: ParLangue<string>; prenom: ParLangue<string>; sans_civilite: ParLangue<string> };
  formule_fin: ParLangue<string>;
  disponibilite: ParLangue<string>;
  disponibilite_lien: ParLangue<string>;
  question_garder_contact: ParLangue<string>;
  boutons_garder_contact: ParLangue<[string, string]>;
  mentions_grises: ParLangue<{ agence: string; legal: string; confidentialite: string }>;
  avis: ParLangue<string>;
  avis_google: string;
  modeles: ModeleBrut[];
};

export const TEXTES_EMAIL = SOURCE as unknown as Source;

/** Identifiants des 17 modeles, dans l'ordre du JSON. */
export const MODELES_EMAIL = TEXTES_EMAIL.modeles.map((m) => m.id);
export type IdModele = string;
export const estModele = (v: unknown): v is IdModele => typeof v === "string" && MODELES_EMAIL.includes(v);
export const modele = (id: string): ModeleBrut | null => TEXTES_EMAIL.modeles.find((m) => m.id === id) ?? null;

/** Groupes, dans l'ordre de la maquette (premiere apparition dans le JSON). */
export const GROUPES_EMAIL = [...new Set(TEXTES_EMAIL.modeles.map((m) => m.groupe))];

/** Modeles de fete : un bandeau GIF, jamais ailleurs. */
export const estFete = (m: ModeleBrut | null) => !!m?.bandeau_gif;

/** Qui peut recevoir le modele (B3) : « demande » (suivi-demande), « accord » ou « client ou accord ». */
export type PublicModele = "demande" | "accord" | "client_ou_accord";
export function publicDu(m: ModeleBrut): PublicModele {
  if (m.id === "suivi-demande") return "demande";
  return /^Clients/.test(m.public) ? "client_ou_accord" : "accord";
}

/** Texte du modele (valide, ou modifie par Julien dans l'admin). */
export type TexteModele = { objet: string; paragraphes: string[] };
export function texteValide(id: string, l: LangueEmail): TexteModele | null {
  const m = modele(id);
  return m ? { objet: m.objet[l], paragraphes: [...m.paragraphes[l]] } : null;
}

/** Champs a remplir d'un texte : passages entre crochets. */
export const CHAMP_CROCHETS = /\[([^\]]+)\]/g;
export const champsDe = (t: string): string[] => [...t.matchAll(CHAMP_CROCHETS)].map((m) => m[1]);
