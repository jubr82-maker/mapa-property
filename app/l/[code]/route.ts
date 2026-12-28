// Lien suivi court (E, 27 dec. 2026) : redirection vers la page exacte, avec
// ses parametres de campagne. Un seul nombre par jour est garde, rien sur la
// personne. Code inconnu : l'estimateur, sans campagne.
import { rateLimit } from "@/lib/rate-limit";
import { compterClic, estRobot, PAGE_DE_SECOURS, resoudreLien } from "@/lib/reseaux/liens";
import { supabaseService } from "@/lib/supabase-service";

export const dynamic = "force-dynamic";

export async function GET(req: Request, ctx: { params: Promise<{ code: string }> }) {
  const code = (await ctx.params).code.toLowerCase();
  let chemin: string | null = null;
  try {
    const sb = supabaseService();
    chemin = await resoudreLien(sb, code);
    // Cinq clics comptes au plus par visiteur, par lien et par jour (C12), en
    // memoire et sous forme d'empreinte ; la redirection a toujours lieu.
    const compte = !!chemin && req.method === "GET" && !estRobot(req.headers.get("user-agent"));
    if (compte && (await rateLimit(req, { windowMs: 24 * 60 * 60_000, max: 5, namespace: `clic-${code}`, shared: false })).ok) await compterClic(sb, code);
  } catch {
    console.error("[liens] lien non resolu");
  }
  // Adresse relative : jamais une autre adresse que ce site.
  return new Response(null, { status: 302, headers: { location: chemin ?? PAGE_DE_SECOURS, "cache-control": "no-store", "x-robots-tag": "noindex, nofollow", "referrer-policy": "no-referrer-when-downgrade" } });
}
