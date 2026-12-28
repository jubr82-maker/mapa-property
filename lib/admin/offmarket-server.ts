import { createSupabaseServerClient } from "@/lib/supabase-ssr-server";
import type { OffmarketRow } from "@/lib/admin/offmarket";
import { safeError } from "@/lib/security/safe-log";
import { toutesPages } from "@/lib/crm/pages";

// Audit I206 : une panne n'est ni une liste vide ni une fiche introuvable.
// `illisible` le dit a la page, qui affiche alors « lecture impossible ».

export async function fetchOffmarketAdminList(): Promise<{ rows: OffmarketRow[]; illisible: boolean }> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await toutesPages((de, a) =>
    supabase
      .from("properties_offmarket")
      .select(
        "id,reference,status,title,property_type,transaction,country,region,city_label,city_real,surface_habitable:surface_hab,surface_terrain,chambres:bedrooms,salles_de_bain:bathrooms,classe_energetique:energy_class,price_estimate,price_label,price_display,short_description:short_pitch,full_description:description,prestations,highlights,cover_image_url,photo_urls:gallery_urls,photos_locked,is_published,exclusive_until,signed_mandate_url,views_count,requests_count,last_request_at,created_at,updated_at",
      )
      .order("created_at", { ascending: false })
      .order("id")
      .range(de, a),
  );

  if (error) {
    console.error("[admin] fetchOffmarketAdminList", safeError(error));
    return { rows: [], illisible: true };
  }
  return { rows: data as unknown as OffmarketRow[], illisible: false };
}

export async function fetchOffmarketAdminById(id: string): Promise<{ row: OffmarketRow | null; illisible: boolean }> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("properties_offmarket")
    .select("*")
    .eq("id", id)
    .maybeSingle();
  // 22P02 : identifiant mal forme dans l'adresse, donc introuvable.
  if (error && error.code !== "22P02") {
    console.error("[admin] fetchOffmarketAdminById", safeError(error));
    return { row: null, illisible: true };
  }
  return { row: (data as unknown as OffmarketRow) ?? null, illisible: false };
}
