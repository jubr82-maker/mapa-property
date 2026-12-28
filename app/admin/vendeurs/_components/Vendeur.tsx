"use client";

// Statut d'un vendeur et relance a relire (25 dec. 2026).
import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import type { StatutVendeur } from "@/lib/crm/vendeurs";
import { ecarterRelanceAction, ecarterRelanceCrmAction, envoyerRelanceAction, envoyerRelanceCrmAction, partiAilleursAction, statutAction } from "../actions";
import { BoutonFerme } from "@/components/admin/aide/BoutonFerme";
import { TexteEntier } from "@/components/ui/NomPropre";

const STATUTS: StatutVendeur[] = ["a_rappeler", "rappele", "parti_ailleurs", "clos"];

function useEnvoi() {
  const t = useTranslations("admin_vendeurs");
  const [erreur, setErreur] = useState<string | null>(null);
  const [enCours, demarrer] = useTransition();
  const faire = (fn: () => Promise<{ ok: boolean; erreur?: string }>) =>
    demarrer(async () => {
      const r = await fn().catch(() => ({ ok: false, erreur: "echec" }));
      setErreur(r.ok ? null : t(`erreur_${r.erreur ?? "echec"}`));
    });
  return { t, erreur, enCours, faire };
}

export function ChoixStatut({ id, statut }: { id: string; statut: StatutVendeur }) {
  const { t, erreur, enCours, faire } = useEnvoi();
  return (
    <span className="ks-statut">
      <label>
        <span className="k-lbl">{t("statut")}</span>
        <select className="k-select" value={statut} disabled={enCours} onChange={(e) => { const v = e.target.value; faire(() => statutAction(id, v)); }}>
          {STATUTS.map((s) => <option key={s} value={s}>{t(`statut_${s}`)}</option>)}
        </select>
      </label>
      {erreur ? <span className="k-error" role="alert">{erreur}</span> : null}
    </span>
  );
}

/** `crm` : relance d'un contact du CRM parti ailleurs (D3), sinon d'une estimation. */
export function Relance({ id, palier, objet, corps, crm = false }: { id: string; palier: string; objet: string; corps: string; crm?: boolean }) {
  const { t, erreur, enCours, faire } = useEnvoi();
  const [o, setO] = useState(objet);
  const [c, setC] = useState(corps);
  return (
    <details className="ks-relance">
      <summary className="k-a"><span><TexteEntier texte={t("relire")} /></span></summary>
      <div className="ks-form">
        <label className="k-field"><span className="k-lbl">{t("objet")}</span><input className="k-input" value={o} maxLength={150} onChange={(e) => setO(e.target.value)} /></label>
        <label className="k-field"><span className="k-lbl">{t("texte")}</span><textarea className="k-ta" rows={10} value={c} maxLength={3000} onChange={(e) => setC(e.target.value)} /></label>
        <p className="k-note">{t("texte_aide")}</p>
        <BoutonFerme enCours={enCours} className="ka-ferme-large">
        <div className="ks-actions">
          <button type="button" className="k-btn" disabled={enCours} onClick={() => { if (window.confirm(t("confirmer"))) faire(() => (crm ? envoyerRelanceCrmAction : envoyerRelanceAction)({ id, palier, objet: o, corps: c })); }}>{t("envoyer")}</button>
          <button type="button" className="k-btn k-btn-ghost" disabled={enCours} onClick={() => faire(() => (crm ? ecarterRelanceCrmAction : ecarterRelanceAction)(id, palier))}>{t("ecarter")}</button>
        </div>
        </BoutonFerme>
        {erreur ? <p className="k-error" role="alert">{erreur}</p> : null}
      </div>
    </details>
  );
}

/** Fiche contact vendeur ou bailleur : « Parti ailleurs » (D3, 26 dec. 2026). */
export function PartiAilleurs({ contactId, depuis }: { contactId: string; depuis: string | null }) {
  const { t, erreur, enCours, faire } = useEnvoi();
  return (
    <span className="ks-statut" data-parti-ailleurs>
      <BoutonFerme enCours={enCours}><button type="button" className="k-btn k-btn-ghost" disabled={enCours} onClick={() => faire(() => partiAilleursAction(contactId, !depuis))}>{depuis ? t("crm_plus_parti") : t("crm_marquer_parti")}</button></BoutonFerme>
      {erreur ? <span className="k-error" role="alert">{erreur}</span> : null}
    </span>
  );
}
