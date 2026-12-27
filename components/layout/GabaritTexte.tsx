// Gabarit des pages de texte (27 dec. 2026) : conteneur large, sommaire a
// gauche et contenu a droite a partir de 1024 px, une colonne en dessous.
// Rendu serveur ; seul le sommaire est un composant client.
import type { ReactNode } from "react";
import { getTranslations } from "next-intl/server";
import { Sommaire } from "@/components/layout/Sommaire";
import type { Rubrique } from "@/lib/ui/sommaire";

/** Grille seule, titre du sommaire fourni par l'appelant (pages legales). */
export function GrilleTexte({ titre, rubriques, children }: { titre: string; rubriques: Rubrique[]; children: ReactNode }) {
  return (
    // Deux colonnes seulement si le sommaire est la : sans lui (moins de deux rubriques), le texte prend toute la largeur.
    <div className="grid grid-cols-1 gap-10 lg:has-[>[data-sommaire]]:grid-cols-[220px_minmax(0,1fr)] lg:gap-14 xl:has-[>[data-sommaire]]:grid-cols-[250px_minmax(0,1fr)] xl:gap-20" data-gabarit-texte>
      <Sommaire titre={titre} rubriques={rubriques} />
      <div className="min-w-0">{children}</div>
    </div>
  );
}

export async function GabaritTexte({ locale, rubriques, children }: { locale: string; rubriques: Rubrique[]; children: ReactNode }) {
  const t = await getTranslations({ locale, namespace: "gabarit" });
  return (
    <GrilleTexte titre={t("sommaire")} rubriques={rubriques}>
      {children}
    </GrilleTexte>
  );
}
