import { Retour } from "@/app/admin/_k/Retour";
import { getTranslations } from "next-intl/server";
import { requireAdminPage } from "@/lib/admin/require-admin";
import { ADMIN_LOCALE } from "@/lib/datetime";
import { loadListingModels } from "@/lib/listing/model-server";
import { ListingTemplatesEditor } from "@/components/admin/ListingTemplatesEditor";
import { AidePage } from "@/components/admin/aide/AidePage";
import { LectureImpossible } from "@/components/admin/LectureImpossible";
import { modelesLisibles } from "@/lib/admin/modeles-lisibles";

export const dynamic = "force-dynamic";

// Parametres > Modeles d'annonces (oct. 2026) : modeles par defaut des
// messages et modifications enregistrees (table listing_templates).
export default async function ListingTemplatesPage() {
  const { supabase } = await requireAdminPage();
  const t = await getTranslations({ locale: ADMIN_LOCALE, namespace: "admin_listing" });
  const [models, lisibles] = await Promise.all([loadListingModels(), modelesLisibles(supabase)]);
  return (
    <>
    <AidePage route="/admin/settings/modeles" />
    <div className="space-y-8">
      <header>
        <Retour parent="/admin/settings" />
        <p className="mt-3 font-mono text-[11px] uppercase tracking-[0.3em] text-[#e0af6e]">
          {t("tpl_eyebrow")}
        </p>
        <h1 className="mt-2 font-display text-4xl font-bold text-[#3D4F63]">{t("tpl_title")}</h1>
        <p className="mt-2 max-w-3xl text-sm text-[#3D4F63]/70">{t("tpl_intro")}</p>
      </header>
      {lisibles ? <ListingTemplatesEditor models={models} /> : <LectureImpossible />}
    </div>
    </>
  );
}
