// Chantier 2A (dec. 2026) : export des registres pour l'AED, sans ecran.
// Triple verification, dans cet ordre :
//   1. session admin (liste autorisee + double authentification aal2) ;
//   2. code a 6 chiffres saisi il y a moins de 10 minutes
//      (reverifierCodeAction dans app/admin/conformite/actions.ts) ;
//   3. Passkey utilisee dans cette session.
// Chaque export (et chaque refus) laisse une ligne dans le journal des acces,
// avec l'identifiant unique cache dans les proprietes du fichier.
// POST seulement : jamais declenche par un simple lien.
import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { requireAdminRoute } from "@/lib/admin/require-admin";
import { excelResponse } from "@/lib/admin/exports/http";
import { chargerReglagesAcces, estResponsableConformite, evaluerTripleAcces, methodesSession } from "@/lib/conformite/acces";
import { chargerDonneesExport, construireClasseur, nomFichierExport } from "@/lib/conformite/export-aed";
import { journaliser } from "@/lib/conformite/journal";
import { logSensitive } from "@/lib/security/journal";
import { supabaseService } from "@/lib/supabase-service";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

const NO_STORE = { "Cache-Control": "private, no-store, max-age=0, must-revalidate" };

export async function POST() {
  const admin = await requireAdminRoute();
  if (!admin.ok) return admin.response;
  const qui = admin.user.email ?? "inconnu";
  const svc = supabaseService();

  const triple = evaluerTripleAcces({ adminAal2: true, amr: await methodesSession(admin.supabase) });
  if (!triple.ok) {
    await journaliser(svc, { qui, objet: "export_registres", action: "refus", detail: `triple_verification:${triple.refus}` });
    return NextResponse.json({ ok: false, refus: triple.refus }, { status: 403, headers: NO_STORE });
  }

  const exportId = randomUUID();
  const responsable = estResponsableConformite(qui, await chargerReglagesAcces(svc));
  const trace = await journaliser(svc, { qui, objet: "export_registres", action: "export", export_id: exportId, detail: responsable ? "avec registre des alertes" : "sans registre des alertes" });
  if (!trace) return NextResponse.json({ ok: false, refus: "journal" }, { status: 503, headers: NO_STORE });

  const date = new Date();
  const donnees = await chargerDonneesExport(svc, responsable);
  const fichier = await construireClasseur({ donnees, exportId, date, responsable });
  // Journal de securite du site aussi (alerte au-dela de 50 fiches) ; refuse
  // l'export si ce journal est indisponible (JournalUnavailableError).
  await logSensitive({ actor: qui, action: "export", detail: "registres_aed", target: "conformite", id: exportId, count: (donnees.dossiers ?? []).length });
  return excelResponse(fichier, nomFichierExport(date));
}
