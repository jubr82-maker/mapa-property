// Chantier 2B (dec. 2026) : dossier de conformite d'une partie (maquette 4).
// Admin seulement. L'ouverture laisse une ligne au journal des acces AVANT
// toute lecture du contenu (ouvrirDossier) : sans journal, refus.
import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { AidePage } from "@/components/admin/aide/AidePage";
import { requireAdminPage } from "@/lib/admin/require-admin";
import { chargerEcranDossier } from "@/lib/conformite/ecrans/dossier";
import { ADMIN_LOCALE } from "@/lib/datetime";
import { supabaseService } from "@/lib/supabase-service";
import { DossierRefusView, DossierView } from "../_components/DossierView";
import "../_components/dossier.css";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ ref: string }> }): Promise<Metadata> {
  const { ref } = await params;
  const t = await getTranslations({ locale: ADMIN_LOCALE, namespace: "admin_dossier" });
  return { title: t("fil_dossier", { ref: /^KYC-\d{4}-\d{4,}$/.test(ref) ? ref : "" }), robots: { index: false, follow: false } };
}

export default async function Page({ params }: { params: Promise<{ ref: string }> }) {
  const { user } = await requireAdminPage();
  const svc = supabaseService();
  const { ref } = await params;
  const r = await chargerEcranDossier(svc, user.email ?? "inconnu", decodeURIComponent(ref));
  if (!r.ok) return <DossierRefusView raison={r.erreur} aide={<AidePage route="/admin/conformite/dossiers/[ref]" />} />;
  return (
    <>
      <AidePage route="/admin/conformite/dossiers/[ref]" />
      <DossierView {...r.vue} />
    </>
  );
}
