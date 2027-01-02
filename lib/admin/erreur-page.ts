// Page de l'admin qui ne s'affiche pas (2 janv. 2027) : pourquoi, en vrai.
// Avant, toute erreur disait « la base n'a pas repondu a temps », meme une
// erreur du code. Module pur, lu par le serveur et par le navigateur.
//
// En production, Next.js ne transmet au navigateur que le code court de
// l'erreur (digest), jamais son texte. Une erreur dont la cause est connue porte
// donc son propre code (ErreurPage), que l'ecran d'erreur reconnait.

/**
 * base : injoignable, ou delai vraiment depasse. droits : acces refuse.
 * lecture : la base a rendu une autre erreur. connexion : l'appareil n'a pas
 * joint le site. site : tout le reste.
 */
export const CAS_ERREUR = ["base", "droits", "lecture", "connexion", "site"] as const;
export type CasErreur = (typeof CAS_ERREUR)[number];

const PREFIXE = "MAPA_";
type Connu = Exclude<CasErreur, "connexion" | "site">;

/** Erreur dont la cause est connue : son code la designe, sans aucun detail. */
export class ErreurPage extends Error {
  readonly digest: string;
  constructor(cas: Connu, message: string) {
    super(message);
    this.digest = PREFIXE + cas;
  }
}

/** Cause d'une erreur rendue par la base (Supabase) ou par le reseau du serveur. */
export function casDeLaBase(e: unknown): Connu {
  const o = (e ?? {}) as { code?: unknown; status?: unknown; name?: unknown; message?: unknown };
  const code = String(o.code ?? "");
  const statut = Number(o.status);
  const texte = `${String(o.name ?? "")} ${String(o.message ?? "")}`;
  // 42501 : regle d'acces. PGRST301 a 303 : session refusee par la base.
  if (code === "42501" || /^PGRST30[1-3]$/.test(code) || statut === 401 || statut === 403 || /permission denied|row-level security|^Error forbidden$/i.test(texte)) return "droits";
  // 57014 : delai depasse. 08 et 53 : connexion perdue, base saturee. PGRST000 a 003 : base injoignable.
  if (/^(57014|57P0[1-3]|08\w{3}|53\w{3}|PGRST00[0-3])$/.test(code) || (statut >= 502 && statut <= 504) || /fetch failed|ECONNRE|ETIMEDOUT|ENOTFOUND|EAI_AGAIN|AbortError|TimeoutError|timed? ?out/i.test(texte)) return "base";
  return "lecture";
}

/** Cas a montrer pour une erreur arrivee jusqu'a l'ecran d'erreur du navigateur. */
export function casDeLEcran(e: { digest?: string; name?: string; message?: string }): CasErreur {
  const connu = CAS_ERREUR.find((c) => e.digest === PREFIXE + c);
  if (connu) return connu;
  if (e.digest) return "site";
  // Sans code : erreur nee dans le navigateur. « Failed to fetch », « Load failed » (Safari) : reseau coupe.
  return e.name === "TypeError" && /^(Failed to fetch|Load failed|NetworkError)/.test(e.message ?? "") ? "connexion" : "site";
}

/** Code court de Next.js, montre seulement pour une erreur du site ; rien d'autre qu'un code ne passe. */
export function codeDeLEcran(digest: string | undefined): string | null {
  return digest && /^[\w@-]{1,40}$/.test(digest) ? digest : null;
}
