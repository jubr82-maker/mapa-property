// Fausse base Supabase en memoire pour les tests (etape 0, dec. 2026).
// Remplace globalThis.fetch : toute requete vers NEXT_PUBLIC_SUPABASE_URL
// (/rest/v1/<table> ou /rest/v1/rpc/<fonction>) est servie depuis la
// memoire, sans reseau. Toute autre requete est refusee (le test echoue
// s'il tente un appel reseau reel).
type Row = Record<string, unknown>;

export type FakeDb = {
  tables: Record<string, Row[]>;
  missing: Set<string>;
  rpc: Record<string, (args: Row) => unknown>;
  calls: string[];
  blocked: string[];
  /** Faux service exterieur (ex. API Claude) : reponse, ou undefined = refuse. */
  external?: (url: URL, init: RequestInit | undefined) => Response | Promise<Response> | undefined;
  externalCalls: { url: string; headers: Record<string, string>; body: string }[];
  /** Cle unique par table, colonnes separees par une virgule (insertion en double refusee, code 23505). */
  unique: Record<string, string>;
  /** Valeurs posees par la base (DEFAULT) a l'ajout d'une ligne. */
  defauts: Record<string, () => Row>;
  /**
   * Faux espace de stockage (copie hors ligne KYC, dec. 2026) : contenu
   * par "<espace>/<chemin>", servi sur /storage/v1/object/<espace>/<chemin>.
   */
  storage: Record<string, Buffer>;
  /** Vrai : l'effacement d'un fichier echoue (panne du stockage). */
  storagePanne?: boolean;
  /**
   * Filtre « or » de PostgREST, forme simple col.op.valeur separes par des
   * virgules (dec. 2026). Desactive par defaut : les tests existants
   * gardent le comportement d'avant (filtre « or » ignore).
   */
  evalOr?: boolean;
};

export const FAKE_SUPABASE_URL = "http://fake-supabase.test";

function coerce(v: string): unknown {
  if (v === "true") return true;
  if (v === "false") return false;
  if (v === "null") return null;
  return v;
}

function matches(row: Row, key: string, expr: string): boolean {
  const i = expr.indexOf(".");
  const op = expr.slice(0, i);
  const raw = expr.slice(i + 1);
  // « colonne->>cle » : champ d'une colonne JSON, comme PostgREST.
  const [colonne, cle] = key.split("->>");
  const val = cle === undefined ? row[key] : (row[colonne] as Row | null | undefined)?.[cle];
  const s = val === null || val === undefined ? null : String(val);
  switch (op) {
    case "eq": return s === String(coerce(raw)) || val === coerce(raw);
    case "neq": return !(s === String(coerce(raw)));
    case "gte": return s !== null && s >= raw;
    case "gt": return s !== null && s > raw;
    case "lte": return s !== null && s <= raw;
    case "lt": return s !== null && s < raw;
    case "like": return s !== null && new RegExp("^" + raw.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/%/g, ".*").replace(/\*/g, ".*") + "$").test(s);
    case "ilike": return s !== null && new RegExp("^" + raw.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/%/g, ".*").replace(/\*/g, ".*") + "$", "i").test(s);
    case "is": return raw === "null" ? val === null || val === undefined : val === coerce(raw);
    case "in": return raw.replace(/^\(|\)$/g, "").split(",").map((x) => x.replace(/^"|"$/g, "")).includes(String(val));
    case "not": {
      const inner = raw;
      return !matches(row, key, inner);
    }
    default: return true;
  }
}

const RESERVED = new Set(["select", "order", "limit", "offset", "on_conflict", "columns"]);

export function installFakeSupabase(initial: Record<string, Row[]> = {}): FakeDb {
  const db: FakeDb = { tables: structuredClone(initial), missing: new Set(), rpc: {}, calls: [], blocked: [], externalCalls: [], unique: {}, storage: {}, defauts: {} };
  let seq = 1000;
  process.env.NEXT_PUBLIC_SUPABASE_URL = FAKE_SUPABASE_URL;
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "fake-anon";
  process.env.SUPABASE_SERVICE_ROLE_KEY = "fake-service";
  const json = (body: unknown, status = 200) => new Response(body === undefined ? null : JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url);
    if (url.origin !== FAKE_SUPABASE_URL) {
      const h = new Headers(init?.headers);
      db.externalCalls.push({ url: url.href, headers: Object.fromEntries(h.entries()), body: typeof init?.body === "string" ? init.body : "" });
      const r = db.external ? await db.external(url, init) : undefined;
      if (r) return r;
      db.blocked.push(url.origin);
      throw new Error(`appel reseau refuse par le test : ${url.origin}`);
    }
    const method = (init?.method ?? (input instanceof Request ? input.method : "GET")).toUpperCase();
    const headers = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined));
    if (url.pathname.startsWith("/storage/v1/object/")) {
      const cle = decodeURIComponent(url.pathname.slice("/storage/v1/object/".length));
      db.calls.push(`storage:${method}`);
      // Effacement (storage.remove) : espace dans l'adresse, chemins dans le corps ; rend les fichiers effaces.
      if (method === "DELETE") {
        if (db.storagePanne) return json({ statusCode: "500", error: "internal", message: "panne simulee" }, 500);
        const { prefixes } = JSON.parse(String(init?.body ?? "{}")) as { prefixes?: string[] };
        const la = (prefixes ?? []).filter((p) => db.storage[`${cle}/${p}`]);
        for (const p of la) delete db.storage[`${cle}/${p}`];
        return json(la.map((name) => ({ name, bucket_id: cle })));
      }
      if (method === "GET") {
        const contenu = db.storage[cle];
        if (!contenu) return json({ statusCode: "404", error: "not_found", message: "Object not found" }, 400);
        return new Response(new Uint8Array(contenu), { status: 200, headers: { "content-type": "application/octet-stream" } });
      }
      if (method === "POST" || method === "PUT") {
        const b = init?.body;
        const contenu = typeof b === "string" ? Buffer.from(b, "utf8") : b instanceof Uint8Array ? Buffer.from(b) : b instanceof ArrayBuffer ? Buffer.from(new Uint8Array(b)) : null;
        if (!contenu) return json({ statusCode: "400", error: "bad_body", message: "corps non gere par la fausse base" }, 400);
        const ecraser = method === "PUT" || headers.get("x-upsert") === "true";
        if (db.storage[cle] && !ecraser) return json({ statusCode: "409", error: "Duplicate", message: "The resource already exists" }, 400);
        db.storage[cle] = contenu;
        return json({ Id: cle, Key: cle });
      }
      return json({ message: "methode non geree" }, 405);
    }
    const parts = url.pathname.replace(/^\/rest\/v1\//, "").split("/");
    if (parts[0] === "rpc") {
      const fn = parts[1];
      db.calls.push(`rpc:${fn}`);
      const handler = db.rpc[fn];
      if (!handler) return json({ code: "PGRST202", message: "missing function" }, 404);
      const args = init?.body ? JSON.parse(String(init.body)) : {};
      try {
        return json(handler(args));
      } catch (e) {
        return json({ code: (e as { code?: string }).code ?? "P0001", message: e instanceof Error ? e.message : String(e) }, 400);
      }
    }
    const table = parts[0];
    db.calls.push(`${table}:${method}`);
    if (db.missing.has(table)) return json({ code: "PGRST205", message: "table absente" }, 404);
    const rows = (db.tables[table] ??= []);
    const filters: [string, string][] = [];
    for (const [k, v] of url.searchParams) if (!RESERVED.has(k)) filters.push([k, v]);
    const match = (r: Row) => filters.every(([k, v]) => {
      if (k === "or") {
        if (!db.evalOr) return true;
        // Virgules hors parentheses seulement : « col.not.in.(a,b) » reste entier.
        return v.replace(/^\(|\)$/g, "").split(/,(?![^(]*\))/).some((t) => {
          const i = t.indexOf(".");
          return i > 0 && matches(r, t.slice(0, i), t.slice(i + 1));
        });
      }
      return matches(r, k, v);
    });
    const single = (headers.get("accept") ?? "").includes("vnd.pgrst.object");
    const out = (list: Row[]) => {
      if (single) return list.length === 1 ? json(list[0]) : json({ code: "PGRST116", message: "0 or many rows" }, 406);
      return json(list);
    };
    if (method === "GET" || method === "HEAD") {
      let list = rows.filter(match).map((r) => ({ ...r }));
      const order = url.searchParams.get("order");
      if (order) {
        const [col, dir] = order.split(",")[0].split(".");
        list.sort((a, b) => String(a[col] ?? "").localeCompare(String(b[col] ?? "")) * (dir === "desc" ? -1 : 1));
      }
      // Pages (.range) : decalage puis limite, comme PostgREST.
      const offset = url.searchParams.get("offset");
      if (offset) list = list.slice(Number(offset));
      const limit = url.searchParams.get("limit");
      if (limit) list = list.slice(0, Number(limit));
      const res = out(list);
      if (method === "HEAD" || (headers.get("prefer") ?? "").includes("count=")) {
        return new Response(method === "HEAD" ? null : await res.text(), { status: res.status, headers: { "content-type": "application/json", "content-range": `0-${list.length}/${rows.filter(match).length}` } });
      }
      return res;
    }
    const body = init?.body ? JSON.parse(String(init.body)) : null;
    const prefer = headers.get("prefer") ?? "";
    const wantReturn = prefer.includes("return=representation");
    if (method === "POST") {
      const list = (Array.isArray(body) ? body : [body]) as Row[];
      const conflict = url.searchParams.get("on_conflict");
      const merged = prefer.includes("resolution=merge-duplicates");
      const inserted: Row[] = [];
      for (const r of list) {
        if (conflict && merged) {
          const keys = conflict.split(",");
          const hit = rows.find((x) => keys.every((k) => String(x[k]) === String(r[k])));
          if (hit) { Object.assign(hit, r); inserted.push({ ...hit }); continue; }
        }
        // Ajout seulement si la ligne n'existe pas (ON CONFLICT DO NOTHING).
        if (conflict && prefer.includes("resolution=ignore-duplicates") && rows.some((x) => conflict.split(",").every((k) => String(x[k]) === String(r[k])))) continue;
        const uk = db.unique[table]?.split(",") ?? [];
        if (uk.length && uk.every((k) => r[k] !== undefined && r[k] !== null) && rows.some((x) => uk.every((k) => String(x[k]) === String(r[k])))) return json({ code: "23505", message: "duplicate key" }, 409);
        const row = { ...db.defauts[table]?.(), id: r.id ?? String(seq++), created_at: r.created_at ?? new Date().toISOString(), ...r };
        rows.push(row);
        inserted.push({ ...row });
      }
      return wantReturn ? out(inserted) : new Response(null, { status: 201 });
    }
    if (method === "PATCH") {
      const hit = rows.filter(match);
      for (const r of hit) Object.assign(r, body as Row);
      return wantReturn ? out(hit.map((r) => ({ ...r }))) : new Response(null, { status: 204 });
    }
    if (method === "DELETE") {
      const gone = rows.filter(match);
      db.tables[table] = rows.filter((r) => !match(r));
      if (wantReturn) return out(gone);
      return new Response(null, { status: 204 });
    }
    return json({ message: "methode non geree" }, 405);
  }) as typeof fetch;
  return db;
}
