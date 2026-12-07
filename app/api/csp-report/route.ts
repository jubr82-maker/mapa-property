// Rapports envoyes par le navigateur quand une page charge une source absente
// de la politique stricte (lib/security/csp.ts). Public par nature : corps
// limite a 16 Ko, debit limite, seuls la regle et le nom du site bloque sont
// gardes. Aucune donnee de visiteur, aucun e-mail.
import { rateLimit } from "@/lib/rate-limit";
import { readCspReport } from "@/lib/security/csp";
import { addCspReport } from "@/lib/security/csp-reports";
import { readJsonBody } from "@/lib/validators/input";

export const dynamic = "force-dynamic";

const done = () => new Response(null, { status: 204 });

export async function POST(req: Request) {
  const limit = await rateLimit(req, { windowMs: 10 * 60_000, max: 20, namespace: "csp-report", shared: false });
  if (!limit.ok) return done();
  const body = await readJsonBody(req, 16 * 1024);
  const report = body && readCspReport(body);
  if (report) await addCspReport(report);
  return done();
}
