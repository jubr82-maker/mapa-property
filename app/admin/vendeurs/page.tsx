// Vendeurs venus de l'estimateur (25 dec. 2026) : a rappeler d'abord, puis
// relances a valider, puis tous les autres. Garde admin, lecture journalisee.
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { AidePage } from "@/components/admin/aide/AidePage";
import { ErreurExpliquee } from "@/components/admin/aide/ErreurExpliquee";
import { ListeVide } from "@/components/admin/aide/ListeVide";
import { StatutExplique } from "@/components/admin/aide/StatutExplique";
import { requireAdminPage } from "@/lib/admin/require-admin";
import { chargerVendeurs, defautRelance, texteRelance, type Vendeur } from "@/lib/crm/vendeurs";
import { ADMIN_LOCALE, formatDateTime } from "@/lib/datetime";
import { copieEnvoyesActive } from "@/lib/email/outlook";
import { EnvoiNonConfirme } from "@/app/admin/estimations/[id]/EnvoiNonConfirme";
import { logSensitive } from "@/lib/security/journal";
import { supabaseService } from "@/lib/supabase-service";
import { demandesOuvertes } from "@/lib/vendeur/gestion";
import { chargerPartisCrm } from "@/lib/crm/vendeurs-crm";
import { ChoixStatut, Relance } from "./_components/Vendeur";
import { TexteEntier } from "@/components/ui/NomPropre";

export const dynamic = "force-dynamic";

export default async function VendeursPage() {
  const { user } = await requireAdminPage();
  const t = await getTranslations({ locale: ADMIN_LOCALE, namespace: "admin_vendeurs" });
  const e = await chargerVendeurs(supabaseService());
  await logSensitive({ actor: user.email, action: "list", target: "estimation_requests", count: e.vendeurs.length });
  const demandes = await demandesOuvertes(supabaseService());
  const presses = new Set(e.aRappeler.map((v) => v.id));
  const autres = e.vendeurs.filter((v) => !presses.has(v.id));
  const preparees = await Promise.all(e.relances.map(async (r) => ({ ...r, ...(await texteRelance(r.palier, r.vendeur.langue, r.vendeur.commune)) })));
  // Une relance dont le texte prepare est mal forme n'est jamais proposee.
  const relances = preparees.filter((r) => !defautRelance(r.objet, r.corps));
  const malFormees = preparees.length - relances.length;
  // Contacts du CRM partis ailleurs (D3) : relances a 3 puis 6 mois, avec accord.
  const crm = await chargerPartisCrm(supabaseService()).catch(() => ({ sql68: true, erreur: true, partis: [], relances: [], aTrancher: [] }));
  // Ces noms viennent du CRM : leur lecture est notee elle aussi (IA103).
  if (crm.partis.length) await logSensitive({ actor: user.email, action: "list", target: "contacts", count: crm.partis.length });
  const nomsCrm = new Map(crm.partis.map((p) => [p.contactId, p]));
  const nomsVendeurs = new Map(e.vendeurs.map((v) => [v.id, v.nom]));
  // Une personne qui n'est plus dans la liste (demande ancienne, statut change) garde quand meme sa ligne ici.
  const aTrancher = [
    ...e.aTrancher.map((r) => ({ ...r, nom: nomsVendeurs.get(r.id), lien: `/admin/estimations/${r.id}` })),
    ...crm.aTrancher.map((r) => ({ ...r, nom: nomsCrm.get(r.id)?.nom, lien: nomsCrm.has(r.id) ? `/admin/contacts/${nomsCrm.get(r.id)!.reference}` : "/admin/contacts" })),
  ];
  const preparesCrm = await Promise.all(crm.relances.map(async (r) => ({ ...r, ...(await texteRelance(r.palier, r.parti.langue, r.parti.commune)) })));
  const relancesCrm = preparesCrm.filter((r) => !defautRelance(r.objet, r.corps));
  // Statuts presents dans les listes : chacun est explique une fois, en haut.
  const statuts = [...new Set(e.vendeurs.map((v) => v.statut))];
  // `ancre` : adresse « #vendeur-... » de la ligne. Un vendeur peut etre aussi dans les relances : l'ancre n'est posee qu'une fois.
  const ligne = (v: Vendeur, fin: React.ReactNode, appeler = false, ancre = true) => (
    <li key={v.id} id={ancre ? `vendeur-${v.id}` : undefined}>
      <Link href={`/admin/estimations/${v.id}`} className="ks-lien">
        <strong>{v.nom || t("sans_nom")}</strong>
        <span className="k-note">{t("ligne", { delai: v.delai ? t(`delai_${v.delai}`) : "", commune: v.commune ?? t("commune_inconnue"), date: formatDateTime(v.cree_le) })}</span>
        <span className="k-note">{v.accord_le ? t("accord_oui") : t("accord_non")}</span>
      </Link>
      {appeler && v.telephone ? <a className="k-btn k-btn-orange" href={`tel:${v.telephone.replace(/[^+\d]/g, "")}`}>{t("appeler")}</a> : null}
      <Link className="k-a" href={`/admin/rendez-vous-vendeur?estimation=${v.id}`}><TexteEntier texte={t("fiche")} /></Link>
      {fin}
    </li>
  );
  return (
    <>
    <AidePage route="/admin/vendeurs" />
    <div className="k-page">
      <header className="k-head">
        <div>
          <h1 className="k-h1 k-h1-xl">{t("titre")}</h1>
          <p className="k-sub">{t("intro")}</p>
        </div>
        <Link href="/admin/estimations/parcours" className="k-btn k-btn-ghost">{t("parcours")}</Link>
      </header>
      {e.erreur ? <p className="k-band k-band-jaune">{t("erreur_lecture")}</p> : null}
      {!e.sql65 ? <p className="k-band k-band-jaune"><TexteEntier texte={t("sql65")} /></p> : null}
      {!e.sql74 ? <p className="k-band k-band-jaune"><TexteEntier texte={t("erreur_sql74")} /></p> : null}
      {statuts.length ? (
        <div className="k-wrap" data-legende-statuts>
          {statuts.map((s) => <StatutExplique key={s} statut={`vendeurs.${s}`} compact><span className="k-note">{t(`statut_${s}`)}</span></StatutExplique>)}
        </div>
      ) : null}
      {demandes === null ? (
        <section className="k-section" data-demandes-illisibles>
          <h2 className="k-h2">{t("demandes_espace")}</h2>
          <ErreurExpliquee cle="commun.lecture" />
        </section>
      ) : demandes.length ? (
        <section className="k-section">
          <h2 className="k-h2">{t("demandes_espace")}</h2>
          <ul className="ks-liste">{demandes.map((d) => <li key={d.id}><Link href={`/admin/properties/${d.bienId}/espace-vendeur`} className="ks-lien"><strong>{t(`demande_${d.action}`)}</strong></Link></li>)}</ul>
        </section>
      ) : null}
      <section className="k-section">
        <h2 className="k-h2">{t("a_rappeler")}</h2>
        {e.aRappeler.length ? <ul className="ks-liste">{e.aRappeler.map((v) => ligne(v, <ChoixStatut id={v.id} statut={v.statut} />, true))}</ul> : e.erreur ? <ErreurExpliquee cle="commun.lecture" /> : <ListeVide cle="vendeurs.a_rappeler" />}
      </section>
      {aTrancher.length ? (
        <section className="k-section" data-relances-a-verifier>
          <h2 className="k-h2"><TexteEntier texte={t("a_verifier")} /></h2>
          <p className="k-sub"><TexteEntier texte={t("a_verifier_aide")} /></p>
          <ul className="ks-liste">{aTrancher.map((r) => (
            <li key={`${r.id}${r.genre}`}>
              <Link href={r.lien} className="ks-lien"><strong>{r.nom || t("sans_nom")}</strong><span className="k-note">{t("a_verifier_ligne", { date: r.envoi.quand?.date ?? "?", heure: r.envoi.quand?.heure ?? "?" })}</span></Link>
              <EnvoiNonConfirme id={r.id} genre={r.genre} rouvert={!!r.envoi.rouvert} interrompu={!!r.envoi.interrompu} copieActive={copieEnvoyesActive()} />
            </li>
          ))}</ul>
        </section>
      ) : null}
      <section className="k-section">
        <h2 className="k-h2"><TexteEntier texte={t("relances")} /></h2>
        <p className="k-sub">{t("relances_aide")}</p>
        {malFormees ? <p className="k-band k-band-jaune"><TexteEntier texte={t("relances_mal_formees", { n: malFormees })} /></p> : null}
        {relances.length ? (
          <ul className="ks-liste">{relances.map((r) => ligne(r.vendeur, <Relance key={r.palier} id={r.vendeur.id} palier={r.palier} objet={r.objet} corps={r.corps} />, false, false))}</ul>
        ) : e.erreur ? <ErreurExpliquee cle="commun.lecture" /> : <ListeVide cle="vendeurs.relances" />}
      </section>
      <section className="k-section" data-partis-crm>
        <h2 className="k-h2"><TexteEntier texte={t("crm_titre")} /></h2>
        <p className="k-sub"><TexteEntier texte={t("crm_aide")} /></p>
        {!crm.sql68 ? <p className="k-band k-band-jaune"><TexteEntier texte={t("crm_sql68")} /></p> : null}
        {relancesCrm.length ? (
          <ul className="ks-liste">{relancesCrm.map((r) => (
            <li key={`${r.parti.contactId}${r.palier}`}>
              <Link href={`/admin/contacts/${r.parti.reference}`} className="ks-lien"><strong>{r.parti.nom}</strong><span className="k-note">{t("crm_ligne", { date: formatDateTime(r.parti.depuis_le), palier: t(`palier_${r.palier}`) })}</span></Link>
              <Relance id={r.parti.contactId} palier={r.palier} objet={r.objet} corps={r.corps} crm />
            </li>
          ))}</ul>
        ) : null}
        {crm.partis.length ? (
          <ul className="ks-liste">{crm.partis.map((p) => (
            <li key={p.contactId}><Link href={`/admin/contacts/${p.reference}`} className="ks-lien"><strong>{p.nom}</strong><span className="k-note">{t("crm_parti_depuis", { date: formatDateTime(p.depuis_le) })}</span><span className="k-note">{p.accord ? t("accord_oui") : t("crm_accord_non")}</span></Link></li>
          ))}</ul>
        ) : crm.erreur ? null : <ListeVide cle="vendeurs.partis" />}
        {crm.erreur ? <ErreurExpliquee cle="commun.lecture" /> : null}
      </section>
      <section className="k-section">
        <h2 className="k-h2">{t("autres")}</h2>
        {autres.length ? <ul className="ks-liste">{autres.map((v) => ligne(v, <ChoixStatut id={v.id} statut={v.statut} />))}</ul> : e.erreur ? <ErreurExpliquee cle="commun.lecture" /> : <ListeVide cle="vendeurs.autres" />}
      </section>
    </div>
    </>
  );
}
