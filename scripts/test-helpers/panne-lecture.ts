// Panne de lecture seule, table par table (audit du 28 dec. 2026) : la fausse
// base refuse les lectures d'une table et accepte toujours ses ecritures. C'est
// le cas qui efface des donnees : la lecture echoue, le code la croit vide et
// enregistre par-dessus. A installer APRES installFakeSupabase().
import { FAKE_SUPABASE_URL } from "./fake-supabase";

export type PanneLecture = {
  /** Tables dont la lecture echoue. */
  tables: Set<string>;
  /** Appele juste apres une lecture reussie d'une table : joue une modification faite par quelqu'un d'autre. */
  apresLecture?: (table: string) => void;
};

export function installerPanneLecture(): PanneLecture {
  const etat: PanneLecture = { tables: new Set() };
  const suite = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url);
    const methode = (init?.method ?? "GET").toUpperCase();
    const lecture = url.origin === FAKE_SUPABASE_URL && url.pathname.startsWith("/rest/v1/") && (methode === "GET" || methode === "HEAD");
    if (!lecture) return suite(input, init);
    const table = url.pathname.replace("/rest/v1/", "");
    if (etat.tables.has(table)) return new Response(JSON.stringify({ code: "57014", message: "canceling statement due to statement timeout" }), { status: 400, headers: { "content-type": "application/json" } });
    const r = await suite(input, init);
    etat.apresLecture?.(table);
    return r;
  }) as typeof fetch;
  return etat;
}
