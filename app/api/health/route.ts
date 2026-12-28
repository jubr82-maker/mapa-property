// Controle de sante du site, public. Il ne dit que ce qui est vraiment mesure :
// la base repond ou non. La version du code n'est donnee qu'a l'admin connecte
// (audit du 28 dec. 2026, I8, F19, D17).
import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin/require-admin";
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
  const admin = await requireAdmin().catch(() => ({ ok: false as const }));
  return NextResponse.json(
    {
      status: dbOk ? "ok" : "error",
      timestamp: new Date().toISOString(),
      db: dbOk,
      ...(admin.ok ? { version: process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 7) ?? "dev" } : {}),
    },
    { status: dbOk ? 200 : 503, headers: { "Cache-Control": "no-store" } },
  );
}
