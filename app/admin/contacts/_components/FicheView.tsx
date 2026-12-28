// Chantier 2B (dec. 2026) : fiche contact (maquette 1). Vue sans acces a la
// base : la page a deja journalise l'ouverture et dechiffre la fiche.
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { dateCourte, heureDe, montant, versSaisieLocale } from "@/lib/crm/contacts-outils";
import { formatDecimal } from "@/lib/format/numbers";
import type { DemandesFiche } from "@/lib/crm/demandes";
import { cherche } from "@/lib/crm/fiche";
import { BoutonFerme } from "@/components/admin/aide/BoutonFerme";
import { ListeVide } from "@/components/admin/aide/ListeVide";
import { StatutExplique } from "@/components/admin/aide/StatutExplique";
import { ControlesPanel, type ControlesProps } from "./ControlesPanel";
import { ActionFaite, DefaireFusion, FormAction, FormEchange, Proposer } from "./FicheActions";
import { erreur, lib, morceauxRecherche, nomAffiche, quand, type Recherche } from "./format";
import { TexteEntier, TexteSaisi } from "@/components/ui/NomPropre";
import { Retour } from "@/app/admin/_k/Retour";
import { ChoixPays } from "./ChoixPays";
import { EffacerPersonne } from "./EffacerPersonne";
import { SaluerPrenom } from "./SaluerPrenom";
import { MarquagesEmails } from "./MarquagesEmails";
import type { BiensProposes, ListeBiensProposes, PartieNonLue } from "@/lib/crm/contacts";
import { RAYON_RECHERCHE_KM as RAYON_KM } from "@/lib/crm/biens-proximite";

export type FicheProps = {
  contact: Recherche & {
    reference: string;
    nom: string | null;
    prenom: string | null;
    type_contact: string;
    langue: string;
    roles: string[];
    telephone: string | null;
    email: string | null;
    adresse: string | null;
    options_bien: string[];
    prochaine_action: string | null;
    prochaine_action_le: string | null;
    consentement_offres: boolean | null;
    consentement_le: string | null;
    source: string | null;
    reference_externe: string | null;
    origine_table: string | null;
    charge_par: string | null;
  };
  historique: { id: string; le: string; type_echange: string; texte: string | null }[];
  biens: BiensProposes;
  doublons: { reference: string; motifs: string[] }[];
  conformite: {
    kyc: "verifie" | "en_cours" | "refuse" | "aucun";
    piece_fichiers: number;
    fin_conservation: string | null;
    consentement_a_demander?: boolean;
    importe?: { le: string; numero: string | null } | null;
    reference_apimo?: string | null;
    telephone_a_verifier?: boolean;
  };
  /** Import Apimo complet (SQL 59) : demandes du contact, de la plus recente a la plus ancienne. */
  demandes?: DemandesFiche;
  fusions: { id: string; absorbe_reference: string | null; annulable_jusqu: string }[];
  typesEchange: string[];
  maintenantIso: string;
  sql50: boolean;
  cle: boolean;
  illisible: boolean;
  /** Contact complet : controles, validation, pack (absent sur les anciennes captures). */
  controles?: ControlesProps;
  /** E-mails clients (SQL 60) : accord, saluer par le prenom, e-mails envoyes. */
  emails?: EmailsFiche;
  /** Suivi vendeur et details de recherche (26 dec. 2026), rendus par la page. */
  complements?: React.ReactNode;
  /** « Proposer » un bien : raison du refus (admin_contacts.erreurs), null si permis (lib/email/proposer-bien.ts). */
  propositionRefus?: string | null;
  /** Parties qu'une panne a empeche de lire : dites a l'ecran, jamais « vides » (audit I163). */
  nonLus?: PartieNonLue[];
};

export type EmailsFiche = {
  sql60: boolean;
  saluerPrenom: boolean;
  /** SQL 61 (24 dec. 2026) : client marque a la main, connu personnellement. */
  marquages?: { sql61: boolean; clientMapa: boolean; clientMapaLe: string | null; clientMapaPar: string | null; clientAffaire: boolean; connu: boolean };
  envoyes: { modele: string; nom: string; langue: string; envoye_le: string; choix: "oui" | "non" | null }[];
};

const CLASSE_KYC = { verifie: "k-vert-texte", en_cours: "", refuse: "k-orange-texte", aucun: "" } as const;

export function FicheView({ contact: c, historique, biens, doublons, conformite, demandes, fusions, typesEchange, maintenantIso, sql50, cle, illisible, controles, emails, complements, propositionRefus, nonLus = [] }: FicheProps) {
  const te = useTranslations("admin_emails");
  const accord = c.consentement_offres === true ? "oui" : c.consentement_offres === false ? "non" : "a_demander";
  const tc = useTranslations("admin_contact_complet");
  const t = useTranslations("admin_contacts");
  const locale = useLocale();
  const tl = useTranslations("admin_listes");
  const nom = nomAffiche(t, c);
  const recherche = morceauxRecherche(t, tl, c);
  const tel = c.telephone ? c.telephone.replace(/[^\d+]/g, "") : "";
  const motifs = [...new Set(doublons.flatMap((d) => d.motifs))].map((m) => lib(tl, "motifs_doublon", m).toLowerCase());
  // Verdict du serveur (page) ; absent : ferme sans accord. L'action revérifie toujours.
  const refusProposer = propositionRefus !== undefined ? propositionRefus : accord === "oui" ? null : accord === "non" ? "refus" : "sans_accord";

  const listeBiens = (l: ListeBiensProposes) => (
    <>
      {l.biens.length === 0 ? <ListeVide cle={recherche.length ? "contacts.biens" : "contacts.biens_sans_criteres"} /> : null}
      {l.biens.map((b) => (
        <div key={b.reference ?? b.titre ?? b.score} className="kc-match">
          <span className="kc-score">{t("score", { n: b.score })}</span>
          <div style={{ minWidth: 0 }}>
            <p style={{ margin: 0, fontSize: 16, fontWeight: 600, overflowWrap: "anywhere" }}>
              {b.titre ?? t("bien_sans_titre")} {b.reference ? <span className="k-ref" style={{ fontWeight: 400 }}>{b.reference}</span> : null}
            </p>
            <p className="k-sub" style={{ margin: "4px 0 0", overflowWrap: "anywhere" }}>
              {[
                b.prix !== null ? t("prix", { prix: montant(b.prix) }) : "",
                b.commune ?? "",
                b.distance_km !== null ? t("distance_km", { km: formatDecimal(b.distance_km, locale, { maxDecimals: 1 }) }) : "",
                b.chambres !== null ? t("chambres", { n: b.chambres }) : "",
                b.au_dessus_pct ? t("au_dessus_budget", { n: b.au_dessus_pct }) : "",
              ].filter(Boolean).join(" · ")}
            </p>
          </div>
          {b.reference && !refusProposer ? <Proposer reference={c.reference} bien={b.reference} /> : <span />}
        </div>
      ))}
      {l.non_situes > 0 ? <p className="k-note" style={{ marginTop: 8 }}>{t("biens_non_situes", { n: l.non_situes })}</p> : null}
    </>
  );

  return (
    <div className="k-page">
      <Retour parent="/admin/contacts" />
      <p className="k-lbl">
        <Link href="/admin/contacts" className="k-a-plain">{t("titre")}</Link> / {t("fil_fiche")}
      </p>

      {!sql50 ? <p className="k-band k-band-jaune">{t("etat_sql50")}</p> : null}
      {!cle || illisible ? <p className="k-band k-band-orange">{t("etat_cle")}</p> : null}
      {nonLus.map((x) => <p key={x} className="k-band k-band-orange" role="alert">{t(`non_lu.${x}`)}</p>)}

      <header className="k-head k-head-rule">
        <div className="k-stack" style={{ gap: 14 }}>
          <p className="k-lbl k-lbl-or">{t("ref", { ref: c.reference })}</p>
          <h1 className="k-h1 kc-h1"><TexteEntier texte={nom} /></h1>
          <div className="k-wrap">
            {c.roles.map((r, i) => (
              <span key={r} className={`k-chip ${i === 0 ? "k-chip-on" : ""}`}>{lib(tl, "roles_contact", r)}</span>
            ))}
            <span className="k-chip">{lib(tl, "types_contact", c.type_contact)}</span>
            <span className="k-chip k-chip-line">{t("langue", { langue: lib(tl, "langues", c.langue).toLowerCase() })}</span>
            {controles?.validation.valide_le ? (
              <a href="#controles" className="kc-valide">{tc("badge_valide", { date: dateCourte(controles.validation.valide_le) })}</a>
            ) : controles?.validation.retiree_le ? (
              <a href="#controles" className="kc-retiree">{tc("badge_retiree")}</a>
            ) : null}
          </div>
        </div>
        <div className="k-wrap-lg">
          {tel ? <a className="k-btn" style={{ fontWeight: 500 }} href={`tel:${tel}`}>{t("appeler")}</a> : <BoutonFerme ferme cle="contacts.appeler"><span className="k-btn" aria-disabled="true">{t("appeler")}</span></BoutonFerme>}
          {c.email ? <a className="k-btn k-btn-ecrire" style={{ fontWeight: 500 }} href={`mailto:${c.email}`}>{t("ecrire")}</a> : <BoutonFerme ferme cle="contacts.ecrire"><span className="k-btn k-btn-ecrire" aria-disabled="true">{t("ecrire")}</span></BoutonFerme>}
          <a className="k-btn k-btn-ghost" href="#prochaine-action">{t("ajouter_action")}</a>
          <Link className="k-btn k-btn-ghost" href={`/admin/contacts/${c.reference}/modifier`}>{t("modifier")}</Link>
          <Link className="k-btn k-btn-ghost" href={`/admin/contacts/${c.reference}/kyc`}><span><TexteEntier texte={t("ouvrir_fiche_kyc")} /></span></Link>
        </div>
      </header>
      {complements}

      <div className="k-cols">
        <div className="k-main" style={{ gap: 44 }}>
          {controles ? <ControlesPanel {...controles} /> : null}
          <section className="k-stack" style={{ gap: 16 }}>
            <h2 className="k-h2">{t("coordonnees")}</h2>
            <div className="k-grid-fields">
              <div>
                <p className="k-lbl" style={{ marginBottom: 6 }}>{t("champ_telephone")}</p>
                <p className="kc-champ-valeur">{c.telephone ? <a href={`tel:${tel}`}>{c.telephone}</a> : t("non_renseigne")}</p>
                {conformite.telephone_a_verifier ? (
                  <p className="kc-a-verifier">
                    <span className="ki-puce-orange" style={{ marginLeft: 0 }}>{t("telephone_a_verifier")}</span>{" "}
                    <Link href={`/admin/contacts/${c.reference}/modifier#champ-telephone`} className="k-a">{t("corriger_numero")}</Link>
                  </p>
                ) : null}
              </div>
              <div>
                <p className="k-lbl" style={{ marginBottom: 6 }}><TexteEntier texte={t("champ_email")} /></p>
                <p className="kc-champ-valeur">{c.email ? <a href={`mailto:${c.email}`}>{c.email}</a> : t("non_renseigne")}</p>
              </div>
              <div>
                <p className="k-lbl" style={{ marginBottom: 6 }}>{t("champ_adresse")}</p>
                <p className="kc-champ-valeur">{c.adresse ?? t("non_renseigne")}</p>
              </div>
            </div>
            <p className="k-note">{t("en_clair", { ref: c.reference })}</p>
          </section>

          {demandes && (demandes.demandes.length || !demandes.sql59) ? (
            <section id="demandes" className="k-section">
              <h2 className="k-h2" style={{ marginBottom: 12 }}>{t("demandes_titre", { n: demandes.demandes.length })}</h2>
              {!demandes.sql59 ? <p className="k-note"><TexteEntier texte={t("demandes_sql59")} /></p> : null}
              {demandes.demandes.map((d) => {
                const h = heureDe(d.recue_le);
                return (
                  <article key={d.id} className="kc-demande">
                    <p className="k-lbl" style={{ margin: 0 }}>
                      {d.recue_le ? (h ? t("demande_recue", { date: dateCourte(d.recue_le), heure: `${h.h}:${h.mi}` }) : dateCourte(d.recue_le)) : t("demande_sans_date")}
                      {d.reference ? <span className="k-ref" style={{ marginLeft: 8 }}>{t("demande_reference", { ref: d.reference })}</span> : null}
                    </p>
                    <dl className="kc-demande-infos">
                      <div><dt>{t("demande_origine")}</dt><dd><TexteEntier texte={[d.origine, d.origine_precise].filter(Boolean).join(" · ") || t("non_renseigne")} /></dd></div>
                      <div>
                        <dt>{t("demande_produit")}</dt>
                        <dd>
                          {d.bien ? (
                            <a className="k-a" href={d.bien.lien} target={d.bien.lien.startsWith("/admin") ? undefined : "_blank"} rel="noopener">
                              <TexteEntier texte={d.bien.titre ?? d.produit ?? t("bien_sans_titre")} />
                            </a>
                          ) : (
                            <TexteEntier texte={d.produit ?? t("non_renseigne")} />
                          )}
                          {d.produit_id ? <span className="k-ref" style={{ marginLeft: 8 }}><TexteEntier texte={t("demande_produit_id", { id: d.produit_id })} /></span> : null}
                        </dd>
                      </div>
                      <div><dt>{t("demande_etape")}</dt><dd><TexteEntier texte={d.etape ?? t("non_renseigne")} /></dd></div>
                      <div><dt>{t("demande_agent")}</dt><dd><TexteEntier texte={d.utilisateur ?? t("non_renseigne")} /></dd></div>
                      {d.type || d.categorie ? <div><dt>{t("demande_type")}</dt><dd><TexteEntier texte={[d.type, d.categorie].filter(Boolean).join(" · ")} /></dd></div> : null}
                      {d.ville ? <div><dt>{t("demande_ville")}</dt><dd><TexteEntier texte={d.ville} /></dd></div> : null}
                      {d.langue_origine ? <div><dt>{t("demande_langue")}</dt><dd><TexteEntier texte={d.langue_origine} /></dd></div> : null}
                    </dl>
                    {d.demande ? <p className="kc-demande-texte"><strong style={{ fontWeight: 600 }}>{t("demande_texte")}</strong>{" · "}<TexteSaisi texte={d.demande} /></p> : null}
                    {d.message ? <p className="kc-demande-texte"><strong style={{ fontWeight: 600 }}>{t("demande_message")}</strong>{" · "}<TexteSaisi texte={d.message} /></p> : null}
                    {d.illisible ? <p className="k-note">{t("demande_illisible")}</p> : null}
                  </article>
                );
              })}
            </section>
          ) : null}

          {/* Documents exacts : recherche et biens correspondants seulement pour qui cherche (acheteur, locataire, investisseur). */}
          {!c.roles.length || cherche(c.roles) ? (<>
          <section className="k-stack" style={{ gap: 16 }}>
            <div className="k-head" style={{ alignItems: "baseline" }}>
              <h2 className="k-h2">{t("sa_recherche")}</h2>
              <Link href={`/admin/contacts/${c.reference}/modifier`} className="k-a" style={{ fontSize: 14 }}>{t("modifier_criteres")}</Link>
            </div>
            {recherche.length ? (
              <div className="k-wrap">
                {recherche.map((m, i) => <span key={`${m}-${i}`} className="k-chip">{m}</span>)}
              </div>
            ) : (
              <p className="k-note">{t("recherche_vide")}</p>
            )}
          </section>

          <section className="k-section">
            <h2 className="k-h2" style={{ marginBottom: 12 }}>{t("biens_correspondants")}</h2>
            <p className="k-note" style={{ marginTop: 0 }}>{t("biens_rayon", { km: RAYON_KM })}</p>
            {refusProposer && biens.tousPays.biens.length ? <p className="k-band k-band-orange"><TexteEntier texte={erreur(t, refusProposer)} /></p> : null}
            <ChoixPays libelle={t("pays_masquer")} memePays={listeBiens(biens.memePays)} tousPays={listeBiens(biens.tousPays)} />
          </section>
          </>) : null}

          <section className="k-section">
            <h2 className="k-h2" style={{ marginBottom: 12 }}>{t("historique")}</h2>
            {historique.length === 0 && !nonLus.includes("historique") ? <ListeVide cle="contacts.historique" /> : null}
            {historique.map((h) => (
              <div key={h.id} className="kc-hist">
                <span className="k-lbl" style={{ paddingTop: 3 }}>{dateCourte(h.le)}</span>
                <p>
                  <strong style={{ fontWeight: 600 }}>{lib(tl, "types_echange", h.type_echange)}</strong>
                  {h.texte ? <>{" · "}<TexteSaisi texte={h.texte} /></> : null}
                </p>
              </div>
            ))}
            {sql50 && cle ? <FormEchange reference={c.reference} types={typesEchange.map((code) => ({ code, libelle: lib(tl, "types_echange", code) }))} /> : null}
          </section>
        </div>

        <aside className="k-side" style={{ gap: 36 }}>
          {c.prochaine_action ? (
            <section id="prochaine-action" className="k-card k-card-orange kc-card-orange">
              <p className="k-lbl"><span className="k-pulse" aria-hidden="true" />{t("prochaine_action")}</p>
              <p className="k-card-title">{c.prochaine_action}</p>
              {c.prochaine_action_le ? <p className="kc-quand">{quand(t, c.prochaine_action_le, maintenantIso)}</p> : null}
              <ActionFaite reference={c.reference} texte={c.prochaine_action} leLocal={versSaisieLocale(c.prochaine_action_le)} />
            </section>
          ) : (
            <section id="prochaine-action" className="k-card kc-card-neutre">
              <p className="k-lbl">{t("prochaine_action")}</p>
              <p className="k-note">{t("action_aucune_fiche")}</p>
              {sql50 && cle ? <FormAction reference={c.reference} /> : null}
            </section>
          )}

          {doublons.length ? (
            <section className="k-card k-card-jaune">
              <p className="k-lbl"><span className="k-pulse" aria-hidden="true" />{t("doublon_possible")}</p>
              <p style={{ margin: 0, fontSize: 16, lineHeight: 1.45, fontWeight: 600 }}><TexteEntier texte={t("doublon_texte", { n: doublons.length, motifs: motifs.join(", ") })} /></p>
              <Link href={`/admin/contacts/doublons?a=${c.reference}&b=${doublons[0].reference}`} className="kc-lien-noir">{t("comparer_fusionner")}</Link>
            </section>
          ) : null}

          <section className="k-stack">
            <h2 className="k-h2">{t("conformite")}</h2>
            {nonLus.includes("conformite") ? null : (<>
            <div className="k-kv"><span>{t("kyc_identite")}</span><StatutExplique statut={`contacts_kyc.${conformite.kyc}`} compact><strong className={CLASSE_KYC[conformite.kyc]}>{t(`kyc.${conformite.kyc}`)}</strong></StatutExplique></div>
            <div className="k-kv"><span>{t("piece_identite")}</span><span>{conformite.piece_fichiers ? t("piece_chiffree", { n: conformite.piece_fichiers }) : t("piece_absente")}</span></div>
            </>)}
            <div className="k-kv">
              <span><TexteEntier texte={t("consentement_emails")} /></span>
              <span>
                {c.consentement_offres === true
                  ? c.consentement_le ? t("consentement_oui_depuis", { date: dateCourte(c.consentement_le) }) : t("oui")
                  : c.consentement_offres === false ? (c.consentement_le ? t("consentement_non_depuis", { date: dateCourte(c.consentement_le) }) : t("non")) : conformite.consentement_a_demander ? t("consentement_a_demander") : t("consentement_inconnu")}
              </span>
            </div>
            {nonLus.includes("conformite") ? null : <div className="k-kv"><span>{t("conservation")}</span><span>{conformite.fin_conservation ? dateCourte(conformite.fin_conservation) : t("conservation_inconnue")}</span></div>}
          </section>

          {emails ? (
            <section id="emails" className="k-stack">
              <h2 className="k-h2"><TexteEntier texte={te("fiche_titre")} /></h2>
              {!emails.sql60 ? <p className="k-band k-band-jaune"><TexteEntier texte={te("etat_sql60")} /></p> : null}
              <p style={{ margin: 0 }}>
                <StatutExplique statut={`contacts_accord.${accord}`}>
                  <span className={`kc-accord kc-accord-${accord}`}>
                    {accord === "oui" && c.consentement_le ? te("accord_oui_depuis", { date: dateCourte(c.consentement_le) }) : te(`accord.${accord}`)}
                  </span>
                </StatutExplique>
              </p>
              {emails.sql60 ? <SaluerPrenom reference={c.reference} initial={emails.saluerPrenom} desactive={c.type_contact === "societe"} /> : null}
              {emails.sql60 && emails.marquages ? (
                <MarquagesEmails
                  reference={c.reference}
                  sql61={emails.marquages.sql61}
                  clientMapa={emails.marquages.clientMapa}
                  clientMapaDepuis={emails.marquages.clientMapaLe ? dateCourte(emails.marquages.clientMapaLe) : null}
                  clientMapaPar={emails.marquages.clientMapaPar}
                  clientAffaire={emails.marquages.clientAffaire}
                  connu={emails.marquages.connu}
                  refus={accord === "non"}
                />
              ) : null}
              {emails.envoyes.length ? (
                <ul className="kc-emails">
                  {emails.envoyes.map((x, i) => (
                    <li key={`${x.envoye_le}-${i}`}>
                      <span className="k-lbl">{dateCourte(x.envoye_le)}</span>
                      <span>{x.nom} · {x.langue.toUpperCase()}{x.choix ? <> · <strong>{te(`choix.${x.choix}`)}</strong></> : null}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <ListeVide cle="contacts.emails" />
              )}
              {c.email && accord !== "non" ? <Link href={`/admin/emails/envoi/nouveau?q=${encodeURIComponent(c.reference)}`} className="k-btn k-btn-ghost"><span><TexteEntier texte={te("ecrire_email")} /></span></Link> : null}
            </section>
          ) : null}

          <section className="k-stack">
            <h2 className="k-h2">{t("origine")}</h2>
            <div className="k-kv"><span>{t("champ_source")}</span><span>{c.source ? lib(tl, "sources_contact", c.source) : t("non_renseigne")}</span></div>
            {c.reference_externe ? <div className="k-kv"><span>{t("champ_reference_externe")}</span><span className="k-ref" style={{ fontSize: 14 }}>{c.reference_externe}</span></div> : null}
            {conformite.reference_apimo ? <div className="k-kv"><span><TexteEntier texte={t("reference_apimo")} /></span><span className="k-ref" style={{ fontSize: 14, overflowWrap: "anywhere" }}>{conformite.reference_apimo}</span></div> : null}
            {c.origine_table ? <div className="k-kv"><span>{t("origine_reprise")}</span><span>{lib(tl, "origines_reprise", c.origine_table)}</span></div> : null}
            {conformite.importe ? <div className="k-kv"><span>{t("origine_reprise")}</span><span>{t("importe_le", { date: dateCourte(conformite.importe.le), numero: conformite.importe.numero ?? "" })}</span></div> : null}
            <div className="k-kv"><span>{t("champ_charge_par")}</span><span>{c.charge_par ? (tc.has(`listes.personnes.${c.charge_par}`) ? tc(`listes.personnes.${c.charge_par}`) : c.charge_par) : t("non_renseigne")}</span></div>
            {fusions.map((f) => (
              <div key={f.id} className="k-stack" style={{ gap: 8, paddingTop: 8, borderTop: "1px solid var(--k-filet)" }}>
                <p className="k-note"><TexteEntier texte={t("fusion_annulable", { ref: f.absorbe_reference ?? "", date: dateCourte(f.annulable_jusqu) })} /></p>
                <DefaireFusion fusionId={f.id} />
              </div>
            ))}
          </section>

          {cle ? <section className="k-stack"><EffacerPersonne initial={c.email ?? c.telephone ?? ""} /></section> : null}
        </aside>
      </div>
    </div>
  );
}
