// Notifications web (25 dec. 2026) : appareils inscrits (table
// push_abonnements, SQL 63) et envoi. Le texte est FIXE, choisi dans une liste
// fermee : jamais une donnee de client ni un detail. Sans cles VAPID ou sans
// le SQL 63 : aucun envoi, aucune erreur. Serveur seulement.
import { getTranslations } from "next-intl/server";
import { isAdminEmail, normalizeEmail } from "@/lib/admin/admin-emails";
import { ADMIN_LOCALE } from "@/lib/datetime";
import { chiffrerMessage, deB64u, enteteVapid } from "@/lib/push/chiffrement";
import { supabaseService } from "@/lib/supabase-service";

export const TYPES_NOTIFICATION = ["securite", "vendeur", "publication", "demande"] as const;
export type TypeNotification = (typeof TYPES_NOTIFICATION)[number];

/** Services de notification reconnus (Apple, Google, Mozilla, Microsoft) : le serveur n'appelle rien d'autre. */
const SERVICES = [/^([a-z0-9-]+\.)*push\.apple\.com$/, /^fcm\.googleapis\.com$/, /^updates\.push\.services\.mozilla\.com$/, /^([a-z0-9-]+\.)*notify\.windows\.com$/];
export function endpointValide(v: unknown): v is string {
  if (typeof v !== "string" || v.length > 1000) return false;
  try {
    const u = new URL(v);
    return u.protocol === "https:" && !u.port && !u.username && !u.password && SERVICES.some((r) => r.test(u.hostname));
  } catch {
    return false;
  }
}
/** Page de l'admin ouverte par l'appui. */
export const lienAdminValide = (v: string): boolean => /^\/admin(\/[a-z0-9-]+)*$/.test(v);

export function clesVapid(): { publique: string; privee: string; sujet: string } | null {
  const publique = process.env.VAPID_PUBLIC_KEY?.trim();
  const privee = process.env.VAPID_PRIVATE_KEY?.trim();
  if (!publique || !privee) return null;
  return { publique, privee, sujet: "https://mapaproperty.lu" };
}

export type Appareil = { id: string; compte: string; nom: string; cree_le: string; dernier_envoi_le: string | null };
type Abonnement = Appareil & { endpoint: string; p256dh: string; auth: string };

export async function listerAppareils(): Promise<{ disponible: boolean; appareils: Appareil[] }> {
  const { data, error } = await supabaseService().from("push_abonnements").select("id,compte,nom,cree_le,dernier_envoi_le").is("retire_le", null).order("cree_le", { ascending: false }).limit(50);
  if (error) console.warn("[push] appareils illisibles", { code: error.code });
  return { disponible: !error, appareils: (data ?? []) as Appareil[] };
}

export async function inscrireAppareil(compte: string, a: { endpoint: string; p256dh: string; auth: string; nom: string }): Promise<boolean> {
  if (!endpointValide(a.endpoint) || deB64u(String(a.p256dh)).length !== 65 || deB64u(String(a.auth)).length !== 16) return false;
  const nom = String(a.nom ?? "").replace(/[^\p{L}\p{N} .,-]/gu, "").trim().slice(0, 60) || "Appareil";
  const { error } = await supabaseService().from("push_abonnements").upsert(
    { endpoint: a.endpoint, p256dh: a.p256dh, auth: a.auth, compte: normalizeEmail(compte), nom, retire_le: null, cree_le: new Date().toISOString() },
    { onConflict: "endpoint" },
  );
  return !error;
}

export async function retirerAppareil(id: string): Promise<boolean> {
  const { error } = await supabaseService().from("push_abonnements").update({ retire_le: new Date().toISOString() }).eq("id", id);
  return !error;
}

async function envoyerUn(a: Abonnement, corps: string, cles: NonNullable<ReturnType<typeof clesVapid>>): Promise<boolean> {
  try {
    if (!endpointValide(a.endpoint)) return false;
    const r = await fetch(a.endpoint, {
      method: "POST",
      headers: { authorization: enteteVapid(a.endpoint, cles), "content-encoding": "aes128gcm", "content-type": "application/octet-stream", ttl: "3600", urgency: "high" },
      body: new Uint8Array(chiffrerMessage(corps, a.p256dh, a.auth)),
      redirect: "error",
      signal: AbortSignal.timeout(6000),
    });
    // 404 ou 410 : l'appareil a retire son accord.
    if (r.status === 404 || r.status === 410) await retirerAppareil(a.id);
    if (r.ok) await supabaseService().from("push_abonnements").update({ dernier_envoi_le: new Date().toISOString() }).eq("id", a.id);
    else console.warn("[push] envoi refuse", { statut: r.status });
    return r.ok;
  } catch {
    console.warn("[push] envoi impossible");
    return false;
  }
}

/**
 * Notifie les appareils des administrateurs. `seulement` ou `sauf` : un compte
 * precis (relais). Un compte retire de la liste des admins ne recoit plus
 * rien. Retourne le nombre d'appareils atteints ; jamais d'exception.
 */
export async function notifier(type: TypeNotification, lien: string, cible: { seulement?: string; sauf?: string } = {}): Promise<number> {
  try {
    const cles = clesVapid();
    if (!cles || !lienAdminValide(lien)) return 0;
    const { data, error } = await supabaseService().from("push_abonnements").select("id,compte,nom,cree_le,dernier_envoi_le,endpoint,p256dh,auth").is("retire_le", null).limit(50);
    if (error) {
      console.warn("[push] appareils illisibles, aucune notification", { type, code: error.code });
      return 0;
    }
    const memes = (a: string, b: string) => normalizeEmail(a) === normalizeEmail(b);
    const vises = ((data ?? []) as Abonnement[]).filter((a) => isAdminEmail(a.compte) && (!cible.seulement || memes(a.compte, cible.seulement)) && (!cible.sauf || !memes(a.compte, cible.sauf)));
    if (!vises.length) return 0;
    const t = await getTranslations({ locale: ADMIN_LOCALE, namespace: "admin_alertes_secu" });
    const corps = JSON.stringify({ titre: t("push_titre"), texte: t(`push_${type}`), lien });
    return (await Promise.all(vises.map((a) => envoyerUn(a, corps, cles)))).filter(Boolean).length;
  } catch {
    console.warn("[push] notification impossible", { type });
    return 0;
  }
}
