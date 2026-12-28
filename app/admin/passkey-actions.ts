"use server";

// Passkeys de l'admin (oct. 2026, entierement cote serveur depuis l'etape 1 de
// dec. 2026). Le navigateur n'affiche que la fenetre d'empreinte ou Face ID
// (lib/admin/webauthn-browser.ts) : il recoit un defi et renvoie la reponse
// signee. La session est ouverte ici, dans des cookies que le code de la page
// ne peut pas lire (lib/admin/session-cookie.ts) :
//  - avant la fenetre : appareil non bloque, Turnstile, puis defi Supabase ;
//  - apres la fenetre : reponse verifiee par Supabase, compte de la liste
//    admin, sinon deconnexion,
//    puis journal. Le niveau d'assurance n'est JAMAIS decide ici : il est
//    lu dans le jeton emis par Supabase, valide par getUser(). Si Supabase
//    attribue aal1 a la session, le proxy exige ensuite le code a 6
//    chiffres (lib/admin/admin-access.ts) ;
//  - gestion (nom, journal d'ajout, suppression) : session admin aal2.

import { createSupabaseServerClient } from "@/lib/supabase-ssr-server";
import { isAdminEmail } from "@/lib/admin/admin-emails";
import { assertAdminAction } from "@/lib/admin/require-admin";
import { logAdminAuthEvent } from "@/lib/admin/auth-log";
import { resetAdminActivity } from "@/lib/admin/activity";
import { PASSKEY_ID_PATTERN, PASSKEY_NAME_MAX_LENGTH } from "@/lib/admin/security-config";
import { passkeyAttemptIsOpen, signValue } from "@/lib/admin/signed-cookies";
import { verifyCaptchaIfConfigured } from "@/lib/security/captcha";
import { signalerCaptchaAbsent } from "@/lib/security/captcha-absent";
import { maybeAlertLoginBurst, sendAdminAlert } from "@/lib/pilotage/alerts";
import { cookies, headers } from "next/headers";
import { randomUUID } from "node:crypto";
import { hitLimit } from "@/lib/rate-limit";
import { connectionRefused, currentDevice, currentSessionKey, recordConnection } from "@/lib/admin/connections";
import {
  PASSKEY_ATTEMPT_COOKIE,
  PASSKEY_ATTEMPT_MAX_AGE_SECONDS,
  PASSKEY_CLIENT_STEPS,
  type PasskeyClientStep,
} from "@/lib/admin/security-config";

export type PasskeyResult<T = object> = ({ ok: true } & T) | { ok: false; error: string };

async function requestIp(): Promise<string | undefined> {
  const h = await headers();
  return h.get("x-forwarded-for")?.split(",")[0]?.trim() ?? h.get("x-real-ip") ?? undefined;
}

function cleanName(name: unknown): string | null {
  if (typeof name !== "string") return null;
  const v = name.trim().slice(0, PASSKEY_NAME_MAX_LENGTH);
  return v.length > 0 ? v : null;
}

function validId(id: unknown): id is string {
  return typeof id === "string" && PASSKEY_ID_PATTERN.test(id);
}

// ---------------------------------------------------------------------------
// Connexion
// ---------------------------------------------------------------------------

// Parcours journalise pas a pas (oct. 2026) dans admin_auth_log :
//   passkey_step : debut et reussite de chaque etape (n'entre pas dans les
//                  compteurs de connexions) ;
//   passkey_login : resultat final, reussi ou echoue avec sa raison.
// Les etapes qui se deroulent dans le navigateur (ceremonie WebAuthn,
// delai depasse, erreur inattendue) sont rapportees par
// passkeyLoginReportAction, acceptee seulement pendant une tentative
// ouverte par l'etape 1 (cookie httpOnly de 5 minutes) et a debit limite.

async function openAttempt(): Promise<void> {
  const jar = await cookies();
  jar.set(PASSKEY_ATTEMPT_COOKIE, signValue("passkey-attempt", `${randomUUID()}.${Date.now()}`), {
    httpOnly: true,
    secure: true,
    sameSite: "strict",
    path: "/admin",
    maxAge: PASSKEY_ATTEMPT_MAX_AGE_SECONDS,
  });
}

async function attemptIsOpen(): Promise<boolean> {
  return passkeyAttemptIsOpen((await cookies()).get(PASSKEY_ATTEMPT_COOKIE)?.value, PASSKEY_ATTEMPT_MAX_AGE_SECONDS * 1000);
}

async function closeAttempt(): Promise<void> {
  (await cookies()).delete({ name: PASSKEY_ATTEMPT_COOKIE, path: "/admin" });
}

/** Defi a presenter a l'appareil : donnees publiques, a usage unique. */
type Ceremony = { challengeId: string; options: Record<string, unknown> };

/** Reponse signee de l'appareil : texte JSON borne, jamais lue ni gardee ici. */
function readCredential(json: unknown): Record<string, unknown> | null {
  if (typeof json !== "string" || json.length > 20_000) return null;
  try {
    const v: unknown = JSON.parse(json);
    return v && typeof v === "object" && !Array.isArray(v) && typeof (v as { id?: unknown }).id === "string" ? (v as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}
const validChallenge = (v: unknown): v is string => typeof v === "string" && /^[\w-]{1,100}$/.test(v);

/** Etape 1 : Turnstile verifie, puis defi demande a Supabase. */
export async function passkeyLoginStartAction(captchaToken: string): Promise<PasskeyResult<Ceremony>> {
  const device = await currentDevice();
  if (await connectionRefused(device, "passkey")) {
    await logAdminAuthEvent({ event: "passkey_login", success: false, reason: "device_blocked" });
    return { ok: false, error: "blocked" };
  }
  await logAdminAuthEvent({ event: "passkey_step", success: true, reason: "turnstile:start" });
  const captcha = await verifyCaptchaIfConfigured(captchaToken, await requestIp());
  if (!captcha.ok) {
    await logAdminAuthEvent({ event: "passkey_login", success: false, reason: `turnstile:${captcha.reason ?? "refused"}` });
    await recordConnection(device, { step: "passkey", result: "refused", reason: "captcha" });
    return { ok: false, error: "captcha" };
  }
  await logAdminAuthEvent({ event: "passkey_step", success: true, reason: `turnstile:ok${captcha.reason ? `:${captcha.reason}` : ""}` });
  await signalerCaptchaAbsent(captcha.reason);
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.passkey.startAuthentication();
  if (error || !data) {
    await logAdminAuthEvent({ event: "passkey_login", success: false, reason: `challenge:${error?.code ?? "unknown"}` });
    return { ok: false, error: "challenge" };
  }
  await openAttempt();
  return { ok: true, challengeId: data.challenge_id, options: data.options as unknown as Record<string, unknown> };
}

/**
 * Etape rapportee par le navigateur (ceremonie WebAuthn et incidents).
 * N'ouvre et ne valide rien : simple ecriture au journal.
 */
export async function passkeyLoginReportAction(step: PasskeyClientStep, detail?: string): Promise<PasskeyResult> {
  if (!PASSKEY_CLIENT_STEPS.includes(step)) return { ok: false, error: "invalid" };
  if (!(await attemptIsOpen())) return { ok: false, error: "no_attempt" };
  const ip = (await requestIp()) ?? "unknown";
  const limited = await hitLimit(ip, { windowMs: 10 * 60_000, max: 30, namespace: "passkey-report" });
  if (!limited.ok) return { ok: false, error: "rate_limited" };
  const clean = typeof detail === "string" ? detail.replace(/[^\w .:/-]/g, "").slice(0, 120) : "";
  const reason = clean ? `${step}:${clean}` : step;
  const failure = step.endsWith("_error") || step.endsWith("_timeout");
  // Un echec du navigateur termine la tentative : il compte comme une
  // connexion par Passkey echouee (alertes et resume).
  await logAdminAuthEvent({ event: failure ? "passkey_login" : "passkey_step", success: !failure, reason });
  if (failure) {
    await closeAttempt();
    await recordConnection(await currentDevice(), { step: "passkey", result: "refused", reason: "passkey_window" });
    await maybeAlertLoginBurst();
  }
  return { ok: true };
}

/**
 * Etape 3 : la reponse signee est verifiee par Supabase, qui ouvre la session.
 * Refus et deconnexion hors liste admin. aal2 indique seulement la page
 * suivante a l'interface ; l'acces reel est decide par le proxy et les gardes
 * serveur.
 */
export async function passkeyLoginCompleteAction(challengeId: string, credentialJson: string): Promise<PasskeyResult<{ aal2: boolean }>> {
  if (!(await attemptIsOpen())) return { ok: false, error: "no_attempt" };
  await closeAttempt();
  const device = await currentDevice();
  if (await connectionRefused(device, "passkey")) return { ok: false, error: "blocked" };
  const credential = readCredential(credentialJson);
  if (!credential || !validChallenge(challengeId)) {
    // Reponse illisible : la tentative est fermee, le refus est note ici.
    await logAdminAuthEvent({ event: "passkey_login", success: false, reason: "complete:invalid" });
    await recordConnection(device, { step: "passkey", result: "refused", reason: "passkey_refused" });
    return { ok: false, error: "invalid" };
  }
  await logAdminAuthEvent({ event: "passkey_step", success: true, reason: "complete:start" });
  const supabase = await createSupabaseServerClient();
  const { error: verifyError } = await supabase.auth.passkey.verifyAuthentication({ challengeId, credential: credential as never });
  if (verifyError) {
    // Reponse refusee par Supabase : compte parmi les 5 echecs (connections.ts).
    await logAdminAuthEvent({ event: "passkey_login", success: false, reason: `complete:refused:${verifyError.code ?? "unknown"}` });
    await recordConnection(device, { step: "passkey", result: "refused", reason: "passkey_refused" });
    await maybeAlertLoginBurst();
    return { ok: false, error: "passkey" };
  }
  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser();
  if (!user) {
    // Session absente des cookies lus par le serveur.
    await logAdminAuthEvent({ event: "passkey_login", success: false, reason: `complete:no_session${userError?.code ? `:${userError.code}` : ""}` });
    await recordConnection(device, { step: "passkey", result: "refused", reason: "no_session" });
    return { ok: false, error: "no_session" };
  }
  if (!isAdminEmail(user.email)) {
    await supabase.auth.signOut();
    await logAdminAuthEvent({ event: "passkey_login", success: false, email: user.email, reason: "complete:not_allowlisted" });
    await recordConnection(device, { step: "passkey", result: "refused", reason: "not_allowlisted" });
    await maybeAlertLoginBurst();
    return { ok: false, error: "credentials" };
  }
  // Niveau lu dans le jeton valide par Supabase, jamais fabrique.
  const { data: aal, error: aalError } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  if (aalError) {
    await supabase.auth.signOut({ scope: "local" });
    await logAdminAuthEvent({ event: "passkey_login", success: false, email: user.email, reason: `complete:aal_error:${aalError.code ?? "unknown"}` });
    await recordConnection(device, { step: "passkey", result: "refused", email: user.email, reason: "no_session" });
    return { ok: false, error: "aal" };
  }
  const level = aal?.currentLevel ?? "none";
  await logAdminAuthEvent({ event: "passkey_login", success: true, email: user.email, reason: `complete:${level}` });
  await recordConnection(device, { step: "passkey", result: level === "aal2" ? "ok" : "partial", email: user.email, sessionKey: await currentSessionKey(supabase) });
  await resetAdminActivity(supabase);
  return { ok: true, aal2: level === "aal2" };
}

// ---------------------------------------------------------------------------
// Gestion (session admin aal2)
// ---------------------------------------------------------------------------

/** Ajout d'une Passkey, debut : defi a presenter a l'appareil. */
export async function passkeyRegisterStartAction(): Promise<PasskeyResult<Ceremony>> {
  const { supabase, user } = await assertAdminAction();
  const { data, error } = await supabase.auth.passkey.startRegistration();
  if (error || !data) {
    await logAdminAuthEvent({ event: "passkey_add", success: false, email: user.email, reason: `challenge:${error?.code ?? "unknown"}` });
    return { ok: false, error: "challenge" };
  }
  return { ok: true, challengeId: data.challenge_id, options: data.options as unknown as Record<string, unknown> };
}

/**
 * Ajout d'une Passkey, fin : la reponse de l'appareil est verifiee par
 * Supabase, puis la Passkey est nommee et l'ajout est journalise.
 */
export async function passkeyRegisteredAction(challengeId: string, credentialJson: string, name: string): Promise<PasskeyResult> {
  const { supabase, user } = await assertAdminAction();
  const credential = readCredential(credentialJson);
  if (!credential || !validChallenge(challengeId)) return { ok: false, error: "invalid" };
  const { data, error } = await supabase.auth.passkey.verifyRegistration({ challengeId, credential: credential as never });
  if (error || !data) {
    await logAdminAuthEvent({ event: "passkey_add", success: false, email: user.email, reason: error?.code ?? "refused" });
    return { ok: false, error: "refused" };
  }
  const friendlyName = cleanName(name);
  if (friendlyName) await supabase.auth.passkey.update({ passkeyId: data.id, friendlyName });
  await logAdminAuthEvent({ event: "passkey_add", success: true, email: user.email, reason: friendlyName });
  await sendAdminAlert("passkey_added", { account: user.email, device: friendlyName });
  return { ok: true };
}

export async function passkeyRenameAction(passkeyId: string, name: string): Promise<PasskeyResult> {
  const { supabase, user } = await assertAdminAction();
  const friendlyName = cleanName(name);
  if (!validId(passkeyId) || !friendlyName) return { ok: false, error: "invalid" };
  const { error } = await supabase.auth.passkey.update({ passkeyId, friendlyName });
  await logAdminAuthEvent({ event: "passkey_rename", success: !error, email: user.email, reason: error?.code ?? friendlyName });
  return error ? { ok: false, error: error.code ?? "update" } : { ok: true };
}

export async function passkeyDeleteAction(passkeyId: string): Promise<PasskeyResult> {
  const { supabase, user } = await assertAdminAction();
  if (!validId(passkeyId)) return { ok: false, error: "invalid" };
  const { error } = await supabase.auth.passkey.delete({ passkeyId });
  await logAdminAuthEvent({ event: "passkey_remove", success: !error, email: user.email, reason: error?.code });
  return error ? { ok: false, error: error.code ?? "delete" } : { ok: true };
}
