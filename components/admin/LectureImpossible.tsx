// Lecture en panne (audit du 28 dec. 2026, IA8, IA48, IA71, IA89) : une page
// de l'admin qui n'a pas pu lire la base le dit. Avant, elle s'affichait comme
// une page introuvable, une liste vide ou un formulaire vide.
// 2 janv. 2027 : avec `erreur`, la cause exacte (base injoignable, acces
// refuse) ; sans elle, seulement ce qui est sur : la lecture a echoue.
import { BlocErreur } from "@/components/admin/BlocErreur";
import { casDeLaBase } from "@/lib/admin/erreur-page";
import { Retour } from "@/app/admin/_k/Retour";

export function LectureImpossible({ parent, erreur }: { parent?: string; erreur?: unknown }) {
  return (
    <div className="space-y-4" data-lecture-impossible>
      {parent ? <Retour parent={parent} /> : null}
      <BlocErreur cas={erreur ? casDeLaBase(erreur) : "lecture"} />
    </div>
  );
}
