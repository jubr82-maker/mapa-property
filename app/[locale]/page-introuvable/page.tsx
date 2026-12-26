// Serie 7 (26 dec. 2026) : mecanisme de la page 404 de la serie 6 retire.
// Cette adresse n'est plus servie : elle repond comme toute adresse inconnue
// (notFound()). Fichier garde (aucune suppression) ; la 404 sera refaite dans
// une mission separee. lib/page-introuvable.ts n'est plus utilise.
import { notFound } from "next/navigation";

export default function PageIntrouvableRetiree() {
  notFound();
}
