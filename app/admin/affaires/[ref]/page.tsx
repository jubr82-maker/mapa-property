// Chantier 2B (dec. 2026) : fiche d'une affaire (maquette 5). Garde admin
// en tete ; ouverture inscrite au journal AVANT la lecture (sans journal,
// pas d'ouverture).
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { blocRendezVous } from "@/app/admin/agenda/bloc";
import { AidePage } from "@/components/admin/aide/AidePage";
import { LectureImpossible } from "@/components/admin/LectureImpossible";
import { requireAdminPage } from "@/lib/admin/require-admin";
import { journaliser } from "@/lib/conformite/journal";
import { relancerPartiesAvantActe } from "@/lib/crm/controles";
import { chargerFicheAffaire, estRefAffaire, idAffaireParRef } from "@/lib/crm/affaires";
import { ADMIN_LOCALE } from "@/lib/datetime";
import { supabaseService } from "@/lib/supabase-service";
import { FicheMessage, FicheView } from "../_components/FicheView";
import "../_components/affaires.css";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ ref: string }> }): Promise<Metadata> {
  const { ref } = await params;
  const t = await getTranslations({ locale: ADMIN_LOCALE, namespace: "admin_affaires" });
  return { title: t("fiche.meta", { ref: estRefAffaire(ref) ? ref : "" }), robots: { index: false, follow: false } };
}

export default async function Page({ params, searchParams }: { params: Promise<{ ref: string }>; searchParams: Promise<{ docs?: string }> }) {
  const { user } = await requireAdminPage();
  const svc = supabaseService();
  const { ref } = await params;
  const { docs } = await searchParams;
  if (!estRefAffaire(ref)) notFound();
  const id = await idAffaireParRef(svc, ref);
  const illisible = <><AidePage route="/admin/affaires/[ref]" /><LectureImpossible parent="/admin/affaires" /></>;
  if (id === undefined) return illisible;
  if (!id) notFound();
  const qui = user.email ?? "inconnu";
  const trace = await journaliser(svc, { qui, objet: "affaire", action: "ouverture", cible_id: id, cible_reference: ref });
  if (!trace) return <FicheMessage reference={ref} code="journal"><AidePage route="/admin/affaires/[ref]" /></FicheMessage>;
  // Contact complet : parties recontrolees avant l'acte (jamais ou plus de 30 jours).
  await relancerPartiesAvantActe(svc, qui, id);
  const r = await chargerFicheAffaire(svc, qui, ref, typeof docs === "string" ? docs : null);
  if (!r.ok) {
    if (r.erreur === "introuvable") notFound();
    if (r.erreur === "lecture") return illisible;
    return <FicheMessage reference={ref} code="schema"><AidePage route="/admin/affaires/[ref]" /></FicheMessage>;
  }
  return <><AidePage route="/admin/affaires/[ref]" />{await blocRendezVous(svc, qui, "affaire", id, ref)}<FicheView fiche={r.fiche} /></>;
}
