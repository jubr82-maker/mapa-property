// Verification anti-robots (Turnstile) exigee SEULEMENT si les deux cles
// sont configurees. Sans cela, verifyTurnstile refuse tout en production
// (lib/turnstile.ts) et le parcours concerne deviendrait inutilisable. Depuis
// le 28 dec. 2026 (F3), l'agence est prevenue par e-mail quand une cle manque.
import { verifyTurnstile } from "@/lib/turnstile";

export function captchaConfigured(): boolean {
  return Boolean(
    process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY?.trim() && process.env.TURNSTILE_SECRET_KEY?.trim(),
  );
}

export async function verifyCaptchaIfConfigured(
  token: string | null | undefined,
  ip?: string,
): Promise<{ ok: boolean; reason?: "captcha" | "captcha_not_configured" }> {
  if (!captchaConfigured()) {
    if (process.env.NODE_ENV === "production") await (await import("@/lib/forms/alerte-panne")).signalerPanneFormulaire("antirobots_absent");
    return { ok: true, reason: "captcha_not_configured" };
  }
  const ok = await verifyTurnstile(token ?? undefined, ip);
  return ok ? { ok: true } : { ok: false, reason: "captcha" };
}
