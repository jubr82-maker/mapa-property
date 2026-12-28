// Chantier 2A (dec. 2026) : personnes politiquement exposees (PPE). Pas
// d'outil automatique pour l'instant : la reponse du client (liste fermee)
// est notee dans le dossier, puis le controle fait a la main est coche avec
// le depot de sa preuve PDF (chiffree, espace prive « conformite »), et une
// ligne datee est ajoutee aux filtrages (source « ppe »).
// A appeler apres la garde administrateur (requireAdmin).
import type { SupabaseClient } from "@supabase/supabase-js";
import { sceller } from "@/lib/conformite/chiffrement";
import { BUCKET_CONFORMITE, cheminFichier, chiffrerFichier } from "@/lib/conformite/fichiers";
import { journaliser } from "@/lib/conformite/journal";
import { estDans, REPONSES_PPE, RESULTATS_FILTRAGE, type ReponsePpe, type ResultatFiltrage } from "@/lib/conformite/listes";

/** 4 Mo : l'hebergeur refuse une requete de plus de 4,5 Mo (audit IA21). */
export const TAILLE_MAX_PREUVE = 4 * 1024 * 1024;

/** Le fichier est-il un PDF (signature « %PDF- » en tete) ? */
export function estPdf(contenu: Uint8Array): boolean {
  return contenu.length > 5 && Buffer.from(contenu.subarray(0, 5)).toString("latin1") === "%PDF-";
}

export async function enregistrerControlePpe(
  svc: SupabaseClient,
  input: { qui: string; dossierId: string; contactId: string; reponse: ReponsePpe; detail?: string | null; resultat: ResultatFiltrage; preuvePdf: Uint8Array },
): Promise<{ ok: true; chemin: string } | { ok: false; erreur: string }> {
  if (!estDans(REPONSES_PPE, input.reponse)) return { ok: false, erreur: "reponse" };
  if (!estDans(RESULTATS_FILTRAGE, input.resultat)) return { ok: false, erreur: "resultat" };
  if (!estPdf(input.preuvePdf)) return { ok: false, erreur: "preuve_pas_pdf" };
  if (input.preuvePdf.length > TAILLE_MAX_PREUVE) return { ok: false, erreur: "preuve_trop_grosse" };
  const { data: d, error: eD } = await svc.from("kyc_dossiers").select("reference,partie_id").eq("id", input.dossierId).maybeSingle();
  if (eD) return { ok: false, erreur: "lecture" };
  if (!d) return { ok: false, erreur: "dossier" };
  // Audit C15 : la preuve ne va que sur la personne de CE dossier (la partie).
  const { data: partie, error: eP } = await svc.from("crm_parties").select("contact_id").eq("id", d.partie_id as string).maybeSingle();
  if (eP) return { ok: false, erreur: "lecture" };
  if (!partie || partie.contact_id !== input.contactId) return { ok: false, erreur: "contact" };
  const chemin = cheminFichier(d.reference as string, "ppe");
  let chiffre: Buffer;
  let maj: Record<string, unknown>;
  try {
    chiffre = chiffrerFichier(Buffer.from(input.preuvePdf), chemin);
    maj = sceller("kyc_dossiers", { ppe_reponse: input.reponse, ppe_reponse_detail: input.detail ?? null, ppe_controle_fait: true, ppe_preuve_chemin: chemin });
  } catch {
    return { ok: false, erreur: "cle_absente" };
  }
  // Refonte KYC, etape 2 (23 dec. 2026) : la trace est ecrite AVANT le depot
  // et les ecritures (action « modification ») ; journal indisponible : rien
  // n'est ecrit (defaut releve a l'inventaire, docs/kyc-refonte/inventaire.md 2.4).
  if (!(await journaliser(svc, { qui: input.qui, objet: "piece", action: "modification", cible_id: input.dossierId, cible_reference: d.reference as string, detail: "depot preuve ppe" }))) {
    return { ok: false, erreur: "journal" };
  }
  const { error: eUp } = await svc.storage.from(BUCKET_CONFORMITE).upload(chemin, chiffre, { contentType: "application/octet-stream", upsert: false });
  if (eUp) return { ok: false, erreur: "depot" };
  const { error: eMaj } = await svc.from("kyc_dossiers").update(maj).eq("id", input.dossierId);
  if (eMaj) {
    // Preuve sans ligne en base : retiree (audit E10).
    const { error: eR } = await svc.storage.from(BUCKET_CONFORMITE).remove([chemin]);
    if (eR) console.error("[conformite/ppe] fichier sans ligne en base, retrait impossible");
    return { ok: false, erreur: `dossier:${eMaj.code ?? "?"}` };
  }
  const { error: eF } = await svc.from("kyc_filtrages").insert({ dossier_id: input.dossierId, contact_id: input.contactId, source: "ppe", resultat: input.resultat, preuve_chemin: chemin });
  if (eF) return { ok: false, erreur: `filtrage:${eF.code ?? "?"}` };
  return { ok: true, chemin };
}
