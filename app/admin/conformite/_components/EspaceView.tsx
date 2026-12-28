// Chantier 2B (dec. 2026) : vue de l'espace conformite (maquette 7).
// Composant sans acces a la base : il recoit des chiffres, des dates et des
// etats deja calcules (lib/conformite/ecrans/espace.ts).
// Espace conformite utilisable (11 dec. 2026) : chaque pastille vient avec
// son action. Le libelle dit quoi faire et qui le fait (le gerant, toi, ou
// chaque dossier KYC) ; un clic ouvre l'action (document prerempli puis
// depot signe, date dans la ligne, bouton Ajouter, lien vers les dossiers
// ou le controle manque, telechargement des listes).
import Link from "next/link";
import type { ReactNode } from "react";
import { useLocale, useTranslations } from "next-intl";
import {
  LIENS_OFFICIELS,
  type ChiffresAnnee, type CleAED, type CompteRegistre, type DocumentReference, type Echeance, type EtatListe, type EtatPoint, type LigneVeille, type PointAED,
  etatVeille,
} from "@/lib/conformite/ecrans/espace";
import {
  actionDuPoint, lienAjouter, lienDocumentSigne, lienModele,
  type CleDocumentSigne, type Signature,
} from "@/lib/conformite/ecrans/signatures";
import type { ListeSanctions } from "@/lib/conformite/listes";
import { ActionSigner } from "./ActionSigner";
import { BoutonListes } from "./BoutonListes";
import { DateEnLigne } from "./DateEnLigne";
import { ExportAed } from "./ExportAed";
import { dateCourte, montantCourt, nombre } from "./format";
import { BandeauSql, EtatListesSanctions, LiensEspace, Pastille } from "./ui";
import { VerifierNom } from "./VerifierNom";
import { TexteEntier, TexteSaisi } from "@/components/ui/NomPropre";
import type { EcheanceActes } from "@/lib/conformite/actes";
import { ListeVide } from "@/components/admin/aide/ListeVide";
import { StatutExplique } from "@/components/admin/aide/StatutExplique";

/** Groupes de donnees qu'une panne peut rendre illisibles (bandeau IA18). */
export type LectureEspace = "reglages" | "listes" | "signatures" | "dossiers" | "societes" | "affaires" | "alertes" | "registres";

export type EspaceProps = {
  sqlManquant: boolean;
  /** Donnees qui n'ont pas pu etre lues : leurs points ne sont jamais « prets ». */
  illisibles?: LectureEspace[];
  /** Table des documents signes ou colonnes de relecture absentes (SQL 52). */
  sql52?: boolean;
  bilan: { prets: number; total: number; urgent: CleAED | null };
  points: PointAED[];
  organisation: {
    responsableNom: string | null;
    responsableFonction: string | null;
    suppleantNom: string | null;
    nominationLe: string | null;
    goamlLe: string | null;
    /** Adresse du suppleant renseignee (par SQL seulement). */
    suppleantPret?: boolean;
    questionnaireReluLe?: string | null;
    noticeRelueLe?: string | null;
  };
  documents: DocumentReference[];
  /** null : lecture impossible. */
  chiffres: ChiffresAnnee | null;
  registres: CompteRegistre[];
  echeances: Echeance[];
  /** Documents exacts : acte notarie ou entree dans les lieux (alerte 15 jours avant, client non valide). */
  actes?: EcheanceActes | null;
  veille: LigneVeille[] | null;
  listes: EtatListe[] | null;
  /** Listes jamais telechargees et listes de plus de 48 heures. */
  fraicheur?: { jamais: ListeSanctions[]; anciennes: ListeSanctions[] };
  signatures?: Partial<Record<CleDocumentSigne, Signature>>;
  /** Controles a cocher dans chaque dossier : dossiers ou ils manquent (null : inconnu). */
  controles?: { ppe: number; presse: number; beneficiaires: number } | null;
  /** Jour de Luxembourg AAAA-MM-JJ (date maximale d'une signature). */
  aujourdhui?: string;
};

const PASTILLE_POINT: Record<EtatPoint, "ok" | "todo" | "warn"> = { pret: "ok", a_faire: "todo", a_verifier: "warn" };
const DOC_SIGNE: Partial<Record<string, CleDocumentSigne>> = { d07: "politique", d08: "evaluation" };

/** Ligne de l'espace : titre et note a gauche, etat a droite, action en dessous. */
function Ligne({ titre, note, etat, action, id }: { titre: ReactNode; note?: ReactNode; etat?: ReactNode; action?: ReactNode; id?: string }) {
  return (
    <div className="k-r k-r2" id={id}>
      <span>
        {titre}
        {note && (
          <>
            <br />
            <span className="k-note">{note}</span>
          </>
        )}
      </span>
      {etat ?? <span />}
      {action && <div className="k-r-suite">{action}</div>}
    </div>
  );
}

export function EspaceView(p: EspaceProps) {
  const t = useTranslations("admin_conformite");
  const locale = useLocale();
  const pret = p.bilan.prets === p.bilan.total;
  const illisibles = p.illisibles ?? [];
  const reglagesKo = illisibles.includes("reglages");
  const impossible = <Pastille etat="warn">{t("illisible.etat")}</Pastille>;
  const gerant = p.organisation.responsableNom ?? t("org.non_renseigne");
  const signatures = p.signatures ?? {};
  const aujourdhui = p.aujourdhui ?? "";
  const fraicheur = p.fraicheur ?? { jamais: [], anciennes: [] };
  const nomsListes = (ls: ListeSanctions[]) => {
    const noms = ls.map((l) => t(`listes.${l}`));
    return noms.length === 2 ? t("listes_action.et", { a: noms[0], b: noms[1] }) : (noms[0] ?? "");
  };
  const listesVives = fraicheur.jamais.length > 0 || fraicheur.anciennes.length > 0;

  // Chiffres de l'annee : « Non calcule » vient toujours avec sa raison.
  const parClients = (n: number | null) => (n === null ? null : t("kpi.pct", { n }));
  const c = p.chiffres;
  const kpis: { v: string | null; l: string; raison?: "chiffre" | "aucun_client" }[] = !c
    ? []
    : [
        { v: nombre(c.ventes, locale), l: t("kpi.ventes") },
        { v: nombre(c.locations, locale), l: t("kpi.locations", { n: c.locations10000 }) },
        { v: parClients(c.pctSocietes), l: t("kpi.societes"), raison: "aucun_client" },
        { v: parClients(c.pctNonResidents), l: t("kpi.non_residents"), raison: "chiffre" },
        { v: parClients(c.pctDistance), l: t("kpi.distance"), raison: "aucun_client" },
        { v: c.pays === null ? null : nombre(c.pays, locale), l: t("kpi.pays"), raison: "chiffre" },
        { v: c.prixMax === null ? t("kpi.aucun_prix") : montantCourt(c.prixMax, locale), l: t("kpi.prix_max") },
        { v: nombre(c.declarationsCrf, locale), l: t("kpi.crf") },
      ];
  const raisons = [...new Set(kpis.filter((k) => k.v === null && k.raison).map((k) => k.raison!))];

  /** Etat signe : « Signee le JJ/MM/AAAA par ... » et lien vers le document. */
  const signe = (doc: CleDocumentSigne, dateReglages: string | null) => {
    const s = signatures[doc];
    const cle = doc === "nomination" ? "actions.signe_le" : "actions.approuvee_le";
    const texte = s ? t(cle, { date: dateCourte(s.signe_le, locale), nom: s.signataire }) : dateReglages ? t("actions.date_seule", { date: dateCourte(dateReglages, locale) }) : null;
    return { texte, lien: s ? lienDocumentSigne(s.id) : null };
  };

  const actionPoint = (x: PointAED): ReactNode => {
    if (x.statut === "illisible") return null;
    const a = actionDuPoint(x);
    if (!a) {
      if (x.cle === "nomination" || x.cle === "politique" || x.cle === "evaluation") {
        const s = signe(x.cle, x.cle === "nomination" ? p.organisation.nominationLe : null);
        // Deja signe : le document signe, et un depot possible d'une nouvelle
        // version (document corrige, nouvelle signature annuelle).
        return (
          <span className="k-wrap">
            {s.lien && (
              <a className="k-a" href={s.lien}>
                {t("actions.voir_signe")}
              </a>
            )}
            <ActionSigner document={x.cle} libelle={t("actions.nouvelle_version")} signataire={gerant} aujourdhui={aujourdhui} discret />
          </span>
        );
      }
      return null;
    }
    const libelle = t(`actions.points.${a.libelle}`, { gerant, n: x.n ?? 0 });
    switch (a.action.type) {
      case "signer":
        return <ActionSigner document={a.action.document} libelle={libelle} signataire={gerant} aujourdhui={aujourdhui} />;
      case "lien":
        return (
          <Link className="k-btn k-btn-orange" href={a.action.href}>
            <span><TexteEntier texte={libelle} /></span>
          </Link>
        );
      case "date":
        return (
          <span className="k-wrap">
            <a className="k-btn k-btn-orange" href="#org-goaml">
              <span><TexteEntier texte={libelle} /></span>
            </a>
            {p.organisation.goamlLe && !p.organisation.suppleantPret && <span className="k-note"><TexteEntier texte={t("actions.suppleant_sql")} /></span>}
          </span>
        );
      case "ajouter":
        return (
          <Link className="k-btn k-btn-orange" href={lienAjouter(a.action.slug)}>
            <span><TexteEntier texte={libelle} /></span>
          </Link>
        );
      case "listes":
        return (
          <a className="k-btn k-btn-orange" href="#listes-sanctions">
            <span><TexteEntier texte={libelle} /></span>
          </a>
        );
    }
  };

  const etatPoint = (x: PointAED): ReactNode => {
    if (x.etat === "pret" && (x.cle === "nomination" || x.cle === "politique" || x.cle === "evaluation")) {
      const s = signe(x.cle, x.cle === "nomination" ? p.organisation.nominationLe : null);
      if (s.texte) return <Pastille etat="ok">{s.texte}</Pastille>;
    }
    return <Pastille etat={PASTILLE_POINT[x.etat]}>{t(`aed.statuts.${x.statut}`, { n: x.n ?? 0 })}</Pastille>;
  };

  const nomination = signe("nomination", p.organisation.nominationLe);

  return (
    <div className="k-page" data-espace>
      <header className="k-stack">
        <p className="k-lbl"><TexteEntier texte={t("espace.etiquette")} /></p>
        <h1 className="k-h1"><TexteEntier texte={t("espace.titre")} /></h1>
        <div className={`k-band ${pret ? "k-band-vert" : "k-band-orange"}`} role="status">
          <strong><TexteEntier texte={t("espace.bandeau", { n: p.bilan.prets, total: p.bilan.total })} /></strong>
          {p.bilan.urgent && <span>{t("espace.urgent", { action: t(`aed.urgent.${p.bilan.urgent}`) })}</span>}
        </div>
        {listesVives && (
          <div className="k-band k-band-noir" role="alert" data-alerte-listes>
            {fraicheur.jamais.length > 0 && <strong><TexteEntier texte={t("listes_action.alerte_jamais", { listes: nomsListes(fraicheur.jamais) })} /></strong>}
            {fraicheur.anciennes.length > 0 && <strong><TexteEntier texte={t("listes_action.alerte_anciennes", { listes: nomsListes(fraicheur.anciennes) })} /></strong>}
            <BoutonListes vif />
          </div>
        )}
        {illisibles.length > 0 && (
          <div className="k-band k-band-noir" role="alert" data-lecture-impossible>
            <strong><TexteEntier texte={t("illisible.titre", { quoi: illisibles.map((x) => t(`illisible.groupes.${x}`)).join(", ") })} /></strong>
            <span><TexteEntier texte={t("illisible.texte")} /></span>
          </div>
        )}
        {p.sqlManquant && <BandeauSql />}
        {p.sql52 && (
          <div className="k-band k-band-gris" role="status">
            <strong>{t("sql52.titre")}</strong>
            <span>{t("sql52.texte")}</span>
          </div>
        )}
      </header>

      <VerifierNom
        listes={(p.listes ?? []).filter((l) => l.active).map((l) => ({ liste: l.liste, telechargeLe: l.telecharge_le }))}
        jamais={fraicheur.jamais}
        controles={p.controles ?? null}
      />

      <div className="k-cols">
        <div className="k-main">
          <section className="k-section">
            <h2 className="k-h2"><TexteEntier texte={t("aed.titre")} /></h2>
            <p className="k-sub"><TexteEntier texte={t("aed.sous")} /></p>
            {p.points.map((x) => (
              <Ligne key={x.cle} id={`point-${x.cle}`} titre={t(`aed.points.${x.cle}`)} etat={<StatutExplique statut={`conf_points.${x.statut}`} compact>{etatPoint(x)}</StatutExplique>} action={actionPoint(x)} />
            ))}
          </section>

          <section className="k-section">
            <h2 className="k-h2">{t("org.titre")}</h2>
            <Ligne titre={t("org.responsable")} etat={reglagesKo ? impossible : <strong>{p.organisation.responsableNom ?? t("org.non_renseigne")}</strong>} />
            <Ligne titre={t("org.suppleant")} etat={reglagesKo ? impossible : <strong>{p.organisation.suppleantNom ?? t("org.non_renseigne")}</strong>} />
            <Ligne
              titre={t("org.nomination")}
              etat={nomination.texte ? <Pastille etat="ok">{nomination.texte}</Pastille> : reglagesKo ? impossible : <Pastille etat="todo">{t("org.a_signer")}</Pastille>}
              action={
                reglagesKo && !nomination.texte ? null : nomination.texte ? (
                  nomination.lien && (
                    <a className="k-a" href={nomination.lien}>
                      {t("actions.voir_signe")}
                    </a>
                  )
                ) : (
                  <a className="k-btn k-btn-orange" href="#action-nomination">
                    <span><TexteEntier texte={t("actions.points.nomination", { gerant })} /></span>
                  </a>
                )
              }
            />
            <Ligne
              id="org-goaml"
              titre={<TexteEntier texte={t("org.goaml")} />}
              note={reglagesKo ? undefined : !p.organisation.goamlLe ? t("actions.points.goaml") : !p.organisation.suppleantPret ? t("actions.suppleant_sql") : undefined}
              etat={reglagesKo ? impossible : p.organisation.goamlLe ? <Pastille etat="ok">{dateCourte(p.organisation.goamlLe, locale)}</Pastille> : <Pastille etat="todo">{t("org.a_renseigner")}</Pastille>}
              action={reglagesKo ? null : <DateEnLigne champ="goaml_acces_le" valeur={p.organisation.goamlLe} libelle={t("org.goaml")} />}
            />
          </section>

          <section className="k-section">
            <h2 className="k-h2">{t("docs.titre")}</h2>
            {p.documents.map((d) => {
              const doc = DOC_SIGNE[d.cle];
              const s = doc ? signe(doc, null) : null;
              const etat = s?.texte && d.etat === "ok" ? <Pastille etat="ok">{s.texte}</Pastille> : <Pastille etat={d.etat}>{t(`docs.statuts.${d.statut}`, { date: dateCourte(d.date ?? null, locale), version: d.version ?? "" })}</Pastille>;
              let note: ReactNode = t(`docs.${d.cle}.note`);
              let action: ReactNode = null;
              // Lecture impossible : ni date a saisir par-dessus, ni signature a redemander.
              if (d.statut === "illisible") action = null;
              else if (doc) {
                const ok = d.etat === "ok";
                action = ok ? (
                  s?.lien && (
                    <a className="k-a" href={s.lien}>
                      {t("actions.voir_signe")}
                    </a>
                  )
                ) : (
                  <a className="k-btn k-btn-orange" href={`#action-${doc}`}>
                    <span><TexteEntier texte={t(doc === "politique" ? "actions.points.politique" : d.statut === "a_revoir" ? "actions.points.evaluation_a_revoir" : "actions.points.evaluation", { gerant })} /></span>
                  </a>
                );
              } else if (d.cle === "d02" || d.cle === "d03") {
                const modele = d.cle === "d02" ? "questionnaire_societe" : "notice";
                if (d.etat !== "ok") note = t(`actions.docs.${d.cle}`);
                action = (
                  <span className="k-wrap">
                    <a className="k-btn k-btn-ghost k-btn-sm" href={lienModele(modele, "pdf")} download>
                      <span><TexteEntier texte={t("actions.docs.modele_pdf")} /></span>
                    </a>
                    <a className="k-btn k-btn-ghost k-btn-sm" href={lienModele(modele, "docx")} download>
                      <span><TexteEntier texte={t("actions.docs.modele_word")} /></span>
                    </a>
                    <span className="k-lbl">{t("actions.docs.relu_le")}</span>
                    <DateEnLigne
                      champ={d.cle === "d02" ? "questionnaire_societe_relu_le" : "notice_relue_le"}
                      valeur={(d.cle === "d02" ? p.organisation.questionnaireReluLe : p.organisation.noticeRelueLe) ?? null}
                      libelle={t(d.cle === "d02" ? "reglages.champs.questionnaire_societe_relu_le" : "reglages.champs.notice_relue_le")}
                    />
                  </span>
                );
              } else {
                note = t(`actions.docs.${d.cle}`);
                action =
                  d.cle === "d01" ? (
                    <span className="k-wrap">
                      <a className="k-btn k-btn-ghost k-btn-sm" href={lienModele("questionnaire_personne", "pdf")} download>
                        <span><TexteEntier texte={t("actions.docs.modele_pdf")} /></span>
                      </a>
                      <a className="k-btn k-btn-ghost k-btn-sm" href={lienModele("questionnaire_personne", "docx")} download>
                        <span><TexteEntier texte={t("actions.docs.modele_word")} /></span>
                      </a>
                      <Link className="k-a" href="/admin/affaires">
                        {t("actions.docs.ouvrir_affaires")}
                      </Link>
                    </span>
                  ) : d.cle === "dliste" ? (
                    <Link className="k-a" href="/admin/affaires">
                      {t("actions.docs.ouvrir_affaires")}
                    </Link>
                  ) : (
                    <Link className="k-a" href="/admin/conformite/dossiers">
                      <TexteEntier texte={t("actions.docs.ouvrir_dossiers")} />
                    </Link>
                  );
              }
              return <Ligne key={d.cle} titre={<strong>{t(`docs.${d.cle}.titre`)}</strong>} note={note} etat={<StatutExplique statut={`conf_documents.${d.statut}`} compact>{etat}</StatutExplique>} action={action} />;
            })}
          </section>

          <section className="k-section">
            <h2 className="k-h2">{t("kpi.titre")}</h2>
            {c ? <p className="k-sub">{t("kpi.sous", { annee: c.annee })}</p> : impossible}
            <div className="k-kpis">
              {kpis.map((k) => (
                <div key={k.l} className="k-kpi">
                  <b>{k.v ?? t("kpi.non_calcule")}</b>
                  <span>{k.l}</span>
                </div>
              ))}
            </div>
            {raisons.map((r) => (
              <p key={r} className="k-note" data-raison-kpi={r}>
                <TexteEntier texte={t(`kpi_raisons.${r}`)} />
              </p>
            ))}
            {raisons.includes("chiffre") && (
              <div className="k-wrap">
                <a className="k-btn k-btn-ghost k-btn-sm" href={lienModele("evaluation", "pdf")} download>
                  <span><TexteEntier texte={t("actions.docs.modele_pdf")} /></span>
                </a>
                <a className="k-btn k-btn-ghost k-btn-sm" href={lienModele("evaluation", "docx")} download>
                  <span><TexteEntier texte={t("actions.docs.modele_word")} /></span>
                </a>
              </div>
            )}
          </section>

          <section className="k-section">
            <div className="k-head">
              <h2 className="k-h2" id="registres">{t("registres.titre")}</h2>
              <ExportAed />
            </div>
            <p className="k-sub">{t("registres.sous")}</p>
            {p.registres.map((g) => (
              <Ligne
                key={g.cle}
                titre={
                  g.slug ? (
                    <Link className="k-a" href={`/admin/conformite/registres/${g.slug}`}>
                      {t(`registres.onglets.${g.cle}`)}
                    </Link>
                  ) : (
                    t(`registres.onglets.${g.cle}`)
                  )
                }
                note={g.slug ? t("actions.registres.manuel") : t("actions.registres.auto")}
                etat={
                  <StatutExplique statut={`conf_registres.${g.statut}`} compact>
                    <Pastille etat={g.etat}>{t(`registres.statuts.${g.statut}`, { n: g.statut === "a_regulariser" ? (g.aRegulariser ?? 0) : g.n })}</Pastille>
                  </StatutExplique>
                }
                action={
                  g.slug ? (
                    <Link className={g.etat === "todo" || g.etat === "warn" ? "k-btn k-btn-orange k-btn-sm" : "k-btn k-btn-ghost k-btn-sm"} href={lienAjouter(g.slug)}>
                      {t("actions.ajouter")}
                    </Link>
                  ) : (
                    <Link className="k-a" href="/admin/conformite/dossiers">
                      {t("actions.voir_dossiers")}
                    </Link>
                  )
                }
              />
            ))}
          </section>

          <section className="k-section">
            <h2 className="k-h2">{t("echeances.titre")}</h2>
            {p.echeances.map((e) => {
              const rien = e.etat === "na";
              let action: ReactNode = null;
              if (e.statut === "illisible") action = null;
              else if (e.cle === "formation" && e.etat !== "ok")
                action = (
                  <Link className="k-btn k-btn-orange k-btn-sm" href={lienAjouter("formations")}>
                    <span><TexteEntier texte={`${t("actions.echeances.formation")} : ${t("actions.ajouter")}`} /></span>
                  </Link>
                );
              else if (e.cle === "pays" && !rien)
                action = (
                  <a className="k-btn k-btn-orange k-btn-sm" href="#liens-officiels">
                    {t("actions.echeances.pays")}
                  </a>
                );
              else if (e.cle === "revues" && !rien)
                action = (
                  <Link className="k-btn k-btn-orange k-btn-sm" href="/admin/conformite/dossiers?filtre=revue">
                    {t("actions.voir_dossiers")}
                  </Link>
                );
              else if ((e.cle === "pieces" || e.cle === "conservation") && !rien && e.statut !== "cle_absente")
                action = (
                  <Link className="k-btn k-btn-orange k-btn-sm" href={e.cle === "conservation" ? "/admin/conformite/dossiers?filtre=a_effacer" : "/admin/conformite/dossiers"}>
                    {t("actions.voir_dossiers")}
                  </Link>
                );
              return (
                <Ligne
                  key={e.cle}
                  titre={t(`echeances.${e.cle}`, { n: e.n ?? 0 })}
                  etat={
                    rien ? (
                      <span className="k-note">{t("actions.rien_a_faire")}</span>
                    ) : (
                      <StatutExplique statut={`conf_echeances.${e.statut}`} compact>
                        <Pastille etat={e.etat}>{t(`echeances.statuts.${e.statut}`, { n: e.n ?? 0, date: dateCourte(e.date ?? null, locale) })}</Pastille>
                      </StatutExplique>
                    )
                  }
                  action={action}
                />
              );
            })}
            {p.actes === null && <Ligne titre={t("actes.titre")} etat={impossible} />}
            {p.actes ? (
              <Ligne
                titre={t("actes.titre")}
                etat={
                  p.actes.etat === "na" ? (
                    <span className="k-note">{t("actions.rien_a_faire")}</span>
                  ) : (
                    <StatutExplique statut={p.actes.statut === "alerte" ? "conf_actes.alerte" : "conf_actes.prochain"} compact>
                      <Pastille etat={p.actes.etat}>
                        <TexteEntier texte={p.actes.statut === "alerte" ? t("actes.alerte_espace", { n: p.actes.n, date: dateCourte(p.actes.date, locale) }) : t("actes.prochain", { date: dateCourte(p.actes.date, locale) })} />
                      </Pastille>
                    </StatutExplique>
                  )
                }
                action={
                  p.actes.affaire ? (
                    <Link className={p.actes.etat === "todo" ? "k-btn k-btn-orange k-btn-sm" : "k-btn k-btn-ghost k-btn-sm"} href={`/admin/affaires/${p.actes.affaire}`}>
                      {t("actes.ouvrir", { ref: p.actes.affaire })}
                    </Link>
                  ) : null
                }
              />
            ) : null}
          </section>

          <section className="k-section">
            <div className="k-head">
              <h2 className="k-h2">{t("veille.titre")}</h2>
              <Link className="k-btn k-btn-ghost k-btn-sm" href={lienAjouter("veille")}>
                {t("actions.ajouter")}
              </Link>
            </div>
            {p.veille === null && impossible}
            {p.veille?.length === 0 && <ListeVide cle="conformite.veille" />}
            {(p.veille ?? []).map((v) => {
              const e = etatVeille(v);
              return (
                <Ligne
                  key={v.id}
                  titre={<strong><TexteSaisi texte={v.texte_reference} /></strong>}
                  note={v.resume ? <TexteSaisi texte={v.resume} /> : undefined}
                  etat={<StatutExplique statut={`conf_veille.${e.statut}`} compact><Pastille etat={e.etat}>{t(`veille.${e.statut}`)}</Pastille></StatutExplique>}
                  action={
                    e.etat !== "ok" && (
                      <Link className="k-a" href="/admin/conformite/registres/veille">
                        {t("actions.veille.ouvrir")}
                      </Link>
                    )
                  }
                />
              );
            })}
          </section>
        </div>

        <aside className="k-side">
          <section className="k-section" id="liens-officiels">
            <h2 className="k-h3">{t("liens.titre")}</h2>
            {LIENS_OFFICIELS.map((l) => (
              <a key={l.cle} className="k-lk" href={l.url} target="_blank" rel="noopener noreferrer">
                {t(`liens.${l.cle}`)}
              </a>
            ))}
          </section>
          <EtatListesSanctions listes={p.listes} bouton={<BoutonListes vif={listesVives} />} />
          <LiensEspace courant="espace" />
        </aside>
      </div>
    </div>
  );
}
