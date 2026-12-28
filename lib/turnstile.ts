import { safeError } from "@/lib/security/safe-log";

/** Cloudflare muet (F21, 28 dec. 2026) : refus apres ce delai, le visiteur peut recommencer. */
const DELAI_MS = 6_000;

/**
 * Le jeton vient-il d'une page de notre site (D12) ? Controle en ligne seulement ;
 * une reponse sans `hostname` est acceptee, Cloudflare a deja verifie le jeton.
 */
function hoteAttendu(hote: string | undefined): boolean {
  if (process.env.VERCEL_ENV !== "production" || !hote) return true;
  let site = "mapaproperty.lu";
  try {
    site = new URL(process.env.NEXT_PUBLIC_SITE_URL ?? "").hostname.replace(/^www\./, "");
  } catch {
    // Adresse du site non reglee : celle de l'agence.
  }
  return ["mapaproperty.lu", site].some((s) => hote === s || hote.endsWith(`.${s}`));
}

export async function verifyTurnstile(
  token: string | undefined,
  ip?: string,
): Promise<boolean> {
  const secret = process.env.TURNSTILE_SECRET_KEY?.trim();
  if (!secret) {
    if (process.env.NODE_ENV === "production") {
      // F3 : le refus est dit au visiteur et l'agence est prevenue.
      await (await import("@/lib/forms/alerte-panne")).signalerPanneFormulaire("antirobots_refus");
      return false;
    }
    return true;
  }
  if (!token) return false;
  try {
    const formData = new URLSearchParams({ secret, response: token });
    if (ip) formData.append("remoteip", ip);
    const res = await fetch(
      "https://challenges.cloudflare.com/turnstile/v0/siteverify",
      {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: formData,
        signal: AbortSignal.timeout(DELAI_MS),
      },
    );
    const data = (await res.json()) as {
      success?: boolean;
      hostname?: string;
      "error-codes"?: string[];
    };
    if (!data.success) {
      console.error("[turnstile] siteverify failed", data["error-codes"]);
      return false;
    }
    if (!hoteAttendu(data.hostname)) {
      console.error("[turnstile] jeton d'un autre site");
      return false;
    }
    return true;
  } catch (err) {
    console.error("[turnstile] verify failed", safeError(err));
    return false;
  }
}

export function clientIp(req: Request): string | undefined {
  const fwd = req.headers.get("x-forwarded-for");
  if (fwd) return fwd.split(",")[0]?.trim() || undefined;
  const real = req.headers.get("x-real-ip");
  return real?.trim() || undefined;
}
