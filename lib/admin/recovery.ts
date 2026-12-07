// Preuve du lien de mot de passe oublie (etape 1, dec. 2026). Sans elle, une
// personne devant un admin reste ouvert pouvait choisir un nouveau mot de passe
// sans connaitre l'ancien, par la page du lien. La preuve est posee par
// /admin/auth/callback quand Supabase a accepte le lien recu par e-mail, signee
// par un secret du serveur, liee au compte, valable une heure et une seule fois.
import { timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { securityKey } from "@/lib/security/fingerprint";

export const RECOVERY_COOKIE = "mapa_admin_recovery";
const RECOVERY_MAX_AGE_SECONDS = 60 * 60;

const sign = (userId: string, at: number) => securityKey("recovery", `${userId}|${at}`);

export async function openRecovery(userId: string): Promise<void> {
  const at = Date.now();
  (await cookies()).set(RECOVERY_COOKIE, `${at}.${sign(userId, at)}`, {
    httpOnly: true,
    secure: true,
    sameSite: "lax",
    path: "/admin",
    maxAge: RECOVERY_MAX_AGE_SECONDS,
  });
}

export async function recoveryIsOpen(userId: string): Promise<boolean> {
  const [stamp, signature = ""] = ((await cookies()).get(RECOVERY_COOKIE)?.value ?? "").split(".");
  const at = Number(stamp);
  const age = Date.now() - at;
  if (!(at > 0) || age < 0 || age > RECOVERY_MAX_AGE_SECONDS * 1000) return false;
  const [given, expected] = [Buffer.from(signature), Buffer.from(sign(userId, at))];
  return given.length === expected.length && timingSafeEqual(given, expected);
}

export async function closeRecovery(): Promise<void> {
  (await cookies()).delete({ name: RECOVERY_COOKIE, path: "/admin" });
}
