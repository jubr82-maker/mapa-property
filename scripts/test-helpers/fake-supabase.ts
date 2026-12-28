// Fausse base Supabase en memoire pour les tests (etape 0, dec. 2026).
// Remplace globalThis.fetch : toute requete vers NEXT_PUBLIC_SUPABASE_URL
// (/rest/v1/<table> ou /rest/v1/rpc/<fonction>) est servie depuis la
// memoire, sans reseau. Toute autre requete est refusee (le test echoue
// s'il tente un appel reseau reel).
import { colonneAcceptee, colonnesDuDepot } from "./colonnes-sql";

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
  /** Sans effet depuis le 28 dec. 2026 : le filtre « or » est toujours applique. */
  evalOr?: boolean;
};

export const FAKE_SUPABASE_URL = "http://fake-supabase.test";

/**
 * Filtres (28 dec. 2026, H12) : memes regles que PostgREST et Postgres. Une
 * comparaison avec une valeur absente n'est ni vraie ni fausse (null) : la
 * ligne n'est pas rendue, avec ou sans « not ». Un operateur inconnu n'est
 * plus « toujours vrai » : la requete echoue, et le test entier sort en echec
 * meme si le code avale l'erreur.
 */
type Trois = boolean | null;
const inconnus: string[] = [];
process.on("exit", () => {
  if (!inconnus.length) return;
  process.stderr.write(`FAIL fausse base : filtre(s) non geres, resultat du test sans valeur : ${[...new Set(inconnus)].join(", ")}\n`);
  process.exitCode = 1;
});
/** Pour scripts/test-fausse-base.mts seulement : rend et oublie les filtres refuses expres. */
export const filtresRefuses = (): string[] => inconnus.splice(0);
function inconnu(quoi: string): never {
  inconnus.push(quoi);
  throw new Error(`fausse base : filtre non gere (${quoi})`);
}

/** Coupe sur les virgules hors parentheses, accolades et guillemets. */
function couper(s: string): string[] {
  const out: string[] = [];
  let prof = 0;
  let guillemet = false;
  let mot = "";
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === "\\" && guillemet) { mot += c + (s[++i] ?? ""); continue; }
    if (c === '"') guillemet = !guillemet;
    else if (!guillemet && (c === "(" || c === "{")) prof++;
    else if (!guillemet && (c === ")" || c === "}")) prof--;
    if (c === "," && !guillemet && prof === 0) { out.push(mot); mot = ""; continue; }
    mot += c;
  }
  if (mot || out.length) out.push(mot);
  return out;
}
const sansGuillemets = (v: string): string => (/^"[\s\S]*"$/.test(v) ? v.slice(1, -1).replace(/\\(.)/g, "$1") : v);

/** Valeur d'une colonne : « col », « col->cle », « col->>cle », « table.col » (ressource jointe). */
function valeur(row: Row, key: string): unknown {
  if (key in row) return row[key];
  let v: unknown = row;
  for (const m of key.split(/->>|->|\./)) v = v !== null && typeof v === "object" ? (v as Row)[m.replace(/^"|"$/g, "")] : undefined;
  return v;
}
const DATE_ISO = /^\d{4}-\d{2}-\d{2}([T ]\d{2}:\d{2}.*)?$/;
/** Nombres et dates compares par leur valeur, le reste comme du texte. */
function comparer(a: unknown, b: unknown): number {
  const [x, y] = [String(a), String(b)];
  if ((typeof a === "number" || typeof b === "number") && x.trim() && y.trim() && Number.isFinite(Number(x)) && Number.isFinite(Number(y))) return Number(x) - Number(y);
  if (DATE_ISO.test(x) && DATE_ISO.test(y)) return Date.parse(x) - Date.parse(y);
  return x < y ? -1 : x > y ? 1 : 0;
}
const motif = (raw: string, drapeaux: string) => new RegExp("^" + raw.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/%/g, "[\\s\\S]*").replace(/\*/g, "[\\s\\S]*").replace(/_/g, "[\\s\\S]") + "$", drapeaux);
const elements = (raw: string): unknown[] => (/^\[/.test(raw) ? (JSON.parse(raw) as unknown[]) : couper(raw.replace(/^\{|\}$/g, "")).map(sansGuillemets));
function contient(a: unknown, b: unknown): boolean {
  if (Array.isArray(b)) return Array.isArray(a) && b.every((x) => a.some((y) => contient(y, x)));
  if (b !== null && typeof b === "object") return a !== null && typeof a === "object" && Object.entries(b).every(([k, v]) => contient((a as Row)[k], v));
  return String(a) === String(b);
}
const non = (t: Trois): Trois => (t === null ? null : !t);

function matches(row: Row, key: string, expr: string): Trois {
  const i = expr.indexOf(".");
  const op = expr.slice(0, i);
  const raw = expr.slice(i + 1);
  if (op === "not") return non(matches(row, key, raw));
  const val = valeur(row, key);
  const absent = val === null || val === undefined;
  if (op === "is") {
    if (raw === "null") return absent;
    if (raw === "true" || raw === "false") return !absent && String(val) === raw;
    return inconnu(`is.${raw}`);
  }
  const simple = !["in", "cs", "cd", "ov"].includes(op);
  const v = simple ? sansGuillemets(raw) : raw;
  switch (op) {
    case "eq": return absent ? null : String(val) === v || (typeof val !== "string" && comparer(val, v) === 0) || (DATE_ISO.test(String(val)) && DATE_ISO.test(v) && comparer(val, v) === 0);
    case "neq": return non(matches(row, key, `eq.${raw}`));
    case "gte": return absent ? null : comparer(val, v) >= 0;
    case "gt": return absent ? null : comparer(val, v) > 0;
    case "lte": return absent ? null : comparer(val, v) <= 0;
    case "lt": return absent ? null : comparer(val, v) < 0;
    case "like": return absent ? null : motif(v, "").test(String(val));
    case "ilike": return absent ? null : motif(v, "i").test(String(val));
    case "match": return absent ? null : new RegExp(v).test(String(val));
    case "imatch": return absent ? null : new RegExp(v, "i").test(String(val));
    case "in": return absent ? null : couper(raw.replace(/^\(|\)$/g, "")).map(sansGuillemets).some((x) => String(val) === x || comparer(val, x) === 0);
    case "cs": return absent ? null : /^\{.*:/.test(raw) ? contient(val, JSON.parse(raw)) : contient(val, elements(raw));
    case "cd": return absent ? null : Array.isArray(val) && val.every((x) => elements(raw).map(String).includes(String(x)));
    case "ov": return absent ? null : Array.isArray(val) && val.some((x) => elements(raw).map(String).includes(String(x)));
    default: return inconnu(`${op || expr}`);
  }
}
/** « or=(...) » et « and=(...) », imbriques compris. */
function groupe(row: Row, genre: "or" | "and", v: string): Trois {
  const r = couper(v.replace(/^\(|\)$/g, "")).map((t): Trois => {
    const g = t.match(/^(not\.)?(or|and)\(([\s\S]*)\)$/);
    if (g) return g[1] ? non(groupe(row, g[2] as "or" | "and", `(${g[3]})`)) : groupe(row, g[2] as "or" | "and", `(${g[3]})`);
    const i = t.search(/\.(not\.)?(eq|neq|gte?|lte?|i?like|i?match|is|in|cs|cd|ov)\./);
    return i > 0 ? matches(row, t.slice(0, i), t.slice(i + 1)) : inconnu(`${genre}(${t})`);
  });
  if (genre === "or") return r.includes(true) ? true : r.includes(null) ? null : false;
  return r.includes(false) ? false : r.includes(null) ? null : true;
}
/** Tri sur toutes les colonnes ; valeurs absentes a la fin en montant, au debut en descendant. */
function trier(list: Row[], order: string): Row[] {
  const cles = couper(order).map((c) => {
    const m = c.match(/^(.*?)((?:\.(?:asc|desc|nullsfirst|nullslast))*)$/)!;
    const desc = m[2].includes(".desc");
    return { col: m[1].replace(/^(\w+)\((.*)\)$/, "$1.$2"), desc, debut: m[2].includes(".nullsfirst") || (desc && !m[2].includes(".nullslast")) };
  });
  return list.sort((a, b) => {
    for (const { col, desc, debut } of cles) {
      const [x, y] = [valeur(a, col) ?? null, valeur(b, col) ?? null];
      if (x === null || y === null) {
        if (x === y) continue;
        return (x === null) === debut ? -1 : 1;
      }
      const d = comparer(x, y);
      if (d) return desc ? -d : d;
    }
    return 0;
  });
}

const RESERVED = new Set(["select", "order", "limit", "offset", "on_conflict", "columns"]);

/** La vraie base ne rend jamais plus de 1 000 lignes par lecture (reglage « Max rows » de Supabase). */
export const LIGNES_MAX = 1000;

/**
 * Colonnes inconnues (28 dec. 2026, H12) : d'apres les fichiers SQL du depot
 * (colonnes-sql.ts). La requete est refusee avec les memes codes que la vraie
 * base, et le controle entier sort en echec, meme si le code avale l'erreur.
 */
const colonnesAbsentes: string[] = [];
process.on("exit", () => {
  if (!colonnesAbsentes.length) return;
  process.stderr.write(`FAIL fausse base : colonne(s) qu'aucun fichier SQL du depot ne cree : ${[...new Set(colonnesAbsentes)].join(", ")}\n`);
  process.exitCode = 1;
});
/** Pour scripts/test-fausse-base.mts seulement : rend et oublie les colonnes refusees expres. */
export const colonnesRefusees = (): string[] => colonnesAbsentes.splice(0);

const nomDeColonne = (s: string) => s.replace(/^[\w ]+:(?!:)/, "").split(/->|::|\./)[0].replace(/^"|"$/g, "").trim();
/** Colonnes citees par une lecture : [table, colonne]. */
function colonnesDuSelect(table: string, select: string): [string, string][] {
  return couper(select).flatMap((brut): [string, string][] => {
    const s = brut.trim();
    const joint = s.match(/^(?:\.\.\.)?(?:[\w ]+:)?(\w+)(?:!\w+)*\(([\s\S]*)\)$/);
    if (joint) return colonnesDuSelect(joint[1], joint[2]);
    return !s || s === "*" || /\(\)/.test(s) ? [] : [[table, nomDeColonne(s)]];
  });
}
function colonnesDuGroupe(v: string): string[] {
  return couper(v.replace(/^\(|\)$/g, "")).flatMap((t) => {
    const g = t.match(/^(?:not\.)?(?:or|and)\(([\s\S]*)\)$/);
    return g ? colonnesDuGroupe(`(${g[1]})`) : [t.slice(0, Math.max(0, t.search(/\.(not\.)?(eq|neq|gte?|lte?|i?like|i?match|is|in|cs|cd|ov)\./)))];
  });
}
function colonneInconnue(table: string, url: URL, corps: unknown): { ecriture: boolean; table: string; colonne: string } | null {
  const connues = colonnesDuDepot();
  const lues: [string, string][] = colonnesDuSelect(table, url.searchParams.get("select") ?? "");
  /** « col », « col->>cle » ou « jointe.col ». */
  const citer = (k: string) => {
    const j = k.match(/^(\w+)(?:!\w+)*\.(\w+)/);
    lues.push(j ? [j[1], j[2]] : [table, nomDeColonne(k)]);
  };
  for (const [k, v] of url.searchParams) {
    const r = k.match(/^(?:(\w+)\.)?(?:not\.)?(order|limit|offset|or|and)$/);
    const cible = r?.[1] ?? table;
    if (r?.[2] === "order") for (const c of couper(v)) { const p = c.replace(/(?:\.(?:asc|desc|nullsfirst|nullslast))+$/, "").replace(/^(\w+)\((.*)\)$/, "$1.$2"); if (r[1]) lues.push([cible, nomDeColonne(p)]); else citer(p); }
    else if (r && /^(or|and)$/.test(r[2])) for (const c of colonnesDuGroupe(v)) { if (r[1]) lues.push([cible, nomDeColonne(c)]); else if (c) citer(c); }
    else if (k === "on_conflict") for (const c of v.split(",")) citer(c);
    else if (!r && !RESERVED.has(k)) citer(k);
  }
  const absente = ([t, c]: [string, string]) => Boolean(c) && c !== "*" && connues.has(t) && !connues.get(t)!.has(c) && !colonneAcceptee(t, c);
  const lue = lues.find(absente);
  const ecrite = (Array.isArray(corps) ? corps : corps ? [corps] : []).flatMap((l) => Object.keys(l as Row)).map((c): [string, string] => [table, c]).find(absente);
  const trouvee = ecrite ?? lue;
  if (!trouvee) return null;
  colonnesAbsentes.push(trouvee.join("."));
  return { ecriture: Boolean(ecrite), table: trouvee[0], colonne: trouvee[1] };
}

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
    const body = init?.body ? JSON.parse(String(init.body)) : null;
    const absente = colonneInconnue(table, url, body);
    if (absente) return absente.ecriture ? json({ code: "PGRST204", message: `Could not find the '${absente.colonne}' column of '${absente.table}' in the schema cache` }, 400) : json({ code: "42703", message: `column ${absente.table}.${absente.colonne} does not exist` }, 400);
    const rows = (db.tables[table] ??= []);
    const filters: [string, string][] = [];
    // Reglages d'une ressource jointe (« crm_parties.order ») et filtres sur
    // elle : ils touchent les lignes jointes, et la ligne mere seulement si la
    // jointure est « !inner » (ou un objet deja a plat dans la ligne mere).
    const joints: [string, string, string][] = [];
    const select = url.searchParams.get("select") ?? "";
    for (const [k, v] of url.searchParams) {
      if (RESERVED.has(k)) continue;
      const j = k.match(/^([\w!]+)\.([\w>-]+)$/);
      if (j && !k.startsWith("not.") && rows.some((r) => Array.isArray(r[j[1]]))) {
        joints.push([j[1], j[2], v]);
        continue;
      }
      if (j && ["order", "limit", "offset"].includes(j[2])) continue;
      filters.push([k, v]);
    }
    const jointure = (r: Row): Row => {
      const out = { ...r };
      for (const [t, k, v] of joints) {
        if (!Array.isArray(out[t])) continue;
        const l = [...(out[t] as Row[])];
        out[t] = k === "order" ? trier(l, v) : k === "limit" ? l.slice(0, Number(v)) : k === "offset" ? l.slice(Number(v)) : l.filter((x) => (k === "or" || k === "and" ? groupe(x, k, v) : matches(x, k, v)) === true);
      }
      return out;
    };
    const match = (r: Row) =>
      filters.every(([k, v]) => {
        const g = k.match(/^(not\.)?(or|and)$/);
        const t = g ? (g[1] ? non(groupe(r, g[2] as "or" | "and", v)) : groupe(r, g[2] as "or" | "and", v)) : matches(r, k, v);
        return t === true;
      }) && joints.every(([t]) => !new RegExp(`\\b${t}(![\\w]+)*!inner`).test(select) || ((jointure(r)[t] as Row[] | undefined)?.length ?? 0) > 0);
    const single = (headers.get("accept") ?? "").includes("vnd.pgrst.object");
    const out = (list: Row[]) => {
      if (single) return list.length === 1 ? json(list[0]) : json({ code: "PGRST116", message: "0 or many rows" }, 406);
      return json(list);
    };
    if (method === "GET" || method === "HEAD") {
      let list = rows.filter(match).map(jointure);
      const order = url.searchParams.get("order");
      if (order) list = trier(list, order);
      // Pages (.range) : decalage puis limite, comme PostgREST.
      const offset = url.searchParams.get("offset");
      if (offset) list = list.slice(Number(offset));
      const limit = url.searchParams.get("limit");
      // Au plus 1 000 lignes, meme sans limite ou avec une limite plus haute (H12).
      list = list.slice(0, limit ? Math.min(Number(limit), LIGNES_MAX) : LIGNES_MAX);
      const res = out(list);
      if (method === "HEAD" || (headers.get("prefer") ?? "").includes("count=")) {
        return new Response(method === "HEAD" ? null : await res.text(), { status: res.status, headers: { "content-type": "application/json", "content-range": `0-${list.length}/${rows.filter(match).length}` } });
      }
      return res;
    }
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
        // « id » et « created_at » poses par la base, seulement si la table les a.
        const a = (c: string) => colonnesDuDepot().get(table)?.has(c) ?? true;
        const row: Row = { ...db.defauts[table]?.(), ...(a("id") ? { id: r.id ?? String(seq++) } : {}), ...(a("created_at") ? { created_at: r.created_at ?? new Date().toISOString() } : {}), ...r };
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
