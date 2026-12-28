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
// Listes verifiees le 11/12/2026 sur les sites officiels (Documents exacts).
// Fichier sans import serveur.

/** Date des listes du GAFI (plenieres du 30 octobre 2026). */
export const PAYS_RISQUE_REFERENCE = "2026-10-30";
/** Version consolidee du reglement delegue (UE) 2016/1675 en vigueur. */
export const UE_PAYS_TIERS_REFERENCE = "2026-01-29";

/**
 * Date a partir de laquelle chaque liste est a relire (audit I171), affichee
 * dans les echeances de l'espace conformite. A avancer en meme temps que la
 * liste : GAFI, apres la publication suivante (fevrier, juin, octobre) ;
 * Union europeenne, quand la modification du 7 decembre 2026 peut etre entree
 * en vigueur, puis au moins deux fois par an.
 */
export const A_RELIRE_LE = { gafi: "2027-03-01", ue: "2027-01-31" } as const;

/** Listes a relire au jour donne (AAAA-MM-JJ). */
export function listesPaysARelire(jour: string): (keyof typeof A_RELIRE_LE)[] {
  return (["gafi", "ue"] as const).filter((l) => jour >= A_RELIRE_LE[l]);
}

// GAFI, appel a l'action (liste noire), 30 octobre 2026.
// Source : https://www.fatf-gafi.org/en/countries/black-and-grey-lists.html
// Coree du Nord, Iran, Myanmar.
export const GAFI_APPEL_ACTION: readonly string[] = ["KP", "IR", "MM"];

// GAFI, surveillance renforcee (liste grise), 30 octobre 2026.
// Source : https://www.fatf-gafi.org/en/publications/High-risk-and-other-monitored-jurisdictions/increased-monitoring-october-2026.html
// Angola, Bolivie, Bosnie-Herzegovine, Cameroun, Haiti, Irak, Kenya, Koweit,
// Laos, Liban, Nepal, Papouasie-Nouvelle-Guinee, Soudan du Sud, Syrie,
// Venezuela, Viet Nam, Iles Vierges britanniques, Yemen.
// Sortis le 30/10/2026 : Bulgarie, Cote d'Ivoire, Republique democratique
// du Congo, Monaco.
export const GAFI_SURVEILLANCE: readonly string[] = [
  "AO", "BO", "BA", "CM", "HT", "IQ", "KE", "KW", "LA", "LB", "NP", "PG", "SS", "SY", "VE", "VN", "VG", "YE",
];

// Union europeenne, pays tiers a haut risque EN VIGUEUR : reglement delegue
// (UE) 2016/1675, version consolidee du 29/01/2026.
// Source : https://finance.ec.europa.eu/financial-crime/anti-money-laundering-and-countering-financing-terrorism-international-level_en
// Afghanistan, Algerie, Angola, Bolivie, Iles Vierges britanniques, Cameroun,
// Cote d'Ivoire, Coree du Nord, Republique democratique du Congo, Haiti,
// Iran, Kenya, Laos, Liban, Monaco, Myanmar, Namibie, Nepal, Russie, Soudan
// du Sud, Syrie, Trinite-et-Tobago, Vanuatu, Venezuela, Viet Nam, Yemen.
// Modification adoptee le 7 decembre 2026, pas encore en vigueur : a
// surveiller (registre de veille), liste inchangee ici.
export const UE_PAYS_TIERS_HAUT_RISQUE: readonly string[] = [
  "AF", "DZ", "AO", "BO", "VG", "CM", "CI", "KP", "CD", "HT", "IR", "KE", "LA", "LB", "MC", "MM", "NA", "NP", "RU", "SS",
  "SY", "TT", "VU", "VE", "VN", "YE",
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
