"use server";

// « Tester la protection des noms » (27 dec. 2026). Session admin
// obligatoire. AUCUN appel a une IA, aucune ecriture en base, aucun
// journal : le texte recu sert au calcul puis est oublie. Seule lecture :
// les noms des contacts (lib/ia/contacts-base.ts, index en memoire, jamais
// renvoye au navigateur), exactement comme le point de passage vers l'IA.
import { requireAdmin } from "@/lib/admin/require-admin";
import { indexDesContacts } from "@/lib/ia/contacts-base";
import { vocabulaireDuSite } from "@/lib/ia/vocabulaire";
import { TEXTE_MAX, testerProtection, type ResultatTest } from "@/lib/ia/test-protection";

export type ReponseTest =
  | { ok: true; resultat: ResultatTest; contactsLus: boolean }
  | { ok: false; raison: "session" | "vide" | "long" | "echec" };

export async function testerProtectionAction(texte: unknown): Promise<ReponseTest> {
  const admin = await requireAdmin();
  if (!admin.ok) return { ok: false, raison: "session" };
  if (typeof texte !== "string" || !texte.trim()) return { ok: false, raison: "vide" };
  if (texte.length > TEXTE_MAX) return { ok: false, raison: "long" };
  try {
    const [base, vocabulaire] = await Promise.all([indexDesContacts(), vocabulaireDuSite().catch(() => undefined)]);
    const index = base.ok ? base.index : null;
    return { ok: true, resultat: testerProtection(texte, index, vocabulaire), contactsLus: base.ok };
  } catch {
    return { ok: false, raison: "echec" };
  }
}
