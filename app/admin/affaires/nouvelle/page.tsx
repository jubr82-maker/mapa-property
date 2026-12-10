// Chantier 2B (dec. 2026) : nouvelle affaire. Garde admin en tete.
import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { requireAdminPage } from "@/lib/admin/require-admin";
import { biensAuChoix, cleDisponible } from "@/lib/crm/affaires";
import { ADMIN_LOCALE } from "@/lib/datetime";
import { supabaseService } from "@/lib/supabase-service";
import { NouvelleView } from "../_components/NouvelleView";
import "../_components/affaires.css";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations({ locale: ADMIN_LOCALE, namespace: "admin_affaires" });
  return { title: t("nouvelle.titre"), robots: { index: false, follow: false } };
}

export default async function Page() {
  await requireAdminPage();
  const svc = supabaseService();
  const biens = await biensAuChoix(svc);
  return <NouvelleView biens={biens} cle={cleDisponible()} />;
}
