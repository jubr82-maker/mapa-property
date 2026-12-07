import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { sessionCookieOptions } from "@/lib/admin/session-cookie";

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const SUPABASE_ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;

export async function createSupabaseServerClient() {
  const cookieStore = await cookies();
  return createServerClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    // Passkeys, entierement cote serveur depuis l'etape 1 (connexion, ajout,
    // liste, nom, suppression) : API marquee experimentale dans
    // @supabase/auth-js, desactivee par defaut. Le drapeau n'active que
    // auth.passkey. Aucun client Supabase dans le navigateur.
    auth: { experimental: { passkey: true } },
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          cookiesToSet.forEach(({ name, value, options }) =>
            cookieStore.set(name, value, sessionCookieOptions(options)),
          );
        } catch {
          // Server Components ne peuvent pas écrire les cookies — silencieux.
        }
      },
    },
  });
}
