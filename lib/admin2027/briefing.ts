// Briefing du nouvel admin (janv. 2027) : types et regles de calcul. Module
// pur : aucune lecture en base, aucun texte d'ecran, aucune IA. Les donnees
// viennent de charger-briefing.ts (serveur) ou de l'apercu (donnees inventees).
import type { RaisonBlocage } from "@/lib/conformite/regles";
import { joursAvant, prochaineSignature as signaturePrevue } from "@/lib/crm/prochaine-signature";
import type { TypeRdv } from "@/lib/crm/rendez-vous";
import { luxembourgInstant, luxembourgIsoDate } from "@/lib/datetime";
import { ajouterJours } from "@/lib/reseaux/catalogue";

export type GenreCarte = "avis" | "relance" | "offmarket" | "piece" | "attente";

export const CARTES_MAX = 7;
export const ATTENTE_HEURES = 2;
/** Une signature dans ce delai (ou aujourd'hui) fait sortir les pieces qui manquent. */
export const JOURS_SIGNATURE = 15;
/** Au-dela, les relances a 3 mois de la page Vendeurs prennent la suite. */
export const RELANCE_JOURS_MAX = 90;
export const CLE_RELANCE = "relance_vendeur_jours";
export const RELANCE_DEFAUT = 6;
export const RELANCE_BORNES = { min: 1, max: 60 } as const;
/**
 * Minutes par sorte de decision. Ce sont des reperes fixes, pas des mesures :
 * l'aide du bloc et le bilan le disent.
 */
export const MINUTES: Readonly<Record<GenreCarte, number>> = { avis: 5, relance: 5, offmarket: 3, piece: 5, attente: 3 };

const HEURE_MS = 3_600_000;
const JOUR_MS = 24 * HEURE_MS;

export type Bien = { type: string | null; commune: string | null };
/** E-mail modele deja rempli. Il ne part jamais d'ici. */
export type Brouillon = { destinataire: string; objet: string; texte: string };
/** Pourquoi l'e-mail ne peut pas partir, avec la meme regle que l'ecran d'envoi. */
export type Manque = "raison" | "tarifs" | "email" | "accord" | "valeur" | "brouillon" | "non_confirme" | "en_cours" | "indisponible" | "illisible";
/** E-mail modele rempli pour repondre, en une version, ou deux quand rien ne dit si Julien connait la personne (lib/admin2027/reponses.ts). */
export type VueReponse = Brouillon & { version: "general" | "personnel"; href: string; hrefModifier: string };
export type ManqueReponse = "refus" | "accord" | "email" | "illisible";
/** `pour` : d'ou vient la personne, sans nom ni adresse. */
export type Reponse = { vues: VueReponse[]; manque: ManqueReponse | null; pour: string };
/** « mandat » : rendez-vous de signature de mandat de l'agenda ; seuls les points du vendeur ou du bailleur y comptent. */
export type SignatureCarte = "mandat" | "compromis" | "bail" | "acte";
/** Raisons ecrites sur la carte ; les suivantes sont comptees et se lisent dans l'affaire. */
export const POINTS_MAX = 5;

/** Ce qui sert a choisir et a ranger une carte, sans aucun nom. */
export type Candidat = {
  cle: string;
  genre: GenreCarte;
  /** Limite de la decision ; null : aucune. */
  echeance: string | null;
  /** Depuis quand la decision attend. */
  depuis: string;
};
type Base = Candidat & { href: string; telephone: string | null };
export type Carte =
  | (Base & { genre: "avis"; bien: Bien; brouillon: Brouillon | null; manque: Manque | null; hrefModifier: string | null })
  | (Base & { genre: "relance"; nom: string | null; bien: Bien; jours: number; seuil: number; reponse: Reponse })
  | (Base & { genre: "offmarket"; nom: string | null; objet: string | null; reponse: Reponse })
  // `reponse` nulle : aucun des points ne se regle en demandant un document a une personne.
  | (Base & { genre: "piece"; affaire: string; signature: SignatureCarte; date: string; dans: number; points: RaisonBlocage[]; filtrageJours: number; reponse: Reponse | null })
  | (Base & { genre: "attente"; nom: string | null; bien: Bien | null; reponse: Reponse });

export type Alerte = { affaire: string; signature: SignatureCarte; href: string; n: number };

export type Liste = "leads" | "estimations" | "offmarket";
export const HREF_LISTE: Readonly<Record<Liste, string>> = {
  leads: "/admin/leads?tab=new",
  estimations: "/admin/estimations",
  offmarket: "/admin/offmarket/requests?tab=new",
};
export type LigneAttente = { cle: string; liste: Liste; nom: string | null; href: string; depuis: string };
export type Attente = { lignes: LigneAttente[]; listes: { liste: Liste; n: number }[]; total: number };

export type Rendez = {
  cle: string;
  genre: "publication" | "signature" | "acte" | "action" | "rdv";
  /** Instant exact ; null : pas d'heure connue, seulement le jour. */
  le: string | null;
  /** Titre de la publication, action notee, ou reference de l'affaire. */
  titre: string | null;
  nom: string | null;
  signature?: SignatureCarte;
  /** Rendez-vous de l'agenda ; `contact` : reference de la fiche dont le nom est montre. */
  rdv?: { type: TypeRdv; contact: string | null };
  href: string;
};
export type Commissions = { ht: number; tva: number; total: number; taux: number | null; ventes: number; sansMontant: number };
export type Signal = { commune: string; semaine: number; moyenne: number };
export type Nuit = { lisible: boolean; reussies: string[]; echecs: string[] };

export type DonneesBriefing = {
  maintenant: string;
  prenom: string;
  cartes: Carte[];
  /** Decisions au-dela des sept cartes. */
  reste: number;
  /** Decisions remises a demain. */
  remises: number;
  seuilRelance: number;
  alertes: Alerte[];
  attente: Attente;
  journee: Rendez[];
  commissions: Commissions | null;
  signal: Signal | null;
  nuit: Nuit;
  /** Une source n'a pas pu etre lue : rien n'est presente comme complet. */
  incomplet: boolean;
};

// ---------------------------------------------------------------- cartes

const CLE = /^(avis|relance|offmarket|piece|attente)-[A-Za-z0-9_-]{1,64}$/;
export const cleCarte = (v: unknown): v is string => typeof v === "string" && CLE.test(v);
/** Cle gardee dans admin_taches_cochees (meme forme que le SQL 71 accepte). */
const PREFIXE = "plustard:";
export const cleRemise = (cle: string): string => `${PREFIXE}${cle}`;
export const clesRemises = (cles: readonly string[]): Set<string> => new Set(cles.filter((c) => c.startsWith(PREFIXE)).map((c) => c.slice(PREFIXE.length)));

/**
 * Cartes du jour : « Plus tard » respecte, limites d'aujourd'hui (ou depassees)
 * d'abord, de la plus proche a la plus lointaine, puis la plus ancienne. Sept
 * au plus ; `reste` dit combien attendent derriere.
 */
export function choisirCartes<T extends Candidat>(candidats: readonly T[], remises: ReadonlySet<string>, maintenant: Date): { choisies: T[]; reste: number; remises: number } {
  const finDuJour = luxembourgInstant(ajouterJours(luxembourgIsoDate(maintenant), 1)).getTime();
  const limite = (c: T) => {
    const e = c.echeance ? Date.parse(c.echeance) : Number.NaN;
    return e < finDuJour ? e : Number.POSITIVE_INFINITY;
  };
  const gardees = candidats.filter((c) => !remises.has(c.cle));
  const rangees = [...gardees].sort((a, b) => {
    const [x, y] = [limite(a), limite(b)];
    if (x !== y) return x < y ? -1 : 1;
    return Date.parse(a.depuis) - Date.parse(b.depuis) || a.cle.localeCompare(b.cle);
  });
  return { choisies: rangees.slice(0, CARTES_MAX), reste: Math.max(0, rangees.length - CARTES_MAX), remises: candidats.length - gardees.length };
}

export const minutesDe = (cartes: readonly { genre: GenreCarte }[]): number => cartes.reduce((n, c) => n + MINUTES[c.genre], 0);

/** Anciennete dans l'unite la plus lisible : minutes, heures jusqu'a 48, puis jours. */
export function anciennete(depuis: string, maintenant: Date): { unite: "min" | "h" | "j"; n: number } {
  const ms = Math.max(0, maintenant.getTime() - Date.parse(depuis));
  if (ms < HEURE_MS) return { unite: "min", n: Math.floor(ms / 60_000) };
  if (ms < 2 * JOUR_MS) return { unite: "h", n: Math.floor(ms / HEURE_MS) };
  return { unite: "j", n: Math.floor(ms / JOUR_MS) };
}

export const joursDepuis = (iso: string, maintenant: Date): number => Math.floor((maintenant.getTime() - Date.parse(iso)) / JOUR_MS);
export const attendDepuis2h = (iso: string, maintenant: Date): boolean => maintenant.getTime() - Date.parse(iso) > ATTENTE_HEURES * HEURE_MS;

export const seuilRelance = (v: unknown): number => (seuilValable(v) ? v : RELANCE_DEFAUT);
export const seuilValable = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v) && v >= RELANCE_BORNES.min && v <= RELANCE_BORNES.max;

/** Relance due : avis parti depuis N jours ou plus, 90 au plus, et aucune reponse notee depuis. */
export function relanceDue(envoiLe: string, reponses: readonly (string | null)[], seuil: number, maintenant: Date): boolean {
  const j = joursDepuis(envoiLe, maintenant);
  return j >= seuil && j <= RELANCE_JOURS_MAX && !reponses.some((r) => r !== null && Date.parse(r) >= Date.parse(envoiLe));
}

export { joursAvant };

/** Prochaine signature de l'affaire dans la fenetre ; null : aucune. */
export const prochaineSignature = (a: Parameters<typeof signaturePrevue>[0], maintenant: Date) => signaturePrevue(a, maintenant, JOURS_SIGNATURE);

// --------------------------------------------------------------- journee

/** Le prochain : premiere heure a venir, sinon le premier sans heure. Les heures passees restent dans la suite. */
export function prochainPuisSuite(l: readonly Rendez[], maintenant: Date): { prochain: Rendez | null; suite: Rendez[] } {
  const rang = (r: Rendez) => (r.le ? Date.parse(r.le) : Number.MAX_SAFE_INTEGER);
  const tries = [...l].sort((a, b) => rang(a) - rang(b) || a.cle.localeCompare(b.cle));
  const prochain = tries.find((r) => r.le && Date.parse(r.le) >= maintenant.getTime()) ?? tries.find((r) => !r.le) ?? null;
  return { prochain, suite: tries.filter((r) => r !== prochain) };
}

// ---------------------------------------------------------------- signal

export const SIGNAL_MINIMUM = 3;
export const SIGNAL_FACTEUR = 2;
export const SIGNAL_SEMAINES = 8;
/** Debut des 9 semaines lues : la semaine qui finit maintenant et les 8 d'avant. */
export const debutSignal = (maintenant: Date): Date => new Date(maintenant.getTime() - (SIGNAL_SEMAINES + 1) * 7 * JOUR_MS);

/**
 * Commune dont les demandes des 7 derniers jours depassent nettement la moyenne
 * des 8 semaines d'avant : au moins 3 demandes et au moins le double. Rien de
 * notable : null.
 */
export function signalDuJour(demandes: readonly { commune: string | null; le: string }[], maintenant: Date): Signal | null {
  const debut = debutSignal(maintenant).getTime();
  const coupe = maintenant.getTime() - 7 * JOUR_MS;
  const comptes = new Map<string, { semaine: number; avant: number }>();
  for (const d of demandes) {
    const commune = d.commune?.trim();
    const t = Date.parse(d.le);
    if (!commune || !(t >= debut && t <= maintenant.getTime())) continue;
    const c = comptes.get(commune) ?? { semaine: 0, avant: 0 };
    if (t > coupe) c.semaine++;
    else c.avant++;
    comptes.set(commune, c);
  }
  return (
    [...comptes]
      .map(([commune, c]) => ({ commune, semaine: c.semaine, moyenne: c.avant / SIGNAL_SEMAINES }))
      .filter((s) => s.semaine >= SIGNAL_MINIMUM && s.semaine >= SIGNAL_FACTEUR * s.moyenne)
      .sort((a, b) => b.semaine - b.moyenne - (a.semaine - a.moyenne) || a.commune.localeCompare(b.commune, "fr"))[0] ?? null
  );
}

// ------------------------------------------------------ taches automatiques

/** Taches connues (noms notes dans cron_runs), dans l'ordre d'affichage. Une tache inconnue n'est pas nommee. */
export const TACHES_AUTO = ["backup", "backup_fichiers", "backup_report", "controle_site", "controle_google", "publications_jour", "rapport_du_jour", "seo_positions", "psi", "bce_rate", "sanctions_ue", "sanctions_onu", "controle_fuite", "retention", "reprise_refus", "claude_reminders", "weekly_summary", "daily"] as const;
/** Resume de toutes les taches de la nuit : dit seulement si elle a echoue sans qu'une tache precise soit nommee. */
const RESUME = "daily";

/** Derniere execution de chaque tache depuis hier 0 h : ce qui a vraiment tourne, rien d'autre. */
export function resumeTaches(lignes: readonly { created_at: string; task: string; ok: boolean }[], maintenant: Date): Omit<Nuit, "lisible"> {
  const debut = luxembourgInstant(ajouterJours(luxembourgIsoDate(maintenant), -1)).getTime();
  const derniere = new Map<string, { le: number; ok: boolean }>();
  for (const l of lignes) {
    const le = Date.parse(l.created_at);
    if (le < debut || le > maintenant.getTime()) continue;
    if (le >= (derniere.get(l.task)?.le ?? 0)) derniere.set(l.task, { le, ok: l.ok });
  }
  const de = (ok: boolean) => TACHES_AUTO.filter((t) => t !== RESUME && derniere.get(t)?.ok === ok);
  const echecs: string[] = de(false);
  return { reussies: de(true), echecs: echecs.length || derniere.get(RESUME)?.ok !== false ? echecs : [RESUME] };
}

/** Moment de la journee a Luxembourg, pour ne pas ecrire « ce matin » l'apres-midi. */
export function momentDe(maintenant: Date): "matin" | "apresmidi" | "soir" {
  const jour = luxembourgIsoDate(maintenant);
  return maintenant < luxembourgInstant(jour, "12:00") ? "matin" : maintenant < luxembourgInstant(jour, "18:00") ? "apresmidi" : "soir";
}
