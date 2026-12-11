// Contact complet (dec. 2026) : pays a haut risque, pour le controle
// automatique d'un contact (nationalites, pays de residence, pays de la
// banque). Trois listes, codes ISO 3166-1 alpha-2 :
//   - GAFI, appel a l'action (« liste noire ») ;
//   - GAFI, juridictions sous surveillance renforcee (« liste grise ») ;
//   - Union europeenne, pays tiers a haut risque (reglement delegue (UE)
//     2016/1675 et ses modifications).
// A RELIRE a chaque publication du GAFI (fevrier, juin, octobre) et de la
// Commission : les liens officiels sont dans lib/conformite/ecrans/espace.ts
// (LIENS_OFFICIELS : gafi_haut_risque, gafi_surveillance, ce_pays_tiers).
// La date de reference ci-dessous s'affiche a cote du resultat.
// Fichier sans import serveur.

export const PAYS_RISQUE_REFERENCE = "2025-10";

export const GAFI_APPEL_ACTION: readonly string[] = ["KP", "IR", "MM"];

export const GAFI_SURVEILLANCE: readonly string[] = [
  "DZ", "AO", "BO", "BG", "CM", "CI", "CD", "HT", "KE", "LA", "LB", "MC", "NA", "NP", "SS", "SY", "VE", "VN", "VG", "YE",
];

export const UE_PAYS_TIERS_HAUT_RISQUE: readonly string[] = [
  "AF", "DZ", "AO", "BO", "BF", "CM", "CD", "CI", "HT", "IR", "KE", "KP", "LA", "LB", "MC", "MZ", "MM", "NA", "NP", "NG",
  "RU", "ZA", "SS", "SY", "TZ", "TT", "VU", "VE", "VN", "VG", "YE",
];

export type ListePaysRisque = "gafi_appel_action" | "gafi_surveillance" | "ue_haut_risque";

/** Listes ou figure le pays (vide : aucun risque particulier). */
export function listesDuPays(code: string | null | undefined): ListePaysRisque[] {
  const c = String(code ?? "").toUpperCase();
  if (!c) return [];
  const out: ListePaysRisque[] = [];
  if (GAFI_APPEL_ACTION.includes(c)) out.push("gafi_appel_action");
  if (GAFI_SURVEILLANCE.includes(c)) out.push("gafi_surveillance");
  if (UE_PAYS_TIERS_HAUT_RISQUE.includes(c)) out.push("ue_haut_risque");
  return out;
}
