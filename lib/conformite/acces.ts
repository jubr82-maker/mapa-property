// Chantier 2A (dec. 2026) : controles d'acces propres a la conformite.
//
// 1. Alertes internes : seulement le responsable du controle et son
//    suppleant (adresses de conformite_reglages, modifiables par SQL
//    seulement). Le serveur lit la base avec la cle de service (hors RLS) :
//    ce controle est donc refait ici, en plus de la regle de la base.
// 2. Export des registres pour l'AED : triple verification avec ce qui
//    existe deja :
//      - session administrateur en double authentification (requireAdmin) ;
//      - code a 6 chiffres saisi recemment (methode « totp » du jeton,
//        moins de 10 minutes) ;
//      - Passkey (empreinte ou visage) utilisee pour ouvrir la session
//        (methode Passkey du jeton).
//    Les methodes et leurs dates sont lues dans le jeton signe par Supabase
//    (revendication « amr ») : elles ne peuvent pas etre fabriquees par le
//    navigateur.
import type { SupabaseClient } from "@supabase/supabase-js";
import { normalizeEmail } from "@/lib/admin/admin-emails";

export type Reglages = { responsable_email: string | null; suppleant_email: string | null };

/** L'adresse est-elle celle du responsable ou du suppleant ? */
export function estResponsableConformite(email: string | null | undefined, reglages: Reglages | null): boolean {
  if (!email || !reglages) return false;
  const e = normalizeEmail(email);
  return [reglages.responsable_email, reglages.suppleant_email].some((x) => typeof x === "string" && x.trim() !== "" && normalizeEmail(x) === e);
}

/** Lit les deux adresses ; absentes ou illisibles : personne n'est responsable. */
export async function chargerReglagesAcces(svc: SupabaseClient): Promise<Reglages | null> {
  return (await lireReglagesAcces(svc)).reglages;
}

/**
 * Meme lecture, qui dit en plus si elle a echoue : l'acces reste ferme, mais
 * l'ecran ne dit pas au responsable qu'il ne l'est pas (2 janv. 2027).
 */
export async function lireReglagesAcces(svc: SupabaseClient): Promise<{ reglages: Reglages | null; illisible: boolean }> {
  const { data, error } = await svc.from("conformite_reglages").select("responsable_email,suppleant_email").eq("id", 1).maybeSingle();
  // Panne : acces refuse, et la raison technique est notee (audit I173).
  if (error) console.error("[conformite/acces] reglages illisibles", { code: error.code });
  return { reglages: error || !data ? null : (data as Reglages), illisible: Boolean(error) };
}

// ---------------------------------------------------------------------------
// Triple verification (export AED)
// ---------------------------------------------------------------------------

export const DELAI_CODE_RECENT_MINUTES = 10;
/** Noms de methode du code a 6 chiffres dans le jeton Supabase. */
export const METHODES_CODE = ["totp", "mfa/totp"] as const;
/**
 * Noms de methode d'une Passkey dans le jeton Supabase. Le nom exact n'est
 * pas documente dans la version installee : les trois formes connues sont
 * acceptees (a confirmer sur une vraie session, voir le bilan).
 */
export const METHODES_PASSKEY = ["passkey", "webauthn", "mfa/webauthn"] as const;

export type RefusTriple = "session" | "code_ancien" | "code_absent" | "passkey_absente";

export type EntreeAmr = { method: string; timestamp: number };

function entrees(amr: unknown): EntreeAmr[] {
  if (!Array.isArray(amr)) return [];
  return amr
    .map((e) => (typeof e === "string" ? { method: e, timestamp: 0 } : e && typeof e === "object" ? { method: String((e as { method?: unknown }).method ?? ""), timestamp: Number((e as { timestamp?: unknown }).timestamp) || 0 } : null))
    .filter((e): e is EntreeAmr => !!e && !!e.method);
}

/** Decision pure, testee sans reseau. */
export function evaluerTripleAcces(input: { adminAal2: boolean; amr: unknown; maintenantMs?: number }): { ok: true } | { ok: false; refus: RefusTriple } {
  if (!input.adminAal2) return { ok: false, refus: "session" };
  const maintenant = input.maintenantMs ?? Date.now();
  const liste = entrees(input.amr);
  const codes = liste.filter((e) => (METHODES_CODE as readonly string[]).includes(e.method));
  if (!codes.length) return { ok: false, refus: "code_absent" };
  const plusRecent = Math.max(...codes.map((e) => e.timestamp)) * 1000;
  if (!plusRecent || maintenant - plusRecent > DELAI_CODE_RECENT_MINUTES * 60_000 || plusRecent - maintenant > 60_000) return { ok: false, refus: "code_ancien" };
  if (!liste.some((e) => (METHODES_PASSKEY as readonly string[]).includes(e.method))) return { ok: false, refus: "passkey_absente" };
  return { ok: true };
}

/** Lit les methodes du jeton de la session (valide par Supabase). */
export async function methodesSession(supabase: SupabaseClient): Promise<unknown> {
  const { data } = await supabase.auth.getClaims();
  return (data?.claims as { amr?: unknown } | undefined)?.amr ?? [];
}
