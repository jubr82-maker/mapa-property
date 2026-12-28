// Chantier 2B (dec. 2026) : ajout d'une partie ou d'un mandataire. Garde
// admin en tete ; noms dechiffres cote serveur pour la recherche, seuls
// les resultats affiches partent au navigateur.
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { AidePage } from "@/components/admin/aide/AidePage";
import { LectureImpossible } from "@/components/admin/LectureImpossible";
import { requireAdminPage } from "@/lib/admin/require-admin";
import { chargerAffaire } from "@/lib/conformite/donnees";
import { journaliser } from "@/lib/conformite/journal";
import { chercherContacts, cleDisponible, estRefAffaire, idAffaireParRef, titrePour } from "@/lib/crm/affaires";
import { ADMIN_LOCALE } from "@/lib/datetime";
import { supabaseService } from "@/lib/supabase-service";
import { FicheMessage } from "../../_components/FicheView";
import { PartieView } from "../../_components/PartieView";
import "../../_components/affaires.css";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations({ locale: ADMIN_LOCALE, namespace: "admin_affaires" });
  return { title: t("partie.titre"), robots: { index: false, follow: false } };
}

export default async function Page({ params, searchParams }: { params: Promise<{ ref: string }>; searchParams: Promise<{ q?: string }> }) {
  const { user } = await requireAdminPage();
  const svc = supabaseService();
  const { ref } = await params;
  const { q } = await searchParams;
  if (!estRefAffaire(ref)) notFound();
  const id = await idAffaireParRef(svc, ref);
  const illisible = <><AidePage route="/admin/affaires/[ref]/partie" /><LectureImpossible parent={`/admin/affaires/${ref}`} /></>;
  if (id === undefined) return illisible;
  if (!id) notFound();
  // Audit C21 : ligne au journal AVANT d'ouvrir des noms (jamais le texte cherche).
  const trace = await journaliser(svc, { qui: user.email ?? "inconnu", objet: "affaire", action: "ouverture", cible_id: id, cible_reference: ref, detail: "choix d'un contact" });
  if (!trace) return <FicheMessage reference={ref} code="journal"><AidePage route="/admin/affaires/[ref]/partie" /></FicheMessage>;
  const a = await chargerAffaire(svc, id);
  if (!a.ok) {
    if (a.erreur === "introuvable") notFound();
    return illisible;
  }
  const recherche = typeof q === "string" ? q.slice(0, 80) : "";
  const contacts = await chercherContacts(svc, recherche);
  if (!contacts) return illisible;
  const { resultats, societes } = contacts;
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
