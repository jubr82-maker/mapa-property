// Refonte KYC, etape 2 (23 dec. 2026) : recapitulatif du parcours en
// questions (reste a faire, fait et enregistre, autres informations).
// Admin seulement ; ouverture journalisee AVANT toute lecture du contenu.
import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { AidePage } from "@/components/admin/aide/AidePage";
import { requireAdminPage } from "@/lib/admin/require-admin";
import { ADMIN_LOCALE } from "@/lib/datetime";
import { chargerParcours } from "@/lib/conformite/parcours/serveur";
import { supabaseService } from "@/lib/supabase-service";
import { RecapView } from "@/app/admin/conformite/parcours/_components/RecapView";
import { RefusView } from "@/app/admin/conformite/parcours/_components/RefusView";
import "@/app/admin/conformite/dossiers/_components/dossier.css";
import "@/app/admin/conformite/parcours/_components/parcours.css";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ ref: string }> }): Promise<Metadata> {
  const { ref } = await params;
  const tp = await getTranslations({ locale: ADMIN_LOCALE, namespace: "admin_parcours" });
  return { title: tp("meta_recap", { ref: /^KYC-\d{4}-\d{4,}$/.test(ref) ? ref : "" }), robots: { index: false, follow: false } };
}

export default async function Page({ params }: { params: Promise<{ ref: string }> }) {
  const { user } = await requireAdminPage();
  const svc = supabaseService();
  const { ref } = await params;
  const reference = decodeURIComponent(ref);
  const r = await chargerParcours(svc, user.email ?? "inconnu", reference);
  if (!r.ok)
    return (
      <>
        <AidePage route="/admin/conformite/dossiers/[ref]/parcours/recap" />
        <RefusView raison={r.erreur} reference={r.erreur === "introuvable" ? undefined : reference} />
      </>
    );
  return (
    <>
      <AidePage route="/admin/conformite/dossiers/[ref]/parcours/recap" />
      <RecapView vue={r.vue} />
    </>
  );
}
