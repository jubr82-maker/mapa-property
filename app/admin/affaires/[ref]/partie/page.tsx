// Chantier 2B (dec. 2026) : ajout d'une partie ou d'un mandataire. Garde
// admin en tete ; noms dechiffres cote serveur pour la recherche, seuls
// les resultats affiches partent au navigateur.
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { AidePage } from "@/components/admin/aide/AidePage";
import { requireAdminPage } from "@/lib/admin/require-admin";
import { chargerAffaire } from "@/lib/conformite/donnees";
import { chercherContacts, cleDisponible, estRefAffaire, idAffaireParRef, titrePour } from "@/lib/crm/affaires";
import { ADMIN_LOCALE } from "@/lib/datetime";
import { supabaseService } from "@/lib/supabase-service";
import { PartieView } from "../../_components/PartieView";
import "../../_components/affaires.css";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations({ locale: ADMIN_LOCALE, namespace: "admin_affaires" });
  return { title: t("partie.titre"), robots: { index: false, follow: false } };
}

export default async function Page({ params, searchParams }: { params: Promise<{ ref: string }>; searchParams: Promise<{ q?: string }> }) {
  await requireAdminPage();
  const svc = supabaseService();
  const { ref } = await params;
  const { q } = await searchParams;
  if (!estRefAffaire(ref)) notFound();
  const id = await idAffaireParRef(svc, ref);
  if (!id) notFound();
  const a = await chargerAffaire(svc, id);
  if (!a.ok) notFound();
  const recherche = typeof q === "string" ? q.slice(0, 80) : "";
  const { resultats, societes } = await chercherContacts(svc, recherche);
  return (
    <>
    <AidePage route="/admin/affaires/[ref]/partie" />
    <PartieView
      affaireId={id}
      reference={ref}
      titre={await titrePour(svc, a.valeur)}
      q={recherche}
      resultats={resultats}
      societes={societes}
      cle={cleDisponible()}
    />
    </>
  );
}
