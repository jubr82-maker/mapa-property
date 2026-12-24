// E-mails clients (24 dec. 2026) : deux reglages de la fiche contact (SQL 61).
//   - « Client : transaction conclue avec MAPA Property » : a cocher
//     seulement pour une vente, un achat ou une location reellement conclus
//     avec MAPA Property. C'est une base legale des envois (client) : chaque
//     marquage et chaque retrait laissent une ligne datee au journal, avec
//     qui l'a fait, AVANT l'ecriture (journal indisponible : rien n'est ecrit).
//   - « Je le connais personnellement » : choisit la version « Personnel »
//     des e-mails. N'ouvre aucun droit d'envoi.
// Serveur seulement, TOUJOURS appele apres une garde administrateur.
// Un refus des envois reste bloquant : ces reglages n'y touchent pas.
import type { SupabaseClient } from "@supabase/supabase-js";
import { journaliser } from "@/lib/conformite/journal";
import { sqlAbsent } from "@/lib/crm/contacts-outils";

export type Retour = { ok: true } | { ok: false; erreur: string };
type ContactCible = { id: string; reference: string };

/** Marque (ou retire) « Client : transaction conclue avec MAPA Property ». contexte : origine du clic (ex. « envoi:<id> »). */
export async function marquerClientMapa(svc: SupabaseClient, qui: string, c: ContactCible, valeur: boolean, maintenant = new Date(), contexte?: string): Promise<Retour> {
  const detail = `client_mapa:${valeur ? "oui" : "non"}${contexte ? `:${contexte}` : ""}`;
  if (!(await journaliser(svc, { qui, objet: "contact", action: "modification", cible_id: c.id, cible_reference: c.reference, detail }))) return { ok: false, erreur: "journal" };
  const { error } = await svc
    .from("crm_contacts")
    .update(valeur ? { client_mapa: true, client_mapa_le: maintenant.toISOString(), client_mapa_par: qui.slice(0, 200) || "inconnu" } : { client_mapa: false, client_mapa_le: null, client_mapa_par: null })
    .eq("id", c.id);
  if (error) return { ok: false, erreur: sqlAbsent(error) ? "sql61" : "ecriture" };
  return { ok: true };
}

/** « Je le connais personnellement » (oui ou non). */
export async function marquerConnu(svc: SupabaseClient, qui: string, c: ContactCible, valeur: boolean): Promise<Retour> {
  if (!(await journaliser(svc, { qui, objet: "contact", action: "modification", cible_id: c.id, cible_reference: c.reference, detail: `connu_personnellement:${valeur ? "oui" : "non"}` }))) return { ok: false, erreur: "journal" };
  const { error } = await svc.from("crm_contacts").update({ connu_personnellement: valeur }).eq("id", c.id);
  if (error) return { ok: false, erreur: sqlAbsent(error) ? "sql61" : "ecriture" };
  return { ok: true };
}

/** Les deux reglages d'un contact (SQL 61 absent : sql61 = false, valeurs a non). */
export async function lireMarquages(svc: SupabaseClient, contactId: string): Promise<{ sql61: boolean; clientMapa: boolean; clientMapaLe: string | null; clientMapaPar: string | null; connu: boolean }> {
  const { data, error } = await svc.from("crm_contacts").select("client_mapa,client_mapa_le,client_mapa_par,connu_personnellement").eq("id", contactId).maybeSingle();
  if (error || !data) return { sql61: !error, clientMapa: false, clientMapaLe: null, clientMapaPar: null, connu: false };
  const r = data as Record<string, unknown>;
  return {
    sql61: true,
    clientMapa: r.client_mapa === true,
    clientMapaLe: typeof r.client_mapa_le === "string" ? r.client_mapa_le : null,
    clientMapaPar: typeof r.client_mapa_par === "string" ? r.client_mapa_par : null,
    connu: r.connu_personnellement === true,
  };
}
