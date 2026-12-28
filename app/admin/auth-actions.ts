"use server";

// Actions d'authentification de l'admin (oct. 2026). Tout passe par le
// serveur : verification Turnstile, journal des connexions (sans jamais de
// mot de passe ni de code), messages d'erreur generiques (n'indiquent pas si
// un compte existe), et controle du niveau d'assurance (aal) de la session.

import { createClient } from "@supabase/supabase-js";
import { headers } from "next/headers";
import { createSupabaseServerClient } from "@/lib/supabase-ssr-server";
import { isAdminEmail } from "@/lib/admin/admin-emails";
import { assertAdminAction } from "@/lib/admin/require-admin";
import { adminSessionIsIdle, resetAdminActivity } from "@/lib/admin/activity";
import { closeRecovery, recoveryIsOpen } from "@/lib/admin/recovery";
import { logAdminAuthEvent } from "@/lib/admin/auth-log";
import { ADMIN_PASSWORD_MIN_LENGTH } from "@/lib/admin/security-config";
import { verifyCaptchaIfConfigured } from "@/lib/security/captcha";
import { signalerCaptchaAbsent } from "@/lib/security/captcha-absent";
import { isUuid } from "@/lib/validators/input";
import { maybeAlertLoginBurst, sendAdminAlert } from "@/lib/pilotage/alerts";
import { connectionRefused, currentDevice, currentSessionKey, recordConnection } from "@/lib/admin/connections";

export type AuthResult<T = object> = ({ ok: true } & T) | { ok: false; error: string };

export type FactorSummary = { id: string; name: string | null; status: string };

async function requestIp(): Promise<string | undefined> {
  const h = await headers();
  return h.get("x-forwarded-for")?.split(",")[0]?.trim() ?? h.get("x-real-ip") ?? undefined;
}

/** Entrees de connexion : texte et longueur bornee, avant tout traitement. */
const short = (v: unknown, max: number): string => (typeof v === "string" && v.length <= max ? v : "");
const PASSWORD_MAX = 200;

async function requestOrigin(): Promise<string> {
  // En production, adresse fixe du site : l'en-tete Host vient du visiteur et
  // ne doit jamais decider de la destination d'un lien de mot de passe.
  const site = process.env.NEXT_PUBLIC_SITE_URL;
  if (process.env.VERCEL_ENV === "production" && site) return site.replace(/\/$/, "");
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host");
  const proto = h.get("x-forwarded-proto") ?? "https";
  if (host) return `${proto}://${host}`;
  return process.env.NEXT_PUBLIC_SITE_URL ?? "https://mapaproperty.lu";
}

async function captchaOk(token: string) {
  const captcha = await verifyCaptchaIfConfigured(token, await requestIp());
  await signalerCaptchaAbsent(captcha.reason);
  return captcha;
}

/**
 * Facteurs verifies du compte, ou null si la lecture echoue. null n'est
 * JAMAIS traite comme "aucun facteur" : une panne refuse, elle n'ouvre rien
 * (etape 1, dec. 2026).
 */
async function verifiedTotpFactors(supabase: Awaited<ReturnType<typeof createSupabaseServerClient>>) {
  const { data, error } = await supabase.auth.mfa.listFactors();
  if (error || !data) return null;
  return (data.totp ?? []).filter((f) => f.status === "verified");
}

// ---------------------------------------------------------------------------
// Connexion (etape 1 : mot de passe). L'etape 2 (second facteur) se fait sur
// /admin/mfa : sans elle, aucune page ni route admin n'est accessible.
// ---------------------------------------------------------------------------
export async function loginAction(input: {
  email: string;
  password: string;
  captchaToken: string;
}): Promise<AuthResult> {
  const email = short(input?.email, 254).trim().toLowerCase();
  const password = short(input?.password, PASSWORD_MAX);
  const device = await currentDevice();
  if (await connectionRefused(device, "password")) {
    await logAdminAuthEvent({ event: "login", success: false, email, reason: "device_blocked" });
    return { ok: false, error: "blocked" };
  }
  const captcha = await captchaOk(short(input?.captchaToken, 4096));
  if (!captcha.ok) {
    await logAdminAuthEvent({ event: "login", success: false, email, reason: captcha.reason });
    await recordConnection(device, { step: "password", result: "refused", email, reason: "captcha" });
    return { ok: false, error: "captcha" };
  }
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.signInWithPassword({
    email,
    password,
  });
  if (error || !data.user) {
    await logAdminAuthEvent({ event: "login", success: false, email, reason: error?.code ?? "unknown" });
    await recordConnection(device, { step: "password", result: "refused", email, reason: error?.code ?? "unknown" });
    await maybeAlertLoginBurst();
    return { ok: false, error: "credentials" };
  }
  if (!isAdminEmail(data.user.email)) {
    await supabase.auth.signOut();
    await logAdminAuthEvent({ event: "login", success: false, email, reason: "not_allowlisted" });
    await recordConnection(device, { step: "password", result: "refused", email, reason: "not_allowlisted" });
    await maybeAlertLoginBurst();
    return { ok: false, error: "credentials" };
  }
  await logAdminAuthEvent({ event: "login", success: true, email, reason: captcha.reason === "captcha_not_configured" ? captcha.reason : null });
  // Mot de passe juste : connexion a moitie faite, rien n'est encore ouvert.
  await recordConnection(device, { step: "password", result: "partial", email });
  await resetAdminActivity(supabase);
  return { ok: true };
}

/**
 * Ferme toutes les sessions du compte, celle-ci comprise (etape 1, dec. 2026) :
 * telephone perdu, ordinateur prete, doute. Session admin complete exigee.
 */
export async function signOutEverywhereAction(): Promise<AuthResult> {
  const { supabase, user } = await assertAdminAction();
  const { error } = await supabase.auth.signOut({ scope: "global" });
  await logAdminAuthEvent({ event: "logout_all", success: !error, email: user.email, reason: error?.code });
  return error ? { ok: false, error: "signout" } : { ok: true };
}

/** Ferme la session de CET appareil (bouton ou inactivite) ; les autres restent ouverts. */
export async function logoutAction(): Promise<void> {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  await supabase.auth.signOut({ scope: "local" });
  await logAdminAuthEvent({ event: "logout", success: true, email: user?.email });
}

// ---------------------------------------------------------------------------
// Second facteur : etat, verification a la connexion, inscription.
// ---------------------------------------------------------------------------
export async function mfaStatusAction(): Promise<AuthResult<{ aal2: boolean; factors: FactorSummary[] }>> {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user || !isAdminEmail(user.email)) return { ok: false, error: "forbidden" };
  const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  const { data, error } = await supabase.auth.mfa.listFactors();
  // Panne : jamais « aucun appareil » (IA27).
  if (error || !data) return { ok: false, error: "unavailable" };
  const factors = (data.totp ?? []).map((f) => ({
    id: f.id,
    name: f.friendly_name ?? null,
    status: f.status,
  }));
  return { ok: true, aal2: aal?.currentLevel === "aal2", factors };
}

async function challengeAndVerify(
  supabase: Awaited<ReturnType<typeof createSupabaseServerClient>>,
  factorId: string,
  code: string,
) {
  const clean = short(code, 20).replace(/\s+/g, "");
  if (!/^\d{6}$/.test(clean) || !isUuid(factorId)) return { error: "code" as const };
  const challenge = await supabase.auth.mfa.challenge({ factorId });
  if (challenge.error) return { error: "challenge" as const };
  const verify = await supabase.auth.mfa.verify({
    factorId,
    challengeId: challenge.data.id,
    code: clean,
  });
  if (verify.error) return { error: "code" as const };
  return { error: null };
}

/** Verification a la connexion : session aal1 -> aal2. */
export async function mfaVerifyAction(factorId: string, code: string): Promise<AuthResult> {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user || !isAdminEmail(user.email)) return { ok: false, error: "forbidden" };
  const device = await currentDevice();
  if (await connectionRefused(device, "code", user.email)) {
    await logAdminAuthEvent({ event: "mfa", success: false, email: user.email, reason: "device_blocked" });
    return { ok: false, error: "blocked" };
  }
  const { error } = await challengeAndVerify(supabase, factorId, code);
  await logAdminAuthEvent({ event: "mfa", success: !error, email: user.email, reason: error });
  await recordConnection(device, { step: "code", result: error ? "refused" : "ok", email: user.email, reason: error, sessionKey: error ? null : await currentSessionKey(supabase) });
  if (error) await maybeAlertLoginBurst();
  else await resetAdminActivity(supabase);
  return error ? { ok: false, error } : { ok: true };
}

/**
 * Debut d'inscription d'un appareil. Autorise :
 *  - en aal1 UNIQUEMENT si le compte n'a encore aucun facteur verifie
 *    (premiere inscription, sinon Julien serait bloque dehors) ;
 *  - en aal2 pour ajouter un appareil de secours.
 * Le QR code est fourni par Supabase (image SVG en data URL) : le secret ne
 * transite par aucun service tiers.
 */
export async function enrollStartAction(
  friendlyName: string,
): Promise<AuthResult<{ factorId: string; qrCode: string; secret: string }>> {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user || !isAdminEmail(user.email) || (await adminSessionIsIdle(supabase))) return { ok: false, error: "forbidden" };
  const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  const verified = await verifiedTotpFactors(supabase);
  if ((verified === null || verified.length > 0) && aal?.currentLevel !== "aal2") return { ok: false, error: "mfa_required" };

  // Nettoyage des inscriptions commencees et jamais confirmees.
  const { data: list } = await supabase.auth.mfa.listFactors();
  for (const f of list?.all ?? []) {
    if (f.factor_type === "totp" && f.status !== "verified") {
      await supabase.auth.mfa.unenroll({ factorId: f.id });
    }
  }
  const name = short(friendlyName, 200).trim().slice(0, 60) || `${user.email} ${new Date().toISOString().slice(0, 10)}`;
  const { data, error } = await supabase.auth.mfa.enroll({
    factorType: "totp",
    friendlyName: name,
    issuer: "MAPA Property Admin",
  });
  if (error || !data) return { ok: false, error: error?.code ?? "enroll" };
  return { ok: true, factorId: data.id, qrCode: data.totp.qr_code, secret: data.totp.secret };
}

export async function enrollConfirmAction(factorId: string, code: string): Promise<AuthResult> {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user || !isAdminEmail(user.email) || (await adminSessionIsIdle(supabase))) return { ok: false, error: "forbidden" };
  // Session pas encore complete : confirmer un appareil est aussi une facon
  // d'essayer des codes, memes limites que la connexion.
  const { data: before } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  const signingIn = before?.currentLevel !== "aal2";
  const device = await currentDevice();
  if (await connectionRefused(device, "code", user.email)) {
    await logAdminAuthEvent({ event: "factor_add", success: false, email: user.email, reason: "device_blocked" });
    return { ok: false, error: "blocked" };
  }
  const { error } = await challengeAndVerify(supabase, factorId, code);
  await logAdminAuthEvent({ event: "factor_add", success: !error, email: user.email, reason: error });
  if (signingIn) await recordConnection(device, { step: "code", result: error ? "refused" : "ok", email: user.email, reason: error, sessionKey: error ? null : await currentSessionKey(supabase) });
  if (!error) {
    await sendAdminAlert("factor_added", { account: user.email });
    await resetAdminActivity(supabase);
  }
  return error ? { ok: false, error } : { ok: true };
}

/** Retrait d'un appareil : session aal2 et jamais le dernier appareil. */
export async function unenrollAction(factorId: string): Promise<AuthResult> {
  const { supabase, user } = await assertAdminAction();
  if (!isUuid(factorId)) return { ok: false, error: "invalid" };
  const verified = await verifiedTotpFactors(supabase);
  if (verified === null || (verified.length <= 1 && verified.some((f) => f.id === factorId))) {
    return { ok: false, error: "last_factor" };
  }
  const { error } = await supabase.auth.mfa.unenroll({ factorId });
  await logAdminAuthEvent({ event: "factor_remove", success: !error, email: user.email, reason: error?.code });
  return error ? { ok: false, error: error.code ?? "unenroll" } : { ok: true };
}

// ---------------------------------------------------------------------------
// Mots de passe
// ---------------------------------------------------------------------------
function checkNewPassword(next: string, confirm: string): string | null {
  if (typeof next !== "string" || next.length < ADMIN_PASSWORD_MIN_LENGTH) return "too_short";
  if (next.length > PASSWORD_MAX) return "mismatch";
  if (next !== confirm) return "mismatch";
  return null;
}

/**
 * Changement de mot de passe depuis l'admin : session aal2 ET ancien mot de
 * passe verifie ici, par une connexion de controle sur un client sans
 * persistance (independant du reglage Supabase "mot de passe actuel").
 */
export async function changePasswordAction(input: {
  current: string;
  next: string;
  confirm: string;
}): Promise<AuthResult> {
  const { supabase, user } = await assertAdminAction();
  const invalid = checkNewPassword(input.next, input.confirm);
  if (invalid) return { ok: false, error: invalid };
  const checker = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    { auth: { persistSession: false, autoRefreshToken: false } },
  );
  const { error: currentErr } = await checker.auth.signInWithPassword({
    email: user.email ?? "",
    password: short(input.current, PASSWORD_MAX),
  });
  if (currentErr) {
    await logAdminAuthEvent({ event: "password_change", success: false, email: user.email, reason: "wrong_current" });
    return { ok: false, error: "wrong_current" };
  }
  await checker.auth.signOut({ scope: "local" });
  // current_password : exige par Supabase si son reglage "mot de passe
  // actuel requis" est active ; sans effet sinon.
  const { error } = await supabase.auth.updateUser({ password: input.next, current_password: input.current });
  await logAdminAuthEvent({ event: "password_change", success: !error, email: user.email, reason: error?.code });
  return error ? { ok: false, error: error.code ?? "update" } : { ok: true };
}

/**
 * Mot de passe oublie : Turnstile, puis envoi du lien UNIQUEMENT pour une
 * adresse de la liste admin. Reponse identique dans tous les cas, et jamais
 * avant REPONSE_OUBLI_MS (F38, 28 dec. 2026) : l'envoi du lien prend du temps,
 * une reponse plus rapide aurait dit que l'adresse n'est pas celle d'un admin.
 */
const REPONSE_OUBLI_MS = 1500;
export async function forgotPasswordAction(input: { email: string; captchaToken: string }): Promise<AuthResult> {
  const debut = Date.now();
  const email = short(input?.email, 254).trim().toLowerCase();
  if (await connectionRefused(await currentDevice(), "forgot")) {
    await logAdminAuthEvent({ event: "reset_request", success: false, email, reason: "device_blocked" });
    return { ok: false, error: "blocked" };
  }
  const captcha = await captchaOk(short(input?.captchaToken, 4096));
  if (!captcha.ok) {
    await logAdminAuthEvent({ event: "reset_request", success: false, email, reason: captcha.reason });
    return { ok: false, error: "captcha" };
  }
  if (isAdminEmail(email)) {
    const supabase = await createSupabaseServerClient();
    const origin = await requestOrigin();
    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: `${origin}/admin/auth/callback?next=/admin/reset-password`,
    });
    await logAdminAuthEvent({ event: "reset_request", success: !error, email, reason: error?.code });
  } else {
    await logAdminAuthEvent({ event: "reset_request", success: false, email, reason: "not_allowlisted" });
  }
  await new Promise((fini) => setTimeout(fini, Math.max(0, debut + REPONSE_OUBLI_MS - Date.now())));
  return { ok: true };
}

/**
 * Nouveau mot de passe apres le lien de reinitialisation. Si le compte a un
 * second facteur, il doit etre verifie d'abord (session aal2), sinon un vol
 * de boite mail suffirait a prendre le compte. Reserve au lien recu par e-mail
 * (lib/admin/recovery.ts) : depuis un admin deja ouvert, changePasswordAction
 * exige l'ancien mot de passe.
 */
export async function resetPasswordAction(input: { next: string; confirm: string }): Promise<AuthResult> {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user || !isAdminEmail(user.email)) return { ok: false, error: "invalid_link" };
  const invalid = checkNewPassword(input.next, input.confirm);
  if (invalid) return { ok: false, error: invalid };
  const verified = await verifiedTotpFactors(supabase);
  const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  if ((verified === null || verified.length > 0) && aal?.currentLevel !== "aal2") return { ok: false, error: "mfa_required" };
  if (!(await recoveryIsOpen(user.id)) || (await adminSessionIsIdle(supabase))) {
    await logAdminAuthEvent({ event: "password_reset", success: false, email: user.email, reason: "no_link" });
    return { ok: false, error: "invalid_link" };
  }
  const { error } = await supabase.auth.updateUser({ password: input.next });
  await logAdminAuthEvent({ event: "password_reset", success: !error, email: user.email, reason: error?.code });
  if (error) return { ok: false, error: error.code ?? "update" };
  await closeRecovery();
  // Reconnexion complete (mot de passe + second facteur) exigee ensuite.
  await supabase.auth.signOut();
  return { ok: true };
}
