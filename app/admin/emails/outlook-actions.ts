"use server";

// Modele d'e-mail vers Outlook (C2, 27 dec. 2026) : session admin d'abord,
// texte enregistre du modele, puis copie ou depot dans les Brouillons.
// Aucun e-mail n'est envoye d'ici.
import type { EmailACopier, ReponseDepot } from "@/components/admin/BrouillonOutlook";
import { requireAdmin, type RequireAdminResult } from "@/lib/admin/require-admin";
import { sql60Present } from "@/lib/crm/liste-enrichie";
import { getTranslations } from "next-intl/server";
import { empreinteEmail, ouvrir } from "@/lib/conformite/chiffrement";
import { ajouterNoteImport } from "@/lib/crm/contacts";
import { aRefuse } from "@/lib/crm/vendeurs";
import { ADMIN_LOCALE } from "@/lib/datetime";
import { bienSelection, chargerBiensSelection, texteDuModele } from "@/lib/email/campagnes";
import { nomDocument } from "@/lib/email/documents-client";
import { lireSaisie, modelePourOutlook } from "@/lib/email/modele-outlook";
import { estLangueEmail, estModele, estVersionEmail, modele, sujetDuModele, texteValide } from "@/lib/email/modeles-clients";
import { deposerBrouillon, outlookActif, type EmailPret } from "@/lib/email/outlook";
import { sujetRefuse } from "@/lib/email/preferences";
import { logSensitive } from "@/lib/security/journal";
import { supabaseService } from "@/lib/supabase-service";

type Admin = Extract<RequireAdminResult, { ok: true }>;
type Pret = { ok: true; email: EmailPret; qui: string | undefined } | { ok: false; erreur: string };
const HEURE_MS = 60 * 60_000;

/** L'e-mail prepare est note sur la fiche de cette adresse, une fois par heure au plus (copier puis ouvrir). Best effort. */
async function noterFiche(email: string, id: string, qui: string | undefined): Promise<void> {
  try {
    const sb = supabaseService();
    const empreinte = empreinteEmail(email);
    if (!empreinte) return;
    const t = await getTranslations({ locale: ADMIN_LOCALE, namespace: "admin_outlook" });
    const texte = t("note_fiche", { modele: modele(id)?.nom ?? id });
    const { data: fiches } = await sb.from("crm_contacts").select("id").eq("empreinte_email", empreinte).is("fusionne_dans", null).limit(20);
    for (const f of (fiches ?? []) as { id: string }[]) {
      const { data: notes } = await sb.from("crm_historique").select("texte").eq("contact_id", f.id).eq("type_echange", "note").gte("le", new Date(Date.now() - HEURE_MS).toISOString()).limit(50);
      if (((notes ?? []) as { texte: string | null }[]).some((n) => ouvrir("crm_historique", n).texte === texte)) continue;
      await ajouterNoteImport(sb, qui ?? "admin", f.id, texte, new Date().toISOString());
    }
  } catch {
    console.warn("[outlook] fiche non notee");
  }
}

/** `admin` : session deja verifiee par l'action qui appelle. */
async function preparer(admin: Admin, id: string, langue: string, version: string, saisie: unknown): Promise<Pret> {
  if (!estModele(id) || !estLangueEmail(langue) || !estVersionEmail(version)) return { ok: false, erreur: "introuvable" };
  const s = lireSaisie(saisie);
  if (!s) return { ok: false, erreur: "destinataire" };
  // Sans l'adresse, un refus ne peut pas etre verifie.
  if (!s.email) return { ok: false, erreur: "adresse" };
  const sb = supabaseService();
  // Meme regle que les envois du site : un « non » vaut aussi pour un e-mail prepare a la main.
  const refus = (await aRefuse(sb, s.email, empreinteEmail)) || (await sujetRefuse(sb, s.email, sujetDuModele(id) ?? null));
  if (refus) return refus === "illisible" ? { ok: false, erreur: "verification" } : { ok: false, erreur: "refus" };
  // Sans le SQL 60 : les textes valides du projet.
  const texte = (await sql60Present(sb)) ? (await texteDuModele(sb, id, langue, version))?.texte : (texteValide(id, langue, version) ?? texteValide(id, langue));
  if (!texte) return { ok: false, erreur: "introuvable" };
  const details = id === "selection" ? await chargerBiensSelection(sb, s.biens) : new Map();
  if (!details) return { ok: false, erreur: "lecture" };
  const biens = [...details.values()].map((b) => bienSelection(b, langue)).filter((b) => b !== null);
  const r = modelePourOutlook(id, langue, texte, s, biens, await nomDocument(s.piece, langue));
  return r.ok ? { ok: true, email: r.email, qui: admin.user.email } : { ok: false, erreur: r.raison };
}

export async function copierModeleAction(id: string, langue: string, version: string, saisie: unknown): Promise<EmailACopier> {
  const admin = await requireAdmin();
  if (!admin.ok) return { ok: false, erreur: "session" };
  const p = await preparer(admin, id, langue, version, saisie);
  if (!p.ok) return p;
  await noterFiche(p.email.to, id, p.qui);
  await logSensitive({ actor: p.qui, action: "email", detail: "copie_outlook", target: "settings", id });
  return { ok: true, to: p.email.to, objet: p.email.objet, html: p.email.html, text: p.email.text };
}

export async function deposerModeleAction(id: string, langue: string, version: string, saisie: unknown): Promise<ReponseDepot> {
  const admin = await requireAdmin();
  if (!admin.ok) return { ok: false, erreur: "session" };
  if (!outlookActif()) return { ok: false, erreur: "eteint" };
  const p = await preparer(admin, id, langue, version, saisie);
  if (!p.ok) return p;
  const r = await deposerBrouillon(p.email);
  if (!r.ok) return { ok: false, erreur: r.raison };
  await noterFiche(p.email.to, id, p.qui);
  await logSensitive({ actor: p.qui, action: "email", detail: "brouillon_outlook", target: "settings", id });
  return { ok: true };
}
