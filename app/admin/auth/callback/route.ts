// Retour des liens e-mail Supabase (oct. 2026), notamment la
// reinitialisation du mot de passe. Cause de l'ancienne erreur "Auth
// session missing" : le lien revenait sur /admin/reset-password avec un
// ?code=... que personne n'echangeait contre une session ; cette route
// n'existait pas alors que le proxy la prevoyait.
//
// Deux formats acceptes :
//  - ?code=...                 flux PKCE (lien ouvert dans le MEME navigateur
//                              que la demande : verificateur en cookie) ;
//  - ?token_hash=...&type=...  modele d'e-mail Supabase recommande, valable
//                              sur n'importe quel appareil (cf. liste des
//                              reglages manuels du rapport).
//
// Audit F38 (28 dec. 2026) : la preuve qui permet de choisir un mot de passe
// sans l'ancien n'est posee que pour un lien de mot de passe perdu ou une
// invitation. Un compte hors de la liste admin a la meme reponse qu'un lien
// perime, et sa session est refermee.
import { NextResponse, type NextRequest } from "next/server";
import type { EmailOtpType } from "@supabase/supabase-js";
import { createSupabaseServerClient } from "@/lib/supabase-ssr-server";
import { isAdminEmail } from "@/lib/admin/admin-emails";
import { safeAdminRedirect } from "@/lib/admin/security-config";
import { resetAdminActivity } from "@/lib/admin/activity";
import { openRecovery } from "@/lib/admin/recovery";

const OTP_TYPES: ReadonlySet<string> = new Set(["recovery", "email", "magiclink", "signup", "invite", "email_change"]);
/** Liens qui permettent de choisir un mot de passe. */
const MOT_DE_PASSE: ReadonlySet<string> = new Set(["recovery", "invite"]);

export async function GET(request: NextRequest) {
  const url = request.nextUrl;
  const next = safeAdminRedirect(url.searchParams.get("next"), "/admin/reset-password");
  const code = url.searchParams.get("code");
  const tokenHash = url.searchParams.get("token_hash");
  const type = url.searchParams.get("type");
  const supabase = await createSupabaseServerClient();

  let ok = false;
  if (code) {
    // Seul le formulaire « mot de passe oublie » demande un lien de ce format.
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    ok = !error;
  } else if (tokenHash && type && OTP_TYPES.has(type)) {
    const { error } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type: type as EmailOtpType });
    ok = !error;
  }

  if (ok) {
    const { data } = await supabase.auth.getUser();
    if (data.user && isAdminEmail(data.user.email)) {
      // Session ouverte par le lien : activite remise a zero (lib/admin/activity.ts).
      await resetAdminActivity(supabase);
      if (code || (type && MOT_DE_PASSE.has(type))) await openRecovery(data.user.id);
    } else {
      await supabase.auth.signOut({ scope: "local" });
      ok = false;
    }
  }
  const target = new URL(ok ? next : "/admin/reset-password", request.url);
  if (!ok) target.searchParams.set("error", "invalid_link");
  const res = NextResponse.redirect(target);
  res.headers.set("cache-control", "private, no-store");
  return res;
}
