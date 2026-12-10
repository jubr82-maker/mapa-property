// Chantier 2B : alerte interne et declaration de soupcon (maquette 6).
// Responsable et suppleant seulement : controle refait ici, ouverture et
// refus journalises (ouvrirAlerte).
import { notFound } from "next/navigation";
import "../_components/alertes.css";
import { requireAdminPage } from "@/lib/admin/require-admin";
import { supabaseService } from "@/lib/supabase-service";
import { AlerteView } from "../_components/AlerteView";
import { ErreurAlerteView, RefusView } from "../_components/MessageView";
import { REF_ALERTE } from "../_components/regles";
import { chargerFiche, lireRegistre, lireResponsables } from "../_components/serveur";

export const dynamic = "force-dynamic";

export default async function Page({ params }: { params: Promise<{ ref: string }> }) {
  const { user } = await requireAdminPage();
  const svc = supabaseService();
  const { ref } = await params;
  const reference = decodeURIComponent(String(ref ?? "")).trim().toUpperCase();
  const fiche = await chargerFiche(svc, user.email ?? "inconnu", reference);
  if (!fiche.ok) {
    if (fiche.erreur === "reserve") return <RefusView />;
    if (fiche.erreur === "introuvable" || !REF_ALERTE.test(reference)) notFound();
    return <ErreurAlerteView erreur={fiche.erreur} />;
  }
  const [registre, responsables] = await Promise.all([lireRegistre(svc), lireResponsables(svc)]);
  return <AlerteView fiche={fiche.valeur} registre={registre.lignes} registreErreur={registre.erreur} responsables={responsables} />;
}
