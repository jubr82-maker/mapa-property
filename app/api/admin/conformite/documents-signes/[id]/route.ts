// Espace conformite (dec. 2026) : ouverture d'un document signe par le gerant
// (nomination, politique, evaluation des risques), depose dans l'espace.
//   1. session admin (liste autorisee + double authentification aal2) ;
//   2. ligne au journal des acces AVANT l'ouverture (refus si indisponible) ;
//   3. fichier lu dans l'espace prive « conformite », dechiffre sur le
//      serveur, rendu en piece jointe, jamais mis en cache.
import { NextResponse } from "next/server";
import { requireAdminRoute } from "@/lib/admin/require-admin";
import { typeFichier, UUID } from "@/lib/conformite/ecrans/dossier";
import { BUCKET_CONFORMITE, dechiffrerFichier } from "@/lib/conformite/fichiers";
import { journaliser } from "@/lib/conformite/journal";
import { supabaseService } from "@/lib/supabase-service";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "private, no-store, max-age=0, must-revalidate" };

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const admin = await requireAdminRoute();
  if (!admin.ok) return admin.response;
  const { id } = await params;
  if (!UUID.test(id)) return NextResponse.json({ ok: false, erreur: "saisie" }, { status: 400, headers: NO_STORE });
  const svc = supabaseService();

  const { data: ligne, error: eLigne } = await svc.from("conformite_documents_signes").select("id,document,signe_le,fichier_chemin").eq("id", id).maybeSingle();
  if (eLigne) return NextResponse.json({ ok: false, erreur: "lecture" }, { status: 503, headers: NO_STORE });
  if (!ligne || typeof ligne.fichier_chemin !== "string") return NextResponse.json({ ok: false, erreur: "introuvable" }, { status: 404, headers: NO_STORE });
  const trace = await journaliser(svc, { qui: admin.user.email ?? "inconnu", objet: "registre", action: "ouverture", cible_id: id, detail: `document_signe:${String(ligne.document)}` });
  if (!trace) return NextResponse.json({ ok: false, erreur: "journal" }, { status: 503, headers: NO_STORE });

  const chemin = ligne.fichier_chemin;
  const { data, error } = await svc.storage.from(BUCKET_CONFORMITE).download(chemin);
  if (error || !data) return NextResponse.json({ ok: false, erreur: "lecture" }, { status: 502, headers: NO_STORE });
  let contenu: Buffer;
  try {
    contenu = dechiffrerFichier(Buffer.from(await data.arrayBuffer()), chemin);
  } catch {
    return NextResponse.json({ ok: false, erreur: "dechiffrement" }, { status: 500, headers: NO_STORE });
  }
  const type = typeFichier(contenu) ?? { mime: "application/octet-stream", ext: "bin" };
  const nom = `${String(ligne.document)}-signe-${String(ligne.signe_le ?? "").slice(0, 10)}.${type.ext}`.replace(/[^A-Za-z0-9._-]/g, "_");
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
