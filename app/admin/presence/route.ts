// Signal d'activite (etape 1, dec. 2026) : une longue saisie dans l'admin
// compte comme une activite. Le proxy, traverse par cette requete, remet le
// delai de 30 minutes a zero ; cette route ne lit et n'ecrit rien.
import { requireAdminRoute } from "@/lib/admin/require-admin";

export const dynamic = "force-dynamic";

export async function GET() {
  const guard = await requireAdminRoute();
  if (!guard.ok) return guard.response;
  return new Response(null, { status: 204, headers: { "cache-control": "no-store" } });
}
