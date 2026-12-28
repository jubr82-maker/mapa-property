// Fiche « Rendez-vous vendeur » (25 dec. 2026), pour un bien du site
// (?bien=) ou une estimation recue (?estimation=). Aucun nom a l'ecran :
// la page peut etre montree au vendeur.
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { Retour } from "@/app/admin/_k/Retour";
import { AidePage } from "@/components/admin/aide/AidePage";
import { ListeVide } from "@/components/admin/aide/ListeVide";
import { LectureImpossible } from "@/components/admin/LectureImpossible";
import { requireAdminPage } from "@/lib/admin/require-admin";
import { bienCandidat } from "@/lib/crm/croisements";
import { estUuid, type BienCandidat } from "@/lib/crm/contacts-outils";
import { chargerListeEnrichie } from "@/lib/crm/liste-enrichie";
import { DETAIL_MIN, ficheRendezVous, MOIS_ACTIF } from "@/lib/crm/rendez-vous-vendeur";
import { ADMIN_LOCALE } from "@/lib/datetime";
import { formatPrice } from "@/lib/format/numbers";
import { logSensitive } from "@/lib/security/journal";
import { supabaseService } from "@/lib/supabase-service";
import { TexteEntier } from "@/components/ui/NomPropre";

export const dynamic = "force-dynamic";

type Estimation = { id: string; inputs: Record<string, unknown> | null; client_output: { price_mid?: number } | null };

/** « panne » : la base n'a pas repondu, le bien existe peut-etre (IA89). */
async function bienDuSite(id: string): Promise<BienCandidat | null | "panne"> {
  if (!estUuid(id)) return null;
  const svc = supabaseService();
  const bien = await bienCandidat(svc, id);
  if (bien) return bien;
  // bienCandidat rend null pour une panne comme pour un bien absent.
  const { data, error } = await svc.from("properties").select("id").eq("id", id).maybeSingle();
  return error || data ? "panne" : null;
}

async function bienDeLEstimation(id: string): Promise<BienCandidat | null | "panne"> {
  if (!estUuid(id)) return null;
  const { data, error } = await supabaseService().from("estimation_requests").select("id,inputs,client_output").eq("id", id).limit(1);
  if (error) return "panne";
  const r = ((data ?? []) as Estimation[])[0];
  if (!r) return null;
  const i = r.inputs ?? {};
  const txt = (v: unknown) => (typeof v === "string" && v ? v : null);
  const chambres = Number(i.bedrooms);
  return { id: r.id, reference: null, titre: null, commune: txt(i.commune), ville: txt(i.locality) ?? txt(i.commune), prix: r.client_output?.price_mid ?? null, chambres: Number.isFinite(chambres) && chambres > 0 ? chambres : null, type_slug: txt(i.type), transaction: "sale", pays: "LU" };
}

export default async function RendezVousVendeurPage({ searchParams }: { searchParams: Promise<{ bien?: string; estimation?: string }> }) {
  const { user } = await requireAdminPage();
  const { bien: bienId, estimation } = await searchParams;
  const bien = bienId ? await bienDuSite(bienId) : estimation ? await bienDeLEstimation(estimation) : null;
  if (!bien) notFound();
  const liste = bien === "panne" ? null : await chargerListeEnrichie(supabaseService());
  // Bien ou contacts illisibles : jamais « aucun acquereur » devant un vendeur.
  if (bien === "panne" || !liste || liste.erreur) return <><AidePage route="/admin/rendez-vous-vendeur" /><LectureImpossible parent="/admin/vendeurs" /></>;
  const f = ficheRendezVous(liste, bien);
  await logSensitive({ actor: user.email, action: "list", detail: "rendez_vous_vendeur", target: "crm_contacts", count: f.total });
  const t = await getTranslations({ locale: ADMIN_LOCALE, namespace: "admin_rendez_vous" });
  const bloc = (titre: string, l: { cle: string; texte: string }[]) => (
    <section className="k-section">
      <h2 className="k-h2">{titre}</h2>
      {l.length ? <ul className="ks-liste">{l.map((x) => <li key={x.cle}>{x.texte}</li>)}</ul> : <p className="k-note">{t("trop_peu", { min: DETAIL_MIN })}</p>}
    </section>
  );
  return (
    <>
    <AidePage route="/admin/rendez-vous-vendeur" />
    <div className="k-page">
      <header className="k-head">
        <div>
          <Retour parent={bienId ? `/admin/properties/${bien.id}` : "/admin/vendeurs"} />
          <h1 className="k-h1"><TexteEntier texte={t("titre")} /></h1>
          <p className="k-sub">{[bien.reference ?? bien.titre, bien.ville ?? bien.commune].filter(Boolean).join(", ")}</p>
        </div>
      </header>
      <section className="k-section">
        <dl className="ks-chiffres"><div><dt className="k-lbl"><TexteEntier texte={t("total", { n: f.total })} /></dt><dd>{f.total}</dd></div></dl>
        <p className="k-sub">{t("definition", { mois: MOIS_ACTIF })}</p>
        {f.total > 0 && !f.detail ? <p className="k-band k-band-gris">{t("sans_detail", { min: DETAIL_MIN })}</p> : null}
      </section>
      {f.detail ? (
        <>
          {bloc(t("types"), f.detail.types.map((x) => ({ cle: x.cle, texte: t("ligne", { quoi: t(`type_${x.cle}`), n: x.n }) })))}
          {bloc(t("chambres"), f.detail.chambres.map((x) => ({ cle: x.cle, texte: t("ligne", { quoi: t("chambres_min", { n: Number(x.cle) }), n: x.n }) })))}
          {bloc(t("budgets"), f.detail.budgets.map((x) => ({ cle: String(x.max), texte: t("ligne", { quoi: t("budget_max", { prix: formatPrice(x.max, "fr") }), n: x.n }) })))}
        </>
      ) : null}
      {f.total === 0 ? <ListeVide cle="rendez_vous.acquereurs" /> : null}
    </div>
    </>
  );
}
