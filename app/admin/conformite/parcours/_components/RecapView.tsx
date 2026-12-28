"use client";

// Refonte KYC, etape 2 (23 dec. 2026) : recapitulatif du parcours en deux
// zones, « Reste a faire » (bouton « Completer ») et « Fait et enregistre »
// (bouton « Modifier »), puis « Autres informations » : les colonnes
// existantes que les questions ne reprennent pas, en lecture et modification
// (formulaires existants de l'ecran du dossier, inchanges).
import { useTranslations } from "next-intl";
import { BoutonFerme } from "@/components/admin/aide/BoutonFerme";
import { ListeVide } from "@/components/admin/aide/ListeVide";
import { StatutExplique } from "@/components/admin/aide/StatutExplique";
import { TexteEntier } from "@/components/ui/NomPropre";
import { CODES_QUESTIONS, reponse, type LettreParcours } from "@/lib/conformite/parcours/questions";
import type { VueParcours } from "@/lib/conformite/parcours/serveur";
import { BeneficiaireForm, ChoixPuces, EtatPartiePuces, OuiNonPuces, PieceStatutDepot } from "@/app/admin/conformite/dossiers/_components/DossierFormulaires";
import { enregistrerVigilanceAutresAction } from "../actions";
import { Barre, base, Fil, MessageRetour, partieDe, useEnvoi, useLibelleReponse } from "./commun";
import { RisqueManuel } from "./QuestionView";

export function RecapView({ vue }: { vue: VueParcours }) {
  const t = useTranslations("admin_parcours");
  const libelle = useLibelleReponse(vue);
  const reste = CODES_QUESTIONS.filter((q) => vue.etats[q] === "a_faire" || vue.etats[q] === "en_attente");
  const ficheRouge = !!vue.ficheKyc && !vue.ficheKyc.verte;
  const fait = CODES_QUESTIONS.filter((q) => vue.etats[q] === "faite");
  const toutFait = vue.manquesDecision.length === 0;
  return (
    <div className="pq" data-recap>
      <Fil vue={vue} />
      <Barre vue={vue} actuelle={null} />
      <div className="pq-col">
        {/* Les cases de la barre sont des liens : leurs etats sont expliques ici. */}
        <p className="pq-rangee">
          {[...new Set(Object.values(vue.parties))].map((e) => (
            <StatutExplique key={e} statut={`conf_segment.${e}`} compact>
              <span className="pq-note">{t(`etats_partie.${e}`)}</span>
            </StatutExplique>
          ))}
        </p>
        <h1 className="pq-titre">{t("recap.titre")}</h1>
        <p className="pq-aide">{t(reste.length ? "recap.aide" : "recap.aide_complet")}</p>
        {/* Questions faites mais fiche KYC pas entierement au vert : le dossier n'est pas complet. */}
        {ficheRouge ? <p className="pq-attention" role="status"><TexteEntier texte={t("recap.fiche_rouge", { n: vue.ficheKyc!.manques.length })} /></p> : null}
        <div className="pq-rangee">
          {vue.reprise ? (
            <a className="pq-bouton" href={`${base(vue.reference)}/${vue.reprise}`}>{t("recap.reprendre")}</a>
          ) : null}
          {ficheRouge ? (
            <a className="pq-bouton" href={`${base(vue.reference)}/decision`}>{t("recap.voir_fiche")}</a>
          ) : toutFait && vue.etats.decision !== "faite" ? (
            <a className="pq-bouton pq-bouton-cuivre" href={`${base(vue.reference)}/decision`}>{t("recap.valider")}</a>
          ) : null}
        </div>

        <section className="pq-zone" aria-labelledby="pq-reste">
          <h2 className="pq-zone-titre" id="pq-reste">{t("recap.reste", { n: reste.length })}</h2>
          {reste.length === 0 ? <ListeVide cle="conformite.parcours_reste" /> : null}
          <div>
            {reste.map((q) => (
              <div className="pq-point" key={q} data-etat={vue.etats[q]}>
                <span className="pq-point-l">{partieDe(q)}</span>
                <span className="pq-point-q">
                  <strong>{t(`q.${q}.court`)}</strong>
                  <span className={vue.etats[q] === "en_attente" ? "pq-attention" : undefined}>
                    {vue.etats[q] === "en_attente" ? (vue.attentesDepuis[q as keyof typeof vue.attentesDepuis] ? t("etat.en_attente", { date: vue.attentesDepuis[q as keyof typeof vue.attentesDepuis]! }) : t("etat.en_attente_sans_date")) : t("etat.a_faire")}
                  </span>
                </span>
                <a className="pq-bouton" href={`${base(vue.reference)}/${q}`}>{t("recap.completer")}</a>
              </div>
            ))}
          </div>
        </section>

        <section className="pq-zone" aria-labelledby="pq-fait">
          <h2 className="pq-zone-titre" id="pq-fait">{t("recap.fait", { n: fait.length })}</h2>
          <div>
            {fait.map((q) => (
              <div className="pq-point" key={q}>
                <span className="pq-point-l">{partieDe(q)}</span>
                <span className="pq-point-q">
                  <strong>{t(`q.${q}.court`)}</strong>
                  <span>{libelle(q, reponse(q, vue.instant))}</span>
                </span>
                <a className="pq-bouton pq-bouton-clair" href={`${base(vue.reference)}/${q}`}>{t("recap.modifier")}</a>
              </div>
            ))}
          </div>
        </section>

        <Autres vue={vue} />
      </div>
    </div>
  );
}

function Autres({ vue }: { vue: VueParcours }) {
  const t = useTranslations("admin_parcours");
  const tl = useTranslations("admin_listes");
  const tf = useTranslations("admin_contact_complet.listes");
  const a = vue.details.autres;
  const vr = useEnvoi(vue.reference, null);
  const ouiNon = (v: boolean | null) => (v === true ? t("oui") : v === false ? t("non") : t("non_renseigne"));
  const valeur = (liste: string, v: string | null) => (v ? tf(`${liste}.${v}`) : t("non_renseigne"));
  const r = vue.details.risque;
  return (
    <section className="pq-zone" aria-labelledby="pq-autres">
      <h2 className="pq-zone-titre" id="pq-autres">{t("autres.titre")}</h2>
      <p className="pq-note">{t("autres.aide")}</p>
      <dl className="pq-lignes">
        {vue.instant.role === "mandataire" ? (
          <div className="pq-ligne">
            <dt>{t("autres.role")}</dt>
            <dd>{tl("roles.mandataire")}</dd>
          </div>
        ) : null}
        <div className="pq-ligne">
          <dt>{t("autres.objet")}</dt>
          <dd><ChoixPuces dossierId={vue.dossierId} champ="objet" valeur={a.objet} /></dd>
        </div>
        <div className="pq-ligne">
          <dt>{t("autres.coherence")}</dt>
          <dd><OuiNonPuces dossierId={vue.dossierId} champ="e_coherence" valeur={a.e_coherence} /></dd>
        </div>
        <div className="pq-ligne">
          <dt>{t("autres.risque")}</dt>
          <dd>
            <span>
              {r.niveau ? tl(`niveaux_risque.${r.niveau}`) : t("non_renseigne")}
              {r.niveau ? ` · ${t(r.mode === "auto" ? "autres.mode_auto" : r.mode === "manuel" ? "autres.mode_manuel" : "autres.mode_ancien")}` : ""}
              {r.prochaine_revue ? ` · ${t("autres.revue", { date: r.prochaine_revue })}` : ""}
            </span>
            {r.justification ? <span className="pq-note"> {r.justification}</span> : null}
            <RisqueManuel vue={vue} />
          </dd>
        </div>
        {(["vr_justificatifs_supplementaires", "vr_raison_economique", "vr_suivi_renforce"] as const).map((champ) => {
          const v = champ === "vr_justificatifs_supplementaires" ? a.vr_justificatifs : champ === "vr_raison_economique" ? a.vr_raison : a.vr_suivi;
          return (
            <div className="pq-ligne" key={champ}>
              <dt>{t(`autres.${champ}`)}</dt>
              <dd>
                <BoutonFerme enCours={vr.enCours} className="ka-ferme-large">
                  <span className="pq-choix">
                    {([true, false] as const).map((x) => (
                      <button key={String(x)} type="button" className="pq-pastille pq-pastille-petite" aria-pressed={v === x} disabled={vr.enCours} onClick={() => vr.envoyer(() => enregistrerVigilanceAutresAction({ dossierId: vue.dossierId, champ, valeur: x }), "rester")}>
                        {t(x ? "oui" : "non")}
                      </button>
                    ))}
                  </span>
                </BoutonFerme>
              </dd>
            </div>
          );
        })}
        <div className="pq-ligne">
          <dt>{t("autres.fiche")}</dt>
          <dd>
            <span>
              {t("autres.origine_fonds")} : {valeur("origines_fonds", a.fiche.origine_fonds)} · {t("autres.mode_paiement")} : {valeur("modes_paiement", a.fiche.mode_paiement)} · {t("autres.banque")} : {a.fiche.banque ?? t("non_renseigne")}
              {" · "}<TexteEntier texte={t("autres.ppe_fiche")} /> : {a.fiche.ppe_reponse ? tl(`reponses_ppe.${a.fiche.ppe_reponse}`) : t("non_renseigne")}
              {a.fiche.profession ? ` · ${t("autres.profession")} : ${a.fiche.profession}` : ""}
            </span>{" "}
            <a className="pq-lien" href={`/admin/contacts/${vue.contact.reference}/modifier`}>{t("autres.modifier_fiche")}</a>
          </dd>
        </div>
        <div className="pq-ligne">
          <dt>{t("autres.avec_pret")}</dt>
          <dd>{ouiNon(a.avec_pret)}</dd>
        </div>
        <div className="pq-ligne">
          <dt>{t("autres.dates")}</dt>
          <dd>
            {t("autres.refiltrage", { date: a.refiltrage_avant_acte_le || t("non_renseigne") })} · {t("autres.fin_relation", { date: a.fin_relation || t("non_renseigne") })}
          </dd>
        </div>
        {vue.instant.societe ? (
          <div className="pq-ligne">
            <dt>{t("autres.beneficiaires")}</dt>
            <dd>
              {vue.details.beneficiaires.map((b) => (
                <span key={b.id} className="pq-note">
                  {b.personne_nom || b.personne_reference}
                  {b.pourcentage !== null ? ` · ${t("autres.pourcentage", { n: b.pourcentage })}` : ""} · {tl(`types_controle.${b.type_controle}`)}
                  {" · "}{t("autres.conforme_rbe")} : {ouiNon(b.conforme_rbe)}
                </span>
              ))}
              <BeneficiaireForm dossierId={vue.dossierId} />
            </dd>
          </div>
        ) : null}
        {a.autresPieces.map((p) => (
          <div className="pq-ligne" key={p}>
            <dt>{tl(`types_piece.${p}`)}</dt>
            <dd><PieceStatutDepot dossierId={vue.dossierId} typePiece={p} statut={vue.details.pieces[p]?.statut ?? null} /></dd>
          </div>
        ))}
        <div className="pq-ligne">
          <dt>{t("autres.etats")}</dt>
          <dd>
            {(Object.keys(a.etats) as LettreParcours[]).map((l) => (
              <span key={l} className="pq-rangee">
                <span className="pq-point-l">{l}</span>
                <EtatPartiePuces dossierId={vue.dossierId} lettre={l} etat={a.etats[l]} />
              </span>
            ))}
          </dd>
        </div>
      </dl>
      <MessageRetour message={vr.message} />
      <a className="pq-lien" href={`/admin/conformite/dossiers/${vue.reference}`}>{t("autres.ecran_complet")}</a>
    </section>
  );
}
