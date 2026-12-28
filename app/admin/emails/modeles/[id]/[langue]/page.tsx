// E-mails clients (16 dec. 2026) : un modele dans une langue. Objet et
// paragraphes modifiables, retour en un clic a la version validee, apercu
// exact (donnees inventees, visiblement fausses).
import Link from "next/link";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { AidePage } from "@/components/admin/aide/AidePage";
import { TexteEntier } from "@/components/ui/NomPropre";
import { requireAdminPage } from "@/lib/admin/require-admin";
import { sql60Present } from "@/lib/crm/liste-enrichie";
import { apercuFictif } from "@/lib/email/apercu-fictif";
import { texteDeVersion } from "@/lib/email/campagnes";
import { estLangueEmail, LANGUES_EMAIL, modele, texteValide } from "@/lib/email/modeles-clients";
import { outlookActif } from "@/lib/email/outlook";
import { GENRES_PAR_MODELE } from "@/lib/email/publipostage";
import { getLuxembourgPlaces } from "@/lib/estimation/coverage";
import { supabaseService } from "@/lib/supabase-service";
import { EditeurModele } from "../../../_components/EditeurModele";
import { ModeleOutlook } from "../../../_components/ModeleOutlook";

export const dynamic = "force-dynamic";

/** Biens publies, pour choisir ceux du modele « selection ». */
async function biensPublies(svc: ReturnType<typeof supabaseService>): Promise<{ id: string; titre: string }[] | null> {
  const { data, error } = await svc.from("properties").select("id,reference,title_fr").eq("is_published", true).order("created_at", { ascending: false }).limit(60);
  if (error) return null;
  return ((data as { id: string; reference: string | null; title_fr: string | null }[] | null) ?? []).map((b) => ({ id: String(b.id), titre: [b.title_fr, b.reference].filter(Boolean).join(", ") }));
}

export default async function ModelePage({ params }: { params: Promise<{ id: string; langue: string }> }) {
  await requireAdminPage();
  const { id, langue } = await params;
  const m = modele(id);
  if (!m || !estLangueEmail(langue)) notFound();
  const t = await getTranslations("admin_emails");
  const svc = supabaseService();
  const sql60 = await sql60Present(svc);
  // Deux versions cote a cote (24 dec. 2026) : « Personnel » et « General ».
  const general = sql60 ? await texteDeVersion(svc, id, langue, "general") : { texte: texteValide(id, langue), modifie: false };
  const personnel = sql60 ? await texteDeVersion(svc, id, langue, "personnel") : { texte: texteValide(id, langue, "personnel"), modifie: false };
  const sql61 = !(await svc.from("email_modeles_textes_personnel").select("modele").limit(1)).error;
  const apercuDe = (x: { objet: string; paragraphes: string[] } | null) => {
    const a = x ? apercuFictif(id, langue, x) : null;
    return a?.ok ? { objet: a.email.objet, html: a.email.html } : null;
  };
  // « Preparer dans Outlook » (27 dec. 2026).
  const communes = [...new Set(getLuxembourgPlaces().map((p) => p.commune))].sort((a, b) => a.localeCompare(b, "fr"));
  const biens = id === "selection" ? await biensPublies(svc) : null;
  // Panne de lecture : jamais l'editeur avec un autre texte que celui de Julien.
  const illisible = "illisible" in general || "illisible" in personnel;
  const biensIllisibles = id === "selection" && !biens;

  return (
    <>
    <AidePage route="/admin/emails/modeles/[id]/[langue]" />
    <div className="k-page">
      <Link href="/admin/emails" className="k-retour"><span className="k-retour-fleche" aria-hidden="true">←</span><span><TexteEntier texte={t("retour")} /></span></Link>
      <header className="k-head">
        <div>
          <p className="k-lbl" style={{ marginBottom: 10 }}>{m.groupe}</p>
          <h1 className="k-h1">{m.nom}</h1>
          <p className="k-sub">{m.quand} · {m.public}</p>
        </div>
      </header>
      {!sql60 ? <p className="k-band k-band-jaune"><TexteEntier texte={t("etat_sql60")} /></p> : null}
      {m.note ? <p className="k-note">{m.note}</p> : null}
      <nav className="ke-langues" aria-label={t("langues")}>
        {LANGUES_EMAIL.map((l) => (
          <Link key={l} href={`/admin/emails/modeles/${id}/${l}`} className={`ke-langue ${l === langue ? "k-chip-on" : ""}`} aria-current={l === langue ? "page" : undefined}>
            {t(`langue.${l}`)}
          </Link>
        ))}
      </nav>
      {sql60 && !sql61 ? <p className="k-band k-band-jaune">{t("etat_sql61")}</p> : null}
      {illisible || biensIllisibles ? <p className="k-error" role="alert">{t("lecture_impossible")}</p> : null}
      {illisible ? null : <div className="ke-versions">
        <EditeurModele
          key={`personnel-${langue}`}
          id={id}
          langue={langue}
          version="personnel"
          initial={personnel.texte}
          general={general.texte!}
          modifie={personnel.modifie}
          valideExiste={!!texteValide(id, langue, "personnel")}
          desactive={!sql60 || !sql61}
          apercu={apercuDe(personnel.texte)}
        />
        <EditeurModele
          key={`general-${langue}`}
          id={id}
          langue={langue}
          version="general"
          initial={general.texte}
          general={general.texte!}
          modifie={general.modifie}
          valideExiste
          desactive={!sql60}
          apercu={apercuDe(general.texte)}
        />
      </div>}
      {illisible || biensIllisibles ? null : <div className="kn-page">
        <ModeleOutlook
          key={`${id}-${langue}`}
          id={id}
          langue={langue}
          actif={outlookActif()}
          communes={communes}
          avecRole={(GENRES_PAR_MODELE[id] ?? []).includes("affaire_action")}
          biens={biens}
        />
      </div>}
    </div>
    </>
  );
}
