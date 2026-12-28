// Audit du 28 dec. 2026, lot 8, pages de connexion : F38 (retour du lien recu
// par e-mail) et IA61, IA89 (appareils illisibles). Vraies pages et vraie route,
// session et base inventees, aucun reseau.
//   node --import ./scripts/test-helpers/no-network.mjs --import tsx scripts/test-audit-8-connexion.mts
import { ADMIN, as, session, STRANGER } from "./test-helpers/fake-next";
import { strict as assert } from "node:assert";
import { NextRequest } from "next/server";
import { installFakeSupabase } from "./test-helpers/fake-supabase";

let ok = 0;
let ko = 0;
const test = async (nom: string, fn: () => void | Promise<void>) => {
  session.cookies.clear();
  session.auth.length = 0;
  session.lien = undefined;
  session.factors = [];
  as("anonymous");
  try {
    await fn();
    ok++;
    console.log(`PASS ${nom}`);
  } catch (e) {
    ko++;
    console.log(`FAIL ${nom}\n  ${e instanceof Error ? e.message.slice(0, 300) : e}`);
  }
};
installFakeSupabase({});
const { GET } = await import("../app/admin/auth/callback/route");
const { recoveryIsOpen } = await import("../lib/admin/recovery");
const Mfa = (await import("../app/admin/mfa/page")).default;
const { MfaGate } = await import("../components/admin/MfaGate");
const Reset = (await import("../app/admin/reset-password/page")).default;
const { ResetPasswordForm } = await import("../components/admin/ResetPasswordForm");

type Element = { props: Record<string, unknown> };
const tous = (v: unknown, type: unknown, vus = new Set<unknown>()): Element[] => {
  if (!v || typeof v !== "object" || vus.has(v)) return [];
  vus.add(v);
  const ici = (v as { type?: unknown }).type === type ? [v as Element] : [];
  return [...ici, ...(Array.isArray(v) ? v : Object.values((v as { props?: object }).props ?? {})).flatMap((x) => tous(x, type, vus))];
};
const textes = (v: unknown): string => (typeof v === "string" ? v : !v || typeof v !== "object" ? "" : (Array.isArray(v) ? v : Object.values((v as { props?: object }).props ?? {})).map(textes).join(" "));
const recherche = (x: Record<string, string> = {}) => ({ searchParams: Promise.resolve(x) }) as never;
const lien = async (q: string) => new URL((await GET(new NextRequest(`https://site.test/admin/auth/callback?${q}`))).headers.get("location") ?? "");

await test("F38 : lien de mot de passe perdu ou invitation : la preuve est posee", async () => {
  for (const q of ["code=x", "token_hash=x&type=recovery", "token_hash=x&type=invite"]) {
    session.cookies.clear();
    session.lien = ADMIN;
    assert.equal((await lien(q)).pathname + (await lien(q)).search, "/admin/reset-password", q);
    assert.equal(await recoveryIsOpen(ADMIN.id), true, q);
  }
});
await test("F38 : un autre lien (connexion, changement d'adresse) ne permet pas de choisir un mot de passe sans l'ancien", async () => {
  for (const type of ["magiclink", "email", "signup", "email_change"]) {
    session.cookies.clear();
    session.lien = ADMIN;
    await lien(`token_hash=x&type=${type}`);
    assert.equal(await recoveryIsOpen(ADMIN.id), false, type);
  }
});
await test("F38 : compte hors de la liste admin : meme reponse qu'un lien perime, session refermee, aucune preuve", async () => {
  const perime = await lien("token_hash=x&type=recovery");
  session.lien = STRANGER;
  const autre = await lien("token_hash=x&type=recovery");
  assert.equal(autre.href, perime.href);
  assert.equal(autre.searchParams.get("error"), "invalid_link");
  assert.ok(session.auth.some((a) => a.startsWith("signOut")), "session gardee");
  assert.equal(await recoveryIsOpen(STRANGER.id), false);
});
await test("IA61 : appareils illisibles, jamais l'ecran « premiere inscription »", async () => {
  as("no_second_factor");
  session.factors = null;
  const p = await Mfa(recherche());
  assert.equal(tous(p, MfaGate).length, 0);
  assert.match(textes(p), /n'ont pas pu être lus/);
  session.factors = [];
  assert.equal(tous(await Mfa(recherche()), MfaGate)[0].props.mode, "enroll");
});
await test("IA89 : nouveau mot de passe, appareils illisibles : pas de formulaire qui echouera sans dire pourquoi", async () => {
  as("no_second_factor");
  session.factors = null;
  const p = await Reset(recherche());
  assert.equal(tous(p, ResetPasswordForm).length, 0);
  assert.match(textes(p), /n'ont pas pu être lus/);
  session.factors = [];
  assert.equal(tous(await Reset(recherche()), ResetPasswordForm).length, 1);
});

console.log(`\n${ok} PASS, ${ko} FAIL`);
process.exit(ko ? 1 : 0);
