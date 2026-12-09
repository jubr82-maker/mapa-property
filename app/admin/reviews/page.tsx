import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { requireAdminPage } from "@/lib/admin/require-admin";
import { SimpleTable } from "@/components/admin/SimpleTable";
import { reviewSourceText } from "@/lib/reviews";
import { ADMIN_LOCALE, formatDateOnly } from "@/lib/datetime";
import { loadUnreviewedIds } from "@/lib/admin/seen-marks";
import { MarkReviewedButton } from "@/components/admin/MarkReviewedButton";

export const dynamic = "force-dynamic";

export default async function AdminReviewsPage() {
  // Garde serveur (etape 1) : admin de la liste en double authentification.
  const { supabase } = await requireAdminPage();
  const t = await getTranslations({ locale: ADMIN_LOCALE, namespace: "admin_reviews" });
  const [{ data }, unreviewed] = await Promise.all([
    supabase
      .from("reviews")
      .select("id,name,rating,comment,comment_en,comment_de,source_lang,review_date,is_published")
      .order("review_date", { ascending: false }),
    // Etape 1D : avis jamais relus (reviews.reviewed_at, SQL 48), lus a part :
    // null avant le SQL 48, la page fonctionne alors comme avant, sans bouton.
    loadUnreviewedIds(supabase),
  ]);
  const toReview = (id: string | number) => unreviewed?.has(String(id)) === true;
  const toReviewCount = (data ?? []).filter((r) => toReview(r.id)).length;

  const rows = (data ?? []).map((r) => ({
    id: r.id,
    // Telephone : nom, note et date, statut, action sur une ligne.
    card: {
      title: r.name ?? "",
      titleHref: `/admin/reviews/${r.id}/edit`,
      meta: [
        "★".repeat(r.rating ?? 0) + "☆".repeat(Math.max(0, 5 - (r.rating ?? 0))),
        formatDateOnly(r.review_date),
      ].join(" · "),
      sub: reviewSourceText(r) || undefined,
      badge: (
        <span
          className={`rounded-full px-2.5 py-1 font-mono text-[10px] uppercase tracking-[0.15em] ${
            r.is_published ? "bg-emerald-100 text-emerald-800" : "bg-[#3D4F63]/10 text-[#3D4F63]"
          }`}
        >
          {r.is_published ? t("status_published") : t("status_draft")}
        </span>
      ),
      actions: (
        <div className="flex flex-wrap gap-2">
          <Link href={`/admin/reviews/${r.id}/edit`} className="rounded border border-ink/20 text-[14px] text-ink">
            {t("edit")}
          </Link>
          {toReview(r.id) && <MarkReviewedButton id={String(r.id)} />}
        </div>
      ),
    },
    cells: [
      r.name ?? "",
      "★".repeat(r.rating ?? 0) + "☆".repeat(Math.max(0, 5 - (r.rating ?? 0))),
      formatDateOnly(r.review_date),
      <span
        key="status"
        className={`rounded-full px-2.5 py-1 font-mono text-[10px] uppercase tracking-[0.15em] ${
          r.is_published ? "bg-emerald-100 text-emerald-800" : "bg-[#3D4F63]/10 text-[#3D4F63]"
        }`}
      >
        {r.is_published ? t("status_published") : t("status_draft")}
      </span>,
      <div key="edit" className="flex flex-wrap items-center gap-2">
        <Link
          href={`/admin/reviews/${r.id}/edit`}
          className="rounded border border-[#3D4F63]/20 px-2.5 py-1 font-mono text-[10px] uppercase tracking-[0.2em] text-[#3D4F63] hover:border-[#e0af6e] hover:text-[#e0af6e]"
        >
          {t("edit")}
        </Link>
        {toReview(r.id) && <MarkReviewedButton id={String(r.id)} />}
      </div>,
    ],
  }));

  return (
    <div className="space-y-8">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="font-mono text-[11px] uppercase tracking-[0.3em] text-[#e0af6e]">
            {t("eyebrow")}
          </p>
          <h1 className="mt-2 font-display text-4xl font-bold text-[#3D4F63]">
            {t("title")}
          </h1>
          <p className="mt-1 text-sm text-[#3D4F63]/70">
            {t("count", { count: rows.length })}
            {toReviewCount > 0 && (
              <>
                {" · "}
                <span data-to-review-count={toReviewCount}>{t("to_review_count", { count: toReviewCount })}</span>
              </>
            )}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {toReviewCount > 0 && <MarkReviewedButton all />}
          <Link
            href="/admin/reviews/new"
            className="rounded-full bg-[#e0af6e] px-5 py-2.5 font-mono text-xs uppercase tracking-[0.2em] text-white hover:bg-[#9d6e44]"
          >
            {t("new_button")}
          </Link>
        </div>
      </header>

      <SimpleTable
        headers={[t("col_name"), t("col_rating"), t("col_date"), t("col_status"), t("col_actions")]}
        rows={rows}
        emptyText={t("empty")}
      />
    </div>
  );
}
