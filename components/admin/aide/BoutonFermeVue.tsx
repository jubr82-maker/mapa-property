// Dessin commun de BoutonFerme et de BoutonFermeCompte : le bouton, puis la
// raison juste en dessous. Aucun texte ici, ils arrivent tout prets.
import type { ReactNode } from "react";
import { TexteEntier } from "@/components/ui/NomPropre";
import { AIDE } from "@/lib/admin/aide/libelles";
import type { FermeAide } from "@/lib/admin/aide/types";

export function BoutonFermeVue({ ferme, enCours, texte, children, className }: { ferme: boolean; enCours: boolean; texte: FermeAide; children: ReactNode; className: string }) {
  return (
    <span className={`ka-ferme ${className}`.trim()}>
      {children}
      {ferme || enCours ? (
        <span className={enCours ? "ka-ferme-note ka-ferme-patience" : "ka-ferme-note"} role="note" data-bouton-ferme>
          <strong>{AIDE.ferme}</strong> <TexteEntier texte={texte.raison} /> <TexteEntier texte={texte.ouvrir} />
        </span>
      ) : null}
    </span>
  );
}
