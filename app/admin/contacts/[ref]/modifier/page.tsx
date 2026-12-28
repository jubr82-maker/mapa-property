// Chantier 2B (dec. 2026) : modifier un contact (memes champs que la
// creation). Ouverture journalisee avant dechiffrement ; ?retour= accepte
// pour revenir a une affaire (chemin /admin/affaires/... seulement).
import { AidePage } from "@/components/admin/aide/AidePage";
import { requireAdminPage } from "@/lib/admin/require-admin";
import { ouvrirPourModifier } from "@/lib/crm/contacts";
import { estRefContact, retourAutorise } from "@/lib/crm/contacts-outils";
import { supabaseService } from "@/lib/supabase-service";
import { FormView } from "../../_components/FormView";
import { MessageView } from "../../_components/MessageView";
import { ADRESSE_FORMULAIRE, COMMUNES, LISTES_FORMULAIRE, valeursDe } from "../../_components/valeurs";

export const dynamic = "force-dynamic";

export default async function ModifierContactPage({ params, searchParams }: { params: Promise<{ ref: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { user } = await requireAdminPage();
  const svc = supabaseService();
  const { ref } = await params;
  const sp = await searchParams;
  if (!estRefContact(ref)) return <><AidePage route="/admin/contacts/[ref]/modifier" /><MessageView code="introuvable" /></>;
  const r = await ouvrirPourModifier(svc, user.email ?? "inconnu", ref);
  if (!r.ok) return <><AidePage route="/admin/contacts/[ref]/modifier" /><MessageView code={r.erreur} /></>;
  return (
    <>
    <AidePage route="/admin/contacts/[ref]/modifier" />
    <FormView
      reference={r.valeur.contact.reference}
      initial={valeursDe(r.valeur.contact)}
      listes={LISTES_FORMULAIRE}
      communes={COMMUNES}
      {...ADRESSE_FORMULAIRE()}
      retour={retourAutorise(sp.retour)}
      sql50={r.valeur.sql50}
      cle={r.valeur.cle}
    />
    </>
  );
}
