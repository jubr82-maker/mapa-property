// Biens du nouvel admin (janv. 2027) : lectures de la liste et du suivi d'un
// bien. Serveur seulement, TOUJOURS apres la garde de la page. Une lecture en
// panne rend null (« lecture impossible »), jamais un zero. Aucune donnee ne
// part vers une IA.
import type { SupabaseClient } from "@supabase/supabase-js";
import { estConclu, etatDuBien, type BienSuivi } from "@/lib/biens/liste";
import { noterAnnonce, type AnnonceANoter, type PhotoBien } from "@/lib/biens/qualite";
import { contactsCompatibles, type ContactCompatible } from "@/lib/crm/croisements";
import { estUuid, sqlAbsent, type BienCandidat } from "@/lib/crm/contacts-outils";
import { chargerListeEnrichie, type ListeEnrichie } from "@/lib/crm/liste-enrichie";
import { toutesPages } from "@/lib/crm/pages";
import { publicCoverUrl } from "@/lib/property-images";
import { openLeads } from "@/lib/security/lead-crypto";
import { safeError } from "@/lib/security/safe-log";

type Brut = Record<string, unknown>;
const txt = (v: unknown): string | null => (typeof v === "string" && v !== "" ? v : null);
const nb = (v: unknown): number | null => (v === null || v === undefined || v === "" || !Number.isFinite(Number(v)) ? null : Number(v));
const JOUR_MS = 86_400_000;

const BASE = "id,slug,transaction,property_type,country,city,price,price_on_demand,surface,living_surface,usable_surface,land_surface,bedrooms,energy,video_url,title_fr,title_en,title_de,description_fr,description_en,description_de,is_published,created_at";
/** Colonnes ajoutees plus tard : sans elles, la page marche avec ce qui existe. */
const COMPLET = `${BASE},reference,city_commune:listing_data->facts->>city_commune,archived_at,status_banner,property_images(url,sort,alt_fr,alt_en,alt_de)`;
const REPLI = `${BASE},property_images(url,sort)`;

type Lecture = { lignes: Brut[]; textesPhotos: boolean } | null;
/** `surPanne` recoit l'erreur de la base : l'ecran dit alors la vraie cause. */
async function lireBiens(svc: SupabaseClient, id: string | null, surPanne?: (e: unknown) => void): Promise<Lecture> {
  for (const cols of [COMPLET, REPLI]) {
    const { data, error } = await toutesPages((de, a) => {
      const q = svc.from("properties").select(cols);
      return (id ? q.eq("id", id) : q).order("id", { ascending: true }).range(de, a);
    });
    if (!error) return { lignes: data as Brut[], textesPhotos: cols === COMPLET };
    if (!sqlAbsent(error)) {
      console.error("[biens] lecture", safeError(error));
      surPanne?.(error);
      return null;
    }
  }
  return null;
}

/** Recherches des clients ; null si une lecture a echoue ou si les fiches ne s'ouvrent pas. */
async function recherches(svc: SupabaseClient, now: Date): Promise<ListeEnrichie | null> {
  try {
    const e = await chargerListeEnrichie(svc, now);
    return e.erreur || e.incomplet || !e.cle || !e.sql50 ? null : e;
  } catch (e) {
    console.error("[biens] recherches", safeError(e));
    return null;
  }
}

const candidat = (r: Brut): BienCandidat => ({ id: String(r.id), reference: txt(r.reference), titre: txt(r.title_fr), commune: txt(r.city_commune), ville: txt(r.city), prix: nb(r.price), chambres: nb(r.bedrooms), type_slug: txt(r.property_type), transaction: txt(r.transaction), pays: txt(r.country) });

function suivi(r: Brut, textesPhotos: boolean, demandes: ReadonlyMap<string, number> | null, compatibles: number | null | undefined): BienSuivi {
  const photos = (Array.isArray(r.property_images) ? r.property_images : []) as PhotoBien[];
  const nombres = Object.fromEntries(["price", "surface", "living_surface", "usable_surface", "land_surface", "bedrooms"].map((k) => [k, nb(r[k])]));
  const slug = txt(r.slug);
  return {
    id: String(r.id), reference: txt(r.reference), slug, titre: txt(r.title_fr), ville: txt(r.city), transaction: txt(r.transaction),
    etat: etatDuBien(r as { status_banner?: unknown; transaction?: string | null }),
    enLigne: r.is_published === true, prix: nb(r.price), surDemande: r.price_on_demand === true, photo: publicCoverUrl(photos),
    qualite: noterAnnonce({ ...(r as unknown as AnnonceANoter), ...nombres, photos, textesPhotos }),
    demandes: demandes ? (slug ? (demandes.get(slug) ?? 0) : 0) + (demandes.get(String(r.id)) ?? 0) : null,
    compatibles, creeLe: txt(r.created_at),
  };
}

/** Tous les biens non archives. null : lecture impossible. */
export async function chargerBiensSuivis(svc: SupabaseClient, now = new Date()): Promise<BienSuivi[] | null> {
  const [lu, leads, e] = await Promise.all([
    lireBiens(svc, null),
    toutesPages((de, a) => svc.from("leads").select("id,property_ref").not("property_ref", "is", null).order("id", { ascending: true }).range(de, a)),
    recherches(svc, now),
  ]);
  if (!lu) return null;
  if (leads.error) console.error("[biens] demandes", safeError(leads.error));
  const demandes = leads.error ? null : new Map<string, number>();
  if (demandes) for (const l of leads.data as Brut[]) demandes.set(String(l.property_ref), (demandes.get(String(l.property_ref)) ?? 0) + 1);
  return lu.lignes.filter((r) => !txt(r.archived_at)).map((r) => {
    const conclu = estConclu(etatDuBien(r as { status_banner?: unknown; transaction?: string | null }));
    return suivi(r, lu.textesPhotos, demandes, conclu ? undefined : e ? contactsCompatibles(e, candidat(r)).length : null);
  });
}

export type DemandeBien = { id: string; le: string; nom: string | null };
export type RechercheCompatible = ContactCompatible & { communes: string[]; budgetMax: number | null; chambresMin: number | null };
/** Ce que le site a enregistre ; null : lecture impossible. */
export type StatsBien = { vues: number | null; vuesMois: number | null; telephone: number | null; suggestions: number | null };
export type SuiviDuBien = { bien: BienSuivi; archive: boolean; chemin: { slug: string | null; property_type: string | null; transaction: string | null; bedrooms: number | null; surface: number | null; living_surface: number | null; city: string | null; price: number | null; price_on_demand: boolean | null }; recherches: RechercheCompatible[] | null | undefined; stats: StatsBien; demandes: DemandeBien[] | null };

export async function lireStatsBien(svc: SupabaseClient, id: string, slug: string | null, now = new Date()): Promise<StatsBien> {
  const compter = async (q: PromiseLike<{ count: number | null; error: { code?: string } | null }>): Promise<number | null> => {
    const { count, error } = await q;
    if (error) console.error("[biens] statistiques", { code: error.code ?? null });
    // Ni erreur ni nombre (table absente, lecture sans contenu) : inconnu, jamais un faux zero.
    return error ? null : count;
  };
  const vues = () => svc.from("property_views").select("property_id", { count: "exact", head: true }).eq("property_id", id);
  const clics = (type: string, bien: string) => svc.from("tracking_events").select("id", { count: "exact", head: true }).eq("event_type", type).eq("event_data->>property_id", bien);
  const [total, mois, telephone, suggestions] = await Promise.all([
    compter(vues()),
    compter(vues().gte("viewed_at", new Date(now.getTime() - 30 * JOUR_MS).toISOString())),
    // Premier clic seulement : ouvrir ensuite l'appel ou l'e-mail ne recompte pas.
    compter(clics("contact_reveal", slug ?? id).eq("event_data->>target", "reveal")),
    compter(clics("sibling_carousel_click", id)),
  ]);
  return { vues: total, vuesMois: mois, telephone, suggestions };
}

/** Un bien avec tout son suivi. « absent » : aucun bien ; null : lecture impossible. */
export async function chargerSuiviDuBien(svc: SupabaseClient, id: string, now = new Date(), surPanne?: (e: unknown) => void): Promise<SuiviDuBien | "absent" | null> {
  if (!estUuid(id)) return "absent";
  const lu = await lireBiens(svc, id, surPanne);
  if (!lu) return null;
  const r = lu.lignes[0];
  if (!r) return "absent";
  const slug = txt(r.slug);
  const conclu = estConclu(etatDuBien(r as { status_banner?: unknown; transaction?: string | null }));
  const [e, stats, leads] = await Promise.all([
    conclu ? undefined : recherches(svc, now),
    lireStatsBien(svc, id, slug, now),
    toutesPages((de, a) => svc.from("leads").select("id,created_at,first_name,last_name,property_ref").in("property_ref", slug ? [slug, id] : [id]).order("created_at", { ascending: false }).order("id", { ascending: true }).range(de, a)),
  ]);
  if (leads.error) console.error("[biens] demandes", safeError(leads.error));
  const demandes = leads.error ? null : openLeads(leads.data as Brut[]).map((l) => ({ id: String(l.id), le: String(l.created_at), nom: [txt(l.first_name), txt(l.last_name)].filter(Boolean).join(" ") || null }));
  const lignes = new Map((e?.lignes ?? []).map((l) => [l.reference, l]));
  const liste = e ? contactsCompatibles(e, candidat(r)).map((c) => {
    const x = lignes.get(c.reference)?.recherche;
    return { ...c, communes: x?.communes ?? [], budgetMax: x?.budget_max ?? null, chambresMin: x?.chambres_min ?? null };
  }) : e;
  return {
    bien: { ...suivi(r, lu.textesPhotos, null, liste ? liste.length : liste), demandes: demandes ? demandes.length : null },
    archive: !!txt(r.archived_at),
    chemin: { slug, property_type: txt(r.property_type), transaction: txt(r.transaction), bedrooms: nb(r.bedrooms), surface: nb(r.surface), living_surface: nb(r.living_surface), city: txt(r.city), price: nb(r.price), price_on_demand: r.price_on_demand === true },
    recherches: liste, stats, demandes,
  };
}
