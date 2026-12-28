// Lien de l'aide (correctifs du 28 dec. 2026). TexteEntier rend plusieurs
// morceaux ; poses directement dans un lien en flex, les espaces entre eux
// disparaissaient (« Rendez-vousvendeur »). Un seul element entoure le texte :
// tout lien de l'aide passe par ici (controle : scripts/test-aide-bo.mts).
import Link from "next/link";
import { TexteEntier } from "@/components/ui/NomPropre";

export function LienAide({ href, texte }: { href: string; texte: string }) {
  return (
    <Link className="ka-lien" href={href}>
      <span><TexteEntier texte={texte} /></span>
    </Link>
  );
}
