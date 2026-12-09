// Avis relus, inscriptions vues (etape 1D, dec. 2026). Colonnes ajoutees par
// supabase/sql/48_etape1d.sql :
//   reviews.reviewed_at          date de relecture d'un avis (vide = jamais relu)
//   leads.seen_at                date de premiere consultation d'une inscription
//                                a la liste d'attente (type = 'waitlist')
//   arcova_waitlist.seen_at      idem pour la liste ARCOVA
// Ecriture apres la garde administrateur de l'appelant. Tant que le SQL 48
// n'est pas execute (colonne absente) : rien n'est ecrit, aucun message, la
// page fonctionne comme avant. Ne leve jamais d'exception.
import type { SupabaseClient } from "@supabase/supabase-js";

/** Colonne absente : avant le SQL 48 (Postgres 42703, PostgREST PGRST204). */
export function isMissingColumn(code: string | undefined | null): boolean {
  return code === "42703" || code === "PGRST204";
}

type Err = { code?: string } | null;

function report(scope: string, error: Err): boolean {
  if (!error) return true;
  if (!isMissingColumn(error.code)) console.error("[seen-marks]", scope, { code: error.code ?? null });
  return false;
}

/** Identifiants a marquer : textes ou nombres, sans doublon, bornes. */
function cleanIds(ids: readonly (string | number)[]): string[] {
  return [...new Set(ids.map((x) => String(x)).filter((x) => /^[A-Za-z0-9-]{1,64}$/.test(x)))];
}

const CHUNK = 100;

/**
 * Marque comme vues les lignes affichees (et seulement elles) encore jamais
 * vues : la date de premiere consultation n'est jamais remplacee.
 */
async function markSeen(svc: SupabaseClient, table: "leads" | "arcova_waitlist", ids: readonly (string | number)[], now: Date): Promise<number> {
  const list = cleanIds(ids);
  let marked = 0;
  for (let i = 0; i < list.length; i += CHUNK) {
    try {
      let q = svc.from(table).update({ seen_at: now.toISOString() }, { count: "exact" }).in("id", list.slice(i, i + CHUNK)).is("seen_at", null);
      if (table === "leads") q = q.eq("type", "waitlist");
      const { count, error } = await q;
      if (!report(table, error)) return marked;
      marked += count ?? 0;
    } catch {
      console.error("[seen-marks]", table);
      return marked;
    }
  }
  return marked;
}

/** Liste d'attente (table leads, type = 'waitlist') : lignes affichees vues. */
export function markWaitlistSeen(svc: SupabaseClient, ids: readonly (string | number)[], now = new Date()): Promise<number> {
  return markSeen(svc, "leads", ids, now);
}

/** ARCOVA (table arcova_waitlist) : lignes affichees vues. */
export function markArcovaSeen(svc: SupabaseClient, ids: readonly (string | number)[], now = new Date()): Promise<number> {
  return markSeen(svc, "arcova_waitlist", ids, now);
}

/**
 * Avis marques comme relus : un avis (id), ou tous les avis jamais relus
 * ("all"). Une date de relecture deja posee n'est jamais remplacee.
 * Resultat : "ok", "missing" (SQL 48 pas encore execute) ou "error".
 */
export async function markReviewsReviewed(client: SupabaseClient, target: string | "all", now = new Date()): Promise<"ok" | "missing" | "error"> {
  try {
    let q = client.from("reviews").update({ reviewed_at: now.toISOString() }).is("reviewed_at", null);
    if (target !== "all") q = q.eq("id", target);
    const { error } = await q;
    if (!error) return "ok";
    report("reviews", error);
    return isMissingColumn(error.code) ? "missing" : "error";
  } catch {
    console.error("[seen-marks] reviews");
    return "error";
  }
}

/**
 * Avis jamais relus (identifiants), lus a part de la liste des avis pour que
 * la page fonctionne comme avant tant que la colonne n'existe pas : null si
 * le SQL 48 n'est pas encore execute ou en cas d'erreur (aucun bouton).
 */
export async function loadUnreviewedIds(client: SupabaseClient): Promise<Set<string> | null> {
  try {
    const { data, error } = await client.from("reviews").select("id").is("reviewed_at", null).limit(5000);
    if (error) {
      report("reviews", error);
      return null;
    }
    return new Set(((data ?? []) as { id: string | number }[]).map((r) => String(r.id)));
  } catch {
    console.error("[seen-marks] reviews");
    return null;
  }
}
