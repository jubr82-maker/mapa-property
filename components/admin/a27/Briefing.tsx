// Accueil du nouvel admin (janv. 2027) : ce qui demande une decision
// aujourd'hui, rien d'autre. Rendu pur : les donnees viennent du serveur
// (lib/admin2027/charger-briefing.ts) ou, pour l'apercu, d'exemples inventes.
// Un bloc sans donnee ne s'affiche pas. Aucune IA, aucun envoi.
import type { ReactNode } from "react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { texteRaisonTraduit } from "@/app/admin/_k/raisons";
import { TroisMontants } from "@/components/admin/TroisMontants";
import { TexteEntier } from "@/components/ui/NomPropre";
import { formatDateOnly, formatDateTime, formatTime, formatWeekday } from "@/lib/datetime";
import { formatDecimal } from "@/lib/format/numbers";
import {
  anciennete, ATTENTE_HEURES, HREF_LISTE, JOURS_SIGNATURE, MINUTES, minutesDe, momentDe, POINTS_MAX, prochainPuisSuite, RELANCE_JOURS_MAX,
  type Bien, type Brouillon, type Carte, type DonneesBriefing, type Manque, type Rendez, type TACHES_AUTO,
} from "@/lib/admin2027/briefing";
import { AideBloc } from "./AideBloc";
import { PaquetCartes, type FaceCarte, type VueCarte } from "./PaquetCartes";
import { nomsTypes } from "./noms-rdv";

type T = ReturnType<typeof useTranslations>;
type Outils = { t: T; te: T; tl: T; tr: T; langue: string; maintenant: Date };

const nomTache = (t: T): Record<(typeof TACHES_AUTO)[number], string> => ({
  backup: t("tache_backup"),
  backup_fichiers: t("tache_backup_fichiers"),
  backup_report: t("tache_backup_report"),
  controle_site: t("tache_controle_site"),
  controle_google: t("tache_controle_google"),
  publications_jour: t("tache_publications_jour"),
  rapport_du_jour: t("tache_rapport_du_jour"),
  seo_positions: t("tache_seo_positions"),
  psi: t("tache_psi"),
  bce_rate: t("tache_bce_rate"),
  sanctions_ue: t("tache_sanctions_ue"),
  sanctions_onu: t("tache_sanctions_onu"),
  controle_fuite: t("tache_controle_fuite"),
  retention: t("tache_retention"),
  reprise_refus: t("tache_reprise_refus"),
  claude_reminders: t("tache_claude_reminders"),
  weekly_summary: t("tache_weekly_summary"),
  daily: t("tache_daily"),
});

function depuis({ t, maintenant }: Outils, iso: string): string {
  const { unite, n } = anciennete(iso, maintenant);
  return unite === "min" ? t("depuis_min", { n }) : unite === "h" ? t("depuis_h", { n }) : t("depuis_j", { n });
}

function bienDe({ t, te }: Outils, b: Bien): string {
  const type = b.type && te.has(`propertyType.${b.type}`) ? te(`propertyType.${b.type}`) : null;
  return type && b.commune ? t("bien", { type, commune: b.commune }) : (type ?? b.commune ?? t("sans_bien"));
}

type Textes = { etiquette: string; titre: string; pourquoi: string; detail: string; faire: ReactNode };
function textesDe(o: Outils, c: Carte): Textes {
  const { t, tl, tr, langue, maintenant } = o;
  const le = (iso: string) => formatDateTime(iso, langue);
  if (c.genre === "avis") {
    const [echeance, attendu] = [le(c.echeance!), depuis(o, c.depuis)];
    const manque: Record<Manque, string> = {
      raison: t("manque_raison"), tarifs: t("manque_tarifs"), email: t("manque_email"), accord: t("manque_accord"), valeur: t("manque_valeur"), brouillon: t("manque_brouillon"),
      non_confirme: t("manque_non_confirme"), en_cours: t("manque_en_cours"), indisponible: t("manque_indisponible"), illisible: t("manque_illisible"),
    };
    return {
      etiquette: t("carte_avis"),
      titre: t("titre_avis", { bien: bienDe(o, c.bien) }),
      pourquoi: Date.parse(c.echeance!) < maintenant.getTime() ? t("pourquoi_avis_retard", { depuis: attendu, echeance }) : t("pourquoi_avis", { depuis: attendu, echeance }),
      detail: t("detail_avis", { recu: le(c.depuis), echeance }),
      faire: <p><TexteEntier texte={manque[c.manque ?? "illisible"]} /></p>,
    };
  }
  if (c.genre === "relance") {
    return {
      etiquette: t("carte_relance"),
      titre: t("titre_relance", { nom: c.nom ?? t("sans_nom"), bien: bienDe(o, c.bien) }),
      pourquoi: t("pourquoi_relance", { jours: c.jours, seuil: c.seuil }),
      detail: t("detail_relance", { date: le(c.depuis), seuil: c.seuil, max: RELANCE_JOURS_MAX }),
      faire: <p><TexteEntier texte={t("faire_relance")} /></p>,
    };
  }
  if (c.genre === "offmarket") {
    return {
      etiquette: t("carte_offmarket"),
      titre: t("titre_offmarket", { nom: c.nom ?? t("sans_nom") }),
      pourquoi: t("pourquoi_offmarket", { depuis: depuis(o, c.depuis) }),
      detail: t("detail_offmarket", { date: le(c.depuis) }),
      faire: <p><TexteEntier texte={c.objet ? t("faire_offmarket_objet", { objet: c.objet }) : t("faire_offmarket")} /></p>,
    };
  }
  if (c.genre === "piece") {
    const date = formatDateOnly(c.date, langue);
    return {
      etiquette: t("carte_piece"),
      titre: t("titre_piece", { signature: c.signature, affaire: c.affaire }),
      pourquoi: t("pourquoi_piece", { signature: c.signature, dans: c.dans, date, n: c.points.length }),
      detail: t("detail_piece", { signature: c.signature, affaire: c.affaire, date, jours: JOURS_SIGNATURE, filtrage: c.filtrageJours }),
      faire: (
        <ul>
          {c.points.slice(0, POINTS_MAX).map((p, i) => <li key={i}><TexteEntier texte={texteRaisonTraduit(tr, tl, p, langue)} /></li>)}
          {c.points.length > POINTS_MAX ? <li>{t("points_autres", { n: c.points.length - POINTS_MAX })}</li> : null}
        </ul>
      ),
    };
  }
  const nom = c.nom ?? t("sans_nom");
  return {
    etiquette: t("carte_attente"),
    titre: c.bien ? t("titre_attente_bien", { nom, bien: bienDe(o, c.bien) }) : t("titre_attente", { nom }),
    pourquoi: t("pourquoi_attente", { depuis: depuis(o, c.depuis), heures: ATTENTE_HEURES }),
    detail: t("detail_attente", { date: le(c.depuis), heures: ATTENTE_HEURES }),
    faire: <p><TexteEntier texte={t("faire_attente")} /></p>,
  };
}

/** E-mails prets de la carte ; aucun : le bouton principal ouvre la fiche. */
function facesDe(t: T, c: Carte, x: Textes): { faces: VueCarte["faces"]; hrefFiche: string | null } {
  const face = (nom: string, b: Brouillon | null, href: string, hrefModifier: string | null): FaceCarte => ({ nom, href, ouvrir: b ? t("ouvrir_envoyer") : t("ouvrir_fiche"), hrefModifier, contenu: <ContenuCarte t={t} c={c} x={x} brouillon={b} /> });
  if (c.genre === "avis") return { faces: [face("avis", c.brouillon, c.href, c.brouillon ? c.hrefModifier : null)], hrefFiche: null };
  const [premiere, ...autres] = (c.reponse?.vues ?? []).map((v) => face(v.version === "personnel" ? t("version_personnelle") : t("version_generique"), v, v.href, v.hrefModifier));
  return premiere ? { faces: [premiere, ...autres], hrefFiche: c.href } : { faces: [face("fiche", null, c.href, null)], hrefFiche: null };
}

/** Pourquoi aucun e-mail n'est pret pour cette personne. */
function manqueDe(t: T, c: Carte): string | null {
  const manque = c.genre === "avis" ? null : (c.reponse?.manque ?? null);
  return manque && { refus: t("reponse_refus"), accord: t("reponse_accord"), email: t("reponse_email"), illisible: t("reponse_illisible") }[manque];
}

function ContenuCarte({ t, c, x, brouillon }: { t: T; c: Carte; x: Textes; brouillon: Brouillon | null }) {
  const manque = manqueDe(t, c);
  return (
    <>
      <p className="a27-carte-tete"><span className="a27-etiquette">{x.etiquette}</span> <span>{t("duree", { n: MINUTES[c.genre] })}</span></p>
      <h3 className="a27-carte-titre"><TexteEntier texte={x.titre} /></h3>
      <div className="a27-pourquoi">
        <p><strong>{t("pourquoi")}</strong> <TexteEntier texte={x.pourquoi} /></p>
        <details className="a27-detail">
          <summary className="a27-lien">{t("detail")}</summary>
          <p><TexteEntier texte={x.detail} /></p>
        </details>
      </div>
      {brouillon && c.genre === "piece" ? <div className="a27-pret"><p className="a27-pret-nom">{t("a_faire")}</p>{x.faire}</div> : null}
      <div className="a27-pret">
        {brouillon ? (
          <>
            <p className="a27-pret-nom">{t("pret")}</p>
            <p>{t("pret_a", { destinataire: brouillon.destinataire })}</p>
            <p><strong>{t("pret_objet", { objet: brouillon.objet })}</strong></p>
            <details className="a27-detail" open>
              <summary className="a27-lien">{t("pret_message")}</summary>
              <p className="a27-brouillon">{brouillon.texte}</p>
            </details>
            <p><TexteEntier texte={c.genre === "avis" ? t("pret_note") : t("pret_note_reponse")} /></p>
          </>
        ) : (
          <>
            <p className="a27-pret-nom">{t("a_faire")}</p>
            {x.faire}
            {manque ? <p><TexteEntier texte={manque} /></p> : null}
          </>
        )}
      </div>
    </>
  );
}

function titreRendez({ t }: Outils, r: Rendez): string {
  if (r.genre === "publication") return r.titre ? t("rdv_publication", { titre: r.titre }) : t("rdv_publication_sans");
  if (r.genre === "action") return r.titre ? t("rdv_action", { titre: r.titre, nom: r.nom ?? t("sans_nom") }) : t("rdv_action_sans", { nom: r.nom ?? t("sans_nom") });
  if (r.rdv) {
    const type = nomsTypes(t)[r.rdv.type];
    const qui = r.nom ?? r.titre;
    return qui ? t("rdv_agenda", { type, qui }) : type;
  }
  return t("rdv_signature", { signature: r.signature ?? "acte", affaire: r.titre ?? "" });
}

/** `mention` et `explication` : bandeau de l'apercu. `essai` : rien n'est envoye au serveur. `aide` : aide de la page. */
export function Briefing({ donnees: d, mention, explication, essai = false, aide }: { donnees: DonneesBriefing; mention?: string; explication?: string; essai?: boolean; aide?: ReactNode }) {
  const t = useTranslations("admin_2027");
  const te = useTranslations("admin_estimations");
  const tl = useTranslations("admin_listes");
  const tr = useTranslations("admin_raisons");
  const langue = useLocale();
  const maintenant = new Date(d.maintenant);
  const o: Outils = { t, te, tl, tr, langue, maintenant };
  const moment = momentDe(maintenant);
  const n = d.cartes.length;
  // « Tout est regle » seulement si rien n'attend ailleurs : ni blocage, ni demande, ni decision remise a demain.
  const enSuspens = Boolean(d.alertes.length || d.remises || d.attente.total);
  const jour = formatWeekday(maintenant, langue, true);
  const date = jour.charAt(0).toUpperCase() + jour.slice(1);
  const nomDe = nomTache(t) as Record<string, string>;
  const liste = (cles: readonly string[]) => new Intl.ListFormat(langue, { type: "conjunction" }).format(cles.map((c) => nomDe[c]));
  const { prochain, suite } = prochainPuisSuite(d.journee, maintenant);
  const droite = Boolean(d.journee.length || d.commissions || d.signal);
  const quand = (r: Rendez) => (r.le ? formatTime(r.le, langue) : t("journee_sans_heure"));
  // Sans nombre : la page ouverte montre toute sa liste, pas seulement les demandes de plus de deux heures.
  const toutVoir = { leads: t("tout_voir_leads"), estimations: t("tout_voir_estimations"), offmarket: t("tout_voir_offmarket") };
  const genre = { leads: t("genre_leads"), estimations: t("genre_estimations"), offmarket: t("genre_offmarket") };
  // Titre et « ? » d'un bloc, toujours ensemble.
  const tete = (nom: string, aideBloc: string) => <div className="a27-zone-nom"><h2 className="a27-h2">{nom}</h2><AideBloc nom={nom} texte={aideBloc} /></div>;

  return (
    <div className="a27-page" data-a27-page>
      {mention ? <div className="a27-entete" role="note"><p className="a27-mention">{mention}</p><p className="a27-note">{explication}</p></div> : null}
      <header className="a27-entete">
        <p className="a27-date">{d.prenom ? t("bonjour", { date, prenom: d.prenom }) : t("bonjour_seul", { date })}</p>
        <h1 className="a27-titre">{n ? t("titre", { n, moment, minutes: minutesDe(d.cartes) }) : d.incomplet ? t("titre_incomplet") : enSuspens || d.nuit.echecs.length ? t("titre_reste", { moment }) : t("titre_regle", { moment })}</h1>
        <p className="a27-resume" data-nuit>
          {!d.nuit.lisible ? t("nuit_illisible") : d.nuit.reussies.length ? <TexteEntier texte={t("nuit_reussies", { liste: liste(d.nuit.reussies) })} /> : d.nuit.echecs.length ? null : t("nuit_rien")}
          {d.nuit.echecs.length ? <> <strong><TexteEntier texte={t("nuit_echecs", { liste: liste(d.nuit.echecs) })} /></strong> <Link href="/admin/sante" className="a27-lien">{t("nuit_voir")}</Link></> : null}
        </p>
        {d.incomplet ? <p className="a27-resume" role="status" data-incomplet><strong>{t("incomplet")}</strong></p> : null}
      </header>

      {d.alertes.length ? (
        <section className="a27-alertes" aria-label={t("alertes")}>
          {d.alertes.map((a) => (
            <div key={a.affaire} className="a27-alerte">
              <p><TexteEntier texte={t("alerte", { signature: a.signature, affaire: a.affaire, n: a.n })} /></p>
              <Link href={a.href} className="a27-btn a27-btn-sapin">{t("voir")}</Link>
            </div>
          ))}
        </section>
      ) : null}

      <div className="a27-grille" data-seule={droite ? undefined : ""}>
        <div className="a27-colonne">
          <section className="a27-zone">
            <PaquetCartes
              essai={essai}
              vide={d.incomplet ? t("incomplet") : enSuspens ? t("decisions_reste") : t("decisions_vide")}
              entete={tete(t("decisions"), t("aide_decisions"))}
              cartes={d.cartes.map((c) => {
                const x = textesDe(o, c);
                return { cle: c.cle, titre: x.titre, telephone: c.telephone, ...facesDe(t, c, x) };
              })}
            />
            {d.reste ? <p className="a27-note">{t("reste", { n: d.reste })}</p> : null}
            {d.remises ? <p className="a27-note">{t("remises", { n: d.remises })}</p> : null}
          </section>

          <section className="a27-zone">
            {tete(t("attente"), t("aide_attente"))}
            {d.attente.total ? (
              <div className="a27-bloc">
                <ul className="a27-liste">
                  {d.attente.lignes.map((l) => (
                    <li key={l.cle}>
                      <Link href={l.href} className="a27-ligne"><span>{l.nom ?? t("sans_nom")}</span> <span className="a27-ligne-info">{t("attente_ligne", { genre: genre[l.liste], depuis: depuis(o, l.depuis) })}</span></Link>
                    </li>
                  ))}
                </ul>
                <p className="a27-actions">
                  {d.attente.listes.map((l) => <Link key={l.liste} href={HREF_LISTE[l.liste]} className="a27-lien"><TexteEntier texte={toutVoir[l.liste]} /></Link>)}
                </p>
              </div>
            ) : (
              <p className="a27-note">{d.incomplet ? t("incomplet") : t("attente_vide")}</p>
            )}
          </section>
        </div>

        {droite ? (
          <div className="a27-colonne">
            {d.journee.length ? (
              <section className="a27-zone" data-bloc="journee">
                {tete(t("journee"), t("aide_journee"))}
                <div className="a27-bloc">
                  {prochain ? (
                    <Link href={prochain.href} className="a27-prochain">
                      {prochain.le ? <span className="a27-heure">{formatTime(prochain.le, langue)}</span> : <span className="a27-ligne-info">{t("journee_sans_heure")}</span>}
                      <span className="a27-prochain-titre"><TexteEntier texte={titreRendez(o, prochain)} /></span>
                    </Link>
                  ) : null}
                  {suite.length ? (
                    <ul className="a27-liste">
                      {suite.map((r) => (
                        <li key={r.cle}><Link href={r.href} className="a27-ligne"><span><TexteEntier texte={titreRendez(o, r)} /></span> <span className="a27-ligne-info">{quand(r)}</span></Link></li>
                      ))}
                    </ul>
                  ) : null}
                </div>
              </section>
            ) : null}
            {d.commissions ? (
              <section className="a27-zone" data-bloc="commissions">
                {tete(t("commissions"), t("aide_commissions"))}
                <div className="a27-bloc">
                  <p>{t("commissions_sous", { n: d.commissions.ventes - d.commissions.sansMontant })}</p>
                  <TroisMontants ht={d.commissions.ht} tva={d.commissions.tva} total={d.commissions.total} taux={d.commissions.taux} />
                  {d.commissions.sansMontant ? <p className="a27-note">{t("commissions_sans", { n: d.commissions.sansMontant })}</p> : null}
                  <details className="a27-detail">
                    <summary className="a27-lien">{t("detail")}</summary>
                    <p><TexteEntier texte={t("commissions_detail")} /></p>
                  </details>
                  <Link href="/admin/ventes-realisees" className="a27-lien">{t("commissions_voir")}</Link>
                </div>
              </section>
            ) : null}
            {d.signal ? (
              <section className="a27-zone" data-bloc="signal">
                {tete(t("signal"), t("aide_signal"))}
                <div className="a27-bloc">
                  <p className="a27-signal"><TexteEntier texte={t("signal_texte", { commune: d.signal.commune, semaine: d.signal.semaine, moyenne: formatDecimal(d.signal.moyenne, langue) })} /></p>
                  <Link href={`/admin/estimations?commune=${encodeURIComponent(d.signal.commune)}`} className="a27-lien"><TexteEntier texte={t("signal_voir", { commune: d.signal.commune })} /></Link>
                </div>
              </section>
            ) : null}
          </div>
        ) : null}
      </div>
      {aide}
    </div>
  );
}
