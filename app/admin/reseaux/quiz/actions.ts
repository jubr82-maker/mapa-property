"use server";

// Quiz des reseaux sociaux (D1, 27 dec. 2026). Session admin verifiee en
// premier. Un quiz reste un brouillon tant que Julien ne l'a pas valide.
import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/admin/require-admin";
import { changerStatutQuiz, rangerQuiz, type ResultatQuiz } from "@/lib/quiz/donnees";
import type { SaisieQuiz } from "@/lib/quiz/quiz";
import { logSensitive } from "@/lib/security/journal";
import { supabaseService } from "@/lib/supabase-service";
import { isRowId } from "@/lib/validators/input";

export type RetourQuiz = ResultatQuiz | { ok: false; erreur: "session" };

export async function enregistrerQuizAction(id: string | null, saisie: SaisieQuiz): Promise<RetourQuiz> {
  const admin = await requireAdmin();
  if (!admin.ok) return { ok: false, erreur: "session" };
  if (id !== null && !isRowId(id)) return { ok: false, erreur: "introuvable" };
  const r = await rangerQuiz(supabaseService(), id, saisie);
  if (r.ok) {
    await logSensitive({ actor: admin.user.email, action: "settings", detail: "quiz_enregistre", target: "settings", id: r.id });
    revalidatePath("/admin/reseaux", "layout");
  }
  return r;
}

export async function statutQuizAction(id: string, valide: boolean): Promise<RetourQuiz> {
  const admin = await requireAdmin();
  if (!admin.ok) return { ok: false, erreur: "session" };
  if (!isRowId(id)) return { ok: false, erreur: "introuvable" };
  const r = await changerStatutQuiz(supabaseService(), id, valide === true);
  if (r.ok) {
    await logSensitive({ actor: admin.user.email, action: "settings", detail: valide ? "quiz_valide" : "quiz_retire", target: "settings", id });
    revalidatePath("/admin/reseaux", "layout");
  }
  return r;
}
