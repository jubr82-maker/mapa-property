"use client";

// E-mails clients (16 dec. 2026) : pilote d'un envoi. « M'envoyer un test »
// d'abord, puis « Envoyer a N contacts » apres confirmation. La page envoie
// un e-mail a la fois (action serveur), a la cadence reglee, et montre la
// progression. Fermer la page met l'envoi en pause : il reprend ici, la ou
// il s'etait arrete.
import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { BoutonFerme } from "@/components/admin/aide/BoutonFerme";
import { ErreurExpliquee } from "@/components/admin/aide/ErreurExpliquee";
import { TexteEntier } from "@/components/ui/NomPropre";
import { annulerAction, lancerAction, pasAction, renvoyerEchecsAction, testAction } from "../actions";

type Props = { id: string; statut: string; aEnvoyer: number; envoyes: number; echecs: number; testFait: boolean; cadence: number };

const attendre = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function EnvoiPilote({ id, statut, aEnvoyer, envoyes, echecs, testFait, cadence }: Props) {
  const t = useTranslations("admin_emails");
  const router = useRouter();
  const [enCours, demarrer] = useTransition();
  const tp = useTranslations("admin_protection");
  // Nombre affiche au moment de la confirmation : si la liste change, elle est a refaire (IA30).
  const [confirmer, setConfirmer] = useState<number | null>(null);
  const [boucle, setBoucle] = useState(false);
  const [fait, setFait] = useState({ envoyes, restants: aEnvoyer });
  const [message, setMessage] = useState<{ ok: boolean; texte: string } | null>(null);
  const [test, setTest] = useState(testFait);
  const stop = useRef(false);
  const erreur = (c: string) => (c === "nombre_change" ? tp("count_changed") : t.has(`erreur.${c}`) ? t(`erreur.${c}`) : t("erreur.inconnue"));
  const [annuler, setAnnuler] = useState(false);
  // Nombres relus apres une action (echecs remis, e-mail tranche) : ceux du serveur remplacent les anciens.
  const lus = `${envoyes}/${aEnvoyer}`;
  const [vus, setVus] = useState(lus);
  if (!boucle && vus !== lus) {
    setVus(lus);
    setFait({ envoyes, restants: aEnvoyer });
  }
  const total = fait.envoyes + fait.restants;

  // Jamais dans une transition : le bouton « Pause » doit s'afficher tout de suite (IA49).
  const lancerBoucle = async () => {
    stop.current = false;
    setBoucle(true);
    setMessage(null);
    while (!stop.current) {
      const r = await pasAction(id).catch(() => ({ ok: false as const, erreur: "reseau" }));
      if ("ok" in r) {
        setMessage({ ok: false, texte: erreur(r.erreur) });
        break;
      }
      if (r.etat === "attente") {
        setFait((x) => ({ ...x, restants: r.restants ?? x.restants }));
        await attendre(r.attente_ms);
        continue;
      }
      if (r.etat === "termine") {
        setFait((x) => ({ envoyes: x.envoyes, restants: 0 }));
        setMessage({ ok: true, texte: t("envoi_termine") });
        break;
      }
      if (r.etat === "arrete") {
        setMessage({ ok: false, texte: erreur(r.code) });
        break;
      }
      setFait((x) => ({ envoyes: x.envoyes + (r.etat === "envoye" ? 1 : 0), restants: r.restants ?? x.restants }));
    }
    setBoucle(false);
    router.refresh();
  };

  if (statut === "annule") return <p className="k-band k-band-gris">{t("envoi_annule")}</p>;

  return (
    <section className="k-section" aria-live="polite">
      {statut === "en_cours" || boucle ? (
        <div className="k-stack">
          <div className="ke-progression" role="progressbar" aria-valuemin={0} aria-valuemax={total} aria-valuenow={fait.envoyes} aria-label={t("progression")}>
            <span style={{ width: `${total ? Math.round((fait.envoyes / total) * 100) : 0}%` }} />
          </div>
          <p className="k-sub">{t("progression_texte", { envoyes: fait.envoyes, total, cadence })}</p>
        </div>
      ) : null}
      <div className="ke-actions" style={{ marginTop: 12 }}>
        {statut === "brouillon" ? (
          // Toujours possible, meme sans destinataire : le serveur prend alors un contact fictif.
          <BoutonFerme enCours={enCours || boucle}><button type="button" className="k-btn k-btn-ghost" disabled={enCours || boucle} onClick={() => demarrer(async () => {
            setMessage(null);
            const r = await testAction(id).catch(() => ({ ok: false as const, erreur: "inconnue" }));
            if (!r.ok) return setMessage({ ok: false, texte: erreur(r.erreur) });
            setTest(true);
            setMessage({ ok: true, texte: aEnvoyer === 0 ? t("test_envoye_fictif") : t("test_envoye") });
          })}>{t("envoyer_test")}</button></BoutonFerme>
        ) : null}
        {statut === "brouillon" && confirmer !== aEnvoyer && !boucle ? (
          <BoutonFerme ferme={aEnvoyer === 0} cle="emails.personne" enCours={enCours}><button type="button" className="k-btn" disabled={enCours || !test || aEnvoyer === 0} aria-describedby={test ? undefined : "envoi-test-requis"} onClick={() => setConfirmer(aEnvoyer)}>{t("envoyer_a", { n: aEnvoyer })}</button></BoutonFerme>
        ) : null}
        {statut === "brouillon" && confirmer === aEnvoyer ? (
          <>
            <BoutonFerme enCours={enCours}><button type="button" className="k-btn k-btn-alerte" disabled={enCours} onClick={() => demarrer(async () => {
              const r = await lancerAction(id, confirmer).catch(() => ({ ok: false as const, erreur: "inconnue" }));
              setConfirmer(null);
              if (!r.ok) {
                setMessage({ ok: false, texte: erreur(r.erreur) });
                if (r.erreur === "nombre_change") router.refresh();
                return;
              }
              void lancerBoucle();
            })}>{t("confirmer_envoi", { n: aEnvoyer })}</button></BoutonFerme>
            <button type="button" className="k-btn k-btn-ghost" onClick={() => setConfirmer(null)}>{t("annuler")}</button>
          </>
        ) : null}
        {statut === "en_cours" && !boucle ? (
          <BoutonFerme enCours={enCours}><button type="button" className="k-btn" disabled={enCours} onClick={() => void lancerBoucle()}>{t("reprendre")}</button></BoutonFerme>
        ) : null}
        {boucle ? (
          <button type="button" className="k-btn k-btn-ghost" onClick={() => { stop.current = true; }}>{t("pause")}</button>
        ) : null}
        {echecs > 0 && !boucle ? (
          <BoutonFerme enCours={enCours}><button type="button" className="k-btn k-btn-ghost" disabled={enCours} onClick={() => demarrer(async () => {
            const r = await renvoyerEchecsAction(id).catch(() => ({ ok: false as const, erreur: "inconnue" }));
            setMessage(r.ok ? { ok: true, texte: t("echecs_remis", { n: r.n }) } : { ok: false, texte: erreur(r.erreur) });
            router.refresh();
          })}>{t("renvoyer_echecs")}</button></BoutonFerme>
        ) : null}
        {(statut === "brouillon" || statut === "en_cours") && !boucle && !annuler ? (
          <BoutonFerme enCours={enCours}><button type="button" className="k-btn k-btn-ghost" disabled={enCours} onClick={() => setAnnuler(true)}>{t("annuler_envoi")}</button></BoutonFerme>
        ) : null}
      </div>
      {annuler && !boucle && (statut === "brouillon" || statut === "en_cours") ? (
        <div className="ke-confirmer" role="alertdialog" aria-labelledby="envoi-annuler-texte">
          <p id="envoi-annuler-texte" className="ke-confirmer-texte"><TexteEntier texte={t("annuler_envoi_texte")} /></p>
          <BoutonFerme enCours={enCours}>
            <div className="ke-actions">
              <button type="button" className="k-btn k-btn-alerte" disabled={enCours} onClick={() => demarrer(async () => {
                const r = await annulerAction(id).catch(() => ({ ok: false as const, erreur: "inconnue" }));
                setAnnuler(false);
                if (!r.ok) return setMessage({ ok: false, texte: erreur(r.erreur) });
                router.refresh();
              })}>{t("annuler_envoi_confirmer")}</button>
              <button type="button" className="k-btn k-btn-ghost" disabled={enCours} onClick={() => setAnnuler(false)}>{t("annuler_envoi_garder")}</button>
            </div>
          </BoutonFerme>
        </div>
      ) : null}
      {statut === "brouillon" && !test ? <p id="envoi-test-requis" className="k-note"><TexteEntier texte={t("test_requis_aide")} /></p> : null}
      {message ? <p className={message.ok ? "k-success" : "k-error"} role="status">{message.texte}{message.ok ? null : <ErreurExpliquee cle="emails.envoi" suite />}</p> : null}
    </section>
  );
}
