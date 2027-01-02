import { ouvrirFormulaires } from "@/lib/security/formulaires-crypto";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { ADMIN_LOCALE } from "@/lib/datetime";
import { supabaseService } from "@/lib/supabase-service";
import { requireAdminPage } from "@/lib/admin/require-admin";
import { logSensitive } from "@/lib/security/journal";
import { fetchOffmarketAdminById } from "@/lib/admin/offmarket-server";
import { AidePage } from "@/components/admin/aide/AidePage";
import { ErreurExpliquee } from "@/components/admin/aide/ErreurExpliquee";
import { ListeVide } from "@/components/admin/aide/ListeVide";
import { LectureImpossible } from "@/components/admin/LectureImpossible";
import { RequestRow } from "@/components/admin/RequestRow";
import { Retour } from "@/app/admin/_k/Retour";

export const dynamic = "force-dynamic";

export default async function OffmarketRequestsPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const { user } = await requireAdminPage();
  const t = await getTranslations({ locale: ADMIN_LOCALE, namespace: "admin_offmarket" });
  // offmarket_requests : service_role (cf. app/admin/leads/page.tsx).
  // fetchOffmarketAdminById lit properties_offmarket (table publique en
  // lecture, client session inchangé).
  const [{ row: property, illisible }, requestsRes] = await Promise.all([
    fetchOffmarketAdminById(id),
    supabaseService()
      .from("offmarket_requests")
      .select("*")
      .eq("property_id", id)
      .order("created_at", { ascending: false }),
  ]);

  if (illisible) {
    return (
      <>
        <AidePage route="/admin/offmarket/[id]/requests" />
        <LectureImpossible parent="/admin/offmarket" erreur={illisible} />
      </>
    );
  }
  if (!property) notFound();
  const requests = ouvrirFormulaires("offmarket_requests", requestsRes.data ?? []);
  await logSensitive({ actor: user.email, action: "list", target: "offmarket_requests", id, count: requests.length });

  return (
    <>
    <AidePage route="/admin/offmarket/[id]/requests" />
    <div className="space-y-8">
      <Retour parent={`/admin/offmarket/${property.id}/edit`} />
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="font-mono text-[11px] uppercase tracking-[0.3em] text-[#e0af6e]">
            {property.reference}
          </p>
          <h1 className="mt-2 font-display text-3xl font-bold text-[#3D4F63]">
            {t("propertyRequests.title", { title: property.title ?? t("untitled") })}
          </h1>
          <p className="mt-1 text-sm text-[#3D4F63]/70">
            {t("propertyRequests.count", { count: requests.length })}
          </p>
        </div>
      </header>

      {requestsRes.error ? (
        <ErreurExpliquee cle="commun.lecture" />
      ) : requests.length === 0 ? (
        <ListeVide cle="offmarket.demandes_du_bien" />
      ) : (
        <ul className="space-y-4">
          {requests.map((r) => (
            <RequestRow key={r.id} request={r} />
          ))}
        </ul>
      )}
    </div>
    </>
  );
}
