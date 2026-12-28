// Questions reelles d'un nouvel agent, repliables (28 dec. 2026). A droite des
// etapes sur grand ecran, dessous sur telephone. Sans etat : <details> natif.
import Link from "next/link";
import { TexteEntier } from "@/components/ui/NomPropre";
import { AIDE } from "@/lib/admin/aide/libelles";
import { LEXIQUE_PAR_CLE } from "@/lib/admin/aide/lexique";
import type { QuestionAide } from "@/lib/admin/aide/types";

export function ColonneAide({ questions }: { questions: readonly QuestionAide[] }) {
  return (
    <aside className="ka-questions" aria-label={AIDE.questions}>
      <p className="ka-titre">{AIDE.questions}</p>
      {questions.map((q) => {
        const mot = q.lexique ? LEXIQUE_PAR_CLE.get(q.lexique) : undefined;
        return (
          <details key={q.question} className="ka-question">
            <summary><TexteEntier texte={q.question} /></summary>
            <p><TexteEntier texte={q.reponse} /></p>
            {mot || q.lien ? (
              <p className="ka-liens">
                {mot ? <Link className="ka-lien" href={`/admin/lexique#${mot.cle}`}><TexteEntier texte={AIDE.lexique(mot.mot)} /></Link> : null}
                {q.lien ? <Link className="ka-lien" href={q.lien.href}><TexteEntier texte={q.lien.texte} /></Link> : null}
              </p>
            ) : null}
          </details>
        );
      })}
    </aside>
  );
}
