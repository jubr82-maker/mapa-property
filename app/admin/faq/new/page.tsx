import { Retour } from "@/app/admin/_k/Retour";
import { getTranslations } from "next-intl/server";
import { requireAdminPage } from "@/lib/admin/require-admin";
import { ADMIN_LOCALE } from "@/lib/datetime";
import { createSupabaseServerClient } from "@/lib/supabase-ssr-server";
import { faqPageOptions } from "@/lib/faq/admin-options";
import { isFaqPageKey } from "@/lib/faq/keys";
import { AidePage } from "@/components/admin/aide/AidePage";
import { FaqForm,emptyFaq } from "@/components/admin/faq/FaqForm";

export const dynamic = "force-dynamic";

export default async function NewFaqPage({ searchParams }: { searchParams: Promise<{ page?: string; question?: string; lang?: string }> }) {
  await requireAdminPage();
  const { page, question, lang } = await searchParams;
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
