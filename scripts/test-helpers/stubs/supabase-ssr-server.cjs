/* eslint-disable @typescript-eslint/no-require-imports -- doublure CommonJS, chargee par fake-next.ts */
// Doublure de lib/supabase-ssr-server.ts pour les tests (voir fake-next.ts) :
// vraie bibliotheque Supabase sur la fausse base, session choisie par le test.
const { createClient } = require("@supabase/supabase-js");
const s = () => globalThis.__fakeSession;
exports.createSupabaseServerClient = async () => {
  const c = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, "fake-anon", { auth: { persistSession: false, autoRefreshToken: false } });
  const note = (x) => s().auth.push(x);
  const ouvrir = async (type) => {
    note(`lien:${type}`);
    if (!s().lien) return { data: { user: null, session: null }, error: { code: "otp_expired" } };
    s().user = s().lien;
    s().aal = "aal1";
    return { data: { user: s().lien, session: {} }, error: null };
  };
  const auth = {
    getUser: async () => ({ data: { user: s().user }, error: null }),
    getSession: async () => ({ data: { session: s().user ? { user: s().user, access_token: "jeton-de-test" } : null }, error: null }),
    getClaims: async () => ({ data: s().user ? { claims: { session_id: s().sessionId, aal: s().aal, iat: Math.floor(Date.now() / 1000), amr: [{ method: "password", timestamp: Math.floor((s().startedAt ?? Date.now()) / 1000) }] } } : null, error: null }),
    signInWithPassword: async ({ email, password }) => {
      note(`signIn:${email}`);
      const r = s().signIn ? s().signIn(email, password) : { error: "invalid_credentials" };
      if ("error" in r) return { data: { user: null, session: null }, error: { code: r.error, message: r.error } };
      s().user = r.user;
      s().aal = "aal1";
      return { data: { user: r.user, session: {} }, error: null };
    },
    signOut: async (o) => {
      note(`signOut:${o?.scope ?? "global"}`);
      return { error: null };
    },
    resetPasswordForEmail: async (email, o) => {
      note(`reset:${o?.redirectTo ?? ""}`);
      return { error: null };
    },
    // Lien recu par e-mail : ouvre la session de session.lien, sinon refuse.
    exchangeCodeForSession: async () => ouvrir("code"),
    verifyOtp: async ({ type }) => ouvrir(type),
    updateUser: async () => {
      note("updateUser");
      return { error: null };
    },
    mfa: {
      getAuthenticatorAssuranceLevel: async () => ({ data: { currentLevel: s().aal, nextLevel: "aal2" }, error: null }),
      listFactors: async () => (s().factors ? { data: { totp: s().factors, all: s().factors }, error: null } : { data: null, error: { code: "unavailable" } }),
      challenge: async () => ({ data: { id: "defi" }, error: null }),
      verify: async () => {
        note("mfaVerify");
        if (!s().mfaCodeOk) return { data: null, error: { code: "invalid" } };
        s().aal = "aal2";
        return { data: {}, error: null };
      },
      enroll: async () => ({ data: null, error: { message: "test" } }),
      unenroll: async () => {
        note("unenroll");
        return { error: null };
      },
    },
    passkey: new Proxy({
      startAuthentication: async () => ({ data: { challenge_id: "defi-passkey", options: { challenge: "AAAA" } }, error: null }),
      verifyAuthentication: async () => {
        note("passkeyVerify");
        const r = s().passkey ?? { error: "refused" };
        if ("error" in r) return { data: null, error: { code: r.error } };
        s().user = r.user;
        s().aal = r.aal;
        return { data: {}, error: null };
      },
      startRegistration: async () => ({ data: { challenge_id: "defi-ajout", options: { challenge: "AAAA" } }, error: null }),
      verifyRegistration: async () => {
        note("passkeyAdd");
        return { data: { id: "00000000-0000-4000-8000-0000000000b1" }, error: null };
      },
    }, { get: (o, k) => o[k] ?? (async () => { note("passkey"); return { data: [], error: null }; }) }),
  };
  Object.defineProperty(c, "auth", { value: auth });
  return c;
};
