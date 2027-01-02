import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { requireAdminPage } from "@/lib/admin/require-admin";
import { AidePage } from "@/components/admin/aide/AidePage";
import { BlogPostForm } from "@/components/admin/BlogPostForm";
import { LectureImpossible } from "@/components/admin/LectureImpossible";
import { safeError } from "@/lib/security/safe-log";
import { ADMIN_LOCALE } from "@/lib/datetime";
import { BlogFaqBlock } from "@/components/admin/faq/BlogFaqBlock";
import { blogFaqKey } from "@/lib/faq/keys";
import type { FaqRow } from "@/lib/faq/data";
import { TexteEntier } from "@/components/ui/NomPropre";
import { Retour } from "@/app/admin/_k/Retour";

export const dynamic = "force-dynamic";

export default async function EditBlogPostPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  // Garde serveur (etape 1) : admin de la liste en double authentification.
  const { supabase } = await requireAdminPage();
  const { id } = await params;
  const { data: post, error } = await supabase
    .from("blog_posts")
    .select("*")
    .eq("id", id)
    .maybeSingle();
  if (error && error.code !== "22P02") {
    console.error("[admin/blog] article illisible", safeError(error));
    return (
      <>
      <AidePage route="/admin/blog/[id]/edit" />
      <LectureImpossible parent="/admin/blog" erreur={error} />
      </>
    );
  }
  if (!post) notFound();
  const t = await getTranslations({ locale: ADMIN_LOCALE, namespace: "admin_blog" });
  // Questions frequentes de l'article (oct. 2026), page "blog:<adresse>".
  const faqKey = post.slug ? blogFaqKey(post.slug) : null;
  const { data: faqData, error: faqErreur } = faqKey
    ? await supabase.from("faqs").select("*").eq("page_key", faqKey).order("position").order("created_at")
    : { data: [], error: null };
  if (faqErreur) console.error("[admin/blog] questions illisibles", safeError(faqErreur));
  const faqItems = ((faqData as (FaqRow & { published: boolean })[] | null) ?? []).map((r) => ({
    id: r.id,
    page_key: r.page_key,
    question: { fr: r.question_fr ?? "", en: r.question_en ?? "", de: r.question_de ?? "" },
    answer: { fr: r.answer_fr ?? "", en: r.answer_en ?? "", de: r.answer_de ?? "" },
    published: r.published,
    // Champs des reponses d'Elena : sans objet pour un article.
    elena: { variants: "", button_path: "", button_label: { fr: "", en: "", de: "" }, source: "", is_template: false },
  }));

  return (
    <>
    <AidePage route="/admin/blog/[id]/edit" />
    <div className="space-y-8">
      <header>
        <Retour parent="/admin/blog" />
        <p className="mt-3 font-mono text-[11px] uppercase tracking-[0.3em] text-[#e0af6e]">
          <TexteEntier texte={t("title")} />
        </p>
        <h1 className="mt-2 font-display text-3xl font-bold text-[#3D4F63]">
          {post.title_fr || post.slug || t("untitled")}
        </h1>
      </header>
      <BlogPostForm post={post} mode="edit" />
      {faqErreur ? <LectureImpossible erreur={faqErreur} /> : <BlogFaqBlock pageKey={faqKey} items={faqItems} />}
    </div>
    </>
  );
}
