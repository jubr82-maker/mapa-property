// API admin POST /api/admin/ventes-realisees : insertion d'une vente
// realisee MAPA Property dans la table mapa_historical_sales.
//
//   - Authentification : allowlist admin (admin@mapagroup.org +
//     j.brebion@mapagroup.org), verifiee cote SSR + RLS Postgres (defense
//     en profondeur). Source unique : lib/admin/sales-auth.ts.
//   - Validation minimale partagee (parseSaleInput, parseSaleCommission).
//   - INSERT direct. Edition / suppression : /api/admin/ventes-realisees/[id].
//   - comparable_override n'est pas fourni ici : vide en base = automatique.

import { NextResponse } from "next/server";
import { dbFailure } from "@/lib/admin/action-result";
import { requireSalesAdmin, parseSaleInput } from "@/lib/admin/sales-auth";
import { isCommissionColumnMissing, parseSaleCommission } from "@/lib/admin/sale-commission";
import { logSensitive } from "@/lib/security/journal";
import { safeError } from "@/lib/security/safe-log";
import { readJsonBody } from "@/lib/validators/input";

export async function POST(req: Request) {
  const auth = await requireSalesAdmin();
  if (!auth.ok) return auth.response;

  const body = await readJsonBody(req);
  if (!body) return NextResponse.json({ error: "invalid" }, { status: 413 });
  const { insert, error: validationError } = parseSaleInput(body);
  if (validationError || !insert) {
    return NextResponse.json({ error: validationError ?? "invalid" }, { status: 400 });
  }

  // Nov. 2026 : commission facultative, controlee ici (lib/admin/sale-commission.ts).
  const { commission, error: commissionError } = parseSaleCommission(body, insert.prix_vente);
  if (commissionError || !commission) {
    return NextResponse.json({ error: commissionError ?? "invalid" }, { status: 400 });
  }

  const save = (row: Record<string, unknown>) =>
    auth.supabase.from("mapa_historical_sales").insert(row).select("id").single();
  let { data, error } = await save({ ...insert, ...commission });
  // Colonnes de commission pas encore creees (supabase/sql/32) : une vente
  // sans commission s'enregistre comme avant ; avec commission, refus clair.
  if (isCommissionColumnMissing(error)) {
    if (commission.commission_mode !== null) {
      return NextResponse.json({ error: "commission_unavailable" }, { status: 409 });
    }
    ({ data, error } = await save({ ...insert }));
  }

  if (error) {
    // Detail technique dans les journaux serveur (ASVS 7.4.1) ; a l'ecran,
    // motif traduit en clair (lib/admin/db-error.ts), admin aal2 seulement.
    console.error("[admin/ventes-realisees] insert error", safeError(error));
    return NextResponse.json(
      { error: "db_error", message: (await dbFailure(error, "ventes")).message },
      { status: 500 },
    );
  }

  await logSensitive({ actor: auth.userEmail, action: "property", detail: "historical_sale_saved", target: "mapa_historical_sales", id: data?.id });
  return NextResponse.json({ ok: true, id: data?.id });
}

export const dynamic = "force-dynamic";
