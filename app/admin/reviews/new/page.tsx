import { getTranslations } from "next-intl/server";
import { requireAdminPage } from "@/lib/admin/require-admin";
import { AidePage } from "@/components/admin/aide/AidePage";
import { ReviewForm } from "@/components/admin/ReviewForm";
import { ADMIN_LOCALE } from "@/lib/datetime";
import { Retour } from "@/app/admin/_k/Retour";

export const dynamic = "force-dynamic";

export default async function NewReviewPage() {
  // Garde serveur (etape 1) : admin de la liste en double authentification.
  await requireAdminPage();
  const t = await getTranslations({ locale: ADMIN_LOCALE, namespace: "admin_reviews" });
  return (
    <>
    <AidePage route="/admin/reviews/new" />
    <div className="space-y-8">
      <header>
        <Retour parent="/admin/reviews" />
        <p className="mt-3 font-mono text-[11px] uppercase tracking-[0.3em] text-[#e0af6e]">
          {t("title")}
        </p>
        <h1 className="mt-2 font-display text-3xl font-bold text-[#3D4F63]">
          {t("new_title")}
        </h1>
      </header>
      <ReviewForm review={null} mode="create" />
    </div>
    </>
  );
}
