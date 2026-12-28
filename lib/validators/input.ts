// Validation stricte des entrees (etape 1, dec. 2026). Complete les
// validateurs du projet (lib/validators/contact.ts, libphonenumber-js) : le
// projet n'a pas d'autre bibliotheque de validation directe.
//
// Regles communes aux formulaires publics, aux actions admin et aux
// parametres d'adresse :
//   - corps de requete borne AVANT d'etre analyse ;
//   - chaque texte a une longueur maximale ; au-dela, la demande est refusee
//     (jamais coupee en silence) ;
//   - codes, langues et identifiants controles par une forme fermee.

import { LONGUEURS } from "@/lib/forms/listes";

export type FieldRule= { max: number; pattern?: RegExp };

/** Texte court d'une seule ligne, sans balise ni caractere de controle. */
const PLAIN = /^[^<>\u0000-\u001f]+$/;

export const RULES = {
  email: { max: LONGUEURS.email },
  name: { max: LONGUEURS.nom, pattern: PLAIN },
  phone: { max: LONGUEURS.telephone, pattern: PLAIN },
  subject: { max: 200, pattern: PLAIN },
  message: { max: LONGUEURS.message },
  shortText: { max: 300 },
  code: { max: 80, pattern: PLAIN },
  source: { max: 300, pattern: PLAIN },
  ref: { max: 300, pattern: PLAIN },
  lang: { max: 5, pattern: /^(fr|en|de)$/ },
  token: { max: 4096 },
} satisfies Record<string, FieldRule>;

/**
 * Nom du premier champ refuse, ou null. Champ absent, null ou vide : permis
 * (les champs obligatoires sont controles par chaque route). Valeur qui
 * n'est pas un texte, trop longue, hors forme ou avec un caractere nul :
 * refusee.
 */
export function invalidField(body: Record<string, unknown>, rules: Record<string, FieldRule>): string | null {
  for (const [key, rule] of Object.entries(rules)) {
    const v = body[key];
    if (v === undefined || v === null || v === "") continue;
    if (typeof v !== "string" || v.length > rule.max || v.includes("\u0000")) return key;
    if (rule.pattern && !rule.pattern.test(v.trim())) return key;
  }
  return null;
}

/** Corps JSON d'une demande publique : 64 Ko au plus, objet seulement. */
export const MAX_PUBLIC_BODY_BYTES = 64 * 1024;

/**
 * Lit le corps en s'arretant des que la limite est depassee. Corps vide ou
 * illisible : objet vide (la route refuse ensuite les champs manquants).
 * Corps trop gros : null, a refuser avec le code 413.
 */
export async function readJsonBody<T extends object = Record<string, unknown>>(req: Request, maxBytes = MAX_PUBLIC_BODY_BYTES): Promise<T | null> {
  if (Number(req.headers.get("content-length") ?? 0) > maxBytes) return null;
  const reader = req.body?.getReader();
  if (!reader) return {} as T;
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxBytes) {
        await reader.cancel().catch(() => undefined);
        return null;
      }
      chunks.push(value);
    }
    const parsed: unknown = JSON.parse(Buffer.concat(chunks).toString("utf8"));
    return (parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {}) as T;
  } catch {
    return {} as T;
  }
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuid(v: unknown): v is string {
  return typeof v === "string" && UUID.test(v);
}

/** Identifiant d'une ligne : UUID, ou entier positif (anciennes tables). */
export function isRowId(v: unknown): v is string {
  return isUuid(v) || (typeof v === "string" && /^[1-9]\d{0,18}$/.test(v));
}

/** Nombre fini dans un intervalle, sinon null. */
export function boundedNumber(v: unknown, min: number, max: number): number | null {
  if (v === null || v === undefined || v === "") return null;
  const n = typeof v === "number" ? v : typeof v === "string" ? Number(v) : Number.NaN;
  return Number.isFinite(n) && n >= min && n <= max ? n : null;
}

/** Date au format AAAA-MM-JJ qui existe vraiment. */
export function isIsoDate(v: unknown): v is string {
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const d = new Date(`${v}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
}

/** Date seule, ou date et heure ISO : debut AAAA-MM-JJ reel, 40 caracteres au plus. */
export function isIsoDateOrTime(v: unknown): v is string {
  return typeof v === "string" && v.length <= 40 && isIsoDate(v.slice(0, 10)) && (v.length === 10 || !Number.isNaN(Date.parse(v)));
}

/** Adresse web en https, bornee, sans identifiants. */
export function isHttpsUrl(v: unknown, max = 2000): v is string {
  if (typeof v !== "string" || v.length > max) return false;
  try {
    const u = new URL(v);
    return u.protocol === "https:" && !u.username && !u.password;
  } catch {
    return false;
  }
}

/** Video d'un bien : adresse https, ou fichier du site (chemin interne). */
export function isVideoUrl(v: unknown): v is string {
  return isHttpsUrl(v) || (typeof v === "string" && v.length <= 500 && /^\/(?![/\\])[\w./%-]+$/.test(v));
}

// ---------------------------------------------------------------------------
// Objets libres (formulaire d'estimation, evenements de suivi) : ni cle ni
// texte sans limite, profondeur bornee, cles secretes ou inutiles retirees.
// ---------------------------------------------------------------------------
export function boundedJson(
  v: unknown,
  opts: { maxKeys?: number; maxString?: number; maxItems?: number; depth?: number; drop?: readonly string[] } = {},
): unknown {
  const { maxKeys = 80, maxString = 500, maxItems = 50, depth = 4, drop = [] } = opts;
  if (v === null || typeof v === "boolean") return v;
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  if (typeof v === "string") return v.replace(/\u0000/g, "").slice(0, maxString);
  if (depth <= 0 || typeof v !== "object") return null;
  const next = { ...opts, depth: depth - 1 };
  if (Array.isArray(v)) return v.slice(0, maxItems).map((x) => boundedJson(x, next));
  const out: Record<string, unknown> = {};
  for (const [k, val] of Object.entries(v as Record<string, unknown>).slice(0, maxKeys)) {
    if (val === undefined || drop.includes(k) || !/^[\w.-]{1,60}$/.test(k) || k === "__proto__") continue;
    out[k] = boundedJson(val, next);
  }
  return out;
}

// ---------------------------------------------------------------------------
// Actions de suivi de l'admin (leads, mandats, liste d'attente, ARCOVA,
// demandes off-market) : identifiant, statut de la liste fermee, textes et
// date bornes.
// ---------------------------------------------------------------------------
export const ADMIN_NOTE_MAX = 10000;
export const ADMIN_REASON_MAX = 1000;

export type WorkflowIssue = "id" | "status" | "too_long" | "date" | "value";

export function workflowIssue(
  input: { id: unknown; status?: unknown; reason?: unknown; note?: unknown; date?: unknown },
  statuses: readonly string[] = [],
): WorkflowIssue | null {
  if (!isRowId(input.id)) return "id";
  if (input.status !== undefined && !(typeof input.status === "string" && statuses.includes(input.status))) return "status";
  if (input.reason !== undefined && input.reason !== null && !(typeof input.reason === "string" && input.reason.length <= ADMIN_REASON_MAX)) return "too_long";
  if (input.note !== undefined && input.note !== null && !(typeof input.note === "string" && input.note.length <= ADMIN_NOTE_MAX)) return "too_long";
  if (input.date !== undefined && input.date !== null && input.date !== "" && !isIsoDateOrTime(input.date)) return "date";
  return null;
}
