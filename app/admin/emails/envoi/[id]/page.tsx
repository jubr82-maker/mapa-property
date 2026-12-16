// E-mails clients (16 dec. 2026) : un envoi. Apercu du premier e-mail reel,
// nombre de destinataires, nombre d'ecartes et leurs raisons, « M'envoyer
// un test », puis « Envoyer a N contacts » apres confirmation, un par un, a
// la cadence reglee, avec la progression ; reprise apres une interruption.
import Link from "next/link";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { requireAdminPage } from "@/lib/admin/require-admin";
import { dateCourte } from "@/lib/crm/contacts-outils";
import { sql60Present } from "@/lib/crm/liste-enrichie";
import { VUES_LISTE } from "@/lib/crm/liste-filtres";
import { apercuPremier, lireCadence, lireDestinataires, lireEnvoi } from "@/lib/email/campagnes";
import { modele, TEXTES_EMAIL } from "@/lib/email/modeles-clients";
import { supabaseService } from "@/lib/supabase-service";
import { EnvoiPilote } from "../../_components/EnvoiPilote";
import { PreparerForm } from "../../_components/PreparerForm";

export const dynamic = "force-dynamic";

export default async function EnvoiPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireAdminPage();
  const { id } = await params;
  const sp = await searchParams;
  const t = await getTranslations("admin_emails");
  const svc = supabaseService();
  if (!(await sql60Present(svc))) {
    return (
      <div className="k-page">
        <Link href="/admin/emails" className="k-retour"><span className="k-retour-fleche" aria-hidden="true">←</span>{t("retour")}</Link>
        <p className="k-band k-band-jaune">{t("etat_sql60")}</p>
      </div>
    );
  }
  const envoi = await lireEnvoi(svc, id);
  if (!envoi) notFound();
  const m = modele(envoi.modele);
  const [dest, cadence, premier] = await Promise.all([lireDestinataires(svc, id), lireCadence(svc), envoi.statut === "brouillon" || envoi.statut === "en_cours" ? apercuPremier(svc, envoi) : Promise.resolve(null)]);
  const compte = (etat: string) => dest.filter((d) => d.etat === etat).length;
  const raisons = new Map<string, number>();
  for (const d of dest) if (d.etat === "ecarte" && d.raison) raisons.set(d.raison, (raisons.get(d.raison) ?? 0) + 1);
  const refs = new Map<string, string>();
  const ids = [...new Set(dest.map((d) => d.contact_id))];
  for (let i = 0; i < ids.length; i += 200) {
    const { data } = await svc.from("crm_contacts").select("id,reference").in("id", ids.slice(i, i + 200));
    for (const r of (data as { id: string; reference: string }[] | null) ?? []) refs.set(r.id, r.reference);
  }
  const vue = typeof sp.vue === "string" && (VUES_LISTE as readonly string[]).includes(sp.vue) ? sp.vue : "tous";

  return (
    <div className="k-page">
      <Link href="/admin/emails" className="k-retour"><span className="k-retour-fleche" aria-hidden="true">←</span>{t("retour")}</Link>
      <header className="k-head">
        <div>
          <p className="k-lbl" style={{ marginBottom: 10 }}>{t(`origine.${envoi.origine}`)}</p>
          <h1 className="k-h1">{m?.nom ?? envoi.modele}</h1>
          <p className="k-sub">{t(`statut.${envoi.statut}`)} · {t("cree_le", { date: dateCourte(envoi.cree_le) })}</p>
        </div>
      </header>

      {envoi.statut === "brouillon" && dest.length === 0 ? (
        <section className="k-section">
          <h2 className="k-h2">{t("choisir_contacts")}</h2>
          <nav className="k-wrap" aria-label={t("liste_titre")}>
            {VUES_LISTE.map((v) => (
              <Link key={v} href={`/admin/emails/envoi/${id}?vue=${v}`} className={`k-chip ${vue === v ? "k-chip-on" : ""}`} aria-current={vue === v ? "page" : undefined}>{t(`vue.${v}`)}</Link>
            ))}
          </nav>
          <PreparerForm modeles={TEXTES_EMAIL.modeles.map((x) => ({ id: x.id, nom: x.nom, groupe: x.groupe }))} modeleInitial={envoi.modele} query={vue === "tous" ? "" : `vue=${vue}`} envoiId={id} desactive={false} modeleFixe />
        </section>
      ) : (
        <>
          <section className="k-section">
            <div className="ke-chiffres">
              <span className="ke-pastille ke-oui">{t("compte_a_envoyer", { n: compte("a_envoyer") })}</span>
              <span className="ke-pastille">{t("compte_envoyes", { n: compte("envoye") })}</span>
              <span className="ke-pastille ke-orange">{t("compte_ecartes", { n: compte("ecarte") })}</span>
              {compte("echec") ? <span className="ke-pastille ke-non">{t("compte_echecs", { n: compte("echec") })}</span> : null}
            </div>
            {raisons.size ? (
              <ul className="ke-raisons">
                {[...raisons].sort((a, b) => b[1] - a[1]).map(([r, n]) => (
                  <li key={r}>{t("raison_compte", { raison: t.has(`raison.${r}`) ? t(`raison.${r}`) : r, n })}</li>
                ))}
              </ul>
            ) : null}
          </section>
          <EnvoiPilote
            id={id}
            statut={envoi.statut}
            aEnvoyer={compte("a_envoyer")}
            envoyes={compte("envoye")}
            echecs={compte("echec")}
            testFait={!!envoi.test_le}
            cadence={cadence}
          />
          <section className="k-section">
            <h2 className="k-h2">{t("apercu_premier")}</h2>
            {premier ? (
              <>
                <p className="k-note">{t("apercu_premier_aide", { reference: premier.reference, langue: t(`langue.${premier.langue}`) })}</p>
                <p className="ke-objet">{premier.email.objet}</p>
                <iframe className="ke-apercu" title={t("apercu_premier")} srcDoc={premier.email.html} sandbox="" />
              </>
            ) : (
              <p className="k-note">{t("apercu_aucun")}</p>
            )}
          </section>
          <section className="k-section">
            <h2 className="k-h2">{t("destinataires")}</h2>
            <ul className="ke-liste">
              {dest.slice(0, 300).map((d) => {
                const ref = refs.get(d.contact_id);
                return (
                  <li key={d.id}>
                    {ref ? <Link href={`/admin/contacts/${ref}`} className="k-a">{ref}</Link> : <span>{t("contact_retire")}</span>}
                    <span>
                      <span className={`ke-pastille ${d.etat === "envoye" ? "ke-oui" : d.etat === "ecarte" ? "ke-orange" : d.etat === "echec" ? "ke-non" : ""}`}>{t(`etat.${d.etat}`)}</span>{" "}
                      {d.raison ? <span className="k-note">{t.has(`raison.${d.raison}`) ? t(`raison.${d.raison}`) : d.raison}</span> : null}
                      {d.envoye_le ? <span className="k-note"> {dateCourte(d.envoye_le)}</span> : null}
                      {d.choix ? <span className={`ke-pastille ${d.choix === "oui" ? "ke-oui" : "ke-non"}`}> {t(`choix.${d.choix}`)}</span> : null}
                    </span>
                  </li>
                );
              })}
            </ul>
            {dest.length > 300 ? <p className="k-note">{t("destinataires_plus", { n: dest.length - 300 })}</p> : null}
          </section>
        </>
      )}
    </div>
  );
}
