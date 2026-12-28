// POST /api/admin/upload-video : depot d'une video sur Cloudflare R2 depuis
// l'admin (compte de la liste et double authentification).
//
// Corps : multipart/form-data, champ « file » (mp4, mov, webm).
// Reponse : { success: true, filename, publicUrl, size }.
//
// Taille (audit du 28 dec. 2026, E33) : l'hebergeur coupe toute requete de
// plus de 4,5 Mo, quel que soit le reglage du site. La limite annoncee est
// donc 4 Mo. Une video plus lourde demanderait un envoi direct vers R2, qui ne
// permettrait plus de retirer la position GPS avant la publication (E14).
import { NextResponse } from "next/server";
import { detectVideoType } from "@/lib/security/file-type";
import { deposerVideo } from "@/lib/images/deposer-video";
import { uploadToR2, isR2Configured } from "@/lib/r2";
import { requireAdminRoute } from "@/lib/admin/require-admin";

const ALLOWED_CONTENT_TYPES = new Set([
  "video/mp4",
  "video/webm",
  "video/quicktime", // .mov
]);

const MAX_MB = 4;
const MAX_SIZE_BYTES = MAX_MB * 1024 * 1024;
const tropLourde = () => NextResponse.json({ error: "file_too_large", max_mb: MAX_MB }, { status: 413 });

export async function POST(req: Request) {
  // 1. Compte de la liste admin ET session aal2, avant toute lecture.
  const adminCheck = await requireAdminRoute();
  if (!adminCheck.ok) return adminCheck.response;

  // 2. Verifier que R2 est configure cote serveur.
  if (!isR2Configured()) {
    return NextResponse.json({ error: "r2_not_configured" }, { status: 503 });
  }

  // 3. Parse multipart (taille annoncee controlee avant de lire le corps).
  if (Number(req.headers.get("content-length") ?? 0) > MAX_SIZE_BYTES + 100 * 1024) return tropLourde();
  const form = await req.formData().catch(() => null);
  if (!form) {
    return NextResponse.json({ error: "invalid_body" }, { status: 400 });
  }
  const file = form.get("file");
  if (!(file instanceof File)) {
    return NextResponse.json({ error: "missing_file" }, { status: 400 });
  }
  if (!ALLOWED_CONTENT_TYPES.has(file.type)) {
    return NextResponse.json({ error: "invalid_content_type" }, { status: 415 });
  }
  if (file.size > MAX_SIZE_BYTES) return tropLourde();
  // Signature du contenu coherente avec le type declare (OWASP ASVS
  // 12.2.1) : conteneur ISO "ftyp" pour mp4 / mov, EBML pour webm.
  const head = new Uint8Array(await file.slice(0, 16).arrayBuffer());
  const detected = detectVideoType(head);
  if (!detected || (detected.ext === "webm") !== (file.type === "video/webm")) {
    return NextResponse.json({ error: "invalid_content_type" }, { status: 415 });
  }

  // 4. Nom regenere par le serveur, extension et type deduits du contenu.
  return deposerVideo(Buffer.from(await file.arrayBuffer()), detected.ext, detected.mime, adminCheck.user.email, uploadToR2);
}

// Force runtime Node (lib-storage utilise Buffer/stream Node API).
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
