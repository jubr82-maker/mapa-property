// POST /api/admin/estimations : création manuelle d'une estimation
// par l'admin. Accès : liste admin et double authentification
// (requireAdminRoute). N'exécute PAS le moteur EVS : c'est une saisie manuelle,
// l'admin fournit lui-même la fourchette. Écrit dans estimation_requests
// (table déjà écrite par le tunnel public + le PATCH admin).
import { NextResponse } from "next/server";
import { supabaseService } from "@/lib/supabase-service";
import { insertScelle } from "@/lib/lead-insert";
import { dbFailure } from "@/lib/admin/action-result";
import { requireAdminRoute } from "@/lib/admin/require-admin";
import { logSensitive } from "@/lib/security/journal";
import { fourchetteDansLOrdre } from "@/lib/estimation/fourchette";
import { RAISONS } from "@/lib/estimation/tarifs-visite";
import { boundedNumber, invalidField, readJsonBody, RULES } from "@/lib/validators/input";

const num = (v: unknown) => (typeof v === "number" ? boundedNumber(v, 0, 1_000_000_000) ?? undefined : undefined);

const FIELD_RULES = {
  type: RULES.ref,
  country: RULES.ref,
  commune: RULES.ref,
  state: RULES.ref,
  energy: RULES.ref,
  contact_email: RULES.email,
  contact_phone: RULES.phone,
};

export async function POST(req: Request) {
  const admin = await requireAdminRoute();
  if (!admin.ok) return admin.response;
  const { user } = admin;
  const supabase = supabaseService();

  const body = await readJsonBody<{
    type?: string;
    country?: string;
    commune?: string;
    livingSurface?: number;
    bedrooms?: number;
    state?: string;
    energy?: string;
    year?: number;
    contact_email?: string;
    contact_phone?: string;
    price_low?: number;
    price_mid?: number;
    price_high?: number;
    delaiVente?: string;
  }>(req);
  if (!body) return NextResponse.json({ error: "too_large" }, { status: 413 });
  const bad = invalidField(body as Record<string, unknown>, FIELD_RULES);
  if (bad) return NextResponse.json({ error: "invalid_field", field: bad }, { status: 400 });

  // 27 dec. 2026 : la raison est obligatoire, une des 8 de la liste du formulaire public.
  if (!(RAISONS as readonly unknown[]).includes(body.delaiVente)) {
    return NextResponse.json({ error: "raison" }, { status: 400 });
  }

  const low = num(body.price_low);
  const mid = num(body.price_mid);
  const high = num(body.price_high);
  if (!mid || mid <= 0) {
    return NextResponse.json({ error: "missing_price_mid" }, { status: 400 });
  }
  if (!fourchetteDansLOrdre(low ?? mid, mid, high ?? mid)) {
    return NextResponse.json({ error: "fourchette" }, { status: 400 });
  }

  const inputs = {
    type: body.type ?? null,
    country: body.country ?? null,
    commune: body.commune ?? null,
    livingSurface: num(body.livingSurface) ?? null,
    bedrooms: num(body.bedrooms) ?? null,
    state: body.state ?? null,
    energy: body.energy ?? null,
    year: num(body.year) ?? null,
    delaiVente: body.delaiVente,
    manual_admin: true,
  };

  const { error } = await insertScelle(supabase, "estimation_requests", {
    inputs,
    client_output: {
      price_low: low ?? Math.round(mid * 0.9),
      price_mid: mid,
      price_high: high ?? Math.round(mid * 1.1),
      confidence: "MANUAL",
    },
    internal_output: { manual: true, created_by: user.email ?? user.id },
    engine: "manual_admin",
    contact_email: body.contact_email ?? null,
    contact_phone: body.contact_phone ?? null,
    status: "new",
  });

  if (error) {
    return NextResponse.json({ error: "db_error", message: (await dbFailure(error, "estimations")).message }, { status: 500 });
  }
  await logSensitive({ actor: user.email, action: "property", detail: "estimation_updated", target: "estimation_requests" });
  return NextResponse.json({ ok: true });
}

export const dynamic = "force-dynamic";
