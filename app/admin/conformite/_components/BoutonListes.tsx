"use client";

// Espace conformite (dec. 2026) : « Telecharger les listes maintenant ».
// Anti double clic : bouton desactive pendant le telechargement, verrou
// local (un seul appel a la fois) et verrou du serveur (une demande toutes
// les 3 minutes au plus, listes-actions.ts). Resultat en clair pour chaque
// liste : nombre de personnes et entites et version, ou la raison de l'echec.
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { useLocale, useTranslations } from "next-intl";
import type { ResultatListeEcran } from "@/lib/conformite/sanctions/planification";
import { telechargerListesAction, type ResultatTelechargement } from "../listes-actions";
import { dateCourte, nombre } from "./format";
import { TexteEntier } from "@/components/ui/NomPropre";
import { BoutonFerme } from "@/components/admin/aide/BoutonFerme";

export function BoutonListes({ vif = false }: { vif?: boolean }) {
  const t = useTranslations("admin_conformite");
  const locale = useLocale();
  const router = useRouter();
  const verrou = useRef(false);
  const [resultat, setResultat] = useState<ResultatTelechargement | "echec" | null>(null);
  const [enCours, demarrer] = useTransition();

  const lancer = () => {
    if (verrou.current) return;
    verrou.current = true;
    setResultat(null);
    demarrer(async () => {
      try {
        const r = await telechargerListesAction();
        setResultat(r);
        if (r.ok) router.refresh();
      } catch {
        setResultat("echec");
      } finally {
        verrou.current = false;
      }
    });
  };

  const ligne = (r: ResultatListeEcran) => {
    const liste = t(`listes.${r.liste}`);
    if (!r.ok) return t("listes_action.echec", { liste, raison: t(`listes_action.raisons.${r.raison}`, { detail: r.detail ?? "" }) });
    const n = nombre(r.entrees, locale);
    const base = r.versionJour ? t("listes_action.ok", { liste, n, date: dateCourte(r.versionJour, locale) }) : t("listes_action.ok_sans_version", { liste, n });
    if (r.nouvelle) return base;
    return r.detailsCompletes ? `${base} (${t("listes_action.deja_a_jour")}, ${t("listes_action.details_completes")})` : `${base} (${t("listes_action.deja_a_jour")})`;
  };

  return (
    <div className="k-stack">
      <div className="k-wrap">
        <BoutonFerme enCours={enCours}>
          <button type="button" className={vif ? "k-btn k-btn-orange" : "k-btn"} onClick={lancer} disabled={enCours} aria-busy={enCours}>
            {enCours ? t("listes_action.en_cours") : t("listes_action.bouton")}
          </button>
        </BoutonFerme>
      </div>
      {resultat === "echec" && (
        <p className="k-error" role="alert">
          {t("listes_action.erreurs.echec")}
        </p>
      )}
      {resultat && resultat !== "echec" && !resultat.ok && (
        <p className="k-error" role="alert">
          {t(`listes_action.erreurs.${resultat.raison}`)}
        </p>
      )}
      {resultat && resultat !== "echec" && resultat.ok && (
        <ul className="k-stack" role="status" style={{ margin: 0, paddingLeft: 18 }}>
          {resultat.listes.map((r) => (
            <li key={r.liste} className={r.ok ? "k-success" : "k-error"}>
              <TexteEntier texte={ligne(r)} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
