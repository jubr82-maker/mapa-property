// Lecture et ecriture des quiz (SQL 72). Serveur seulement, apres controle de
// la session admin ; `quizPublic` est la seule lecture de la page publique et
// ne rend jamais un brouillon ni l'exemple.
import { randomInt } from "node:crypto";
import { cache } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { sqlAbsent } from "@/lib/crm/contacts-outils";
import { codeDuQuiz, QUIZ_EXEMPLE, verifierQuiz, type ErreurQuiz, type Quiz } from "@/lib/quiz/quiz";
import { supabaseService } from "@/lib/supabase-service";
import { isRowId } from "@/lib/validators/input";

const COLONNES = "id,code,statut,contenu,bonne,source";
const ouvrir = (l: unknown): Quiz => ({ ...(l as Omit<Quiz, "exemple">), exemple: false });

const ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789";
export const codeAleatoire = (n: number): string => Array.from({ length: n }, () => ALPHABET[randomInt(ALPHABET.length)]).join("");

export async function listerQuiz(sb: SupabaseClient): Promise<{ quiz: Quiz[]; disponible: boolean }> {
  const { data, error } = await sb.from("quiz").select(COLONNES).order("cree_le", { ascending: false }).limit(200);
  return { quiz: (data ?? []).map(ouvrir), disponible: !error };
}
/** null : n'existe pas. undefined : lecture impossible, trace avec son code (I139). */
export async function lireQuiz(sb: SupabaseClient, id: string): Promise<Quiz | null | undefined> {
  if (id === QUIZ_EXEMPLE.id) return QUIZ_EXEMPLE;
  if (!isRowId(id)) return null;
  const { data, error } = await sb.from("quiz").select(COLONNES).eq("id", id).maybeSingle();
  if (error) {
    console.error("[quiz] quiz illisible", { code: error.code });
    return undefined;
  }
  return data ? ouvrir(data) : null;
}

export type ResultatQuiz = { ok: true; id: string } | { ok: false; erreur: ErreurQuiz | "sql72" | "enregistrement" | "introuvable" };

/** Cree ou modifie. Un quiz modifie redevient un brouillon : Julien le valide de nouveau. */
export async function rangerQuiz(sb: SupabaseClient, id: string | null, saisie: unknown): Promise<ResultatQuiz> {
  const v = verifierQuiz(saisie, false);
  if (!v.ok) return v;
  const ligne = { ...v.quiz, statut: "brouillon", valide_le: null, maj_le: new Date().toISOString() };
  const r = id
    ? await sb.from("quiz").update(ligne).eq("id", id).select("id").maybeSingle()
    : await sb.from("quiz").insert({ ...ligne, code: codeDuQuiz(v.quiz.contenu.fr.question, codeAleatoire(4)) }).select("id").single();
  if (r.error) return { ok: false, erreur: sqlAbsent(r.error) ? "sql72" : "enregistrement" };
  return r.data ? { ok: true, id: String((r.data as { id: string }).id) } : { ok: false, erreur: "introuvable" };
}

/** Validation par Julien : les trois langues completes, relues en base. */
export async function changerStatutQuiz(sb: SupabaseClient, id: string, valide: boolean): Promise<ResultatQuiz> {
  const q = await lireQuiz(sb, id);
  if (q === undefined) return { ok: false, erreur: "enregistrement" };
  if (!q || q.exemple) return { ok: false, erreur: "introuvable" };
  if (valide) {
    const v = verifierQuiz(q, true);
    if (!v.ok) return v;
  }
  const { data, error } = await sb.from("quiz").update({ statut: valide ? "valide" : "brouillon", valide_le: valide ? new Date().toISOString() : null }).eq("id", id).select("id");
  if (error) return { ok: false, erreur: "enregistrement" };
  return data.length ? { ok: true, id } : { ok: false, erreur: "introuvable" };
}

/** Quiz valide d'apres son adresse ; une seule lecture par visite (page et balises). */
export const quizPublic = cache(async (code: string): Promise<Quiz | null> => {
  if (!/^[a-z0-9][a-z0-9-]{2,58}[a-z0-9]$/.test(code)) return null;
  try {
    const { data, error } = await supabaseService().from("quiz").select(COLONNES).eq("code", code).eq("statut", "valide").maybeSingle();
    if (error) console.error("[quiz] page publique illisible", { code: error.code });
    return data ? ouvrir(data) : null;
  } catch {
    console.error("[quiz] page publique illisible");
    return null;
  }
});
