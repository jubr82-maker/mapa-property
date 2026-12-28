"use client";

// « Preparer dans Outlook » (C2, 27 dec. 2026) : depot du brouillon par une
// action serveur, et deux solutions de secours toujours presentes : copier
// l'e-mail mis en forme, ouvrir la messagerie avec destinataire et objet.
// Aucun de ces boutons n'envoie un e-mail.
import { useId, useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { BoutonFerme } from "@/components/admin/aide/BoutonFerme";
import { TexteEntier } from "@/components/ui/NomPropre";

/** `quand` : date de l'envoi ou du brouillon qui empeche d'en faire un autre. */
type Echec = { ok: false; erreur: string; quand?: { date: string; heure: string }; /** Texte a valider trouve dans le PDF. */ texte?: string };
export type EmailACopier = { ok: true; to: string; objet: string; html: string; text: string } | Echec;
export type ReponseDepot = { ok: true } | Echec;

type Props = {
  /** Interrupteur OUTLOOK_BROUILLONS_ACTIF, lu cote serveur (jamais une valeur secrete). */
  actif: boolean;
  /** E-mail complet, construit par le serveur. */
  preparer: () => Promise<EmailACopier>;
  deposer: () => Promise<ReponseDepot>;
  desactive?: boolean;
  /** Une piece jointe existe : la copie ne la porte pas, on le dit. */
  piece?: boolean;
  onDepose?: () => void;
};

export function BrouillonOutlook({ actif, preparer, deposer, desactive = false, piece = false, onDepose }: Props) {
  const t = useTranslations("admin_outlook");
  const idEteint = useId();
  const [enCours, demarrer] = useTransition();
  const [message, setMessage] = useState<string | null>(null);
  const erreur = (e: Echec) => (t.has(`erreur_${e.erreur}`) ? t(`erreur_${e.erreur}`, { ...(e.quand ?? { date: "?", heure: "?" }), texte: e.texte ?? "" }) : t("erreur_depot"));
  const lancer = (f: () => Promise<string>) =>
    demarrer(async () => {
      setMessage(null);
      setMessage(await f().catch(() => t("erreur_depot")));
    });

  const copier = () =>
    lancer(async () => {
      // Safari exige que l'ecriture commence pendant le geste : le contenu arrive en promesse.
      const p = preparer();
      const blob = async (type: "text/html" | "text/plain") => {
        const r = await p;
        if (!r.ok) throw new Error(r.erreur);
        return new Blob([type === "text/html" ? r.html : r.text], { type });
      };
      try {
        await navigator.clipboard.write([new ClipboardItem({ "text/html": blob("text/html"), "text/plain": blob("text/plain") })]);
        return t(piece ? "copie_faite_piece" : "copie_faite");
      } catch {
        const r = await p;
        return r.ok ? t("copie_refusee") : erreur(r);
      }
    });
  const ouvrir = () =>
    lancer(async () => {
      const r = await preparer();
      if (!r.ok) return erreur(r);
      window.location.href = `mailto:${encodeURIComponent(r.to)}?subject=${encodeURIComponent(r.objet)}`;
      return t("ouverture_faite");
    });

  return (
    <div className="kn-pile" data-outlook>
      <BoutonFerme ferme={desactive} cle="outlook.incomplet" enCours={enCours} className="ka-ferme-large">
      <div className="kn-rang">
        <button
          type="button"
          className="kn-btn kn-btn-3"
          disabled={!actif || desactive || enCours}
          aria-describedby={actif ? undefined : idEteint}
          onClick={() =>
            lancer(async () => {
              const r = await deposer();
              onDepose?.();
              if (!r.ok) return erreur(r);
              return t("depose");
            })
          }
        >
          {t("preparer")}
        </button>
        <button type="button" className="kn-btn kn-btn-2" disabled={desactive || enCours} onClick={copier}><span><TexteEntier texte={t("copier")} /></span></button>
        <button type="button" className="kn-btn kn-btn-2" disabled={desactive || enCours} onClick={ouvrir}>{t("ouvrir")}</button>
      </div>
      </BoutonFerme>
      {!actif ? <p id={idEteint} className="kn-note"><TexteEntier texte={t("eteint")} /></p> : null}
      <p role="status" className="kn-fort" hidden={!message}>{message}</p>
    </div>
  );
}
