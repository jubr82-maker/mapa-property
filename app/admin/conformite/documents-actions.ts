"use server";

// Espace conformite (dec. 2026) : depot de la version signee d'un document
// du gerant (nomination, politique, evaluation des risques). Administrateur
// seulement (liste autorisee + double authentification, la meme regle que
// is_mapa_admin() dans la base), verifie EN PREMIER.
//
//   1. garde administrateur ;
//   2. validation : document, date de signature (jamais dans le futur),
//      signataire, fichier PDF, JPEG ou PNG de 4 Mo au plus (lu dans son
//      contenu, jamais dans son nom) ;
//   3. ligne au journal des acces AVANT toute ecriture (refus si indisponible) ;
//   4. fichier chiffre (AES-256-GCM, lib/conformite/fichiers.ts) puis depose
//      dans l'espace prive « conformite » ;
//   5. ligne dans conformite_documents_signes (SQL 52), puis date reportee
//      dans conformite_reglages : le compteur AED se met a jour.
// Journaux : codes d'erreur seulement, jamais de nom ni de contenu.
import { requireAdmin } from "@/lib/admin/require-admin";
import { erreurSchema } from "@/lib/conformite/ecrans/espace";
import { typeFichier } from "@/lib/conformite/ecrans/dossier";
import { majReglagesDepot, TAILLE_MAX_SIGNE, validerDepot, type ErreurDepot } from "@/lib/conformite/ecrans/signatures";
import { BUCKET_CONFORMITE, cheminDocumentSigne, chiffrerFichier } from "@/lib/conformite/fichiers";
import { journaliser } from "@/lib/conformite/journal";
import { supabaseService } from "@/lib/supabase-service";

export type ResultatDepot =
  | { ok: true; signeLe: string; signataire: string }
  | { ok: false; raison: "interdit" | ErreurDepot | "journal" | "cle" | "stockage" | "sql" | "reglages" | "echec" };

export async function deposerDocumentSigneAction(form: FormData): Promise<ResultatDepot> {
  const admin = await requireAdmin();
  if (!admin.ok) return { ok: false, raison: "interdit" };
  const v = validerDepot({ document: form.get("document"), signe_le: form.get("signe_le"), signataire: form.get("signataire"), version: form.get("version") });
  if (!v.ok) return { ok: false, raison: v.erreur };
  const fichier = form.get("fichier");
  if (!(fichier instanceof Blob) || fichier.size === 0) return { ok: false, raison: "fichier" };
  if (fichier.size > TAILLE_MAX_SIGNE) return { ok: false, raison: "fichier_trop_gros" };
  const contenu = Buffer.from(await fichier.arrayBuffer());
  const type = typeFichier(contenu);
  if (!type) return { ok: false, raison: "fichier" };

  const svc = supabaseService();
  const d = v.valeur;
  const trace = await journaliser(svc, { qui: admin.user.email ?? "inconnu", objet: "registre", action: "creation", detail: `document_signe:${d.document}` });
  if (!trace) return { ok: false, raison: "journal" };

  const chemin = cheminDocumentSigne(d.document);
  let chiffre: Buffer;
  try {
    chiffre = chiffrerFichier(contenu, chemin);
  } catch {
    return { ok: false, raison: "cle" };
  }
  const { error: eDepot } = await svc.storage.from(BUCKET_CONFORMITE).upload(chemin, chiffre, { contentType: "application/octet-stream", upsert: false });
  if (eDepot) {
    console.error("[conformite/document-signe] depot impossible");
    return { ok: false, raison: "stockage" };
  }
  const { error: eLigne } = await svc.from("conformite_documents_signes").insert({
    document: d.document,
    signe_le: d.signe_le,
    signataire: d.signataire,
    version: d.version,
    fichier_chemin: chemin,
    fichier_type: type.mime,
    fichier_octets: contenu.length,
    depose_par: (admin.user.email ?? "inconnu").toLowerCase().slice(0, 200),
  });
  if (eLigne) {
    // Sans ligne en base, le fichier qui vient d'etre range serait introuvable :
    // il est retire (audit E26). Un depot precedent n'est jamais touche.
    const { error: eRetrait } = await svc.storage.from(BUCKET_CONFORMITE).remove([chemin]);
    console.error("[conformite/document-signe] enregistrement impossible", { code: eLigne.code });
    if (eRetrait) console.error("[conformite/document-signe] fichier sans ligne en base, retrait impossible");
    else await journaliser(svc, { qui: admin.user.email ?? "inconnu", objet: "registre", action: "modification", detail: `fichier_retire:${chemin}` });
    return { ok: false, raison: erreurSchema(eLigne.code) ? "sql" : "echec" };
  }
  const { error: eReglages } = await svc.from("conformite_reglages").update(majReglagesDepot(d)).eq("id", 1);
  if (eReglages) {
    console.error("[conformite/document-signe] date non reportee", { code: eReglages.code });
    return { ok: false, raison: "reglages" };
  }
  return { ok: true, signeLe: d.signe_le, signataire: d.signataire };
}
