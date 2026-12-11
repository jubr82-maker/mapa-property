// Chantier 2B (dec. 2026) : liste des contacts du CRM (maquette 2).
// Garde admin, lecture avec la cle de service, noms dechiffres en memoire
// pour la recherche, filtres et compteurs calcules ici.
import { requireAdminPage } from "@/lib/admin/require-admin";
import { empreinteTelephone, normaliserTelephone } from "@/lib/conformite/chiffrement";
import { chargerListe } from "@/lib/crm/contacts";
import { correspondRecherche } from "@/lib/crm/contacts-outils";
import { logSensitive } from "@/lib/security/journal";
import { supabaseService } from "@/lib/supabase-service";
import { enRetard } from "./_components/format";
import { FILTRES, ListeView, type Filtre, type LigneContact } from "./_components/ListeView";

export const dynamic = "force-dynamic";

export default async function ContactsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { user } = await requireAdminPage();
  const svc = supabaseService();
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q.slice(0, 120).trim() : "";
  const filtre: Filtre = (FILTRES as readonly string[]).includes(String(sp.f)) ? (sp.f as Filtre) : "tous";
  const maintenantIso = new Date().toISOString();

  const liste = await chargerListe(svc);
  const enDoublon = new Set(liste.paires.flatMap((p) => [p.a, p.b]));
  let telQ: string | null = null;
  let empQ: string | null = null;
  if (q && liste.cle && /\d{4}/.test(q)) {
    telQ = normaliserTelephone(q);
    empQ = empreinteTelephone(q);
  }
  const cherches = liste.contacts.filter((c) => correspondRecherche(c, q, { telNormalise: telQ, empreinteTel: empQ, normaliser: (v) => normaliserTelephone(v) }));

  const lignes: LigneContact[] = cherches.map((c) => ({
    reference: c.reference,
    nom: c.nom,
    prenom: c.prenom,
    telephone: c.telephone,
    email: c.email,
    roles: c.roles,
    projet: c.projet,
    types_bien: c.types_bien,
    communes: c.communes,
    chambres_min: c.chambres_min,
    budget_min: c.budget_min,
    budget_max: c.budget_max,
    prochaine_action: c.prochaine_action,
    prochaine_action_le: c.prochaine_action_le,
    retard: !!c.prochaine_action && enRetard(c.prochaine_action_le, maintenantIso),
    nouveau: liste.sql50 && !c.premiere_ouverture_le,
    valide_le: c.valide_le,
    validation_retiree: !c.valide_le && !!c.validation_retiree_le,
    dernier_echange_le: c.dernier_echange_le,
  }));

  const garde: Record<Filtre, (l: LigneContact) => boolean> = {
    tous: () => true,
    acheteur: (l) => l.roles.includes("acheteur"),
    vendeur: (l) => l.roles.includes("vendeur"),
    locataire: (l) => l.roles.includes("locataire"),
    bailleur: (l) => l.roles.includes("bailleur"),
    retard: (l) => l.retard,
    nouveaux: (l) => l.nouveau,
    doublons: (l) => enDoublon.has(l.reference),
  };
  const compteurs = Object.fromEntries(FILTRES.map((f) => [f, lignes.filter(garde[f]).length])) as Record<Filtre, number>;
  const affichees = lignes.filter(garde[filtre]);

  await logSensitive({ actor: user.email, action: "list", target: "contacts", count: affichees.length });

  return (
    <ListeView
      lignes={affichees}
      q={q}
      filtre={filtre}
      compteurs={compteurs}
      maintenantIso={maintenantIso}
      sql50={liste.sql50}
      cle={liste.cle}
      erreur={!!liste.erreur}
    />
  );
}
