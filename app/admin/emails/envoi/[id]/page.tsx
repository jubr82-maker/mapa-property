// E-mails clients (16 dec. 2026) : un envoi. Apercu du premier e-mail reel,
// nombre de destinataires, nombre d'ecartes et leurs raisons, « M'envoyer
// un test », puis « Envoyer a N contacts » apres confirmation, un par un, a
// la cadence reglee, avec la progression ; reprise apres une interruption.
// 24 dec. 2026 : liste des destinataires avec les vrais noms et e-mails
// (ecran de l'administrateur connecte), recherche, filtres, marquage
// « client » des ecartes « pas d'accord et pas client », version de
// l'e-mail (Personnel ou General) contact par contact.
import Link from "next/link";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { AidePage } from "@/components/admin/aide/AidePage";
import { ListeVide } from "@/components/admin/aide/ListeVide";
import { StatutExplique } from "@/components/admin/aide/StatutExplique";
import { TexteEntier } from "@/components/ui/NomPropre";
import { requireAdminPage } from "@/lib/admin/require-admin";
import { dateCourte } from "@/lib/crm/contacts-outils";
import { chargerListeEnrichie, sql60Present } from "@/lib/crm/liste-enrichie";
import { VUES_LISTE } from "@/lib/crm/liste-filtres";
import { apercuPremier, lireCadence, lireDestinataires, lireEnvoi, texteDeVersion } from "@/lib/email/campagnes";
import { aTrancher, lignesDestinataires } from "@/lib/email/destinataires-vue";
import { LANGUES_EMAIL, modele, TEXTES_EMAIL, type LangueEmail } from "@/lib/email/modeles-clients";
import { logSensitive } from "@/lib/security/journal";
import { supabaseService } from "@/lib/supabase-service";
import { EnvoiPilote } from "../../_components/EnvoiPilote";
import { ListeDestinataires } from "../../_components/ListeDestinataires";
import { PreparerForm } from "../../_components/PreparerForm";

export const dynamic = "force-dynamic";

export default async function EnvoiPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { user } = await requireAdminPage();
  const { id } = await params;
  const sp = await searchParams;
  const t = await getTranslations("admin_emails");
  const svc = supabaseService();
  if (!(await sql60Present(svc))) {
    return (
      <>
      <AidePage route="/admin/emails/envoi/[id]" />
      <div className="k-page">
        <Link href="/admin/emails" className="k-retour"><span className="k-retour-fleche" aria-hidden="true">←</span><span><TexteEntier texte={t("retour")} /></span></Link>
        <p className="k-band k-band-jaune"><TexteEntier texte={t("etat_sql60")} /></p>
      </div>
      </>
    );
  }
  const envoi = await lireEnvoi(svc, id);
  if (!envoi) notFound();
  const m = modele(envoi.modele);
  const lus = await lireDestinataires(svc, id);
  const dest = lus ?? [];
  // Noms et adresses ouverts plus bas (liste, premier e-mail) : une ligne au journal d'abord, avec leur nombre (C21).
  if (dest.length) await logSensitive({ actor: user.email, action: "list", detail: "email_envoi", target: "crm_contacts", id, count: dest.length });
  const [cadence, premier] = await Promise.all([lireCadence(svc), dest.length && (envoi.statut === "brouillon" || envoi.statut === "en_cours") ? apercuPremier(svc, envoi) : Promise.resolve(null)]);
  const compte = (etat: string) => dest.filter((d) => d.etat === etat).length;
  const raisons = new Map<string, number>();
  for (const d of dest) if (d.etat === "ecarte" && d.raison) raisons.set(d.raison, (raisons.get(d.raison) ?? 0) + 1);
  // Vrais noms et e-mails pour l'administrateur connecte (dechiffres en memoire, jamais journalises).
  const e = dest.length ? await chargerListeEnrichie(svc) : null;
  const personnel = new Set<LangueEmail>();
  for (const l of LANGUES_EMAIL) if ((await texteDeVersion(svc, envoi.modele, l, "personnel")).texte) personnel.add(l);
  const lignes = e ? lignesDestinataires(e, dest, personnel) : [];
  const dates: Record<string, string> = {};
  for (const l of lignes) for (const d of [l.envoye_le, l.premier_contact_le]) if (d && !dates[d]) dates[d] = dateCourte(d);
  const vue = typeof sp.vue === "string" && (VUES_LISTE as readonly string[]).includes(sp.vue) ? sp.vue : "tous";

  return (
    <>
    <AidePage route="/admin/emails/envoi/[id]" />
    <div className="k-page">
      <Link href="/admin/emails" className="k-retour"><span className="k-retour-fleche" aria-hidden="true">←</span><span><TexteEntier texte={t("retour")} /></span></Link>
      <header className="k-head">
        <div>
          <p className="k-lbl" style={{ marginBottom: 10 }}>{t(`origine.${envoi.origine}`)}</p>
          <h1 className="k-h1">{m?.nom ?? envoi.modele}</h1>
          <p className="k-sub"><StatutExplique statut={`emails_envoi.${envoi.statut}`}>{t(`statut.${envoi.statut}`)}</StatutExplique> · {t("cree_le", { date: dateCourte(envoi.cree_le) })}</p>
        </div>
      </header>

      {!lus ? <p className="k-error" role="alert">{t("lecture_impossible")}</p> : envoi.statut === "brouillon" && dest.length === 0 ? (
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
            echecs={dest.filter((d) => d.etat === "echec" && !aTrancher(d)).length}
            testFait={!!envoi.test_le}
            cadence={cadence}
          />
          <section className="k-section">
            <h2 className="k-h2"><TexteEntier texte={t("apercu_premier")} /></h2>
            {premier ? (
              <>
                <p className="k-note">{t("apercu_premier_aide", { reference: premier.reference, langue: t(`langue.${premier.langue}`) })} {t("apercu_version", { version: t(`version.${premier.version}`) })}</p>
                <p className="ke-objet">{premier.email.objet}</p>
                <iframe className="ke-apercu" title={t("apercu_premier")} srcDoc={premier.email.html} sandbox="" />
              </>
            ) : (
              <ListeVide cle="emails.apercu" />
            )}
          </section>
<ListeDestinataires envoiId={id} lignes={lignes} modifiable={envoi.statut === "brouillon" || envoi.statut === "en_cours"} sql61={!!e?.sql61} dates={dates} />
        </>
      )}
    </div>
    </>
  );
}
