"use client";

// Visite et rapport ecrit d'une demande (27 dec. 2026) : raison, tarif accepte
// ou devis, paiement note a la main, envoi du rapport. Le serveur refait tous
// les controles (visite-actions.ts). Les textes dates arrivent deja prets.
import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { BoutonFerme } from "@/components/admin/aide/BoutonFerme";
import { StatutExplique } from "@/components/admin/aide/StatutExplique";
import { TexteEntier } from "@/components/ui/NomPropre";
import type { Parcours } from "@/lib/estimation/tarifs-visite";
import type { Quand, VueEnvoi } from "@/lib/estimation/envoi-unique";
import { nettoyerNumeroFacture, numeroFacture, PAS_FACTURATION, type EtatFacturation } from "@/lib/estimation/facturation";
import type { EtatVisite } from "@/lib/estimation/visite-suivi";
import { changerFacturationAction, changerVisiteAction, confirmerTarifAction, devisEnvoyeAction, envoyerRapportAction, type ReponseVisite } from "../visite-actions";
import { EnvoiNonConfirme, JournalEnvois } from "./EnvoiNonConfirme";

export interface VisiteEtRapportProps {
  id: string;
  parcours: Parcours | null;
  /** Lignes de la fiche : raison, visite, tarif, acceptation. */
  fiche: [string, string][];
  /** null : rien a facturer (parcours Vente ou raison inconnue). */
  facturation: { etat: EtatFacturation; note: string; numero: string | null; journal: string[] } | null;
  /** null : pas de devis a faire. */
  devis: { envoye: boolean; note: string } | null;
  /** null : aucune visite demandee. */
  visite: { etat: EtatVisite; note: string } | null;
  /** Etat de l'envoi unique du rapport ; null : SQL 74 pas encore lance. */
  envoi: VueEnvoi;
  copieActive: boolean;
  /** Le tarif accepte par le client n'est pas le tarif verifie : Julien le confirme. */
  confirmerTarif: boolean;
  /** Montant HT, TVA et total pour la comptabilite ; null : aucun tarif accepte, ou tarif a confirmer. */
  donneesFacture: [string, string][] | null;
  /** Choix deja faits sur un envoi non confirme, dates. */
  journal: string[];
  bloque: "raison" | "non_paye" | null;
  disponible: boolean;
  email: string | null;
}

const sansDate: Quand = { date: "?", heure: "?" };
const VISITES = [["planifiee", "visite_marquer_planifiee"], ["refusee", "visite_marquer_refusee"], ["a_planifier", "visite_marquer_a_planifier"]] as const;

/**
 * Boutons de facturation : seulement les pas permis (lib/estimation/facturation.ts).
 * Facturee demande le numero de la facture ; un retour demande une confirmation.
 */
function Facturation({ etat, numero, disponible, enCours, changer }: { etat: EtatFacturation; numero: string | null; disponible: boolean; enCours: boolean; changer: (etat: EtatFacturation, numero: string | null) => void }) {
  const t = useTranslations("admin_visite");
  const bloque = enCours || !disponible;
  const [saisie, setSaisie] = useState("");
  const [retour, setRetour] = useState(false);
  const pas = PAS_FACTURATION[etat];
  if (retour && pas.retour) {
    return (
      <div className="kn-pile" data-facturation-retour={pas.retour}>
        <p className="kn-fort">{t(`retour_${pas.retour}_question`, { numero: numero ?? "" })}</p>
        <BoutonFerme className="ka-ferme-large" ferme={!disponible} cle="estimations.base_sql74" enCours={enCours}>
          <div className="kn-rang">
            <button type="button" className="kn-btn" disabled={bloque} onClick={() => changer(pas.retour!, null)}>{t(`retour_${pas.retour}_oui`)}</button>
            <button type="button" className="kn-btn kn-btn-2" disabled={bloque} onClick={() => setRetour(false)}>{t("retour_non")}</button>
          </div>
        </BoutonFerme>
      </div>
    );
  }
  return (
    <form className="kn-pile" data-facturation-pas={etat} onSubmit={(e) => { e.preventDefault(); if (pas.suivant) changer(pas.suivant, pas.suivant === "facturee" ? nettoyerNumeroFacture(saisie) : null); }}>
      {pas.suivant === "facturee" ? (
        <label className="kn-champ">{t("facture_numero")}
          <input className="kn-saisie" type="text" name="numero" required maxLength={40} autoComplete="off" value={saisie} onChange={(e) => setSaisie(e.target.value)} aria-describedby="facture-numero-aide" />
          <span className="kn-note" id="facture-numero-aide">{t("facture_numero_aide")}</span>
        </label>
      ) : null}
      <BoutonFerme className="ka-ferme-large" ferme={!disponible || (pas.suivant === "facturee" && !numeroFacture(saisie))} cle={disponible ? "estimations.facture_numero" : "estimations.base_sql74"} enCours={enCours}>
        <div className="kn-rang">
          {pas.suivant ? <button type="submit" className="kn-btn" disabled={bloque || (pas.suivant === "facturee" && !numeroFacture(saisie))} data-vers={pas.suivant}>{t(`marquer_${pas.suivant}`)}</button> : null}
          {pas.retour ? <button type="button" className="kn-btn kn-btn-2" disabled={bloque} onClick={() => setRetour(true)} data-vers={pas.retour}>{t(`retour_${pas.retour}`)}</button> : null}
        </div>
      </BoutonFerme>
    </form>
  );
}

export function VisiteEtRapport(p: VisiteEtRapportProps) {
  const t = useTranslations("admin_visite");
  const router = useRouter();
  const formulaire = useRef<HTMLFormElement>(null);
  /** Nom du PDF choisi ; null : aucun. */
  const [choisi, setChoisi] = useState<string | null>(null);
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
  const [copie, setCopie] = useState<"facture_copiee" | "facture_copie_refusee" | null>(null);
  const copier = (donnees: [string, string][]) =>
    navigator.clipboard.writeText(donnees.map(([l, v]) => `${l} : ${v}`).join("\n")).then(() => setCopie("facture_copiee"), () => setCopie("facture_copie_refusee"));
  // Une seule raison a la fois, la plus utile, toujours ecrite sous le bouton.
  const raison = p.envoi?.etat === "envoye" ? "erreur_deja_envoye"
    : p.envoi?.etat === "non_confirme" ? "erreur_non_confirme"
    : p.envoi?.etat === "en_cours" ? (p.envoi.interrompu ? "erreur_interrompu" : "erreur_envoi_en_cours")
    : p.bloque ? (p.bloque === "raison" ? "erreur_raison" : "bloque_paiement")
    : !p.envoi ? "erreur_sql74"
    : !p.email ? "erreur_sans_email"
    : null;

  return (
    <section className="kn-page" aria-labelledby="visite-titre" data-visite={p.parcours ?? "inconnu"}>
      <div className="kn-entete">
        <h2 className="kn-h2" id="visite-titre">{t("titre")}</h2>
        <div className="kn-rang">
          <StatutExplique compact statut={`estimations_parcours.${p.parcours ?? "inconnu"}`}><span className={`kn-etiquette${p.parcours ? "" : " kn-etiquette-vive"}`}>{t(`parcours_${p.parcours ?? "inconnu"}`)}</span></StatutExplique>
          {p.visite ? <StatutExplique compact statut={`estimations_visite.${p.visite.etat}`}><span className={`kn-etiquette${p.visite.etat === "a_planifier" ? " kn-etiquette-vive" : ""}`} data-visite-etat={p.visite.etat}>{t(`visite_etat_${p.visite.etat}`)}</span></StatutExplique> : null}
          {p.confirmerTarif ? <StatutExplique compact statut="estimations_visite.tarif_a_confirmer"><span className="kn-etiquette kn-etiquette-vive">{t("tarif_etiquette")}</span></StatutExplique> : null}
          {p.facturation ? <StatutExplique compact statut={`estimations_facturation.${p.facturation.etat}`}><span className={`kn-etiquette${p.facturation.etat === "payee" ? "" : " kn-etiquette-vive"}`} data-facturation={p.facturation.etat}>{t(`facturation_${p.facturation.etat}`)}</span></StatutExplique> : null}
          {p.devis && !p.devis.envoye ? <StatutExplique compact statut="estimations_visite.devis_a_envoyer"><span className="kn-etiquette kn-etiquette-vive" data-devis>{t("devis_a_envoyer")}</span></StatutExplique> : null}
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
          {p.confirmerTarif ? (
            <div className="kn-pile" data-tarif-a-confirmer>
              <p className="kn-fort">{t("tarif_confirmer_aide")}</p>
              <BoutonFerme className="ka-ferme-large" ferme={!p.disponible} cle="estimations.base_sql74" enCours={enCours}><div className="kn-rang"><button type="button" className="kn-btn" disabled={enCours || !p.disponible} onClick={() => agir(() => confirmerTarifAction(p.id), "tarif_confirme_note")}>{t("tarif_confirmer")}</button></div></BoutonFerme>
            </div>
          ) : null}
          {p.visite ? (
            <>
              <p className="kn-note">{p.visite.note}</p>
              <BoutonFerme className="ka-ferme-large" ferme={!p.disponible} cle="estimations.base_sql74" enCours={enCours}>
                <div className="kn-rang">
                  {VISITES.filter(([etat]) => etat !== p.visite!.etat).map(([etat, cle]) => (
                    <button key={etat} type="button" className="kn-btn kn-btn-2" disabled={enCours || !p.disponible} onClick={() => agir(() => changerVisiteAction(p.id, etat, p.visite!.etat), "visite_note")}>{t(cle)}</button>
                  ))}
                </div>
              </BoutonFerme>
            </>
          ) : null}
          {p.devis ? (
            <>
              <p className="kn-note">{p.devis.note}</p>
              {!p.devis.envoye ? <BoutonFerme className="ka-ferme-large" ferme={!p.disponible} cle="estimations.base_sql74" enCours={enCours}><div className="kn-rang"><button type="button" className="kn-btn kn-btn-2" disabled={enCours || !p.disponible} onClick={() => agir(() => devisEnvoyeAction(p.id), "devis_note")}>{t("devis_marquer")}</button></div></BoutonFerme> : null}
            </>
          ) : null}
          {p.facturation ? (
            <>
              <h3 className="kn-h3">{t("facturation")}</h3>
              <p>{p.facturation.note}</p>
              <Facturation etat={p.facturation.etat} numero={p.facturation.numero} disponible={p.disponible} enCours={enCours}
                changer={(etat, numero) => agir(() => changerFacturationAction(p.id, etat, p.facturation!.etat, numero), "facturation_note")} key={p.facturation.etat} />
              {p.facturation.journal.length ? (
                <div className="kn-pile" data-journal-facturation>
                  <p className="kn-fort">{t("facturation_journal")}</p>
                  <ul className="kn-note">{p.facturation.journal.map((l, i) => <li key={i}>{l}</li>)}</ul>
                </div>
              ) : null}
              <p className="kn-note">{t("facture")}</p>
              {p.donneesFacture ? (
                <div className="kn-pile" data-donnees-facture>
                  <h3 className="kn-h3">{t("facture_donnees")}</h3>
                  <dl className="kn-fiche">{p.donneesFacture.map(([l, v]) => <div key={l}><dt>{l}</dt><dd>{v}</dd></div>)}</dl>
                  <div className="kn-rang">
                    <button type="button" className="kn-btn kn-btn-2" onClick={() => copier(p.donneesFacture!)}>{t("facture_copier")}</button>
                    <span role="status">{copie ? t(copie) : ""}</span>
                  </div>
                </div>
              ) : null}
            </>
          ) : null}
        </div>
        <form ref={formulaire} className="kn-bloc" onSubmit={(e) => { e.preventDefault(); setConfirmer(true); }}>
          <h3 className="kn-h3">{t("rapport")}</h3>
          <p className="kn-note"><TexteEntier texte={t("rapport_aide")} /></p>
          {/* Bouton traduit : celui du navigateur suit la langue de l'ordinateur. Le vrai champ reste dessous, au clavier aussi. */}
          <div className="kn-champ">
            <span id="rapport-fichier">{t("rapport_fichier")}</span>
            <label className="kn-fichier">
              <input type="file" name="rapport" accept="application/pdf" required disabled={raison !== null} aria-labelledby="rapport-fichier rapport-choisir rapport-choisi" onChange={(e) => { setChoisi(e.target.files?.[0]?.name ?? null); setConfirmer(false); }} />
              <span className="kn-btn kn-btn-2" id="rapport-choisir">{t("fichier_choisir")}</span>
              <span className="kn-fichier-nom" id="rapport-choisi" data-fichier-choisi>{choisi ?? t("fichier_aucun")}</span>
            </label>
          </div>
          {/* Envoi bloque : la raison est ecrite juste en dessous (rapport-raison). */}
          <BoutonFerme className="ka-ferme-large" ferme={raison === null && !choisi} cle="estimations.rapport_sans_fichier" enCours={enCours}>
          <div className="kn-rang">
            {confirmer && !raison ? (
              <>
                <button type="button" className="kn-btn" disabled={enCours || raison !== null} onClick={() => agir(() => envoyerRapportAction(p.id, new FormData(formulaire.current!)), "rapport_envoye")}>{t("rapport_oui", { email: p.email ?? "" })}</button>
                <button type="button" className="kn-btn kn-btn-2" disabled={enCours} onClick={() => setConfirmer(false)}>{t("rapport_non")}</button>
              </>
            ) : (
              <button type="submit" className="kn-btn" disabled={enCours || !choisi || raison !== null} aria-describedby={raison ? "rapport-raison" : undefined} data-raison-ecrite={raison ? true : undefined} data-envoyer-rapport>{t("rapport_envoyer")}</button>
            )}
          </div>
          </BoutonFerme>
          {raison ? <p className="kn-fort" id="rapport-raison" data-raison={raison}>{t(raison, p.envoi?.quand ?? sansDate)}</p> : null}
          {raison === "erreur_non_confirme" || raison === "erreur_interrompu" ? <EnvoiNonConfirme id={p.id} genre="rapport" rouvert={!!p.envoi?.rouvert} interrompu={!!p.envoi?.interrompu} copieActive={p.copieActive} /> : null}
          <JournalEnvois lignes={p.journal} />
        </form>
      </div>
    </section>
  );
}
