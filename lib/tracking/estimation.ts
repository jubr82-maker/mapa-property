"use client";

// Mesure des etapes de l'estimateur (25 dec. 2026), par le suivi existant
// (track : rien n'est envoye sans l'accord « Statistiques »). Seul le NOM de
// l'ecran part : jamais une reponse, une coordonnee ni un lieu. L'arrivee est
// comptee au premier ecran vu apres l'accord ; les ecrans vus avant l'accord
// ne sont jamais envoyes.
import { hasStatsConsent } from "@/lib/consent/store";
import { FORMULAIRE_ESTIMATION } from "@/lib/tracking/estimation-nom";
import { track } from "@/lib/tracking/track";

let arriveeEnvoyee = false;

export function mesurerEstimation(etape: string): void {
  if (!hasStatsConsent()) return;
  if (!arriveeEnvoyee) {
    arriveeEnvoyee = true;
    track("form_step_complete", { form: FORMULAIRE_ESTIMATION, etape: "arrivee" });
  }
  track("form_step_complete", { form: FORMULAIRE_ESTIMATION, etape });
}
