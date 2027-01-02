// Croisements biens et contacts (16 dec. 2026). Serveur seulement, TOUJOURS
// appele apres une garde administrateur. Meme regle que la fiche contact
// (lib/crm/biens-proximite.ts et scoreBien) : 8 km au plus d'un lieu
// cherche (ou dans la commune cherchee), score de 50 % et plus.
//   - contacts compatibles avec un bien (score, distance, accord) ;
//   - biens publies depuis 24 h dont des contacts correspondent (admin et
//     rapport du jour : references et nombres seulement) ;
//   - avant-premiere de 24 h : Julien choisit, rien n'est automatique (le
//     bien n'est jamais publie tout seul).
// Aucune donnee ne part vers une IA : ce fichier n'importe ni
// lib/claude/client.ts ni lib/conformite/versia.ts.
import type { SupabaseClient } from "@supabase/supabase-js";
import { lieuCherche, situerBien, verdictLieu } from "@/lib/crm/biens-proximite";
import { criteresDe } from "@/lib/crm/contacts";
import { estUuid, scoreBien, sqlAbsent, type BienCandidat } from "@/lib/crm/contacts-outils";
import { chargerListeEnrichie, type ListeEnrichie } from "@/lib/crm/liste-enrichie";
import type { LigneListe } from "@/lib/crm/liste-filtres";
import type { EtatAccord } from "@/lib/email/regles-envoi";

type Brut = Record<string, unknown>;
const txt = (v: unknown): string | null => (typeof v === "string" && v !== "" ? v : null);
const nb = (v: unknown): number | null => (v === null || v === undefined || v === "" || !Number.isFinite(Number(v)) ? null : Number(v));

export const SCORE_MIN = 50;

export type ContactCompatible = { reference: string; nom: string | null; prenom: string | null; langue: string; score: number; distance_km: number | null; accord: EtatAccord };

/** Un bien du site comme candidat (publie ou non : l'avant-premiere porte sur un bien pas encore publie). */
export async function bienCandidat(svc: SupabaseClient, bienId: string): Promise<BienCandidat | null> {
  if (!estUuid(bienId)) return null;
  // La commune est rangee dans listing_data, pas dans une colonne.
  for (const cols of ["id,reference,title_fr,city,city_commune:listing_data->facts->>city_commune,country,price,bedrooms,property_type,transaction", "id,reference,title_fr,city,country,price,bedrooms,property_type,transaction"]) {
    const { data, error } = await svc.from("properties").select(cols).eq("id", bienId).maybeSingle();
    if (error && /column/i.test(error.message ?? "")) continue;
    if (error || !data) return null;
    const r = data as unknown as Brut;
    return { id: String(r.id), reference: txt(r.reference), titre: txt(r.title_fr), commune: txt(r.city_commune), ville: txt(r.city), prix: nb(r.price), chambres: nb(r.bedrooms), type_slug: txt(r.property_type), transaction: txt(r.transaction), pays: txt(r.country) };
  }
  return null;
}

/** Contacts dont la recherche correspond a ce bien, du meilleur score au moins bon. */
export function contactsCompatibles(e: ListeEnrichie, bien: BienCandidat): ContactCompatible[] {
  const situe = situerBien(bien);
  const out: ContactCompatible[] = [];
  for (const l of e.lignes) {
    if (l.anonymise || l.a_anonymiser) continue;
    const c = e.contacts.get(l.id);
    if (!c) continue;
    const s = scoreBien(criteresDe(c), bien);
    if (!s || s.score < SCORE_MIN) continue;
    const v = verdictLieu(c.communes.map(lieuCherche), situe, { memePays: true });
    if (!v.retenu) continue;
    out.push({ reference: l.reference, nom: l.nom, prenom: l.prenom, langue: l.langue, score: s.score, distance_km: v.distance_km, accord: l.accord });
  }
  return out.sort((a, b) => b.score - a.score || (a.distance_km ?? Infinity) - (b.distance_km ?? Infinity));
}

/** Lignes de la liste compatibles avec ce bien (pour preparer l'e-mail « selection »). */
export function lignesCompatibles(e: ListeEnrichie, bien: BienCandidat): LigneListe[] {
  const refs = new Set(contactsCompatibles(e, bien).map((x) => x.reference));
  return e.lignes.filter((l) => refs.has(l.reference));
}

/**
 * Biens publies depuis 24 h (journal des actions de l'admin) et toujours
 * publies, dont au moins un contact correspond. References et nombres
 * seulement (rapport du jour).
 */
export async function biensPubliesAvecContacts(svc: SupabaseClient, now = new Date()): Promise<{ disponible: boolean; /** Une lecture a echoue : le nombre n'est pas sur. */ erreur: boolean; biens: string[]; contacts: number; detail: { id: string; reference: string | null; n: number }[] }> {
  const depuis = new Date(now.getTime() - 86_400_000).toISOString();
  const { data, error } = await svc.from("bo_audit_log").select("target_id,created_at").eq("action", "property_published").gte("created_at", depuis).limit(200);
  if (error) return { disponible: !sqlAbsent(error), erreur: !sqlAbsent(error), biens: [], contacts: 0, detail: [] };
  const ids = [...new Set(((data as Brut[] | null) ?? []).map((r) => txt(r.target_id)).filter((x): x is string => !!x && estUuid(x)))];
  if (!ids.length) return { disponible: true, erreur: false, biens: [], contacts: 0, detail: [] };
  const e = await chargerListeEnrichie(svc, now);
  let erreur = !!e.erreur;
  const detail: { id: string; reference: string | null; n: number }[] = [];
  for (const id of ids) {
    const { data: pub, error: panne } = await svc.from("properties").select("is_published").eq("id", id).maybeSingle();
    if (panne) erreur = true;
    if ((pub as Brut | null)?.is_published !== true) continue;
    const b = await bienCandidat(svc, id);
    if (!b) {
      // Le bien vient d'etre lu : son contenu illisible est une panne.
      erreur = true;
      continue;
    }
    const n = contactsCompatibles(e, b).length;
    if (n) detail.push({ id, reference: b.reference, n });
  }
  return { disponible: true, erreur, biens: detail.map((d) => d.reference).filter((x): x is string => !!x), contacts: detail.reduce((s, d) => s + d.n, 0), detail };
}

// ---------------------------------------------------------------------------
// Avant-premiere de 24 h
// ---------------------------------------------------------------------------

export type AvantPremiere = { id: string; envoi_id: string | null; publier_apres: string; statut: "en_attente" | "publie" | "annule" };

export async function avantPremiereDe(svc: SupabaseClient, bienId: string): Promise<{ sql60: boolean; ap: AvantPremiere | null }> {
  if (!estUuid(bienId)) return { sql60: true, ap: null };
  const { data, error } = await svc.from("bien_avant_premiere").select("id,envoi_id,publier_apres,statut").eq("bien_id", bienId).eq("statut", "en_attente").maybeSingle();
  if (error) return { sql60: !sqlAbsent(error), ap: null };
  const r = data as Brut | null;
  return { sql60: true, ap: r ? { id: String(r.id), envoi_id: txt(r.envoi_id), publier_apres: String(r.publier_apres), statut: "en_attente" } : null };
}
