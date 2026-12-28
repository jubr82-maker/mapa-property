// « Tester la protection des noms » (27 dec. 2026) : ce qu'une IA verrait
// d'un texte, sans appeler aucune IA. Reservee a l'admin connecte (session
// et second facteur). Le calcul se fait cote serveur, par l'action de ce
// dossier, avec les barrieres deja en place (lib/ia/test-protection.ts).
import { getTranslations } from "next-intl/server";
import { AidePage } from "@/components/admin/aide/AidePage";
import { requireAdminPage } from "@/lib/admin/require-admin";
import { ADMIN_LOCALE } from "@/lib/datetime";
import { TestProtection } from "./_components/TestProtection";
import "./protection.css";

export const dynamic = "force-dynamic";

export default async function ProtectionDesNomsPage() {
  await requireAdminPage();
  const t = await getTranslations({ locale: ADMIN_LOCALE, namespace: "admin_protection_noms" });
  return (
    <>
    <AidePage route="/admin/conformite/protection-des-noms" />
    <div className="k-page kp-page">
      <header className="k-head">
        <div>
          <h1 className="k-h1 k-h1-xl">{t("titre")}</h1>
          <p className="k-sub">{t("intro")}</p>
        </div>
      </header>
      <p className="kp-note">{t("note_rien")}</p>
      <TestProtection />
    </div>
    </>
  );
}
