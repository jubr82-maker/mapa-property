"use server";

// Chantier 2A (dec. 2026) : actions serveur de la conformite, SANS ecran
// (les ecrans viendront au chantier 2B, apres validation du design).
// Admin seulement (liste autorisee + session aal2), verifie en premier.
import { requireAdmin } from "@/lib/admin/require-admin";
import { logAdminAuthEvent } from "@/lib/admin/auth-log";
import { alerteOuverte, blocageAffaire, chargerAffaire } from "@/lib/conformite/donnees";
import { enregistrerControlePpe } from "@/lib/conformite/ppe";
import type { Signature } from "@/lib/conformite/regles";
import { chargerReglagesTraduction, estLangueDoc, genererDocumentsClient, type LangueDoc } from "@/lib/conformite/documents/generer";
import { journaliser } from "@/lib/conformite/journal";
import { estDans, REPONSES_PPE, RESULTATS_FILTRAGE, STATUTS_AFFAIRE, type StatutAffaire } from "@/lib/conformite/listes";
import { envoyerDocumentsAJulien } from "@/lib/conformite/mail";
import { supabaseService } from "@/lib/supabase-service";

/** Codes de refus : l'ecran (chantier 2B) les traduit avec next-intl. */
export type RaisonRefusEnvoi =
  | "interdit"
  | "saisie"
  | "introuvable"
  | "partie_introuvable"
  | "traduction_non_validee"
  | "champs_manquants"
  | "journal"
  | "destinataire_refuse"
  | "envoi_echoue"
  | "texte_provisoire";
/** `texte` : texte a valider trouve dans un document (audit A44). */
export type ResultatEnvoiDocuments = { ok: true; documents: string[] } | { ok: false; raison: RaisonRefusEnvoi; texte?: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Prepare les documents d'une partie (questionnaire, pieces, notice) et les
 * envoie a Julien, qui les transmet lui-meme au client. Jamais au client.
 */
export async function envoyerDocumentsClientAction(input: { affaireId: string; partieId: string; langue?: string }): Promise<ResultatEnvoiDocuments> {
  const admin = await requireAdmin();
  if (!admin.ok) return { ok: false, raison: "interdit" };
  if (!input || !UUID.test(String(input.affaireId)) || !UUID.test(String(input.partieId))) return { ok: false, raison: "saisie" };
  const langue: LangueDoc | undefined = input.langue === undefined ? undefined : estLangueDoc(input.langue) ? input.langue : "fr";
  const qui = admin.user.email ?? "inconnu";
  const svc = supabaseService();

  const a = await chargerAffaire(svc, input.affaireId);
  if (!a.ok) return { ok: false, raison: "introuvable" };
  const docs = await genererDocumentsClient(a.valeur, input.partieId, { langue, reglages: await chargerReglagesTraduction(svc) });
  if (!docs.ok) return docs.erreur === "texte_provisoire" ? { ok: false, raison: docs.erreur, texte: docs.texte } : { ok: false, raison: docs.erreur };

  // Journal juste avant l'envoi : un document refuse plus haut n'est jamais note comme envoye. Sans journal, rien ne part.
  const tracee = await journaliser(svc, { qui, objet: "envoi_documents", action: "envoi", cible_reference: a.valeur.affaire.reference, cible_id: input.partieId });
  if (!tracee) return { ok: false, raison: "journal" };

  const r = await envoyerDocumentsAJulien(svc, { affaire: a.valeur, partieId: input.partieId, langue: docs.langue, fichiers: docs.fichiers, envoyePar: qui });
  if (!r.ok) return { ok: false, raison: r.erreur === "destinataire_refuse" || r.erreur === "partie_introuvable" ? r.erreur : "envoi_echoue" };
  return { ok: true, documents: docs.fichiers.map((f) => f.nom) };
}

/**
 * Nouvelle saisie du code a 6 chiffres juste avant l'export AED : Supabase
 * date alors la methode "totp" de la session (verifiee par la route
 * d'export, moins de 10 minutes). Admin seulement, verifie en premier.
 */
export async function reverifierCodeAction(code: string): Promise<{ ok: true } | { ok: false; raison: "interdit" | "code" | "aucun_code" | "echec" }> {
  const admin = await requireAdmin();
  if (!admin.ok) return { ok: false, raison: "interdit" };
  const propre = String(code ?? "").replace(/\s+/g, "").slice(0, 6);
  if (!/^\d{6}$/.test(propre)) return { ok: false, raison: "code" };
  const { data } = await admin.supabase.auth.mfa.listFactors();
  const facteur = (data?.totp ?? []).find((f) => f.status === "verified");
  if (!facteur) return { ok: false, raison: "aucun_code" };
  const defi = await admin.supabase.auth.mfa.challenge({ factorId: facteur.id });
  if (defi.error) return { ok: false, raison: "echec" };
  const verif = await admin.supabase.auth.mfa.verify({ factorId: facteur.id, challengeId: defi.data.id, code: propre });
  await logAdminAuthEvent({ event: "mfa", success: !verif.error, email: admin.user.email, reason: verif.error ? "code" : "reverification_export" });
  return verif.error ? { ok: false, raison: "code" } : { ok: true };
}

const SIGNATURE_DU_STATUT: Partial<Record<StatutAffaire, Signature>> = { compromis_signe: "compromis", bail_signe: "bail", acte_signe: "acte" };

/**
 * Seul chemin du site pour changer le statut d'une affaire. Passer a
 * « compromis signe », « bail signe » ou « acte signe » est REFUSE tant que
 * la regle de blocage donne une raison (dossier non valide, piece bloquante
 * manquante, filtrage absent ou trop ancien, alerte ouverte...). Les raisons
 * sont rendues en francais simple, avec les references seulement.
 */
export async function changerStatutAffaireAction(input: { affaireId: string; statut: string }): Promise<
  { ok: true } | { ok: false; raison: "interdit" | "saisie" | "introuvable" | "journal" | "echec" } | { ok: false; raison: "bloque"; raisons: string[] }
> {
  const admin = await requireAdmin();
  if (!admin.ok) return { ok: false, raison: "interdit" };
  if (!input || !UUID.test(String(input.affaireId)) || !estDans(STATUTS_AFFAIRE, input.statut)) return { ok: false, raison: "saisie" };
  const svc = supabaseService();
  const signature = SIGNATURE_DU_STATUT[input.statut];
  if (signature) {
    const a = await chargerAffaire(svc, input.affaireId);
    if (!a.ok) return { ok: false, raison: a.erreur === "lecture" ? "echec" : "introuvable" };
    // Alerte ouverte : comptee par la cle de service, sans dire laquelle.
    // Lecture impossible (audit IA17) : pas de signature.
    const alerte = await alerteOuverte(svc, input.affaireId);
    if (alerte === null) return { ok: false, raison: "echec" };
    const raisons = blocageAffaire(a.valeur, signature, { alerteOuverte: alerte });
    if (raisons.length) return { ok: false, raison: "bloque", raisons };
  }
  const { data: lue, error: eLue } = await svc.from("crm_affaires").select("reference,statut").eq("id", input.affaireId).maybeSingle();
  if (eLue) return { ok: false, raison: "echec" };
  if (!lue) return { ok: false, raison: "introuvable" };
  // Journal d'abord (audit C13) : qui, quelle affaire, quel statut.
  const tracee = await journaliser(svc, { qui: admin.user.email ?? "inconnu", objet: "affaire", action: "modification", cible_id: input.affaireId, cible_reference: String(lue.reference), detail: `statut:${String(lue.statut)}>${input.statut}` });
  if (!tracee) return { ok: false, raison: "journal" };
  // Lignes changees verifiees (audit C11) : zero ligne n'est pas une reussite.
  const { data: ecrites, error } = await svc.from("crm_affaires").update({ statut: input.statut }).eq("id", input.affaireId).select("id");
  if (error) return { ok: false, raison: "echec" };
  return ecrites?.length ? { ok: true } : { ok: false, raison: "introuvable" };
}

/**
 * Personne politiquement exposee : reponse du client, case « controle fait »
 * et depot de la preuve PDF (chiffree, espace prive). Admin seulement.
 */
export async function enregistrerControlePpeAction(form: FormData): Promise<{ ok: true } | { ok: false; raison: string }> {
  const admin = await requireAdmin();
  if (!admin.ok) return { ok: false, raison: "interdit" };
  const dossierId = String(form.get("dossierId") ?? "");
  const contactId = String(form.get("contactId") ?? "");
  const reponse = String(form.get("reponse") ?? "");
  const resultat = String(form.get("resultat") ?? "");
  const fichier = form.get("preuve");
  if (!UUID.test(dossierId) || !UUID.test(contactId) || !(fichier instanceof Blob)) return { ok: false, raison: "saisie" };
  if (!estDans(REPONSES_PPE, reponse) || !estDans(RESULTATS_FILTRAGE, resultat)) return { ok: false, raison: "saisie" };
  const r = await enregistrerControlePpe(supabaseService(), {
    qui: admin.user.email ?? "inconnu",
    dossierId,
    contactId,
    reponse,
    resultat,
    detail: typeof form.get("detail") === "string" ? String(form.get("detail")).slice(0, 2000) : null,
    preuvePdf: new Uint8Array(await fichier.arrayBuffer()),
  });
  return r.ok ? { ok: true } : { ok: false, raison: r.erreur };
}
