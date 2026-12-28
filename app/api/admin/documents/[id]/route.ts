// Ouverture d'un document de l'admin (audit du 28 dec. 2026, E7). Avant, un
// lien valable 60 minutes, sans mot de passe, etait cree pour chaque document a
// chaque affichage de la liste. Maintenant :
//   1. session admin (liste autorisee et double authentification) ;
//   2. ligne au journal AVANT l'ouverture ; journal indisponible, refus ;
//   3. fichier dechiffre sur le serveur, rendu en piece jointe, jamais en cache.
import { NextResponse } from "next/server";
import { requireAdminRoute } from "@/lib/admin/require-admin";
import { ESPACE_DOCUMENTS, lireDocument, typeDocument } from "@/lib/documents/fichier-document";
import { extractStoragePath } from "@/lib/storage-signed-url";
import { logSensitive } from "@/lib/security/journal";
import { supabaseService } from "@/lib/supabase-service";
import { isRowId } from "@/lib/validators/input";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "private, no-store, max-age=0, must-revalidate" };
const refus = (erreur: string, status: number) => NextResponse.json({ ok: false, erreur }, { status, headers: NO_STORE });

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const admin = await requireAdminRoute();
  if (!admin.ok) return admin.response;
  const { id } = await params;
  if (!isRowId(id)) return refus("introuvable", 404);
  try {
    const svc = supabaseService();
    const { data: doc, error } = await svc.from("documents").select("id,title,file_url").eq("id", id).maybeSingle();
    if (error) return refus("lecture", 503);
    const adresse = extractStoragePath(ESPACE_DOCUMENTS, doc?.file_url as string | null | undefined);
    if (!doc || !adresse) return refus("introuvable", 404);
    if (!(await logSensitive({ actor: admin.user.email, action: "view", target: "documents", id }))) return refus("journal", 503);

    const chemin = decodeURIComponent(adresse);
    const { data, error: panne } = await svc.storage.from(ESPACE_DOCUMENTS).download(chemin);
    if (panne || !data) return refus("fichier", 502);
    const { contenu } = lireDocument(Buffer.from(await data.arrayBuffer()), chemin);
    const type = typeDocument(contenu);
    const nom = `${String(doc.title ?? "").normalize("NFD").replace(/[^A-Za-z0-9 _-]/g, "").trim().slice(0, 80) || "document"}.${type?.ext ?? "bin"}`;
    return new Response(new Uint8Array(contenu), {
      headers: {
        ...NO_STORE,
        "Content-Type": type?.mime ?? "application/octet-stream",
        "Content-Disposition": `attachment; filename="${nom}"`,
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch {
    // Cle absente ou differente, fichier abime : jamais de detail.
    return refus("dechiffrement", 500);
  }
}
