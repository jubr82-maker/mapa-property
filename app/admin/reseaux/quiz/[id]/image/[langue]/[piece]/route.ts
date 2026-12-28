// Image d'un quiz (27 dec. 2026), reservee aux admins. Un brouillon porte
// « A valider », l'exemple porte « Exemple, ne pas publier ».
import { requireAdmin } from "@/lib/admin/require-admin";
import { lireQuiz } from "@/lib/quiz/donnees";
import { imageQuiz } from "@/lib/quiz/image";
import { estLangueQuiz, estPiece } from "@/lib/quiz/quiz";
import { supabaseService } from "@/lib/supabase-service";

export const dynamic = "force-dynamic";
const refus = (status: number) => new Response(null, { status, headers: { "cache-control": "no-store" } });

export async function GET(_req: Request, ctx: { params: Promise<{ id: string; langue: string; piece: string }> }) {
  const admin = await requireAdmin();
  if (!admin.ok) return refus(401);
  const { id, langue, piece } = await ctx.params;
  if (!estLangueQuiz(langue) || !estPiece(piece)) return refus(404);
  const q = await lireQuiz(supabaseService(), id);
  if (q === undefined) return refus(503);
  if (!q || !q.contenu[langue]?.question || !q.contenu[langue].reponses[q.bonne]) return refus(404);
  return imageQuiz(q, langue, piece);
}
