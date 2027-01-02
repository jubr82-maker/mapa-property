import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { requireAdminPage } from "@/lib/admin/require-admin";
import { AidePage } from "@/components/admin/aide/AidePage";
import { ReviewForm } from "@/components/admin/ReviewForm";
import { ADMIN_LOCALE } from "@/lib/datetime";
import { Retour } from "@/app/admin/_k/Retour";
import { LectureImpossible } from "@/components/admin/LectureImpossible";
import { safeError } from "@/lib/security/safe-log";

export const dynamic = "force-dynamic";

export default async function EditReviewPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  // Garde serveur (etape 1) : admin de la liste en double authentification.
  const { supabase } = await requireAdminPage();
  const { id } = await params;
  const { data: review, error } = await supabase
    .from("reviews")
    .select("id,name,rating,review_date,comment,comment_en,comment_de,source_lang,is_published")
    .eq("id", id)
    .maybeSingle();
  // Panne (IA89) : dite, jamais « page introuvable ».
  if (error && error.code !== "22P02") {
    console.error("[admin/reviews/[id]/edit] lecture", safeError(error));
    return <><AidePage route="/admin/reviews/[id]/edit" /><LectureImpossible parent="/admin/reviews" erreur={error} /></>;
  }
  if (!review) notFound();
  const t = await getTranslations({ locale: ADMIN_LOCALE, namespace: "admin_reviews" });

  return (
    <>
    <AidePage route="/admin/reviews/[id]/edit" />
    <div className="space-y-8">
      <header>
        <Retour parent="/admin/reviews" />
        <p className="mt-3 font-mono text-[11px] uppercase tracking-[0.3em] text-[#e0af6e]">
          {t("title")}
        </p>
        <h1 className="mt-2 font-display text-3xl font-bold text-[#3D4F63]">
          {t("edit_title")}
        </h1>
      </header>
      <ReviewForm review={review} mode="edit" />
    </div>
    </>
  );
}
