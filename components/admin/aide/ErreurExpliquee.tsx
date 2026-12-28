// Message d'erreur (28 dec. 2026) : ce qui s'est passe et quoi faire. Se pose
// sous (ou a la place de) un message trop court. Sans etat.
import { TexteEntier } from "@/components/ui/NomPropre";
import { AIDE } from "@/lib/admin/aide/libelles";
import { ERREURS, type CleErreur } from "@/lib/admin/aide/erreurs";

/** `suite` : le message existant dit deja ce qui s'est passe, n'ajouter que « Quoi faire ». */
export function ErreurExpliquee({ cle, suite = false }: { cle: CleErreur; suite?: boolean }) {
  const e = ERREURS[cle];
  return (
    <span className="ka-erreur" data-erreur={cle}>
      {suite ? null : <span><strong>{AIDE.passe}</strong> <TexteEntier texte={e.passe} /></span>}
      <span><strong>{AIDE.faire}</strong> <TexteEntier texte={e.faire} /></span>
    </span>
  );
}
