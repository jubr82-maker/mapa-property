// Liste vide (28 dec. 2026) : est-ce normal, d'ou viendront les elements, et
// l'action utile. Sans etat. Textes : lib/admin/aide/vides/.
import Link from "next/link";
import { TexteEntier } from "@/components/ui/NomPropre";
import { VIDES, type CleVide } from "@/lib/admin/aide/vides";
import type { VideAide } from "@/lib/admin/aide/types";

export function ListeVide({ cle }: { cle: CleVide }) {
  const v: VideAide = VIDES[cle];
  return (
    <div className="ka-vide" data-liste-vide={cle}>
      <p className="ka-vide-titre"><TexteEntier texte={v.titre} /></p>
      <p><TexteEntier texte={v.normal} /> <TexteEntier texte={v.origine} /></p>
      {v.action ? <Link className="ka-lien" href={v.action.href}><TexteEntier texte={v.action.texte} /></Link> : null}
    </div>
  );
}
