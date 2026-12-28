// Espace vendeur d'un bien (25 dec. 2026) : lien personnel, demandes a
// traiter, prochaine etape, visites et avis a relire, releve Immotop.
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { Retour } from "@/app/admin/_k/Retour";
import { AidePage } from "@/components/admin/aide/AidePage";
import { ListeVide } from "@/components/admin/aide/ListeVide";
import { requireAdminPage } from "@/lib/admin/require-admin";
import { bienCandidat } from "@/lib/crm/croisements";
import { dateCourte, ecartJours } from "@/lib/crm/contacts-outils";
import { ADMIN_LOCALE, formatDateTime, luxembourgIsoDate } from "@/lib/datetime";
import { logSensitive } from "@/lib/security/journal";
import { supabaseService } from "@/lib/supabase-service";
import { chargerGestion, controlerLiens, liensCoupes, MOIS_ACCES } from "@/lib/vendeur/gestion";
import { AjoutVisite, AlerteVue, CreerLien, Etape, Immotop, Revoquer, Traiter, Visite } from "./Formulaires";
import { TexteEntier } from "@/components/ui/NomPropre";

export const dynamic = "force-dynamic";

export default async function EspaceVendeurAdminPage({ params }: { params: Promise<{ id: string }> }) {
  const { user } = await requireAdminPage();
  const { id } = await params;
  const svc = supabaseService();
  const bien = await bienCandidat(svc, id);
  if (!bien) notFound();
  // Mandat change ou termine depuis la derniere visite : liens coupes ici (B4).
  await controlerLiens(svc).catch(() => 0);
  const g = await chargerGestion(svc, bien.id);
  // null : lecture impossible, dite en haut de la page.
  const coupes = (await liensCoupes(svc).catch(() => null))?.filter((x) => x.bienId === bien.id) ?? null;
  await logSensitive({ actor: user.email, action: "view", detail: "espace_vendeur", target: "properties", id: bien.id });
  const t = await getTranslations({ locale: ADMIN_LOCALE, namespace: "admin_espace_vendeur" });
  const maintenant = new Date().toISOString();
  const actifs = g.acces.filter((a) => !a.revoque_le && a.expire_le > maintenant);
  const dernier = g.immotop[0];
  const age = dernier ? ecartJours(maintenant, dernier.releve_le) : null;
  return (
    <>
    <AidePage route="/admin/properties/[id]/espace-vendeur" />
    <div className="k-page">
      <header className="k-head">
        <div>
          <Retour parent={`/admin/properties/${bien.id}`} />
          <h1 className="k-h1">{t("titre")}</h1>
          <p className="k-sub">{[bien.reference, bien.titre, bien.ville].filter(Boolean).join(", ")}</p>
        </div>
      </header>
      {!g.sql67 ? <p className="k-band k-band-jaune"><TexteEntier texte={t("sql67")} /></p> : null}
      {g.illisible || coupes === null ? <p className="k-band k-band-orange" role="alert" data-illisible>{t("illisible")}</p> : null}
      {coupes?.map((c) => (
        <section key={c.id} className="k-band k-band-orange" role="alert" data-lien-coupe>
          <p style={{ margin: 0 }}><TexteEntier texte={t("alerte_coupe", { date: formatDateTime(c.coupe_le) })} /></p>
          <div className="ks-actions"><a href="#lien" className="k-btn">{t("preparer_nouveau")}</a><AlerteVue bien={bien.id} id={c.id} /></div>
        </section>
      ))}
      {g.demandes.length ? (
        <section className="k-section">
          <h2 className="k-h2">{t("demandes")}</h2>
          <ul className="ks-liste">{g.demandes.map((d) => <li key={d.id}><span><strong>{t(`action_${d.action}`)}</strong> <span className="k-note">{formatDateTime(d.confirmee_le)}</span></span><Traiter bien={bien.id} id={d.id} /></li>)}</ul>
        </section>
      ) : null}
      <section className="k-section">
        <h2 className="k-h2" id="lien">{t("lien")}</h2>
        <p className="k-sub">{t("lien_aide", { mois: MOIS_ACCES })}</p>
        {actifs.length ? (
          <ul className="ks-liste">
            {actifs.map((a) => (
              <li key={a.id}>
                <span className="ks-lien">
                  <strong>{a.contact ?? t("contact_inconnu")}</strong>
                  <span className="k-note">{t("valable", { date: dateCourte(a.expire_le) })}</span>
                  <span className="k-note">{a.dernier_acces_le ? t("ouvert_le", { date: formatDateTime(a.dernier_acces_le) }) : t("jamais_ouvert")}</span>
                </span>
                <Revoquer bien={bien.id} id={a.id} />
              </li>
            ))}
          </ul>
        ) : g.illisible ? null : <ListeVide cle="vendeur.liens" />}
        <CreerLien bien={bien.id} bienNom={[bien.reference, bien.titre, bien.ville].filter(Boolean).join(", ")} />
      </section>
      <section className="k-section">
        <h2 className="k-h2">{t("etape")}</h2>
        {/* Lecture ratee : pas de champ vide qui effacerait l'etape a l'enregistrement. */}
        {g.illisible ? null : <Etape bien={bien.id} texte={g.etape?.texte ?? ""} le={g.etape?.prevue_le ?? ""} />}
      </section>
      <section className="k-section">
        <h2 className="k-h2"><TexteEntier texte={t("immotop")} /></h2>
        <p className="k-sub">{dernier ? t("immotop_dernier", { vues: dernier.vues, date: dateCourte(dernier.releve_le) }) : g.illisible ? null : t("immotop_aucun")}</p>
        {age !== null && age >= 7 ? <p className="k-band k-band-jaune">{t("immotop_retard", { jours: age })}</p> : null}
        <Immotop bien={bien.id} aujourdhui={luxembourgIsoDate()} />
      </section>
      <section className="k-section">
        <h2 className="k-h2">{t("visites")}</h2>
        <p className="k-sub">{t("visites_aide")}</p>
        <AjoutVisite bien={bien.id} />
        {g.visites.length ? <ul className="ks-liste">{g.visites.map((v) => <li key={v.id}><strong>{formatDateTime(v.visite_le)}</strong><Visite key={`${v.statut}${v.avis_montre_le ?? ""}`} bien={bien.id} v={v} /></li>)}</ul> : g.illisible ? null : <ListeVide cle="vendeur.visites" />}
      </section>
    </div>
    </>
  );
}
