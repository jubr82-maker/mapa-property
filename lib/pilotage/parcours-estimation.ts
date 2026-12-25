// Parcours de l'estimateur (25 dec. 2026) : personne ne vient, ou les gens
// abandonnent, et a quelle question ? Lit tracking_events (visiteurs ayant
// accepte les statistiques) et le nombre total de demandes recues.
import type { SupabaseClient } from "@supabase/supabase-js";
import { ALL_STEPS, type StepId } from "@/components/forms/estimate-questionnaire-logic";
import { FORMULAIRE_ESTIMATION } from "@/lib/tracking/estimation-nom";

export type LigneEtape = { etape: StepId; vues: number; arrets: number; taux: number };
export type Verdict = "trop_peu" | "abandon" | "bon";
export type Parcours = { disponible: boolean; arrivees: number; debuts: number; resultats: number; rendezVous: number; demandes: number | null; etapes: LigneEtape[]; pire: StepId | null; verdict: Verdict };

/** Sous ce nombre de visites mesurees, aucun taux n'est fiable. */
export const VISITES_MIN = 30;
/** Moins de la moitie des debuts qui arrivent au resultat : le parcours perd les gens. */
const REUSSITE_MIN = 0.5;

export function calculerParcours(evts: { session_id: string; etape: string; le: string }[], demandes: number | null): Omit<Parcours, "disponible"> {
  const sessions = new Map<string, { vues: Set<string>; derniere: string; le: string }>();
  for (const e of evts) {
    const s = sessions.get(e.session_id) ?? { vues: new Set<string>(), derniere: "", le: "" };
    s.vues.add(e.etape);
    if ((ALL_STEPS as readonly string[]).includes(e.etape) && e.le >= s.le) { s.derniere = e.etape; s.le = e.le; }
    sessions.set(e.session_id, s);
  }
  const l = [...sessions.values()];
  const compte = (f: (s: { vues: Set<string>; derniere: string }) => boolean) => l.filter(f).length;
  const etapes = ALL_STEPS.filter((x) => x !== "resultat").map((etape) => {
    const vues = compte((s) => s.vues.has(etape));
    const arrets = compte((s) => !s.vues.has("resultat") && s.derniere === etape);
    return { etape, vues, arrets, taux: vues ? arrets / vues : 0 };
  });
  const arrivees = l.length;
  // Debut : au moins une question depassee (un autre ecran que le premier).
  const debuts = compte((s) => ALL_STEPS.some((x) => x !== "type" && s.vues.has(x)));
  const resultats = compte((s) => s.vues.has("resultat"));
  const pire = etapes.reduce<LigneEtape | null>((a, b) => (b.arrets > (a?.arrets ?? 0) ? b : a), null)?.etape ?? null;
  const verdict: Verdict = arrivees < VISITES_MIN ? "trop_peu" : resultats / arrivees < REUSSITE_MIN ? "abandon" : "bon";
  return { arrivees, debuts, resultats, rendezVous: compte((s) => s.vues.has("rendez_vous")), demandes, etapes, pire, verdict };
}

export async function chargerParcours(svc: SupabaseClient, jours = 30, now = new Date()): Promise<Parcours> {
  const depuis = new Date(now.getTime() - jours * 86_400_000).toISOString();
  const evts: { session_id: string; etape: string; le: string }[] = [];
  let disponible = true;
  // Pages de 1 000 lignes (limite de l'API), 20 000 au plus.
  for (let p = 0; p < 20; p++) {
    const { data, error } = await svc.from("tracking_events").select("session_id,event_data,created_at").eq("event_type", "form_step_complete").gte("created_at", depuis).order("created_at", { ascending: true }).range(p * 1000, p * 1000 + 999);
    if (error) { disponible = false; break; }
    const l = (data ?? []) as { session_id: string; event_data: { form?: unknown; etape?: unknown } | null; created_at: string }[];
    for (const e of l) if (e.event_data?.form === FORMULAIRE_ESTIMATION && typeof e.event_data.etape === "string") evts.push({ session_id: e.session_id, etape: e.event_data.etape, le: e.created_at });
    if (l.length < 1000) break;
  }
  const { count, error } = await svc.from("estimation_requests").select("id", { count: "exact", head: true }).neq("status", "deleted").gte("created_at", depuis);
  return { disponible, ...calculerParcours(evts, error ? null : (count ?? 0)) };
}
