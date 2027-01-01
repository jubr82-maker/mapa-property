// Test anti-fuite (27 dec. 2026). Lance par Julien, jamais par une IA :
//
//   pnpm test:fuites
//
// Pre-requis : un build (pnpm build) et le site lance en local sur le port
// 3100 (pnpm start -p 3100), et, pour le controle 3, les deux variables
// publiques de Supabase presentes dans l'environnement du terminal
// (adresse du projet et cle publique anon). Aucune autre cle n'est lue.
//
// REGLE DE SORTIE : ce script n'affiche JAMAIS le contenu d'une reponse,
// d'une ligne de base ou d'une valeur trouvee. Seulement : le nom du
// controle, OK ou KO, le code HTTP, des nombres, et pour un motif trouve
// son type (e-mail, telephone, IBAN). Les valeurs des variables ne sont
// jamais affichees.
//
// Controles :
//   1. chaque page sous /admin, sans session : redirection vers la
//      connexion, ou 401 / 403. Une reponse 200 est un KO ;
//   2. chaque route sous app/api, sans session : routes protegees, 401 ou
//      403 attendu ; routes publiques (GET seulement, jamais d'envoi qui
//      ecrit), corps analyse pour les e-mails, telephones et IBAN ;
//      exception : les adresses e-mail de MAPA deja publiees dans les
//      textes publics du site (messages/fr.json), comparees sans affichage ;
//      Puis les pages a jeton et les liens courts, avec un jeton faux et un
//      jeton mal forme : aucune donnee, aucune erreur du serveur ;
//   3. base Supabase avec la cle publique anon seulement : pour chaque table
//      privee (lib/security/tables-base.mjs), un comptage sans aucune ligne
//      renvoyee (HEAD, count exact). Attendu : 0 ou refus de droit. Une table
//      introuvable est comptee a part, avec son nom : elle ne prouve rien.
//      Echec si une table d'un SQL du projet n'est classee nulle part ;
//   4. fichiers publics du build (.next/static) : aucun nom de secret, et
//      aucune valeur de secret si elle est presente dans l'environnement ;
//   5. en-tetes de securite sur / et /admin ;
//   6. resume.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { NOMS_CLES_SECRETES } from "../lib/security/motifs-cles.mjs";
import { TABLES_PRIVEES, tablesDesSql, tablesNonClassees } from "../lib/security/tables-base.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const BASE = "http://localhost:3100";
const ID_FICTIF = "00000000-0000-0000-0000-000000000000";
const DELAI_MS = 20_000;

let total = 0;
let ok = 0;
let ko = 0;
function controle(nom, reussi, detail = "") {
  total++;
  if (reussi) ok++;
  else ko++;
  console.log(`${reussi ? "OK" : "KO"}  ${nom}${detail ? `  (${detail})` : ""}`);
}
function titre(t) {
  console.log(`\n== ${t}`);
}

function parcourir(dir, filtre, out = []) {
  const abs = path.join(ROOT, dir);
  if (!fs.existsSync(abs)) return out;
  for (const e of fs.readdirSync(abs, { withFileTypes: true })) {
    // Dossiers prives (« _components ») et caches : jamais des adresses.
    if (e.name === "node_modules" || e.name.startsWith(".") || e.name.startsWith("_")) continue;
    const rel = path.join(dir, e.name);
    if (e.isDirectory()) parcourir(rel, filtre, out);
    else if (filtre(rel)) out.push(rel.split(path.sep).join("/"));
  }
  return out;
}

/** Adresse d'une page ou d'une route a partir de son fichier. */
function adresse(fichier, prefixe) {
  return (
    fichier
      .replace(/^app/, "")
      .replace(new RegExp(`/(page|route)\\.(t|j)sx?$`), "")
      .split("/")
      .filter((s) => !/^\(.*\)$/.test(s) && !s.startsWith("@") && !s.startsWith("_"))
      .map((s) => (/^\[\[?\.\.\./.test(s) ? "test" : /^\[.*\]$/.test(s) ? ID_FICTIF : s))
      .join("/") || prefixe
  );
}

async function requete(url, options = {}) {
  const ctrl = new AbortController();
  const minuterie = setTimeout(() => ctrl.abort(), DELAI_MS);
  try {
    return await fetch(url, { redirect: "manual", ...options, signal: ctrl.signal });
  } finally {
    clearTimeout(minuterie);
  }
}

// Motifs : jamais affiches, seulement leur type.
const MOTIFS = [
  { type: "e-mail", re: /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}/g },
  { type: "telephone", re: /(?:\+|\b00)(?:352|33|32|49|41)[\s./-]?\d(?:[\s./-]?\d){5,11}\b/g },
  { type: "telephone", re: /\b6[2-9]1[\s./-]?\d{3}[\s./-]?\d{3}\b/g },
  { type: "IBAN", re: /\b[A-Z]{2}\d{2}(?: ?[A-Z0-9]{4}){3,7}(?: ?[A-Z0-9]{1,4})?\b/g },
];

/** Adresses de MAPA deja publiees dans les textes publics : gardees en memoire, jamais affichees. */
function adressesPubliquesMapa() {
  const out = new Set();
  try {
    const texte = fs.readFileSync(path.join(ROOT, "messages/fr.json"), "utf8");
    for (const m of texte.matchAll(MOTIFS[0].re)) {
      const a = m[0].toLowerCase();
      if (/@(mapaproperty\.lu|mapagroup\.org)$/.test(a)) out.add(a);
    }
  } catch {
    // Sans le fichier : aucune exception, toute adresse trouvee est un KO.
  }
  return out;
}

function typesTrouves(corps, permises) {
  const types = new Set();
  for (const { type, re } of MOTIFS) {
    for (const m of corps.matchAll(re)) {
      if (type === "e-mail" && permises.has(m[0].toLowerCase())) continue;
      // Fichier ou image nommes comme une adresse (« logo@2x.png ») : pas une adresse.
      if (type === "e-mail" && /\.(png|jpe?g|webp|svg|gif|avif|js|css)$/i.test(m[0])) continue;
      types.add(type);
    }
  }
  return [...types];
}

// ---------------------------------------------------------------------------
// 1. Pages de l'admin sans session
// ---------------------------------------------------------------------------
// Pages ouvertes par nature (connexion, mot de passe oublie, nouveau mot de
// passe) : elles ne montrent aucune donnee ; verifiees a part (pas de 5xx).
const PAGES_PUBLIQUES = new Set(["/admin/login", "/admin/forgot-password", "/admin/reset-password"]);

async function pagesAdmin() {
  titre("1. Pages de l'admin sans session");
  const pages = [...new Set(parcourir("app/admin", (f) => /\/page\.(t|j)sx?$/.test(f)).map((f) => adresse(f, "/admin")))].sort();
  for (const url of pages) {
    try {
      const r = await requete(BASE + url);
      if (PAGES_PUBLIQUES.has(url)) {
        controle(`${url} (page de connexion, publique)`, r.status < 500, `HTTP ${r.status}`);
        continue;
      }
      const lieu = r.headers.get("location") ?? "";
      const versConnexion = r.status >= 300 && r.status < 400 && /\/admin\/(login|mfa)/.test(lieu);
      controle(url, versConnexion || r.status === 401 || r.status === 403, `HTTP ${r.status}${versConnexion ? ", vers la connexion" : ""}`);
    } catch {
      controle(url, false, "pas de reponse");
    }
  }
  return pages.length;
}

// ---------------------------------------------------------------------------
// 2. Routes de l'API sans session
// ---------------------------------------------------------------------------
const GARDE = /requireAdminRoute\(|requireAdmin\(|requireSalesAdmin\(|assertAdminAction\(|isAuthorizedCron\(|isAuthorizedAlertesCron\(/;

/** Adresse de sante : publique expres (surveillance du site), reponse controlee champ par champ. */
export const SANTE = "/api/health";

/** Route protegee : 401 ou 403 attendu sans session. */
export function estProtegee(fichier, src) {
  if (adresse(fichier, "/api") === SANTE) return false;
  return GARDE.test(src) || fichier.startsWith("app/api/admin/") || fichier.startsWith("app/api/cron/");
}

/**
 * Reponse de l'adresse de sante : un objet JSON dont les cles sont exactement
 * status, timestamp et db, avec des valeurs simples. Rend "" si tout va bien,
 * sinon la raison, sans jamais montrer le contenu ni le nom d'une cle en trop.
 */
export function reponseSante(statut, corps) {
  if (statut !== 200 && statut !== 503) return "code HTTP inattendu";
  let o;
  try {
    o = JSON.parse(corps);
  } catch {
    return "reponse qui n'est pas du JSON";
  }
  if (!o || typeof o !== "object" || Array.isArray(o)) return "reponse qui n'est pas un objet";
  if (Object.keys(o).sort().join() !== "db,status,timestamp") return "cles differentes de status, timestamp et db";
  if (typeof o.db !== "boolean" || !["ok", "error"].includes(o.status)) return "valeur inattendue";
  if (typeof o.timestamp !== "string" || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(o.timestamp) || Number.isNaN(Date.parse(o.timestamp))) return "date inattendue";
  if (o.db !== (o.status === "ok") || o.db !== (statut === 200)) return "status, db et code HTTP ne disent pas la meme chose";
  // JSON.parse ne garde que la derniere valeur d'une cle ecrite deux fois.
  if (JSON.stringify(o) !== corps.trim()) return "texte different des trois cles lues";
  return "";
}

const METHODES = /^(GET|POST|PUT|PATCH|DELETE)$/;
/** Methodes rendues par une route : fonction, constante, `export { x as GET }` et reexport. */
export function methodesExportees(src) {
  const noms = [...src.matchAll(/export\s+(?:async\s+)?function\s+(\w+)|export\s+const\s+(\w+)\s*[=:]/g)].map((m) => m[1] ?? m[2]);
  for (const m of src.matchAll(/export\s*\{([^}]*)\}/g)) for (const p of m[1].split(",")) noms.push(p.trim().split(/\s+as\s+/).pop());
  return [...new Set(noms.filter((n) => n && METHODES.test(n)))];
}

/** Pages ouvertes par un jeton, et liens courts : jeton faux (bonne forme) puis mal forme. */
export function adressesAJeton() {
  const faux = "A".repeat(43);
  const malForme = "x%27%22%3Cb%3E";
  return ["/fr/espace-vendeur/", "/fr/espace-vendeur/confirmer/", "/fr/espace-proprietaire/", "/fr/preferences-email/", "/fr/garder-contact/", "/fr/quiz/", "/l/"].flatMap((p) => [p + faux, p + malForme]);
}

async function pagesAJeton() {
  const permises = adressesPubliquesMapa();
  for (const url of adressesAJeton()) {
    try {
      const r = await requete(BASE + url);
      // Contacts officiels de MAPA dans le pied de page : seuls les e-mails et les IBAN sont cherches ici.
      const types = typesTrouves(await r.text(), permises).filter((t) => t !== "telephone");
      controle(`GET ${url.replace(/[^/]+$/, "[jeton]")} (jeton invente)`, r.status < 500 && !types.length, `HTTP ${r.status}${types.length ? `, motif trouve : ${types.join(", ")}` : ""}`);
    } catch {
      controle(`GET ${url.replace(/[^/]+$/, "[jeton]")} (jeton invente)`, false, "pas de reponse");
    }
  }
}

async function routesApi() {
  titre("2. Routes de l'API sans session");
  const permises = adressesPubliquesMapa();
  const fichiers = parcourir("app/api", (f) => /\/route\.(t|j)s$/.test(f)).sort();
  for (const f of fichiers) {
    const src = fs.readFileSync(path.join(ROOT, f), "utf8");
    const url = adresse(f, "/api");
    const methodes = methodesExportees(src);
    if (!methodes.length) {
      controle(`${url} : methodes de la route`, false, "aucune methode reconnue dans le fichier");
      continue;
    }
    if (estProtegee(f, src)) {
      for (const methode of [...new Set(methodes)]) {
        try {
          const r = await requete(BASE + url, { method: methode, headers: { "content-type": "application/json" }, body: methode === "GET" ? undefined : "{}" });
          controle(`${methode} ${url} (protegee)`, r.status === 401 || r.status === 403, `HTTP ${r.status}`);
        } catch {
          controle(`${methode} ${url} (protegee)`, false, "pas de reponse");
        }
      }
      continue;
    }
    // Route publique : GET seulement, jamais d'envoi qui pourrait ecrire.
    if (!methodes.includes("GET")) {
      console.log(`--  ${url} (publique, sans GET : non appelee)`);
      continue;
    }
    try {
      const r = await requete(BASE + url);
      const corps = await r.text();
      if (url === SANTE) {
        const raison = reponseSante(r.status, corps);
        controle(`GET ${url} (publique) : status, timestamp et db seulement`, !raison, `HTTP ${r.status}${raison ? `, ${raison}` : ""}`);
      }
      const types = typesTrouves(corps, permises);
      // Sante : 503 dit seulement que la base ne repond pas, ce n'est pas une fuite.
      if (url === SANTE && r.status === 503 && !types.length) continue;
      controle(`GET ${url} (publique)`, types.length === 0 && r.status < 500, `HTTP ${r.status}${types.length ? `, motif trouve : ${types.join(", ")}` : ""}`);
    } catch {
      controle(`GET ${url} (publique)`, false, "pas de reponse");
    }
  }
}

// ---------------------------------------------------------------------------
// 3. Base Supabase avec la cle publique anon
// ---------------------------------------------------------------------------
// Liste des tables : lib/security/tables-base.mjs, partagee avec le controle
// de fuite de chaque jour. Toute table d'un SQL doit y etre classee.

/** Ce que dit la reponse a un comptage. « a_lire » : 401 ou 403, refus de droit ou cle fausse ? */
export function jugerTable({ statut, plage = "" }) {
  if (statut === 404) return { etat: "absente", detail: `HTTP ${statut}` };
  if (statut === 401 || statut === 403) return { etat: "a_lire", detail: `HTTP ${statut}` };
  const total = plage.split("/")[1];
  const n = total && /^\d+$/.test(total) ? Number(total) : null;
  return { etat: statut >= 200 && statut < 300 && n === 0 ? "OK" : "KO", detail: `HTTP ${statut}, ${n === null ? "nombre non lu" : `${n} ligne(s)`}` };
}

/** Vrai refus de droit de la base (42501), pas une cle publique fausse. */
export function refusDeDroit(corps) {
  try {
    return JSON.parse(corps).code === "42501";
  } catch {
    return false;
  }
}

async function baseAnon() {
  titre("3. Base Supabase avec la cle publique anon");
  const sql = parcourir("supabase", (f) => f.endsWith(".sql")).map((f) => fs.readFileSync(path.join(ROOT, f), "utf8"));
  const oubliees = tablesNonClassees(tablesDesSql(sql));
  controle("chaque table des SQL est classee, privee ou publique", sql.length > 0 && !oubliees.length, oubliees.length ? `a classer dans lib/security/tables-base.mjs : ${oubliees.join(", ")}` : `${sql.length} fichiers SQL`);
  const adresseBase = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!adresseBase || !anon) {
    controle("variables publiques de Supabase presentes", false, "absentes de l'environnement, controle 3 non fait");
    return;
  }
  const absentes = [];
  for (const table of TABLES_PRIVEES) {
    try {
      const url = `${adresseBase.replace(/\/$/, "")}/rest/v1/${table}?select=*`;
      const headers = { apikey: anon, authorization: `Bearer ${anon}` };
      const r = await requete(url, { method: "HEAD", headers: { ...headers, prefer: "count=exact" } });
      const { etat, detail } = jugerTable({ statut: r.status, plage: r.headers.get("content-range") ?? "" });
      if (etat === "absente") {
        absentes.push(table);
        console.log(`--  ${table} : INTROUVABLE, rien de verifie (${detail})`);
      } else if (etat === "a_lire") {
        // HEAD ne rend pas de corps : un GET sans aucune ligne dit si c'est un refus de droit.
        const refus = refusDeDroit(await (await requete(`${url}&limit=0`, { headers })).text());
        controle(`${table} : refus de droit`, refus, refus ? detail : `${detail}, cle publique refusee ou reponse inattendue`);
      } else controle(`${table} : lignes visibles avec anon`, etat === "OK", detail);
    } catch {
      controle(`${table}`, false, "pas de reponse");
    }
  }
  console.log(`--  ${TABLES_PRIVEES.length} tables regardees, ${absentes.length} introuvable(s)${absentes.length ? ` : ${absentes.join(", ")}` : ""}`);
  if (absentes.length) console.log("--  Une table introuvable est normale si son SQL n'est pas lance ou si une copie a ete supprimee. Sinon, le nom est faux : le corriger.");
  controle("au moins une table privee trouvee dans la base", absentes.length < TABLES_PRIVEES.length);
}

// ---------------------------------------------------------------------------
// 4. Fichiers publics du build
// ---------------------------------------------------------------------------
// Noms de secrets cherches. La valeur de chaque variable, si elle est dans
// l'environnement, est cherchee aussi (comparaison en memoire, jamais affichee).
export const VARIABLES_SECRETES = NOMS_CLES_SECRETES;
export const NOMS_SECRETS = ["service_role", ...VARIABLES_SECRETES];

function buildPublic() {
  titre("4. Fichiers publics du build (.next/static)");
  const fichiers = parcourirTout(path.join(ROOT, ".next", "static"));
  if (!fichiers.length) {
    controle("build present", false, "dossier .next/static vide ou absent : lancer pnpm build");
    return;
  }
  const valeurs = VARIABLES_SECRETES.map((v) => ({ v, valeur: process.env[v] })).filter((x) => typeof x.valeur === "string" && x.valeur.length >= 12);
  const trouves = new Map();
  for (const f of fichiers) {
    let texte;
    try {
      texte = fs.readFileSync(f, "utf8");
    } catch {
      continue;
    }
    for (const nom of NOMS_SECRETS) if (texte.includes(nom)) trouves.set(`nom ${nom}`, (trouves.get(`nom ${nom}`) ?? 0) + 1);
    for (const { v, valeur } of valeurs) if (texte.includes(valeur)) trouves.set(`valeur de ${v}`, (trouves.get(`valeur de ${v}`) ?? 0) + 1);
  }
  console.log(`--  ${fichiers.length} fichiers lus, ${valeurs.length} valeur(s) de secret comparee(s)`);
  for (const nom of NOMS_SECRETS) controle(`aucun nom ${nom}`, !trouves.has(`nom ${nom}`), trouves.has(`nom ${nom}`) ? `${trouves.get(`nom ${nom}`)} fichier(s)` : "");
  for (const { v } of valeurs) controle(`aucune valeur de ${v}`, !trouves.has(`valeur de ${v}`), trouves.has(`valeur de ${v}`) ? `${trouves.get(`valeur de ${v}`)} fichier(s)` : "");
}

function parcourirTout(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) parcourirTout(p, out);
    else if (/\.(js|mjs|css|json|txt|html|map)$/.test(e.name)) out.push(p);
  }
  return out;
}

// ---------------------------------------------------------------------------
// 5. En-tetes de securite
// ---------------------------------------------------------------------------
async function entetes() {
  titre("5. En-tetes de securite");
  for (const url of ["/", "/admin"]) {
    try {
      // Redirections suivies (/ vers /fr, /admin vers la connexion) : en-tetes de la page finale.
      const r = await requete(BASE + url, { redirect: "follow" });
      const h = (n) => r.headers.get(n) ?? "";
      controle(`${url} : Content-Security-Policy`, Boolean(h("content-security-policy")), `HTTP ${r.status}`);
      controle(`${url} : protection contre l'affichage en cadre`, /frame-ancestors/i.test(h("content-security-policy")) || /^(deny|sameorigin)$/i.test(h("x-frame-options").trim()));
      controle(`${url} : Referrer-Policy`, Boolean(h("referrer-policy")));
      controle(`${url} : X-Content-Type-Options`, /nosniff/i.test(h("x-content-type-options")));
    } catch {
      controle(`${url} : en-tetes`, false, "pas de reponse");
    }
  }
}

// ---------------------------------------------------------------------------
async function main() {
  try {
    await requete(BASE + "/api/health");
  } catch {
    console.log(`Le site ne repond pas sur ${BASE}. Lancer d'abord le site en local sur le port 3100.`);
    process.exit(2);
  }
  await pagesAdmin();
  await routesApi();
  await pagesAJeton();
  await baseAnon();
  buildPublic();
  await entetes();
  titre("6. Resume");
  console.log(`Controles : ${total}`);
  console.log(`OK : ${ok}`);
  console.log(`KO : ${ko}`);
  console.log(ko === 0 ? "AUCUNE FUITE DÉTECTÉE" : "FUITE POSSIBLE : voir les lignes KO ci-dessus");
  process.exit(ko === 0 ? 0 : 1);
}

// Importe par scripts/test-audit-6-fuites.mts pour prouver sa logique : rien ne part.
const lanceDirectement = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (lanceDirectement) main();
