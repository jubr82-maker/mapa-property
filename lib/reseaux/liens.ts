// Liens suivis courts /l/<code> (E, 27 dec. 2026) : la bonne page, avec les
// parametres de campagne. Seul un nombre de clics par jour est garde (SQL 73) :
// jamais d'adresse IP, d'appareil ni de donnee personnelle.
//
// Deux sortes de codes :
//   - publication du calendrier de la semaine : code court tire au hasard ;
//   - publication du catalogue : sa cle et sa langue (prix_question-mamer-fr).
import type { SupabaseClient } from "@supabase/supabase-js";
import { lienSuivi, publicationDe, type Langue } from "@/lib/reseaux/catalogue";
import { publicationParCode, type PublicationSemaine } from "@/lib/reseaux/semaine";
import { lireQuiz } from "@/lib/quiz/donnees";

const SITE = "https://mapaproperty.lu";
export const CODE_LIEN = /^[a-z0-9_-]{4,80}$/;
export const adresseCourte = (code: string): string => `${SITE}/l/${code}`;
export const campagneDuCode = (code: string): string => `lien-${code}`;
export const PAGE_DE_SECOURS = "/fr/services/estimer";

const parametres = (campagne: string) => `?utm_source=reseaux&utm_medium=social&utm_campaign=${campagne}`;

/** Publication du catalogue designee par un code « cle-langue ». */
export function duCatalogue(code: string): { cle: string; langue: Langue } | null {
  const m = /^(.+)-(fr|en|lb)$/.exec(code);
  return m && publicationDe(m[1]) ? { cle: m[1], langue: m[2] as Langue } : null;
}

export async function cheminDeLaPublication(sb: SupabaseClient, p: PublicationSemaine): Promise<string> {
  const q = p.quiz_id && p.format !== "story_fin" ? await lireQuiz(sb, p.quiz_id) : null;
  const page = q && !q.exemple && q.statut === "valide" ? `/quiz/${q.code}` : "/services/estimer";
  return `/${p.langue}${page}${parametres(campagneDuCode(p.code))}`;
}

/** Chemin interne vers lequel mene un code, ou null. Jamais une adresse exterieure. */
export async function resoudreLien(sb: SupabaseClient, code: string): Promise<string | null> {
  if (!CODE_LIEN.test(code)) return null;
  const c = duCatalogue(code);
  if (c) return lienSuivi(publicationDe(c.cle)!, c.langue).slice(SITE.length);
  const p = await publicationParCode(sb, code);
  return p ? cheminDeLaPublication(sb, p) : null;
}

/** Robots d'apercu et moteurs : rediriges, jamais comptes. L'appareil n'est pas garde. */
export const estRobot = (agent: string | null): boolean => !agent || /bot|crawl|spider|slurp|preview|facebookexternalhit|facebookcatalog|whatsapp|telegram|headless|curl|wget|python|monitor/i.test(agent);

export async function compterClic(sb: SupabaseClient, code: string): Promise<void> {
  const { error } = await sb.rpc("lien_clic", { p_code: code });
  // PGRST202 : SQL 73 pas encore lance, le lien marche quand meme.
  if (error && error.code !== "PGRST202") console.error("[liens] clic non compte", { code: error.code });
}

/** Origine d'une demande, lue dans l'adresse de la page : campagne connue ou rien. */
export function lireOrigine(v: unknown): { campagne: string; lien: string | null } | null {
  if (typeof v !== "string") return null;
  const c = v.trim().toLowerCase();
  const lien = /^lien-([a-z0-9]{6,12})$/.exec(c)?.[1];
  if (lien) return { campagne: c, lien };
  const code = /^pub-([a-z0-9_-]{4,76})$/.exec(c)?.[1];
  return code && duCatalogue(code) ? { campagne: c, lien: code } : null;
}
