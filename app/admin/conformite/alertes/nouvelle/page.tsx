// Chantier 2B : signaler un fait (tout administrateur). Lien « Ouvrir une
// alerte interne » du dossier KYC : ?dossier=KYC-... (ou ?affaire=A-...).
// Seules les references et les roles sont lus ici, jamais un nom.
import "../_components/alertes.css";
import { AidePage } from "@/components/admin/aide/AidePage";
import { requireAdminPage } from "@/lib/admin/require-admin";
import { supabaseService } from "@/lib/supabase-service";
import { NouvelleView } from "../_components/NouvelleView";
import { REF_AFFAIRE, REF_DOSSIER, type ContexteSignalement, type ErreurAlerte } from "../_components/regles";
import { estResponsable, lireContexte } from "../_components/serveur";

export const dynamic = "force-dynamic";

const VIDE: ContexteSignalement = { dossier_reference: null, affaire_reference: null, parties: [], partie_dossier_reference: null, echeance: null, prix: null };

function premier(v: string | string[] | undefined): string {
  return (Array.isArray(v) ? v[0] : v ?? "").trim().toUpperCase();
}

export default async function Page({ searchParams }: { searchParams: Promise<{ dossier?: string | string[]; affaire?: string | string[] }> }) {
  const { user } = await requireAdminPage();
  const svc = supabaseService();
  const sp = await searchParams;
  const dossier = premier(sp.dossier);
  const affaire = premier(sp.affaire);
  let contexte = VIDE;
  let erreur: ErreurAlerte | null = null;
  if (dossier || affaire) {
    if ((dossier && !REF_DOSSIER.test(dossier)) || (affaire && !REF_AFFAIRE.test(affaire))) erreur = "saisie";
    else {
      const c = await lireContexte(svc, { dossier: dossier || null, affaire: affaire || null });
      if (c.ok) {
        // Identifiants internes gardes cote serveur : seulement references et roles a l'ecran.
        const v = c.valeur;
        contexte = { dossier_reference: v.dossier_reference, affaire_reference: v.affaire_reference, parties: v.parties, partie_dossier_reference: v.partie_dossier_reference, echeance: v.echeance, prix: v.prix };
      } else erreur = c.erreur;
    }
  }
  return (
    <>
      <AidePage route="/admin/conformite/alertes/nouvelle" />
      <NouvelleView contexte={contexte} erreur={erreur} estResponsable={await estResponsable(svc, user.email ?? "")} />
    </>
  );
}
