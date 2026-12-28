// Anti-robots non regle sur le site en ligne (audit F3, 28 dec. 2026). La
// connexion a l'admin reste possible, sinon une cle oubliee dans Vercel
// enfermerait Julien dehors, mais il est prevenu par e-mail, une fois par jour.
import { sendAdminAlert } from "@/lib/pilotage/alerts";
import { hitLimit } from "@/lib/rate-limit";

export async function signalerCaptchaAbsent(reason: string | undefined): Promise<void> {
  if (reason !== "captcha_not_configured" || process.env.VERCEL_ENV !== "production") return;
  if (!(await hitLimit("site", { windowMs: 24 * 60 * 60_000, max: 1, namespace: "captcha-absent" })).ok) return;
  await sendAdminAlert("captcha_absent", {});
}
