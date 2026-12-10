// Chantier 2B : registre des alertes internes. Responsable et suppleant
// seulement : le controle est refait ici (la cle de service ignore la RLS),
// tout refus est journalise.
import "./_components/alertes.css";
import { requireAdminPage } from "@/lib/admin/require-admin";
import { journaliser } from "@/lib/conformite/journal";
import { supabaseService } from "@/lib/supabase-service";
import { ErreurAlerteView, RefusView } from "./_components/MessageView";
import { RegistreView } from "./_components/RegistreView";
import { controlerResponsable, lireRegistre, lireResponsables } from "./_components/serveur";

export const dynamic = "force-dynamic";

export default async function Page() {
  const { user } = await requireAdminPage();
  const svc = supabaseService();
  const qui = user.email ?? "inconnu";
  if (!(await controlerResponsable(svc, qui, { detail: "registre" }))) return <RefusView />;
  // Pas d'ouverture du registre sans trace au journal.
  if (!(await journaliser(svc, { qui, objet: "alerte", action: "ouverture", detail: "registre" }))) return <ErreurAlerteView erreur="journal" />;
  const [registre, responsables] = await Promise.all([lireRegistre(svc), lireResponsables(svc)]);
  return <RegistreView lignes={registre.lignes} erreur={registre.erreur} responsables={responsables} />;
}
