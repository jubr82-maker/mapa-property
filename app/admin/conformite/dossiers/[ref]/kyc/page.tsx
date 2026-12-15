// Fiche client KYC en 4 etapes (15 dec. 2026) : lien direct depuis un
// dossier KYC-... (rapport du jour, rappels) vers l'etape exacte de la
// fiche du contact. Aucune lecture dechiffree ici : references seulement
// (la fiche journalise son ouverture elle-meme).
import { redirect } from "next/navigation";
import { requireAdminPage } from "@/lib/admin/require-admin";
import { REF_DOSSIER } from "@/lib/conformite/ecrans/dossier";
import { estEtapeKyc, lienEtape } from "@/lib/crm/kyc4-listes";
import { supabaseService } from "@/lib/supabase-service";

export const dynamic = "force-dynamic";

export default async function DossierVersFicheKyc({ params, searchParams }: { params: Promise<{ ref: string }>; searchParams: Promise<{ etape?: string | string[] }> }) {
  await requireAdminPage();
  const { ref } = await params;
  const sp = await searchParams;
  const etape = Array.isArray(sp.etape) ? sp.etape[0] : sp.etape;
  if (!REF_DOSSIER.test(ref)) redirect("/admin/conformite/dossiers");
  const svc = supabaseService();
  const { data: d } = await svc.from("kyc_dossiers").select("partie_id").eq("reference", ref).maybeSingle();
  const { data: p } = d ? await svc.from("crm_parties").select("contact_id").eq("id", String(d.partie_id)).maybeSingle() : { data: null };
  const { data: c } = p ? await svc.from("crm_contacts").select("reference").eq("id", String(p.contact_id)).maybeSingle() : { data: null };
  const contact = typeof c?.reference === "string" && /^C-\d{4}-\d{4,}$/.test(c.reference) ? c.reference : null;
  if (!contact) redirect(`/admin/conformite/dossiers/${ref}`);
  redirect(lienEtape(contact, estEtapeKyc(etape) ? etape : "client"));
}
