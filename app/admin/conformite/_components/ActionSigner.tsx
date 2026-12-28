"use client";

// Espace conformite (dec. 2026) : action d'un document du gerant
// (nomination, politique, evaluation des risques). Un clic ouvre :
//   1. le document prerempli a telecharger (PDF a remplir et Word, modeles
//      07 et 08) ;
//   2. le depot de la version signee : fichier, date de signature, nom du
//      signataire (et version de la politique). Le fichier part seulement
//      vers l'action serveur, qui le chiffre avant de le ranger.
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition, type FormEvent } from "react";
import { useLocale, useTranslations } from "next-intl";
import { lienModele, TAILLE_MAX_SIGNE, type CleDocumentSigne } from "@/lib/conformite/ecrans/signatures";
import { deposerDocumentSigneAction } from "../documents-actions";
import { dateCourte } from "./format";
import { TexteEntier } from "@/components/ui/NomPropre";
import { DateField } from "@/components/ui/DateField";
import { BoutonFerme } from "@/components/admin/aide/BoutonFerme";

export function ActionSigner({ document, libelle, signataire, ouvert = false, aujourdhui, discret = false }: { document: CleDocumentSigne; libelle: string; signataire: string; ouvert?: boolean; aujourdhui: string; discret?: boolean }) {
  const t = useTranslations("admin_conformite");
  const router = useRouter();
  const formRef = useRef<HTMLFormElement>(null);
  const [message, setMessage] = useState<{ ok: boolean; texte: string } | null>(null);
  const [enCours, demarrer] = useTransition();
  const locale = useLocale();
  // Verrou immediat : deux appuis au meme instant n'envoient qu'un depot.
  const verrou = useRef(false);

  const deposer = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (enCours || verrou.current) return;
    setMessage(null);
    const form = new FormData(e.currentTarget);
    form.set("document", document);
    // Trop gros : refuse ici, sinon l'hebergeur coupe la requete sans message clair.
    const f = form.get("fichier");
    if (f instanceof Blob && f.size > TAILLE_MAX_SIGNE) {
      setMessage({ ok: false, texte: t("actions.panneau.erreurs.fichier_trop_gros") });
      return;
    }
    verrou.current = true;
    demarrer(async () => {
      try {
        const r = await deposerDocumentSigneAction(form);
        if (r.ok) {
          formRef.current?.reset();
          setMessage({ ok: true, texte: t("actions.panneau.ok", { date: dateCourte(r.signeLe, locale), nom: r.signataire }) });
          router.refresh();
        } else setMessage({ ok: false, texte: t(`actions.panneau.erreurs.${r.raison}`) });
      } catch {
        setMessage({ ok: false, texte: t("actions.panneau.erreurs.echec") });
      } finally {
        verrou.current = false;
      }
    });
  };

  return (
    <details className="k-action" open={ouvert} id={discret ? undefined : `action-${document}`}>
      <summary className={discret ? "k-btn k-btn-ghost k-btn-sm" : "k-btn k-btn-orange"}>
        <span><TexteEntier texte={libelle} /></span>
      </summary>
      <div className="k-stack k-action-corps">
        <p className="k-lbl">{t("actions.panneau.etape1")}</p>
        <div className="k-wrap">
          <a className="k-btn k-btn-ghost k-btn-sm" href={lienModele(document, "pdf")} download>
            {t("actions.panneau.pdf")}
          </a>
          <a className="k-btn k-btn-ghost k-btn-sm" href={lienModele(document, "docx")} download>
            {t("actions.panneau.word")}
          </a>
        </div>
        <p className="k-lbl">{t("actions.panneau.etape2")}</p>
        <form ref={formRef} className="k-stack" onSubmit={deposer}>
          <div className="k-grid-fields">
            <label className="k-field">
              <span className="k-lbl">{t("actions.panneau.fichier")}</span>
              <input className="k-input" type="file" name="fichier" accept="application/pdf,image/jpeg,image/png" required />
            </label>
            <label className="k-field">
              <span className="k-lbl">{t("actions.panneau.signe_le")}</span>
              <DateField inputClassName="k-input" name="signe_le" max={aujourdhui} required />
            </label>
            <label className="k-field">
              <span className="k-lbl">{t("actions.panneau.signataire")}</span>
              <input className="k-input" type="text" name="signataire" defaultValue={signataire} maxLength={120} required autoComplete="off" />
            </label>
            {document === "politique" && (
              <label className="k-field">
                <span className="k-lbl">{t("actions.panneau.version")}</span>
                <input className="k-input" type="text" name="version" maxLength={40} autoComplete="off" />
              </label>
            )}
          </div>
          <div className="k-wrap">
            <BoutonFerme enCours={enCours}>
              <button type="submit" className="k-btn" disabled={enCours} aria-busy={enCours}>
                {enCours ? t("actions.panneau.en_cours") : t("actions.panneau.deposer")}
              </button>
            </BoutonFerme>
          </div>
          {message && (
            <p className={message.ok ? "k-success" : "k-error"} role={message.ok ? "status" : "alert"}>
              {message.texte}
            </p>
          )}
          <p className="k-note">{t("actions.panneau.note")}</p>
        </form>
      </div>
    </details>
  );
}
