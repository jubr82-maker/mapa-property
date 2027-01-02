import { Retour } from "@/app/admin/_k/Retour";
import { getTranslations } from "next-intl/server";
import { requireAdminPage } from "@/lib/admin/require-admin";
import { ADMIN_LOCALE } from "@/lib/datetime";
import { createSupabaseServerClient } from "@/lib/supabase-ssr-server";
import { faqPageOptions } from "@/lib/faq/admin-options";
import { isFaqPageKey } from "@/lib/faq/keys";
import { AidePage } from "@/components/admin/aide/AidePage";
import { FaqForm } from "@/components/admin/faq/FaqForm";
import { emptyFaq } from "@/lib/faq/form-value";
import { LectureImpossible } from "@/components/admin/LectureImpossible";
import { safeError } from "@/lib/security/safe-log";
import { supabaseService } from "@/lib/supabase-service";

export const dynamic = "force-dynamic";

export default async function NewFaqPage({ searchParams }: { searchParams: Promise<{ page?: string; elena?: string }> }) {
  await requireAdminPage();
  const { page, elena } = await searchParams;
  // Question d'un visiteur (audit B13) : lue en base par son numero. Son texte
  // n'est jamais dans l'adresse, que les journaux et l'historique gardent.
  let question: string | undefined;
  let lang: string | undefined;
  if (typeof elena === "string" && /^[\w-]{1,64}$/.test(elena)) {
    const { data, error } = await supabaseService().from("elena_unanswered").select("question_masked,locale").eq("id", elena).maybeSingle();
    if (error && error.code !== "22P02") {
      console.error("[admin/faq/new] question illisible", safeError(error));
      return <><AidePage route="/admin/faq/new" /><LectureImpossible parent="/admin/elena-questions" erreur={error} /></>;
    }
    const q = data as { question_masked: string; locale: string } | null;
    question = q?.question_masked;
    lang = q?.locale;
  }
  const t = await getTranslations({ locale: ADMIN_LOCALE, namespace: "admin_faq" });
  const options = await faqPageOptions(await createSupabaseServerClient());
  return (
    <>
    <AidePage route="/admin/faq/new" />
    <div className="space-y-6">
      <Retour parent="/admin/faq" />
      <h1 className="font-display text-3xl font-bold text-[#3D4F63]">{t("new_title")}</h1>
      <FaqForm initial={prefilled(emptyFaq(isFaqPageKey(page) ? page : ""), question, lang)} options={options} />
    </div>
    </>
  );
}

// Etape 0 (dec. 2026) : « Rédiger une réponse validée » depuis les questions
// sans bonne reponse d'Elena. La question (deja masquee) est reprise dans
// la langue du visiteur ; la reponse reste a ecrire par Julien.
function prefilled(v: ReturnType<typeof emptyFaq>, question: string | undefined, lang: string | undefined): ReturnType<typeof emptyFaq> {
  const q = typeof question === "string" ? question.replace(/\u0000/g, "").trim().slice(0, 500) : "";
  if (!q) return v;
  const l = lang === "en" || lang === "de" ? lang : "fr";
  return { ...v, question: { ...v.question, [l]: q } };
}
