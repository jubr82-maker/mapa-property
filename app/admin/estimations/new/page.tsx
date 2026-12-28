import { Retour } from "@/app/admin/_k/Retour";
import { getTranslations } from "next-intl/server";
import { ADMIN_LOCALE } from "@/lib/datetime";
import { AidePage } from "@/components/admin/aide/AidePage";
import { requireAdminPage } from "@/lib/admin/require-admin";
import { tEstimation } from "@/lib/estimation/avis-textes";
import { RAISONS } from "@/lib/estimation/tarifs-visite";
import { NewEstimationForm } from "./NewEstimationForm";

// Création manuelle d'une estimation. Auth SSR obligatoire,
// même garde que la liste / le détail.
export default async function NewEstimationPage() {
  await requireAdminPage();
  const t = await getTranslations({ locale: ADMIN_LOCALE, namespace: "admin_estimations" });
  // Memes libelles que la fiche de la demande.
  const te = tEstimation("fr");

  return (
    <>
    <AidePage route="/admin/estimations/new" />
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
      <NewEstimationForm raisons={RAISONS.map((r) => [r, te(`fiche.p_${r}`)])} />
    </div>
    </>
  );
}

export const dynamic = "force-dynamic";
