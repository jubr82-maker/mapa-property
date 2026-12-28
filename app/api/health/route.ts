// Controle de sante du site, public. Il ne dit que ce qui est vraiment mesure :
// la base repond ou non (audit du 28 dec. 2026, I8, F19). Trois champs, et eux
// seuls, pour tout le monde et dans tous les cas : status, timestamp et db.
// Aucune version du code, meme pour l'admin connecte (D17).
import { NextResponse } from "next/server";
import { supabaseServer } from "@/lib/supabase-server";

export const dynamic = "force-dynamic";

export async function GET() {
  let dbOk = false;
  try {
    const { error } = await supabaseServer().from("properties").select("id").limit(1);
    dbOk = !error;
  } catch {
    dbOk = false;
  }
  return NextResponse.json(
    { status: dbOk ? "ok" : "error", timestamp: new Date().toISOString(), db: dbOk },
    { status: dbOk ? 200 : 503, headers: { "Cache-Control": "no-store" } },
  );
}
