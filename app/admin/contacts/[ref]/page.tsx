// Chantier 2B (dec. 2026) : fiche contact (maquette 1). L'ouverture est
// journalisee AVANT tout dechiffrement (lib/crm/contacts.ts ouvrirFiche) :
// si le journal est indisponible, la fiche ne s'affiche pas.
import { redirect } from "next/navigation";
import { requireAdminPage } from "@/lib/admin/require-admin";
import { ouvrirFiche, TYPES_ECHANGE_SAISIS } from "@/lib/crm/contacts";
import { estRefContact } from "@/lib/crm/contacts-outils";
import { supabaseService } from "@/lib/supabase-service";
import { FicheView } from "../_components/FicheView";
import { MessageView } from "../_components/MessageView";

export const dynamic = "force-dynamic";

export default async function FicheContactPage({ params }: { params: Promise<{ ref: string }> }) {
  const { user } = await requireAdminPage();
  const svc = supabaseService();
  const { ref } = await params;
  if (!estRefContact(ref)) return <MessageView code="introuvable" />;
  const r = await ouvrirFiche(svc, user.email ?? "inconnu", ref);
  if (!r.ok) {
    if (r.erreur === "fusionne" && r.garde && estRefContact(r.garde)) redirect(`/admin/contacts/${r.garde}`);
    return <MessageView code={r.erreur} />;
  }
  const f = r.valeur;
  const c = f.contact;
  return (
    <FicheView
      contact={{
        reference: c.reference,
        nom: c.nom,
        prenom: c.prenom,
        type_contact: c.type_contact,
        langue: c.langue,
        roles: c.roles,
        telephone: c.telephone,
        email: c.email,
        adresse: c.adresse,
        projet: c.projet,
        types_bien: c.types_bien,
        communes: c.communes,
        chambres_min: c.chambres_min,
        budget_min: c.budget_min,
        budget_max: c.budget_max,
        options_bien: c.options_bien,
        prochaine_action: c.prochaine_action,
        prochaine_action_le: c.prochaine_action_le,
        consentement_offres: c.consentement_offres,
        consentement_le: c.consentement_le,
        source: c.source,
        reference_externe: c.reference_externe,
        origine_table: c.origine_table,
        charge_par: c.charge_par,
      }}
      historique={f.historique.map((h) => ({ id: h.id, le: h.le, type_echange: h.type_echange, texte: h.texte }))}
      biens={f.biens}
      doublons={f.doublons}
      conformite={f.conformite}
      fusions={f.fusions}
      typesEchange={TYPES_ECHANGE_SAISIS.map((x) => x.code)}
      maintenantIso={new Date().toISOString()}
      sql50={f.sql50}
      cle={f.cle}
      illisible={c.illisibles.length > 0}
    />
  );
}
