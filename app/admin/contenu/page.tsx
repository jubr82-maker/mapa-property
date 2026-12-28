import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { requireAdminPage } from "@/lib/admin/require-admin";
import { ContenuTabs } from "@/components/admin/cms/ContenuTabs";
import type { ContentRow } from "@/components/admin/cms/ContentTab";
import type { TokenRow } from "@/components/admin/cms/FontsTab";
import { AdminNotice } from "@/components/admin/AdminNotice";
import { AidePage } from "@/components/admin/aide/AidePage";
import { ErreurExpliquee } from "@/components/admin/aide/ErreurExpliquee";
import { ADMIN_LOCALE } from "@/lib/datetime";
import { TexteEntier } from "@/components/ui/NomPropre";
import { safeError } from "@/lib/security/safe-log";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations({ locale: ADMIN_LOCALE, namespace: "admin_cms" });
  return { title: t("meta_title") };
}

async function loadData(supabase: SupabaseClient): Promise<{
  content: ContentRow[];
  tokens: TokenRow[];
  warning?: boolean;
}> {
  const [contentRes, tokensRes] = await Promise.all([
    supabase
      .from("site_content")
      .select("id,key,locale,content,section,updated_at")
      .order("section", { ascending: true })
      .order("key", { ascending: true })
      .order("locale", { ascending: true }),
    supabase
      .from("site_design_tokens")
      .select("id,category,token_key,token_value,description,updated_at")
      .order("category", { ascending: true })
      .order("token_key", { ascending: true }),
  ]);

  // Si la table n'existe pas (migration non appliquée), Supabase renvoie
  // une erreur sur le code "42P01". On dégrade gracieusement.
  if (contentRes.error || tokensRes.error) {
    console.error("[admin/contenu] erreur lecture", safeError(contentRes.error ?? tokensRes.error));
    return {
      content: [],
      tokens: [],
      warning: true,
    };
  }

  return {
    content: (contentRes.data ?? []) as ContentRow[],
    tokens: (tokensRes.data ?? []) as TokenRow[],
  };
}

export default async function AdminContenuPage() {
  // Garde serveur (etape 1) : admin de la liste en double authentification.
  const { supabase } = await requireAdminPage();

  const { content, tokens, warning } = await loadData(supabase);
  const t = await getTranslations({ locale: ADMIN_LOCALE, namespace: "admin_cms" });

  return (
    <>
    <AidePage route="/admin/contenu" />
    <div className="space-y-6">
      <header>
        <p className="font-mono text-[10px] uppercase tracking-[0.3em] text-[#3D4F63]/60">
          <TexteEntier texte={t("eyebrow")} />
        </p>
        <h1 className="font-display text-3xl font-bold text-[#3D4F63]">{t("title")}</h1>
        <p className="mt-2 max-w-2xl text-sm text-[#3D4F63]/80">
          {t("intro")}
        </p>
      </header>

      {warning && <AdminNotice kind="cms_unavailable" />}
      {warning && <ErreurExpliquee cle="commun.lecture" suite />}

      <ContenuTabs initialContent={content} initialTokens={tokens} />
    </div>
    </>
  );
}
