// Chantier 2B (dec. 2026) : nouveau contact. ?retour=/admin/affaires/...
// accepte pour revenir a une affaire (chemin interne seulement).
import { AidePage } from "@/components/admin/aide/AidePage";
import { requireAdminPage } from "@/lib/admin/require-admin";
import { cleDisponible } from "@/lib/crm/contacts";
import { retourAutorise } from "@/lib/crm/contacts-outils";
import { FormView } from "../_components/FormView";
import { ADRESSE_FORMULAIRE, COMMUNES, LISTES_FORMULAIRE, VALEURS_VIDES } from "../_components/valeurs";

export const dynamic = "force-dynamic";

export default async function NouveauContactPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireAdminPage();
  const sp = await searchParams;
  return (
    <>
    <AidePage route="/admin/contacts/nouveau" />
    <FormView
      reference={null}
      initial={VALEURS_VIDES}
      listes={LISTES_FORMULAIRE}
      communes={COMMUNES}
      {...ADRESSE_FORMULAIRE()}
      retour={retourAutorise(sp.retour)}
      sql50
      cle={cleDisponible()}
    />
    </>
  );
}
