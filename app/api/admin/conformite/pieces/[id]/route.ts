// Chantier 2B (dec. 2026) : ouverture d'une piece chiffree d'un dossier de
// conformite (lien « Ouvrir » de l'ecran du dossier).
//   1. session admin (liste autorisee + double authentification aal2) ;
//   2. ligne au journal des acces AVANT l'ouverture (ouvrirPiece) :
//      journal indisponible, refus ;
//   3. fichier lu dans l'espace prive « conformite », dechiffre sur le
//      serveur, rendu en piece jointe, jamais mis en cache.
import { NextResponse } from "next/server";
import { requireAdminRoute } from "@/lib/admin/require-admin";
import { ouvrirPiece } from "@/lib/conformite/donnees";
import { typeFichier, UUID } from "@/lib/conformite/ecrans/dossier";
import { BUCKET_CONFORMITE, dechiffrerFichier } from "@/lib/conformite/fichiers";
import { supabaseService } from "@/lib/supabase-service";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "private, no-store, max-age=0, must-revalidate" };

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const admin = await requireAdminRoute();
  if (!admin.ok) return admin.response;
  const { id } = await params;
  if (!UUID.test(id)) return NextResponse.json({ ok: false, erreur: "saisie" }, { status: 400, headers: NO_STORE });
  const svc = supabaseService();

  const piece = await ouvrirPiece(svc, admin.user.email ?? "inconnu", id);
  if (!piece.ok) {
    const status = piece.erreur === "journal" ? 503 : piece.erreur === "lecture" ? 503 : 404;
    return NextResponse.json({ ok: false, erreur: piece.erreur }, { status, headers: NO_STORE });
  }
  const chemin = typeof piece.valeur.fichier_chemin === "string" ? piece.valeur.fichier_chemin : "";
  if (!chemin) return NextResponse.json({ ok: false, erreur: "sans_fichier" }, { status: 404, headers: NO_STORE });

  const { data, error } = await svc.storage.from(BUCKET_CONFORMITE).download(chemin);
  if (error || !data) return NextResponse.json({ ok: false, erreur: "lecture" }, { status: 502, headers: NO_STORE });
  let contenu: Buffer;
  try {
    contenu = dechiffrerFichier(Buffer.from(await data.arrayBuffer()), chemin);
  } catch {
    return NextResponse.json({ ok: false, erreur: "dechiffrement" }, { status: 500, headers: NO_STORE });
  }
  const type = typeFichier(contenu) ?? { mime: "application/octet-stream", ext: "bin" };
  const dossier = (piece.valeur as { kyc_dossiers?: { reference?: string } | null }).kyc_dossiers?.reference ?? "piece";
  const nom = `${dossier}-${String(piece.valeur.type_piece ?? "piece")}.${type.ext}`.replace(/[^A-Za-z0-9._-]/g, "_");
  return new Response(new Uint8Array(contenu), {
    status: 200,
    headers: {
      ...NO_STORE,
      "Content-Type": type.mime,
      "Content-Disposition": `attachment; filename="${nom}"`,
      "X-Content-Type-Options": "nosniff",
    },
  });
}
