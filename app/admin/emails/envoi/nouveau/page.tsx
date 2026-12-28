// E-mails clients (16 dec. 2026) : nouvel envoi. Un modele et une liste de
// contacts (une vue de la liste des contacts, avec ses filtres). La
// preparation se fait sur le serveur (filtres relus, regles d'envoi), puis
// l'envoi s'ouvre : apercu du premier e-mail reel, nombres, ecartes et raisons.
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { AidePage } from "@/components/admin/aide/AidePage";
import { TexteEntier } from "@/components/ui/NomPropre";
import { requireAdminPage } from "@/lib/admin/require-admin";
import { chargerListeEnrichie, sql60Present } from "@/lib/crm/liste-enrichie";
import { appliquer, lireFiltres, versQuery, VUES_LISTE } from "@/lib/crm/liste-filtres";
import { empreinteTelephone, normaliserTelephone } from "@/lib/conformite/chiffrement";
import { estModele, TEXTES_EMAIL } from "@/lib/email/modeles-clients";
import { supabaseService } from "@/lib/supabase-service";
import { PreparerForm } from "../../_components/PreparerForm";

export const dynamic = "force-dynamic";

export default async function NouvelEnvoiPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireAdminPage();
  const sp = await searchParams;
  const t = await getTranslations("admin_emails");
  const svc = supabaseService();
  const sql60 = await sql60Present(svc);
  const filtres = lireFiltres(sp);
  const modeleChoisi = typeof sp.modele === "string" && estModele(sp.modele) ? sp.modele : filtres.bien ? "selection" : "";
  const e = await chargerListeEnrichie(svc);
  const tel = filtres.q && /\d{4}/.test(filtres.q) && e.cle ? { telNormalise: normaliserTelephone(filtres.q), empreinteTel: empreinteTelephone(filtres.q), normaliser: (v: string | null) => normaliserTelephone(v) } : {};
  const n = appliquer(e.lignes, filtres, tel).length;
  const query = versQuery(filtres);
  const lienVue = (v: string) => `/admin/emails/envoi/nouveau?${new URLSearchParams({ ...(modeleChoisi ? { modele: modeleChoisi } : {}), ...Object.fromEntries(new URLSearchParams(versQuery({ ...filtres, vue: v as typeof filtres.vue }))) }).toString()}`;

  return (
    <>
    <AidePage route="/admin/emails/envoi/nouveau" />
    <div className="k-page">
      <Link href="/admin/emails" className="k-retour"><span className="k-retour-fleche" aria-hidden="true">←</span><span><TexteEntier texte={t("retour")} /></span></Link>
      <header className="k-head"><h1 className="k-h1">{t("nouvel_envoi")}</h1></header>
      {!sql60 ? <p className="k-band k-band-jaune"><TexteEntier texte={t("etat_sql60")} /></p> : null}
      <section className="k-section">
        <h2 className="k-h2">{t("liste_titre")}</h2>
        <nav className="k-wrap" aria-label={t("liste_titre")}>
          {VUES_LISTE.map((v) => (
            <Link key={v} href={lienVue(v)} className={`k-chip ${filtres.vue === v ? "k-chip-on" : ""}`} aria-current={filtres.vue === v ? "page" : undefined}>{t(`vue.${v}`)}</Link>
          ))}
        </nav>
        <p className="k-sub">{t("liste_resume", { n })}</p>
        <p className="k-note"><Link href={`/admin/contacts${query ? `?${query}` : ""}`} className="k-a">{t("liste_voir")}</Link></p>
      </section>
      <PreparerForm
        modeles={TEXTES_EMAIL.modeles.map((m) => ({ id: m.id, nom: m.nom, groupe: m.groupe }))}
        modeleInitial={modeleChoisi}
        query={query}
        envoiId={null}
        desactive={!sql60 || n === 0}
        listeVide={sql60 && n === 0}
      />
    </div>
    </>
  );
}
