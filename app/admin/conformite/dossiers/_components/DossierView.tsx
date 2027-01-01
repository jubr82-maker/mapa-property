// Chantier 2B (dec. 2026) : ecran du dossier de conformite (maquette 4).
// Vue sans acces base : recoit ce que la page a lu (apres ouverture
// journalisee) et l'affiche. Les formulaires sont des composants clients.
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { RaisonsBlocage } from "@/app/admin/_k/raisons";
import { nomAdmin } from "@/lib/admin/nom-admin";
import { DECISIONS, ETATS_PARTIE, NIVEAUX_RISQUE, PARTIES_DOSSIER, SIGNAUX, type ResultatFiltrage, type SourceFiltrage, type StatutPiece, type TypePiece } from "@/lib/conformite/listes";
import { bandeauDossier, champCompteDuRole, dateCourte, dateHeure, etatLigneLux, jourHeure, TOTAL_PARTIES, versionListe, type DossierVue, type FiltrageVue, type Lettre } from "@/lib/conformite/ecrans/dossier";
import {
  BeneficiaireForm, ChoixPuces, CompteForm, DecisionForm, EtatPartiePuces, FiltrageManuelForm, LancerFiltrage, OuiNonPuces, PieceIdentiteForm, PieceStatutDepot,
  PieceVueOriginalForm, PpeForm, RisqueForm, VigilanceForm,
} from "./DossierFormulaires";
import { formatPrice } from "@/lib/format/numbers";
import { ListeVide } from "@/components/admin/aide/ListeVide";
import { StatutExplique } from "@/components/admin/aide/StatutExplique";
import { NomPropre, TexteEntier } from "@/components/ui/NomPropre";
import { Retour } from "@/app/admin/_k/Retour";

// Documents exacts (dec. 2026) : les lignes UE et ONU ne menent plus a la
// carte generique ni au moteur ONU (la correspondance s'affiche dans la fiche
// du contact, a cote de celle du client) ; ces sites restent dans les liens
// officiels de l'espace conformite. Sanctions du Luxembourg : page de l'AED.
const LIENS = {
  aed_sanctions: "https://pfi.public.lu/fr/blanchiment/sanctions-financieres-internationale.html",
  pays_haut_risque: "https://www.fatf-gafi.org/en/countries/black-and-grey-lists.html",
  rbe: "https://www.lbr.lu",
} as const;

const GRAVITE: Record<ResultatFiltrage, number> = { aucune_correspondance: 0, a_examiner: 1, confirmee: 2 };

function Ligne({ libelle, children, etat }: { libelle: React.ReactNode; children?: React.ReactNode; etat?: React.ReactNode }) {
  return (
    <div className="k-r">
      <span>{libelle}</span>
      <span className="k-kyc-lines">{children}</span>
      <span>{etat}</span>
    </div>
  );
}

function Section({ lettre, d, children, sousTitre, fige }: { lettre: Lettre; d: DossierVue; children: React.ReactNode; sousTitre?: React.ReactNode; fige?: React.ReactNode }) {
  const t = useTranslations("admin_dossier");
  return (
    <section className="k-section" aria-labelledby={`kyc-${lettre}`}>
      <div className="k-kyc-sechead">
        <h2 className="k-h2" id={`kyc-${lettre}`}>
          {t(`sections.${lettre}`)}
        </h2>
        {fige ?? <EtatPartiePuces dossierId={d.dossier.id} lettre={lettre} etat={d.dossier.etats[lettre]} />}
      </div>
      {sousTitre ? <p className="k-sub">{sousTitre}</p> : null}
      {children}
    </section>
  );
}

export function DossierView(d: DossierVue) {
  const t = useTranslations("admin_dossier");
  const tl = useTranslations("admin_listes");
  const locale = useLocale();
  const id = d.dossier.id;
  const dos = d.dossier;
  const fait = PARTIES_DOSSIER.filter((p) => dos.etats[p.lettre] === "fait" || dos.etats[p.lettre] === "sans_objet").length;
  const nom = d.contact.nom || d.contact.reference;

  const puce = (statut: StatutPiece | null | undefined) => (
    <StatutExplique statut={`conf_piece.${statut === "recue" || statut === "sans_objet" ? statut : "manque"}`} compact>
      {statut === "recue" ? <span className="k-ok">{tl("statuts_piece.recue")}</span> : statut === "sans_objet" ? <span className="k-na">{tl("statuts_piece.sans_objet")}</span> : <span className="k-todo">{tl("statuts_piece.manque")}</span>}
    </StatutExplique>
  );
  const resultat = (r: ResultatFiltrage | null) =>
    r === "aucune_correspondance" ? <span className="k-ok">{t("d.rien")}</span> : r === "a_examiner" ? <span className="k-warn">{t("d.a_examiner")}</span> : r === "confirmee" ? <span className="k-todo">{t("d.confirme")}</span> : <span className="k-todo">{tl("etats_partie.a_faire")}</span>;
  // Resultat de la ligne, avec son explication (« A faire » se comprend seul).
  const resultatExplique = (r: ResultatFiltrage | null) => (
    <StatutExplique statut={`conf_filtrage.${r ?? ""}`} compact>
      {resultat(r)}
    </StatutExplique>
  );
  const sansObjet = <span className="k-na">{tl("etats_partie.sans_objet")}</span>;
  const pire = (fs: FiltrageVue[]): ResultatFiltrage | null => (fs.length ? fs.reduce((a, f) => (GRAVITE[f.resultat] > GRAVITE[a] ? f.resultat : a), "aucune_correspondance" as ResultatFiltrage) : null);
  const ouiNon = (v: boolean | null) => (v === true ? t("oui") : v === false ? t("non") : t("non_renseigne"));

  // Une piece : detail (date, fichier, Ouvrir) puis statut et depot.
  const piece = (type: TypePiece, detail?: React.ReactNode) => {
    const p = d.pieces[type];
    return (
      <>
        {detail ? <span>{detail}</span> : null}
        {p?.statut === "recue" && p.date_reception ? (
          <span>
            {t("b.recue_le", { date: dateCourte(p.date_reception) })}
            {p.a_fichier ? (
              <>
                {" · "}
                {t("b.fichier")}{" "}
                <a className="k-a" href={`/api/admin/conformite/pieces/${p.id}`}>
                  {t("b.ouvrir")}
                </a>
              </>
            ) : null}
          </span>
        ) : null}
        {p?.statut === "recue" && !p.a_fichier ? <span className="k-note">{t("b.sans_fichier")}</span> : null}
        <PieceStatutDepot dossierId={id} typePiece={type} statut={p?.statut ?? null} />
      </>
    );
  };

  const filtragesDe = (s: SourceFiltrage) => d.filtrages.filter((f) => f.source === s);
  const sanctions = (s: "sanctions_ue" | "sanctions_onu") => {
    const fs = filtragesDe(s);
    return (
      <Ligne key={s} libelle={tl(`sources_filtrage.${s}`)} etat={resultatExplique(pire(fs))}>
        {fs.length === 0 ? <span>{t("d.pas_fait")}</span> : null}
        {fs.map((f) => (
          <span key={f.id} className="k-kyc-lines">
            <span>
              <span className="k-kyc-ref">{f.contact_reference}</span> · {t("d.auto", { date: dateHeure(f.fait_le), version: versionListe(f.version_liste) })}
              {f.resultat !== "aucune_correspondance" ? <> · {resultat(f.resultat)}</> : null}
              {f.revue && f.revue_le ? <> · {t("d.revu_le", { revue: tl(`revues_filtrage.${f.revue}`), date: dateHeure(f.revue_le) })}</> : null}
            </span>
            {/* La correspondance s'affiche dans la fiche du contact, a cote de celle du client (« Ce n'est pas lui » avec son motif, ou « C'est lui »). */}
            {f.resultat !== "aucune_correspondance" && !f.revue && f.contact_reference ? (
              <a className="k-a" href={`/admin/contacts/${f.contact_reference}/kyc/controles#section-filtrage`}>
                {t("d.voir_correspondance")}
              </a>
            ) : null}
          </span>
        ))}
      </Ligne>
    );
  };
  const lux = etatLigneLux(pire(filtragesDe("sanctions_ue")), pire(filtragesDe("sanctions_onu")));
  const manuel = (s: "pays_haut_risque" | "presse_defavorable" | "rbe", libelle: React.ReactNode, aide: string) => {
    const f = filtragesDe(s)[0];
    return (
      <Ligne key={s} libelle={libelle} etat={resultatExplique(f?.resultat ?? null)}>
        <span>{f ? t("d.manuel_le", { date: dateCourte(f.fait_le.slice(0, 10)) }) : aide}</span>
        <FiltrageManuelForm dossierId={id} source={s} aujourdhui={d.aujourdhui} />
      </Ligne>
    );
  };
  const confirmee = d.filtrages.some((f) => f.resultat === "confirmee" && (f.source === "sanctions_ue" || f.source === "sanctions_onu"));
  const ppe = filtragesDe("ppe")[0];

  const pret = d.pieces.accord_pret;
  const vigilance = dos.niveau_risque === "eleve" || dos.signaux.signal_ppe === true || dos.ppe_reponse.startsWith("oui_");
  const bandeau = bandeauDossier(d.raisons, dos.etats);
  const roles = ["vendeur", "acquereur", "bailleur", "locataire", ...(d.partie.role === "mandataire" ? ["mandataire"] : [])];
  // Documents exacts : questions propres au role (compte au nom du client, partie E).
  const of = d.origineFonds;
  const compte = champCompteDuRole(d.partie.role, of);
  const ligneCompte = (champ: "compte_recoit_au_nom" | "e_compte_payeur_au_nom", valeur: boolean | null) => (
    <Ligne
      libelle={t(champ === "compte_recoit_au_nom" ? "compte.recoit" : of.applicable && of.paie === "loyer" ? "compte.paie_loyer" : "compte.paie_prix")}
      etat={<span className={valeur === true ? "k-ok" : valeur === false ? "k-warn" : "k-na"}>{ouiNon(valeur)}</span>}
    >
      <span>{t("compte.question")}</span>
      {valeur === false && (dos.compte_titulaire || dos.compte_raison) ? (
        <span>{t("compte.resume", { titulaire: dos.compte_titulaire ?? "", raison: dos.compte_raison ?? "" })}</span>
      ) : null}
      <CompteForm dossierId={id} champ={champ} valeur={valeur} titulaire={dos.compte_titulaire} raison={dos.compte_raison} />
    </Ligne>
  );

  return (
    <div className="k-page">
      <header className="k-stack">
        <Retour parent="/admin/conformite/dossiers" />
        {/* Refonte KYC, etape 2 (23 dec. 2026) : acces au nouveau parcours en questions. */}
        <a className="k-btn" style={{ alignSelf: "flex-start" }} href={`/admin/conformite/dossiers/${dos.reference}/parcours`}>
          {t("parcours_bouton")}
        </a>
        <p className="k-lbl">
          <a className="k-a-plain" href={`/admin/contacts/${d.contact.reference}`}>
            {d.contact.nom ? `${d.contact.nom} · ${d.contact.reference}` : d.contact.reference}
          </a>
          {" · "}
          <a className="k-a" href={`/admin/contacts/${d.contact.reference}/kyc/client`}><TexteEntier texte={t("fiche_kyc")} /></a>
          {d.affaire ? (
            <>
              {" / "}
              <a className="k-a-plain" href={`/admin/affaires/${d.affaire.reference}`}>
                {t("fil_affaire", { ref: d.affaire.reference })}
              </a>
            </>
          ) : null}
          {" / "}
          <TexteEntier texte={t("fil_dossier", { ref: dos.reference })} />
        </p>
        <h1 className="k-h1"><TexteEntier texte={t("titre", { nom })} /></h1>
        <p className="k-sub">{t("intro")}</p>
        {d.blocageInconnu ? (
          <div className="k-band k-band-jaune" role="status">
            <strong>{t("blocage_inconnu_titre")}</strong>
            <span>{t("blocage_inconnu")}</span>
          </div>
        ) : d.raisons.length ? (
          <div className="k-band k-band-orange" role="status">
            <strong>{t(d.signature === "compromis" ? "bloque_compromis" : d.signature === "acte" ? "bloque_acte" : "bloque_bail")}</strong>
            {bandeau.manques.length ? (
              <span>
                {t("manque")} {new Intl.ListFormat(locale, { type: "conjunction" }).format(bandeau.manques.map((m) => t(`bandeau_parties.${m}`)))}.
              </span>
            ) : (
              <span>{t("manque")}</span>
            )}
            <RaisonsBlocage raisons={bandeau.autres} />
          </div>
        ) : (
          <div className="k-band k-band-vert" role="status">
            <strong>{t(fait === TOTAL_PARTIES ? "complet_titre" : "rien_ne_bloque_titre")}</strong>
            <span>{t("complet")}</span>
          </div>
        )}
        {!d.sql50 ? <p className="k-note">{t("sql50")}</p> : null}
        {d.cleAbsente ? <p className="k-error">{t("cle_absente")}</p> : null}
      </header>

      <div className="k-cols">
        <div className="k-main">
          <Section lettre="A" d={d}>
            <Ligne libelle={t("a.role")}>
              <span className="k-wrap">
                {roles.map((r) => (
                  <span key={r} className={r === d.partie.role ? "k-chip k-chip-on" : "k-chip"}>
                    {tl(`roles.${r}`)}
                  </span>
                ))}
              </span>
            </Ligne>
            <Ligne libelle={t("a.type")}>
              <span className="k-wrap">
                {(["personne_physique", "societe"] as const).map((c) => (
                  <span key={c} className={(c === "societe") === d.partie.est_societe ? "k-chip k-chip-on" : "k-chip"}>
                    {tl(`types_contact.${c}`)}
                  </span>
                ))}
              </span>
            </Ligne>
            <Ligne libelle={t("a.rencontre")}>
              <ChoixPuces dossierId={id} champ="mode_rencontre" valeur={dos.mode_rencontre} />
            </Ligne>
            <Ligne libelle={t("a.objet")}>
              <ChoixPuces dossierId={id} champ="objet" valeur={dos.objet} />
            </Ligne>
            <Ligne libelle={t("a.bien")}>
              <span>
                {d.bien && (d.bien.reference || d.bien.titre || d.bien.prix !== null)
                  ? <NomPropre texte={[d.bien.reference, d.bien.titre, d.bien.prix !== null ? formatPrice(d.bien.prix, "fr") : null].filter(Boolean).join(" · ")} />
                  : t("a.aucun_bien")}
              </span>
            </Ligne>
            {compte === "compte_recoit_au_nom" ? ligneCompte(compte, dos.compte_recoit_au_nom) : null}
            <Ligne libelle={t("a.ouvert")}>
              <span>
                {dateCourte(dos.cree_le.slice(0, 10))} · {nomAdmin(d.charge_par) || t("non_renseigne")}
              </span>
            </Ligne>
          </Section>

          <Section lettre="B" d={d} sousTitre={t("b.sous_titre")}>
            <Ligne libelle={t("b.original")} etat={dos.piece_vue_original_le ? <span className="k-ok">{tl("etats_partie.fait")}</span> : <span className="k-todo">{tl("etats_partie.a_faire")}</span>}>
              {dos.piece_vue_original_le ? <span>{t("b.original_le", { date: dateCourte(dos.piece_vue_original_le) })}</span> : null}
              <PieceVueOriginalForm dossierId={id} date={dos.piece_vue_original_le} />
            </Ligne>
            <Ligne
              libelle={t("b.piece")}
              etat={
                <StatutExplique statut={`conf_identite.${dos.etat_piece}`} compact>
                  {dos.etat_piece === "valide" ? <span className="k-ok">{t("b.valide")}</span> : dos.etat_piece === "expire_bientot" ? <span className="k-warn">{t("b.expire_bientot")}</span> : dos.etat_piece === "expiree" ? <span className="k-todo">{t("b.expiree")}</span> : <span className="k-todo">{tl("etats_partie.a_faire")}</span>}
                </StatutExplique>
              }
            >
              {dos.piece_type || dos.piece_numero || dos.piece_expiration ? (
                <span>
                  {[dos.piece_type ? tl(`types_piece_identite.${dos.piece_type}`) : null, dos.piece_numero ? t("b.numero", { numero: dos.piece_numero }) : null, dos.piece_expiration ? t("b.valable", { date: dateCourte(dos.piece_expiration) }) : null]
                    .filter(Boolean)
                    .join(" · ")}
                </span>
              ) : null}
              <PieceIdentiteForm dossierId={id} type={dos.piece_type} numero={dos.piece_numero} expiration={dos.piece_expiration} />
              {piece("piece_identite")}
            </Ligne>
            <Ligne libelle={t("b.domicile")} etat={puce(d.pieces.justificatif_domicile?.statut)}>
              {piece("justificatif_domicile")}
            </Ligne>
            <Ligne libelle={t("b.sejour")} etat={puce(d.pieces.titre_sejour?.statut)}>
              {piece("titre_sejour")}
            </Ligne>
            <Ligne libelle={t("b.mandataire")} etat={puce(d.pieces.procuration_mandataire?.statut)}>
              {piece("procuration_mandataire")}
            </Ligne>
            {d.partie.est_societe ? (
              (["extrait_rcs", "statuts_coordonnes", "pouvoir_signataire"] as const).map((p) => (
                <Ligne key={p} libelle={tl(`types_piece.${p}`)} etat={puce(d.pieces[p]?.statut)}>
                  {piece(p)}
                </Ligne>
              ))
            ) : (
              <Ligne libelle={t("b.societe")} etat={sansObjet}>
                <span>{t("b.societe_detail")}</span>
              </Ligne>
            )}
          </Section>

          <Section
            lettre="C"
            d={d}
            sousTitre={
              <>
                <TexteEntier texte={t("c.intro_avant")} />{" "}
                <a className="k-a" href={LIENS.rbe} target="_blank" rel="noopener noreferrer">
                  {t("c.rbe")}
                </a>
                {t("c.intro_apres")}
              </>
            }
          >
            {!d.partie.est_societe ? (
              <Ligne libelle={t("c.cette_partie")} etat={sansObjet}>
                <span>{tl("types_contact.personne_physique")}</span>
              </Ligne>
            ) : (
              <>
                {d.beneficiaires.length === 0 ? <ListeVide cle="conformite.dossier_beneficiaires" /> : null}
                {d.beneficiaires.map((b) => (
                  <Ligne
                    key={b.id}
                    libelle={
                      <a className="k-a-plain" href={`/admin/contacts/${b.personne_reference}`}>
                        {b.personne_nom ? `${b.personne_nom} · ` : ""}
                        <span className="k-kyc-ref">{b.personne_reference}</span>
                      </a>
                    }
                    etat={b.identite_verifiee && b.conforme_rbe === true && b.rbe_extrait_depose ? <span className="k-ok">{tl("etats_partie.fait")}</span> : <span className="k-todo">{tl("etats_partie.a_faire")}</span>}
                  >
                    <span>
                      {[b.pourcentage !== null ? t("c.pourcentage", { p: b.pourcentage }) : null, tl(`types_controle.${b.type_controle}`)].filter(Boolean).join(" · ")}
                    </span>
                    <span>
                      {[
                        t(b.identite_verifiee ? "c.identite_ok" : "c.identite_ko"),
                        t(b.conforme_rbe === true ? "c.rbe_ok" : b.conforme_rbe === false ? "c.rbe_ko" : "c.rbe_inconnu"),
                        b.rbe_extrait_depose && b.rbe_date ? t("c.extrait", { date: dateCourte(b.rbe_date) }) : t("c.extrait_absent"),
                      ].join(" · ")}
                    </span>
                  </Ligne>
                ))}
                <div className="k-r k-r2">
                  <BeneficiaireForm dossierId={id} />
                  <span />
                </div>
              </>
            )}
          </Section>

          <Section lettre="D" d={d} sousTitre={t("d.sous_titre")}>
            <div className="k-r k-r2">
              <LancerFiltrage dossierId={id} />
              <span />
            </div>
            {sanctions("sanctions_ue")}
            {sanctions("sanctions_onu")}
            <Ligne
              libelle={t("d.lux")}
              etat={
                <StatutExplique statut={`conf_lux.${lux}`} compact>
                  {lux === "couvert" ? <span className="k-ok">{t("d.couvert")}</span>
                    : lux === "a_examiner" ? <span className="k-warn">{t("d.a_examiner")}</span>
                    : lux === "confirme" ? <span className="k-todo">{t("d.confirme")}</span>
                    : <span className="k-todo">{tl("etats_partie.a_faire")}</span>}
                </StatutExplique>
              }
            >
              <span>{t("d.lux_detail")}</span>
              {lux !== "couvert" ? <span>{t(`d.lux_suit.${lux}`)}</span> : null}
              <a className="k-a" href={LIENS.aed_sanctions} target="_blank" rel="noopener noreferrer">
                {t("d.lux_aed")}
              </a>
            </Ligne>
            <Ligne libelle={t("d.ppe")} etat={dos.ppe_controle_fait || ppe ? resultatExplique(ppe?.resultat ?? null) : <span className="k-todo">{tl("etats_partie.a_faire")}</span>}>
              <span>
                {t("d.ppe_reponse", { reponse: tl(`reponses_ppe.${dos.ppe_reponse}`) })} · {t(dos.ppe_controle_fait ? "d.ppe_fait" : "d.ppe_absent")}
                {ppe ? <> · {dateCourte(ppe.fait_le.slice(0, 10))}</> : null}
              </span>
              <PpeForm dossierId={id} contactId={d.contact.id} reponse={dos.ppe_reponse} />
            </Ligne>
            {manuel(
              "pays_haut_risque",
              <a className="k-a" href={LIENS.pays_haut_risque} target="_blank" rel="noopener noreferrer">
                {t("d.pays")}
              </a>,
              t("d.pays_detail"),
            )}
            {manuel("presse_defavorable", t("d.presse"), t("d.presse_detail"))}
            {d.partie.est_societe ? (
              manuel(
                "rbe",
                <a className="k-a" href={LIENS.rbe} target="_blank" rel="noopener noreferrer">
                  {t("d.rbe")}
                </a>,
                t("d.rbe_detail"),
              )
            ) : (
              <Ligne libelle={t("d.rbe")} etat={sansObjet}>
                <span>{t("d.rbe_sans_objet")}</span>
              </Ligne>
            )}
            <Ligne
              libelle={t("d.avant_acte")}
              etat={
                <StatutExplique statut={d.refiltrage.length ? "conf_avant_acte.a_refaire" : "conf_avant_acte.prevu"} compact>
                  {d.refiltrage.length ? <span className="k-todo">{t("d.a_refaire")}</span> : <span className="k-na">{t("d.prevu")}</span>}
                </StatutExplique>
              }
            >
              <span>{t("d.avant_acte_detail")}</span>
              {d.refiltrage.map((r) => (
                <span key={`${r.contact}-${r.source}`}>{t("d.a_refaire_detail", { contact: r.contact, source: tl(`sources_filtrage.${r.source}`), jours: r.jours })}</span>
              ))}
            </Ligne>
            {confirmee ? (
              <div className="k-band k-band-orange" role="alert">
                <strong>{t("d.procedure_titre")}</strong>
                <span><TexteEntier texte={t("d.procedure")} /></span>
              </div>
            ) : null}
          </Section>

          {!of.applicable ? (
            <Section lettre="E" d={d} fige={<span className="k-na">{tl("etats_partie.sans_objet")}</span>}>
              <Ligne libelle={t(`e.sans_objet.${of.raison}`)} etat={sansObjet}>
                <span>{t("e.sans_objet_detail")}</span>
              </Ligne>
            </Section>
          ) : (
            <Section lettre="E" d={d}>
              <Ligne libelle={t("e.questionnaire")} etat={puce(d.pieces.questionnaire_client?.statut)}>
                {piece("questionnaire_client")}
              </Ligne>
              {of.paie === "prix" ? (
                <>
                  <Ligne libelle={t("e.epargne")} etat={puce(d.pieces.preuve_fonds_propres?.statut)}>
                    {piece("preuve_fonds_propres")}
                  </Ligne>
                  <Ligne
                    libelle={t("e.pret")}
                    etat={d.partie.avec_pret === false || pret?.statut === "sans_objet" ? sansObjet : pret?.statut === "recue" ? <span className="k-ok">{tl("statuts_piece.recue")}</span> : <span className="k-todo">{t("e.a_fournir")}</span>}
                  >
                    {d.partie.avec_pret === false ? <span>{t("e.sans_pret")}</span> : piece("accord_pret")}
                  </Ligne>
                </>
              ) : (
                <Ligne libelle={tl("types_piece.justificatifs_revenus")} etat={puce(d.pieces.justificatifs_revenus?.statut)}>
                  {piece("justificatifs_revenus")}
                </Ligne>
              )}
              {ligneCompte("e_compte_payeur_au_nom", dos.e_compte_payeur_au_nom)}
              <Ligne libelle={t("e.tiers")} etat={<span className={dos.signaux.signal_paiement_tiers === false ? "k-ok" : dos.signaux.signal_paiement_tiers === true ? "k-todo" : "k-na"}>{ouiNon(dos.signaux.signal_paiement_tiers)}</span>}>
                <span><TexteEntier texte={t("e.tiers_detail")} /></span>
                <OuiNonPuces dossierId={id} champ="signal_paiement_tiers" valeur={dos.signaux.signal_paiement_tiers} />
              </Ligne>
              <Ligne libelle={t("e.coherence")} etat={<span className={dos.e_coherence === true ? "k-ok" : dos.e_coherence === false ? "k-todo" : "k-na"}>{ouiNon(dos.e_coherence)}</span>}>
                <span>{t("e.coherence_detail")}</span>
                <OuiNonPuces dossierId={id} champ="e_coherence" valeur={dos.e_coherence} />
              </Ligne>
            </Section>
          )}

          <Section lettre="F" d={d} sousTitre={t("f.sous_titre")}>
            {SIGNAUX.map((s) => (
              <div key={s.colonne} className="k-r">
                <span className="k-kyc-span2">{tl(`signaux.${s.colonne}`)}</span>
                <OuiNonPuces dossierId={id} champ={s.colonne} valeur={dos.signaux[s.colonne]} />
              </div>
            ))}
            <p className="k-kyc-propose">
              {t("f.propose")} <strong>{d.proposition.niveau ? tl(`niveaux_risque.${d.proposition.niveau}`) : t("f.propose_attente")}</strong> {t(`f.propose_${d.proposition.cle}`, { n: d.proposition.n })}
            </p>
            <div className="k-stack" style={{ marginTop: 12 }}>
              <p className="k-wrap">
                {NIVEAUX_RISQUE.map((n) => (
                  <StatutExplique key={n.code} statut={`conf_risque.${n.code}`} compact>
                    <span className="k-note">{tl(`niveaux_risque.${n.code}`)}</span>
                  </StatutExplique>
                ))}
              </p>
              <RisqueForm dossierId={id} niveau={dos.niveau_risque} justification={dos.justification_risque} permis={d.niveauxPermis} />
            </div>
          </Section>

          <Section lettre="G" d={d} sousTitre={t("g.sous_titre")}>
            {vigilance ? (
              <VigilanceForm dossierId={id} vr={dos.vr} />
            ) : (
              <Ligne libelle={t("g.cette_partie")} etat={sansObjet}>
                <span>{t("g.liste")}</span>
              </Ligne>
            )}
          </Section>

          <Section lettre="H" d={d}>
            <p className="k-wrap">
              {DECISIONS.map((x) => (
                <StatutExplique key={x.code} statut={`conf_decision.${x.code}`} compact>
                  <span className="k-note">{tl(`decisions.${x.code}`)}</span>
                </StatutExplique>
              ))}
            </p>
            <Ligne
              libelle={t("h.decision")}
              etat={
                <StatutExplique statut={`conf_decision.${dos.decision ?? "a_decider"}`} compact>
                  {dos.decision ? <span className={dos.decision === "accepter" ? "k-ok" : dos.decision === "refuser" || dos.decision === "suspendre" ? "k-todo" : "k-warn"}>{tl(`decisions.${dos.decision}`)}</span> : <span className="k-todo">{t("h.a_decider")}</span>}
                </StatutExplique>
              }
            >
              {dos.decision === "sous_conditions" && dos.conditions_decision ? <span>{dos.conditions_decision}</span> : null}
              <DecisionForm dossierId={id} decision={dos.decision} conditions={dos.conditions_decision} validePar={dos.valide_par} noms={d.validateurs} niveauRetenu={!!dos.niveau_risque} />
            </Ligne>
            <Ligne libelle={t("h.revue")}>
              <span>{dos.prochaine_revue ? t("h.revue_le", { date: dateCourte(dos.prochaine_revue) }) : t("h.revue_calcul")}</span>
            </Ligne>
            {d.alerteOuverte === undefined ? null : (
              <Ligne libelle={t("h.alerte")}>
                <span>{t(d.alerteOuverte ? "oui" : "non")}</span>
              </Ligne>
            )}
            <Ligne libelle={t("h.valide")}>
              <span>
                {dos.valide_par && dos.valide_le ? (
                  <>
                    {tl(`validateurs.${dos.valide_par}`)} : <strong>{d.validateurs[dos.valide_par] || tl(`validateurs.${dos.valide_par}`)}</strong> · {dateCourte(dos.valide_le.slice(0, 10))}
                  </>
                ) : (
                  t("h.pas_valide")
                )}
              </span>
            </Ligne>
          </Section>
        </div>

        <aside className="k-side">
          <section className="k-stack">
            <p className="k-lbl">{t("cote.avancement")}</p>
            <p className="k-big">{t("cote.sur", { n: fait, total: TOTAL_PARTIES })}</p>
            <div className="k-progress" role="progressbar" aria-valuemin={0} aria-valuemax={TOTAL_PARTIES} aria-valuenow={fait}>
              <span style={{ width: `${Math.round((fait / TOTAL_PARTIES) * 100)}%` }} />
            </div>
            <p className="k-wrap">
              {ETATS_PARTIE.map((e) => (
                <StatutExplique key={e.code} statut={`conf_partie.${e.code}`} compact>
                  <span className="k-note">{tl(`etats_partie.${e.code}`)}</span>
                </StatutExplique>
              ))}
            </p>
          </section>
          <section className="k-section">
            <h2 className="k-h3">{t("cote.documents")}</h2>
            {d.documents.map((doc) => (
              <div key={doc.cle} className="k-r k-r2">
                <span>{doc.cle === "pieces" ? t("cote.doc_pieces", { role: tl(`roles.${d.partie.role}`).toLowerCase() }) : t(`cote.doc_${doc.cle}`)}</span>
                <StatutExplique
                  statut={`conf_envoi.${doc.cle === "questionnaire" && doc.recue_le ? "signe" : doc.cle === "notice" && doc.recue_le ? "remise" : doc.envoye_le ? "envoye" : "pas_envoye"}`}
                  compact
                >
                  {doc.cle === "questionnaire" && doc.recue_le ? (
                    <span className="k-ok">{t("cote.signe")}</span>
                  ) : doc.cle === "notice" && doc.recue_le ? (
                    <span className="k-ok">{t("cote.remise", { date: dateCourte(doc.recue_le).slice(0, 5) })}</span>
                  ) : doc.envoye_le ? (
                    <span className="k-ok">{t("cote.envoyee", { date: jourHeure(doc.envoye_le).slice(0, 5) })}</span>
                  ) : (
                    <span className="k-na">{t("cote.pas_envoye")}</span>
                  )}
                </StatutExplique>
              </div>
            ))}
            <div className="k-r k-r2">
              <span>{t("cote.offres")}</span>
              <span>{t(d.contact.consentement_offres === true ? "cote.accepte" : d.contact.consentement_offres === false ? "cote.refuse" : "cote.sans_reponse")}</span>
            </div>
          </section>
          <section className="k-section">
            <h2 className="k-h3">{t("cote.regles")}</h2>
            <div className="k-r k-r2">
              <span>{t("cote.conservation")}</span>
              <span>{dos.fin_conservation ? t("cote.conservation_date", { date: dateCourte(dos.fin_conservation) }) : t("cote.conservation_valeur")}</span>
            </div>
            <div className="k-r k-r2">
              <span>{t("cote.ia")}</span>
              <span>{t("cote.jamais")}</span>
            </div>
            <div className="k-r k-r2">
              <span>{t("cote.acces")}</span>
              <span>{t("cote.acces_valeur")}</span>
            </div>
          </section>
          <section className="k-section">
            <h2 className="k-h3">{t("cote.journal")}</h2>
            {d.journal.length === 0 ? <ListeVide cle="conformite.dossier_acces" /> : null}
            {d.journal.map((j, i) => (
              <div key={i} className="k-r k-r2">
                <span>{t("cote.journal_ligne", { qui: nomAdmin(j.qui), objet: tl(`objets_journal.${j.objet}`).toLowerCase(), action: tl(`actions_journal.${j.action}`).toLowerCase() })}</span>
                <span className="k-kyc-mono">{jourHeure(j.le)}</span>
              </div>
            ))}
          </section>
          <section className="k-stack k-kyc-filet">
            <p className="k-note"><TexteEntier texte={t("cote.inhabituel")} /></p>
            <a className="k-btn k-btn-alerte" href={`/admin/conformite/alertes/nouvelle?dossier=${encodeURIComponent(dos.reference)}`}>
              {t("cote.ouvrir_alerte")}
            </a>
          </section>
        </aside>
      </div>
    </div>
  );
}

/** Ouverture refusee (journal indisponible) ou dossier introuvable. */
export function DossierRefusView({ raison, aide }: { raison: "journal" | "introuvable" | "lecture"; aide?: React.ReactNode }) {
  const t = useTranslations("admin_dossier");
  return (
    <>
    {aide}
    <div className="k-page">
      <header className="k-stack">
        <Retour parent="/admin/conformite/dossiers" />
        <p className="k-lbl">{t("liste.lbl")}</p>
        <h1 className="k-h1">{t(raison === "introuvable" ? "introuvable_titre" : "refus_titre")}</h1>
        <div className={raison === "introuvable" ? "k-band k-band-gris" : "k-band k-band-orange"} role="alert">
          <span>{t(raison === "journal" ? "refus_journal" : raison === "lecture" ? "refus_lecture" : "introuvable")}</span>
        </div>
        <Link className="k-a" href="/admin/conformite/dossiers">
          {t("retour_liste")}
        </Link>
      </header>
    </div>
    </>
  );
}
