// Page admin : edition d'une vente realisee. Server component : auth + fetch
// de la ligne, puis SaleForm en mode edition (PATCH /api/admin/ventes-realisees/[id]).

import { notFound } from "next/navigation";
import { Retour } from "@/app/admin/_k/Retour";
import { requireAdminPage } from "@/lib/admin/require-admin";
import { adminLuPlaces } from "@/lib/admin/property-location";
import { SaleForm } from "../../SaleForm";
import { getTranslations } from "next-intl/server";
import { AidePage } from "@/components/admin/aide/AidePage";
import { ErreurExpliquee } from "@/components/admin/aide/ErreurExpliquee";
import { ADMIN_LOCALE } from "@/lib/datetime";
import { DEFAULT_VAT_RATE, isCommissionColumnMissing, storedCommission } from "@/lib/admin/sale-commission";

export const dynamic = "force-dynamic";

const s = (v: unknown): string => (v === null || v === undefined ? "" : String(v));

export default async function EditSalePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  // Garde serveur (etape 1) : admin de la liste en double authentification.
  const { supabase } = await requireAdminPage();
  const { id } = await params;
  const t = await getTranslations({ locale: ADMIN_LOCALE, namespace: "admin_sales" });

  // Nov. 2026 : commission lue si ses colonnes existent (supabase/sql/32),
  // sinon lecture sans elles : la vente reste modifiable.
  const BASE =
    "id, property_type, surface_habitable, surface_terrain, chambres, classe_energie, annee_construction, etat, adresse, commune, prix_vente, date_acte, agent, notes";
  const read = (select: string) =>
    supabase.from("mapa_historical_sales").select(select).eq("id", id).maybeSingle<Record<string, unknown> & { id: string }>();
  let res = await read(`${BASE}, commission_mode, commission_taux, commission_ht, tva_taux`);
  // Seulement si ces colonnes manquent (IA90) : apres une panne passagere, la
  // fiche s'ouvrirait sans la commission et l'enregistrement l'effacerait.
  if (isCommissionColumnMissing(res.error)) res = await read(BASE);
  const { data: row, error } = res;

  if (error) {
    return (
      <>
      <AidePage route="/admin/ventes-realisees/[id]/edit" />
      <div className="space-y-4">
        <Retour parent="/admin/ventes-realisees" />
        <p className="rounded border border-red-300 bg-red-50 p-4 text-sm text-red-700">
          {t("loadErrorOne")}
          <ErreurExpliquee cle="commun.lecture" suite />
        </p>
      </div>
      </>
    );
  }
  if (!row) notFound();

  // Seul agent : Julien. Enregistrer une ancienne vente "frederic" la
  // reattribue a Julien.
  const agent = "julien" as const;

  // Commission enregistree : mode et valeurs repris tels quels ; vente sans
  // commission : pourcentage propose, champ vide (non renseignee), TVA 17 %.
  const c = storedCommission(row);
  const decimal = (n: number) => String(n).replace(".", ",");

  return (
    <>
    <AidePage route="/admin/ventes-realisees/[id]/edit" />
    <div className="space-y-6">
      <header>
        <Retour parent="/admin/ventes-realisees" />
        <h1 className="mt-3 font-display text-2xl font-bold uppercase tracking-[0.05em]">
          {t("editTitle")}
        </h1>
        <p className="mt-1 text-xs text-[#3D4F63]/70">
          {s(row.commune)} · {s(row.adresse)}
        </p>
      </header>

      <section className="rounded-lg border border-[#3D4F63]/20 bg-white p-6">
        <SaleForm
          luPlaces={adminLuPlaces()}
          mode="edit"
          saleId={row.id}
          initial={{
            property_type: s(row.property_type),
            surface_habitable: s(row.surface_habitable),
            surface_terrain: s(row.surface_terrain),
            chambres: s(row.chambres),
            classe_energie: s(row.classe_energie),
            annee_construction: s(row.annee_construction),
            etat: s(row.etat),
            adresse: s(row.adresse),
            commune: s(row.commune),
            prix_vente: s(row.prix_vente),
            date_acte: s(row.date_acte).slice(0, 10),
            agent,
            notes: s(row.notes),
            commission_mode: c?.mode ?? "pourcentage",
            commission_taux: c?.mode === "pourcentage" && c.rate !== null ? decimal(c.rate) : "",
            commission_ht: c?.mode === "montant_fixe" ? decimal(c.ht) : "",
            tva_taux: String(c?.vat ?? DEFAULT_VAT_RATE),
          }}
        />
      </section>
    </div>
    </>
  );
}
