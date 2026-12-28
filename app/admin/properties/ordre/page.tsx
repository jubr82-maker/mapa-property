// Ordre d'affichage des biens (21 dec. 2026) : accueil « a la une », page
// « Nos biens », page off-market. Un sous-onglet par liste (?liste=).
import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { AidePage } from "@/components/admin/aide/AidePage";
import { dbFailure } from "@/lib/admin/action-result";
import { chargerOrdre } from "@/lib/admin/ordre-affichage";
import { requireAdminPage } from "@/lib/admin/require-admin";
import { ADMIN_LOCALE } from "@/lib/datetime";
import { formatPrice } from "@/lib/format/numbers";
import { cleOrdre, estListe } from "@/lib/ordre-affichage";
import { OrdreView, type LigneVue } from "./_components/OrdreView";
import "./_components/ordre.css";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations({ locale: ADMIN_LOCALE, namespace: "admin_ordre" });
  return { title: t("titre"), robots: { index: false, follow: false } };
}

export default async function OrdreAffichagePage({ searchParams }: { searchParams: Promise<{ liste?: string | string[] }> }) {
  const { supabase } = await requireAdminPage();
  const demande = (await searchParams).liste;
  const liste = estListe(demande) ? demande : "accueil";
  const [ordre, t, tb] = await Promise.all([
    chargerOrdre(supabase, liste),
    getTranslations({ locale: ADMIN_LOCALE, namespace: "admin_ordre" }),
    getTranslations({ locale: ADMIN_LOCALE, namespace: "status_banner" }),
  ]);

  if (ordre.etat === "inactif") return <><AidePage route="/admin/properties/ordre" /><OrdreView liste={liste} etat="inactif" /></>;
  if (ordre.etat === "erreur") return <><AidePage route="/admin/properties/ordre" /><OrdreView liste={liste} etat="erreur" motif={(await dbFailure(ordre.erreur, "ordre:lecture")).message} /></>;

  const lignes: LigneVue[] = ordre.biens.map((b) => {
    const prix = b.price ? formatPrice(b.price, ADMIN_LOCALE) : null;
    return {
      cle: cleOrdre(b.source, b.id),
      source: b.source,
      item_id: b.id,
      titre: b.title?.trim() || t("sans_titre"),
      ville: b.city?.trim() || t("sans_ville"),
      transaction: b.transaction === "sale" || b.transaction === "rent" ? t(`transaction_${b.transaction}`) : null,
      prix: b.price_on_demand ? t("prix_demande") : !prix ? t("prix_absent") : b.transaction === "rent" ? tb("card_per_month", { price: prix }) : prix,
      banner: b.banner,
      badge: b.badge,
      photo: b.cover,
    };
  });
  // Bien publie ou depublie entre-temps : la liste repart des biens a jour. Un
  // simple deplacement ne change pas la cle (« Annuler » reste affiche).
  const ensemble = lignes.map((l) => l.cle).sort().join();
  return (
    <>
      <AidePage route="/admin/properties/ordre" />
      <OrdreView key={`${liste}|${ensemble}`} liste={liste} etat="pret" lignes={lignes} automatique={ordre.automatique} positions={ordre.positions} />
    </>
  );
}
