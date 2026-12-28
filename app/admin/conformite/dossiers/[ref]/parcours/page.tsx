// Refonte KYC, etape 2 (23 dec. 2026) : /admin/conformite/dossiers/KYC-.../parcours
// renvoie vers la reprise : la premiere question a faire ou en attente,
// dans l'ordre A a H (le recapitulatif quand tout est fait). Admin seulement ;
// ouverture journalisee AVANT toute lecture du contenu (chargerParcours).
import { redirect } from "next/navigation";
import { AidePage } from "@/components/admin/aide/AidePage";
import { requireAdminPage } from "@/lib/admin/require-admin";
import { chargerParcours } from "@/lib/conformite/parcours/serveur";
import { supabaseService } from "@/lib/supabase-service";
import { RefusView } from "@/app/admin/conformite/parcours/_components/RefusView";
import "@/app/admin/conformite/parcours/_components/parcours.css";

export const dynamic = "force-dynamic";

export default async function Page({ params }: { params: Promise<{ ref: string }> }) {
  const { user } = await requireAdminPage();
  const svc = supabaseService();
  const { ref } = await params;
  const reference = decodeURIComponent(ref);
  const r = await chargerParcours(svc, user.email ?? "inconnu", reference);
  if (!r.ok)
    return (
      <>
        <AidePage route="/admin/conformite/dossiers/[ref]/parcours" />
        <RefusView raison={r.erreur} reference={r.erreur === "introuvable" ? undefined : reference} />
      </>
    );
  redirect(`/admin/conformite/dossiers/${reference}/parcours/${r.vue.reprise ?? "recap"}`);
}
