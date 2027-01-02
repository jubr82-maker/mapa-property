import { notFound } from "next/navigation";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { ADMIN_LOCALE } from "@/lib/datetime";
import { fetchOffmarketAdminById } from "@/lib/admin/offmarket-server";
import { requireAdminPage } from "@/lib/admin/require-admin";
import { AidePage } from "@/components/admin/aide/AidePage";
import { StatutExplique } from "@/components/admin/aide/StatutExplique";
import { OFFMARKET_STATUS_TONES } from "@/lib/admin/offmarket";
import { LectureImpossible } from "@/components/admin/LectureImpossible";
import { OffmarketForm } from "@/components/admin/OffmarketForm";
import { Retour } from "@/app/admin/_k/Retour";
import { loadClaudeUsage } from "@/lib/claude/usage";
import { getUsdPerEur } from "@/lib/claude/usd-rate";

export const dynamic = "force-dynamic";

/** Valeurs connues de ?traduction= (app/admin/offmarket/actions.ts) ; toute autre valeur est ignoree. */
const TRADUCTION_MESSAGES = ["bloquee", "bloquee_formule", "bloquee_contact", "bloquee_donnee", "indisponible"] as const;

export default async function EditOffmarketPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ created?: string; traduction?: string }>;
}) {
  const { supabase } = await requireAdminPage();
  const t = await getTranslations({ locale: ADMIN_LOCALE, namespace: "admin_offmarket" });
  const tIa = await getTranslations({ locale: ADMIN_LOCALE, namespace: "admin_ia_apercu" });
  const { id } = await params;
  const sp = await searchParams;
  const { row, illisible } = await fetchOffmarketAdminById(id);
  if (illisible) {
    return (
      <>
        <AidePage route="/admin/offmarket/[id]/edit" />
        <LectureImpossible parent="/admin/offmarket" erreur={illisible} />
      </>
    );
  }
  if (!row) notFound();
  const claudeUsage = await loadClaudeUsage(supabase, await getUsdPerEur());

  const statut = row.status ?? "draft";
  return (
    <>
    <AidePage route="/admin/offmarket/[id]/edit" />
    <div className="space-y-8">
      <Retour parent="/admin/offmarket" />
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="font-mono text-[11px] uppercase tracking-[0.3em] text-[#e0af6e]">
            {row.reference}
          </p>
          <h1 className="mt-2 font-display text-3xl font-bold text-[#3D4F63]">
            {row.title ?? t("untitled")}
          </h1>
          <StatutExplique statut={`offmarket.${statut}`}>
            <span className={`inline-flex rounded-full px-2.5 py-1 font-mono text-xs ${OFFMARKET_STATUS_TONES[statut]}`}>{t(`status.${statut}`)}</span>
          </StatutExplique>
        </div>
        <Link
          href={`/admin/offmarket/${row.id}/requests`}
          className="rounded-full border border-[#3D4F63]/20 px-4 py-2 font-mono text-xs uppercase tracking-[0.2em] text-[#3D4F63] hover:border-[#e0af6e] hover:text-[#e0af6e]"
        >
          {t("edit.requestsLink", { count: row.requests_count ?? 0 })} →
        </Link>
      </header>
      {sp.created && (
        <p className="rounded-md border border-emerald-200 bg-emerald-50 px-4 py-2 text-sm text-emerald-700">
          {t("edit.created")}
        </p>
      )}
      {TRADUCTION_MESSAGES.includes(sp.traduction as (typeof TRADUCTION_MESSAGES)[number]) && (
        <p role="alert" className="rounded-md border border-amber-300 bg-amber-50 px-4 py-2 text-sm text-amber-900" data-traduction-offmarket>
          {tIa(`offmarket_${sp.traduction}`)}
        </p>
      )}
      <OffmarketForm row={row} mode="edit" claudeUsage={claudeUsage} />
    </div>
    </>
  );
}
