// Suivi des demandes d'indexation faites dans Search Console (nov. et dec.
// 2026). Module pur (page, serveur, tests). Un clic sur « Demander a Google »
// enregistre la demande ; le controle de chaque nuit dit ensuite si Google est
// repasse et si la page est indexee. Une adresse ne revient dans la liste du
// jour qu'apres 14 jours sans passage de Google.
import { isIndexedKey, sortForSubmission, type CheckKey } from "@/lib/pilotage/controle-core";

/** Une adresse demandee revient dans la liste apres 14 jours sans passage de Google. */
export const RESUBMIT_AFTER_DAYS = 14;
/** Demandes sur 24 heures glissantes : limite de Search Console, et longueur de la liste du jour. */
export const DAILY_REQUEST_LIMIT = 10;
/** Fenetre glissante de la limite (etape 1C, dec. 2026) : 24 heures, pas le jour du calendrier. */
export const REQUEST_WINDOW_MS = 24 * 3600_000;
/** Pause apres un refus de Google (quota depasse) : 24 heures. */
export const REFUSAL_PAUSE_MS = 24 * 3600_000;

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

/** Demande faite dans les dernieres 24 heures (liste du jour, bouton « Google a refuse »). */
export type RecentItem = { url: string; requestedAt: string };

export type IndexPlan = {
  toSubmit: ToSubmitItem[];
  /** Adresses a demander au-dela de la liste du jour. */
  later: number;
  tracked: TrackedItem[];
  /** Demandes des 24 dernieres heures (etape 1C : fenetre glissante). */
  requestedLast24h: number;
  /** Demandes encore possibles maintenant. */
  remaining: number;
  limitReached: boolean;
  /** Limite atteinte : heure ou une demande redevient possible (ISO). */
  nextAllowedAt: string | null;
  /** Demandes faites dans les dernieres 24 heures, les plus recentes en premier. */
  recent: RecentItem[];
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

/** Minuit (debut du jour) a Luxembourg, en heure universelle, d'un jour AAAA-MM-JJ. */
export function luxDayStart(day: string): number {
  const guess = Date.parse(`${day}T00:00:00Z`);
  // Ecart de Luxembourg avec l'heure universelle ce jour-la (1 h l'hiver, 2 h l'ete).
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Luxembourg", hour: "2-digit", hourCycle: "h23" }).format(new Date(guess));
  return guess - Number(parts) * 3600_000;
}

/**
 * Heure d'une demande. Sans heure exacte (avant le SQL 46), la demande compte
 * des minuit de son jour : la limite retombe alors au jour du calendrier.
 */
export function requestTime(r: Pick<IndexRequest, "requestedOn" | "requestedAt">): number {
  const at = r.requestedAt ? Date.parse(r.requestedAt) : Number.NaN;
  return Number.isNaN(at) ? luxDayStart(r.requestedOn) : at;
}

/**
 * Limite sur 24 heures glissantes (etape 1C) : demandes faites depuis
 * maintenant moins 24 h, et, si la limite est atteinte, heure ou la plus
 * ancienne de ces demandes sort de la fenetre.
 */
export function requestWindow(requests: Pick<IndexRequest, "requestedOn" | "requestedAt">[], now: Date): { count: number; nextAllowedAt: string | null } {
  const t = now.getTime();
  const times = requests
    .filter((r) => ISO_DAY.test(r.requestedOn))
    .map(requestTime)
    .filter((x) => x > t - REQUEST_WINDOW_MS && x <= t)
    .sort((a, b) => a - b);
  const count = times.length;
  const nextAllowedAt = count >= DAILY_REQUEST_LIMIT ? new Date(times[count - DAILY_REQUEST_LIMIT] + REQUEST_WINDOW_MS).toISOString() : null;
  return { count, nextAllowedAt };
}

/** Heure de Luxembourg « HH h MM » d'un horodatage. */
export function luxHourMinute(iso: string): string {
  const parts = new Intl.DateTimeFormat("fr-FR", { timeZone: "Europe/Luxembourg", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date(iso));
  const get = (k: string) => parts.find((p) => p.type === k)?.value ?? "00";
  return `${get("hour")} h ${get("minute")}`;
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
 * - now : heure du calcul de la limite sur 24 heures (par defaut, midi du jour)
 */
export function planIndexRequests(pending: { url: string; key: CheckKey }[], facts: Map<string, GoogleFact>, requests: IndexRequest[], today: string, now: Date = new Date(`${today}T12:00:00Z`)): IndexPlan {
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
  const win = requestWindow(valid, now);
  const recent = valid
    .filter((r) => {
      const at = requestTime(r);
      return at > now.getTime() - REQUEST_WINDOW_MS && at <= now.getTime();
    })
    .map((r) => ({ url: r.url, requestedAt: new Date(requestTime(r)).toISOString() }))
    .sort((a, b) => b.requestedAt.localeCompare(a.requestedAt) || a.url.localeCompare(b.url));
  return {
    toSubmit: due.slice(0, DAILY_REQUEST_LIMIT),
    later: Math.max(0, due.length - DAILY_REQUEST_LIMIT),
    tracked,
    requestedLast24h: win.count,
    remaining: Math.max(0, DAILY_REQUEST_LIMIT - win.count),
    limitReached: win.count >= DAILY_REQUEST_LIMIT,
    nextAllowedAt: win.nextAllowedAt,
    recent,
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
