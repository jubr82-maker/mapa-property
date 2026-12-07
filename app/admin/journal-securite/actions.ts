"use server";

// "J'ai verifie" (etape 1, dec. 2026) : l'alerte de consultation massive
// disparait de l'accueil. Le journal, lui, garde toutes ses lignes.
import { revalidatePath } from "next/cache";
import { assertAdminAction } from "@/lib/admin/require-admin";
import { isMassAccessKey } from "@/lib/security/journal";
import { supabaseService } from "@/lib/supabase-service";

export async function acknowledgeMassAccessAction(key: string): Promise<{ ok: boolean }> {
  await assertAdminAction();
  if (!isMassAccessKey(key)) return { ok: false };
  const { error } = await supabaseService().from("admin_alerts").update({ acknowledged_at: new Date().toISOString() }).eq("key", key);
  if (error) {
    console.error("[journal-securite] accuse impossible", { code: error.code });
    return { ok: false };
  }
  revalidatePath("/admin");
  revalidatePath("/admin/journal-securite");
  return { ok: true };
}
