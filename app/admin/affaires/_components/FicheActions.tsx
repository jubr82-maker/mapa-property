"use client";

// Chantier 2B (dec. 2026) : petits formulaires de la fiche d'une affaire
// (statut, ouverture d'un dossier, relance, controles avant signature,
// cloture). Chaque bouton appelle une action serveur gardee ; les refus
// arrivent en codes fermes, traduits ici.
import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { changerStatutAffaireAction } from "@/app/admin/conformite/actions";
import { STATUTS_AFFAIRE, type StatutAffaire } from "@/lib/conformite/listes";
import { enregistrerClotureAction, enregistrerControleAction, ouvrirDossierPartieAction, relancerPieceAction } from "../actions";
import { reponse } from "./commun";
import { DateField } from "@/components/ui/DateField";
import { BoutonFerme } from "@/components/admin/aide/BoutonFerme";
import { StatutExplique } from "@/components/admin/aide/StatutExplique";

const recharger = () => window.location.reload();

export function StatutSelect({ affaireId, statut }: { affaireId: string; statut: StatutAffaire }) {
  const t = useTranslations("admin_affaires");
  const tl = useTranslations("admin_listes");
  const [choix, setChoix] = useState<StatutAffaire>(statut);
  const [msg, setMsg] = useState<string | null>(null);
  const [enCours, demarrer] = useTransition();
  const valider = () => {
    setMsg(null);
    demarrer(async () => {
      const r = await reponse(changerStatutAffaireAction({ affaireId, statut: choix }));
      if (r.ok) return recharger();
      if (r.raison === "bloque") setMsg(t("fiche.statut.bloque", { n: r.raisons.length }));
      else setMsg(t(`erreurs.${r.raison}`));
    });
  };
  return (
    <div className="k-wrap-lg">
      <label className="k-field" style={{ flexDirection: "row", alignItems: "center", gap: 10, flex: "0 1 360px" }}>
        <span className="k-lbl">{t("fiche.statut.libelle")}</span>
        <select className="k-select" value={choix} onChange={(e) => setChoix(e.target.value as StatutAffaire)}>
          {STATUTS_AFFAIRE.map((s) => (
            <option key={s.code} value={s.code}>
              {tl(`statuts_affaire.${s.code}`)}
            </option>
          ))}
        </select>
      </label>
      <BoutonFerme ferme={choix === statut} cle="affaires.statut_actuel" enCours={enCours}>
        <button type="button" className="k-btn k-btn-sm" onClick={valider} disabled={enCours || choix === statut}>
          {t("fiche.statut.changer")}
        </button>
      </BoutonFerme>
      <StatutExplique statut={`affaires.${statut}`}><strong>{tl(`statuts_affaire.${statut}`)}</strong></StatutExplique>
      {msg ? <p className="k-error" role="alert">{msg}</p> : null}
    </div>
  );
}

export function OuvrirDossierBouton({ partieId }: { partieId: string }) {
  const t = useTranslations("admin_affaires");
  const [msg, setMsg] = useState<string | null>(null);
  const [enCours, demarrer] = useTransition();
  const ouvrirDossier = () => {
    setMsg(null);
    demarrer(async () => {
      const r = await reponse(ouvrirDossierPartieAction({ partieId }));
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- vue rendue aussi hors de Next (captures) : pas de routeur monte
      if (r.ok) window.location.assign(`/admin/conformite/dossiers/${r.reference}`);
      else setMsg(t(`erreurs.${r.raison}`));
    });
  };
  return (
    <span className="k-wrap">
      <BoutonFerme enCours={enCours}>
        <button type="button" className="k-btn k-btn-sm k-btn-orange" onClick={ouvrirDossier} disabled={enCours}>
          {t("fiche.parties.ouvrir_dossier")}
        </button>
      </BoutonFerme>
      {msg ? <span className="k-error" role="alert">{msg}</span> : null}
    </span>
  );
}

export function RelancerBouton({ pieceId }: { pieceId: string }) {
  const t = useTranslations("admin_affaires");
  const [msg, setMsg] = useState<string | null>(null);
  const [enCours, demarrer] = useTransition();
  const relancer = () => {
    setMsg(null);
    demarrer(async () => {
      const r = await reponse(relancerPieceAction({ pieceId }));
      if (!r.ok) return setMsg(t(`erreurs.${r.raison}`));
      // Ouvre la messagerie avec l'e-mail prerempli : rien ne part sans relecture.
      window.location.href = r.mailto;
      setMsg(t("fiche.manquantes.relance_notee"));
    });
  };
  return (
    <span className="k-wrap">
      <BoutonFerme enCours={enCours}>
        <button type="button" className="k-btn k-btn-sm" onClick={relancer} disabled={enCours}>
          {t("fiche.manquantes.relancer")}
        </button>
      </BoutonFerme>
      {msg ? <span className="k-note" role="status">{msg}</span> : null}
    </span>
  );
}

export function ControleOuiNon({ affaireId, champ, valeur }: { affaireId: string; champ: "prix_conforme_marche" | "flux_paiement_coherents"; valeur: boolean | null }) {
  const t = useTranslations("admin_affaires");
  const [msg, setMsg] = useState<string | null>(null);
  const [enCours, demarrer] = useTransition();
  const choisir = (v: boolean) => {
    setMsg(null);
    demarrer(async () => {
      const r = await reponse(enregistrerControleAction({ affaireId, champ, valeur: valeur === v ? null : v }));
      if (r.ok) recharger();
      else setMsg(t(`erreurs.${r.raison}`));
    });
  };
  return (
    <span className="k-wrap">
      <BoutonFerme enCours={enCours}>
        <span className="k-wrap">
          <button type="button" className="k-chip" aria-pressed={valeur === true} onClick={() => choisir(true)} disabled={enCours}>
            {t("commun.oui")}
          </button>
          <button type="button" className="k-chip" aria-pressed={valeur === false} onClick={() => choisir(false)} disabled={enCours}>
            {t("commun.non")}
          </button>
        </span>
      </BoutonFerme>
      {msg ? <span className="k-error" role="alert">{msg}</span> : null}
    </span>
  );
}

export function ClotureForm({ affaireId, dateActe, finRelation }: { affaireId: string; dateActe: string | null; finRelation: string | null }) {
  const t = useTranslations("admin_affaires");
  const [msg, setMsg] = useState<string | null>(null);
  const [enCours, demarrer] = useTransition();
  const enregistrer = (form: FormData) => {
    setMsg(null);
    demarrer(async () => {
      const r = await reponse(enregistrerClotureAction({ affaireId, dateActe: String(form.get("acte") ?? "") || null, finRelation: String(form.get("fin") ?? "") || null }));
      if (r.ok) recharger();
      else setMsg(t(`erreurs.${r.raison}`));
    });
  };
  return (
    <form action={enregistrer} className="k-wrap-lg">
      <label className="k-field">
        <span className="k-lbl">{t("fiche.cloture.date_acte")}</span>
        <DateField name="acte" inputClassName="k-input" defaultValue={dateActe ?? ""} />
      </label>
      <label className="k-field">
        <span className="k-lbl">{t("fiche.cloture.fin_relation")}</span>
        <DateField name="fin" inputClassName="k-input" defaultValue={finRelation ?? ""} />
      </label>
      <BoutonFerme enCours={enCours}>
        <button type="submit" className="k-btn k-btn-sm" disabled={enCours}>
          {t("commun.enregistrer")}
        </button>
      </BoutonFerme>
      {msg ? <p className="k-error" role="alert">{msg}</p> : null}
    </form>
  );
}
