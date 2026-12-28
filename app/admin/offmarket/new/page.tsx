import { getTranslations } from "next-intl/server";
import { requireAdminPage } from "@/lib/admin/require-admin";
import { ADMIN_LOCALE } from "@/lib/datetime";
import { AidePage } from "@/components/admin/aide/AidePage";
import { OffmarketForm } from "@/components/admin/OffmarketForm";
import { TexteEntier } from "@/components/ui/NomPropre";
import { Retour } from "@/app/admin/_k/Retour";

export const dynamic = "force-dynamic";

export default async function NewOffmarketPage() {
  // Garde serveur (etape 1) : admin de la liste en double authentification.
  await requireAdminPage();
  const t = await getTranslations({ locale: ADMIN_LOCALE, namespace: "admin_offmarket" });
  return (
    <>
    <AidePage route="/admin/offmarket/new" />
    <div className="space-y-8">
      <header>
        <Retour parent="/admin/offmarket" />
        <p className="font-mono text-[11px] uppercase tracking-[0.3em] text-[#e0af6e]">
          <TexteEntier texte={t("list.eyebrow")} />
        </p>
        <h1 className="mt-2 font-display text-3xl font-bold text-[#3D4F63]">
          <TexteEntier texte={t("list.new")} />
        </h1>
      </header>
      <OffmarketForm row={null} mode="create" />
    </div>
    </>
  );
}
