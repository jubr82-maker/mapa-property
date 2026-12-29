// Texte avec passages en gras (**ainsi**), voir lib/faq/gras.ts.
import { morceauxGras } from "@/lib/faq/gras";
import { TexteEntier } from "./NomPropre";

export function TexteGras({ texte }: { texte: string }) {
  return (
    <>
      {morceauxGras(texte).map((m, i) =>
        m.gras ? (
          <strong key={i} className="font-semibold text-ink">
            <TexteEntier texte={m.texte} />
          </strong>
        ) : (
          <TexteEntier key={i} texte={m.texte} />
        ),
      )}
    </>
  );
}
