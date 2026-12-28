// Fiche client KYC en 4 etapes (15 dec. 2026) : /admin/contacts/C-.../kyc
// ouvre directement la premiere etape qui a encore des points a faire.
import { redirect } from "next/navigation";
import { AidePage } from "@/components/admin/aide/AidePage";
import { requireAdminPage } from "@/lib/admin/require-admin";
import { estRefContact } from "@/lib/crm/contacts-outils";
import { premiereEtapeAFaire } from "@/lib/crm/kyc4";
import { chargerFicheKyc } from "@/lib/crm/kyc4-serveur";
import { lienEtape } from "@/lib/crm/kyc4-listes";
import { supabaseService } from "@/lib/supabase-service";
import { MessageView } from "../../_components/MessageView";

export const dynamic = "force-dynamic";

export default async function FicheKycPage({ params }: { params: Promise<{ ref: string }> }) {
  const { user } = await requireAdminPage();
  const { ref } = await params;
  if (!estRefContact(ref))
    return (
      <>
        <AidePage route="/admin/contacts/[ref]/kyc" />
        <MessageView code="introuvable" />
      </>
    );
  const k = await chargerFicheKyc(supabaseService(), user.email ?? "inconnu", ref);
  if (!k.ok)
    return (
      <>
        <AidePage route="/admin/contacts/[ref]/kyc" />
        <MessageView code={k.erreur} />
      </>
    );
  redirect(lienEtape(ref, premiereEtapeAFaire(k.vue.fiche)));
}
