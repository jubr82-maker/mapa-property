// Un bouton desactive n'est jamais muet (28 dec. 2026) : juste en dessous,
// « Ferme pour l'instant : » + la raison + comment l'ouvrir.
//
//   <BoutonFerme ferme={!valide} cle="reseaux.partager" enCours={envoi}>
//     <button disabled={!valide || envoi}>Partager</button>
//   </BoutonFerme>
//
// `ferme` : la condition metier ; `enCours` : une action est partie (raison
// commune). Quand la raison depend des donnees (liste de pieces manquantes),
// passer `raison` et `ouvrir` au lieu de `cle`.
// Sans etat : page serveur ou composant client. Controle : test-aide-bo.mts.
import type { ReactNode } from "react";
import { TexteEntier } from "@/components/ui/NomPropre";
import { AIDE } from "@/lib/admin/aide/libelles";
import { FERMES, type CleFerme } from "@/lib/admin/aide/fermes";

type Texte = { cle: CleFerme; raison?: undefined; ouvrir?: undefined } | { cle?: undefined; raison: string; ouvrir: string } | { cle?: undefined; raison?: undefined; ouvrir?: undefined; ferme?: false };

export function BoutonFerme({ ferme = false, enCours = false, children, className = "", ...texte }: { ferme?: boolean; enCours?: boolean; children: ReactNode; className?: string } & Texte) {
  const { raison, ouvrir } = enCours || (!texte.cle && !texte.raison) ? FERMES["commun.en_cours"] : texte.cle ? FERMES[texte.cle] : { raison: texte.raison!, ouvrir: texte.ouvrir! };
  return (
    <span className={`ka-ferme ${className}`.trim()}>
      {children}
      {ferme || enCours ? (
        <span className={enCours ? "ka-ferme-note ka-ferme-patience" : "ka-ferme-note"} role="note" data-bouton-ferme>
          <strong>{AIDE.ferme}</strong> <TexteEntier texte={raison} /> <TexteEntier texte={ouvrir} />
        </span>
      ) : null}
    </span>
  );
}
