import { NextResponse } from "next/server";
import { sameSecret } from "@/lib/security/cron-auth";
import { traiterAlertes } from "@/lib/security/alertes-suivi";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// Rappels des alertes de securite (25 dec. 2026), appeles par Supabase
// (pg_cron et pg_net, SQL 64) : Vercel Hobby n'autorise qu'un passage par jour.
// Secret propre a cette route (ALERTES_CRON_SECRET) : la base ne connait
// jamais CRON_SECRET, qui lance la sauvegarde.
export async function POST(req: Request) {
  const secret = process.env.ALERTES_CRON_SECRET;
  if (!secret || secret.length < 32 || !sameSecret(req.headers.get("authorization"), `Bearer ${secret}`)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const r = await traiterAlertes();
  return NextResponse.json({ ok: r.disponible, ouvertes: r.ouvertes.length, rappels: r.rappels, relais: r.relais });
}
