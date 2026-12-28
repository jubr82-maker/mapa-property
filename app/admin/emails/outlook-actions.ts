"use server";

// Modele d'e-mail vers Outlook (C2, 27 dec. 2026) : session admin d'abord,
// texte enregistre du modele, puis copie ou depot dans les Brouillons.
// Aucun e-mail n'est envoye d'ici.
import type { EmailACopier, ReponseDepot } from "@/components/admin/BrouillonOutlook";
import { requireAdmin, type RequireAdminResult } from "@/lib/admin/require-admin";
import { sql60Present } from "@/lib/crm/liste-enrichie";
import { bienSelection, chargerBiensSelection, texteDuModele } from "@/lib/email/campagnes";
import { lireSaisie, modelePourOutlook } from "@/lib/email/modele-outlook";
import { estLangueEmail, estModele, estVersionEmail, texteValide } from "@/lib/email/modeles-clients";
import { deposerBrouillon, type EmailPret } from "@/lib/email/outlook";
import { logSensitive } from "@/lib/security/journal";
import { supabaseService } from "@/lib/supabase-service";

type Admin = Extract<RequireAdminResult, { ok: true }>;
type Pret ={ ok: true; email: EmailPret; qui: string | undefined } | { ok: false; erreur: string };

/** `admin` : session deja verifiee par l'action qui appelle. */
async function preparer(admin: Admin, id: string, langue: string, version: string, saisie: unknown): Promise<Pret> {
  if (!estModele(id) || !estLangueEmail(langue) || !estVersionEmail(version)) return { ok: false, erreur: "introuvable" };
  const s = lireSaisie(saisie);
  if (!s) return { ok: false, erreur: "destinataire" };
  const sb = supabaseService();
  // Sans le SQL 60 : les textes valides du projet.
  const texte = (await sql60Present(sb)) ? (await texteDuModele(sb, id, langue, version))?.texte : (texteValide(id, langue, version) ?? texteValide(id, langue));
  if (!texte) return { ok: false, erreur: "introuvable" };
  const details = id === "selection" ? await chargerBiensSelection(sb, s.biens) : new Map();
  if (!details) return { ok: false, erreur: "lecture" };
  const biens = [...details.values()].map((b) => bienSelection(b, langue)).filter((b) => b !== null);
  const r = modelePourOutlook(id, langue, texte, s, biens);
  return r.ok ? { ok: true, email: r.email, qui: admin.user.email } : { ok: false, erreur: r.raison };
}

export async function copierModeleAction(id: string, langue: string, version: string, saisie: unknown): Promise<EmailACopier> {
  const admin = await requireAdmin();
  if (!admin.ok) return { ok: false, erreur: "session" };
  const p = await preparer(admin, id, langue, version, saisie);
  return p.ok ? { ok: true, to: p.email.to, objet: p.email.objet, html: p.email.html, text: p.email.text } : p;
}

export async function deposerModeleAction(id: string, langue: string, version: string, saisie: unknown): Promise<ReponseDepot> {
  const admin = await requireAdmin();
  if (!admin.ok) return { ok: false, erreur: "session" };
  const p = await preparer(admin, id, langue, version, saisie);
  if (!p.ok) return p;
  const r = await deposerBrouillon(p.email);
  if (!r.ok) return { ok: false, erreur: r.raison };
  await logSensitive({ actor: p.qui, action: "email", detail: "brouillon_outlook", target: "settings", id });
  return { ok: true };
}
