// Aide en haut de chaque page du back-office (28 dec. 2026) : a quoi sert la
// page, les etapes dans l'ordre, et a droite les questions d'un nouvel agent.
// Composant serveur : seuls les textes de la page affichee partent au
// navigateur. Textes : lib/admin/aide/pages/. Styles : app/admin/aide.css.
import { TexteEntier } from "@/components/ui/NomPropre";
import { AIDE } from "@/lib/admin/aide/libelles";
import { AIDE_PAR_ROUTE } from "@/lib/admin/aide/pages";
import { AideRepliable } from "./AideRepliable";
import { ColonneAide } from "./ColonneAide";

export function AidePage({ route }: { route: string }) {
  const aide = AIDE_PAR_ROUTE.get(route);
  if (!aide) return null;
  return (
    <section className="ka-aide" aria-label={AIDE.aQuoiSert} data-aide-page={route}>
      <AideRepliable but={<p className="ka-but"><strong>{AIDE.aQuoiSert}</strong> <TexteEntier texte={aide.but} /></p>}>
        <div className="ka-corps">
          <div className="ka-etapes">
            <p className="ka-titre">{AIDE.etapes}</p>
            <ol>
              {aide.etapes.map((e) => (
                <li key={e}><TexteEntier texte={e} /></li>
              ))}
            </ol>
          </div>
          <ColonneAide questions={aide.questions} />
        </div>
      </AideRepliable>
    </section>
  );
}
