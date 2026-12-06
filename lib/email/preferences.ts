// Preferences e-mail des contacts externes (etape 0, dec. 2026). Chaque
// e-mail envoye a un contact externe porte en bas un lien personnel vers sa
// page de preferences : /<langue>/preferences-email/<jeton>. Le jeton est
// aleatoire (24 octets, impossible a deviner) et propre a l'adresse.
// Table public.email_preferences (SQL 44, RLS admin) ; la page publique lit
// et ecrit par jeton seulement, via les fonctions serveur
// email_preferences_get et email_preferences_set (SQL 44).
// Best effort : table absente, l'e-mail part sans le lien.
import { randomBytes } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { supabaseService } from "@/lib/supabase-service";

/** Sujets proposes ; par defaut tout est coche. */
export const EMAIL_TOPICS = ["biens", "offmarket", "journal", "marche"] as const;
export type EmailTopic = (typeof EMAIL_TOPICS)[number];

export const PREFERENCES_PATH = "/preferences-email";
const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? "https://mapaproperty.lu";

export function newPreferenceToken(): string {
  return randomBytes(24).toString("base64url");
}

export function isPreferenceToken(v: unknown): v is string {
  return typeof v === "string" && /^[A-Za-z0-9_-]{32}$/.test(v);
}

export function preferencesUrl(token: string, locale: string): string {
  const l = locale === "en" || locale === "de" ? locale : "fr";
  return `${SITE_URL}/${l}${PREFERENCES_PATH}/${token}`;
}

export function cleanTopics(v: unknown): EmailTopic[] {
  return Array.isArray(v) ? EMAIL_TOPICS.filter((t) => v.includes(t)) : [];
}

/** Jeton de l'adresse (cree a la premiere utilisation), ou null. */
export async function ensurePreferenceToken(email: string, db: SupabaseClient = supabaseService()): Promise<string | null> {
  const address = String(email ?? "").trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address)) return null;
  try {
    const found = await db.from("email_preferences").select("token").eq("email", address).maybeSingle();
    if (found.error) return null;
    const existing = (found.data as { token?: string } | null)?.token;
    if (isPreferenceToken(existing)) return existing;
    const token = newPreferenceToken();
    const ins = await db.from("email_preferences").insert({ email: address, token, topics: [...EMAIL_TOPICS] });
    if (!ins.error) return token;
    // Cree entre-temps par un autre envoi : on relit.
    const again = await db.from("email_preferences").select("token").eq("email", address).maybeSingle();
    const t = (again.data as { token?: string } | null)?.token;
    return isPreferenceToken(t) ? t : null;
  } catch {
    return null;
  }
}

export type PreferenceView = { emailMasked: string; topics: EmailTopic[]; unsubscribedAll: boolean; unsubscribedAt: string | null };

/** Phrase et lien ajoutes en bas des e-mails externes (texte et HTML). */
export const PREFERENCES_FOOTER: Record<"fr" | "en" | "de", { note: string; label: string }> = {
  fr: { note: "Vous recevez cet e-mail suite à votre demande sur mapaproperty.lu.", label: "Gérer mes préférences ou me désinscrire" },
  en: { note: "You receive this e-mail following your request on mapaproperty.lu.", label: "Manage my preferences or unsubscribe" },
  de: { note: "Sie erhalten diese E-Mail aufgrund Ihrer Anfrage auf mapaproperty.lu.", label: "Einstellungen verwalten oder abmelden" },
};
