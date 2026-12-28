// Un seul ecran (25 dec. 2026) : personne ne vient, ou les gens abandonnent,
// et a quelle question. Aucune donnee personnelle.
import { getTranslations } from "next-intl/server";
import { AidePage } from "@/components/admin/aide/AidePage";
import { requireAdminPage } from "@/lib/admin/require-admin";
import { Retour } from "@/app/admin/_k/Retour";
import { ADMIN_LOCALE } from "@/lib/datetime";
import { chargerParcours, VISITES_MIN } from "@/lib/pilotage/parcours-estimation";
import { formatPercent } from "@/lib/format/numbers";
import { supabaseService } from "@/lib/supabase-service";
import { TexteEntier } from "@/components/ui/NomPropre";

export const dynamic = "force-dynamic";
const JOURS = 30;

export default async function ParcoursEstimationPage() {
  await requireAdminPage();
  const t = await getTranslations({ locale: ADMIN_LOCALE, namespace: "admin_parcours_estimation" });
  const p = await chargerParcours(supabaseService(), JOURS);
  const pct = (x: number) => formatPercent(Math.round(x * 100), ADMIN_LOCALE);
  const max = Math.max(1, p.arrivees);
  const chiffres: [string, string][] = [
    [t("arrivees"), String(p.arrivees)],
    [t("debuts"), String(p.debuts)],
    [t("resultats"), String(p.resultats)],
    [t("rendez_vous"), String(p.rendezVous)],
    [t("demandes"), p.demandes === null ? "?" : String(p.demandes)],
  ];
  return (
    <>
    <AidePage route="/admin/estimations/parcours" />
    <div className="k-page">
      <header className="k-head">
        <div>
          <Retour parent="/admin/estimations" />
          <h1 className="k-h1 k-h1-xl">{t("titre")}</h1>
          <p className="k-sub"><TexteEntier texte={t("intro", { jours: JOURS })} /></p>
        </div>
      </header>
      {!p.disponible ? <p className="k-band k-band-jaune">{t("indisponible")}</p> : (
        <section className="k-section">
          <h2 className="k-h2">{t(`verdict_${p.verdict}`)}</h2>
          <p className="k-sub">
            {t(`verdict_${p.verdict}_detail`, { n: p.arrivees, min: VISITES_MIN, taux: pct(p.resultats / max) })}
            {p.verdict === "abandon" && p.pire ? ` ${t("pire", { etape: t(`etape_${p.pire}`) })}` : ""}
          </p>
        </section>
      )}
      <section className="k-section">
        <dl className="ks-chiffres">
          {chiffres.map(([k, v]) => <div key={k}><dt className="k-lbl">{k}</dt><dd>{v}</dd></div>)}
        </dl>
        <p className="k-note" style={{ marginTop: 16 }}>{t("limite")}</p>
      </section>
      <section className="k-section">
        <h2 className="k-h2">{t("par_question")}</h2>
        <ul className="ks-liste">
          {p.etapes.map((e) => (
            <li key={e.etape} className={p.pire === e.etape ? "ks-pire" : undefined}>
              <div className="ks-etape">
                <strong>{t(`etape_${e.etape}`)}</strong>
                <span>{t("arrets", { n: e.arrets, vues: e.vues, taux: pct(e.taux) })}</span>
                <span className="ks-barre" aria-hidden="true"><span style={{ width: `${Math.round((e.vues / max) * 100)}%` }} /></span>
              </div>
            </li>
          ))}
        </ul>
      </section>
    </div>
    </>
  );
}
