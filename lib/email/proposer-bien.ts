// « Proposer » un bien depuis la fiche d'un contact (audit du 28 dec. 2026,
// G2). Serveur seulement, apres la garde admin. Le message part de la
// messagerie de Julien : le site verifie donc ICI, avant de le preparer, que
// la personne peut le recevoir (meme regle que les campagnes, plus la page de
// preferences), et y met toujours son lien personnel de desinscription.
// Moindre doute (lecture en panne, cle absente) : rien n'est prepare.
import type { SupabaseClient } from "@supabase/supabase-js";
import { getTranslations } from "next-intl/server";
import { empreinteEmail } from "@/lib/conformite/chiffrement";
import { chargerContactsEnrichis, faitsEnvoi } from "@/lib/crm/liste-enrichie";
import { aRefuse } from "@/lib/crm/vendeurs";
import { getLocalizedField } from "@/lib/i18n-field";
import { localePage } from "@/lib/email/jetons";
import { emailClient } from "@/lib/email/layout";
import { langueEmailDe } from "@/lib/email/modeles-clients";
import { ensurePreferenceToken, preferencesUrl, PREFERENCES_FOOTER, sujetRefuse } from "@/lib/email/preferences";
import { peutRecevoir, type RaisonRegle } from "@/lib/email/regles-envoi";

export type RefusProposition = RaisonRegle | "verification_impossible";
type LangueSite = "fr" | "en" | "de";
type Destinataire = { email: string | null; langue: LangueSite };

/** Le contact peut-il recevoir une proposition ? Sans adresse : le bien peut seulement etre note dans l'historique. */
export async function verifierProposition(svc: SupabaseClient, ref: string, maintenant = new Date()): Promise<({ ok: true } & Destinataire) | { ok: false; erreur: RefusProposition }> {
  const doute = { ok: false, erreur: "verification_impossible" } as const;
  try {
    const e = await chargerContactsEnrichis(svc, [ref], maintenant);
    const l = e.lignes[0];
    if (!l || !e.cle || !e.sql60 || e.contacts.get(l.id)?.illisibles.length) return doute;
    const verdict = peutRecevoir("proposition-bien", { ...faitsEnvoi(l), email: true }, maintenant);
    if (!verdict.ok) return { ok: false, erreur: verdict.raison };
    if (l.email) {
      const refus = (await aRefuse(svc, l.email, empreinteEmail)) || (await sujetRefuse(svc, l.email, "biens"));
      if (refus) return refus === "illisible" ? doute : { ok: false, erreur: "refus" };
    }
    return { ok: true, email: l.email, langue: localePage(langueEmailDe(l.langue)) };
  } catch {
    return doute;
  }
}

/** Texte du message, dans la langue du contact. Le lien de desinscription est obligatoire. */
export async function messageBien(o: { langue: LangueSite; titre: string; ref: string; jeton: string }): Promise<{ sujet: string; texte: string }> {
  const t = await getTranslations({ locale: o.langue, namespace: "admin_contacts" });
  // Pas de phrase « suite a votre demande sur le site » : elle peut etre fausse pour un contact du CRM.
  const preferences = { url: preferencesUrl(o.jeton, o.langue), label: PREFERENCES_FOOTER[o.langue].label, note: "" };
  const { text } = emailClient({ lang: o.langue, corps: t("mail_bien_corps", { titre: o.titre, ref: o.ref }), preferences });
  return { sujet: t("mail_bien_sujet", { ref: o.ref }), texte: text.replace(/\n{3,}/g, "\n\n") };
}

/** Verifie le contact et le bien, puis prepare le message. `mailto` null : contact sans adresse. */
export async function preparerProposition(svc: SupabaseClient, ref: string, bienRef: string): Promise<{ ok: true; mailto: string | null } | { ok: false; erreur: RefusProposition | "lien_desinscription" | "bien" | "lecture" }> {
  const v = await verifierProposition(svc, ref);
  if (!v.ok) return v;
  const { data: bien, error } = await svc.from("properties").select("title_fr,title_en,title_de").eq("reference", bienRef).eq("is_published", true).maybeSingle();
  if (error) return { ok: false, erreur: "lecture" };
  if (!bien) return { ok: false, erreur: "bien" };
  if (!v.email) return { ok: true, mailto: null };
  const jeton = await ensurePreferenceToken(v.email, svc);
  if (!jeton) return { ok: false, erreur: "lien_desinscription" };
  const m = await messageBien({ langue: v.langue, titre: getLocalizedField(bien as Record<string, unknown>, "title", v.langue) || bienRef, ref: bienRef, jeton });
  const adresse = encodeURIComponent(v.email.trim()).replace("%40", "@");
  return { ok: true, mailto: `mailto:${adresse}?subject=${encodeURIComponent(m.sujet)}&body=${encodeURIComponent(m.texte)}` };
}
