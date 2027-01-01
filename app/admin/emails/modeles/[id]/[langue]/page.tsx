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
import { ficheDePour, lirePour, preparerReponse, type Pour } from "@/lib/admin2027/reponses";
import { DOCUMENTS_CLIENT, estDocumentClient } from "@/lib/email/documents-client";
import { estLangueEmail, estVersionEmail, LANGUES_EMAIL, modele, texteValide, type LangueEmail, type VersionEmail } from "@/lib/email/modeles-clients";
import { outlookActif } from "@/lib/email/outlook";
import { GENRES_PAR_MODELE } from "@/lib/email/publipostage";
import { getLuxembourgPlaces } from "@/lib/estimation/coverage";
import { logSensitive } from "@/lib/security/journal";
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

const COMMUNES = () => [...new Set(getLuxembourgPlaces().map((p) => p.commune))].sort((a, b) => a.localeCompare(b, "fr"));
/** Documents a demander, pour le modele « piece-manquante » seulement. */
async function documents(id: string) {
  if (!(GENRES_PAR_MODELE[id] ?? []).includes("document")) return null;
  const tl = await getTranslations("admin_listes");
  return DOCUMENTS_CLIENT.map((code) => ({ code, nom: tl(`types_piece.${code}`) }));
}

/**
 * Ecran ouvert depuis une carte du Briefing : la personne et le texte sont
 * deja la, pour elle seule. Les textes du modele ne sont pas modifiables ici.
 */
async function EcranPrepare({ id, langue, pour, piece, version, acteur }: { id: string; langue: LangueEmail; pour: Pour; piece: string | null; version: VersionEmail; acteur: string | undefined }) {
  const t = await getTranslations("admin_outlook");
  const te = await getTranslations("admin_emails");
  const m = modele(id)!;
  const r = await preparerReponse(supabaseService(), id, pour, piece, langue);
  if (r.ok) await logSensitive({ actor: acteur, action: "view", target: { lead: "leads", estimation: "estimation_requests", offmarket: "offmarket_requests", contact: "crm_contacts" }[pour.source], id: pour.id });
  const s = r.ok ? r.valeur.saisie : null;
  const suite = new URLSearchParams({ pour: `${pour.source}:${pour.id}`, ...(piece ? { piece } : {}), version });
  return (
      <div className="k-page">
        <Link href="/admin" className="k-retour"><span className="k-retour-fleche" aria-hidden="true">←</span><span><TexteEntier texte={t("retour_briefing")} /></span></Link>
        <header className="k-head">
          <div>
            <h1 className="k-h1">{m.nom}</h1>
            <p className="k-sub">{m.quand}</p>
          </div>
        </header>
        <nav className="ke-langues" aria-label={te("langues")}>
          {LANGUES_EMAIL.map((l) => (
            <Link key={l} href={`/admin/emails/modeles/${id}/${l}?${suite}`} className={`ke-langue ${l === langue ? "k-chip-on" : ""}`} aria-current={l === langue ? "page" : undefined}>{te(`langue.${l}`)}</Link>
          ))}
        </nav>
        <p className="kn-rang">
          <Link href={ficheDePour(pour)} className="k-retour">{t("fiche_ouvrir")}</Link>
          <Link href={`/admin/emails/modeles/${id}/${langue}`} className="k-retour">{t("modele_ouvrir")}</Link>
        </p>
        {r.ok && s ? (
          <div className="kn-page">
            <ModeleOutlook
              key={`${id}-${langue}-${suite}`}
              id={id}
              langue={langue}
              actif={outlookActif()}
              communes={COMMUNES()}
              avecRole={false}
              biens={null}
              pieces={await documents(id)}
              prepare={{ champs: { email: s.email, civilite: s.civilite, prenom: s.prenom, nom: s.nom, type: s.type, commune: s.commune }, piece: s.piece, version, textes: r.valeur.textes }}
            />
          </div>
        ) : (
          <p className="k-error" role="alert"><TexteEntier texte={t(`prepare_${r.ok ? "illisible" : r.manque}`)} /></p>
        )}
      </div>
  );
}

export default async function ModelePage({ params, searchParams }: { params: Promise<{ id: string; langue: string }>; searchParams?: Promise<{ pour?: string | string[]; piece?: string | string[]; version?: string | string[] }> }) {
  const admin = await requireAdminPage();
  const { id, langue } = await params;
  const m = modele(id);
  if (!m || !estLangueEmail(langue)) notFound();
  const demande = (await searchParams) ?? {};
  const pour = lirePour(demande.pour);
  if (pour) {
    return (
      <>
        <AidePage route="/admin/emails/modeles/[id]/[langue]" />
        <EcranPrepare id={id} langue={langue} pour={pour} piece={estDocumentClient(demande.piece) ? demande.piece : null} version={estVersionEmail(demande.version) ? demande.version : "general"} acteur={admin.user.email} />
      </>
    );
  }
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
  const communes = COMMUNES();
  const pieces = await documents(id);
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
          pieces={pieces}
        />
      </div>}
    </div>
    </>
  );
}
