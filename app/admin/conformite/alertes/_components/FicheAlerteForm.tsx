"use client";

// Chantier 2B : sections 1 a 3 de l'alerte (maquette 6). Etat local, puis
// enregistrement par l'action serveur (responsable ou suppleant, verifie
// cote serveur). Le resume goAML est un texte a copier : rien n'est envoye.
import Link from "next/link";
import { useId, useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { formatDateTimeShort } from "@/lib/datetime";
import { nomAdmin } from "@/lib/admin/nom-admin";
import type { DecisionAlerte } from "@/lib/conformite/listes";
import { enregistrerAlerteAction, preparerResumeGoamlAction } from "../actions";
import { dateCourte, DECISIONS_PRISES, URL_GOAML, type ErreurAlerte, type FicheAlerte } from "./regles";
import { TexteEntier } from "@/components/ui/NomPropre";
import { DateField } from "@/components/ui/DateField";
import { BoutonFerme } from "@/components/admin/aide/BoutonFerme";

export function FicheAlerteForm({ fiche }: { fiche: FicheAlerte }) {
  const t = useTranslations("admin_alertes");
  const tl = useTranslations("admin_listes");
  const [suspendue, setSuspendue] = useState(fiche.operation_suspendue);
  const [analyse, setAnalyse] = useState(fiche.analyse ?? "");
  const [decision, setDecision] = useState<DecisionAlerte>(fiche.decision);
  const [motifs, setMotifs] = useState(fiche.motifs ?? "");
  const [dateGoaml, setDateGoaml] = useState(fiche.declaration_goaml_le ?? "");
  const [refGoaml, setRefGoaml] = useState(fiche.reference_goaml ?? "");
  const [instructions, setInstructions] = useState(fiche.instructions_crf ?? "");
  const [suite, setSuite] = useState(fiche.suite ?? "");
  const [cloturer, setCloturer] = useState(false);
  const [erreur, setErreur] = useState<ErreurAlerte | null>(null);
  const [enregistre, setEnregistre] = useState(false);
  const [resume, setResume] = useState<string | null>(null);
  const [copie, setCopie] = useState<boolean | null>(null);
  const [enCours, demarrer] = useTransition();
  const idAide = useId();
  const close = fiche.statut === "close";

  const changer = <T,>(f: (v: T) => void) => (v: T) => {
    f(v);
    setEnregistre(false);
    setErreur(null);
  };

  const enregistrer = () =>
    demarrer(async () => {
      setErreur(null);
      setEnregistre(false);
      // Connexion coupee (audit IA25) : l'ecran le dit, la saisie reste.
      const r: Awaited<ReturnType<typeof enregistrerAlerteAction>> = await enregistrerAlerteAction({
        reference: fiche.reference,
        operation_suspendue: suspendue,
        analyse,
        decision,
        motifs,
        declaration_goaml_le: dateGoaml || null,
        reference_goaml: refGoaml,
        instructions_crf: instructions,
        suite,
        cloturer: cloturer && !close,
      }).catch(() => ({ ok: false as const, erreur: "sans_reponse" as const }));
      if (r.ok) setEnregistre(true);
      else setErreur(r.erreur);
    });

  const preparerResume = () =>
    demarrer(async () => {
      setErreur(null);
      setCopie(null);
      // Un ancien resume ne reste pas a l'ecran a cote d'une erreur.
      setResume(null);
      const r: Awaited<ReturnType<typeof preparerResumeGoamlAction>> = await preparerResumeGoamlAction(fiche.reference).catch(() => ({ ok: false as const, erreur: "resume" as const }));
      if (r.ok) setResume(r.texte);
      else setErreur(r.erreur);
    });

  const copier = async () => {
    if (!resume) return;
    try {
      await navigator.clipboard.writeText(resume);
      setCopie(true);
    } catch {
      setCopie(false);
    }
  };

  const role = (code: string | null) => (code ? tl(`roles.${code}`) : t("role_inconnu"));
  const autres = fiche.personnes.filter((p) => p.reference !== fiche.partie_dossier?.reference);

  return (
    <>
      <section className="k-section">
        <h2 className="k-h2">{t("s1_titre")}</h2>
        <div className="k-r k-rkv">
          <span>{t("l_date_par")}</span>
          <span>{t("date_par", { date: formatDateTimeShort(fiche.signale_le), qui: fiche.signale_par_nom || nomAdmin(fiche.signale_par) })}</span>
        </div>
        <div className="k-r k-rkv">
          <span>{t("l_dossier")}</span>
          <span className="k-wrap">
            {fiche.affaire_reference ? (
              <Link className="k-a" href={`/admin/affaires/${fiche.affaire_reference}`}>
                {fiche.affaire_reference}
              </Link>
            ) : null}
            {fiche.partie_dossier ? <span>{t("partie", { role: role(fiche.partie_dossier.role), ref: fiche.partie_dossier.reference })}</span> : null}
            {fiche.partie_dossier ? (
              <Link className="k-a" href={`/admin/contacts/${fiche.partie_dossier.reference}/kyc/decision#section-doute`}>
                <TexteEntier texte={t("fiche_kyc")} />
              </Link>
            ) : null}
            {fiche.dossier_reference ? (
              <Link className="k-a" href={`/admin/conformite/dossiers/${fiche.dossier_reference}`}>
                {fiche.dossier_reference}
              </Link>
            ) : null}
            {!fiche.affaire_reference && !fiche.dossier_reference ? <span>{t("sans_dossier")}</span> : null}
          </span>
        </div>
        {autres.length ? (
          <div className="k-r k-rkv">
            <span>{t("l_personnes")}</span>
            <span>{autres.map((p) => t("partie", { role: role(p.role), ref: p.reference })).join(" · ")}</span>
          </div>
        ) : null}
        <div className="k-r k-rkv">
          <span>{t("l_operation")}</span>
          <span>{fiche.operation_montant || t("non_renseigne")}</span>
        </div>
        <div className="k-r k-rkv">
          <span>{t("l_faits")}</span>
          <p className="k-ta k-al-texte">{fiche.faits || t("non_renseigne")}</p>
        </div>
        <div className="k-r k-rkv">
          <span>{t("l_suspendue")}</span>
          <span className="k-wrap" role="group" aria-label={t("l_suspendue")}>
            <button type="button" className="k-chip" aria-pressed={suspendue} onClick={() => changer(setSuspendue)(true)}>
              {t("oui")}
            </button>
            <button type="button" className="k-chip" aria-pressed={!suspendue} onClick={() => changer(setSuspendue)(false)}>
              {t("non")}
            </button>
          </span>
        </div>
        <div className="k-r k-rkv">
          <span>{t("l_echeance")}</span>
          <span>{fiche.echeance_operation ? t("echeance_le", { date: dateCourte(fiche.echeance_operation) }) : t("non_renseigne")}</span>
        </div>
        {fiche.illisible ? <p className="k-error">{t("illisible")}</p> : null}
      </section>

      <section className="k-section">
        <h2 className="k-h2">{t("s2_titre")}</h2>
        <p className="k-sub">{t("s2_sub")}</p>
        <textarea className="k-ta" rows={4} value={analyse} maxLength={5000} aria-label={t("s2_titre")} onChange={(e) => changer(setAnalyse)(e.target.value)} />
      </section>

      <section className="k-section">
        <h2 className="k-h2">{t("s3_titre")}</h2>
        <div className="k-r k-rkv">
          <span>{t("l_decision")}</span>
          <span className="k-wrap" role="group" aria-label={t("l_decision")}>
            {DECISIONS_PRISES.map((code) => (
              <button
                key={code}
                type="button"
                className="k-chip"
                aria-pressed={decision === code}
                onClick={() => changer(setDecision)(decision === code && !close ? "en_analyse" : code)}
              >
                {t(`decision_choix.${code}`)}
              </button>
            ))}
          </span>
        </div>
        <div className="k-r k-rkv">
          <span>{t("l_motifs")}</span>
          <textarea className="k-ta" rows={3} value={motifs} maxLength={5000} aria-label={t("l_motifs")} onChange={(e) => changer(setMotifs)(e.target.value)} />
        </div>
        <div className="k-r k-rkv">
          <span>{t("l_goaml")}</span>
          <span className="k-stack">
            <span className="k-al-duo">
              <DateField inputClassName="k-input" value={dateGoaml} ariaLabel={t("ph_goaml_date")} onChange={(v) => changer(setDateGoaml)(v)} />
              <input className="k-input" type="text" value={refGoaml} maxLength={100} placeholder={t("ph_goaml_ref")} aria-label={t("ph_goaml_ref")} onChange={(e) => changer(setRefGoaml)(e.target.value)} />
            </span>
            {!dateGoaml && !refGoaml ? <span className="k-note">{t("aide_goaml")}</span> : null}
          </span>
        </div>
        <div className="k-r k-rkv">
          <span><TexteEntier texte={t("l_crf")} /></span>
          <span className="k-al-duo">
            <textarea className="k-ta" rows={3} value={instructions} maxLength={5000} placeholder={t("ph_instructions")} aria-label={t("ph_instructions")} onChange={(e) => changer(setInstructions)(e.target.value)} />
            <textarea className="k-ta" rows={3} value={suite} maxLength={5000} placeholder={t("ph_suite")} aria-label={t("ph_suite")} onChange={(e) => changer(setSuite)(e.target.value)} />
          </span>
        </div>
        <div className="k-r k-rkv">
          <span>{t("l_cloture")}</span>
          {close ? (
            <span className="k-ok">{t("close_le", { date: dateCourte(fiche.cloture_le) })}</span>
          ) : (
            <span className="k-stack">
              <button
                type="button"
                className="k-chip"
                aria-pressed={cloturer}
                disabled={decision === "en_analyse"}
                aria-describedby={idAide}
                data-raison-ecrite
                onClick={() => changer(setCloturer)(!cloturer)}
              >
                {t("cloturer")}
              </button>
              <span id={idAide} className="k-note">{t("cloture_aide")}</span>
            </span>
          )}
        </div>
        <div className="k-wrap-lg" style={{ paddingTop: 16 }}>
          <BoutonFerme enCours={enCours}>
            <span className="k-wrap-lg">
              <button type="button" className="k-btn k-btn-ecrire" onClick={enregistrer} disabled={enCours}>
                {enCours ? t("en_cours_action") : t("enregistrer")}
              </button>
              <button type="button" className="k-btn" onClick={preparerResume} disabled={enCours}>
                {t("btn_resume")}
              </button>
            </span>
          </BoutonFerme>
          <a className="k-btn k-btn-jaune" href={URL_GOAML} target="_blank" rel="noopener noreferrer">
            {t("btn_goaml")}
          </a>
        </div>
        <p className="k-sub" style={{ marginTop: 10 }}>{t("resume_note")}</p>
        {erreur ? <p className="k-error" role="alert">{t(`err.${erreur}`)}</p> : null}
        {enregistre ? <p className="k-success" role="status">{t("enregistre")}</p> : null}
        {resume !== null ? (
          <div className="k-stack" style={{ marginTop: 12 }}>
            <p className="k-lbl">{t("resume_titre")}</p>
            <textarea className="k-ta k-al-resume" readOnly value={resume} aria-label={t("resume_titre")} onFocus={(e) => e.currentTarget.select()} />
            <div className="k-wrap">
              <button type="button" className="k-btn k-btn-sm" onClick={copier}>
                {t("copier")}
              </button>
              {copie ? <span className="k-success" role="status">{t("copie")}</span> : null}
              {copie === false ? <span className="k-error" role="alert"><TexteEntier texte={t("copie_echec")} /></span> : null}
            </div>
          </div>
        ) : null}
      </section>
    </>
  );
}
