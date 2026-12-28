// Chantier 2B (dec. 2026) : fiche d'une affaire (maquette 5). Vue sans
// acces base : la page lit la fiche (lib/crm/affaires.ts) et la passe ici.
import Link from "next/link";
import { useTranslations } from "next-intl";
import { RaisonsBlocage } from "@/app/admin/_k/raisons";
import { nomAdmin } from "@/lib/admin/nom-admin";
import { TYPES_AFFAIRE } from "@/lib/conformite/listes";
import type { Cellule, Etat } from "@/lib/crm/affaires-calculs";
import type { EtatDoc, FicheAffaire, PartieFiche } from "@/lib/crm/affaires";
import { jour, prixAffaire, titreAffaire, type T } from "./commun";
import { ClotureForm, ControleOuiNon, OuvrirDossierBouton, RelancerBouton, StatutSelect } from "./FicheActions";
import { TexteEntier } from "@/components/ui/NomPropre";
import { BienSection, GardeDocument } from "./BienSection";
import { Retour } from "@/app/admin/_k/Retour";
import { BoutonFerme } from "@/components/admin/aide/BoutonFerme";
import { ListeVide } from "@/components/admin/aide/ListeVide";
import { StatutExplique } from "@/components/admin/aide/StatutExplique";

const CLASSE_ETAT: Record<Etat, string> = { fait: "k-ok", a_faire: "k-todo", sans_objet: "k-na" };
const CLASSE_CELLULE: Record<Cellule, string> = { recue: "k-ok", manque: "k-todo", selon: "k-na", sans_objet: "k-na", non_concernee: "k-na" };

const lienDoc = (affaireId: string, partieId: string, doc: string, voir = false) =>
  `/api/admin/affaires/documents?affaire=${affaireId}&partie=${partieId}&doc=${doc}${voir ? "&mode=voir" : ""}`;

function nomPartie(t: T, p: PartieFiche): string {
  return p.nom ?? t("commun.nom_illisible", { ref: p.contactRef });
}

export function FicheView({ fiche: f }: { fiche: FicheAffaire }) {
  const t = useTranslations("admin_affaires");
  const tl = useTranslations("admin_listes");
  const choisie = f.parties.find((p) => p.id === f.docsPartie) ?? null;
  const ligneInfo = [
    f.bienRef ?? t("liste.sans_bien"),
    prixAffaire(t, f.titre.type, f.prix),
    f.ouverteLe ? t("fiche.ouverte_le", { date: jour(f.ouverteLe) }) : null,
    f.chargePar ? t("fiche.charge", { qui: nomAdmin(f.chargePar) }) : null,
  ].filter(Boolean);

  return (
    <div className="k-page">
      <header className="k-stack">
        <Retour parent="/admin/affaires" />
        <p className="k-lbl">
          <Link href="/admin/affaires" className="k-a-plain">{t("liste.titre")}</Link> / {f.reference}
        </p>
        <h1 className="k-h1">{titreAffaire(t, f.titre)}</h1>
        <p style={{ margin: 0, fontSize: 16 }}>{ligneInfo.join(" · ")}</p>
        <div className="k-wrap">
          {TYPES_AFFAIRE.map((x) => (
            <span key={x.code} className={x.code === f.titre.type ? "k-chip k-chip-on" : "k-chip"}>
              {tl(`types_affaire.${x.code}`)}
            </span>
          ))}
        </div>
        <StatutSelect affaireId={f.id} statut={f.statut} />
        {!f.sql50 ? <p className="k-note">{t("erreurs.schema")}</p> : null}
        {!f.cle ? <p className="k-error">{t("erreurs.cle_absente")}</p> : null}
        {f.raisons.length ? (
          <div className="k-band k-band-orange">
            <strong>{t("fiche.bloque", { signature: f.signature, n: f.raisons.length })}</strong>
            <RaisonsBlocage raisons={f.raisons} />
          </div>
        ) : (
          <div className="k-band k-band-vert">
            <strong>{t("commun.signature_possible")}</strong>
            <span>{t("fiche.rien_ne_bloque", { signature: f.signature })}</span>
          </div>
        )}
      </header>

      <div className="k-cols">
        <div className="k-main">
          <section className="k-section" id="le-bien">
            <h2 className="k-h2">{t("bien.titre")}</h2>
            <p className="k-sub">{t("bien.sous_titre")}</p>
            <BienSection affaireId={f.id} bien={f.bien} />
          </section>

          <section className="k-section">
            <h2 className="k-h2">{t("fiche.parties.titre")}</h2>
            {f.parties.length === 0 ? <ListeVide cle="affaires.parties" /> : null}
            {f.parties.map((p) => (
              <div key={p.id} className="k-r k-r2">
                <span>
                  <strong>{tl(`roles.${p.role}`)}</strong> · {nomPartie(t, p)} · <Link href={`/admin/contacts/${p.contactRef}`} className="k-a">{p.contactRef}</Link> ·{" "}
                  {p.risque ? t("fiche.parties.risque", { niveau: tl(`niveaux_risque.${p.risque}`).toLowerCase() }) : t("fiche.parties.risque_a_confirmer")}
                </span>
                {p.dossierRef ? (
                  <Link href={`/admin/conformite/dossiers/${p.dossierRef}`} className={p.etapes.faites === p.etapes.total ? "k-ok" : "k-todo"}>
                    {p.etapes.faites === p.etapes.total ? t("fiche.parties.dossier_complet") : t("fiche.parties.dossier_n_sur", { n: p.etapes.faites, total: p.etapes.total })}
                  </Link>
                ) : (
                  <OuvrirDossierBouton partieId={p.id} />
                )}
              </div>
            ))}
            <div style={{ paddingTop: 12 }}>
              <Link href={`/admin/affaires/${f.reference}/partie`} className="k-btn k-btn-ghost">
                {t("fiche.parties.ajouter")}
              </Link>
            </div>
          </section>

          <section className="k-section">
            <h2 className="k-h2">{t("fiche.avant.titre")}</h2>
            <p className="k-sub">{t("fiche.avant.sous_titre")}</p>
            <div className="k-wrap" data-legende-statuts>
              {([{ etat: "fait" }, { etat: "a_faire" }, { etat: "sans_objet" }] as const).map((c) => (
                <StatutExplique key={c.etat} statut={`affaires_controle.${c.etat}`} compact><span className={CLASSE_ETAT[c.etat]}>{t(`commun.etat.${c.etat}`)}</span></StatutExplique>
              ))}
            </div>
            {f.controles.map((c) => (
              <div key={c.cle} className="k-r k-r2">
                <span>{t(`fiche.avant.${c.cle}`)}</span>
                <span className={CLASSE_ETAT[c.etat]}>
                  {typeof c.valeur === "object" ? t("fiche.avant.n_sur", { n: c.valeur.n, total: c.valeur.total }) : c.valeur ? t(`fiche.avant.${c.valeur}`) : t(`commun.etat.${c.etat}`)}
                </span>
              </div>
            ))}
          </section>

          <section className="k-section">
            <h2 className="k-h2">{t("fiche.pieces.titre")}</h2>
            <p className="k-sub">{t("fiche.pieces.sous_titre")}</p>
            {f.parties.length === 0 ? (
              <p className="k-note">{t("fiche.parties.aucune")}</p>
            ) : (
              <>
              <div className="k-wrap" data-legende-statuts>
                {(["recue", "manque", "selon", "sans_objet"] as const).map((c) => (
                  <StatutExplique key={c} statut={`affaires_piece.${c}`} compact><span className={CLASSE_CELLULE[c]}>{t(`fiche.pieces.cellule.${c}`)}</span></StatutExplique>
                ))}
              </div>
              <div className="k-scroll">
                <div className="k-tw" style={{ minWidth: 260 + 136 * f.parties.length, ["--k-aff-cols" as string]: f.parties.length }}>
                  <div className="k-aff-m k-aff-th k-hide-sm">
                    <span className="k-lbl">{t("fiche.pieces.piece")}</span>
                    {f.parties.map((p) => (
                      <span key={p.id} className="k-lbl">
                        {tl(`roles.${p.role}`)}
                      </span>
                    ))}
                  </div>
                  {f.matrice.lignes.map((l) => (
                    <div key={l.piece} className="k-aff-m">
                      <span>{tl(`types_piece.${l.piece}`)}</span>
                      {l.cellules.map((c, i) => (
                        <span key={i}>
                          <span className={CLASSE_CELLULE[c]}>{t(`fiche.pieces.cellule.${c}`)}</span>
                        </span>
                      ))}
                    </div>
                  ))}
                </div>
              </div>
              </>
            )}
          </section>

          <section className="k-section">
            <h2 className="k-h2">{t("fiche.manquantes.titre")}</h2>
            {f.manquantes.length === 0 ? <ListeVide cle="affaires.manquantes" /> : null}
            {f.manquantes.map((m) => (
              <div key={m.id} className="k-r k-r3">
                <span>
                  <strong>{tl(`types_piece.${m.piece}`)}</strong> · {tl(`roles.${m.role}`).toLowerCase()}
                  {m.demandeeLe ? ` · ${t("fiche.manquantes.demandee_le", { date: jour(m.demandeeLe) })}` : ""}
                  {m.relanceLe ? ` · ${t("fiche.manquantes.relancee_le", { date: jour(m.relanceLe) })}` : ""}
                </span>
                <span className="k-todo">{t("fiche.manquantes.bloquante")}</span>
                <RelancerBouton pieceId={m.id} />
              </div>
            ))}
            <p className="k-sub" style={{ marginTop: 10 }}><TexteEntier texte={t("fiche.manquantes.phrase")} /></p>
          </section>

          <section className="k-section">
            <h2 className="k-h2">{t("fiche.signature.titre")}</h2>
            <div className="k-r k-r2">
              <span>{t("fiche.signature.refiltrage")}</span>
              {f.avantSignature.refiltrages === 0 ? <span className="k-na">{t("fiche.signature.automatique")}</span> : <span className="k-todo">{t("fiche.signature.a_refaire", { n: f.avantSignature.refiltrages })}</span>}
            </div>
            {(["prix_conforme_marche", "flux_paiement_coherents"] as const).map((champ) => {
              const v = champ === "prix_conforme_marche" ? f.avantSignature.prixConforme : f.avantSignature.fluxCoherents;
              return (
                <div key={champ} className="k-r k-r3">
                  <span>{t(`fiche.signature.${champ}`)}</span>
                  <span className={v === true ? "k-ok" : "k-todo"}>{t(v === true ? "fiche.signature.conforme" : v === false ? "fiche.signature.non_conforme" : "fiche.signature.a_cocher")}</span>
                  <ControleOuiNon affaireId={f.id} champ={champ} valeur={v} />
                </div>
              );
            })}
            <div className="k-r k-r2">
              <span>{t("fiche.signature.vigilance")}</span>
              <span className={CLASSE_ETAT[f.avantSignature.vigilance]}>{t(`fiche.signature.vigilance_etat.${f.avantSignature.vigilance}`)}</span>
            </div>
          </section>

          <section className="k-section">
            <h2 className="k-h2">{t("fiche.cloture.titre")}</h2>
            <div className="k-r k-r2">
              <span>{t("fiche.cloture.dates")}</span>
              {f.cloture.dateActe || f.cloture.finRelation ? (
                <span className="k-ok">{[f.cloture.dateActe ? jour(f.cloture.dateActe) : t("fiche.cloture.a_venir"), f.cloture.finRelation ? jour(f.cloture.finRelation) : t("fiche.cloture.a_venir")].join(" · ")}</span>
              ) : (
                <span className="k-na">{t("fiche.cloture.a_venir")}</span>
              )}
            </div>
            <div style={{ padding: "4px 0 14px" }}>
              <ClotureForm affaireId={f.id} dateActe={f.cloture.dateActe} finRelation={f.cloture.finRelation} />
            </div>
            <div className="k-r k-rkv">
              <span>{t("fiche.cloture.conservation")}</span>
              <span>{f.cloture.conservation ? jour(f.cloture.conservation) : t("fiche.cloture.conservation_calcul")}</span>
            </div>
            <div className="k-r k-rkv">
              <span>{t("fiche.cloture.archivage")}</span>
              <span>{t("fiche.cloture.archivage_texte")}</span>
            </div>
          </section>
        </div>

        <aside className="k-side">
          <section className="k-stack">
            <h2 className="k-h2" style={{ fontSize: 24 }}>{t("fiche.docs.titre")}</h2>
            <p className="k-sub" style={{ margin: 0 }}>{t("fiche.docs.intro")}</p>
            {f.parties.length > 1 ? (
              <div className="k-wrap" aria-label={t("fiche.docs.pour_qui")}>
                {f.parties.map((p) => (
                  <Link key={p.id} href={`/admin/affaires/${f.reference}?docs=${p.id}`} className={p.id === f.docsPartie ? "k-chip k-chip-on" : "k-chip"}>
                    {tl(`roles.${p.role}`)} · {p.contactRef}
                  </Link>
                ))}
              </div>
            ) : null}
            {choisie ? (
              <>
                <GardeDocument affaireId={f.id} bien={f.bien} href={`/admin/affaires/${f.reference}/envoi?partie=${choisie.id}`} className="k-btn k-btn-orange k-btn-seul">
                  {t("fiche.docs.tout_preparer")}
                </GardeDocument>
                {f.documents.map((d) => (
                  <LigneDoc key={d.doc} t={t} tl={tl} d={d} affaireId={f.id} affaireRef={f.reference} partie={choisie} bien={f.bien} />
                ))}
              </>
            ) : (
              <p className="k-note">{t("fiche.docs.sans_partie")}</p>
            )}
          </section>
          <section className="k-section">
            <h2 className="k-h2" style={{ fontSize: 22 }}>{t("fiche.seuil.titre")}</h2>
            <p style={{ margin: 0, fontSize: 14, lineHeight: 1.55 }}>{t("fiche.seuil.texte")}</p>
          </section>
        </aside>
      </div>
    </div>
  );
}

const CLE_ETAT_DOC = { envoye: "fiche.docs.envoye_le", recu: "fiche.docs.recu_signe_le", remis: "fiche.docs.remis_le" } as const;

function LigneDoc({ t, tl, d, affaireId, affaireRef, partie, bien }: { t: T; tl: T; d: EtatDoc; affaireId: string; affaireRef: string; partie: PartieFiche; bien: FicheAffaire["bien"] }) {
  const parti = d.etat === "envoye" || d.etat === "recu" || d.etat === "remis";
  const etat = parti ? (
    <span className="k-ok">{t(CLE_ETAT_DOC[d.etat as keyof typeof CLE_ETAT_DOC], { date: jour(d.le) })}</span>
  ) : d.etat === "pas_envoye" ? (
    <span className="k-na">{t("fiche.docs.pas_envoye")}</span>
  ) : (
    <span className="k-na">{t("commun.etat.sans_objet")}</span>
  );
  const note =
    d.doc === "pieces"
      ? t("fiche.docs.note.pieces", { role: tl(`roles.${partie.role}`).toLowerCase(), client: partie.societe ? "societe" : "personne", pret: partie.avecPret === null ? "inconnu" : partie.avecPret ? "oui" : "non" })
      : t(`fiche.docs.note.${d.doc}`);
  const actif = d.etat !== "sans_objet";
  const idLien = `lien-ferme-${d.doc}`;
  const bouton = (libelle: string, doc: string, voir = false, plein = true) => (
    <GardeDocument affaireId={affaireId} bien={bien} href={lienDoc(affaireId, partie.id, doc, voir)} className={plein ? "k-btn k-btn-sm" : "k-btn k-btn-sm k-btn-ghost"} nouvelOnglet={voir}>
      {libelle}
    </GardeDocument>
  );
  // Document sans objet : memes boutons, fermes, avec une seule raison pour le groupe.
  const libellesFermes =
    d.doc === "pieces" || d.doc === "notice"
      ? [t("fiche.docs.pdf"), t("fiche.docs.voir")]
      : [t("fiche.docs.pdf_prerempli"), t("fiche.docs.word"), t("fiche.docs.voir"), ...(d.doc === "questionnaire" ? [t("fiche.docs.lien_securise")] : [])];
  return (
    <div className="k-aff-doc">
      <div className="k-aff-doc-tete">
        <strong>{t(`fiche.docs.nom.${d.doc}`)}</strong>
        <StatutExplique statut={`affaires_document.${d.etat}`} compact>{etat}</StatutExplique>
      </div>
      <span className="k-aff-note">{note}</span>
      <div className="k-wrap">
        {!actif ? (
          <BoutonFerme ferme={!actif} cle="affaires.document_sans_objet">
            <span className="k-wrap">
              {libellesFermes.map((l, i) => (
                <button key={l} type="button" className={i === 0 ? "k-btn k-btn-sm" : "k-btn k-btn-sm k-btn-ghost"} disabled>
                  {l}
                </button>
              ))}
            </span>
          </BoutonFerme>
        ) : d.doc === "pieces" || d.doc === "notice" ? (
          <>
            {bouton(t("fiche.docs.pdf"), d.doc)}
            {bouton(t("fiche.docs.voir"), d.doc, true, false)}
          </>
        ) : (
          <>
            {bouton(t("fiche.docs.pdf_prerempli"), "questionnaire_pdf")}
            {bouton(t("fiche.docs.word"), "questionnaire_docx", false, false)}
            {bouton(t("fiche.docs.voir"), "questionnaire_pdf", true, false)}
            {d.doc === "questionnaire" ? (
              <button type="button" className="k-btn k-btn-sm k-btn-ghost" disabled title={t("fiche.docs.lien_bientot")} aria-describedby={idLien} data-raison-ecrite>
                {t("fiche.docs.lien_securise")}
              </button>
            ) : null}
          </>
        )}
        {parti ? (
          <Link href={`/admin/affaires/${affaireRef}/envoi?partie=${partie.id}`} className="k-btn k-btn-sm k-btn-ghost">
            {t("fiche.docs.renvoyer")}
          </Link>
        ) : null}
      </div>
      {d.doc === "questionnaire" && actif ? <span className="k-note" id={idLien}>{t("fiche.docs.lien_bientot")}</span> : null}
    </div>
  );
}

/** Fiche impossible a ouvrir (journal indisponible, SQL absent) : message traduit. `children` : aide de la page. */
export function FicheMessage({ reference, code, children }: { reference: string; code: "journal" | "schema"; children?: React.ReactNode }) {
  const t = useTranslations("admin_affaires");
  return (
    <>
    {children}
    <div className="k-page">
      <Retour parent="/admin/affaires" />
      <p className="k-lbl">
        <Link href="/admin/affaires" className="k-a-plain">{t("liste.titre")}</Link> / {reference}
      </p>
      <p className="k-error" role="alert">{t(`erreurs.${code}`)}</p>
    </div>
    </>
  );
}
