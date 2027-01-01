// Espace proprietaire dans le suivi d'un bien (janv. 2027) : lien prive et avis
// sur le prix. Rendu pur : les donnees viennent de la page, apres sa garde.
import { useTranslations } from "next-intl";
import { TexteEntier } from "@/components/ui/NomPropre";
import type { GestionProprietaire } from "@/lib/proprietaire/gestion";
import { AideBloc } from "./AideBloc";
import { AvisPrixProprietaire, LienProprietaire } from "./LienProprietaire";

export function BlocProprietaire({ bien, gestion: g, maintenant }: { bien: string; gestion: GestionProprietaire; maintenant: string }) {
  const t = useTranslations("admin_2027");
  const tete = (nom: string, texte: string) => <div className="a27-zone-nom"><h2 className="a27-h2">{nom}</h2><AideBloc nom={nom} texte={texte} /></div>;
  if (g.etat !== "ok") {
    return (
      <section id="proprietaire" className="a27-zone a27-ancre" data-bloc="proprietaire">
        {tete(t("proprio_titre"), t("aide_proprio"))}
        <div className="a27-bloc"><p className="a27-note" role="status"><TexteEntier texte={g.etat === "sql95" ? t("proprio_sql") : t("proprio_panne")} /></p></div>
      </section>
    );
  }
  const ouvert = !!g.lien && !g.lien.revoque_le && Date.parse(g.lien.expire_le) > Date.parse(maintenant);
  return (
    <>
      <section id="proprietaire" className="a27-zone a27-ancre" data-bloc="proprietaire">
        {tete(t("proprio_titre"), t("aide_proprio"))}
        <div className="a27-bloc"><LienProprietaire bien={bien} lien={g.lien} ouvert={ouvert} /></div>
      </section>
      <section id="avis-prix" className="a27-zone a27-ancre" data-bloc="avis-prix">
        {tete(t("proprio_avis_titre"), t("aide_proprio_avis"))}
        <div className="a27-bloc"><AvisPrixProprietaire key={JSON.stringify(g.avis)} bien={bien} avis={g.avis} /></div>
      </section>
    </>
  );
}
