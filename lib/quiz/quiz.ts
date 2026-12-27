// Quiz des reseaux sociaux (D1 et D2, 27 dec. 2026) : regles, textes a copier
// et decoupage en images. Module pur, sans IA : tout vient de ce que Julien
// ecrit et de messages/quiz/*.json. Aucun quiz reel ici, un seul exemple
// fictif, jamais publiable.
import DE from "@/messages/quiz/de.json";
import EN from "@/messages/quiz/en.json";
import FR from "@/messages/quiz/fr.json";

export const LANGUES_QUIZ = ["fr", "en", "de"] as const;
export type LangueQuiz = (typeof LANGUES_QUIZ)[number];
export const estLangueQuiz = (v: unknown): v is LangueQuiz => (LANGUES_QUIZ as readonly unknown[]).includes(v);

export interface ContenuQuiz {
  question: string;
  reponses: string[];
  explication: string;
}
export interface Quiz {
  id: string;
  code: string;
  statut: "brouillon" | "valide";
  /** Rang de la bonne reponse, le meme dans les trois langues. */
  bonne: number;
  source: string;
  contenu: Record<LangueQuiz, ContenuQuiz>;
  exemple: boolean;
}
export type SaisieQuiz = Pick<Quiz, "bonne" | "source" | "contenu">;

/** Longueurs qui tiennent en entier dans les images. */
export const LIMITES = { question: 130, reponse: 42, explication: 300, source: 120, reponsesMin: 2, reponsesMax: 4 } as const;
export const LETTRES = ["A", "B", "C", "D"] as const;
export const textesQuiz = (l: LangueQuiz) => ({ fr: FR, en: EN, de: DE })[l];

export type ErreurQuiz = "vide" | "longueur" | "reponses" | "bonne" | "source" | "langue" | "tiret";
const net = (v: unknown) => (typeof v === "string" ? v.replace(/[<>]/g, "").replace(/\s+/g, " ").trim() : "");
const chiffre = /\d/;

/** Saisie nettoyee, ou la raison du refus. `complet` : les trois langues sont exigees (validation). */
export function verifierQuiz(brut: unknown, complet: boolean): { ok: true; quiz: SaisieQuiz } | { ok: false; erreur: ErreurQuiz } {
  const x = (brut && typeof brut === "object" ? brut : {}) as { bonne?: unknown; source?: unknown; contenu?: Partial<Record<LangueQuiz, Partial<ContenuQuiz>>> };
  const source = net(x.source);
  const contenu = {} as Record<LangueQuiz, ContenuQuiz>;
  let nombre = 0;
  for (const l of LANGUES_QUIZ) {
    const c = x.contenu?.[l] ?? {};
    const q: ContenuQuiz = { question: net(c.question), reponses: (Array.isArray(c.reponses) ? c.reponses : []).slice(0, 8).map(net).filter(Boolean), explication: net(c.explication) };
    contenu[l] = q;
    const vide = !q.question && !q.reponses.length && !q.explication;
    if (vide) {
      if (l === "fr") return { ok: false, erreur: "vide" };
      if (complet) return { ok: false, erreur: "langue" };
      continue;
    }
    if (!q.question || (complet && !q.explication)) return { ok: false, erreur: "vide" };
    if (q.question.length > LIMITES.question || q.explication.length > LIMITES.explication || q.reponses.some((r) => r.length > LIMITES.reponse)) return { ok: false, erreur: "longueur" };
    if (q.reponses.length < LIMITES.reponsesMin || q.reponses.length > LIMITES.reponsesMax || (nombre && q.reponses.length !== nombre)) return { ok: false, erreur: "reponses" };
    nombre = q.reponses.length;
  }
  const tout = [source, ...LANGUES_QUIZ.flatMap((l) => [contenu[l].question, contenu[l].explication, ...contenu[l].reponses])].join("\n");
  if (/[\u2013\u2014]/.test(tout)) return { ok: false, erreur: "tiret" };
  if (source.length > LIMITES.source) return { ok: false, erreur: "longueur" };
  // Un chiffre dans la question, une reponse ou l'explication : d'ou vient-il ?
  if (!source && LANGUES_QUIZ.some((l) => chiffre.test(contenu[l].question + contenu[l].explication + contenu[l].reponses.join(" ")))) return { ok: false, erreur: "source" };
  const bonne = Number(x.bonne);
  if (!Number.isInteger(bonne) || bonne < 0 || bonne >= nombre) return { ok: false, erreur: "bonne" };
  return { ok: true, quiz: { bonne, source, contenu } };
}

/** Adresse du quiz : mots de la question, puis un suffixe fourni par l'appelant. */
export function codeDuQuiz(question: string, suffixe: string): string {
  const mots = question.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  return `${mots.slice(0, 50).replace(/-+$/, "") || "quiz"}-${suffixe}`;
}

// ---------------------------------------------------------------------------
// Images : une piece = une image
// ---------------------------------------------------------------------------
export const PIECES = ["story", "fin", "c1", "c2", "c3", "r1", "r2", "r3", "r4", "r5", "r6"] as const;
export type Piece = (typeof PIECES)[number];
export const estPiece = (v: unknown): v is Piece => (PIECES as readonly unknown[]).includes(v);
export const taillePiece = (p: Piece): { width: number; height: number } => ({ width: 1080, height: p.startsWith("c") ? 1350 : 1920 });
export type FormatPublication = "story_quiz" | "story_fin" | "carrousel" | "reel";
export const PIECES_DE: Record<FormatPublication, readonly Piece[]> = {
  story_quiz: ["story"],
  story_fin: ["fin"],
  carrousel: ["c1", "c2", "c3"],
  reel: ["r1", "r2", "r3", "r4", "r5", "r6"],
};
/** Duree de chaque scene du Reel, en secondes : question, 3 secondes de suspense, reponse, fin. */
export const DUREES_REEL: readonly number[] = [4, 1, 1, 1, 5, 3];

// ---------------------------------------------------------------------------
// Textes prets a copier
// ---------------------------------------------------------------------------
export function textesACopier(q: Pick<Quiz, "contenu">, l: LangueQuiz) {
  const t = textesQuiz(l);
  const c = q.contenu[l];
  return {
    legende: t.legende.replace("{question}", c.question).replace("{reponses}", c.reponses.map((r, i) => `${LETTRES[i]}. ${r}`).join("\n")),
    sondage: [c.question, ...c.reponses.map((r, i) => `${LETTRES[i]}. ${r}`)].join("\n"),
    sticker: t.estimer,
    commentez: t.commentez,
    hashtags: t.hashtags,
  };
}

/** Exemple fictif : visible dans l'admin seulement, jamais en base, jamais publie. */
export const QUIZ_EXEMPLE: Quiz = {
  id: "exemple",
  code: "exemple-ne-pas-publier",
  statut: "brouillon",
  bonne: 1,
  source: "Source fictive, exemple",
  exemple: true,
  contenu: {
    fr: { question: "Exemple fictif\u00a0: combien de portes a la maison inventée\u00a0?", reponses: ["Une porte", "Trois portes", "Dix portes"], explication: "Texte d'exemple. La maison inventée a trois portes, parce que cet exemple a été écrit ainsi." },
    en: { question: "Fictitious example: how many doors does the invented house have?", reponses: ["One door", "Three doors", "Ten doors"], explication: "Example text. The invented house has three doors, because this example was written that way." },
    de: { question: "Erfundenes Beispiel: Wie viele Türen hat das erfundene Haus?", reponses: ["Eine Tür", "Drei Türen", "Zehn Türen"], explication: "Beispieltext. Das erfundene Haus hat drei Türen, weil dieses Beispiel so geschrieben wurde." },
  },
};
