// Remise a zero du cookie d'activite a toute nouvelle connexion (oct.
// 2026) : mot de passe, code a 6 chiffres, Passkey, lien e-mail. Le cookie
// est lie a la session qui vient de s'ouvrir (session_id du jeton valide),
// cf. lib/admin/idle.ts. N'echoue jamais : le proxy retombe de toute facon
// sur l'heure d'ouverture de la session.
import { cookies } from "next/headers";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  ADMIN_ACTIVITY_COOKIE,
  ADMIN_ACTIVITY_COOKIE_MAX_AGE_SECONDS,
  ADMIN_ACTIVITY_COOKIE_PATH,
  ADMIN_IDLE_TIMEOUT_MINUTES,
} from "@/lib/admin/security-config";
import { evaluateAdminIdle, formatActivityCookie, sessionStartFromClaims } from "@/lib/admin/idle";
import { openSigned, signValue } from "@/lib/admin/signed-cookies";

/**
 * Session abandonnee depuis plus de 30 minutes (etape 1, dec. 2026). Le proxy
 * ne voit que /admin : les gardes serveur posent la meme question, pour que les
 * routes /api/admin (exports de contacts) refusent elles aussi. Ne peut que
 * refuser ; la session est ensuite fermee par le proxy a la prochaine page.
 */
export async function adminSessionIsIdle(supabase: SupabaseClient): Promise<boolean> {
  const [{ data }, jar] = await Promise.all([supabase.auth.getClaims(), cookies()]);
  const claims = data?.claims ?? null;
  return (
    evaluateAdminIdle({
      now: Date.now(),
      cookieValue: openSigned("admin-presence", jar.get(ADMIN_ACTIVITY_COOKIE)?.value),
      sessionId: typeof claims?.session_id === "string" ? claims.session_id : null,
      sessionStartMs: sessionStartFromClaims(claims),
      timeoutMs: ADMIN_IDLE_TIMEOUT_MINUTES * 60_000,
      loginInProgress: false,
    }).action === "logout"
  );
}

export async function resetAdminActivity(supabase: SupabaseClient): Promise<void> {
  try {
    const { data } = await supabase.auth.getClaims();
    const sessionId = typeof data?.claims?.session_id === "string" ? data.claims.session_id : null;
    (await cookies()).set(ADMIN_ACTIVITY_COOKIE, signValue("admin-presence", formatActivityCookie(sessionId, Date.now())), {
      httpOnly: true,
      secure: true,
      sameSite: "lax",
      path: ADMIN_ACTIVITY_COOKIE_PATH,
      maxAge: ADMIN_ACTIVITY_COOKIE_MAX_AGE_SECONDS,
    });
  } catch (e) {
    console.warn("[admin-activity] remise a zero impossible", e instanceof Error ? e.name : "unknown");
  }
}
