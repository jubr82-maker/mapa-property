// Suivi d'un bien dans le nouvel admin (janv. 2027) : qualite de l'annonce,
// recherches des clients, chiffres enregistres par le site, demandes et
// rendez-vous, sur une seule page. Rendu pur : les donnees viennent de la
// page, apres sa garde. Aucun nombre sans donnee : a la place, une phrase.
import type { ReactNode } from "react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { TexteEntier } from "@/components/ui/NomPropre";
import type { StatsBien, SuiviDuBien } from "@/lib/biens/donnees";
import { aCorriger, MOTS_MIN, PHOTOS_MIN, PHOTOS_MIN_SIMPLE, type Point } from "@/lib/biens/qualite";
import { formatDateOnly } from "@/lib/datetime";
import { formatPrice, formatWithUnit } from "@/lib/format/numbers";
import { AideBloc } from "./AideBloc";
import { nomsEtatsBien, PhotoBien, prixDuBien } from "./Biens";

const RECHERCHES_MAX = 30;
const DEMANDES_MAX = 20;
type T = ReturnType<typeof useTranslations<"admin_2027">>;

/** Nom du point, et phrase de ce qui manque. */
function textesPoint(t: T, p: Point): { nom: string; manque: string } {
  const langue = p.langue === "en" ? t("langue_en") : p.langue === "de" ? t("langue_de") : t("langue_fr");
  const n = p.n ?? 0;
  const min = p.min ?? 0;
  switch (p.nom) {
    case "type": return { nom: t("point_type"), manque: t("manque_type") };
    case "pays": return { nom: t("point_pays"), manque: t("manque_pays") };
    case "ville": return { nom: t("point_ville"), manque: t("manque_ville") };
    case "prix": return { nom: t("point_prix"), manque: t("manque_prix") };
    case "surface": return { nom: t("point_surface"), manque: t("manque_surface") };
    case "chambres": return { nom: t("point_chambres"), manque: t("manque_chambres") };
    case "energie": return { nom: t("point_energie"), manque: t("manque_energie") };
    case "photos": return { nom: t("point_photos"), manque: t("manque_photos", { n, min }) };
    case "plan": return { nom: t("point_plan"), manque: t("manque_plan") };
    case "video": return { nom: t("point_video"), manque: t("manque_video") };
    case "titre": return { nom: t("point_titre", { langue }), manque: t("manque_titre", { langue }) };
    case "description": return { nom: t("point_description", { langue }), manque: n ? t("manque_description", { langue, n, min }) : t("manque_description_vide", { langue, min }) };
  }
}

/** Une ligne par chiffre vraiment enregistre, et une phrase pour le reste. */
function Chiffres({ stats: s }: { stats: StatsBien }) {
  const t = useTranslations("admin_2027");
  const lignes = [
    s.vues ? t("stat_vues", { n: s.vues }) : null,
    s.vues && s.vuesMois !== null ? t("stat_vues_mois", { n: s.vuesMois }) : null,
    s.telephone ? t("stat_telephone", { n: s.telephone }) : null,
    s.suggestions ? t("stat_suggestions", { n: s.suggestions }) : null,
  ].filter((x): x is string => x !== null);
  const panne = Object.values(s).some((x) => x === null);
  return (
    <>
      {lignes.length ? <ul className="a27-liste">{lignes.map((l) => <li key={l} className="a27-signal">{l}</li>)}</ul> : null}
      {panne ? <p className="a27-note" role="status"><TexteEntier texte={t("stat_panne")} /></p> : lignes.length ? null : <p className="a27-note"><TexteEntier texte={t("stat_rien")} /></p>}
    </>
  );
}

export function SuiviBien({ suivi: s, lienSite, rendezVous, proprietaire, aide }: { suivi: SuiviDuBien; lienSite: string | null; rendezVous: ReactNode; proprietaire?: ReactNode; aide?: ReactNode }) {
  const t = useTranslations("admin_2027");
  const langue = useLocale();
  const b = s.bien;
  const fiche = `/admin/properties/${b.id}`;
  const manques = aCorriger(b.qualite);
  const bons = b.qualite.points.filter((p) => p.ok);
  const tete = (nom: string, texte: string) => <div className="a27-zone-nom"><h2 className="a27-h2">{nom}</h2><AideBloc nom={nom} texte={texte} /></div>;
  return (
    <div className="a27-page" data-a27-page>
      <header className="a27-bien a27-bien-tete">
        <PhotoBien url={b.photo} />
        <div className="a27-bien-corps">
          <p><Link href="/admin/properties" className="a27-lien">{t("biens_retour")}</Link></p>
          <h1 className="a27-h1">{b.titre ?? b.reference ?? t("lien_bien")}</h1>
          <p className="a27-ligne-info">{[b.ville, b.reference].filter(Boolean).join(", ")}</p>
          <p className="a27-bien-prix">{prixDuBien(t, b, langue)}</p>
          <p className="a27-bien-etats"><span className="a27-etiquette">{nomsEtatsBien(t)[b.etat]}</span><span className="a27-ligne-info">{s.archive ? t("bien_archive") : b.enLigne ? t("bien_en_ligne") : t("bien_brouillon")}</span></p>
          <p className="a27-actions">
            <Link href={fiche} className="a27-btn">{t("bien_modifier")}</Link>
            {lienSite ? <a href={lienSite} target="_blank" rel="noopener noreferrer" className="a27-btn a27-btn-doux">{t("bien_voir_site")}</a> : null}
          </p>
        </div>
      </header>

      <section id="qualite" className="a27-zone a27-ancre" data-bloc="qualite">
        {tete(t("qualite_titre"), t("aide_qualite", { photos: PHOTOS_MIN, simples: PHOTOS_MIN_SIMPLE, mots: MOTS_MIN }))}
        <div className="a27-bloc">
          <p className="a27-signal">{t("bien_note", { n: b.qualite.remplis, total: b.qualite.demandes })}</p>
          {manques.length ? (
            <>
              <h3 className="a27-jour">{t("qualite_ameliorer")}</h3>
              <ul className="a27-liste">{manques.map((p) => <li key={`${p.nom}-${p.langue}`}><Link href={`${fiche}#${p.ancre}`} className="a27-ligne" data-manque={p.nom}><span>{textesPoint(t, p).manque}</span><span className="a27-ligne-info">{t("qualite_ouvrir")}</span></Link></li>)}</ul>
            </>
          ) : <p>{t("qualite_complete")}</p>}
          {bons.length ? <details className="a27-detail"><summary className="a27-lien">{t("qualite_bons", { n: bons.length })}</summary><p>{bons.map((p) => textesPoint(t, p).nom).join(", ")}</p></details> : null}
        </div>
      </section>

      {s.recherches === undefined ? null : (
        <section id="recherches" className="a27-zone a27-ancre" data-bloc="recherches">
          {tete(t("recherches_titre"), t("aide_recherches"))}
          <div className="a27-bloc">
            {!s.recherches ? <p className="a27-note" role="status"><TexteEntier texte={t("recherches_panne")} /></p> : s.recherches.length ? (
              <>
                <p className="a27-signal">{t("bien_recherches", { n: s.recherches.length })}</p>
                <ul className="a27-liste">
                  {s.recherches.slice(0, RECHERCHES_MAX).map((c) => (
                    <li key={c.reference}>
                      <Link href={`/admin/contacts/${c.reference}`} className="a27-ligne">
                        <span>{[c.prenom, c.nom].filter(Boolean).join(" ") || c.reference}</span>
                        <span className="a27-ligne-info">{[
                          t("recherche_score", { n: c.score }),
                          c.distance_km === null ? t("recherche_commune") : t("recherche_distance", { km: formatWithUnit(c.distance_km, "km", langue, { maxDecimals: 1 }) }),
                          c.communes.length ? t("recherche_lieux", { lieux: c.communes.join(", ") }) : null,
                          c.budgetMax ? t("recherche_budget", { montant: formatPrice(c.budgetMax, langue) }) : null,
                          c.chambresMin ? t("recherche_chambres", { n: c.chambresMin }) : null,
                        ].filter(Boolean).join(". ")}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
                {s.recherches.length > RECHERCHES_MAX ? <p className="a27-note">{t("recherches_suite", { n: s.recherches.length - RECHERCHES_MAX })}</p> : null}
                <p className="a27-actions">
                  <Link href={`/admin/emails/envoi/nouveau?modele=selection&bien=${b.id}`} className="a27-btn"><TexteEntier texte={t("recherches_proposer")} /></Link>
                  <Link href={`/admin/contacts?bien=${b.id}`} className="a27-btn a27-btn-doux">{t("recherches_liste")}</Link>
                </p>
              </>
            ) : <p className="a27-note"><TexteEntier texte={t("recherches_vide")} /></p>}
          </div>
        </section>
      )}

      <section id="statistiques" className="a27-zone a27-ancre" data-bloc="statistiques">
        {tete(t("stat_titre"), t("aide_stat"))}
        <div className="a27-bloc"><Chiffres stats={s.stats} /></div>
      </section>

      <section id="demandes" className="a27-zone a27-ancre" data-bloc="demandes">
        {tete(t("demandes_titre"), t("aide_demandes"))}
        <div className="a27-bloc">
          {!s.demandes ? <p className="a27-note" role="status"><TexteEntier texte={t("demandes_panne")} /></p> : s.demandes.length ? (
            <>
              <p className="a27-signal">{t("bien_demandes", { n: s.demandes.length })}</p>
              <ul className="a27-liste">{s.demandes.slice(0, DEMANDES_MAX).map((d) => <li key={d.id}><Link href={`/admin/leads/${d.id}`} className="a27-ligne"><span>{d.nom ?? t("demande_sans_nom")}</span><span className="a27-ligne-info">{formatDateOnly(d.le, langue)}</span></Link></li>)}</ul>
              {s.demandes.length > DEMANDES_MAX ? <p className="a27-note">{t("demandes_suite", { n: s.demandes.length - DEMANDES_MAX })}</p> : null}
            </>
          ) : <p className="a27-note">{t("demandes_vide")}</p>}
        </div>
      </section>

      {rendezVous}
      {proprietaire}
      {aide}
    </div>
  );
}
