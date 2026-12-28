// Chantier 2B (dec. 2026) : doublons possibles (maquette 3). Sans parametre :
// paires detectees entre contacts non fusionnes (moins les paires ecartees) ;
// avec ?a=C-...&b=C-... : comparaison, chaque fiche ouverte est journalisee.
import { AidePage } from "@/components/admin/aide/AidePage";
import { requireAdminPage } from "@/lib/admin/require-admin";
import { chargerComparaison, chargerListe, type ContactLu } from "@/lib/crm/contacts";
import { estRefContact } from "@/lib/crm/contacts-outils";
import { logSensitive } from "@/lib/security/journal";
import { supabaseService } from "@/lib/supabase-service";
import { DoublonsView, type FicheComparee } from "../_components/DoublonsView";
import { MessageView } from "../_components/MessageView";

export const dynamic = "force-dynamic";

const comparee = (c: ContactLu): FicheComparee => ({
  reference: c.reference,
  nom: c.nom,
  prenom: c.prenom,
  telephone: c.telephone,
  email: c.email,
  adresse: c.adresse,
  roles: c.roles,
  projet: c.projet,
  types_bien: c.types_bien,
  communes: c.communes,
  chambres_min: c.chambres_min,
  budget_min: c.budget_min,
  budget_max: c.budget_max,
  options_bien: c.options_bien,
  consentement_offres: c.consentement_offres,
  consentement_le: c.consentement_le,
  langue: c.langue,
  source: c.source,
  origine_table: c.origine_table,
  vend_types_bien: c.vend_types_bien,
  vend_commune: c.vend_commune,
  vend_prix: c.vend_prix,
  prochaine_action: c.prochaine_action,
  prochaine_action_le: c.prochaine_action_le,
  charge_par: c.charge_par,
  reference_externe: c.reference_externe,
  fiche: c.fiche,
});

export default async function DoublonsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { user } = await requireAdminPage();
  const svc = supabaseService();
  const sp = await searchParams;
  const a = typeof sp.a === "string" ? sp.a : null;
  const b = typeof sp.b === "string" ? sp.b : null;

  if (a || b) {
    if (!estRefContact(a) || !estRefContact(b) || a === b) return <><AidePage route="/admin/contacts/doublons" /><MessageView code="reference" /></>;
    const r = await chargerComparaison(svc, user.email ?? "inconnu", a, b);
    if (!r.ok) return <><AidePage route="/admin/contacts/doublons" /><MessageView code={r.erreur} /></>;
    const v = r.valeur;
    return (
      <>
        <AidePage route="/admin/contacts/doublons" />
        <DoublonsView mode="comparaison" a={comparee(v.a)} b={comparee(v.b)} motifs={v.motifs} ecartee={v.ecartee} sql50={v.sql50} cle={v.cle} />
      </>
    );
  }

  const liste = await chargerListe(svc);
  if (liste.erreur) return <><AidePage route="/admin/contacts/doublons" /><MessageView code="lecture" /></>;
  await logSensitive({ actor: user.email, action: "list", target: "contacts", count: liste.paires.length });
  const nom = new Map(liste.contacts.map((c) => [c.reference, [c.prenom, c.nom].filter(Boolean).join(" ") || null]));
  return (
    <>
    <AidePage route="/admin/contacts/doublons" />
    <DoublonsView
      mode="liste"
      paires={liste.paires.map((p) => ({ a: p.a, b: p.b, nomA: nom.get(p.a) ?? null, nomB: nom.get(p.b) ?? null, motifs: p.motifs }))}
      sql50={liste.sql50}
      cle={liste.cle}
    />
    </>
  );
}
