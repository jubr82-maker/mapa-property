// Politique de securite du contenu : mode en cours et sources inconnues vues
// pendant les 7 derniers jours (etape 1, dec. 2026). Rouge s'il y en a.
import { getTranslations } from "next-intl/server";
import { ADMIN_LOCALE, formatDateTimeShort } from "@/lib/datetime";
import { cspStrictEnabled } from "@/lib/security/csp";
import { CSP_WATCH_DAYS, loadCspGaps } from "@/lib/security/csp-reports";
import { TexteEntier } from "@/components/ui/NomPropre";

export async function CspCard() {
  const t = await getTranslations({ locale: ADMIN_LOCALE, namespace: "admin_security" });
  const { available, gaps } = await loadCspGaps();
  const strict = cspStrictEnabled();
  return (
    <section className="max-w-xl rounded-2xl border border-[#3D4F63]/15 bg-white p-6">
      <h2 className="font-display text-xl font-bold text-[#3D4F63]">{t("csp_title")}</h2>
      <p className="mt-2 break-words text-sm text-[#3D4F63]"><TexteEntier texte={t("csp_intro")} /></p>
      <p className="mt-3 break-words rounded-md border-l-4 border-[#E0AF6E] bg-[#E0AF6E]/15 px-3 py-2 text-sm font-semibold text-[#3D4F63]">{t(strict ? "csp_mode_strict" : "csp_mode_report")}</p>
      {!available ? (
        <p className="mt-3 break-words text-sm text-[#3D4F63]"><TexteEntier texte={t("csp_not_ready")} /></p>
      ) : gaps.length === 0 ? (
        <p className="mt-3 break-words text-sm text-[#3D4F63]">{t("csp_none", { days: CSP_WATCH_DAYS })}</p>
      ) : (
        <div role="alert" className="mt-3 rounded-md border border-red-700 bg-red-50 p-3 text-sm text-red-800">
          <p className="break-words font-semibold">{t("csp_gaps", { count: gaps.length, days: CSP_WATCH_DAYS })}</p>
          <ul className="mt-2 space-y-1">
            {gaps.map((g) => (
              <li key={`${g.directive} ${g.source}`} className="break-all">
                {t("csp_gap", { source: g.source, directive: g.directive, count: g.hits, date: formatDateTimeShort(g.last_seen) })}
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
