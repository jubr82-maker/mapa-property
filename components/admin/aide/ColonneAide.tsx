// Questions reelles d'un nouvel agent, repliables (28 dec. 2026). A droite des
// etapes sur grand ecran, dessous sur telephone. Sans etat : <details> natif.
import { TexteEntier } from "@/components/ui/NomPropre";
import { AIDE } from "@/lib/admin/aide/libelles";
import { LEXIQUE_PAR_CLE } from "@/lib/admin/aide/lexique";
import type { QuestionAide } from "@/lib/admin/aide/types";
import { LienAide } from "./LienAide";

export function ColonneAide({ questions }: { questions: readonly QuestionAide[] }) {
  return (
    <aside className="ka-questions" aria-label={AIDE.questions}>
      <p className="ka-titre">{AIDE.questions}</p>
      {questions.map((q) => {
        const mot = q.lexique ? LEXIQUE_PAR_CLE.get(q.lexique) : undefined;
        return (
          <details key={q.question} className="ka-question">
            {/* Un seul element autour du texte : summary est en flex, chaque morceau y serait ecarte des autres. */}
            <summary><span><TexteEntier texte={q.question} /></span></summary>
            <p><TexteEntier texte={q.reponse} /></p>
            {mot || q.lien ? (
              <p className="ka-liens">
                {mot ? <LienAide href={`/admin/lexique#${mot.cle}`} texte={AIDE.lexique(mot.mot)} /> : null}
                {q.lien ? <LienAide href={q.lien.href} texte={q.lien.texte} /> : null}
              </p>
            ) : null}
          </details>
        );
      })}
    </aside>
  );
}
