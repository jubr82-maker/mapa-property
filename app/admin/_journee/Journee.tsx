// Haut de la page Aujourd'hui (Phase B, 27 dec. 2026) : bonjour, alerte de
// securite, chiffres du jour, taches. Rendu pur : les donnees sont passees.
import Link from "next/link";
import type { ReactNode } from "react";
import { getTranslations } from "next-intl/server";
import { CompteARebours } from "@/components/admin/CompteARebours";
import { EtapesPublication, ResultatStory } from "@/components/admin/EtapesPublication";
import { ADMIN_LOCALE, formatDateOnly, formatWeekday } from "@/lib/datetime";
import { formatDecimal } from "@/lib/format/numbers";
import type { Journee as Donnees, Tache } from "@/lib/pilotage/journee";
import { Taches, type VueTache } from "./Taches";

export async function Journee({ prenom, alertes, donnees, maintenant }: { prenom: string; alertes: number; donnees: Donnees; maintenant: Date }) {
  const [t, tr, tq, te] = await Promise.all([
    getTranslations({ locale: ADMIN_LOCALE, namespace: "admin_journee" }),
    getTranslations({ locale: ADMIN_LOCALE, namespace: "admin_reseaux" }),
    getTranslations({ locale: ADMIN_LOCALE, namespace: "admin_quiz" }),
    getTranslations({ locale: ADMIN_LOCALE, namespace: "admin_estimations" }),
  ]);
  const jour = formatWeekday(maintenant, ADMIN_LOCALE, true);
  const c = donnees.chiffres;

  const vue = ({ cle, detail: d, href, echeance, faite, fermee }: Tache): VueTache => {
    const base = { cle, href, faite, fermee, rebours: null, manuelle: null, note: null, plus: null };
    if (d.genre === "raisons") return { ...base, titre: t("tache_raisons", { n: d.n }), note: t("note_raison") };
    if (d.genre === "avis" || d.genre === "devis" || d.genre === "visite" || d.genre === "raison") {
      const type = te.has(`propertyType.${d.type}`) ? te(`propertyType.${d.type}`) : t("bien");
      if (d.genre === "raison") return { ...base, titre: t("tache_raison", { type, commune: d.commune }), note: t("note_raison") };
      if (d.genre === "visite") return { ...base, titre: t("tache_visite", { type, commune: d.commune }), note: `${t(`visite_${d.visite}`)} ${t("note_visite")}` };
      if (d.genre === "devis") return { ...base, titre: t("tache_devis", { type, commune: d.commune }), note: t("note_devis") };
      const suite = fermee ? t("note_envoye") : d.statut === "brouillon_outlook" ? t("note_brouillon") : t("note_avis");
      return { ...base, titre: t("tache_avis", { type, commune: d.commune, parcours: d.parcours ?? "inconnu" }), note: d.visite ? `${t(`visite_${d.visite}`)} ${suite}` : suite, rebours: echeance };
    }
    if (d.genre === "affaire") return { ...base, titre: t("tache_affaire", { reference: d.reference }), note: t("note_affaire", { date: formatDateOnly(d.le, ADMIN_LOCALE) }) };
    if (d.genre === "kyc") return { ...base, titre: t("tache_kyc", { reference: d.reference }) };
    if (d.genre === "publi") {
      const titre = d.titre || tq(`format_${d.format}`);
      return { ...base, titre: t("tache_publication", { titre }), note: d.retard ? t("note_retard", { date: formatDateOnly(d.retard, ADMIN_LOCALE), format: tq(`format_${d.format}`) }) : t("note_publication", { heure: d.heure, format: tq(`format_${d.format}`) }), plus: <EtapesPublication id={d.id} etapes={d.etapes} titre={titre} /> };
    }
    if (d.genre === "catalogue") return { ...base, titre: t("tache_publication", { titre: tr("nom", { modele: tr(`modele_${d.modele}`), lieu: tr(`lieu_${d.lieu}`) }) }) };
    if (d.genre === "story") return { ...base, titre: t("tache_story", { titre: d.titre || tq("format_story_quiz") }), rebours: echeance, plus: <ResultatStory id={d.id} reponses={d.reponses} /> };
    return { ...base, titre: d.libelle ?? t("illisible"), manuelle: d.id };
  };
  const tuile = (cle: string, n: number | null, href: string, plus: ReactNode = null) => (
    <Link className="kn-tuile kn-apparait" href={href}>
      <span>{t(`tuile_${cle}`)}</span>
      {n === null ? <span className="kn-vide">{t("pas_de_donnees")}</span> : <b>{formatDecimal(n, ADMIN_LOCALE)}</b>}
      {plus}
    </Link>
  );

  return (
    <>
      {alertes > 0 ? (
        <p className="kn-bandeau kn-bandeau-alerte" role="alert">
          <span>{t("alerte", { n: alertes })}</span>
          <Link className="kn-btn" href="/admin/alertes-securite">{t("alerte_voir")}</Link>
        </p>
      ) : null}
      {donnees.tarifsIllisibles ? (
        <p className="kn-bandeau kn-bandeau-alerte" role="alert" data-tarifs-illisibles>
          <span>{t("tarifs_illisibles")}</span>
          <Link className="kn-btn" href="/admin/reglages-prix?partie=visite">{t("tarifs_ouvrir")}</Link>
        </p>
      ) : null}
      {donnees.copiesRatees > 0 ? (
        <p className="kn-bandeau kn-bandeau-alerte" role="alert" data-copies-ratees>
          <span>{t("copies_ratees", { n: donnees.copiesRatees })}</span>
          <Link className="kn-btn" href="/admin/sante">{t("copies_ouvrir")}</Link>
        </p>
      ) : null}
      <header>
        <h1 className="kn-h1">{prenom ? t("bonjour", { prenom }) : t("bonjour_seul")}</h1>
        <p>{jour.charAt(0).toUpperCase() + jour.slice(1)}</p>
      </header>
      <section className="kn-tuiles" aria-label={t("chiffres")}>
        {tuile("demandes", c.demandes, "/admin/estimations")}
        {tuile("avis", c.avis, "/admin/estimations", c.avis && c.avisUrgent ? <CompteARebours echeance={c.avisUrgent} maintenant={maintenant.toISOString()} /> : null)}
        {tuile("leads", c.leads, "/admin/leads")}
        {tuile("points", c.points, "/admin/affaires")}
        {tuile("publications", c.publications, "/admin/reseaux/semaine")}
      </section>
      {donnees.incomplete ? <p className="kn-bandeau">{t("incomplete")}</p> : null}
      <Taches taches={donnees.taches.map(vue)} maintenant={maintenant.toISOString()} coches={donnees.coches} />
    </>
  );
}
