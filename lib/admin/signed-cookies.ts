// Cookies de l'admin signes par le serveur (audit du 28 dec. 2026, C1 et C2) :
// activite de la session et tentative de Passkey. Avant, une valeur inventee
// dans le navigateur etait acceptee : une session copiee restait ouverte bien
// apres les 30 minutes. Format : "<valeur>.<signature>". Une signature fausse
// vaut une absence de cookie : elle ne peut que refuser, jamais ouvrir.
// Serveur seulement.
import { timingSafeEqual } from "node:crypto";
import { securityKey } from "@/lib/security/fingerprint";

type Usage = "admin-presence" | "passkey-attempt";

export function signValue(usage: Usage, value: string): string {
  return `${value}.${securityKey(usage, value)}`;
}

/** Valeur signee par ce serveur, sinon undefined. */
export function openSigned(usage: Usage, raw: string | undefined): string | undefined {
  const i = raw?.lastIndexOf(".") ?? -1;
  if (!raw || i <= 0) return undefined;
  const value = raw.slice(0, i);
  const [given, expected] = [Buffer.from(raw.slice(i + 1)), Buffer.from(securityKey(usage, value))];
  return given.length === expected.length && timingSafeEqual(given, expected) ? value : undefined;
}

/** Tentative de Passkey ouverte par ce serveur ("<uuid>.<ms>", signee) il y a moins de `maxAgeMs`. */
export function passkeyAttemptIsOpen(raw: string | undefined, maxAgeMs: number, now = Date.now()): boolean {
  const at = Number(openSigned("passkey-attempt", raw)?.split(".")[1] ?? 0);
  return at > 0 && at <= now && now - at < maxAgeMs;
}
