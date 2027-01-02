// Chantier 2B : registre des alertes internes. Responsable et suppleant
// seulement : le controle est refait ici (la cle de service ignore la RLS),
// tout refus est journalise. L'aide (AidePage) vient seulement apres ce
// controle : l'ecran de refus ne la montre pas, volontairement.
import "./_components/alertes.css";
import { AidePage } from "@/components/admin/aide/AidePage";
import { requireAdminPage } from "@/lib/admin/require-admin";
import { journaliser } from "@/lib/conformite/journal";
import { supabaseService } from "@/lib/supabase-service";
import { ErreurAlerteView, RefusView } from "./_components/MessageView";
import { RegistreView } from "./_components/RegistreView";
import { controlerResponsable, lireRegistre, lireResponsables, refusDe } from "./_components/serveur";

export const dynamic = "force-dynamic";

export default async function Page() {
  const { user } = await requireAdminPage();
  const svc = supabaseService();
  const qui = user.email ?? "inconnu";
  const acces = await controlerResponsable(svc, qui, { detail: "registre" }).catch(refusDe);
  if (acces === false) return <RefusView />;
  // Pas d'ouverture du registre sans trace au journal.
  const erreur = acces !== true ? acces : (await journaliser(svc, { qui, objet: "alerte", action: "ouverture", detail: "registre" })) ? null : "journal";
  if (erreur)
    return (
      <>
        {acces === true ? <AidePage route="/admin/conformite/alertes" /> : null}
        <ErreurAlerteView erreur={erreur} />
      </>
    );
  const [registre, responsables] = await Promise.all([lireRegistre(svc), lireResponsables(svc)]);
  return (
    <>
      <AidePage route="/admin/conformite/alertes" />
      <RegistreView lignes={registre.lignes} erreur={registre.erreur} responsables={responsables} />
    </>
  );
}
