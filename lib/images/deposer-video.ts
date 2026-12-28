// Depot d'une video de l'admin (audit du 28 dec. 2026) : position GPS retiree
// (E14), depot sous un nom choisi par le serveur, une ligne au journal (C13).
// A appeler seulement apres la garde admin et le controle du contenu.
import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { sansPosition } from "@/lib/images/video-position";
import { logSensitive } from "@/lib/security/journal";
import { safeError } from "@/lib/security/safe-log";

type Envoi = (contenu: Buffer, nom: string, mime: string) => Promise<{ filename: string; publicUrl: string; size: number }>;

export async function deposerVideo(video: Buffer, ext: string, mime: string, acteur: string | null | undefined, envoi: Envoi): Promise<Response> {
  const propre = sansPosition(video, ext);
  if (!propre) return NextResponse.json({ error: "video_position" }, { status: 422 });
  try {
    const r = await envoi(propre, `video-${randomUUID()}.${ext}`, mime);
    await logSensitive({ actor: acteur, action: "property", detail: "video_uploaded", target: "videos", id: r.filename });
    return NextResponse.json({ success: true, filename: r.filename, publicUrl: r.publicUrl, size: r.size });
  } catch (err) {
    console.error("[api/admin/upload-video] upload failed", safeError(err));
    return NextResponse.json({ error: "upload_failed" }, { status: 500 });
  }
}
