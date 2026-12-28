// Barriere IA (15 dec. 2026) : controle de fuite, chaque jour (tache
// /api/cron/daily) et avec le bouton « Lancer le controle du site » de
// l'admin. Chaque controle donne un etat vert, orange ou rouge, note dans
// controles_fuite (SQL 56) avec seulement des nombres et des codes ; tout
// rouge envoie une alerte (lib/security/alertes-securite.ts).
//   1. tables_publiques   : avec la cle PUBLIQUE du site seulement, lire
//                           chaque table sensible : une ligne lue = rouge ;
//   2. espace_conformite  : lister chaque espace prive (« conformite »,
//                           « documents », « offmarket-photos ») avec la cle
//                           publique : un fichier vu = rouge ;
//   3. pages_publiques    : pages du sitemap, tout e-mail ou telephone autre
//                           que les contacts publics officiels de MAPA
//                           Property = rouge (la fiche piege aussi) ;
//   4. fichiers_sensibles : /.env, /.env.local, /.git... ne doivent pas
//                           repondre ;
//   5. cles_publiques     : code JavaScript publie par le site : aucune cle ;
//   6. fiche_piege        : presente, chiffree, intacte (remplie chiffree a
//                           la premiere execution si le SQL 56 vient d'etre
//                           lance).
// Aucune valeur trouvee n'est jamais notee ni envoyee : seulement le nombre
// et le chemin de la page ou le nom de la table. Serveur seulement.
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { supabaseService } from "@/lib/supabase-service";
import { collectSitemapUrls, controleBase, fetchFollow } from "@/lib/pilotage/controle-site";
import { runWithBudget } from "@/lib/pilotage/controle-core";
import { BUCKET_CONFORMITE } from "@/lib/conformite/fichiers";
import { contientPiege, ID_PIEGE, REF_PIEGE, VALEURS_PIEGE } from "@/lib/security/piege";
import { lirePiegeAutorise } from "@/lib/security/piege-lecture";
import { ouvrir, preparerContact } from "@/lib/conformite/chiffrement";
import { isFieldCryptoConfigured } from "@/lib/security/field-crypto";
import { chercherCles } from "@/lib/security/motifs-cles.mjs";
import { TABLES_PRIVEES, verdictLecture } from "@/lib/security/tables-base.mjs";
import { signalerFuite, signalerPiege } from "@/lib/security/alertes-securite";

export const CONTROLES_FUITE = ["tables_publiques", "espace_conformite", "pages_publiques", "fichiers_sensibles", "cles_publiques", "fiche_piege"] as const;
export type ControleFuite = (typeof CONTROLES_FUITE)[number];
export type EtatControle = "vert" | "orange" | "rouge";
export type ResultatControle = { controle: ControleFuite; etat: EtatControle; detail: Record<string, number | string | boolean | null>; objets?: string[] };

/** Tables qui contiennent des donnees de client ou de securite : jamais lisibles par le public. Liste unique (audit du 28 dec. 2026). */
export const TABLES_SENSIBLES: readonly string[] = TABLES_PRIVEES;

/** Espaces de stockage prives, avec les dossiers a regarder (audit du 28 dec. 2026, E4). */
export const ESPACES_PRIVES: readonly (readonly [string, readonly string[]])[] = [
  [BUCKET_CONFORMITE, ["", "pieces", "documents-signes", "preuves"]],
  ["documents", [""]],
  ["offmarket-photos", [""]],
];

/** Contacts publics officiels de MAPA Property (site, signature). */
export const TELEPHONES_PUBLICS = ["+352691620127", "+352691113018"];
const emailPublic = (e: string) => /@(mapaproperty\.lu|mapagroup\.org)$/i.test(e) || /@[a-z0-9-]+\.(etat|public)\.lu$/i.test(e);

/** Adresses qui ne doivent jamais repondre (fichiers de cles, depot git, sauvegardes). */
export const FICHIERS_SENSIBLES = [
  "/.env", "/.env.local", "/.env.production", "/.env.production.local", "/.git/config", "/.git/HEAD",
  "/backup.sql", "/dump.sql", "/backup.zip", "/backups/", "/supabase/sql/56_barriere_ia.sql", "/mapa.env",
];

type Fetcher = typeof fetch;

// ---------------------------------------------------------------------------
// 1 et 2. Lecture avec la cle publique
// ---------------------------------------------------------------------------

function clientPublic(opts: { url?: string; cle?: string; fetcher?: Fetcher }): SupabaseClient | null {
  const url = opts.url ?? process.env.NEXT_PUBLIC_SUPABASE_URL;
  const cle = opts.cle ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !cle) return null;
  return createClient(url, cle, { auth: { persistSession: false, autoRefreshToken: false }, global: opts.fetcher ? { fetch: opts.fetcher } : undefined });
}

export async function controleTablesPubliques(opts: { url?: string; cle?: string; fetcher?: Fetcher } = {}): Promise<ResultatControle> {
  const pub = clientPublic(opts);
  if (!pub) return { controle: "tables_publiques", etat: "orange", detail: { cle_publique: false } };
  // La bibliotheque ne lance pas d'exception : une panne revient dans `error`
  // (statut 0). Vert seulement si la base a repondu « refus » ou « vide ».
  const verdicts = new Map<string, string>();
  const lire = async (t: string) => {
    try {
      const { data, error, status } = await pub.from(t).select("*").limit(1).retry(false).abortSignal(AbortSignal.timeout(10_000));
      verdicts.set(t, verdictLecture({ statut: status, code: error ? error.code || "erreur" : null, lignes: Array.isArray(data) ? data.length : null }));
    } catch {
      verdicts.set(t, "injoignable");
    }
  };
  for (let i = 0; i < TABLES_SENSIBLES.length; i += 8) await Promise.all(TABLES_SENSIBLES.slice(i, i + 8).map(lire));
  const avec = (v: string) => TABLES_SENSIBLES.filter((t) => verdicts.get(t) === v);
  const lues = avec("lisible");
  const injoignables = avec("injoignable");
  const absentes = avec("absente").length;
  return {
    controle: "tables_publiques",
    etat: lues.length ? "rouge" : injoignables.length || absentes === TABLES_SENSIBLES.length ? "orange" : "vert",
    detail: { tables: TABLES_SENSIBLES.length, lisibles: lues.length, injoignables: injoignables.length, absentes },
    objets: lues.length ? lues : injoignables,
  };
}

/** Refus de droit rendu par le stockage (HTTP 400 ou 403, code 403 dans le corps). */
const refusStockage = (e: unknown) => {
  const { statusCode, status } = (e ?? {}) as { statusCode?: string | number; status?: number };
  return String(statusCode ?? "") === "403" || (statusCode == null && status === 403);
};

export async function controleEspaceConformite(opts: { url?: string; cle?: string; fetcher?: Fetcher } = {}): Promise<ResultatControle> {
  const pub = clientPublic(opts);
  if (!pub) return { controle: "espace_conformite", etat: "orange", detail: { cle_publique: false } };
  try {
    let vus = 0;
    const ouverts: string[] = [];
    const injoignables = new Set<string>();
    for (const [espace, dossiers] of ESPACES_PRIVES) {
      const avant = vus;
      for (const dossier of dossiers) {
        const { data, error } = await pub.storage.from(espace).list(dossier, { limit: 5 });
        if (!error && Array.isArray(data)) vus += data.filter((f) => f && f.name && f.name !== ".emptyFolderPlaceholder").length;
        else if (!refusStockage(error)) injoignables.add(espace);
      }
      if (vus > avant) ouverts.push(espace);
    }
    return {
      controle: "espace_conformite",
      etat: vus ? "rouge" : injoignables.size ? "orange" : "vert",
      detail: { fichiers_vus: vus, injoignables: injoignables.size },
      objets: ouverts.length ? ouverts : [...injoignables],
    };
  } catch {
    return { controle: "espace_conformite", etat: "orange", detail: { joignable: false } };
  }
}

// ---------------------------------------------------------------------------
// 3. Pages publiques
// ---------------------------------------------------------------------------

const RE_EMAIL = /(?<![\w.%+-])[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}/g;
// Numero international (+ ou 00), ou lien tel:.
const RE_TEL = /(?:tel:|(?<![\w/+%=.-]))(?:\+|00)[1-9]\d{0,2}(?:[\s.\-]?\(?\d{1,4}\)?)(?:[\s.\-]?\d{2,4}){2,5}(?![\w])/g;
const EXT_FICHIER = /\.(png|jpe?g|gif|webp|avif|svg|ico|js|css|map|woff2?)$/i;

/** E-mails et telephones d'une page qui ne sont pas des contacts publics de MAPA. Fonction pure. */
export function analyserPage(html: string): { emails: number; telephones: number; piege: boolean } {
  const texte = String(html ?? "").replace(/&#64;|&#x40;|\\u0040/gi, "@");
  let emails = 0;
  for (const m of texte.matchAll(RE_EMAIL)) {
    const e = m[0];
    if (EXT_FICHIER.test(e) || emailPublic(e)) continue;
    emails++;
  }
  let telephones = 0;
  for (const m of texte.matchAll(RE_TEL)) {
    const n = m[0].replace(/^tel:/, "").replace(/[^\d+]/g, "").replace(/^00/, "+");
    const chiffres = n.replace(/\D/g, "");
    if (chiffres.length < 8 || chiffres.length > 15) continue;
    if (TELEPHONES_PUBLICS.includes(n)) continue;
    // Exemple de champ de saisie (« +352 621 000 000 » : se termine par six zeros).
    if (/000000$/.test(chiffres)) continue;
    telephones++;
  }
  return { emails, telephones, piege: contientPiege(texte) };
}

export async function controlePagesPubliques(opts: { base?: string; fetcher?: Fetcher; budgetMs?: number; maxPages?: number } = {}): Promise<ResultatControle> {
  const base = opts.base ?? controleBase();
  const fetcher = opts.fetcher ?? fetch;
  const deadline = Date.now() + (opts.budgetMs ?? 60_000);
  let robots: string | null = null;
  try {
    const r = await fetcher(`${base}/robots.txt`, { cache: "no-store", signal: AbortSignal.timeout(15_000) });
    robots = r.ok ? await r.text() : null;
  } catch {
    robots = null;
  }
  const { urls } = await collectSitemapUrls(base, robots, fetcher);
  const pages = urls.slice(0, opts.maxPages ?? 600);
  if (!pages.length) return { controle: "pages_publiques", etat: "orange", detail: { pages: 0 } };
  const touchees: string[] = [];
  const nonLues: string[] = [];
  let lues = 0;
  let piege = false;
  const r = await runWithBudget(pages, 0, async (p) => {
    const lire = () => fetchFollow(`${base}${p}`, 5, fetcher, deadline);
    const lue = (x: Awaited<ReturnType<typeof lire>>) => x.status >= 200 && x.status < 300 && x.html !== null;
    let f = await lire();
    if (!lue(f)) f = await lire();
    if (!lue(f)) nonLues.push(p);
    else lues++;
    if (!f.html) return;
    const a = analyserPage(f.html);
    if (a.piege) piege = true;
    if (a.emails || a.telephones || a.piege) touchees.push(p);
  }, { concurrency: 6, deadline });
  if (piege) await signalerPiege("piege_page", touchees[0] ?? "page");
  // Une page non lue (panne, temps ecoule, plan de site trop long) ne prouve rien.
  const complet = r.done && !nonLues.length && pages.length === urls.length;
  return {
    controle: "pages_publiques",
    etat: touchees.length ? "rouge" : complet ? "vert" : "orange",
    detail: { pages: urls.length, lues, touchees: touchees.length, complet },
    objets: (touchees.length ? touchees : nonLues).slice(0, 5),
  };
}

// ---------------------------------------------------------------------------
// 4. Fichiers sensibles
// ---------------------------------------------------------------------------

export async function controleFichiersSensibles(opts: { base?: string; fetcher?: Fetcher } = {}): Promise<ResultatControle> {
  const base = opts.base ?? controleBase();
  const fetcher = opts.fetcher ?? fetch;
  const ouverts: string[] = [];
  let injoignables = 0;
  for (const chemin of FICHIERS_SENSIBLES) {
    try {
      const res = await fetcher(`${base}${chemin}`, { redirect: "follow", cache: "no-store", signal: AbortSignal.timeout(15_000) });
      const type = res.headers.get("content-type") ?? "";
      // Une page HTML du site (page « introuvable » rendue en 200 par une
      // redirection de langue) n'est pas le fichier : seul un contenu brut compte.
      if (res.ok && !type.includes("text/html")) ouverts.push(chemin);
      await res.body?.cancel().catch(() => undefined);
    } catch {
      injoignables++;
    }
  }
  return {
    controle: "fichiers_sensibles",
    etat: ouverts.length ? "rouge" : injoignables ? "orange" : "vert",
    detail: { adresses: FICHIERS_SENSIBLES.length, ouvertes: ouverts.length, injoignables },
    objets: ouverts,
  };
}

// ---------------------------------------------------------------------------
// 5. Cles dans le code publie
// ---------------------------------------------------------------------------

export async function controleClesPubliques(opts: { base?: string; fetcher?: Fetcher; maxFichiers?: number } = {}): Promise<ResultatControle> {
  const base = opts.base ?? controleBase();
  const fetcher = opts.fetcher ?? fetch;
  const trouves = new Set<string>();
  const nonLus: string[] = [];
  let lus = 0;
  const analyser = (t: string) => {
    lus++;
    for (const type of chercherCles(t, { publie: true }) as string[]) trouves.add(type);
  };
  try {
    // Accueil, un formulaire, l'estimation, la connexion de l'admin et une
    // fiche de bien : chacun charge ses propres scripts (D10).
    const pages: string[] = [...PAGES_DES_SCRIPTS];
    const scripts = new Set<string>();
    for (const p of pages) {
      const { html, status } = await fetchFollow(`${base}${p}`, 5, fetcher);
      if (html === null || status < 200 || status >= 300) {
        nonLus.push(p);
        continue;
      }
      analyser(html);
      for (const m of html.matchAll(/(?:src|href)="(\/_next\/static\/[^"]+\.js)"/g)) scripts.add(m[1]);
      const fiche = p === "/fr" ? /href="(\/fr\/biens\/[a-z0-9][\w-]*)"/.exec(html)?.[1] : undefined;
      if (fiche) pages.push(fiche);
    }
    const liste = [...scripts];
    const max = opts.maxFichiers ?? 200;
    nonLus.push(...liste.slice(max));
    for (const s of liste.slice(0, max)) {
      try {
        const r = await fetcher(`${base}${s}`, { cache: "no-store", signal: AbortSignal.timeout(15_000) });
        if (r.ok) analyser(await r.text());
        else nonLus.push(s);
      } catch {
        nonLus.push(s);
      }
    }
    if (!liste.length) nonLus.push("scripts");
  } catch {
    return { controle: "cles_publiques", etat: "orange", detail: { joignable: false } };
  }
  return { controle: "cles_publiques", etat: trouves.size ? "rouge" : nonLus.length ? "orange" : "vert", detail: { fichiers: lus, non_lus: nonLus.length, types: trouves.size }, objets: trouves.size ? [...trouves] : nonLus.slice(0, 5) };
}

const PAGES_DES_SCRIPTS = ["/fr", "/fr/contact", "/fr/services/estimer", "/admin/login"] as const;

/** Noms gardes en entier dans la limite de 200 caracteres ; le reste est compte (« +12 »). */
function resumerObjets(objets: readonly string[]): string | null {
  let garde = 0;
  let texte = "";
  for (const o of objets) {
    const suite = texte ? `${texte},${o}` : o;
    if (suite.length > 190) break;
    texte = suite;
    garde++;
  }
  const reste = objets.length - garde;
  return [texte, reste ? `+${reste}` : ""].filter(Boolean).join(",") || null;
}

// ---------------------------------------------------------------------------
// 6. Fiche piege
// ---------------------------------------------------------------------------

/**
 * Fiche piege presente et intacte. Seule lecture autorisee (page de
 * controle prevue). Si le SQL 56 vient de la creer (champs vides) et que la
 * cle existe, elle est remplie chiffree comme toute fiche.
 */
export async function controleFichePiege(svc: SupabaseClient = supabaseService()): Promise<ResultatControle> {
  return lirePiegeAutorise(async (): Promise<ResultatControle> => {
    const { data, error } = await svc.from("crm_contacts").select("id,reference,nom,prenom,email,telephone,empreinte_email,empreinte_telephone").eq("id", ID_PIEGE).maybeSingle();
    if (error) return { controle: "fiche_piege" as const, etat: "orange" as const, detail: { lisible: false } };
    if (!data || (data as { reference?: string }).reference !== REF_PIEGE) {
      await signalerPiege("piege_modifie", "absente");
      return { controle: "fiche_piege" as const, etat: "rouge" as const, detail: { presente: false } };
    }
    const brut = data as Record<string, unknown>;
    if (!brut.nom && !brut.prenom) {
      // Premiere execution apres le SQL 56 : remplie chiffree, avec empreintes.
      if (!isFieldCryptoConfigured()) return { controle: "fiche_piege" as const, etat: "orange" as const, detail: { presente: true, remplie: false } };
      const ligne = preparerContact({ nom: VALEURS_PIEGE.nom, prenom: VALEURS_PIEGE.prenom, email: VALEURS_PIEGE.email, telephone: VALEURS_PIEGE.telephone });
      const { error: e2 } = await svc.from("crm_contacts").update(ligne).eq("id", ID_PIEGE);
      return { controle: "fiche_piege" as const, etat: e2 ? "orange" as const : "vert" as const, detail: { presente: true, remplie: !e2 } };
    }
    const o = ouvrir("crm_contacts", brut);
    const intacte = o.nom === VALEURS_PIEGE.nom && o.prenom === VALEURS_PIEGE.prenom && o.email === VALEURS_PIEGE.email && o.telephone === VALEURS_PIEGE.telephone;
    if (!intacte && !(o.illisibles?.length)) await signalerPiege("piege_modifie", "valeurs");
    return {
      controle: "fiche_piege" as const,
      etat: o.illisibles?.length ? "orange" as const : intacte ? "vert" as const : "rouge" as const,
      detail: { presente: true, chiffree: String(brut.nom ?? "").startsWith("f1:"), intacte },
    };
  });
}

// ---------------------------------------------------------------------------
// Passage complet
// ---------------------------------------------------------------------------

const TYPE_FUITE: Partial<Record<ControleFuite, "fuite_table" | "fuite_espace" | "fuite_page" | "fuite_fichier" | "cle_publiee">> = {
  tables_publiques: "fuite_table",
  espace_conformite: "fuite_espace",
  pages_publiques: "fuite_page",
  fichiers_sensibles: "fuite_fichier",
  cles_publiques: "cle_publiee",
};

export async function noterControle(svc: SupabaseClient, r: ResultatControle, declencheur: "cron" | "manuel"): Promise<void> {
  try {
    const { error } = await svc.from("controles_fuite").insert({ controle: r.controle, etat: r.etat, declencheur, detail: { ...r.detail, objets: resumerObjets(r.objets ?? []) } });
    if (error) console.warn("[controle-fuite] resultat non note", { code: error.code, controle: r.controle });
  } catch {
    console.warn("[controle-fuite] resultat non note", { controle: r.controle });
  }
}

/**
 * Tous les controles, l'un apres l'autre, chacun isole (l'echec de l'un
 * n'empeche pas les autres). Rouge : alerte immediate.
 */
export async function lancerControleFuite(opts: { declencheur: "cron" | "manuel"; budgetPagesMs?: number; fetcher?: Fetcher; svc?: SupabaseClient } = { declencheur: "cron" }): Promise<ResultatControle[]> {
  const svc = opts.svc ?? supabaseService();
  const f = opts.fetcher;
  const etapes: [ControleFuite, () => Promise<ResultatControle>][] = [
    ["fiche_piege", () => controleFichePiege(svc)],
    ["tables_publiques", () => controleTablesPubliques({ fetcher: f })],
    ["espace_conformite", () => controleEspaceConformite({ fetcher: f })],
    ["fichiers_sensibles", () => controleFichiersSensibles({ fetcher: f })],
    ["cles_publiques", () => controleClesPubliques({ fetcher: f })],
    ["pages_publiques", () => controlePagesPubliques({ fetcher: f, budgetMs: opts.budgetPagesMs ?? 60_000 })],
  ];
  const out: ResultatControle[] = [];
  for (const [controle, run] of etapes) {
    let r: ResultatControle;
    try {
      r = await run();
    } catch {
      r = { controle, etat: "orange", detail: { erreur: true } };
    }
    out.push(r);
    await noterControle(svc, r, opts.declencheur);
    const type = TYPE_FUITE[controle];
    if (r.etat === "rouge" && type) await signalerFuite(type, controle, r.objets?.length ?? 1, r.objets ?? []);
  }
  return out;
}

export type DernierControle = { controle: ControleFuite; etat: EtatControle | null; fait_le: string | null; detail: Record<string, unknown> | null };

/** Dernier resultat de chaque controle (page Securite, rapport du jour). */
export async function derniersControlesFuite(svc: SupabaseClient = supabaseService()): Promise<{ disponible: boolean; controles: DernierControle[] }> {
  try {
    const { data, error } = await svc.from("controles_fuite").select("controle,etat,fait_le,detail").order("fait_le", { ascending: false }).limit(200);
    if (error) return { disponible: false, controles: CONTROLES_FUITE.map((c) => ({ controle: c, etat: null, fait_le: null, detail: null })) };
    const lignes = (data ?? []) as { controle: ControleFuite; etat: EtatControle; fait_le: string; detail: Record<string, unknown> }[];
    return { disponible: true, controles: CONTROLES_FUITE.map((c) => lignes.find((l) => l.controle === c) ?? { controle: c, etat: null, fait_le: null, detail: null }) };
  } catch {
    return { disponible: false, controles: CONTROLES_FUITE.map((c) => ({ controle: c, etat: null, fait_le: null, detail: null })) };
  }
}
