// Suivi des demandes d'indexation faites dans Search Console (nov. et dec.
// 2026). Module pur (page, serveur, tests). Un clic sur « Demander a Google »
// enregistre la demande ; le controle de chaque nuit dit ensuite si Google est
// repasse et si la page est indexee. Une adresse ne revient dans la liste du
// jour qu'apres 14 jours sans passage de Google.
import { isIndexedKey, sortForSubmission, type CheckKey } from "@/lib/pilotage/controle-core";

/** Une adresse demandee revient dans la liste apres 14 jours sans passage de Google. */
export const RESUBMIT_AFTER_DAYS = 14;
/** Demandes par jour : limite de Search Console, et longueur de la liste du jour. */
export const DAILY_REQUEST_LIMIT = 10;

export type IndexRequest = {
  url: string;
  /** Jour de la derniere demande (AAAA-MM-JJ, Luxembourg). */
  requestedOn: string;
  /** Heure exacte de la derniere demande (SQL 46). */
  requestedAt?: string | null;
  /** Nombre de demandes deja faites pour cette adresse. */
  count?: number;
  /** Demande precedente, remise en place si la derniere etait une erreur. */
  previousAt?: string | null;
  /** Dernier passage de Google posterieur a la demande. */
  lastCrawlAt?: string | null;
  /** Premier jour ou le controle a vu la page indexee, apres la demande. */
  indexedOn?: string | null;
};

/** Ce que le dernier controle Google dit d'une adresse. */
export type GoogleFact = { key: CheckKey; lastCrawlAt: string | null; checkedOn: string | null };

/** `attempt` : numero de la demande a faire (1, 2, 3...). */
export type ToSubmitItem = { url: string; key: CheckKey; requestedOn: string | null; attempt: number };

/**
 * waiting : demandee, Google n'est pas repasse. crawled : il est repasse, page
 * pas encore indexee. indexed : indexee. again : 14 jours sans passage.
 */
export type TrackStep = "waiting" | "crawled" | "indexed" | "again";
export type TrackedItem = {
  url: string;
  requestedOn: string;
  count: number;
  crawledOn: string | null;
  indexedOn: string | null;
  key: CheckKey | null;
  step: TrackStep;
};

export type IndexPlan = {
  toSubmit: ToSubmitItem[];
  /** Adresses a demander au-dela de la liste du jour. */
  later: number;
  tracked: TrackedItem[];
  requestedToday: number;
  remaining: number;
  limitReached: boolean;
};

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

/** Jour civil a Luxembourg d'un horodatage ; null s'il est illisible. */
export function dayOf(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Luxembourg" }).format(d);
}

export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
}

/** Google est-il passe APRES la demande ? A l'heure pres si elle est connue, sinon au jour pres. */
export function crawledAfter(r: Pick<IndexRequest, "requestedOn" | "requestedAt">, crawlAt: string | null | undefined): boolean {
  const day = dayOf(crawlAt);
  if (!day) return false;
  return r.requestedAt ? Date.parse(crawlAt as string) > Date.parse(r.requestedAt) : day > r.requestedOn;
}

/** Dernier passage connu apres la demande (memoire ou dernier controle). */
function crawlSince(r: IndexRequest, fact: GoogleFact | undefined): string | null {
  const seen = [r.lastCrawlAt, fact?.lastCrawlAt].filter((x): x is string => crawledAfter(r, x));
  return seen.sort((a, b) => Date.parse(b) - Date.parse(a))[0] ?? null;
}

/**
 * Liste du jour et suivi.
 * - pending : adresses que Google n'a pas encore indexees
 * - facts : dernier etat Google connu de chaque adresse
 * - requests : demandes enregistrees ; today : AAAA-MM-JJ, Luxembourg
 * Jamais dans la liste : une adresse indexee, une adresse demandee depuis moins
 * de 14 jours, une adresse que Google a visitee apres la derniere demande.
 */
export function planIndexRequests(pending: { url: string; key: CheckKey }[], facts: Map<string, GoogleFact>, requests: IndexRequest[], today: string): IndexPlan {
  const valid = requests.filter((r) => ISO_DAY.test(r.requestedOn));
  const byUrl = new Map(valid.map((r) => [r.url, r]));
  const due: ToSubmitItem[] = [];
  for (const p of sortForSubmission(pending)) {
    const fact = facts.get(p.url);
    if (fact && isIndexedKey(fact.key)) continue;
    const r = byUrl.get(p.url);
    if (r && (daysBetween(r.requestedOn, today) < RESUBMIT_AFTER_DAYS || crawlSince(r, fact))) continue;
    due.push({ url: p.url, key: p.key, requestedOn: r?.requestedOn ?? null, attempt: (r ? (r.count ?? 1) : 0) + 1 });
  }
  const dueUrls = new Set(due.map((d) => d.url));
  const tracked = valid.map((r): TrackedItem => {
    const fact = facts.get(r.url);
    const crawledOn = dayOf(crawlSince(r, fact));
    const indexedOn = r.indexedOn ?? (fact?.key === "g_indexed" ? fact.checkedOn : null);
    // Page indexee puis sortie de l'index : le suivi montre l'etat actuel.
    const stillIndexed = Boolean(indexedOn) && (!fact || fact.key === "g_indexed");
    const step: TrackStep = stillIndexed ? "indexed" : crawledOn ? "crawled" : dueUrls.has(r.url) ? "again" : "waiting";
    return { url: r.url, requestedOn: r.requestedOn, count: r.count ?? 1, crawledOn, indexedOn, key: fact?.key ?? null, step };
  });
  tracked.sort((a, b) => b.requestedOn.localeCompare(a.requestedOn) || a.url.localeCompare(b.url));
  const requestedToday = valid.filter((r) => r.requestedOn === today).length;
  return {
    toSubmit: due.slice(0, DAILY_REQUEST_LIMIT),
    later: Math.max(0, due.length - DAILY_REQUEST_LIMIT),
    tracked,
    requestedToday,
    remaining: Math.max(0, DAILY_REQUEST_LIMIT - requestedToday),
    limitReached: requestedToday >= DAILY_REQUEST_LIMIT,
  };
}

/** Ce que le controle de la nuit ajoute a la memoire des demandes. */
export function trackingUpdates(requests: IndexRequest[], facts: Map<string, GoogleFact>): { url: string; lastCrawlAt?: string; indexedOn?: string }[] {
  const out: { url: string; lastCrawlAt?: string; indexedOn?: string }[] = [];
  for (const r of requests) {
    const fact = facts.get(r.url);
    if (!fact) continue;
    const crawl = crawlSince(r, fact);
    const lastCrawlAt = crawl && crawl !== r.lastCrawlAt ? crawl : undefined;
    const indexedOn = !r.indexedOn && fact.key === "g_indexed" && fact.checkedOn ? fact.checkedOn : undefined;
    if (lastCrawlAt || indexedOn) out.push({ url: r.url, ...(lastCrawlAt ? { lastCrawlAt } : {}), ...(indexedOn ? { indexedOn } : {}) });
  }
  return out;
}
