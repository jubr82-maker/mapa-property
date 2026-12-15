// Import Apimo (15 dec. 2026) : page « Importer des contacts ».
// Garde admin avec double authentification (requireAdminPage), comme le
// reste du CRM. Le fichier est lu dans le navigateur ; cette page ne
// charge que l'etat de la base et la liste des imports passes (date,
// fichier, nombres : aucune donnee de contact).
import { requireAdminPage } from "@/lib/admin/require-admin";
import { cleDisponible } from "@/lib/crm/contacts";
import { listerLots, sql57Present } from "@/lib/crm/import-apimo-serveur";
import { INDICATIFS } from "@/lib/geo/indicatifs";
import { paysTries } from "@/lib/geo/pays";
import { logSensitive } from "@/lib/security/journal";
import { supabaseService } from "@/lib/supabase-service";
import { ImportView } from "./ImportView";

export const dynamic = "force-dynamic";

export default async function ImporterContactsPage() {
  const { user } = await requireAdminPage();
  const svc = supabaseService();
  const sql57 = await sql57Present(svc);
  const lots = sql57 ? await listerLots(svc) : [];
  const pays = paysTries("fr").filter((p) => INDICATIFS[p.code]);
  await logSensitive({ actor: user.email, action: "list", target: "imports_contacts", count: lots.length });
  return <ImportView sql57={sql57} cle={cleDisponible()} lots={lots} pays={pays} />;
}
