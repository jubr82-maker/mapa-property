// Champ « Ville » des recherches (audit B14) : la saisie passe dans l'adresse de
// la page, gardee par le navigateur et par les journaux du serveur. Un e-mail
// ou un numero de telephone n'est jamais un lieu : il n'y entre pas. Meme repere
// que lib/search/url.ts : q=?, « demande non comprise ».
const CHIFFRES_MAX = 5; // Code postal compris (« L-3450 », « 75016 »).

/** Pose la ville dans l'adresse et la rend, ou undefined si elle n'y entre pas. */
export function mettreVille(sp: URLSearchParams, saisie: string): string | undefined {
  const ville = saisie.trim();
  if (!ville) return undefined;
  // Par lieu : « 75016, 57000 » reste une liste de codes postaux.
  const lisible = ville.split(",").every((v) => !v.includes("@") && v.replace(/\D/g, "").length <= CHIFFRES_MAX);
  if (!lisible) {
    sp.set("q", "?");
    return undefined;
  }
  sp.set("city", ville);
  return ville;
}
