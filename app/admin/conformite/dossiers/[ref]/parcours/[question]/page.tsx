// Refonte KYC, etape 2 (23 dec. 2026) : une question du parcours par ecran.
// « ?apres=1 » (apres un enregistrement) : passe tout seul a la question
// suivante, calculee apres l'ecriture (les branchements ont pu changer).
// Admin seulement ; ouverture journalisee AVANT toute lecture du contenu.
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { AidePage } from "@/components/admin/aide/AidePage";
import { requireAdminPage } from "@/lib/admin/require-admin";
import { ADMIN_LOCALE } from "@/lib/datetime";
import { estQuestion, suivante } from "@/lib/conformite/parcours/questions";
import { chargerParcours } from "@/lib/conformite/parcours/serveur";
import { supabaseService } from "@/lib/supabase-service";
import { QuestionView } from "@/app/admin/conformite/parcours/_components/QuestionView";
import { RefusView } from "@/app/admin/conformite/parcours/_components/RefusView";
import "@/app/admin/conformite/dossiers/_components/dossier.css";
import "@/app/admin/conformite/parcours/_components/parcours.css";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ ref: string }> }): Promise<Metadata> {
  const { ref } = await params;
  const tp = await getTranslations({ locale: ADMIN_LOCALE, namespace: "admin_parcours" });
  return { title: tp("meta_titre", { ref: /^KYC-\d{4}-\d{4,}$/.test(ref) ? ref : "" }), robots: { index: false, follow: false } };
}

export default async function Page({ params, searchParams }: { params: Promise<{ ref: string; question: string }>; searchParams: Promise<{ apres?: string }> }) {
  const { user } = await requireAdminPage();
  const svc = supabaseService();
  const { ref, question } = await params;
  const { apres } = await searchParams;
  const reference = decodeURIComponent(ref);
  if (!estQuestion(question))
    return (
      <>
        <AidePage route="/admin/conformite/dossiers/[ref]/parcours/[question]" />
        <RefusView raison="introuvable" reference={reference} />
      </>
    );
  const r = await chargerParcours(svc, user.email ?? "inconnu", reference);
  if (!r.ok)
    return (
      <>
        <AidePage route="/admin/conformite/dossiers/[ref]/parcours/[question]" />
        <RefusView raison={r.erreur} reference={r.erreur === "introuvable" ? undefined : reference} />
      </>
    );
  const base = `/admin/conformite/dossiers/${reference}/parcours`;
  // Apres une reponse, ou question ecartee par un branchement : la suivante qui s'applique.
  if (apres === "1" || r.vue.etats[question] === "sans_objet") redirect(`${base}/${suivante(question, r.vue.instant) ?? "recap"}`);
  return (
    <>
      <AidePage route="/admin/conformite/dossiers/[ref]/parcours/[question]" />
      <QuestionView vue={r.vue} code={question} />
    </>
  );
}
