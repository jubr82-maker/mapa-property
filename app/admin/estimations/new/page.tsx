import { Retour } from "@/app/admin/_k/Retour";
import { getTranslations } from "next-intl/server";
import { ADMIN_LOCALE } from "@/lib/datetime";
import { requireAdminPage } from "@/lib/admin/require-admin";
import { NewEstimationForm } from "./NewEstimationForm";

// Création manuelle d'une estimation. Auth SSR obligatoire,
// même garde que la liste / le détail.
export default async function NewEstimationPage() {
  await requireAdminPage();
  const t = await getTranslations({ locale: ADMIN_LOCALE, namespace: "admin_estimations" });

  return (
    <div className="space-y-6">
      <header>
        <Retour parent="/admin/estimations" />
        <h1 className="mt-2 font-display text-3xl font-bold text-[#1A1F2A]">
          {t("new.title")}
        </h1>
        <p className="mt-2 max-w-2xl text-sm text-[#1A1F2A]/70">
          {t("new.intro")}
        </p>
      </header>
      <NewEstimationForm />
    </div>
  );
}

export const dynamic = "force-dynamic";
