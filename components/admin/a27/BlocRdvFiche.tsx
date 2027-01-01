// Rendez-vous lies a une fiche (contact, bien, estimation, affaire), dans le
// nouvel admin seulement. Les prochains d'abord ; le reste se deplie.
import Link from "next/link";
import { useTranslations } from "next-intl";
import { TexteEntier } from "@/components/ui/NomPropre";
import type { GenreLien } from "@/lib/crm/rendez-vous";
import type { RendezVous } from "@/lib/crm/rendez-vous-donnees";
import { LigneRdv } from "./Agenda";
import { AideBloc } from "./AideBloc";

export type RdvDeFiche = { etat: "ok" | "sql94" | "lecture"; lignes: RendezVous[]; lien: { genre: GenreLien; valeur: string }; maintenant: string };

/** `surFeuille` : pose sur la feuille claire d'une ancienne fiche ; sinon, directement sur le fond du theme. */
export function BlocRdvFiche({ etat, lignes, lien, maintenant, surFeuille = true }: RdvDeFiche & { surFeuille?: boolean }) {
  const t = useTranslations("admin_2027");
  const aVenir = lignes.filter((r) => r.etat === "prevu" && Date.parse(r.fin) >= Date.parse(maintenant));
  const autres = lignes.filter((r) => !aVenir.includes(r)).reverse();
  return (
    <section className={surFeuille ? "a27-page a27-sur-feuille" : "a27-zone"} data-rendez-vous-fiche={etat}>
      <div className="a27-zone-nom"><h2 className="a27-h2"><TexteEntier texte={t("rdv_fiche")} /></h2><AideBloc nom={t("rdv_fiche")} texte={t("aide_rdv_fiche")} /></div>
      {etat !== "ok" ? <p className="a27-note" role="status"><TexteEntier texte={etat === "sql94" ? t("agenda_sql") : t("agenda_panne")} /></p> : (
        <>
          {aVenir.length ? <ul className="a27-rdvs">{aVenir.map((r) => <LigneRdv key={r.id} r={r} vue="jour" avecDate />)}</ul> : <p className="a27-note"><TexteEntier texte={t("rdv_fiche_vide")} /></p>}
          <p><Link href={`/admin/agenda?nouveau=1&${lien.genre}=${encodeURIComponent(lien.valeur)}#agenda-formulaire`} className="a27-btn"><TexteEntier texte={t("action_rendez_vous")} /></Link></p>
          {autres.length ? (
            <details className="a27-detail">
              <summary className="a27-lien"><span><TexteEntier texte={t("rdv_fiche_passes", { n: autres.length })} /></span></summary>
              <ul className="a27-rdvs">{autres.map((r) => <LigneRdv key={r.id} r={r} vue="jour" avecDate />)}</ul>
            </details>
          ) : null}
        </>
      )}
    </section>
  );
}
