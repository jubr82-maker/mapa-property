// Prix annonces de l'Observatoire de l'Habitat (25 dec. 2026) : import a la
// main d'un fichier officiel (licence CC0). Sans effet sur le calcul.
import { getTranslations } from "next-intl/server";
import { AidePage } from "@/components/admin/aide/AidePage";
import { ListeVide } from "@/components/admin/aide/ListeVide";
import { requireAdminPage } from "@/lib/admin/require-admin";
import { Retour } from "@/app/admin/_k/Retour";
import { ADMIN_LOCALE } from "@/lib/datetime";
import { dateCourte } from "@/lib/crm/contacts-outils";
import { supabaseService } from "@/lib/supabase-service";
import { ImportPrix } from "./ImportPrix";
import { TexteEntier } from "@/components/ui/NomPropre";

export const dynamic = "force-dynamic";

export default async function PrixAnnoncesPage() {
  await requireAdminPage();
  const t = await getTranslations({ locale: ADMIN_LOCALE, namespace: "admin_prix_annonces" });
  const { data, error } = await supabaseService().from("observatoire_prix_annonces").select("type,periode,publie_le").order("publie_le", { ascending: false }).limit(1000);
  const imports = [...new Map(((data ?? []) as { type: string; periode: string; publie_le: string }[]).map((x) => [`${x.type}|${x.periode}`, x])).values()];
  return (
    <>
    <AidePage route="/admin/estimations/prix-annonces" />
    <div className="k-page">
      <header className="k-head">
        <div>
          <Retour parent="/admin/estimations" />
          <h1 className="k-h1">{t("titre")}</h1>
          <p className="k-sub">{t("intro")}</p>
        </div>
      </header>
      {error ? <p className="k-band k-band-jaune"><TexteEntier texte={t("erreur_sql65")} /></p> : null}
      <section className="k-section"><ImportPrix /></section>
      <section className="k-section">
        <h2 className="k-h2">{t("deja")}</h2>
        {imports.length ? <ul className="ks-liste">{imports.map((i) => <li key={`${i.type}${i.periode}`}><strong>{t(`type_${i.type}`)}, {i.periode}</strong><span className="k-note">{t("publie", { date: dateCourte(i.publie_le) })}</span></li>)}</ul> : error ? null : <ListeVide cle="estimations.prix_annonces" />}
        <p className="k-note">{t("source")}</p>
      </section>
    </div>
    </>
  );
}
