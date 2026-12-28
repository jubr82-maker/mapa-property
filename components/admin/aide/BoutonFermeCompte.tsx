// BoutonFerme des pages de connexion (28 dec. 2026) : memes proprietes, mais ne
// charge que les textes de fermes/compte.ts. Un visiteur sans compte ne recoit
// donc jamais les raisons internes du back-office. Controle : test-aide-bo.mts.
import type { ReactNode } from "react";
import { BoutonFermeVue } from "@/components/admin/aide/BoutonFermeVue";
import { FERMES_COMPTE } from "@/lib/admin/aide/fermes/compte";

export function BoutonFerme({ ferme = false, enCours = false, cle, children, className = "" }: { ferme?: boolean; enCours?: boolean; cle?: keyof typeof FERMES_COMPTE; children: ReactNode; className?: string }) {
  const texte = FERMES_COMPTE[enCours || !cle ? "commun.en_cours" : cle];
  return <BoutonFermeVue ferme={ferme} enCours={enCours} texte={texte} className={className}>{children}</BoutonFermeVue>;
}
