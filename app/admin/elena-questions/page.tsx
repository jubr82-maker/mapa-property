// Questions sans bonne reponse d'Elena (etape 0, dec. 2026) : la question
// telle que notee (MASQUEE : e-mail, telephone, adresse, IBAN, nom), la
// date, la langue. « Rédiger une réponse validée » ouvre le formulaire des
// questions frequentes, page Elena, avec la question deja remplie : la
// reponse enregistree alimente la base des reponses validees.
import { getTranslations } from "next-intl/server";
import { requireAdminPage } from "@/lib/admin/require-admin";
import { ADMIN_LOCALE } from "@/lib/datetime";
import { supabaseService } from "@/lib/supabase-service";
import { Empty, GoLink, PageHeader, Pill, Section } from "@/components/admin/pilotage/ui";
import { AidePage } from "@/components/admin/aide/AidePage";
import { ErreurExpliquee } from "@/components/admin/aide/ErreurExpliquee";
import { ListeVide } from "@/components/admin/aide/ListeVide";
import { MarkHandledButton } from "@/components/admin/elena/MarkHandledButton";

import { Valeur } from "@/components/ui/Valeur";
export const dynamic = "force-dynamic";

type Row = { id: number | string; created_at: string; locale: string; question_masked: string; handled_at: string | null };

export default async function ElenaQuestionsPage() {
  await requireAdminPage();
  const t = await getTranslations({ locale: ADMIN_LOCALE, namespace: "admin_elena_questions" });
  const { data, error } = await supabaseService()
    .from("elena_unanswered")
    .select("id,created_at,locale,question_masked,handled_at")
    .order("created_at", { ascending: false })
    .limit(300);
  const rows = (data ?? []) as Row[];
  const open = rows.filter((r) => !r.handled_at);
  const done = rows.filter((r) => r.handled_at).slice(0, 50);
  const draftHref = (r: Row) => `/admin/faq/new?page=elena&lang=${encodeURIComponent(r.locale)}&question=${encodeURIComponent(r.question_masked)}`;

  return (
    <>
    <AidePage route="/admin/elena-questions" />
    <div className="space-y-10">
      <PageHeader eyebrow={t("eyebrow")} title={t("title")} intro={t("intro")} />
      {error ? (
        <div>
          <Empty>{t("not_ready")}</Empty>
          <ErreurExpliquee cle="commun.lecture" suite />
        </div>
      ) : (
        <>
          <Section title={t("open_title", { count: open.length })}>
            {open.length === 0 ? (
              <ListeVide cle="elena.a_traiter" />
            ) : (
              <ul className="space-y-3" data-elena-unanswered>
                {open.map((r) => (
                  <li key={r.id} className="space-y-2 rounded-2xl border border-ink/15 bg-bg-soft p-4">
                    <p className="break-words text-base text-ink">{r.question_masked}</p>
                    <p className="flex flex-wrap items-center gap-2 text-xs text-ink-mid">
                      <Pill tone="neutral">{t(`lang_${r.locale === "en" || r.locale === "de" ? r.locale : "fr"}`)}</Pill>
                      <span><Valeur type="dateHeureCourte" valeur={r.created_at} /></span>
                    </p>
                    <div className="flex flex-wrap items-center gap-4">
                      <GoLink href={draftHref(r)}>{t("draft")}</GoLink>
                      <MarkHandledButton id={String(r.id)} />
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Section>
          {done.length ? (
            <Section title={t("done_title")}>
              <ul className="space-y-2">
                {done.map((r) => (
                  <li key={r.id} className="break-words text-sm text-ink-mid">
                    <Valeur type="dateHeureCourte" valeur={r.created_at} /> : {r.question_masked}
                  </li>
                ))}
              </ul>
            </Section>
          ) : null}
        </>
      )}
    </div>
    </>
  );
}
