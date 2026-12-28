// Une publication (25 dec. 2026) : images, texte, date, validation, partage.
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { Retour } from "@/app/admin/_k/Retour";
import { AidePage } from "@/components/admin/aide/AidePage";
import { requireAdminPage } from "@/lib/admin/require-admin";
import { ADMIN_LOCALE } from "@/lib/datetime";
import { formatsDe, LANGUES, lienSuivi } from "@/lib/reseaux/catalogue";
import { adresseCourte } from "@/lib/reseaux/liens";
import { chargerPublication,contenuEffectif } from "@/lib/reseaux/publications";
import { supabaseService } from "@/lib/supabase-service";
import { Atelier } from "../_components/Atelier";
import { TexteEntier } from "@/components/ui/NomPropre";

export const dynamic = "force-dynamic";

export default async function PublicationPage({ params }: { params: Promise<{ cle: string }> }) {
  await requireAdminPage();
  const { cle } = await params;
  const { p, sql66, erreur } = await chargerPublication(supabaseService(), cle);
  if (!p) notFound();
  const t = await getTranslations({ locale: ADMIN_LOCALE, namespace: "admin_reseaux" });
  const langues = Object.fromEntries(LANGUES.map((l) => {
    const c = contenuEffectif(p, l);
    return [l, { legende: c.legende, sondage: c.sondage, slides: c.slides.map((s) => [s.titre, s.sous, s.note].filter(Boolean).join(". ")), lien: lienSuivi(p, l), court: adresseCourte(`${p.cle}-${l}`) }];
  })) as React.ComponentProps<typeof Atelier>["langues"];
  return (
    <>
    <AidePage route="/admin/reseaux/[cle]" />
    <div className="k-page">
      <header className="k-head">
        <div>
          <Retour parent="/admin/reseaux" />
          <h1 className="k-h1">{t("nom", { modele: t(`modele_${p.modele}`), lieu: t(`lieu_${p.lieu}`) })}</h1>
          <p className="k-sub">{t(`aide_${p.modele}`)}</p>
        </div>
      </header>
      {!sql66 ? <p className="k-band k-band-jaune"><TexteEntier texte={t("sql66")} /></p> : null}
      {erreur ? <p className="k-band k-band-jaune">{t("erreur_lecture")}</p> : null}
      <Atelier key={`${p.statut}|${JSON.stringify(p.textes)}`} cle={p.cle} statut={erreur ? "a_valider" : p.statut} prevue={p.prevue_le} formats={formatsDe(p.modele)} film={p.modele.startsWith("prix")} langues={langues} />
    </div>
    </>
  );
}
