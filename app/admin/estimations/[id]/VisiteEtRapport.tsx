"use client";

// Visite et rapport ecrit d'une demande (27 dec. 2026) : raison, tarif accepte
// ou devis, paiement note a la main, envoi du rapport. Le serveur refait tous
// les controles (visite-actions.ts). Les textes dates arrivent deja prets.
import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { TexteEntier } from "@/components/ui/NomPropre";
import type { Parcours } from "@/lib/estimation/tarifs-visite";
import type { EtatEnvoi, Quand } from "@/lib/estimation/envoi-unique";
import type { EtatFacturation, EtatVisite } from "@/lib/estimation/visite-suivi";
import { changerFacturationAction, changerVisiteAction, devisEnvoyeAction, envoyerRapportAction, type ReponseVisite } from "../visite-actions";
import { EnvoiNonConfirme, JournalEnvois } from "./EnvoiNonConfirme";

export interface VisiteEtRapportProps {
  id: string;
  parcours: Parcours | null;
  /** Lignes de la fiche : raison, visite, tarif, acceptation. */
  fiche: [string, string][];
  /** null : rien a facturer (parcours Vente ou raison inconnue). */
  facturation: { etat: EtatFacturation; note: string } | null;
  /** null : pas de devis a faire. */
  devis: { envoye: boolean; note: string } | null;
  /** null : aucune visite demandee. */
  visite: { etat: EtatVisite; note: string } | null;
  /** Etat de l'envoi unique du rapport ; null : SQL 74 pas encore lance. */
  envoi: { etat: EtatEnvoi; quand: Quand | null; recent?: boolean; rouvert?: boolean } | null;
  /** Choix deja faits sur un envoi non confirme, dates. */
  journal: string[];
  bloque: "raison" | "non_paye" | null;
  disponible: boolean;
  email: string | null;
}

const sansDate: Quand = { date: "?", heure: "?" };
const VISITES = [["planifiee", "visite_marquer_planifiee"], ["refusee", "visite_marquer_refusee"], ["a_planifier", "visite_marquer_a_planifier"]] as const;
const FACTURATIONS = ["facturee", "payee", "a_facturer"] as const;

export function VisiteEtRapport(p: VisiteEtRapportProps) {
  const t = useTranslations("admin_visite");
  const router = useRouter();
  const formulaire = useRef<HTMLFormElement>(null);
  const [choisi, setChoisi] = useState(false);
  const [confirmer, setConfirmer] = useState(false);
  const [enCours, demarrer] = useTransition();
  const [message, setMessage] = useState<{ ok: boolean; texte: string } | null>(null);
  const agir = (f: () => Promise<ReponseVisite>, succes: string) =>
    demarrer(async () => {
      setMessage(null);
      // Reponse perdue en route : l'e-mail est peut-etre parti. La page rechargee dit l'etat exact.
      const r: ReponseVisite = await f().catch(() => ({ ok: false, erreur: "reponse" }));
      setConfirmer(false);
      setMessage(r.ok ? { ok: true, texte: t(succes) } : { ok: false, texte: t(`erreur_${r.erreur}`, r.quand ?? sansDate) });
      router.refresh();
    });
  // Une seule raison a la fois, la plus utile, toujours ecrite sous le bouton.
  const raison = p.envoi?.etat === "envoye" ? "erreur_deja_envoye"
    : p.envoi?.etat === "en_cours" ? (p.envoi.recent ? "erreur_envoi_en_cours" : "erreur_non_confirme")
    : p.bloque ? (p.bloque === "raison" ? "erreur_raison" : "bloque_paiement")
    : !p.envoi ? "erreur_sql74"
    : !p.email ? "erreur_sans_email"
    : null;

  return (
    <section className="kn-page" aria-labelledby="visite-titre" data-visite={p.parcours ?? "inconnu"}>
      <div className="kn-entete">
        <h2 className="kn-h2" id="visite-titre">{t("titre")}</h2>
        <div className="kn-rang">
          <span className={`kn-etiquette${p.parcours ? "" : " kn-etiquette-vive"}`}>{t(`parcours_${p.parcours ?? "inconnu"}`)}</span>
          {p.visite ? <span className={`kn-etiquette${p.visite.etat === "a_planifier" ? " kn-etiquette-vive" : ""}`} data-visite-etat={p.visite.etat}>{t(`visite_etat_${p.visite.etat}`)}</span> : null}
          {p.facturation ? <span className={`kn-etiquette${p.facturation.etat === "payee" ? "" : " kn-etiquette-vive"}`} data-facturation={p.facturation.etat}>{t(`facturation_${p.facturation.etat}`)}</span> : null}
          {p.devis && !p.devis.envoye ? <span className="kn-etiquette kn-etiquette-vive" data-devis>{t("devis_a_envoyer")}</span> : null}
        </div>
      </div>
      {!p.disponible ? <p className="kn-bandeau"><TexteEntier texte={t("erreur_sql74")} /></p> : null}
      {message ? <p className={message.ok ? "kn-bandeau" : "kn-bandeau kn-bandeau-alerte"} role="status">{message.texte}</p> : null}
      <div className="kn-deux">
        <div className="kn-bloc">
          <h3 className="kn-h3">{t("demande")}</h3>
          <dl className="kn-fiche">
            {p.fiche.map(([l, v]) => <div key={l}><dt>{l}</dt><dd>{v}</dd></div>)}
          </dl>
          {p.visite ? (
            <>
              <p className="kn-note">{p.visite.note}</p>
              <div className="kn-rang">
                {VISITES.filter(([etat]) => etat !== p.visite!.etat).map(([etat, cle]) => (
                  <button key={etat} type="button" className="kn-btn kn-btn-2" disabled={enCours || !p.disponible} onClick={() => agir(() => changerVisiteAction(p.id, etat), "visite_note")}>{t(cle)}</button>
                ))}
              </div>
            </>
          ) : null}
          {p.devis ? (
            <>
              <p className="kn-note">{p.devis.note}</p>
              {!p.devis.envoye ? <div className="kn-rang"><button type="button" className="kn-btn kn-btn-2" disabled={enCours || !p.disponible} onClick={() => agir(() => devisEnvoyeAction(p.id), "devis_note")}>{t("devis_marquer")}</button></div> : null}
            </>
          ) : null}
          {p.facturation ? (
            <>
              <h3 className="kn-h3">{t("facturation")}</h3>
              <p>{p.facturation.note}</p>
              <div className="kn-rang">
                {FACTURATIONS.filter((etat) => etat !== p.facturation!.etat).map((etat) => (
                  <button key={etat} type="button" className={`kn-btn${etat === "a_facturer" ? " kn-btn-2" : ""}`} disabled={enCours || !p.disponible} onClick={() => agir(() => changerFacturationAction(p.id, etat), "facturation_note")}>{t(`marquer_${etat}`)}</button>
                ))}
              </div>
              <p className="kn-note">{t("facture")}</p>
            </>
          ) : null}
        </div>
        <form ref={formulaire} className="kn-bloc" onSubmit={(e) => { e.preventDefault(); setConfirmer(true); }}>
          <h3 className="kn-h3">{t("rapport")}</h3>
          <p className="kn-note">{t("rapport_aide")}</p>
          <label className="kn-champ">{t("rapport_fichier")}<input className="kn-saisie" type="file" name="rapport" accept="application/pdf" required disabled={raison !== null} onChange={(e) => { setChoisi(!!e.target.files?.length); setConfirmer(false); }} /></label>
          <div className="kn-rang">
            {confirmer && !raison ? (
              <>
                <button type="button" className="kn-btn" disabled={enCours || raison !== null} onClick={() => agir(() => envoyerRapportAction(p.id, new FormData(formulaire.current!)), "rapport_envoye")}>{t("rapport_oui", { email: p.email ?? "" })}</button>
                <button type="button" className="kn-btn kn-btn-2" disabled={enCours} onClick={() => setConfirmer(false)}>{t("rapport_non")}</button>
              </>
            ) : (
              <button type="submit" className="kn-btn" disabled={enCours || !choisi || raison !== null} aria-describedby={raison ? "rapport-raison" : undefined} data-envoyer-rapport>{t("rapport_envoyer")}</button>
            )}
          </div>
          {raison ? <p className="kn-fort" id="rapport-raison" data-raison={raison}>{t(raison, p.envoi?.quand ?? sansDate)}</p> : null}
          {raison === "erreur_non_confirme" ? <EnvoiNonConfirme id={p.id} genre="rapport" rouvert={!!p.envoi?.rouvert} /> : null}
          <JournalEnvois lignes={p.journal} />
        </form>
      </div>
    </section>
  );
}
