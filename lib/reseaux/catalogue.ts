// Publications pour les reseaux sociaux (25 dec. 2026) : catalogue et textes.
// Module pur. Six modeles, un lieu (tout le pays ou une localite), trois
// langues. Un chiffre n'existe que s'il vient de l'Observatoire de l'Habitat,
// avec sa date ; sinon le modele « prix » n'est pas propose pour ce lieu.
import FR from "@/messages/reseaux/fr.json";
import EN from "@/messages/reseaux/en.json";
import LB from "@/messages/reseaux/lb.json";
import { LUXEMBOURG_COMMUNES_PRICES } from "@/lib/data/luxembourg-prices";
import { MOYENNE_NATIONALE_EXISTANT_M2, prixAppartementsCommune } from "@/lib/data/observatoire-appartements";
import { formatNumber } from "@/lib/format/numbers";

export const LANGUES = ["fr", "en", "lb"] as const;
export type Langue = (typeof LANGUES)[number];
export const estLangue = (v: unknown): v is Langue => (LANGUES as readonly unknown[]).includes(v);

export const MODELES = ["carrousel_vendeurs", "prix_question", "prix_reponse", "sondage_vendeurs", "carrousel_acquereurs", "sondage_acquereurs"] as const;
export type Modele = (typeof MODELES)[number];
export type Serie = "vendeurs" | "acquereurs";
export const serieDe = (m: Modele): Serie => (m.endsWith("acquereurs") ? "acquereurs" : "vendeurs");

/** Lieu affiche et commune officielle des chiffres (Capellen : Mamer ; Hobscheid : Habscht). */
export const LIEUX = { pays: null, steinfort: "Steinfort", mamer: "Mamer", capellen: "Mamer", kehlen: "Kehlen", hobscheid: "Habscht", garnich: "Garnich" } as const;
export type Lieu = keyof typeof LIEUX;

export type Format = "portrait" | "story";
export const TAILLES: Record<Format, { width: number; height: number }> = { portrait: { width: 1080, height: 1350 }, story: { width: 1080, height: 1920 } };
export const formatsDe = (m: Modele): Format[] => (m.startsWith("sondage") ? ["story"] : m.startsWith("prix") ? ["story", "portrait"] : ["portrait", "story"]);

export type Chiffre = { valeur: number; nature: "appartement_vente" | "maison_annonce" };
/** Prix de vente signe d'abord ; a defaut, prix annonce des maisons ; sinon rien. */
export function chiffreDe(lieu: Lieu): Chiffre | null {
  const commune = LIEUX[lieu];
  if (!commune) return { valeur: Math.round(MOYENNE_NATIONALE_EXISTANT_M2), nature: "appartement_vente" };
  const vente = prixAppartementsCommune(commune)?.existant_m2;
  if (vente) return { valeur: Math.round(vente), nature: "appartement_vente" };
  const annonce = LUXEMBOURG_COMMUNES_PRICES.find((c) => c.commune === commune)?.announced_maison_avg_m2;
  return annonce ? { valeur: Math.round(annonce), nature: "maison_annonce" } : null;
}

export type Publication = { cle: string; modele: Modele; lieu: Lieu };
export const PUBLICATIONS: readonly Publication[] = MODELES.flatMap((modele) =>
  (Object.keys(LIEUX) as Lieu[]).filter((lieu) => !modele.startsWith("prix") || chiffreDe(lieu)).map((lieu) => ({ cle: `${modele}-${lieu}`, modele, lieu })),
);
export const publicationDe = (cle: unknown): Publication | null => PUBLICATIONS.find((p) => p.cle === cle) ?? null;

export type Slide = { titre: string; sous?: string; note?: string };
export type Contenu = { slides: Slide[]; legende: string; sondage: { question: string; reponses: string[] } | null; mention: string; apercu: string };

const TEXTES: Record<Langue, typeof FR> = { fr: FR, en: EN, lb: LB };
const SITE = "https://mapaproperty.lu";

/** Lien suivi : la campagne porte la publication et la langue, aucune donnee personnelle. */
export function lienSuivi(p: Publication, langue: Langue): string {
  const page = serieDe(p.modele) === "vendeurs" ? "/services/estimer" : "/liste-attente";
  // Le site n'existe pas en luxembourgeois : page francaise.
  return `${SITE}/${langue === "lb" ? "fr" : langue}${page}?utm_source=reseaux&utm_medium=social&utm_campaign=${campagneDe(p.cle)}-${langue}`;
}
export const campagneDe = (cle: string) => `pub-${cle}`;
/** Publication d'ou vient une visite, d'apres la campagne enregistree. */
export const cleDeCampagne = (c: unknown): string | null => /^pub-(.+)-(fr|en|lb)$/.exec(String(c ?? ""))?.[1] ?? null;

export function contenuDe(p: Publication, langue: Langue): Contenu {
  const t = TEXTES[langue];
  const m = t.modeles[p.modele] as { slides: Slide[]; legende: string; question?: string; reponses?: string[] };
  const commune = LIEUX[p.lieu];
  // Nom de la commune dans la langue de la publication (messages/reseaux/*.json).
  const nomCommune = commune ? ((t.communes as Record<string, string>)[commune] ?? commune) : null;
  const zone = nomCommune ? t.zone_commune.replace("{commune}", nomCommune) : t.zone_pays;
  const c = p.modele.startsWith("prix") ? chiffreDe(p.lieu) : null;
  const valeur = c ? (langue === "en" ? formatNumber(c.valeur, "en") : String(c.valeur).replace(/\B(?=(\d{3})+$)/g, "\u00a0")) : "";
  const mots: Record<string, string> = {
    a: t.lieux[p.lieu].a, zone, mention: t.mention, lien: lienSuivi(p, langue),
    chiffre: c ? t.chiffre.replace("{valeur}", valeur) : "",
    bien: c ? t[`bien_${c.nature}`].replace("{zone}", zone) : "",
    question: c ? t[`question_${c.nature}`] : "",
    source: c ? (c.nature === "appartement_vente" ? t.source_vente : t.source_annonce) : "",
  };
  const mettre = (s: string) => s.replace(/\{(\w+)\}/g, (_, k: string) => mots[k] ?? "");
  return {
    slides: m.slides.map((s) => ({ titre: mettre(s.titre), ...(s.sous ? { sous: mettre(s.sous) } : {}), ...(s.note ? { note: mettre(s.note) } : {}) })),
    legende: mettre(m.legende),
    sondage: m.question && m.reponses ? { question: m.question, reponses: m.reponses } : null,
    mention: t.mention,
    apercu: t.apercu,
  };
}

/** Calendrier propose : trois publications par semaine sur huit semaines, a partir du lundi 4 janvier 2027. */
export const DEBUT_CALENDRIER = "2027-01-04";
const SEMAINES: [jour: number, cle: string][][] = [
  [[1, "prix_question-pays"], [2, "prix_reponse-pays"], [4, "carrousel_vendeurs-pays"]],
  [[0, "carrousel_vendeurs-steinfort"], [2, "sondage_acquereurs-pays"], [4, "carrousel_vendeurs-mamer"]],
  [[1, "prix_question-steinfort"], [2, "prix_reponse-steinfort"], [4, "carrousel_acquereurs-pays"]],
  [[0, "carrousel_vendeurs-capellen"], [2, "sondage_vendeurs-pays"], [4, "carrousel_acquereurs-mamer"]],
  [[1, "prix_question-kehlen"], [2, "prix_reponse-kehlen"], [4, "carrousel_vendeurs-kehlen"]],
  [[0, "carrousel_vendeurs-hobscheid"], [2, "sondage_acquereurs-steinfort"], [4, "carrousel_acquereurs-kehlen"]],
  [[1, "prix_question-mamer"], [2, "prix_reponse-mamer"], [4, "carrousel_vendeurs-garnich"]],
  [[0, "carrousel_acquereurs-capellen"], [2, "sondage_vendeurs-garnich"], [4, "carrousel_acquereurs-hobscheid"]],
];
export const ajouterJours = (iso: string, n: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
export const CALENDRIER_PROPOSE: ReadonlyMap<string, string> = new Map(SEMAINES.flatMap((s, i) => s.map(([j, cle]) => [cle, ajouterJours(DEBUT_CALENDRIER, i * 7 + j)] as [string, string])));
/** Question et reponse vont ensemble : la reponse part le lendemain. */
export const paireDe = (cle: string): string | null => (cle.startsWith("prix_question-") ? cle.replace("question", "reponse") : cle.startsWith("prix_reponse-") ? cle.replace("reponse", "question") : null);
