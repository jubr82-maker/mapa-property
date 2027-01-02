import { Retour } from "@/app/admin/_k/Retour";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { requireAdminPage } from "@/lib/admin/require-admin";
import { ADMIN_LOCALE } from "@/lib/datetime";
import { createSupabaseServerClient } from "@/lib/supabase-ssr-server";
import { faqPageOptions } from "@/lib/faq/admin-options";
import { AidePage } from "@/components/admin/aide/AidePage";
import { FaqForm } from "@/components/admin/faq/FaqForm";
import { LectureImpossible } from "@/components/admin/LectureImpossible";
import { safeError } from "@/lib/security/safe-log";
import type { FaqRow } from "@/lib/faq/data";

export const dynamic = "force-dynamic";

export default async function EditFaqPage({ params }: { params: Promise<{ id: string }> }) {
  await requireAdminPage();
  const { id } = await params;
  const t = await getTranslations({ locale: ADMIN_LOCALE, namespace: "admin_faq" });
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.from("faqs").select("*").eq("id", id).maybeSingle();
  // Panne (IA48) : dite, jamais « page introuvable ».
  if (error && error.code !== "22P02") {
    console.error("[admin/faq/[id]] lecture", safeError(error));
    return <><AidePage route="/admin/faq/[id]" /><LectureImpossible parent="/admin/faq" erreur={error} /></>;
  }
  if (!data) notFound();
  // Colonnes des reponses d'Elena (SQL 37) : absentes avant son execution.
  const r = data as FaqRow & {
    published: boolean;
    variants_fr?: string[] | null;
    button_path?: string | null;
    button_label_fr?: string | null;
    button_label_en?: string | null;
    button_label_de?: string | null;
    source?: string | null;
    is_template?: boolean | null;
  };
  const options = await faqPageOptions(supabase);
  return (
    <>
    <AidePage route="/admin/faq/[id]" />
    <div className="space-y-6">
      <Retour parent="/admin/faq" />
      <h1 className="font-display text-3xl font-bold text-[#3D4F63]">{t("edit_title")}</h1>
      <FaqForm
        options={options}
        initial={{
          id: r.id,
          page_key: r.page_key,
          question: { fr: r.question_fr ?? "", en: r.question_en ?? "", de: r.question_de ?? "" },
          answer: { fr: r.answer_fr ?? "", en: r.answer_en ?? "", de: r.answer_de ?? "" },
          published: r.published,
          elena: {
            variants: (r.variants_fr ?? []).join("\n"),
            button_path: r.button_path ?? "",
            button_label: { fr: r.button_label_fr ?? "", en: r.button_label_en ?? "", de: r.button_label_de ?? "" },
            source: r.source ?? "",
            is_template: r.is_template === true,
          },
        }}
      />
    </div>
    </>
  );
}
