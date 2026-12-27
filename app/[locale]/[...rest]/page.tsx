import { notFound } from "next/navigation";

// Toute adresse inconnue sous une langue. 27 dec. 2026 : aucune valeur n'est
// connue d'avance et les autres sont refusees (dynamicParams), donc Next.js
// sert app/global-not-found.tsx : statut 404 et page complete dans le HTML,
// au lieu de la coquille vide produite par notFound(). Aucune entree de cache.
export const dynamicParams = false;

export function generateStaticParams() {
  return [];
}

export default function CatchAllNotFound() {
  notFound();
}
