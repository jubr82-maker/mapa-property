// PDF de l'avis de valeur ligne par ligne, tel qu'il est enregistre (A5,
// 27 dec. 2026). Meme PDF que la piece jointe envoyee au client. Admin
// seulement, debit limite, telechargement direct, inscrit au journal.
import { NextResponse } from "next/server";
import { requireAdminRoute } from "@/lib/admin/require-admin";
import { pdfResponse } from "@/lib/admin/exports/http";
import { reponseTexteProvisoire } from "@/lib/documents/reponse-texte-provisoire";
import { siDefinitif } from "@/lib/documents/texte-provisoire";
import { chargerDossier, nomPdfAvis, pdfAvis } from "@/lib/estimation/avis-serveur";
import { logAdminAction } from "@/lib/pilotage/audit";
import { rateLimit } from "@/lib/rate-limit";
import { alerteExport } from "@/lib/security/alertes-securite";
import { supabaseService } from "@/lib/supabase-service";
import { isRowId } from "@/lib/validators/input";

export const dynamic = "force-dynamic";

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const admin = await requireAdminRoute();
  if (!admin.ok) return admin.response;
  const limit = await rateLimit(req, { windowMs: 10 * 60_000, max: 20, namespace: "avis-indicatif" });
  if (!limit.ok) return NextResponse.json({ error: "rate_limit" }, { status: 429 });
  const { id } = await params;
  if (!isRowId(id)) return NextResponse.json({ error: "not_found" }, { status: 404 });
  const d = await chargerDossier(supabaseService(), id);
  if (!d?.avis) return NextResponse.json({ error: "not_found" }, { status: 404 });
  const cree = await siDefinitif(() => pdfAvis(d));
  if (!cree.ok) return reponseTexteProvisoire(cree.texte);
  const pdf = cree.valeur;
  await logAdminAction({ actorEmail: admin.user.email, action: "estimation_value_opinion", targetTable: "estimation_requests", targetId: id, diff: { lang: d.langue, indicatif: true } });
  await alerteExport({ quoi: "estimation_requests", format: "avis_de_valeur_pdf", lignes: 1, qui: admin.user.email });
  return pdfResponse(pdf, nomPdfAvis(d.langue));
}
