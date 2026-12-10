// Chantier 2B (dec. 2026) : nom affiche d'un administrateur enregistre par
// son adresse e-mail (charge_par, signale_par, journal d'acces).
// Seule source en base qui relie une adresse a un nom : conformite_reglages
// (responsable du controle et suppleant). Ailleurs, la partie avant le @.
// Aucune nouvelle table.
import type { SupabaseClient } from "@supabase/supabase-js";

/** Adresse e-mail en minuscules vers prenom affiche. */
export type Annuaire = Record<string, string>;

const prenom = (nom: string) => nom.trim().split(/\s+/)[0] ?? "";

/**
 * Nom court d'un administrateur : prenom connu dans l'annuaire, sinon la
 * partie avant le @, sinon la valeur telle quelle (deja un nom saisi).
 */
export function nomAdmin(qui: string | null | undefined, annuaire: Annuaire = {}): string {
  const v = (qui ?? "").trim();
  if (!v) return "";
  const connu = annuaire[v.toLowerCase()];
  if (connu) return connu;
  const at = v.indexOf("@");
  return at > 0 ? v.slice(0, at) : v;
}

/** Annuaire construit a partir d'une ligne de conformite_reglages. */
export function annuaireDepuis(r: Record<string, unknown> | null | undefined): Annuaire {
  const a: Annuaire = {};
  if (!r) return a;
  for (const [e, n] of [["responsable_email", "responsable_nom"], ["suppleant_email", "suppleant_nom"]] as const) {
    const email = typeof r[e] === "string" ? (r[e] as string).trim().toLowerCase() : "";
    const nom = typeof r[n] === "string" ? prenom(r[n] as string) : "";
    if (email && nom) a[email] = nom;
  }
  return a;
}

/** Lecture (cle de service, apres la garde admin) ; erreur ou table absente : annuaire vide. */
export async function chargerAnnuaire(svc: SupabaseClient): Promise<Annuaire> {
  try {
    const { data, error } = await svc.from("conformite_reglages").select("responsable_email,responsable_nom,suppleant_email,suppleant_nom").eq("id", 1).maybeSingle();
    if (error) return {};
    return annuaireDepuis(data as Record<string, unknown> | null);
  } catch {
    return {};
  }
}
