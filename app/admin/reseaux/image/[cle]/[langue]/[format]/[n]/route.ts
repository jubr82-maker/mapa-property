// Image d'une publication (25 dec. 2026). Reservee aux admins ; tant que la
// publication n'est pas validee, l'image porte la mention « A valider ».
import { requireAdmin } from "@/lib/admin/require-admin";
import { contenuDe, estLangue, formatsDe, publicationDe, type Format } from "@/lib/reseaux/catalogue";
import { imagePublication } from "@/lib/reseaux/image";
import { chargerPublication } from "@/lib/reseaux/publications";
import { supabaseService } from "@/lib/supabase-service";

export const dynamic = "force-dynamic";
const refus = (status: number) => new Response(null, { status, headers: { "cache-control": "no-store" } });

export async function GET(_req: Request, ctx: { params: Promise<{ cle: string; langue: string; format: string; n: string }> }) {
  const admin = await requireAdmin();
  if (!admin.ok) return refus(401);
  const { cle, langue, format, n } = await ctx.params;
  const p = publicationDe(cle);
  if (!p || !estLangue(langue) || !formatsDe(p.modele).includes(format as Format) || !/^\d$/.test(n)) return refus(404);
  const contenu = contenuDe(p, langue);
  if (Number(n) >= contenu.slides.length) return refus(404);
  const e = await chargerPublication(supabaseService(), cle);
  return imagePublication({ modele: p.modele, contenu, format: format as Format, n: Number(n), valide: !e.erreur && e.p !== null && e.p.statut !== "a_valider" });
}
