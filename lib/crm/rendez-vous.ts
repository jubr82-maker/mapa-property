// Agenda (SQL 94, janv. 2027) : listes fermees et regles des rendez-vous.
// Module pur : aucune lecture en base, aucun texte d'ecran. Tout est compte a
// l'heure de Luxembourg, quel que soit le fuseau du serveur ou du telephone.
import { formatTime, luxembourgInstant, luxembourgIsoDate } from "@/lib/datetime";
import { ajouterJours } from "@/lib/reseaux/catalogue";

/** Memes valeurs que les contraintes du SQL 94. */
export const TYPES_RDV = ["visite_estimation", "visite_acquereur", "signature_mandat", "compromis", "acte", "appel", "visioconference", "autre"] as const;
export type TypeRdv = (typeof TYPES_RDV)[number];
export const ETATS_RDV = ["prevu", "fait", "annule", "reporte"] as const;
export type EtatRdv = (typeof ETATS_RDV)[number];
/** Durees proposees, en minutes. */
export const DUREES_RDV = [15, 30, 45, 60, 90, 120, 180, 240] as const;
export const DUREE_DEFAUT = 60;
export const LIEU_MAX = 160;
export const NOTE_MAX = 500;

export const estTypeRdv = (v: unknown): v is TypeRdv => (TYPES_RDV as readonly unknown[]).includes(v);
export const estEtatRdv = (v: unknown): v is EtatRdv => (ETATS_RDV as readonly unknown[]).includes(v);

/** Rendez-vous de signature : reliees a une affaire, ils previennent au Briefing. */
export const SIGNATURES_RDV = ["signature_mandat", "compromis", "acte"] as const satisfies readonly TypeRdv[];
export const estSignatureRdv = (t: TypeRdv): boolean => (SIGNATURES_RDV as readonly TypeRdv[]).includes(t);

/** Jour AAAA-MM-JJ qui existe vraiment (pas le 31 fevrier). */
export function estJour(v: unknown): v is string {
  if (typeof v !== "string" || !/^20\d{2}-\d{2}-\d{2}$/.test(v)) return false;
  const t = Date.parse(`${v}T00:00:00Z`);
  return Number.isFinite(t) && new Date(t).toISOString().slice(0, 10) === v;
}

/** Ce que l'ecran envoie. Les liens sont verifies a part, en base. */
export type SaisieRdv = { type: string; etat: string; jour: string; heure: string; duree: number; lieu: string; note: string };
export type ErreurRdv = "type" | "etat" | "jour" | "heure" | "duree" | "lieu" | "note";
export type ValeursRdv = { type: TypeRdv; etat: EtatRdv; debut: string; fin: string; lieu: string | null; note: string | null };

export function validerRdv(s: SaisieRdv): { ok: true; valeur: ValeursRdv } | { ok: false; erreur: ErreurRdv } {
  const non = (erreur: ErreurRdv) => ({ ok: false as const, erreur });
  if (!estTypeRdv(s?.type)) return non("type");
  if (!estEtatRdv(s.etat)) return non("etat");
  if (!estJour(s.jour)) return non("jour");
  if (typeof s.heure !== "string" || !/^([01]\d|2[0-3]):[0-5]\d$/.test(s.heure)) return non("heure");
  if (!(DUREES_RDV as readonly unknown[]).includes(s.duree)) return non("duree");
  const debut = luxembourgInstant(s.jour, s.heure);
  // Nuit du passage a l'heure d'ete : 2 h 30 n'existe pas.
  if (luxembourgIsoDate(debut) !== s.jour || formatTime(debut) !== s.heure) return non("heure");
  const court = (v: unknown, max: number): string | null | undefined => {
    if (v === null || v === undefined) return null;
    if (typeof v !== "string" || v.trim().length > max) return undefined;
    return v.trim() || null;
  };
  const [lieu, note] = [court(s.lieu, LIEU_MAX), court(s.note, NOTE_MAX)];
  if (lieu === undefined) return non("lieu");
  if (note === undefined) return non("note");
  return { ok: true, valeur: { type: s.type, etat: s.etat, debut: debut.toISOString(), fin: new Date(debut.getTime() + s.duree * 60_000).toISOString(), lieu, note } };
}

/** Lien montre dans le formulaire : reference (contact, affaire) ou identifiant (bien, estimation), et le nom a lire. */
export const GENRES_LIEN = ["contact", "bien", "affaire", "estimation"] as const;
export type GenreLien = (typeof GENRES_LIEN)[number];
export type LienChoisi = { genre: GenreLien; valeur: string; reference: string | null; nom: string | null };

/** Un rendez-vous annule ou reporte n'est plus dans la journee. */
export const resteAuJour = (r: { etat: EtatRdv }): boolean => r.etat === "prevu" || r.etat === "fait";

/** Rendez-vous d'un jour de Luxembourg, dans l'ordre des heures, sans les annules ni les reportes. */
export const duJour = <T extends { etat: EtatRdv; debut: string }>(l: readonly T[], jour: string): T[] =>
  l.filter((r) => resteAuJour(r) && luxembourgIsoDate(r.debut) === jour).sort((a, b) => Date.parse(a.debut) - Date.parse(b.debut));

/** Lundi de la semaine qui contient ce jour. */
export const lundiDe = (jour: string): string => ajouterJours(jour, -((new Date(`${jour}T00:00:00Z`).getUTCDay() + 6) % 7));
/** Les sept jours de la semaine, du lundi au dimanche. */
export const semaineDe = (jour: string): string[] => Array.from({ length: 7 }, (_, i) => ajouterJours(lundiDe(jour), i));
/** Bornes d'une lecture en base : du debut du premier jour au debut du lendemain du dernier. */
export const bornes = (premier: string, dernier: string): { de: string; a: string } => ({ de: luxembourgInstant(premier).toISOString(), a: luxembourgInstant(ajouterJours(dernier, 1)).toISOString() });

export const dureeDe = (r: { debut: string; fin: string }): number => Math.round((Date.parse(r.fin) - Date.parse(r.debut)) / 60_000);

/** Jour (AAAA-MM-JJ) du prochain rendez-vous de signature de chaque sorte, pour une affaire. */
export type DatesRdv = { mandat?: string; compromis?: string; acte?: string };
const CLE_DATE: Partial<Record<TypeRdv, keyof DatesRdv>> = { signature_mandat: "mandat", compromis: "compromis", acte: "acte" };

/** Le plus proche de chaque sorte, aujourd'hui ou plus tard, encore prevu. */
export function datesDeSignature(l: readonly { type: TypeRdv; etat: EtatRdv; debut: string }[], maintenant: Date): DatesRdv {
  const aujourdhui = luxembourgIsoDate(maintenant);
  const out: DatesRdv = {};
  for (const r of l) {
    const cle = CLE_DATE[r.type];
    if (!cle || r.etat !== "prevu") continue;
    const jour = luxembourgIsoDate(r.debut);
    if (jour >= aujourdhui && (!out[cle] || jour < out[cle]!)) out[cle] = jour;
  }
  return out;
}
