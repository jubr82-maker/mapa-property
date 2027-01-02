"use client";

// Chantier 2B : formulaire de signalement. Apres l'envoi, un administrateur
// qui n'est pas responsable voit seulement « Signalement transmis » : il ne
// recoit pas la reference et ne peut pas relire l'alerte.
import Link from "next/link";
import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { signalerAlerteAction } from "../actions";
import type { ContexteSignalement, ErreurAlerte } from "./regles";
import { DateField } from "@/components/ui/DateField";
import { BoutonFerme } from "@/components/admin/aide/BoutonFerme";

export function SignalementForm({ contexte, operationInitiale, estResponsable }: { contexte: ContexteSignalement; operationInitiale: string; estResponsable: boolean }) {
  const t = useTranslations("admin_alertes");
  const tl = useTranslations("admin_listes");
  const [personnes, setPersonnes] = useState<string[]>(contexte.partie_dossier_reference ? [contexte.partie_dossier_reference] : []);
  const [faits, setFaits] = useState("");
  const [operation, setOperation] = useState(operationInitiale);
  const [suspendue, setSuspendue] = useState(true);
  const [echeance, setEcheance] = useState(contexte.echeance ?? "");
  const [erreur, setErreur] = useState<ErreurAlerte | null>(null);
  const [transmis, setTransmis] = useState<{ reference: string | null } | null>(null);
  const [enCours, demarrer] = useTransition();

  const basculer = (ref: string) => setPersonnes((p) => (p.includes(ref) ? p.filter((x) => x !== ref) : [...p, ref]));

  const envoyer = () =>
    demarrer(async () => {
      setErreur(null);
      // Connexion coupee (audit IA25) : l'ecran le dit, la saisie reste.
      const r: Awaited<ReturnType<typeof signalerAlerteAction>> = await signalerAlerteAction({
        dossier: contexte.dossier_reference,
        affaire: contexte.affaire_reference,
        personnes,
        faits,
        operation_montant: operation,
        operation_suspendue: suspendue,
        echeance_operation: echeance || null,
      }).catch(() => ({ ok: false as const, erreur: "sans_reponse" as const }));
      if (r.ok) setTransmis({ reference: r.reference });
      else setErreur(r.erreur);
    });

  if (transmis) {
    return (
      <section className="k-section k-stack">
        <div className="k-band k-band-vert" role="status">
          <strong>{t("transmis")}</strong>
        </div>
        {estResponsable && transmis.reference ? (
          <div className="k-wrap">
            <Link className="k-btn" href={`/admin/conformite/alertes/${transmis.reference}`}>
              {t("voir_alerte", { ref: transmis.reference })}
            </Link>
          </div>
        ) : null}
      </section>
    );
  }

  return (
    <section className="k-section">
      <h2 className="k-h2">{t("s1_titre")}</h2>
      <div className="k-r k-rkv">
        <span>{t("l_dossier")}</span>
        <span className="k-wrap">
          {contexte.affaire_reference ? <span className="k-ref">{contexte.affaire_reference}</span> : null}
          {contexte.dossier_reference ? <span className="k-ref">{contexte.dossier_reference}</span> : null}
          {!contexte.affaire_reference && !contexte.dossier_reference ? <span>{t("sans_dossier")}</span> : null}
        </span>
      </div>
      <div className="k-r k-rkv">
        <span>{t("l_personnes")}</span>
        {contexte.parties.length ? (
          <span className="k-wrap">
            {contexte.parties.map((p) => (
              <label key={`${p.contact_reference}-${p.role}`} className="k-chip">
                <input type="checkbox" checked={personnes.includes(p.contact_reference)} onChange={() => basculer(p.contact_reference)} />
                {t("partie", { role: tl(`roles.${p.role}`), ref: p.contact_reference })}
              </label>
            ))}
          </span>
        ) : (
          <span className="k-note">{t("aucune_partie")}</span>
        )}
      </div>
      <div className="k-r k-rkv">
        <span>{t("l_faits")}</span>
        <textarea className="k-ta" rows={5} value={faits} maxLength={5000} placeholder={t("ph_faits")} aria-label={t("l_faits")} onChange={(e) => setFaits(e.target.value)} />
      </div>
      <div className="k-r k-rkv">
        <span>{t("l_operation")}</span>
        <input className="k-input" type="text" value={operation} maxLength={300} placeholder={t("ph_operation")} aria-label={t("l_operation")} onChange={(e) => setOperation(e.target.value)} />
      </div>
      <div className="k-r k-rkv">
        <span>{t("l_suspendue")}</span>
        <span className="k-wrap" role="group" aria-label={t("l_suspendue")}>
          <button type="button" className="k-chip" aria-pressed={suspendue} onClick={() => setSuspendue(true)}>
            {t("oui")}
          </button>
          <button type="button" className="k-chip" aria-pressed={!suspendue} onClick={() => setSuspendue(false)}>
            {t("non")}
          </button>
        </span>
      </div>
      <div className="k-r k-rkv">
        <span>{t("l_echeance")}</span>
        <DateField inputClassName="k-input" value={echeance} ariaLabel={t("l_echeance")} onChange={(v) => setEcheance(v)} />
      </div>
      <div className="k-wrap-lg" style={{ paddingTop: 16 }}>
        <BoutonFerme ferme={!faits.trim()} enCours={enCours} cle="conformite.texte_vide">
          <button type="button" className="k-btn k-btn-orange" onClick={envoyer} disabled={enCours || !faits.trim()}>
            {enCours ? t("en_cours_action") : t("btn_signaler")}
          </button>
        </BoutonFerme>
      </div>
      {erreur ? <p className="k-error" role="alert" style={{ marginTop: 10 }}>{t(`err.${erreur}`)}</p> : null}
    </section>
  );
}
