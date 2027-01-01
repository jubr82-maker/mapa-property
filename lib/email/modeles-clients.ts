// E-mails clients (16 dec. 2026) : les 21 modeles valides par Julien
// (lib/email/modeles-emails.json, source unique, jamais reecrite ici).
// Ce fichier ne fait que lire le JSON et l'exposer avec des types. Les
// passages entre crochets sont remplis par le code (lib/email/publipostage.ts),
// jamais par une IA. Aucun import serveur : lisible par un composant client.
import { luxembourgIsoDate } from "@/lib/datetime";
import SOURCE from "@/lib/email/modeles-emails.json";
import type { EmailTopic } from "@/lib/email/preference-topics";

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
  /** Texte « Personnel » valide (24 dec. 2026) : absent ou vide = texte general. */
  personnel?: { objet: Partial<ParLangue<string>>; paragraphes: Partial<ParLangue<string[]>> };
  /**
   * Textes generaux remplaces dans le JSON : un texte modifie en base
   * AVANT cette date, dans ces langues, ne vaut plus (le nouveau texte
   * valide s'applique). Joyeux Noel fr, en, de : 24 dec. 2026.
   */
  remplace_le?: { date: string; langues: string[] };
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

/** Identifiants des 21 modeles, dans l'ordre du JSON. */
export const MODELES_EMAIL = TEXTES_EMAIL.modeles.map((m) => m.id);
export type IdModele = string;
export const estModele = (v: unknown): v is IdModele => typeof v === "string" && MODELES_EMAIL.includes(v);
export const modele = (id: string): ModeleBrut | null => TEXTES_EMAIL.modeles.find((m) => m.id === id) ?? null;

/** Groupes, dans l'ordre de la maquette (premiere apparition dans le JSON). */
export const GROUPES_EMAIL = [...new Set(TEXTES_EMAIL.modeles.map((m) => m.groupe))];

/** Modeles de fete : un bandeau GIF, jamais ailleurs. */
export const estFete = (m: ModeleBrut | null) => !!m?.bandeau_gif;

/**
 * Sujet de la page de preferences auquel appartient chaque modele (audit du
 * 28 dec. 2026, G4) : une personne qui a decoche ce sujet ne le recoit plus.
 * null : aucun sujet ne correspond, seule la desinscription totale compte.
 * undefined : modele nouveau a ranger ici (le controle le refuse).
 */
const SUJETS_MODELES: Readonly<Record<string, EmailTopic | null>> = {
  "recherche-achat": "biens", "recherche-location": "biens", selection: "biens",
  "avis-de-valeur": "marche", "acquereurs-secteur": "marche", bailleur: "marche",
  "suivi-demande": null, anniversaire: null, "avis-google": null,
  // Briefing (janv. 2027) : suite de l'avis de valeur, demande off-market, puis deux reponses a un dossier ou a une demande en cours.
  "relance-vendeur": "marche", "demande-offmarket": "offmarket", "piece-manquante": null, "demande-en-attente": null,
};
export function sujetDuModele(id: string, origine?: string): EmailTopic | null | undefined {
  if (origine === "avant_premiere") return "offmarket";
  return estFete(modele(id)) ? null : SUJETS_MODELES[id];
}

/** Qui peut recevoir le modele (B3) : « demande » (suivi-demande), « accord » ou « client ou accord ». */
export type PublicModele = "demande" | "accord" | "client_ou_accord";
/** Ecrit ici par modele, jamais deduit du texte affiche (I186) ; un modele nouveau demande l'accord. */
export function publicDu(m: ModeleBrut): PublicModele {
  if (m.id === "suivi-demande") return "demande";
  return estFete(m) || m.id === "anniversaire" || m.id === "avis-google" ? "client_ou_accord" : "accord";
}

/**
 * Annee des voeux (G27, I183). Le JSON valide porte ANNEE_DU_JSON ; elle est
 * remplacee par la bonne annee : de juillet a decembre, l'annee qui vient ;
 * ensuite, l'annee en cours. Jour de Luxembourg.
 */
export const ANNEE_DU_JSON = "2027";
export const MODELES_AVEC_ANNEE: readonly string[] = ["voeux", "fin-annee"];
export function anneeDesVoeux(maintenant = new Date()): string {
  const [annee, mois] = luxembourgIsoDate(maintenant).split("-").map(Number);
  return String(mois >= 7 ? annee + 1 : annee);
}
export const avecAnnee = (id: string, t: string, maintenant = new Date()): string => (MODELES_AVEC_ANNEE.includes(id) ? t.replaceAll(ANNEE_DU_JSON, anneeDesVoeux(maintenant)) : t);

/** Texte du modele (valide, ou modifie par Julien dans l'admin). */
export type TexteModele = { objet: string; paragraphes: string[] };

/**
 * Deux versions par modele (24 dec. 2026) : « personnel » pour les
 * contacts « Je le connais personnellement », « general » pour les autres.
 */
export const VERSIONS_EMAIL = ["personnel", "general"] as const;
export type VersionEmail = (typeof VERSIONS_EMAIL)[number];
export const estVersionEmail = (v: unknown): v is VersionEmail => v === "personnel" || v === "general";
/** Version d'un contact : le choix fait a la main dans l'envoi, sinon selon « Je le connais personnellement ». */
export const versionDuContact = (connuPerso: boolean, choix: VersionEmail | null | undefined): VersionEmail => choix ?? (connuPerso ? "personnel" : "general");

/** Texte valide d'une version ; « personnel » : null s'il n'est pas rempli. */
export function texteValide(id: string, l: LangueEmail, version: VersionEmail = "general", maintenant = new Date()): TexteModele | null {
  const m = modele(id);
  if (!m) return null;
  const a = (t: string) => avecAnnee(id, t, maintenant);
  if (version === "personnel") {
    const objet = m.personnel?.objet?.[l] ?? "";
    const paragraphes = (m.personnel?.paragraphes?.[l] ?? []).filter((x) => x.trim());
    return objet.trim() && paragraphes.length ? { objet: a(objet), paragraphes: paragraphes.map(a) } : null;
  }
  return { objet: a(m.objet[l]), paragraphes: m.paragraphes[l].map(a) };
}

/** Texte general modifie en base avant le remplacement du texte valide : il ne vaut plus. */
export function modifieAvantRemplacement(id: string, l: LangueEmail, modifieLe: string | null): boolean {
  const r = modele(id)?.remplace_le;
  if (!r || !r.langues.includes(l)) return false;
  const t = modifieLe ? Date.parse(modifieLe) : NaN;
  return !Number.isFinite(t) || t < Date.parse(r.date);
}

/**
 * Champs libres (24 dec. 2026), utilisables dans tout modele et toute
 * langue : remplis par le code depuis la fiche. Donnee absente : le champ
 * disparait avec ce qui l'annonce (« , [prénom] », « à [commune du bien] »).
 */
export const CHAMPS_LIBRES = ["prénom", "commune du bien"] as const;
export const estChampLibre = (c: string) => (CHAMPS_LIBRES as readonly string[]).includes(c);

/** Champs a remplir d'un texte : passages entre crochets. */
export const CHAMP_CROCHETS = /\[([^\]]+)\]/g;
export const champsDe = (t: string): string[] => [...t.matchAll(CHAMP_CROCHETS)].map((m) => m[1]);
