// Mesure d'audience, cote serveur (audit du 28 dec. 2026 : F16, B14, A17,
// J30) : ce qui a le droit d'entrer dans tracking_events. Le navigateur filtre
// deja, mais une page ouverte avant la correction, ou un appel direct, envoie
// encore tout. Regle : jamais un texte tape par le visiteur, jamais ses
// revenus, ni un e-mail, un numero ou un nom.
import { estPageAJeton } from "@/lib/consent/pages-a-jeton";
import { adresseMesuree, rechercheMesuree } from "@/lib/consent/mesure";
import { parseQuery } from "@/lib/search/parse-query";
import { placeParam } from "@/lib/search/url";
import { maskPii } from "@/lib/security/mask-pii";

type Donnees = Record<string, unknown>;

/** Reference d'un bien : gardee telle quelle (un slug Apimo a 8 chiffres, comme un telephone). */
const CLE_REFERENCE = /^(?:.*_)?(?:id|ref|slug)$/;
const REFERENCE = /^[A-Za-z0-9_-]{1,100}$/;
const DUREE_MAX = 60;

/** « /fr/biens?q=... » : chemin et filtres connus ; null si illisible ou page a jeton. */
export function pageMesuree(page: unknown): string | null {
  if (typeof page !== "string" || !page.startsWith("/")) return null;
  const [chemin, ...reste] = page.split("#")[0].split("?");
  if (estPageAJeton(chemin)) return null;
  return (chemin + rechercheMesuree(reste.join("?"))).slice(0, 500);
}

/** Page precedente : sans texte libre ; null si illisible ou page a jeton. */
export function origineMesuree(adresse: unknown): string | null {
  if (typeof adresse !== "string" || !adresse) return null;
  const a = adresseMesuree(adresse);
  return a && !estPageAJeton(new URL(a).pathname) ? a.slice(0, 500) : null;
}

/** Lieux reconnus dans le champ « Ville / quartier » ; tout le reste est oublie. */
function lieuxConnus(saisie: string): string | undefined {
  const noms = saisie.split(",").flatMap((s) => parseQuery(s).places.map(placeParam));
  return [...new Set(noms)].join(",") || undefined;
}

function valeur(cle: string, v: unknown): unknown {
  if (typeof v === "string") {
    if (CLE_REFERENCE.test(cle) && REFERENCE.test(v)) return v;
    if (cle === "pathname") return pageMesuree(v.split("?")[0]) ?? undefined;
    if (cle === "search") return rechercheMesuree(v);
    return maskPii(v);
  }
  if (Array.isArray(v)) return v.map((x) => valeur("", x));
  if (v !== null && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, valeur(k, x)]));
  return v;
}

/** Donnees d'un evenement, deja bornees en taille par l'appelant. */
export function donneesMesurees(type: string, donnees: Donnees): Donnees {
  if (type === "emprunt_simulate") {
    const duree = donnees.duration_years;
    return typeof duree === "number" && duree >= 1 && duree <= DUREE_MAX ? { duration_years: duree } : {};
  }
  const { city, ...reste } = donnees;
  const propre = valeur("", type === "search_query" ? reste : donnees) as Donnees;
  const lieux = type === "search_query" && typeof city === "string" ? lieuxConnus(city) : undefined;
  return lieux ? { ...propre, city: lieux } : propre;
}
