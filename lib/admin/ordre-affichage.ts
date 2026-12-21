// Ecran admin « Ordre d'affichage » (21 dec. 2026) : biens publies de chaque
// liste, dans l'ordre exact du site public. Serveur seulement, avec le client
// de l'administrateur connecte (RLS is_mapa_admin), jamais la cle de service.
import type { SupabaseClient } from "@supabase/supabase-js";
import { withMandateColumn } from "@/lib/data";
import { effectiveBadge } from "@/lib/listing/families";
import { publicCoverUrl } from "@/lib/property-images";
import { bannerOf, type StatusBannerKind } from "@/lib/property-banner";
import { appliquerOrdre, tableOrdreAbsente, type LigneOrdre, type ListeOrdre, type SourceOrdre } from "@/lib/ordre-affichage";
import { runSearch } from "@/lib/search/engine";
import { searchFromParams } from "@/lib/search/url";

/** Bien lu en base, avant mise en forme des libelles. */
export type BienOrdre = {
  id: string;
  source: SourceOrdre;
  created_at: string | null;
  /** Champ « ordre » de la fiche off-market, null pour un bien. */
  display_order: number | null;
  title: string | null;
  city: string | null;
  country: string | null;
  transaction: string | null;
  price: number | null;
  price_on_demand: boolean;
  badge: string | null;
  banner: { kind: StatusBannerKind } | null;
  cover: string | null;
  property_type: string | null;
  bedrooms: null;
  surface: null;
};

type Erreur = { code?: string | null; message?: string | null };

async function lireBiens(supabase: SupabaseClient, liste: ListeOrdre): Promise<{ biens: BienOrdre[]; erreur: Erreur | null }> {
  const { data, error } = await withMandateColumn((extra) => {
    const q = supabase
      .from("properties")
      .select(`id,created_at,title_fr,city,country,transaction,property_type,price,price_on_demand,badge${extra},property_images(url,sort)`)
      .eq("is_published", true);
    return (liste === "accueil" ? q.eq("is_featured", true) : q).order("created_at", { ascending: false });
  });
  if (error) return { biens: [], erreur: error };
  const rows = (data ?? []) as unknown as (Record<string, never> & {
    id: string; created_at: string | null; title_fr: string | null; city: string | null; country: string | null; transaction: string | null;
    property_type: string | null; price: number | null; price_on_demand: boolean | null; badge: string | null; mandate_type?: string | null;
    property_images: { url: string; sort: number | null }[] | null;
  })[];
  return {
    erreur: null,
    biens: rows.map((r) => ({
      id: r.id, source: "bien", created_at: r.created_at, display_order: null, title: r.title_fr, city: r.city, country: r.country, transaction: r.transaction,
      price: r.price, price_on_demand: r.price_on_demand === true, badge: effectiveBadge(r.badge, r.mandate_type), banner: bannerOf(r),
      cover: publicCoverUrl(r.property_images), property_type: r.property_type, bedrooms: null, surface: null,
    })),
  };
}

async function lireOffmarket(supabase: SupabaseClient, liste: ListeOrdre): Promise<{ biens: BienOrdre[]; erreur: Erreur | null }> {
  // Memes conditions que la vue publique : publie ET statut « published ».
  const q = supabase
    .from("properties_offmarket")
    .select("id,created_at,title,city_label,country,transaction,property_type,price_estimate,price_on_demand,cover_image_url,display_order")
    .eq("is_published", true)
    .eq("status", "published");
  const { data, error } = await (liste === "accueil" ? q.eq("is_coup_de_coeur", true) : q).order("created_at", { ascending: false });
  if (error) return { biens: [], erreur: error };
  const rows = (data ?? []) as {
    id: string; created_at: string | null; title: string | null; city_label: string | null; country: string | null; transaction: string | null;
    property_type: string | null; price_estimate: number | null; price_on_demand: boolean | null; cover_image_url: string | null; display_order: number | null;
  }[];
  return {
    erreur: null,
    biens: rows.map((r) => ({
      id: String(r.id), source: "offmarket", created_at: r.created_at, display_order: r.display_order, title: r.title, city: r.city_label, country: r.country, transaction: r.transaction ?? "sale",
      price: r.price_estimate, price_on_demand: r.price_on_demand === true, badge: null, banner: null, cover: r.cover_image_url,
      property_type: r.property_type, bedrooms: null, surface: null,
    })),
  };
}

/** Biens publies d'une liste (identifiants connus de l'action serveur). */
export async function lireBiensDeListe(supabase: SupabaseClient, liste: ListeOrdre): Promise<{ biens: BienOrdre[]; erreur: Erreur | null }> {
  const vide = { biens: [] as BienOrdre[], erreur: null };
  const [a, b] = await Promise.all([
    liste === "offmarket" ? vide : lireBiens(supabase, liste),
    liste === "biens" ? vide : lireOffmarket(supabase, liste),
  ]);
  return { biens: [...a.biens, ...b.biens], erreur: a.erreur ?? b.erreur };
}

/** Ordre montre par le site pour ces positions (memes fonctions que le site). */
export function ordreDuSite(liste: ListeOrdre, positions: LigneOrdre[], biens: BienOrdre[]): BienOrdre[] {
  const tries = appliquerOrdre(positions, biens, liste);
  if (liste !== "biens") return tries;
  const manuel = positions.some((p) => biens.some((b) => b.id === p.item_id));
  // Bandeau repris pour la regle « Vendu et Loue a la fin » du moteur.
  return runSearch(tries.map((b) => ({ ...b, status_banner: b.banner?.kind ?? null })), searchFromParams({}).criteria, { ordreManuel: manuel }).main;
}

export type OrdreAdmin =
  | { etat: "inactif" }
  | { etat: "erreur"; erreur: Erreur }
  | { etat: "pret"; biens: BienOrdre[]; automatique: string[]; positions: LigneOrdre[] };

export async function chargerOrdre(supabase: SupabaseClient, liste: ListeOrdre): Promise<OrdreAdmin> {
  const [pos, lus] = await Promise.all([
    supabase.from("ordre_affichage").select("source,item_id,position").eq("liste", liste).order("position", { ascending: true }),
    lireBiensDeListe(supabase, liste),
  ]);
  if (pos.error) return tableOrdreAbsente(pos.error) ? { etat: "inactif" } : { etat: "erreur", erreur: pos.error };
  if (lus.erreur) return { etat: "erreur", erreur: lus.erreur };
  const connus = new Set(lus.biens.map((b) => `${b.source}:${b.id}`));
  // Biens depublies depuis : ignores, retires au prochain enregistrement.
  const positions = ((pos.data ?? []) as LigneOrdre[]).filter((p) => connus.has(`${p.source}:${p.item_id}`));
  return {
    etat: "pret",
    biens: ordreDuSite(liste, positions, lus.biens),
    automatique: ordreDuSite(liste, [], lus.biens).map((b) => `${b.source}:${b.id}`),
    positions,
  };
}
