import { Retour } from "@/app/admin/_k/Retour";
import { getTranslations } from "next-intl/server";
import { AidePage } from "@/components/admin/aide/AidePage";
import { requireAdminPage } from "@/lib/admin/require-admin";
import { logSensitive } from "@/lib/security/journal";
import { ADMIN_LOCALE } from "@/lib/datetime";
import { SearchForm } from "@/components/admin/SearchForm";
import { emptySearch, searchFromMandate, searchModels } from "@/app/admin/recherches/load";

export const dynamic = "force-dynamic";

export default async function NewSearchPage({ searchParams }: { searchParams: Promise<{ mandat?: string }> }) {
  const { user } = await requireAdminPage();
  const t = await getTranslations({ locale: ADMIN_LOCALE, namespace: "admin_searches" });
  const { mandat } = await searchParams;
  const fromMandate = mandat && /^[0-9a-f-]{36}$/i.test(mandat) ? await searchFromMandate(mandat) : null;
  if (fromMandate?.label) await logSensitive({ actor: user.email, action: "view", target: "mandats", id: mandat });
  return (
    <>
    <AidePage route="/admin/recherches/new" />
    <div className="space-y-6">
      <header>
        <Retour parent="/admin/recherches" />
        <p className="mt-3 font-mono text-[11px] uppercase tracking-[0.3em] text-[#e0af6e]">
          {t("eyebrow")}
        </p>
        <h1 className="mt-2 font-display text-3xl font-bold text-[#3D4F63]">{t("new_title")}</h1>
      </header>
      <SearchForm
        initial={fromMandate?.initial ?? emptySearch()}
        models={await searchModels()}
        mandateLabel={fromMandate?.label ? t("from_mandate", { client: fromMandate.label }) : null}
      />
    </div>
    </>
  );
}
