// Vue d'un bien (property_views), regle unique de /api/track et de
// /api/track-view (audit du 28 dec. 2026, F29). Une vue compte si le bien est
// publie, une fois par visiteur et par jour, et VUES_PAR_ADRESSE au plus pour
// une meme adresse IP : changer de navigateur ne gonfle plus le compteur.
// Serveur seulement.
import { hitLimit } from "@/lib/rate-limit";
import { isPublishedOffmarketId, lookupPublishedProperty } from "@/lib/published-property-keys";
import { viewFingerprint } from "@/lib/security/fingerprint";
import { safeError } from "@/lib/security/safe-log";
import { supabaseService } from "@/lib/supabase-service";
import { origineMesuree } from "./nettoyer";
import { SESSION_COOKIE_NAME } from "./types";

const JOUR_MS = 86_400_000;
const VUES_PAR_ADRESSE = 5;

/** Adresse IP du visiteur, seulement pour en calculer une empreinte. */
export function adresseIp(req: Request): string {
  return req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || req.headers.get("x-real-ip")?.trim() || "0.0.0.0";
}

/** Cookie de suivi recu : il n'est pose qu'apres l'accord « Statistiques ». */
export function cookieSuiviRecu(req: Request): string | null {
  const m = (req.headers.get("cookie") ?? "").match(new RegExp(`(?:^|;\\s*)${SESSION_COOKIE_NAME}=([^;]+)`));
  return m ? m[1] : null;
}

/** Bien publie, ou bien off-market publie. Liste illisible : la vue est comptee. */
async function bienPublie(id: string): Promise<boolean> {
  if ((await lookupPublishedProperty("fr", id)).kind !== "unknown") return true;
  return (await isPublishedOffmarketId(id)) !== false;
}

/**
 * Compte la vue si elle est valable. Rend false si le bien n'est pas publie :
 * l'appelant n'enregistre alors aucun evenement. Ne leve jamais d'erreur.
 */
export async function compterVue(req: Request, propertyId: unknown, locale: string | null): Promise<boolean> {
  if (typeof propertyId !== "string" || !/^[A-Za-z0-9_-]{1,100}$/.test(propertyId)) return false;
  const ip = adresseIp(req);
  const visiteur = viewFingerprint(ip, req.headers.get("user-agent") ?? "");
  try {
    if (!(await bienPublie(propertyId))) return false;
    if (!visiteur) return true; // sans TRACKING_IP_SALT, aucune empreinte : pas de vue
    const cle = `${propertyId}|${new Date().toISOString().slice(0, 10)}`;
    const limite = { windowMs: JOUR_MS, shared: false };
    if (!(await hitLimit(`${visiteur}|${cle}`, { ...limite, max: 1, namespace: "vue" })).ok) return true;
    if (!(await hitLimit(`${ip}|${cle}`, { ...limite, max: VUES_PAR_ADRESSE, namespace: "vue-adresse" })).ok) return true;
    const { error } = await supabaseService().from("property_views").insert({
      property_id: propertyId,
      visitor_hash: visiteur,
      locale,
      referer: origineMesuree(req.headers.get("referer")),
    });
    // 23505 : deja comptee aujourd'hui. 42P01 : table pas encore creee.
    if (error && error.code !== "23505" && error.code !== "42P01") console.error("[vue-bien] enregistrement refuse", { code: error.code });
  } catch (e) {
    console.error("[vue-bien] erreur", safeError(e));
  }
  return true;
}
