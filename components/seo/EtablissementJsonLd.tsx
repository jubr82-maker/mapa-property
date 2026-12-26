"use client";

// Etablissement unique (#organization) publie par le layout sur toutes les
// pages, SAUF les mentions legales (serie 3, 26/12) : cette page publie le
// meme etablissement, complet, avec en plus TVA, RCS et autorisation
// (lib/legal/notice-jsonld.ts). Un seul bloc RealEstateAgent par page.
// Le bloc arrive deja serialise du serveur (lib/seo.ts, homepageGraph) :
// aucun numero legal ne passe par ce composant ni par le navigateur.
import { usePathname } from "next/navigation";

export const MENTIONS_LEGALES_PATH = /^\/(fr|en|de)\/legal\/mentions-legales\/?$/;

export function EtablissementJsonLd({ html }: { html: string }) {
  const pathname = usePathname() ?? "";
  if (MENTIONS_LEGALES_PATH.test(pathname)) return null;
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: html }} />;
}
