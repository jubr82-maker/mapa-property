// Apercu du nouvel admin (janv. 2027) : le briefing complet, rempli SEULEMENT
// avec des donnees inventees (lib/admin2027/exemple.ts). Meme garde que le
// reste de l'admin. Aucune lecture de donnees, aucun enregistrement.
import { getTranslations } from "next-intl/server";
import { AidePage } from "@/components/admin/aide/AidePage";
import { Briefing } from "@/components/admin/a27/Briefing";
import { requireAdminPage } from "@/lib/admin/require-admin";
import { etatA27 } from "@/lib/admin2027/activation";
import { donneesExemple } from "@/lib/admin2027/exemple";
import { ADMIN_LOCALE } from "@/lib/datetime";

export const dynamic = "force-dynamic";

export default async function Apercu2027Page() {
  await requireAdminPage();
  const [t, { actif, theme }] = await Promise.all([getTranslations({ locale: ADMIN_LOCALE, namespace: "admin_2027" }), etatA27()]);
  return (
    // Dans l'ancien admin, le fond du theme n'existe pas : il est pose ici.
    <div className={actif ? undefined : "a27-scene-seule"} data-a27-theme={actif ? undefined : theme}>
      <Briefing donnees={donneesExemple(new Date())} mention={t("apercu_mention")} explication={t("apercu_aide")} essai aide={<AidePage route="/admin/apercu-2027" />} />
    </div>
  );
}
