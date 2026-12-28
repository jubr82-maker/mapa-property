import { getTranslations } from "next-intl/server";
import { requireAdminPage } from "@/lib/admin/require-admin";
import { AidePage } from "@/components/admin/aide/AidePage";
import { BlogPostForm } from "@/components/admin/BlogPostForm";
import { ADMIN_LOCALE } from "@/lib/datetime";
import { BlogFaqBlock } from "@/components/admin/faq/BlogFaqBlock";
import { TexteEntier } from "@/components/ui/NomPropre";
import { Retour } from "@/app/admin/_k/Retour";

export const dynamic = "force-dynamic";

export default async function NewBlogPostPage() {
  // Garde serveur (etape 1) : admin de la liste en double authentification.
  await requireAdminPage();
  const t = await getTranslations({ locale: ADMIN_LOCALE, namespace: "admin_blog" });
  return (
    <>
    <AidePage route="/admin/blog/new" />
    <div className="space-y-8">
      <header>
        <Retour parent="/admin/blog" />
        <p className="mt-3 font-mono text-[11px] uppercase tracking-[0.3em] text-[#e0af6e]">
          <TexteEntier texte={t("title")} />
        </p>
        <h1 className="mt-2 font-display text-3xl font-bold text-[#3D4F63]">
          {t("new_title")}
        </h1>
      </header>
      <BlogPostForm post={null} mode="create" />
      <BlogFaqBlock pageKey={null} items={[]} />
    </div>
    </>
  );
}
