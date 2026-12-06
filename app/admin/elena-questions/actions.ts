"use server";

// Questions sans bonne reponse d'Elena (etape 0, dec. 2026) : marquer une
// question comme traitee. Admin seulement (liste + session aal2).
import { revalidatePath } from "next/cache";
import { assertAdminAction } from "@/lib/admin/require-admin";
import { logAdminAction } from "@/lib/pilotage/audit";
import { supabaseService } from "@/lib/supabase-service";

export async function markUnansweredHandledAction(id: string): Promise<{ ok: boolean }> {
  const { user } = await assertAdminAction();
  if (typeof id !== "string" || !/^\d{1,18}$/.test(id)) return { ok: false };
  const { error } = await supabaseService().from("elena_unanswered").update({ handled_at: new Date().toISOString() }).eq("id", id);
  if (error) {
    console.warn("[elena-questions] mise a jour impossible", { code: error.code });
    return { ok: false };
  }
  await logAdminAction({ actorEmail: user.email, action: "elena_answer_validated", targetTable: "elena_unanswered", targetId: id });
  revalidatePath("/admin/elena-questions");
  return { ok: true };
}
