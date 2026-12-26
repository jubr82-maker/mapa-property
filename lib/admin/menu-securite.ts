// Voyant de securite du bas du menu (27 dec. 2026, corrige le meme jour).
// Serveur seulement, toujours appele apres la verification de la session
// admin (gabarit de l'admin, action de rafraichissement des pastilles).
//
// Sources :
//   - alertes : table securite_alertes, comme /admin/alertes-securite ;
//     « non traitee » = pas encore resolue (resolu_le vide). Requete de
//     comptage seulement, sans limite : toutes les alertes non resolues ;
//   - connexion precedente : table admin_connections, comme /admin/connexions ;
//     la connexion reussie du MEME compte qui precede la session en cours.
// Aucune adresse IP, aucun autre compte : seulement l'appareil et l'heure.
import { supabaseService } from "@/lib/supabase-service";
import type { ConnectionRow } from "@/lib/admin/connections";

export type ConnexionVue = { appareil: string | null; le: string };

export type EtatSecurite = {
  /** « inconnu » : table absente ou illisible, ni normal ni alerte. */
  etat: "ok" | "alerte" | "inconnu";
  alertes: number;
  precedente: ConnexionVue | null;
};

export const ETAT_SECURITE_VIDE: EtatSecurite = { etat: "inconnu", alertes: 0, precedente: null };

type LigneConnexion = Pick<ConnectionRow, "result" | "account" | "browser" | "system" | "created_at">;

const compteDe = (email: string | null | undefined) => (email ?? "").trim().toLowerCase();

/**
 * Debut de la session en cours, en millisecondes : le plus ancien moyen de
 * connexion de la session (mot de passe, code, Passkey), lu dans
 * getAuthenticatorAssuranceLevel().currentAuthenticationMethods.
 */
export function debutDeSession(methodes: readonly unknown[] | null | undefined): number | null {
  // Les entrees sans heure (simple nom de methode) sont ignorees.
  const t = (methodes ?? [])
    .map((m) => (m && typeof m === "object" ? Number((m as { timestamp?: unknown }).timestamp) : NaN))
    .filter((n) => Number.isFinite(n) && n > 0);
  return t.length ? Math.min(...t) * 1000 : null;
}

/**
 * Connexion precedente du compte : la plus recente connexion reussie de ce
 * compte faite avant le debut de la session en cours. Debut inconnu : la
 * plus recente est prise pour la session en cours, on garde la suivante.
 */
export function connexionPrecedente(rows: readonly LigneConnexion[], email: string | null | undefined, debutMs: number | null): ConnexionVue | null {
  const compte = compteDe(email);
  if (!compte) return null;
  const miennes = rows
    .filter((r) => r.result === "ok" && compteDe(r.account) === compte && Number.isFinite(Date.parse(r.created_at)))
    .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
  const r = debutMs === null ? miennes[1] : miennes.find((x) => Date.parse(x.created_at) < debutMs);
  if (!r) return null;
  return { appareil: [r.browser, r.system].filter(Boolean).join(", ") || null, le: r.created_at };
}

export function etatSecurite(a: { disponible: boolean; nonResolues: number }, precedente: ConnexionVue | null): EtatSecurite {
  const alertes = a.disponible ? Math.max(0, a.nonResolues) : 0;
  return { etat: !a.disponible ? "inconnu" : alertes > 0 ? "alerte" : "ok", alertes, precedente };
}

/** Nombre de toutes les alertes de securite non resolues (comptage seul, aucune ligne lue). */
export async function compterAlertesNonResolues(): Promise<{ disponible: boolean; nonResolues: number }> {
  try {
    const { count, error } = await supabaseService().from("securite_alertes").select("id", { count: "exact", head: true }).is("resolu_le", null);
    if (error) return { disponible: false, nonResolues: 0 };
    return { disponible: true, nonResolues: count ?? 0 };
  } catch {
    return { disponible: false, nonResolues: 0 };
  }
}

/** Connexions reussies de ce compte avant la session en cours (au plus deux lignes). */
async function lireConnexionsDuCompte(email: string, debutMs: number | null): Promise<LigneConnexion[]> {
  try {
    let q = supabaseService().from("admin_connections").select("created_at,result,account,browser,system").eq("account", email).eq("result", "ok");
    if (debutMs !== null) q = q.lt("created_at", new Date(debutMs).toISOString());
    const { data, error } = await q.order("created_at", { ascending: false }).limit(2);
    return error ? [] : ((data ?? []) as LigneConnexion[]);
  } catch {
    return [];
  }
}

export async function chargerEtatSecurite(qui: { email: string | null | undefined; debutMs: number | null }): Promise<EtatSecurite> {
  try {
    const compte = compteDe(qui.email);
    const [a, rows] = await Promise.all([compterAlertesNonResolues(), compte ? lireConnexionsDuCompte(compte, qui.debutMs) : Promise.resolve([])]);
    return etatSecurite(a, connexionPrecedente(rows, compte, qui.debutMs));
  } catch {
    return ETAT_SECURITE_VIDE;
  }
}

/** Nom affiche sur le bouton du compte : nom du profil, sinon l'adresse e-mail. */
export function nomDuCompte(user: { email?: string | null; user_metadata?: Record<string, unknown> | null } | null | undefined): string {
  const m = user?.user_metadata ?? {};
  for (const k of ["full_name", "name", "display_name"]) {
    const v = m[k];
    if (typeof v === "string" && v.trim()) return v.trim().slice(0, 80);
  }
  return (user?.email ?? "").trim();
}
