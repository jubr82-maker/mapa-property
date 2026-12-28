// Import Apimo complet (15 dec. 2026) : demandes d'un contact pour sa fiche
// (SQL 59, table crm_demandes). Serveur seulement, appele par ouvrirFiche
// (lib/crm/contacts.ts) APRES le journal d'ouverture. Message et demande
// dechiffres ici (« f1: »), jamais ecrits dans un journal.
// Aucune donnee ne part vers une IA : ce fichier n'importe ni
// lib/claude/client.ts ni lib/conformite/versia.ts.
import type { SupabaseClient } from "@supabase/supabase-js";
import { ouvrir } from "@/lib/conformite/chiffrement";
import { estUuid, sqlAbsent } from "@/lib/crm/contacts-outils";
import { propertyPathFor } from "@/lib/listing/property-paths-core";

type Brut = Record<string, unknown>;
const txt = (v: unknown): string | null => (typeof v === "string" && v !== "" ? v : null);

export type DemandeFiche = {
  id: string;
  source: "apimo" | "site";
  reference: string | null;
  recue_le: string | null;
  origine: string | null;
  origine_precise: string | null;
  type: string | null;
  categorie: string | null;
  etape: string | null;
  utilisateur: string | null;
  agence: string | null;
  ville: string | null;
  /** Bien demande : titre et identifiant Apimo ; `lien` vers la fiche du bien sur le site s'il est relie. */
  produit: string | null;
  produit_id: string | null;
  bien: { id: string; titre: string | null; lien: string } | null;
  langue_origine: string | null;
  demande: string | null;
  message: string | null;
  illisible: boolean;
};

/** nonLu : lecture en panne, l'ecran le dit au lieu d'afficher « aucune demande » (audit I163). */
export type DemandesFiche = { sql59: boolean; demandes: DemandeFiche[]; nonLu?: true };

const COLS = "id,contact_id,source,reference_source,recue_le,creee_le,origine,origine_precise,type,categorie,etape,utilisateur,agence,ville,produit,produit_id,bien_id,langue_origine,demande,message";
const COLS_BIEN = "id,slug,title_fr,property_type,transaction,bedrooms,surface,living_surface,city,price,price_on_demand";

/** Reference de demande lisible : celle d'Apimo (l'empreinte d'une ligne sans reference n'est pas montree). */
const referenceLisible = (r: string | null) => (r && !r.startsWith("h1:") ? r : null);

/**
 * Demandes du contact (et des fiches fusionnees dans la sienne), de la plus
 * recente a la plus ancienne (reception, sinon creation). SQL 59 absent :
 * liste vide et sql59 = false.
 */
export async function demandesDuContact(svc: SupabaseClient, contactId: string): Promise<DemandesFiche> {
  if (!estUuid(contactId)) return { sql59: true, demandes: [] };
  const panne = (code?: string): DemandesFiche => {
    console.error("[crm/demandes] lecture impossible", { code });
    return { sql59: true, demandes: [], nonLu: true };
  };
  // Fiches absorbees, et celles qu'elles avaient deja absorbees.
  const ids = [contactId];
  for (let suite = [contactId]; suite.length; ) {
    const { data: absorbes, error: ea } = await svc.from("crm_contacts").select("id").in("fusionne_dans", suite).limit(500);
    if (ea && !sqlAbsent(ea)) return panne(ea.code);
    suite = ((absorbes as Brut[] | null) ?? []).map((r) => String(r.id)).filter((id) => estUuid(id) && !ids.includes(id));
    ids.push(...suite);
  }
  const { data, error } = await svc.from("crm_demandes").select(COLS).in("contact_id", ids).order("recue_le", { ascending: false, nullsFirst: false }).limit(500);
  if (error) return sqlAbsent(error) ? { sql59: false, demandes: [] } : panne(error.code);
  const lignes = ((data as Brut[] | null) ?? []).map((r) => ouvrir("crm_demandes", r) as Brut & { illisibles?: string[] });
  const biensIds = [...new Set(lignes.map((r) => txt(r.bien_id)).filter((x): x is string => !!x && estUuid(x)))];
  const biens = new Map<string, { id: string; titre: string | null; lien: string }>();
  if (biensIds.length) {
    const { data: bs } = await svc.from("properties").select(COLS_BIEN).in("id", biensIds);
    for (const b of (bs as Brut[] | null) ?? []) {
      const id = String(b.id);
      let lien = `/admin/properties/${id}`;
      if (typeof b.slug === "string" && b.slug) {
        try {
          lien = `/fr${propertyPathFor(b as Parameters<typeof propertyPathFor>[0], "fr")}`;
        } catch {
          // Adresse du site impossible a construire : la fiche du bien dans l'admin.
        }
      }
      biens.set(id, { id, titre: txt(b.title_fr), lien });
    }
  }
  const quand = (r: Brut) => txt(r.recue_le) ?? txt(r.creee_le) ?? "";
  return {
    sql59: true,
    demandes: lignes
      .sort((a, b) => quand(b).localeCompare(quand(a)))
      .map((r) => ({
        id: String(r.id),
        source: r.source === "site" ? "site" : "apimo",
        reference: referenceLisible(txt(r.reference_source)),
        recue_le: txt(r.recue_le) ?? txt(r.creee_le),
        origine: txt(r.origine),
        origine_precise: txt(r.origine_precise),
        type: txt(r.type),
        categorie: txt(r.categorie),
        etape: txt(r.etape),
        utilisateur: txt(r.utilisateur),
        agence: txt(r.agence),
        ville: txt(r.ville),
        produit: txt(r.produit),
        produit_id: txt(r.produit_id),
        bien: txt(r.bien_id) ? (biens.get(String(r.bien_id)) ?? null) : null,
        langue_origine: txt(r.langue_origine),
        demande: txt(r.demande),
        message: txt(r.message),
        illisible: (r.illisibles ?? []).length > 0,
      })),
  };
}
