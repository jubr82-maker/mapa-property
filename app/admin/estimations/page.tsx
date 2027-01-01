import { ouvrirFormulaires } from "@/lib/security/formulaires-crypto";
import Link from "next/link";
import { supabaseService } from "@/lib/supabase-service";
import { requireAdminPage } from "@/lib/admin/require-admin";
import { logSensitive } from "@/lib/security/journal";
import { AidePage } from "@/components/admin/aide/AidePage";
import { ExcelExportButton} from "@/components/admin/ExcelExportButton";
import { AdminDateCell } from "@/components/admin/AdminDateCell";
import { DateSortToggle, parseDateSort } from "@/components/admin/DateSortToggle";
import { AdminMobileFilterPanel } from "@/components/admin/AdminFilterPanel";
import { getAdminDateTimeT } from "@/lib/admin/datetime-labels";
import { getTranslations } from "next-intl/server";
import { ADMIN_LOCALE } from "@/lib/datetime";
import { Alerte } from "@/components/admin/Etat";
import { ListeCoupee } from "@/components/admin/ListeCoupee";
import { TexteEntier } from "@/components/ui/NomPropre";
import { EstimationsTableau, type EstimationRow } from "./EstimationsTableau";

/** Lignes affichees au plus ; au-dela, une phrase le dit (IA47). */
const LIGNES = 100;

export default async function AdminEstimationsPage({
  searchParams,
}: {
  searchParams: Promise<{ sort?: string; corbeille?: string; commune?: string | string[] }>;
}) {
  const { user } = await requireAdminPage();
  const supabase = supabaseService();
  const sp = await searchParams;
  const sort = parseDateSort(sp.sort);
  // A35 (28 dec. 2026) : les estimations supprimees gardent les donnees de la
  // personne ; cette vue permet de les retrouver pour les effacer pour de bon.
  const corbeille = sp.corbeille === "1";
  // Signal du jour du Briefing (janv. 2027) : seulement les demandes de cette commune.
  const commune = typeof sp.commune === "string" ? sp.commune.trim().slice(0, 80) : "";
  const gardes = { corbeille: corbeille ? "1" : undefined, commune: commune || undefined };
  const tc = await getTranslations({ locale: ADMIN_LOCALE, namespace: "admin_complements" });
  const tDate = await getAdminDateTimeT();
  const t = await getTranslations({ locale: ADMIN_LOCALE, namespace: "admin_estimations" });
  const unknown = t("notProvided");

  const lecture = supabase
    .from("estimation_requests")
    .select(
      "id, inputs, client_output, contact_email, contact_phone, engine, status, created_at, updated_at",
      { count: "exact" },
    );
  const filtree = commune ? lecture.eq("inputs->>commune", commune) : lecture;
  const { data: rowsBrutes, error, count } = await (corbeille ? filtree.eq("status", "deleted") : filtree.neq("status", "deleted"))
    .order("created_at", { ascending: sort === "asc" })
    .limit(LIGNES);
  const rows = ouvrirFormulaires("estimation_requests", rowsBrutes);
  await logSensitive({ actor: user.email, action: "list", target: "estimation_requests", count: (rows ?? []).length });

  return (
    <>
    <AidePage route="/admin/estimations" />
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="font-mono text-xs uppercase tracking-[0.3em] text-[#3D4F63]/60">
            {t("list.eyebrow")}
          </p>
          <h1 className="mt-1 font-display text-3xl font-bold text-[#1A1F2A]">
            {corbeille ? tc("estimations_supprimees") : t("list.title")}
          </h1>
          <p className="mt-2 text-sm text-[#1A1F2A]/70">
            <TexteEntier texte={t("list.intro")} />
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <Link href="/admin/estimations/parcours" className="k-btn k-btn-ghost">{t("list.parcours")}</Link>
          <Link href="/admin/estimations/prix-annonces" className="k-btn k-btn-ghost">{t("list.prixAnnonces")}</Link>
          <Link href={corbeille ? "/admin/estimations" : "/admin/estimations?corbeille=1"} className="k-btn k-btn-ghost">{tc(corbeille ? "estimations_retour" : "estimations_supprimees")}</Link>
          <ExcelExportButton exportPath="/api/admin/exports/estimations" />
          <Link
            href="/admin/estimations/new"
            className="kn-btn"
          >
            + {t("list.new")}
          </Link>
          <div className="rounded-md border border-[#3D4F63]/15 bg-white px-4 py-2 text-right">
            <p className="font-mono text-[10px] uppercase tracking-widest text-[#3D4F63]/60">
              {t("list.total")}
            </p>
            <p className="font-display text-2xl font-bold text-[#3D4F63]">
              {rows?.length ?? 0}
            </p>
          </div>
        </div>
      </header>

      {commune ? (
        <p className="flex flex-wrap items-center gap-3" data-commune={commune}>
          <strong><TexteEntier texte={tc("estimations_commune", { commune })} /></strong>
          <Link href={corbeille ? "/admin/estimations?corbeille=1" : "/admin/estimations"} className="k-btn k-btn-ghost">{tc("estimations_toutes_communes")}</Link>
        </p>
      ) : null}

      <div className="hidden md:block">
        <DateSortToggle basePath="/admin/estimations" sort={sort} params={gardes} />
      </div>
      {/* Telephone : tri dans le panneau "Filtres et tri". */}
      <AdminMobileFilterPanel>
        <DateSortToggle basePath="/admin/estimations" sort={sort} params={gardes} />
      </AdminMobileFilterPanel>

      {(count ?? 0) > LIGNES ? <ListeCoupee total={count ?? 0} affichees={LIGNES} /> : null}

      {error && (
        <Alerte className="text-sm"><p>{t("list.loadError")}</p></Alerte>
      )}

      <EstimationsTableau
        rows={(rows as EstimationRow[] | null) ?? []}
        t={t}
        tDate={tDate}
        unknown={unknown}
        illisible={Boolean(error)}
        dateCell={(r) => <AdminDateCell createdAt={r.created_at} updatedAt={r.updated_at} />}
      />

      <p className="font-mono text-[10px] uppercase tracking-widest text-[#1A1F2A]/40">
        <TexteEntier texte={t("list.footer")} />
      </p>
    </div>
    </>
  );
}

export const dynamic = "force-dynamic";
