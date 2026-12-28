// Fiche client KYC en 4 etapes (15 dec. 2026) : une etape de la fiche
// (client, controles, documents, decision). Ouverture journalisee AVANT
// toute lecture dechiffree (chargerFicheKyc).
import { notFound, redirect } from "next/navigation";
import { AidePage } from "@/components/admin/aide/AidePage";
import { requireAdminPage } from "@/lib/admin/require-admin";
import { estRefContact } from "@/lib/crm/contacts-outils";
import { chargerFicheKyc } from "@/lib/crm/kyc4-serveur";
import { estEtapeKyc, lienEtape } from "@/lib/crm/kyc4-listes";
import { supabaseService } from "@/lib/supabase-service";
import { MessageView } from "../../../_components/MessageView";
import { KycView } from "../../../_components/KycView";

export const dynamic = "force-dynamic";

export default async function EtapeKycPage({ params }: { params: Promise<{ ref: string; etape: string }> }) {
  const { user } = await requireAdminPage();
  const { ref, etape } = await params;
  if (!estEtapeKyc(etape)) notFound();
  if (!estRefContact(ref))
    return (
      <>
        <AidePage route="/admin/contacts/[ref]/kyc/[etape]" />
        <MessageView code="introuvable" />
      </>
    );
  const svc = supabaseService();
  const k = await chargerFicheKyc(svc, user.email ?? "inconnu", ref);
  if (!k.ok) {
    if (k.erreur === "fusionne" && k.garde && estRefContact(k.garde)) redirect(lienEtape(k.garde, etape));
    return (
      <>
        <AidePage route="/admin/contacts/[ref]/kyc/[etape]" />
        <MessageView code={k.erreur} />
      </>
    );
  }
  const { data: reglages } = await svc.from("conformite_reglages").select("responsable_nom").eq("id", 1).maybeSingle();
  const gerant = typeof reglages?.responsable_nom === "string" && reglages.responsable_nom ? reglages.responsable_nom : null;
  return (
    <>
      <AidePage route="/admin/contacts/[ref]/kyc/[etape]" />
      <KycView vue={k.vue} etape={etape} gerant={gerant} />
    </>
  );
}
