// Faux environnement Next.js pour les tests (etape 1, dec. 2026) : les
// actions serveur, les routes et les pages de l'admin s'executent vraiment,
// sans serveur ni reseau, avec une session choisie par le test (aucune,
// connectee sans second facteur, admin complete). La base est celle de
// fake-supabase.ts. A importer AVANT le code teste.
import * as nodeModule from "node:module";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import "./json-exact.mjs";

// Present dans Node 22.15 et suivants, absent des types installes.
type Resolved = { url: string; format?: string; shortCircuit?: boolean };
type Hooks = { resolve: (specifier: string, context: unknown, next: (s: string, c: unknown) => Resolved) => Resolved };
const { registerHooks } = nodeModule as unknown as { registerHooks: (h: Hooks) => void };

const stub = (name: string) => pathToFileURL(join(import.meta.dirname ?? __dirname, "stubs", name)).href;
const STUBS: Record<string, string> = {
  "next/headers": stub("next-headers.cjs"),
  "next/cache": stub("next-cache.cjs"),
  "next/navigation": stub("next-navigation.cjs"),
  "next-intl/server": stub("next-intl-server.cjs"),
  "server-only": stub("empty.cjs"),
  "next/root-params": stub("next-root-params.cjs"),
  "@/lib/supabase-ssr-server": stub("supabase-ssr-server.cjs"),
};

registerHooks({
  resolve(specifier, context, next) {
    const url = STUBS[specifier] ?? (/(^|\/)lib\/supabase-ssr-server(\.ts)?$/.test(specifier) ? STUBS["@/lib/supabase-ssr-server"] : undefined);
    if (url) return { url, format: "commonjs", shortCircuit: true };
    const trouve = next(specifier, context);
    // Feuille de style importee par une page (28 dec. 2026) : ce n'est pas du
    // code, Node ne sait pas la lire (« Unexpected token »). Remplacee par du
    // vide APRES la recherche du fichier : une feuille absente reste une erreur.
    if (/\.css$/.test(trouve.url)) return { url: stub("empty.cjs"), format: "commonjs", shortCircuit: true };
    return trouve;
  },
});

export type FakeSession = {
  user: { id: string; email: string } | null;
  aal: "aal1" | "aal2" | null;
  sessionId: string;
  /** Ouverture de la session (ms) ; maintenant si absente. */
  startedAt?: number;
  cookies: Map<string, { value: string; options?: Record<string, unknown> }>;
  headers: Record<string, string>;
  revalidated: string[];
  auth: string[];
  /** Reponses d'authentification choisies par le test. */
  signIn?: (email: string, password: string) => { user: { id: string; email: string } } | { error: string };
  mfaCodeOk: boolean;
  /** Reponse de Supabase a une Passkey (refusee par defaut). */
  passkey?: { user: { id: string; email: string }; aal: "aal1" | "aal2" } | { error: string };
  /** Compte ouvert par un lien recu par e-mail ; absent : lien refuse. */
  lien?: { id: string; email: string };
  /** Reponse de listFactors : facteurs verifies, ou null (panne). */
  factors: { id: string; status: string; factor_type: string }[] | null;
};

export const session: FakeSession = {
  user: null,
  aal: null,
  sessionId: "00000000-0000-4000-8000-0000000000aa",
  cookies: new Map(),
  headers: { "user-agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15", "x-forwarded-for": "203.0.113.7" },
  revalidated: [],
  auth: [],
  mfaCodeOk: true,
  factors: [],
};
(globalThis as unknown as { __fakeSession: FakeSession }).__fakeSession = session;

/** Compte de la liste admin du projet (adresse de l'agence, pas un client). */
export const ADMIN = { id: "00000000-0000-4000-8000-000000000001", email: "admin@mapagroup.org" };
export const STRANGER = { id: "00000000-0000-4000-8000-000000000002", email: "exemple171@domaine-test.lu" };

export function as(kind: "anonymous" | "no_second_factor" | "stranger" | "admin"): void {
  session.user = kind === "anonymous" ? null : kind === "stranger" ? STRANGER : ADMIN;
  session.aal = kind === "anonymous" ? null : kind === "no_second_factor" ? "aal1" : "aal2";
}
