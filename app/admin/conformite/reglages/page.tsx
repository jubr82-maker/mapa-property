// Chantier 2B (dec. 2026) : reglages de la conformite (ecran 14 du bilan 2A).
// Les adresses e-mail du responsable et du suppleant sont affichees en
// lecture seule : elles se changent par SQL seulement (declencheur du SQL 49).
import { requireAdminPage } from "@/lib/admin/require-admin";
import { supabaseService } from "@/lib/supabase-service";
import { lireListes, lireReglages } from "../_components/lecture";
import { ReglagesView } from "../_components/ReglagesView";

export const dynamic = "force-dynamic";

export default async function ReglagesConformitePage() {
  await requireAdminPage();
  const svc = supabaseService();
  const { reglages, sql } = await lireReglages(svc);
  const listes = await lireListes(svc);
  return <ReglagesView reglages={reglages} sqlManquant={sql} listes={listes} />;
}
