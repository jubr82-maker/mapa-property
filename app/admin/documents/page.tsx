import { getTranslations } from "next-intl/server";
import { createSupabaseServerClient } from "@/lib/supabase-ssr-server";
import { requireAdminPage } from "@/lib/admin/require-admin";
import { extractStoragePath } from "@/lib/storage-signed-url";
import { AidePage } from "@/components/admin/aide/AidePage";
import { ErreurExpliquee } from "@/components/admin/aide/ErreurExpliquee";
import { DocumentsManager } from "@/components/admin/DocumentsManager";
import { ADMIN_LOCALE } from "@/lib/datetime";

export const dynamic = "force-dynamic";

export default async function AdminDocumentsPage() {
  await requireAdminPage();
  const t = await getTranslations({ locale: ADMIN_LOCALE, namespace: "admin_documents" });
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("documents")
    .select("id,title,category,file_url,is_public,created_at")
    .order("created_at", { ascending: false });

  // Aucun lien vers le stockage (audit E7) : chaque document s'ouvre par une
  // route protegee, qui ecrit une ligne au journal. L'adresse enregistree ne
  // quitte pas le serveur.
  const documents = (data ?? []).map((doc) => ({
    ...doc,
    file_url: "",
    signed_url: extractStoragePath("documents", doc.file_url) ? `/api/admin/documents/${doc.id}` : null,
  }));

  return (
    <>
    <AidePage route="/admin/documents" />
    <div className="space-y-8">
      <header>
        <p className="font-mono text-[11px] uppercase tracking-[0.3em] text-[#e0af6e]">
          {t("eyebrow")}
        </p>
        <h1 className="mt-2 font-display text-4xl font-bold text-[#3D4F63]">
          {t("title")}
        </h1>
        {error ? null : (
          <p className="mt-1 text-sm text-[#3D4F63]/70">
            {t("count", { count: documents.length })}
          </p>
        )}
      </header>
      {/* Lecture en panne : ni « 0 document », ni liste vide. */}
      {error ? <ErreurExpliquee cle="commun.lecture" /> : <DocumentsManager documents={documents} />}
    </div>
    </>
  );
}
