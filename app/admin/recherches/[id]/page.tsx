import { Retour } from "@/app/admin/_k/Retour";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { AidePage } from "@/components/admin/aide/AidePage";
import { requireAdminPage } from "@/lib/admin/require-admin";
import { logSensitive } from "@/lib/security/journal";
import { ADMIN_LOCALE } from "@/lib/datetime";
import { SearchForm } from "@/components/admin/SearchForm";
import { LectureImpossible, loadSearch, searchModels } from "@/app/admin/recherches/load";

export const dynamic = "force-dynamic";

export default async function EditSearchPage({ params }: { params: Promise<{ id: string }> }) {
  const { user } = await requireAdminPage();
  const { id } = await params;
  const t = await getTranslations({ locale: ADMIN_LOCALE, namespace: "admin_searches" });
  let search: Awaited<ReturnType<typeof loadSearch>> = null;
  let enPanne = false;
  try {
    search = /^[0-9a-f-]{36}$/i.test(id) ? await loadSearch(id) : null;
  } catch (e) {
    if (!(e instanceof LectureImpossible)) throw e;
    enPanne = true;
  }
  // Lecture en panne : aucun formulaire, sinon l'enregistrer effacerait le client.
  if (enPanne) {
    const tp = await getTranslations({ locale: ADMIN_LOCALE, namespace: "admin_protection" });
    return (
      <>
      <AidePage route="/admin/recherches/[id]" />
      <div className="space-y-6">
        <Retour parent="/admin/recherches" />
        <p role="alert" className="rounded-md bg-red-50 px-4 py-3 text-sm text-red-700 ring-1 ring-inset ring-red-200">{tp("search_load_failed")}</p>
      </div>
      </>
    );
  }
  if (!search) notFound();
  await logSensitive({ actor: user.email, action: "view", target: "property_searches", id });
  return (
    <>
    <AidePage route="/admin/recherches/[id]" />
    <div className="space-y-6">
      <header>
        <Retour parent="/admin/recherches" />
        <p className="mt-3 font-mono text-[11px] uppercase tracking-[0.3em] text-[#e0af6e]">
          {t("eyebrow")}
        </p>
        <h1 className="mt-2 font-display text-3xl font-bold text-[#3D4F63]">{t("edit_title", { reference: search.reference ?? "" })}</h1>
        {(search.status === "published" || search.status === "found") && (
          <a href={`/fr/recherches/${search.reference}`} target="_blank" rel="noopener" className="mt-2 inline-block text-sm text-[#3D4F63] underline">
            {t("view_public")}
          </a>
        )}
      </header>
      <SearchForm initial={search} models={await searchModels()} mandateLabel={null} />
    </div>
    </>
  );
}
