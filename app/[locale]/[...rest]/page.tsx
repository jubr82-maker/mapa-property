import { notFound } from "next/navigation";

// Toute adresse inconnue sous une langue (oct. 2026) : page 404 utile de la
// langue (app/[locale]/not-found.tsx), avec le menu et le pied de page.
// Serie 6 (26 dec. 2026) : proxy.ts repond lui-meme 404 avec la page
// introuvable en HTML complet (lib/page-introuvable.ts). Cette page ne sert
// plus que de filet, si la page preparee n'a pas pu etre lue : statut 404,
// mais page introuvable affichee seulement apres le chargement du JavaScript.
export default function CatchAllNotFound() {
  notFound();
}
