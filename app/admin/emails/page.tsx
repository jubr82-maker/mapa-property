// E-mails clients (16 dec. 2026) : modeles, envois et brouillons des fetes.
// Garde admin, lecture avec la cle de service. Les 17 modeles valides
// (lib/email/modeles-emails.json), groupes comme la maquette ; une adresse
// par modele et par langue. Sans le SQL 60 : « Mise a jour de la base a
// faire », sans erreur.
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { AidePage } from "@/components/admin/aide/AidePage";
import { ListeVide } from "@/components/admin/aide/ListeVide";
import { StatutExplique } from "@/components/admin/aide/StatutExplique";
import { requireAdminPage } from "@/lib/admin/require-admin";
import { dateCourte } from "@/lib/crm/contacts-outils";
import { biensPubliesAvecContacts } from "@/lib/crm/croisements";
import { sql60Present } from "@/lib/crm/liste-enrichie";
import { lireCadence, lireTextesModifies, listerEnvois, preparerFetes } from "@/lib/email/campagnes";
import { GROUPES_EMAIL, LANGUES_EMAIL, modele, TEXTES_EMAIL } from "@/lib/email/modeles-clients";
import { reprendreRefus } from "@/lib/email/refus";
import { supabaseService } from "@/lib/supabase-service";
import { TexteEntier } from "@/components/ui/NomPropre";
import { CadenceForm } from "./_components/CadenceForm";

export const dynamic = "force-dynamic";

export default async function EmailsPage() {
  await requireAdminPage();
  const svc = supabaseService();
  const t = await getTranslations("admin_emails");
  const ts = await getTranslations("admin_signature");
  const sql60 = await sql60Present(svc);
  // Refus pas encore notes sur les fiches (panne au moment de la desinscription) : refaits ici (F7).
  if (sql60) await reprendreRefus(svc);
  const [fetes, envois, textes, cadence] = sql60
    ? await Promise.all([preparerFetes(svc), listerEnvois(svc), lireTextesModifies(svc), lireCadence(svc)])
    : [{ brouillons: [] }, { envois: [] }, { textes: new Map() }, 20];
  // Statuts presents dans la liste des envois : chacun est explique une fois.
  const statutsEnvoi = [...new Set(envois.envois.map((e) => e.statut))];
  // Biens publies depuis 24 h dont des contacts correspondent (references et nombres).
  const publies = await biensPubliesAvecContacts(svc).catch(() => ({ detail: null, erreur: true }));

  return (
    <>
    <AidePage route="/admin/emails" />
    <div className="k-page">
      <header className="k-head">
        <div>
          <p className="k-lbl" style={{ marginBottom: 10 }}>{t("fil")}</p>
          <h1 className="k-h1 k-h1-xl"><TexteEntier texte={t("titre")} /></h1>
        </div>
        <div className="k-wrap-lg">
          <Link href="/admin/emails/envoi/nouveau" className="k-btn" style={{ fontWeight: 500 }}>{t("nouvel_envoi")}</Link>
        </div>
      </header>
      {!sql60 ? <p className="k-band k-band-jaune"><TexteEntier texte={t("etat_sql60")} /></p> : null}

      {publies.erreur || ("illisible" in envois && envois.illisible) || ("illisible" in fetes && fetes.illisible) ? <p className="k-error" role="alert">{t("lecture_impossible")}</p> : null}
      {publies.detail?.length ? (
        <section className="k-section">
          <h2 className="k-h2">{t("biens_publies_titre")}</h2>
          <ul className="ke-liste">
            {publies.detail.map((b) => (
              <li key={b.id}>
                <span><strong>{b.reference ?? b.id.slice(0, 8)}</strong> <span className="k-note">{t("biens_publies_ligne", { n: b.n })}</span></span>
                <Link href={`/admin/properties/${b.id}#contacts-compatibles`} className="k-btn k-btn-sm">{t("proposer_contacts")}</Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {fetes.brouillons.length ? (
        <section className="k-section">
          <h2 className="k-h2">{t("fetes_titre")}</h2>
          <p className="k-sub">{t("fetes_aide")}</p>
          <ul className="ke-liste">
            {fetes.brouillons.map((b) => (
              <li key={b.id}>
                <span><strong>{modele(b.modele)?.nom ?? b.modele}</strong> <span className="k-note">{t("prepare_le", { date: dateCourte(b.cree_le) })}</span></span>
                <Link href={`/admin/emails/envoi/${b.id}`} className="k-btn k-btn-sm">{t("ouvrir_brouillon")}</Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section className="k-section">
        <h2 className="k-h2">{t("modeles_titre")}</h2>
        <p className="k-sub">{t("modeles_aide")}</p>
        {GROUPES_EMAIL.map((g) => (
          <div key={g} className="ke-groupe">
            <h3 className="k-h3">{g}</h3>
            <div className="ke-cartes">
              {TEXTES_EMAIL.modeles.filter((m) => m.groupe === g).map((m) => (
                <article key={m.id} className="ke-carte">
                  <h3>{m.nom}</h3>
                  <p className="ke-quand">{m.quand}</p>
                  <div className="ke-langues">
                    {LANGUES_EMAIL.map((l) => (
                      <Link key={l} href={`/admin/emails/modeles/${m.id}/${l}`} className="ke-langue" aria-label={t("modifier_langue", { modele: m.nom, langue: t(`langue.${l}`) })}>
                        {l.toUpperCase()}
                        {textes.textes.has(`${m.id}:${l}`) ? <span className="ke-modifie">{t("modifie")}</span> : null}
                      </Link>
                    ))}
                  </div>
                </article>
              ))}
            </div>
          </div>
        ))}
      </section>

      <section className="k-section">
        <h2 className="k-h2">{t("envois_titre")}</h2>
        {statutsEnvoi.length ? (
          <div className="k-wrap" data-legende-statuts>
            {statutsEnvoi.map((s) => <StatutExplique key={s} statut={`emails_envoi.${s}`} compact><span className="k-note">{t(`statut.${s}`)}</span></StatutExplique>)}
          </div>
        ) : null}
        {envois.envois.length ? (
          <ul className="ke-liste">
            {envois.envois.map((e) => (
              <li key={e.id}>
                <span>
                  <strong>{modele(e.modele)?.nom ?? e.modele}</strong>{" "}
                  <span className={`ke-pastille ${e.statut === "termine" ? "ke-oui" : e.statut === "annule" ? "ke-non" : e.statut === "en_cours" ? "ke-orange" : ""}`}>{t(`statut.${e.statut}`)}</span>{" "}
                  <span className="k-note">{e.comptes ? t("envoi_resume", { date: dateCourte(e.cree_le), envoyes: e.comptes.envoye, restants: e.comptes.a_envoyer, ecartes: e.comptes.ecarte }) : t("envoi_resume_illisible", { date: dateCourte(e.cree_le) })}</span>
                </span>
                <Link href={`/admin/emails/envoi/${e.id}`} className="k-btn k-btn-sm">{t("ouvrir_envoi")}</Link>
              </li>
            ))}
          </ul>
        ) : (
          <ListeVide cle="emails.envois" />
        )}
      </section>

      <section className="k-section">
        <h2 className="k-h2">{t("reglages_titre")}</h2>
        <CadenceForm initiale={cadence} desactive={!sql60} />
        <p className="k-note"><TexteEntier texte={t("cadence_note")} /></p>
        <p style={{ marginTop: 16 }}><Link href="/admin/emails/signature" className="k-btn k-btn-ghost"><span><TexteEntier texte={ts("voir")} /></span></Link></p>
      </section>
    </div>
    </>
  );
}
