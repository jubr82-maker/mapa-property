"use client";

// E-mails clients (24 dec. 2026) : deux reglages de la fiche (SQL 61).
//   - « Client : transaction conclue avec MAPA Property » (activer, retirer) :
//     confirmation avant d'activer, trace datee au journal par le serveur ;
//   - « Je le connais personnellement » (oui, non) : version « Personnel »
//     des e-mails.
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { BoutonFerme } from "@/components/admin/aide/BoutonFerme";
import { ErreurExpliquee } from "@/components/admin/aide/ErreurExpliquee";
import { TexteEntier } from "@/components/ui/NomPropre";
import { clientMapaAction, connuPersoAction } from "../actions";

type Props = {
  reference: string;
  sql61: boolean;
  clientMapa: boolean;
  /** Marque le (date courte) et par qui. */
  clientMapaDepuis: string | null;
  clientMapaPar: string | null;
  /** Client par une affaire conclue dans le CRM (sans marquage). */
  clientAffaire: boolean;
  connu: boolean;
  refus: boolean;
};

export function MarquagesEmails({ reference, sql61, clientMapa, clientMapaDepuis, clientMapaPar, clientAffaire, connu, refus }: Props) {
  const t = useTranslations("admin_emails");
  const router = useRouter();
  const [enCours, demarrer] = useTransition();
  const [confirmer, setConfirmer] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; texte: string } | null>(null);
  const erreur = (c: string) => (t.has(`erreur.${c}`) ? t(`erreur.${c}`) : t("erreur.inconnue"));
  const lancer = (fn: () => Promise<{ ok: true } | { ok: false; erreur: string }>, ok: string) => demarrer(async () => {
    setMessage(null);
    const r = await fn().catch(() => ({ ok: false as const, erreur: "inconnue" }));
    setConfirmer(false);
    if (!r.ok) return setMessage({ ok: false, texte: erreur(r.erreur) });
    setMessage({ ok: true, texte: ok });
    router.refresh();
  });

  if (!sql61) return <p className="k-band k-band-jaune">{t("etat_sql61")}</p>;

  return (
    <div className="k-stack kc-marquages">
      <div className="kc-marquage">
        <span className="k-lbl">{t("client_mapa")}</span>
        {clientMapa ? (
          <p className="k-note" style={{ margin: 0 }}>{t("client_mapa_depuis", { date: clientMapaDepuis ?? "", par: clientMapaPar ?? "" })}</p>
        ) : clientAffaire ? (
          <p className="k-note" style={{ margin: 0 }}>{t("client_affaire")}</p>
        ) : null}
        {refus ? <p className="k-note" style={{ margin: 0 }}><TexteEntier texte={t("client_refus_bloque")} /></p> : null}
        {!confirmer ? (
          <div className="ke-actions">
            <BoutonFerme enCours={enCours}>
            <button type="button" className="k-chip kc-bascule" aria-pressed={clientMapa} disabled={enCours} onClick={() => (clientMapa ? lancer(() => clientMapaAction(reference, false), t("client_mapa_retire")) : setConfirmer(true))}>
              {t(clientMapa ? "client_mapa_retirer" : "client_mapa_activer")}
            </button>
            </BoutonFerme>
          </div>
        ) : (
          <div className="ke-confirmer" role="alertdialog" aria-labelledby="kc-client-confirmer">
            <p id="kc-client-confirmer" className="ke-confirmer-texte">{t("client_mapa_confirmer_texte")}</p>
            <BoutonFerme enCours={enCours} className="ka-ferme-large">
            <div className="ke-actions">
              <button type="button" className="k-btn k-btn-alerte" disabled={enCours} onClick={() => lancer(() => clientMapaAction(reference, true), t("client_mapa_ok"))}>{t("client_mapa_confirmer")}</button>
              <button type="button" className="k-btn k-btn-ghost" disabled={enCours} onClick={() => setConfirmer(false)}>{t("annuler")}</button>
            </div>
            </BoutonFerme>
          </div>
        )}
      </div>
      <div className="kc-marquage">
        <span className="k-lbl" id="kc-connu">{t("connu_perso")}</span>
        <BoutonFerme ferme cle="contacts.connu_actuel" enCours={enCours} className="ka-ferme-large">
        <div className="ke-actions" role="group" aria-labelledby="kc-connu">
          {[true, false].map((v) => (
            <button key={String(v)} type="button" className="k-chip kc-bascule" aria-pressed={connu === v} disabled={enCours || connu === v} onClick={() => lancer(() => connuPersoAction(reference, v), t("connu_perso_ok"))}>
              {t(v ? "oui" : "non")}
            </button>
          ))}
        </div>
        </BoutonFerme>
        <p className="k-note" style={{ margin: 0 }}><TexteEntier texte={t("connu_perso_aide")} /></p>
      </div>
      {message ? <p className={message.ok ? "k-success" : "k-error"} role="status">{message.texte}{message.ok ? null : <ErreurExpliquee cle="commun.enregistrement" suite />}</p> : null}
    </div>
  );
}
