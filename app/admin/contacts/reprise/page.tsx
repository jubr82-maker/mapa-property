// Chantier 2B (dec. 2026) : « Reprendre les demandes existantes dans les
// contacts ». Apercu (comptes seulement, aucune donnee affichee) par origine,
// puis confirmation (repriseAction). Rejouable sans effet de bord.
import { AidePage } from "@/components/admin/aide/AidePage";
import { requireAdminPage } from "@/lib/admin/require-admin";
import { planifierReprise } from "@/lib/crm/contacts";
import { supabaseService } from "@/lib/supabase-service";
import { RepriseView } from "../_components/RepriseView";

export const dynamic = "force-dynamic";

export default async function ReprisePage() {
  await requireAdminPage();
  const svc = supabaseService();
  const plan = await planifierReprise(svc);
  return (
    <>
      <AidePage route="/admin/contacts/reprise" />
      <RepriseView comptes={plan.ok ? plan.valeur.comptes : null} erreurCode={plan.ok ? null : plan.erreur} />
    </>
  );
}
