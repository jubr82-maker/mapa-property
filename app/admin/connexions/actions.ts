"use server";

// "C'est bien moi" (etape 1, dec. 2026) : une alerte de connexion lue par
// Julien disparait de l'accueil. La ligne du journal, elle, reste.
import { revalidatePath } from "next/cache";
import { assertAdminAction } from "@/lib/admin/require-admin";
import { connectionAlertKey, connectionIdsToConfirm } from "@/lib/admin/connections";
import { supabaseService } from "@/lib/supabase-service";

export async function acknowledgeConnectionAction(id: number): Promise<{ ok: boolean }> {
  const { user } = await assertAdminAction();
  if (!Number.isSafeInteger(id) || id <= 0) return { ok: false };
  const now = new Date().toISOString();
  const { error } = await supabaseService()
    .from("admin_alerts")
    .upsert((await connectionIdsToConfirm(id)).map((i) => ({ key: connectionAlertKey(i), acknowledged_at: now, detail: { by: user.email } })), { onConflict: "key" });
  if (error) {
    console.error("[connexions] accuse impossible", { code: error.code });
    return { ok: false };
  }
  revalidatePath("/admin");
  revalidatePath("/admin/connexions");
  return { ok: true };
}
