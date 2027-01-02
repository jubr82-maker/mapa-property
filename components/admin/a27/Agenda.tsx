// Agenda du nouvel admin (janv. 2027) : rendez-vous du jour ou de la semaine,
// a l'heure de Luxembourg. Rendu pur : les donnees viennent de la page, apres
// sa garde. Un rendez-vous annule ou reporte sort de la journee.
import type { ReactNode } from "react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { DateField } from "@/components/ui/DateField";
import { TexteEntier } from "@/components/ui/NomPropre";
import { ADRESSE_JOURNEE } from "@/lib/admin2027/menu";
import { dureeDe, duJour, lundiDe, semaineDe } from "@/lib/crm/rendez-vous";
import type { RendezVous } from "@/lib/crm/rendez-vous-donnees";
import { formatDateOnly, formatTime, formatWeekday, luxembourgInstant, luxembourgIsoDate } from "@/lib/datetime";
import { ajouterJours } from "@/lib/reseaux/catalogue";
import { AideBloc } from "./AideBloc";
import { BoutonsEtatRdv } from "./BoutonsEtatRdv";
import { dureeTexte } from "@/lib/crm/rendez-vous-textes";
import { FormulaireRdv, type DepartRdv } from "./FormulaireRdv";
import { nomsEtats, nomsTypes } from "./noms-rdv";

export type DonneesAgenda = {
  vue: "jour" | "semaine";
  /** Jour choisi et aujourd'hui, AAAA-MM-JJ a Luxembourg. */
  date: string;
  aujourdhui: string;
  etat: "ok" | "sql94" | "lecture";
  lignes: RendezVous[];
  aReplacer: RendezVous[];
  formulaire: DepartRdv | null;
  /** Rendez-vous demande par l'adresse mais absent, ou dont le lieu ou la note ne s'ouvre pas. */
  refus: "introuvable" | "illisible" | null;
};

const adresse = (vue: string, date: string) => `/admin/agenda?vue=${vue}&date=${date}`;
const majuscule = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Un rendez-vous, le meme dans l'agenda et sur les fiches. */
export function LigneRdv({ r, vue, avecDate = false }: { r: RendezVous; vue: "jour" | "semaine"; avecDate?: boolean }) {
  const t = useTranslations("admin_2027");
  const langue = useLocale();
  const type = nomsTypes(t)[r.type];
  const quand = t("rdv_de_a", { de: formatTime(r.debut, langue), a: formatTime(r.fin, langue) });
  const iso = luxembourgIsoDate(r.debut);
  return (
    <li className="a27-rdv" data-rdv={r.etat}>
      <p className="a27-rdv-quand">{avecDate ? t("rdv_le", { date: formatDateOnly(iso, langue), quand }) : quand} <span className="a27-ligne-info">{r.etat === "prevu" ? dureeTexte(t, dureeDe(r)) : nomsEtats(t)[r.etat]}</span></p>
      <Link href={`${adresse(vue, iso)}&rdv=${r.id}#agenda-formulaire`} className="a27-lien">{type}</Link>
      {r.lieu ? <p><TexteEntier texte={r.lieu} /></p> : null}
      {r.contact || r.bien || r.affaire || r.estimation ? (
        <p className="a27-rdv-liens">
          {r.contact ? <Link href={`/admin/contacts/${r.contact.reference}`} className="a27-lien">{r.contact.nom ?? r.contact.reference}</Link> : null}
          {r.bien ? <Link href={`/admin/properties/${r.bien.id}`} className="a27-lien">{r.bien.titre ?? r.bien.reference ?? t("lien_bien")}</Link> : null}
          {r.affaire ? <Link href={`/admin/affaires/${r.affaire}`} className="a27-lien">{t("lien_texte", { genre: t("lien_affaire"), quoi: r.affaire })}</Link> : null}
          {r.estimation ? <Link href={`/admin/estimations/${r.estimation}`} className="a27-lien">{t("lien_estimation")}</Link> : null}
        </p>
      ) : null}
      {r.note ? <p className="a27-rdv-note">{r.note}</p> : null}
      {r.illisible ? <p className="a27-note">{t("rdv_illisible")}</p> : null}
      <BoutonsEtatRdv id={r.id} etat={r.etat} nom={t("rdv_le", { date: type, quand })} />
    </li>
  );
}

export function Agenda({ donnees: d, aide }: { donnees: DonneesAgenda; aide?: ReactNode }) {
  const t = useTranslations("admin_2027");
  const langue = useLocale();
  const jours = d.vue === "semaine" ? semaineDe(d.date) : [d.date];
  const pas = d.vue === "semaine" ? 7 : 1;
  const nomJour = (jour: string) => majuscule(formatWeekday(luxembourgInstant(jour, "12:00"), langue, true));
  const annules = d.lignes.filter((r) => r.etat === "annule");
  const titre = d.vue === "semaine" ? t("agenda_semaine_du", { date: formatDateOnly(lundiDe(d.date), langue) }) : nomJour(d.date);
  const tete = (nom: string, aideBloc: string, suite?: ReactNode) => <div className="a27-zone-tete"><div className="a27-zone-nom"><h2 className="a27-h2">{nom}</h2><AideBloc nom={nom} texte={aideBloc} /></div>{suite}</div>;

  return (
    <div className="a27-page" data-a27-page>
      <header className="a27-entete">
        <p className="a27-date">{titre}</p>
        <h1 className="a27-titre">{t("entree_agenda")}</h1>
        <nav className="a27-agenda-nav" aria-label={t("agenda_navigation")}>
          <Link href={adresse("jour", d.date)} className="a27-btn a27-btn-doux" aria-current={d.vue === "jour" ? "true" : undefined}>{t("agenda_jour")}</Link>
          <Link href={adresse("semaine", d.date)} className="a27-btn a27-btn-doux" aria-current={d.vue === "semaine" ? "true" : undefined}>{t("agenda_semaine")}</Link>
          <Link href={adresse(d.vue, ajouterJours(d.date, -pas))} className="a27-btn a27-btn-doux">{d.vue === "semaine" ? t("agenda_semaine_avant") : t("agenda_jour_avant")}</Link>
          <Link href={adresse(d.vue, d.aujourdhui)} className="a27-btn a27-btn-doux">{t("agenda_aujourdhui")}</Link>
          <Link href={adresse(d.vue, ajouterJours(d.date, pas))} className="a27-btn a27-btn-doux">{d.vue === "semaine" ? t("agenda_semaine_apres") : t("agenda_jour_apres")}</Link>
          <form action="/admin/agenda" className="a27-aller">
            <input type="hidden" name="vue" value={d.vue} />
            <label htmlFor="agenda-date">{t("agenda_aller")}</label>
            <DateField key={d.date} id="agenda-date" name="date" required inputClassName="a27-saisie" ariaLabel={t("agenda_aller")} defaultValue={d.date} />
            <button type="submit" className="a27-btn a27-btn-doux">{t("agenda_voir")}</button>
          </form>
        </nav>
      </header>

      {d.etat !== "ok" ? (
        <p className="a27-vide" role="status" data-agenda={d.etat}><TexteEntier texte={d.etat === "sql94" ? t("agenda_sql") : t("agenda_panne")} /></p>
      ) : (
        <>
          {d.refus ? <p role="status"><strong><TexteEntier texte={d.refus === "introuvable" ? t("rdv_introuvable") : t("rdv_illisible_modifier")} /></strong></p> : null}
          {d.formulaire ? (
            <section id="agenda-formulaire" className="a27-zone a27-ancre">
              {tete(d.formulaire.id ? t("rdv_modifier") : t("rdv_nouveau"), t("aide_rdv"))}
              <div className="a27-bloc"><FormulaireRdv key={`${d.formulaire.id ?? "nouveau"}-${d.formulaire.jour}`} depart={d.formulaire} vue={d.vue} /></div>
            </section>
          ) : (
            <p><Link href={`${adresse(d.vue, d.date)}&nouveau=1#agenda-formulaire`} className="a27-btn"><TexteEntier texte={t("action_rendez_vous")} /></Link></p>
          )}
          <section className="a27-zone" data-bloc="agenda">
            {tete(t("agenda_rendez_vous"), t("aide_agenda"))}
            <div className={d.vue === "semaine" ? "a27-semaine" : undefined}>
              {jours.map((jour) => {
                const l = duJour(d.lignes, jour);
                return (
                  <section key={jour} className="a27-bloc" data-jour={jour} aria-label={nomJour(jour)}>
                    {d.vue === "semaine" ? <h3 className="a27-jour">{nomJour(jour)}{jour === d.aujourdhui ? <> <span className="a27-etiquette">{t("agenda_aujourdhui")}</span></> : null}</h3> : null}
                    {l.length ? <ul className="a27-rdvs">{l.map((r) => <LigneRdv key={r.id} r={r} vue={d.vue} />)}</ul> : <p className="a27-note"><TexteEntier texte={t("agenda_vide")} /></p>}
                  </section>
                );
              })}
            </div>
          </section>
          {d.aReplacer.length ? (
            <section className="a27-zone" data-bloc="a-replacer">
              {tete(t("agenda_replacer"), t("aide_replacer"))}
              <div className="a27-bloc"><ul className="a27-rdvs">{d.aReplacer.map((r) => <LigneRdv key={r.id} r={r} vue={d.vue} avecDate />)}</ul></div>
            </section>
          ) : null}
          {annules.length ? (
            <details className="a27-detail" data-bloc="annules">
              <summary className="a27-lien"><span><TexteEntier texte={t("agenda_annules", { n: annules.length })} /></span></summary>
              <div className="a27-bloc"><ul className="a27-rdvs">{annules.map((r) => <LigneRdv key={r.id} r={r} vue={d.vue} avecDate />)}</ul></div>
            </details>
          ) : null}
        </>
      )}
      <p className="a27-note"><TexteEntier texte={t("agenda_journee")} /> <Link href={ADRESSE_JOURNEE} className="a27-lien">{t("agenda_journee_lien")}</Link></p>
      {aide}
    </div>
  );
}
