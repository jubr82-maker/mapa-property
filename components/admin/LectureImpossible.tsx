// Lecture en panne (audit du 28 dec. 2026, IA8, IA48, IA71, IA89) : une page
// de l'admin dont la base ne repond pas le dit. Avant, elle s'affichait comme
// une page introuvable, une liste vide ou un formulaire vide.
import { ErreurExpliquee } from "@/components/admin/aide/ErreurExpliquee";
import type { CleErreur } from "@/lib/admin/aide/erreurs";
import { Retour } from "@/app/admin/_k/Retour";

export function LectureImpossible({ parent, cle = "commun.page" }: { parent?: string; cle?: CleErreur }) {
  return (
    <div className="space-y-4" data-lecture-impossible>
      {parent ? <Retour parent={parent} /> : null}
      <p role="alert" className="rounded-2xl border border-ink/15 bg-bg-soft p-5 text-sm text-ink">
        <ErreurExpliquee cle={cle} />
      </p>
    </div>
  );
}
