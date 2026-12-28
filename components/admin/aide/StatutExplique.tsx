// Bouton « Que veut dire ce statut ? » (28 dec. 2026) : ce qu'il veut dire, ce
// qui le fait changer, le delai promis au client s'il y en a un.
//
//   <StatutExplique statut="reseaux.a_valider">{pastille}</StatutExplique>
//   <StatutExplique statut="leads.new" compact />   (cellule de tableau)
//
// Fenetre native (attribut popover) : au-dessus de tout, jamais coupee par un
// tableau qui defile, fermee par Echap ou un clic a cote, sans JavaScript.
// Un statut inconnu de lib/admin/aide/statuts/ n'affiche que ses enfants.
import { useId, type ReactNode } from "react";
import { TexteEntier } from "@/components/ui/NomPropre";
import { AIDE } from "@/lib/admin/aide/libelles";
import { STATUTS } from "@/lib/admin/aide/statuts";

export function StatutExplique({ statut, compact = false, children }: { statut: string; compact?: boolean; children?: ReactNode }) {
  const id = `statut-${useId().replace(/[^\w-]/g, "")}`;
  const s = STATUTS[statut];
  if (!s) return <>{children}</>;
  return (
    <span className="ka-statut" data-statut={statut}>
      {children}
      <button type="button" className={compact ? "ka-statut-bouton ka-statut-compact" : "ka-statut-bouton"} popoverTarget={id} aria-label={compact ? `${AIDE.statut} (${s.nom})` : undefined}>
        {compact ? "?" : AIDE.statut}
      </button>
      <span id={id} popover="auto" className="ka-statut-fenetre" role="dialog" aria-label={s.nom}>
        <strong className="ka-statut-nom">{s.nom}</strong>
        <span><b>{AIDE.statutVeutDire}</b> <TexteEntier texte={s.veutDire} /></span>
        <span><b>{AIDE.statutChange}</b> <TexteEntier texte={s.change} /></span>
        {s.delai ? <span><b>{AIDE.statutDelai}</b> <TexteEntier texte={s.delai} /></span> : null}
        <button type="button" className="ka-bouton" popoverTarget={id} popoverTargetAction="hide">{AIDE.fermer}</button>
      </span>
    </span>
  );
}
