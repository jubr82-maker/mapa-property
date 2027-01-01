// Suite de securite permanente (audit oct. 2026), partie qui ne demande ni cle,
// ni reseau, ni site compile (sortie de test-security.ts le 28 dec. 2026, H13).
// Importer ce fichier ne lance rien : controlesStatiques() est appele par
//   - scripts/security/test-security.ts (pnpm test:security, par Julien) ;
//   - scripts/test-securite-statique.mts (sans cle, par n'importe qui).
// Il ne lit jamais ni fichier de cles, ni dossier de build.
//
// Sections :
//   A. decision d'acces admin (anonyme, hors liste, sans second facteur, admin)
//   B. chaque route admin et chaque action serveur est gardee, garde en tete
//   C. taches planifiees : secret obligatoire
//   D. formulaires publics : Turnstile + limite de debit, widget cote client
//   E. en-tetes de securite (configuration)
//   F. assainissement, chemins internes, type de fichier par contenu
//   G. aucun secret dans les fichiers suivis par git (motifs)
//   (H, build client, et I, requetes reelles : dans test-security.ts)
//   J. Passkeys
//   K. pilotage
//   L. regles d'acces (SQL 02, 05, 09), ecritures par le serveur seul,
//      fichiers inutilises supprimes, purge automatique
//   M. fiche de bien : photos de l'admin, coordonnees protegees, taux,
//      metadonnees de partage
import { clientNamespaces, publicEntries } from "../seo/client-namespaces.mjs";
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { chercherDansDepot } from "../securite-ia/cherche-cles.mjs";
import { ACTIONS_CONNEXION, corpsDuPost, envoisComptes, exportsDActions, gardePage, gardeRouteAdmin, methodesExportees, sansCommentaires, usageUseServer } from "./gardes.mjs";
import type { FunctionComponent } from "react";
import type { Check, Moteur } from "./moteur";
import { evaluateAdminAccess, adminPageRedirect } from "../../lib/admin/admin-access";
import { isAuthorizedAlertesCron, isAuthorizedCron } from "../../lib/security/cron-auth";
import {
  sanitizeArticleHtml,
  serializeJsonLd,
  sanitizeCssColorOverrides,
  safeInternalPath,
} from "../../lib/security/sanitize";
import { detectFileType } from "../../lib/security/file-type";
import { typeDocument } from "../../lib/documents/fichier-document";
import { maskEmail } from "../../lib/email/smtp";
import { classifyChannel, sanitizeAttribution } from "../../lib/pilotage/attribution";
import { isTargetQuery } from "../../lib/pilotage/seo-targets";
import { abbreviateAccount, journalLines, journalSummary, paginate, parseJournalParams } from "../../lib/pilotage/journal-view";
import { displayableImageSrc, isOptimizedImageSrc } from "../../lib/image-hosts";
import { revealLines } from "../../lib/contact/reveal-lines";
import { REVIEW_COLUMNS, buildReviewWrite, reviewTextFor } from "../../lib/reviews";
import { dbErrorReason } from "../../lib/admin/db-error";
import { VALUE_OPINION_LANGS, voPrice, voPercent, type TraceEvent } from "../../lib/estimation/value-opinion-pdf";
import { generateValueOpinionPdf } from "../../lib/estimation/value-opinion-generate";
import { annexMetaOf, assembleValueOpinion, inspectPdf, type AnnexInput } from "../../lib/estimation/value-opinion-assemble";
import { VALUE_OPINION_SAMPLE } from "../../lib/estimation/value-opinion-sample";
import { estimationInputEntries } from "../../lib/estimation/display";
import { sanitizeArticleHtml as sanitizeArticleForTest } from "../../lib/security/sanitize";
import { PURGE_FUNCTIONS, RETENTION_RULES } from "../../lib/pilotage/config";
import { retentionCutoff } from "../../lib/pilotage/retention";
import { selectPublicImages, isApimoImageUrl } from "../../lib/property-images";
import { formatRateFraction } from "../../lib/format/numbers";
import { evaluateAdminIdle, sessionStartFromClaims, parseActivityCookie } from "../../lib/admin/idle";
import { SERVER_ONLY_NAMESPACES, clientMessages } from "../../lib/i18n-client-messages";
import { extractLcpDiagnosis } from "../../lib/pilotage/lcp-diagnosis";
import { controlesMenuAdmin } from "./menu-admin-checks";
import { logoPourFond, type FondDuLogo } from "../../lib/brand/logo";

const ROOT = path.resolve(__dirname, "../..");
const read = (p: string) => fs.readFileSync(path.join(ROOT, p), "utf8");

// ---------------------------------------------------------------------------
// Parties : declarees ici, lancees une par une et protegees par moteur.ts.
// ---------------------------------------------------------------------------
const PARTIES: { nom: string; fn: () => void | Promise<void> }[] = [];
const partie = (nom: string, fn: () => void | Promise<void>) => void PARTIES.push({ nom, fn });
let noter: Check | null = null;
const check: Check = (name, ok, detail) => {
  if (!noter) throw new Error("controle lance hors d'une partie");
  noter(name, ok, detail);
};
/** Lance toutes les parties, dans l'ordre du fichier. */
export async function controlesStatiques(m: Moteur): Promise<void> {
  noter = m.check;
  for (const p of PARTIES) await m.partie(p.nom, p.fn);
}
export function walk(dir: string, filter: (p: string) => boolean, out: string[] = []): string[] {
  const abs = path.join(ROOT, dir);
  if (!fs.existsSync(abs)) return out;
  for (const e of fs.readdirSync(abs, { withFileTypes: true })) {
    if (["node_modules", ".git"].includes(e.name)) continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, filter, out);
    else if (filter(p)) out.push(p);
  }
  return out;
}

/**
 * Audit du 28 dec. 2026 (H13) : nombres sous lesquels une recherche a rate des
 * fichiers. Verifies contre le vrai depot par scripts/test-audit-6-gardes.mts.
 */
const MINIMUMS = { routesAdmin: 25, taches: 7, routesPubliques: 16, formulaires: 5, actionsAdmin: 40 };

/** Fonctions exportees `export async function NOM(` et leur corps. */
function exportedFunctions(src: string): { name: string; body: string }[] {
  const ms = [...src.matchAll(/export async function (\w+)\(/g)];
  return ms.map((m, i) => ({ name: m[1], body: src.slice(m.index!, ms[i + 1]?.index ?? src.length) }));
}
/** Corps d'une fonction locale `async function NOM(`. */
function localFunction(src: string, name: string): string | null {
  const i = src.search(new RegExp(`\\n(?:async )?function ${name}\\(`));
  if (i < 0) return null;
  const end = src.indexOf("\n}\n", i);
  return src.slice(i, end < 0 ? src.length : end + 3);
}
/** Index de la premiere operation sensible (donnees, stockage, envoi). */
const SENSITIVE_OP = /\.from\(|\.storage\b|\.rpc\(|uploadToR2|sendMail|revalidate(Path|Tag)\(|createClient\(|req\.(json|formData)\(\)|request\.(json|formData)\(\)|fetch\(/;
function firstIndex(body: string, re: RegExp): number {
  const m = body.match(re);
  return m?.index ?? -1;
}

/** Routes de l'admin et taches planifiees : aussi demandees pour de vrai par test-security.ts. */
export const routesAdmin = () => walk("app/api/admin", (p) => p.endsWith("route.ts")).sort();
export const routesPlanifiees = () => walk("app/api/cron", (p) => p.endsWith("route.ts")).sort();

// ===========================================================================
// A. Decision d'acces admin
// ===========================================================================
partie("A. Decision d'acces admin", () => {
check("visiteur anonyme : anonymous", evaluateAdminAccess(null, null) === "anonymous");
check("compte hors liste, meme en aal2 : not_admin", evaluateAdminAccess({ email: "exemple118@domaine-test.lu" }, "aal2") === "not_admin");
check("compte sans e-mail : not_admin", evaluateAdminAccess({ email: null }, "aal2") === "not_admin");
check("admin sans second facteur (aal1) : mfa_required", evaluateAdminAccess({ email: "admin@mapagroup.org" }, "aal1") === "mfa_required");
check("admin, casse et espaces ignores, aal2 : admin", evaluateAdminAccess({ email: "  Admin@MapaGroup.org " }, "aal2") === "admin");
check("adresse voisine refusee", evaluateAdminAccess({ email: "admin@mapagroup.org.evil.com" }, "aal2") === "not_admin");
for (const p of ["/admin", "/admin/leads", "/admin/securite", "/admin/apercu-2027", "/admin/agenda", "/admin/properties/00000000-0000-4000-8000-000000000001/suivi"]) {
  check(`anonyme sur ${p} : renvoye a la connexion`, adminPageRedirect(p, "anonymous")?.path === "/admin/login");
  check(`hors liste sur ${p} : renvoye a la connexion`, adminPageRedirect(p, "not_admin")?.path === "/admin/login");
  check(`aal1 sur ${p} : renvoye au second facteur`, adminPageRedirect(p, "mfa_required")?.path === "/admin/mfa");
  check(`admin aal2 sur ${p} : servi`, adminPageRedirect(p, "admin") === null);
}
check("anonyme sur /admin/mfa : renvoye a la connexion", adminPageRedirect("/admin/mfa", "anonymous")?.path === "/admin/login");
check("anonyme sur /admin/login : servi", adminPageRedirect("/admin/login", "anonymous") === null);
check("garde serveur fondee sur la meme decision", /evaluateAdminAccess\(/.test(read("lib/admin/require-admin.ts")));
check("intercepteur fonde sur la meme decision", /adminPageRedirect\(/.test(read("proxy.ts")) && /evaluateAdminAccess\(/.test(read("proxy.ts")));
{
  const sales = read("lib/admin/sales-auth.ts");
  check("garde des ventes : liste dediee + aal2", /SALES_ALLOWED_EMAILS/.test(sales) && /aal2/.test(sales));
}
});

// ===========================================================================
// B. Routes admin et actions serveur gardees, garde en tete
// ===========================================================================
const GUARD_ROUTE = /requireAdminRoute\(|requireSalesAdmin\(|requireAdmin\(/;
const GUARD_ACTION = /assertAdminAction\(|requireAdmin\(|requireAdminPage\(|requireSalesAdmin\(/;
partie("B. Gardes des routes et actions", () => {
const adminRoutes = routesAdmin();
check("routes admin trouvees", adminRoutes.length >= MINIMUMS.routesAdmin, `${adminRoutes.length} trouvees`);
for (const f of adminRoutes) {
  const src = read(f);
  const local = src.match(/async function requireAdmin\([\s\S]*?\n}\n/)?.[0];
  if (local) {
    check(`${f} : garde locale deleguee a requireAdminRoute`, /requireAdminRoute\(/.test(local), "garde locale sans aal2");
  }
  // N1 (28 dec. 2026) : une forme d'export non lue echoue, elle n'est plus sautee.
  const { methodes, inconnues } = methodesExportees(src);
  check(`${f} : chaque methode exportee est lue`, methodes.length > 0 && inconnues.length === 0, `forme d'export non reconnue : ${inconnues.join(" ; ")}`);
  for (const { nom: name, corps: exported } of methodes) {
    // Gestionnaire qui delegue tout a une fonction locale (return handle(req)) :
    // c'est cette fonction qui doit porter la garde.
    const delegate = exported.match(/^[^{]*\{\s*return (\w+)\(req\);\s*\}/)?.[1];
    const body = delegate ? localFunction(src, delegate) ?? exported : exported;
    const g = firstIndex(body, GUARD_ROUTE);
    const op = firstIndex(body, SENSITIVE_OP);
    check(`${f} ${name} : garde admin`, g >= 0, "aucun appel a requireAdminRoute / requireSalesAdmin");
    // Exception documentee : revalidate accepte d'abord un secret partage
    // (verifie non vide), sinon la garde admin.
    const secretFirst = /hasValidSecret/.test(body) && /secretEnv\.length > 0/.test(body);
    check(`${f} ${name} : garde avant toute operation`, g >= 0 && (op < 0 || g < op || secretFirst), `operation sensible a l'index ${op} avant la garde (${g})`);
  }
}

// Audit du 28 dec. 2026 (C7) : regles partagees avec l'inventaire
// (scripts/security/gardes.mjs, prouvees par scripts/test-audit-6-gardes.mts).
// Parcours de connexion : ACTIONS_CONNEXION, chaque action avec SON controle.
// Une forme d'export inconnue, ou « use server » dans une fonction, echoue.
const codeDuSite = ["app", "lib", "components", "i18n"].flatMap((d) => walk(d, (p) => /\.tsx?$/.test(p)));
const actionFiles = codeDuSite.filter((f) => usageUseServer(read(f)) === "fichier").sort();
{
  const cachees = codeDuSite.filter((f) => usageUseServer(read(f)) === "fonction");
  check("aucune action serveur cachee dans une fonction", cachees.length === 0, cachees.join(", "));
}
check("fichiers d'actions serveur trouves", actionFiles.length > 0);
let actionCount = 0;
for (const f of actionFiles) {
  const { fonctions, inconnues } = exportsDActions(read(f));
  check(`${f} : toutes les formes d'export sont lues`, inconnues.length === 0, inconnues.join(" ; "));
  for (const { nom: name, corps: body } of fonctions) {
    actionCount++;
    const propre = (ACTIONS_CONNEXION as Record<string, Record<string, RegExp>>)[f]?.[name];
    if (propre) {
      const c = firstIndex(body, propre);
      const op = firstIndex(body, /signInWithPassword|resetPasswordForEmail|updateUser|mfa\.(enroll|challenge|verify|unenroll)|passkey\.|getAuthenticatorAssuranceLevel|\.from\(/);
      check(`${f} ${name} : controle propre au parcours de connexion avant toute operation`, c >= 0 && (op < 0 || c < op), `controle ${propre} absent ou apres l'operation`);
      continue;
    }
    const g = firstIndex(body, GUARD_ACTION);
    const op = firstIndex(body, SENSITIVE_OP);
    check(`${f} ${name} : garde admin en tete`, g >= 0 && (op < 0 || g < op), g < 0 ? "action serveur sans garde (appelable par tout visiteur)" : "operation avant la garde");
  }
}
check("actions serveur trouvees", actionCount > 200, `${actionCount} actions`);
// C4, C5 : la garde de CHAQUE page et de chaque route sous /admin, dans son fichier.
for (const f of walk("app/admin", (p) => /[\\/](page|layout)\.tsx$/.test(p)).sort()) {
  const g = gardePage(f, read(f));
  check(`${f} : garde de la page`, g.ok, g.raison);
}
for (const f of walk("app/admin", (p) => /[\\/]route\.tsx?$/.test(p)).sort()) {
  const g = gardeRouteAdmin(f, read(f));
  check(`${f} : garde de la route`, g.ok, g.raison);
}
});

// ===========================================================================
// C. Taches planifiees
// ===========================================================================
partie("C. Taches planifiees", () => {
// Serie 3 (26/12) : les rappels d'alertes ont leur PROPRE secret
// (ALERTES_CRON_SECRET), garde isAuthorizedAlertesCron ; toutes les autres
// taches gardent isAuthorizedCron (CRON_SECRET). Aucune autre exception.
const CRON_GUARD = (f: string) => (f === "app/api/cron/alertes/route.ts" ? /isAuthorizedAlertesCron\(req\)/ : /isAuthorizedCron\(req\)/);
const cronRoutes = routesPlanifiees();
check("taches planifiees trouvees", cronRoutes.length >= MINIMUMS.taches, `${cronRoutes.length} trouvees`);
for (const f of cronRoutes) {
  const { methodes, inconnues } = methodesExportees(read(f));
  check(`${f} : chaque methode exportee est lue`, methodes.length > 0 && inconnues.length === 0, `forme d'export non reconnue : ${inconnues.join(" ; ")}`);
  for (const { nom: name, corps: body } of methodes) {
    const g = firstIndex(body, CRON_GUARD(f));
    const op = firstIndex(body, SENSITIVE_OP);
    check(`${f} ${name} : secret verifie avant toute operation`, g >= 0 && (op < 0 || g < op));
  }
}
{
  const saved = process.env.CRON_SECRET;
  const req = (h?: string) => new Request("https://x/api/cron/x", { headers: h ? { authorization: h } : {} });
  delete process.env.CRON_SECRET;
  check("sans CRON_SECRET : 'Bearer undefined' refuse", !isAuthorizedCron(req("Bearer undefined")));
  check("sans CRON_SECRET : sans en-tete refuse", !isAuthorizedCron(req()));
  process.env.CRON_SECRET = "secret-de-test-0123456789";
  check("bon secret accepte", isAuthorizedCron(req("Bearer secret-de-test-0123456789")));
  check("mauvais secret refuse", !isAuthorizedCron(req("Bearer secret-de-test-0123456788")));
  check("secret sans prefixe refuse", !isAuthorizedCron(req("secret-de-test-0123456789")));
  if (saved === undefined) delete process.env.CRON_SECRET;
  else process.env.CRON_SECRET = saved;
}
{
  // Rappels d'alertes : secret separe, 32 caracteres minimum, temps constant.
  const savedA = process.env.ALERTES_CRON_SECRET;
  const savedC = process.env.CRON_SECRET;
  const req = (h?: string) => new Request("https://x/api/cron/alertes", { method: "POST", headers: h ? { authorization: h } : {} });
  const bon = "secret-alertes-de-test-0123456789abcdef";
  delete process.env.ALERTES_CRON_SECRET;
  check("alertes : secret absent du serveur, 'Bearer undefined' refuse", !isAuthorizedAlertesCron(req("Bearer undefined")));
  check("alertes : secret absent du serveur, sans en-tete refuse", !isAuthorizedAlertesCron(req()));
  process.env.ALERTES_CRON_SECRET = "";
  check("alertes : secret vide refuse, meme 'Bearer '", !isAuthorizedAlertesCron(req("Bearer ")));
  const court = bon.slice(-31);
  process.env.ALERTES_CRON_SECRET = court;
  check("alertes : secret trop court (31 caracteres) refuse, meme exact", !isAuthorizedAlertesCron(req(`Bearer ${court}`)));
  process.env.ALERTES_CRON_SECRET = bon;
  check("alertes : bon secret accepte", isAuthorizedAlertesCron(req(`Bearer ${bon}`)));
  check("alertes : faux secret refuse", !isAuthorizedAlertesCron(req(`Bearer ${bon.slice(0, -1)}x`)));
  check("alertes : secret sans prefixe refuse", !isAuthorizedAlertesCron(req(bon)));
  process.env.CRON_SECRET = "secret-de-test-0123456789";
  check("alertes : CRON_SECRET refuse sur cette route", !isAuthorizedAlertesCron(req("Bearer secret-de-test-0123456789")));
  check("autres taches : ALERTES_CRON_SECRET refuse", !isAuthorizedCron(new Request("https://x/api/cron/x", { headers: { authorization: `Bearer ${bon}` } })));
  if (savedA === undefined) delete process.env.ALERTES_CRON_SECRET;
  else process.env.ALERTES_CRON_SECRET = savedA;
  if (savedC === undefined) delete process.env.CRON_SECRET;
  else process.env.CRON_SECRET = savedC;
}
});

// ===========================================================================
// D. Formulaires publics : anti-robots
// ===========================================================================
// Routes publiques en ecriture SANS Turnstile, par decision documentee :
// aucune donnee identifiante, aucun e-mail, aucun service facture ; limite
// de debit par IP obligatoire quand meme.
const CAPTCHA_EXEMPT: Record<string, string> = {
  "app/api/track/route.ts": "statistiques apres consentement, aucun e-mail, aucun cout",
  "app/api/track-view/route.ts": "compteur de vues, entrees bornees, aucun e-mail",
  "app/api/csp-report/route.ts": "envoye par le navigateur lui-meme (aucun captcha possible), regle et nom du site bloque seulement, aucun e-mail",
  "app/api/search-ia/route.ts": "analyse par mots-cles locale, aucun appel facture, aucune ecriture",
  // Etape 0 (dec. 2026) : ecriture par jeton aleatoire de 24 octets seulement
  // (impossible a deviner), aucune donnee identifiante recue, aucun e-mail.
  "app/api/email-preferences/route.ts": "preferences par jeton imprevisible, aucun e-mail, aucun cout",
  // E-mails clients (16 dec. 2026) : choix « garder le contact » et
  // desinscription en un clic (RFC 8058, envoyee par la messagerie elle-meme :
  // aucun captcha possible). Ecriture uniquement via un jeton signe de 43
  // caracteres (empreinte SHA-256 seule en base, 12 mois), par la fonction
  // email_choix_enregistrer (SQL 60) ; aucune donnee recue, aucun e-mail.
  "app/api/garder-contact/route.ts": "choix par jeton signe imprevisible, aucun e-mail, aucun cout",
  "app/api/garder-contact/un-clic/[jeton]/route.ts": "desinscription un clic RFC 8058 par jeton signe, aucun e-mail, aucun cout",
  // Espace vendeur (25 dec. 2026) : confirmation d'une demande par le jeton de
  // 43 caracteres recu par e-mail (empreinte seule en base, 24 h, une fois).
  "app/api/espace-vendeur/confirmer/route.ts": "confirmation par jeton imprevisible, aucun e-mail, aucun cout",
  "app/api/email-preferences/un-clic/[token]/route.ts": "desinscription un clic RFC 8058 par jeton imprevisible, aucun e-mail, aucun cout",
};
partie("D. Formulaires publics", () => {
// N1 (28 dec. 2026) : la methode est lue par methodesExportees. L'ancienne
// recherche ignorait `export function POST(` : /api/estimate n'etait plus verifiee.
const publiques = walk("app/api", (p) => p.endsWith("route.ts")).filter((f) => !/app\/api\/(admin|cron)\//.test(f)).sort();
{
  const nonLues = publiques.filter((f) => { const r = methodesExportees(read(f)); return r.inconnues.length > 0 || r.methodes.length === 0; });
  check("routes publiques : chaque methode exportee est lue", nonLues.length === 0, nonLues.join(", "));
}
const publicWrites = publiques.filter((f) => methodesExportees(read(f)).methodes.some((x) => x.nom !== "GET"));
const captchaRoutes: string[] = [];
check("routes publiques en ecriture trouvees", publicWrites.length >= MINIMUMS.routesPubliques, `${publicWrites.length} trouvees`);
for (const f of publicWrites) {
  const src = read(f);
  const autres = methodesExportees(src).methodes.filter((x) => !["GET", "POST"].includes(x.nom)).map((x) => x.nom);
  check(`${f} : aucune ecriture par une autre methode que POST`, autres.length === 0, `${autres.join(", ")} : non verifiee par cette partie`);
  check(`${f} : limite de debit par IP`, /rateLimit\(/.test(sansCommentaires(src)));
  if (CAPTCHA_EXEMPT[f]) {
    check(`${f} : exemption Turnstile justifiee et sans envoi d'e-mail`, !/sendMail|send[A-Za-z]*Emails?\(/.test(src), "une route exemptee envoie un e-mail");
    continue;
  }
  captchaRoutes.push(f);
  const WRITE = /\.insert\(|\.upsert\(|sendMail|send[A-Za-z]*Emails?\(|insert[A-Za-z]*Lead[A-Za-z]*\(/;
  if (f === "app/api/chatbot/route.ts") {
    // Conception documentee : les messages ordinaires ne creent ni lead ni
    // e-mail ; Turnstile est exige a la creation du lead (handleConsent).
    // Le cout de Claude est borne par limite par visiteur, plafond quotidien
    // (40 messages, 3 dollars), messages bornes et max_tokens (etape 0).
    const consent = localFunction(src, "handleConsent") ?? "";
    const c = firstIndex(consent, /verifyTurnstile\(|verifyCaptchaIfConfigured\(/);
    const w = firstIndex(consent, WRITE);
    check(`${f} : Turnstile avant creation du lead`, c >= 0 && (w < 0 || c < w));
    const post = exportedFunctions(src).find((x) => x.name === "POST")?.body ?? "";
    // Etape 0 (dec. 2026) : Claude (claude-haiku-5-5) est appele via
    // elenaRespond -> generate -> askClaude (lib/elena/claude-answer.ts).
    // Memes garanties : plafond et messages bornes AVANT cet appel, reponse
    // du modele bornee (max_tokens), plafond de 3 dollars par jour.
    const call = firstIndex(post, /elenaRespond(<[^>]*>)?\(/);
    check(`${f} : plafond quotidien verifie avant l'appel Claude`, firstIndex(post, /checkDailyLimit\(/) >= 0 && firstIndex(post, /checkDailyLimit\(/) < call);
    check(`${f} : messages bornes (roles, nombre, longueur) avant l'appel Claude`, firstIndex(post, /CHATBOT_MAX_MESSAGES/) >= 0 && firstIndex(post, /CHATBOT_MAX_MESSAGES/) < call && /m\.role === "user" \|\| m\.role === "assistant"/.test(post));
    check(`${f} : reponse Claude bornee (max_tokens) et plafond en dollars`, /maxTokens: 700/.test(read("lib/elena/claude-answer.ts")) && /overDailyBudget\(/.test(post));
    continue;
  }
  const lu = corpsDuPost(src);
  check(`${f} : gestionnaire POST trouve`, lu !== null, "forme d'export non reconnue : la route n'est pas verifiee");
  const post = lu ?? "";
  // contact-reveal affiche le telephone d'un bien : action de visiteur
  // (suivie dans tracking_events), pas une demande client a compter.
  if (f !== "app/api/contact-reveal/route.ts") {
    check(`${f} : envois comptes (sante des formulaires)`, envoisComptes(src), "formulaire public non compte dans form_events");
  }
  const c = firstIndex(post, /verifyTurnstile\(|verifyCaptchaIfConfigured\(/);
  const w = firstIndex(post, WRITE);
  check(`${f} : Turnstile verifie`, c >= 0, "formulaire public sans anti-robots");
  check(`${f} : Turnstile verifie avant ecriture ou envoi`, c >= 0 && (w < 0 || c < w), `operation a l'index ${w} avant la verification (${c})`);
}
{
  const clientFiles = [...walk("components", (p) => p.endsWith(".tsx")), ...walk("app", (p) => p.endsWith(".tsx"))].filter((f) => !f.includes("admin"));
  const formulaires = new Set<string>();
  for (const route of captchaRoutes) {
    const slug = route.replace(/^app\/api\//, "").replace(/\/route\.ts$/, "");
    const re = new RegExp(`["'\`]/api/${slug}["'\`?/]`);
    for (const f of clientFiles.filter((c) => re.test(read(c)))) {
      formulaires.add(f);
      check(`${f} -> /api/${slug} : widget Turnstile rendu`, /<Turnstile\b/.test(read(f)), "formulaire sans widget : envoi refuse en production");
    }
  }
  check("formulaires publics trouves", formulaires.size >= MINIMUMS.formulaires, `${formulaires.size} trouves`);
}
});

// ===========================================================================
// E. En-tetes de securite (configuration)
// ===========================================================================
// Content-Security-Policy : lib/security/csp.ts (scripts/test-etape1-entetes.mts).
export const REQUIRED_HEADERS = ["X-Frame-Options", "X-Content-Type-Options", "Referrer-Policy", "Permissions-Policy", "Strict-Transport-Security"];
partie("E. En-tetes (configuration)", () => {
const nextConfig = read("next.config.ts");
check("Content-Security-Policy envoyee", nextConfig.includes("...cspHeaders(csp),"));
for (const h of REQUIRED_HEADERS) check(`${h} declare`, new RegExp(`key:\\s*"${h}"`).test(nextConfig));
check("en-tetes appliques a toutes les routes", /source:\s*"\/\(\.\*\)"/.test(nextConfig));
const cspSrc = nextConfig.match(/const csp = \[([\s\S]*?)\]\.join/)?.[1] ?? "";
for (const d of ["default-src 'self'", "object-src 'none'", "base-uri 'self'", "frame-ancestors", "form-action 'self'"]) {
  check(`CSP : ${d}`, cspSrc.includes(d));
}
check("HSTS : au moins un an + sous-domaines", /max-age=(3153\d{4}|6307\d{4})[^"]*includeSubDomains/.test(nextConfig));
});

// Espace proprietaire (janv. 2027) : lien prive, sans session.
partie("E bis. Espace proprietaire", () => {
  const page = read("app/[locale]/espace-proprietaire/[jeton]/page.tsx");
  const espace = read("lib/proprietaire/espace.ts");
  const gestion = read("lib/proprietaire/gestion.ts");
  check("page du proprietaire jamais indexee, adresse jamais transmise", page.includes('robots: { index: false, follow: false }, referrer: "no-referrer"') && read("next.config.ts").includes(":page(espace-proprietaire|") && read("lib/robots-rules.ts").includes('"/*/espace-proprietaire/"') && read("lib/consent/pages-a-jeton.ts").includes('"/espace-proprietaire/"'));
  check("page du proprietaire absente du plan du site", !walk("app", (p) => /sitemap/.test(p)).some((p) => read(p).includes("espace-proprietaire")));
  check("jeton du proprietaire : empreinte seule en base", gestion.includes("empreinte: n.empreinte") && !/insert\([^)]*n\.jeton/.test(gestion) && espace.includes('.eq("empreinte", empreinteJeton(jeton))'));
  check("lien expire ou revoque refuse, ouvertures limitees avant toute lecture", espace.includes("!l || l.revoque_le || !(Date.parse(l.expire_le) > now.getTime()) ? null") && espace.indexOf("hitLimit(ip") < espace.indexOf("bienDuLien(svc, jeton, now)"));
  check("aucune donnee d'acquereur lue pour le proprietaire", [...espace.matchAll(/from\("(leads|rendez_vous|property_views)"\)\.select\("(\w+)", \{ count: "exact", head: true \}\)/g)].length === 3 && !/crm_|first_name|telephone|email"/.test(sansCommentaires(espace)));
});

// ===========================================================================
// F. Assainissement et fichiers (regressions des failles corrigees)
// ===========================================================================
partie("F. Assainissement et fichiers", () => {
  const out = sanitizeArticleHtml('<p onclick="x()">a</p><script>alert(1)</script><img src="javascript:alert(1)"><a href="javascript:alert(1)">l</a><iframe src="https://e.vil"></iframe><a href="https://ok.lu">ok</a>');
  check("blog : script retire", !/<script/i.test(out));
  check("blog : attribut on* retire", !/onclick/i.test(out));
  check("blog : lien javascript: retire", !/javascript:/i.test(out));
  check("blog : iframe retire", !/<iframe/i.test(out));
  check("blog : lien externe en noopener", /rel="noopener noreferrer"/.test(out));
  const ld = serializeJsonLd({ name: "</script><script>alert(1)</script>" });
  check("JSON-LD : fermeture de balise impossible", !ld.includes("</script>") && !ld.includes("<"));
  check("JSON-LD : reste du JSON valide", (JSON.parse(ld) as { name: string }).name === "</script><script>alert(1)</script>");
  const css = sanitizeCssColorOverrides({ "--gold": "#c9a227", "--x": "red;}</style><script>", "bad name": "#fff", "--y": "url(https://e.vil)" });
  check("CSS : couleur valide conservee", css === "--gold:#c9a227;", css);
  for (const t of ["//evil.com", "/\\evil.com", "https://evil.com", "javascript:alert(1)", "/a\nb", "./x"]) {
    check(`chemin interne refuse : ${JSON.stringify(t)}`, safeInternalPath(t) === null);
  }
  check("chemin interne accepte : /fr/biens", safeInternalPath("/fr/biens") === "/fr/biens");
  const pdf = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31]);
  const html = new TextEncoder().encode("<html><script>alert(1)</script></html>");
  check("fichier : vrai PDF reconnu", detectFileType(pdf, "a.pdf")?.ext === "pdf");
  check("fichier : HTML deguise en .pdf refuse", detectFileType(html, "a.pdf") === null);
  // N3 (28 dec. 2026) : la vraie fonction est essayee, puis son usage avant le depot.
  const mp4 = Buffer.from("\0\0\0\x18ftypmp42\0\0\0\0mp42isom", "latin1");
  check("envoi de documents : HTML deguise refuse, video refusee, vrai PDF accepte", typeDocument(Buffer.from(html), "contrat.pdf") === null && detectFileType(mp4, "a.mp4") !== null && typeDocument(mp4, "a.mp4") === null && typeDocument(Buffer.from(pdf), "contrat.pdf")?.ext === "pdf");
  const depot = sansCommentaires(read("app/admin/documents/actions.ts"));
  const ordre = [/if \(file\.size > MAX_DOCUMENT_BYTES\) throw/, /const detected = typeDocument\(contenu, file\.name\);\s*if \(!detected\) throw/, /sansInfosCachees\(contenu, detected\)/, /chiffrerDocument\(propre\.contenu, propre\.ext\)/, /\.upload\(path, chiffre,/].map((re) => depot.search(re));
  check("envoi de documents : type par contenu et taille bornee", /const MAX_DOCUMENT_BYTES = 4 \* 1024 \* 1024;/.test(depot) && ordre.every((i, k) => i >= 0 && (k === 0 || i > ordre[k - 1])) && (depot.match(/\.upload\w*\(/g) ?? []).length === 1, ordre.join(", "));
  check("envoi video : signature verifiee", /ftyp|EBML/i.test(read("app/api/admin/upload-video/route.ts")));
  check("e-mails : retours a la ligne retires des en-tetes", /stripHeaderBreaks/.test(read("lib/email/smtp.ts")));
  check("e-mails : aucun envoi a un visiteur depuis une preversion", /VERCEL_ENV === "preview"/.test(read("lib/email/smtp.ts")));
});

// ===========================================================================
// G. Aucun secret dans le depot (motifs ; les valeurs : test-security.ts)
// ===========================================================================
export const SECRET_PATTERNS: [string, RegExp][] = [
  ["cle privee", /-----BEGIN (RSA |EC |OPENSSH |DSA )?PRIVATE KEY-----/],
  ["cle AWS", /AKIA[0-9A-Z]{16}/],
  ["jeton Supabase (sbp_)", /sbp_[a-f0-9]{40}/],
  ["cle Groq", /gsk_[A-Za-z0-9]{40,}/],
  ["cle Resend", /\bre_[A-Za-z0-9]{8}_[A-Za-z0-9]{16,}/],
  ["URL Postgres avec mot de passe", /postgres(?:ql)?:\/\/[^:\s/]+:(?!\[|<|\$|PASSWORD|password|\*)[^@\s]{6,}@/],
];
/** Donne chaque fichier suivi lisible en texte (3 Mo au plus) ; rend le nombre de fichiers lus. */
export function textesSuivis(suivis: string[], lire: (fichier: string, texte: string) => void): number {
  let lus = 0;
  for (const f of suivis) {
    const abs = path.join(ROOT, f);
    if (!fs.existsSync(abs)) continue;
    const st = fs.statSync(abs);
    if (!st.isFile() || st.size > 3_000_000) continue;
    const buf = fs.readFileSync(abs);
    if (buf.includes(0)) continue;
    lus++;
    lire(f, buf.toString("utf8"));
  }
  return lus;
}
export function jwtRoles(text: string): string[] {
  const roles: string[] = [];
  for (const m of text.matchAll(/eyJ[A-Za-z0-9_-]{10,}\.(eyJ[A-Za-z0-9_-]{10,})\.[A-Za-z0-9_-]{10,}/g)) {
    try {
      const payload = JSON.parse(Buffer.from(m[1], "base64url").toString("utf8")) as { role?: string };
      roles.push(payload.role ?? "inconnu");
    } catch {
      roles.push("illisible");
    }
  }
  return roles;
}
partie("G. Secrets dans le depot", () => {
  const tracked = execFileSync("git", ["ls-files", "-z"], { cwd: ROOT }).toString().split("\0").filter(Boolean);
  check("fichiers suivis lus", tracked.length > 0);
  const envTracked = tracked.filter((f) => /(^|\/)\.env(\..+)?$/.test(f) && !f.endsWith(".env.example"));
  check("aucun fichier .env suivi (hors .env.example)", envTracked.length === 0, envTracked.join(", "));
  check(".env.local ignore par git", /^\.env\*?(\.local)?$/m.test(read(".gitignore")) || /\.env\*/.test(read(".gitignore")));
  const hits: string[] = [];
  // Un fichier de cles suivi par erreur est signale ci-dessus, jamais ouvert ici.
  const lus = textesSuivis(tracked.filter((f) => !envTracked.includes(f)), (f, text) => {
    for (const [label, re] of SECRET_PATTERNS) if (re.test(text)) hits.push(`${f} : ${label}`);
    for (const role of jwtRoles(text)) if (role !== "anon") hits.push(`${f} : JWT role=${role}`);
  });
  check("aucun secret dans les fichiers suivis", lus > 1000 && hits.length === 0, `${lus} fichiers lus ; ${hits.join(" ; ")}`);
  // Barriere IA (15 dec. 2026) : cles reconnaissables (Anthropic, jeton
  // service Supabase, R2, SMTP, chiffrement), fichier et type seulement.
  const cles = (chercherDansDepot("suivis") as { fichier: string; type: string }[]).map((c) => `${c.fichier} : ${c.type}`);
  check("aucune cle reconnaissable dans les fichiers suivis (cherche-cles)", cles.length === 0, cles.join(" ; "));
});

// ===========================================================================
// J. Passkeys
// ===========================================================================
partie("J. Passkeys", () => {
  const src = read("app/admin/passkey-actions.ts");
  const fns = exportedFunctions(src);
  const MANAGEMENT = ["passkeyRegisterStartAction", "passkeyRegisteredAction", "passkeyRenameAction", "passkeyDeleteAction"];
  for (const n of MANAGEMENT) {
    const body = fns.find((x) => x.name === n)?.body ?? "";
    const g = firstIndex(body, /assertAdminAction\(\)/);
    const op = firstIndex(body, /passkey\.|\.from\(|logAdminAuthEvent/);
    check(`${n} : garde admin aal2 avant toute operation`, body.length > 0 && g >= 0 && (op < 0 || g < op), "action absente ou garde manquante");
  }
  check("aucune autre action de gestion exportee", fns.every((x) => MANAGEMENT.includes(x.name) || /^passkeyLogin(Start|Complete|Report)Action$/.test(x.name)), fns.map((x) => x.name).join(", "));
  // La garde de gestion refuse les trois cas (meme decision que l'admin).
  check("gestion : session anonyme refusee", evaluateAdminAccess(null, null) !== "admin");
  check("gestion : compte hors liste refuse (meme en aal2)", evaluateAdminAccess({ email: "exemple118@domaine-test.lu" }, "aal2") !== "admin");
  check("gestion : session aal1 refusee", evaluateAdminAccess({ email: "admin@mapagroup.org" }, "aal1") !== "admin");
  check("garde de gestion fondee sur aal2", /evaluateAdminAccess\(user, aal2 \? "aal2" : "aal1"\)/.test(read("lib/admin/require-admin.ts")) && /currentLevel === "aal2"/.test(read("lib/admin/require-admin.ts")));
  // Regle A2 : une session ouverte par Passkey n'ouvre l'admin que si le
  // jeton emis par Supabase porte aal2 ; sinon le code a 6 chiffres.
  for (const p of ["/admin", "/admin/securite"]) {
    check(`Passkey avec aal1 sur ${p} : code a 6 chiffres exige`, adminPageRedirect(p, evaluateAdminAccess({ email: "admin@mapagroup.org" }, "aal1"))?.path === "/admin/mfa");
    check(`Passkey avec aal2 sur ${p} : admin servi`, adminPageRedirect(p, evaluateAdminAccess({ email: "admin@mapagroup.org" }, "aal2")) === null);
  }
  check("Passkey sans niveau (jeton sans aal) : code exige", evaluateAdminAccess({ email: "admin@mapagroup.org" }, undefined) === "mfa_required");
  // Jamais de niveau fabrique ni de methode (amr) lue pour accorder l'acces.
  const accessFiles = ["proxy.ts", "lib/admin/require-admin.ts", "lib/admin/admin-access.ts", "lib/admin/sales-auth.ts", "app/admin/passkey-actions.ts", "app/admin/auth-actions.ts", "components/admin/PasskeyClient.tsx"];
  for (const f of accessFiles) {
    const t = read(f);
    check(`${f} : aucune methode de connexion (amr) utilisee`, !/currentAuthenticationMethods|\bamr\b/.test(t));
    check(`${f} : aucun aal2 fabrique`, !/(currentLevel|aal)\s*[:=]\s*["']aal2["']|aal2\s*[:=]\s*true\b/.test(t));
  }
  const complete = fns.find((x) => x.name === "passkeyLoginCompleteAction")?.body ?? "";
  check("connexion Passkey : compte hors liste deconnecte", /!isAdminEmail\(user\.email\)\)\s*\{\s*await supabase\.auth\.signOut\(\)/.test(complete));
  check("connexion Passkey : niveau lu cote serveur apres getUser", firstIndex(complete, /getUser\(\)/) >= 0 && firstIndex(complete, /getUser\(\)/) < firstIndex(complete, /getAuthenticatorAssuranceLevel\(\)/));
  const blocB = read("supabase/manual/execution/05_bloc_B.sql");
  check("SQL bloc B : aal2 lu dans le jeton Supabase", /auth\.jwt\(\) ->> 'aal', ''\) = 'aal2'/.test(blocB));
  check("SQL bloc B : search_path conserve (bloc D)", /SET search_path = public, pg_temp/.test(blocB));
  check("SQL bloc B : test Passkey aal1 refuse avant validation", /Passkey en aal1 : refuse/.test(blocB) && /RAISE EXCEPTION/.test(blocB));
  check("SQL bloc C : search_path conserve", /SET search_path = public, pg_temp/.test(read("supabase/manual/execution/05_bloc_C_secours.sql")));
  for (const f of fs.readdirSync(path.join(ROOT, "supabase/manual/execution"))) {
    const sql = read(`supabase/manual/execution/${f}`);
    check(`SQL ${f} : aucune reference a leads_notifications`, !/leads_notifications/.test(sql));
    check(`SQL ${f} : aucun tiret long ou moyen`, !/[\u2013\u2014]/.test(sql));
  }
  check("connexion Passkey : Turnstile conserve", /passkeyLoginStartAction\(captchaToken\)/.test(read("components/admin/PasskeyClient.tsx")) && /<PasskeyLoginButton/.test(read("components/admin/AdminLoginForm.tsx")));
});

// ===========================================================================
// K. Pilotage (tableau de bord, suivi, sante, journal, tache quotidienne)
// ===========================================================================
partie("K. Pilotage", () => {
  const PAGES = ["app/admin/page.tsx", "app/admin/activite/page.tsx", "app/admin/trafic/page.tsx", "app/admin/sante/page.tsx", "app/admin/journal/page.tsx", "app/admin/analytics/page.tsx", "app/admin/visiteurs/page.tsx", "app/admin/performance/page.tsx"];
  for (const f of PAGES) {
    const body = read(f).slice(read(f).indexOf("export default"));
    const g = firstIndex(body, /requireAdminPage\(\)/);
    const op = firstIndex(body, /load[A-Z]\w*\(|redirect\(/);
    check(`${f} : garde admin aal2 avant toute lecture`, g >= 0 && (op < 0 || g < op));
  }
  const pa = read("app/admin/pilotage-actions.ts");
  check("mesure a la demande : garde admin en tete", /export async function runPerformanceNowAction\(\)[^{]*\{\s*const \{ user \} = await assertAdminAction\(\)/.test(pa));
  check("mesure a la demande : delai minimal entre deux mesures", /PSI_MANUAL_COOLDOWN_MINUTES/.test(pa));
  const vercel = JSON.parse(read("vercel.json")) as { crons?: { path: string; schedule: string }[] };
  // Oct. 2026 : tache quotidienne et sauvegarde nocturne, une fois par jour
  // chacune (limite de la formule Hobby).
  // Dec. 2026 (etape 1) : les deux controles sont lances par la tache de la
  // sauvegarde, deux taches planifiees au plus (docs/vercel-quotas.md).
  check("deux taches planifiees seulement (quotidienne, sauvegarde puis controles), une fois par jour", vercel.crons?.length === 2 && vercel.crons.map((c) => c.path).sort().join(",") === "/api/cron/backup,/api/cron/daily" && vercel.crons.every((c) => /^\d+ \d+ \* \* \*$/.test(c.schedule)), JSON.stringify(vercel.crons));
  check("sauvegarde nocturne : secret obligatoire", /isAuthorizedCron\(req\)/.test(read("app/api/cron/backup/route.ts")));
  check("tache quotidienne : secret obligatoire", /isAuthorizedCron\(req\)/.test(read("app/api/cron/daily/route.ts")));
  // PageSpeed : jamais a l'ouverture d'une page ni par une lecture.
  const measurers = [...walk("app", (p) => /\.(ts|tsx)$/.test(p)), ...walk("lib", (p) => /\.(ts|tsx)$/.test(p)), ...walk("components", (p) => /\.(ts|tsx)$/.test(p))]
    .filter((f) => f !== "lib/pilotage/psi.ts" && /runPsiMeasurements\(/.test(read(f)));
  check("PageSpeed lance seulement par la tache quotidienne ou le bouton", measurers.sort().join(",") === "app/admin/pilotage-actions.ts,lib/pilotage/daily-task.ts", measurers.join(", "));
  check("PageSpeed : cle dediee obligatoire", /if \(!psiConfigured\(\)\) return \{ ok: false, detail: "not_configured" \}/.test(read("lib/pilotage/psi.ts")));
  check("route de mesure : lecture seule", !/runPsiMeasurements|fetch\(/.test(read("app/api/admin/performance/psi/route.ts")));
  // Requetes sortantes : aucun en-tete identifiant (User-Agent, nom, e-mail).
  for (const f of [...walk("lib/google", (p) => p.endsWith(".ts")), ...walk("lib/pilotage", (p) => p.endsWith(".ts"))].filter((f) => /fetch\(/.test(read(f)))) {
    const code = read(f).replace(/^\s*\/\/.*$/gm, "");
    check(`${f} : aucun en-tete identifiant dans les requetes sortantes`, !/user-agent/i.test(code) && !/julien|brebion|mapagroup|"mapa/i.test(code));
  }
  // Journal des e-mails : destinataire masque, jamais le contenu.
  const smtp = read("lib/email/smtp.ts");
  const logBody = smtp.slice(smtp.indexOf("async function logEmail"), smtp.indexOf("export async function sendMail"));
  check("journal des e-mails : ni sujet ni contenu", logBody.length > 0 && !/args\.(subject|text)/.test(logBody));
  check("journal des e-mails : destinataire masque", /recipient_masked: to\.map\(maskEmail\)/.test(logBody));
  check("masquage : e***@d***.lu", maskEmail("exemple119@domaine-test.lu") === "e***@d***.lu", maskEmail("exemple119@domaine-test.lu"));
  check("origine : sans consentement, inconnue", classifyChannel(null) === "unknown");
  check("origine : parametre UTM, campagne", classifyChannel(sanitizeAttribution({ referrerHost: "www.google.com", utmSource: "newsletter" })) === "campaign");
  check("origine : Google", classifyChannel(sanitizeAttribution({ referrerHost: "www.google.lu" })) === "google");
  check("origine : acces direct", classifyChannel(sanitizeAttribution({})) === "direct");
  check("origine : valeur hostile neutralisee", sanitizeAttribution({ referrerHost: "<script>", utmCampaign: "x\"onload=" })?.referrerHost === null);
  check("requete cible : agence immobiliere luxembourg", isTargetQuery("Agence Immobilière Luxembourg"));
  check("requete cible : immobilier Esch-sur-Alzette", isTargetQuery("immobilier esch sur alzette"));
  check("requete hors cible : immobilier paris", !isTargetQuery("immobilier paris"));
  // Origine des visites : seulement apres consentement aux statistiques.
  const attr = read("lib/pilotage/attribution-client.ts");
  check("origine des visites : capture apres consentement", /if \(!hasStatsConsent\(\) \|\| window\.sessionStorage\.getItem\(KEY\)\) return;/.test(attr) && /if \(!hasStatsConsent\(\)\) return null;/.test(attr));
  // Journal et alertes.
  const props = read("app/admin/properties/actions.ts");
  check("prix modifie : ancienne et nouvelle valeur journalisees", /action: "property_price_changed"[\s\S]{0,400}before:[\s\S]{0,200}after:/.test(props));
  check("bien supprime : journal et alerte e-mail", /action: "property_deleted"/.test(props) && /sendAdminAlert\("property_deleted"/.test(props));
  check("nouvel appareil : alerte e-mail", /sendAdminAlert\("factor_added"/.test(read("app/admin/auth-actions.ts")));
  check("nouvelle Passkey : alerte e-mail", /sendAdminAlert\("passkey_added"/.test(read("app/admin/passkey-actions.ts")));
  check("rafale d'echecs de connexion : alerte e-mail", (read("app/admin/auth-actions.ts").match(/maybeAlertLoginBurst\(\)/g) ?? []).length >= 3);
  // SQL du pilotage et de l'effacement.
  const sql06 = read("supabase/manual/execution/06_pilotage_tables.sql");
  check("SQL 06 : RLS et lecture admin sur chaque table", /ENABLE ROW LEVEL SECURITY/.test(sql06) && /USING \(public\.is_mapa_admin\(\)\)/.test(sql06) && /REVOKE ALL ON public\.%I FROM anon, authenticated/.test(sql06));
  const sql07 = read("supabase/manual/execution/07_effacement_statistiques_test.sql").replace(/^--.*$/gm, "");
  check("SQL 07 : seulement vues de biens, evenements de suivi et chatbot", /VALUES \(1, 'property_views'\), \(2, 'tracking_events'\), \(3, 'chatbot_logs'\)/.test(sql07) && !/DELETE FROM public\.(?!%I)/.test(sql07));
  check("SQL 07 : sauvegarde avant effacement dans la meme transaction", sql07.indexOf("INSERT INTO public.%I SELECT * FROM public.%I") < sql07.indexOf("DELETE FROM public.%I") && /BEGIN;[\s\S]*COMMIT;/.test(sql07));
});

// ===========================================================================
// L. Fermeture des regles d'acces, nettoyage, purge automatique
// ===========================================================================
partie("L. Regles d'acces et purge", () => {
  const strip = (s: string) => s.replace(/^\s*--.*$/gm, "");
  const codeFiles = [...walk("app", (p) => /\.(ts|tsx)$/.test(p)), ...walk("lib", (p) => /\.(ts|tsx)$/.test(p)), ...walk("components", (p) => /\.(ts|tsx)$/.test(p))];
  // Ecritures directes : chaque ecriture sur ces tables passe par le serveur
  // avec la cle service_role, jamais par le navigateur ni par la cle anon.
  const DIRECT = ["leads", "estimation_requests", "estimations", "offmarket_requests", "arcova_waitlist", "property_views", "tracking_events"];
  const usesService = (src: string) => /supabaseService\(\)|SUPABASE_SERVICE_ROLE_KEY/.test(src);
  const isClient = (src: string) => /^\s*["']use client["']/.test(src);
  for (const t of DIRECT) {
    const writers = codeFiles.filter((f) => new RegExp(`from\\(["']${t}["']\\)\\s*\\.(insert|upsert|update|delete)\\(`).test(read(f)));
    for (const f of writers) {
      const src = read(f);
      check(`${t} : ${f} ecrit par la cle service_role, cote serveur`, usesService(src) && !isClient(src));
    }
  }
  // N2 (28 dec. 2026) : CHAQUE appel est regarde. Premier argument accepte :
  // supabaseService(), ou une constante du fichier qui vaut exactement cela.
  // Un autre usage du nom (alias, passage en parametre) echoue aussi.
  const appelants = codeFiles.filter((f) => /insertLeadWithConsent/.test(sansCommentaires(read(f))) && f !== "lib/lead-insert.ts");
  check("leads : fichiers qui inserent une demande trouves", appelants.length >= 5, appelants.join(", "));
  for (const f of appelants) {
    const src = sansCommentaires(read(f)).replace(/^import\b[^;]*;/gm, "");
    const usages = [...src.matchAll(/\binsertLeadWithConsent\b(?:\(\s*(\w+)(\(\))?\s*,)?/g)];
    // Toutes les declarations du nom valent supabaseService(), et il n'est jamais un parametre.
    const nomSur = (nom: string) => {
      const n = (re: string) => (src.match(new RegExp(re, "g")) ?? []).length;
      const bonnes = n(`\\bconst ${nom} = supabaseService\\(\\);`);
      return bonnes > 0 && bonnes === n(`\\b(?:const|let|var) ${nom}\\b`) && n(`[(,{\\s]${nom}\\??\\s*:|\\(${nom}\\) =>|\\b${nom} =>`) === 0;
    };
    const mauvais = usages.filter(([, arg, appel]) => !(arg === "supabaseService" ? appel === "()" : Boolean(arg) && !appel && nomSur(arg)));
    check(`leads : ${f} insere par la cle service_role`, usages.length > 0 && mauvais.length === 0 && /import \{[^}]*\bsupabaseService\b[^}]*\} from "@\/lib\/supabase-service"/.test(read(f)), `${mauvais.length} appel(s) sans supabaseService() sur ${usages.length}`);
  }
  const browserWriters = codeFiles.filter((f) => isClient(read(f)) && /\.from\(["'][\w-]+["']\)\s*\.(insert|upsert|update|delete|upload|remove)\(/.test(read(f)));
  check("aucune ecriture en base ni dans le stockage depuis le navigateur", browserWriters.length === 0, browserWriters.join(", "));
  // Etape 1 (dec. 2026) : plus aucun client Supabase dans le navigateur ; la
  // session admin est dans des cookies illisibles par le code de la page.
  const browserClientUsers = codeFiles.filter((f) => /createBrowserClient|createSupabaseBrowserClient/.test(read(f)));
  check("aucun client Supabase dans le navigateur", browserClientUsers.length === 0, browserClientUsers.join(", "));
  // Stockage : le code n'ecrit que dans property-images et documents, en session admin.
  const storageWriters = codeFiles.filter((f) => /storage\s*\.from\([^)]*\)\s*\.(upload|remove|update|move|copy)\(/.test(read(f)));
  // Chantier 2A : la preuve PPE (PDF chiffre) est deposee par lib/conformite/ppe.ts,
  // appele seulement cote serveur apres la verification admin, dans le
  // seau prive "conformite".
  // Barriere IA (15 dec. 2026) : lib/conformite/copie-hors-ligne.ts ne remet
  // des pieces (restaurer) que depuis scripts/relire-copie-kyc.mts --restaurer-test,
  // apres adresseDeTest() : jamais vers la base ni le stockage de production.
  const STOCKAGE_CONFORMITE = ["lib/conformite/ppe.ts", "lib/conformite/copie-hors-ligne.ts"];
  // Documents (28 dec. 2026) : removeDocumentFile efface le fichier du document
  // supprime, appelee seulement par app/admin/documents/actions.ts apres la garde
  // admin. Elle est seule dans son fichier, autorise tant qu'il ne contient
  // qu'une ecriture : cet effacement, dans l'espace "documents".
  // N4 (28 dec. 2026) : de meme pour les photos d'un bien et celles d'une fiche
  // off-market (E12, E36). Fichiers nommes un par un, jamais tout lib/admin.
  const UN_SEUL_EFFACEMENT: Record<string, string[]> = {
    "lib/documents/remove-document-file.ts": ['.storage.from("documents").remove([path])'],
    "lib/admin/property-media.ts": ['export const PHOTO_BUCKET = "property-images";', "supabase.storage.from(PHOTO_BUCKET).remove(chemins.slice(i, i + PAGE))"],
    "lib/admin/offmarket-fichiers.ts": ['const ESPACE = "offmarket-photos";', "svc.storage.from(ESPACE).remove([...siens])"],
  };
  for (const [f, attendus] of Object.entries(UN_SEUL_EFFACEMENT)) {
    const src = sansCommentaires(read(f));
    // siens.delete(c) : ensemble en memoire, pas une ecriture en base.
    const ecritures = (src.replace(/\bsiens\.delete\(c\)/g, "").match(/\.(upload\w*|remove|update|move|copy|insert|upsert|delete|rpc|createSignedUploadUrl)\(/g) ?? []).join();
    check(`stockage : ${f} ne fait qu'un effacement, dans son espace`, ecritures === ".remove(" && attendus.every((a) => src.includes(a)), ecritures);
  }
  // Extrait RBE d'une societe (28 dec. 2026) : efface avec sa fiche, dans l'espace
  // prive "conformite", seulement dans le dossier de cette fiche. Les deux fonctions
  // qui effacent ne sont appelees que par une action de l'admin (gardee, partie B),
  // ou par lib/crm/anonymiser.ts, lui-meme appele seulement par l'admin.
  const EFFACEMENT = "lib/crm/effacement.ts";
  {
    const src = sansCommentaires(read(EFFACEMENT));
    const acces = (src.match(/\bstorage\b[^(]*\([^)]*\)\s*\.\w+\(/g) ?? []).join(" ");
    const citent = (re: RegExp) => codeFiles.filter((f) => f !== EFFACEMENT && re.test(sansCommentaires(read(f)))).filter((f) => !f.startsWith("app/admin/") && f !== "lib/crm/anonymiser.ts");
    const dehors = [...citent(/\b(?:effacerFiche|effacerPersonne)\b/), ...citent(/\banonymiserContact\b|crm\/anonymiser["']/)];
    check("stockage : lib/crm/effacement.ts n'efface que les extraits RBE de la fiche, pour l'admin seul",
      (src.match(/\bstorage\b/g) ?? []).length === 2 && acces === "storage.from(BUCKET_CONFORMITE).list( storage.from(BUCKET_CONFORMITE).remove(" && src.includes("const dossier = `contacts/${f.reference}/rbe`;") && src.includes(".remove(avant.valeur.slice(i, i + 100).map((x) => x.chemin))") && dehors.length === 0,
      `${acces} ; appels hors de l'admin : ${dehors.join(", ")}`);
  }
  const horsAdmin = storageWriters.filter((f) => !f.startsWith("app/admin/") && f !== EFFACEMENT && !STOCKAGE_CONFORMITE.includes(f) &&!Object.hasOwn(UN_SEUL_EFFACEMENT, f));
  check("stockage : ecritures seulement dans l'admin", storageWriters.length > 0 && horsAdmin.length === 0, horsAdmin.join(", "));
  check("stockage conformite : seau prive uniquement, jamais de lien public", STOCKAGE_CONFORMITE.every((f) => !/getPublicUrl|createSignedUrl/.test(read(f)) && /BUCKET_CONFORMITE/.test(read(f))));
  // N5 (28 dec. 2026) : le nom de l'espace compte aussi quand il est dans une
  // constante ou une liste. Un seul fichier y ecrit, et seulement pour effacer
  // (ci-dessus). Les autres ne font que regarder la liste (controle de fuite).
  const listeSeule = (src: string) => {
    const acces = src.match(/\bstorage\b/g) ?? [];
    return acces.length > 0 && acces.length === (src.match(/\.storage\.from\(\w+\)\.list\(/g) ?? []).length;
  };
  const touchent =codeFiles.filter((f) => { const src = sansCommentaires(read(f)); return src.includes("offmarket-photos") && (/\bstorage\b\s*(?:\.from|\))/.test(src) || /export const \w+[^\n]*["'`]offmarket-photos/.test(src)) && !listeSeule(src); });
  check("offmarket-photos : aucun depot, un seul fichier y efface",touchent.join() === "lib/admin/offmarket-fichiers.ts", touchent.join(", "));

  // Variables revoquees : plus aucune lecture.
  const REVOKED = ["SUPABASE_ACCESS_TOKEN", "GROQ_API_KEY", "RESEND_API_KEY"];
  const envReaders = [...codeFiles, ...walk("scripts", (p) => /\.(ts|mjs|js)$/.test(p) && !p.endsWith("test-security.ts")), "proxy.ts", "next.config.ts", ".env.example"]
    .filter((f) => REVOKED.some((k) => new RegExp(`process\\.env\\.${k}\\b|process\\.env\\[["']${k}["']\\]|^${k}=`, "m").test(read(f))));
  check("aucune lecture de SUPABASE_ACCESS_TOKEN, GROQ_API_KEY, RESEND_API_KEY", envReaders.length === 0, envReaders.join(", "));

  // SQL 02 bloc A.
  const a = strip(read("supabase/manual/execution/02_bloc_A.sql"));
  check("SQL 02 : une seule transaction", (a.match(/^BEGIN;$/gm) ?? []).length === 1 && (a.match(/^COMMIT;$/gm) ?? []).length === 1);
  for (const [tbl, pol] of [["leads", "anon insert leads"], ["estimation_requests", "estimation_requests_insert_anon"], ["estimations", "anon insert estimations"], ["offmarket_requests", "offmarket_requests_public_insert"], ["arcova_waitlist", "anon insert arcova"], ["arcova_waitlist", "arcova_public_insert"], ["property_views", "pv_public_insert"], ["tracking_events", "tracking_events_insert_anon"]]) {
    check(`SQL 02 : regle ouverte supprimee ${tbl} / ${pol}`, a.includes(`('${tbl}', '${pol}')`));
  }
  for (const [tbl, pol] of [["arcova_waitlist", "arcova_admin_full"], ["properties_offmarket", "offmarket_authenticated_write"], ["offmarket_audit_log", "audit_admin_read"]]) {
    check(`SQL 02 : agency_admins remplacee ${tbl} / ${pol}`, a.includes(`pg_temp.bloc_a_admin_only('public', '${tbl}', '${pol}', NULL)`));
  }
  check("SQL 02 : condition admin = public.is_mapa_admin()", /'public\.is_mapa_admin\(\)'/.test(a) && /format\('bucket_id = %L AND public\.is_mapa_admin\(\)', p_bucket\)/.test(a));
  check("SQL 02 : liste d'e-mails de mapa_historical_sales remplacee", /partners_read/.test(a) && /partners_write/.test(a) && /@mapagroup\.org%'/.test(a));
  check("SQL 02 : offmarket-photos, toutes les regles supprimees", a.includes("'offmarket_photos_admin_write'") && a.includes("'offmarket_photos_public_read'") && /LIKE '%''offmarket-photos''%'/.test(a) && /SET public = false WHERE id = 'offmarket-photos'/.test(a));
  check("SQL 02 : refus de droits du stockage signale sans annuler le bloc", (a.match(/EXCEPTION WHEN insufficient_privilege/g) ?? []).length >= 3 && /'A FAIRE dans Storage, Policies'/.test(a));
  check("SQL 02 : agency_admins conservee", !/DROP TABLE[^;]*agency_admins/i.test(a));
  check("SQL 02 : is_mapa_admin non redefinie (bloc B)", !/CREATE OR REPLACE FUNCTION public\.is_mapa_admin/.test(a));
  // Le site v28 en production ecrit encore leads et arcova_waitlist depuis
  // le navigateur : insertion conservee mais bornee, droits inchanges.
  const revoked = a.match(/FOREACH t IN ARRAY ARRAY\[([^\]]+)\][\s\S]{0,200}?REVOKE INSERT, UPDATE, DELETE ON public\.%I FROM anon/)?.[1] ?? "";
  check("SQL 02 : droits d'ecriture anon retires sur les cinq tables sans besoin", ["estimation_requests", "estimations", "offmarket_requests", "property_views", "tracking_events"].every((t) => revoked.includes(`'${t}'`)) && !/'leads'|'arcova_waitlist'/.test(revoked), revoked);
  check("SQL 02 : insertion bornee leads et arcova_waitlist (site v28)", /\('leads', 'leads_insert_borne', 'new'\)/.test(a) && /\('arcova_waitlist', 'arcova_waitlist_insert_borne', NULL\)/.test(a) && /FOR INSERT TO anon WITH CHECK \(%s\)/.test(a));
  check("SQL 02 : bornes e-mail, longueurs, telephone, langue, statut", /'email IS NOT NULL'/.test(a) && /char_length\(%1\$I\) <= %2\$s/.test(a) && /\(1, 'email', 254, '\^\[\^@\[:space:\]\]\+@/.test(a) && /\(5, 'phone', 40,/.test(a) && /\(10, 'lang', 5, '\^\[a-z\]\{2\}\$'\)/.test(a) && /status IS NULL OR status::text = ANY/.test(a));
  // Champs envoyes par le v28 (branche main) : tous bornes par le bloc A.
  for (const col of ["email", "first_name", "last_name", "phone", "message", "type", "property_ref", "source", "lang", "company", "role"]) {
    check(`SQL 02 : champ v28 ${col} borne`, new RegExp(`\\(\\d+, '${col}', \\d+, `).test(a));
  }
  check("SQL 02 : un seul tableau de controle", (a.match(/^SELECT controle::text/gm) ?? []).length === 1);
  // SQL 05 bloc B : point 1 (aal2 et search_path de is_mapa_admin).
  const b = read("supabase/manual/execution/05_bloc_B.sql");
  check("SQL 05 : is_mapa_admin exige aal2 et fixe search_path", /CREATE OR REPLACE FUNCTION public\.is_mapa_admin\(\)[\s\S]*?SET search_path = public, pg_temp[\s\S]*?'aal2'/.test(b));
  // SQL 09 nettoyage.
  const n = strip(read("supabase/manual/execution/09_nettoyage.sql"));
  const raw09 = read("supabase/manual/execution/09_nettoyage.sql");
  check("SQL 09 : copie avant suppression de tmp_property_images_import", n.indexOf("SELECT * FROM public.tmp_property_images_import;") > 0 && n.indexOf("SELECT * FROM public.tmp_property_images_import;") < n.indexOf("DROP TABLE public.tmp_property_images_import;"));
  check("SQL 09 : aucun bucket ni fichier supprime", !/DELETE FROM storage|DROP[^;]*bucket|storage\.buckets\s+SET|delete_bucket/i.test(n));
  check("SQL 09 : retour arriere present", /RETOUR ARRIERE/.test(raw09) && /-- CREATE TABLE public\.tmp_property_images_import/.test(raw09));
  check("tmp_property_images_import : aucun code ne l'utilise", !codeFiles.some((f) => /tmp_property_images_import/.test(read(f))));

  // Decision E : fichiers supprimes.
  const REMOVED = [
    "components/admin/TwoFactorPrompt.tsx", "components/admin/ModuleComingSoon.tsx", "components/admin/AnalyticsHealthPill.tsx",
    "components/admin/performance/ScoreCard.tsx", "components/admin/performance/SentryNotConfiguredCard.tsx",
    "components/admin/performance/WebVitalBadge.tsx", "components/admin/performance/BundleSizeList.tsx",
    "components/admin/analytics/KpiCard.tsx", "components/admin/analytics/PieChart.tsx", "components/admin/analytics/TokenMissingCard.tsx",
    "app/api/admin/analytics/cloudflare/route.ts", "app/api/admin/analytics/vercel/route.ts", "app/api/admin/analytics/ga4/route.ts",
    "app/api/admin/analytics/supabase/route.ts", "app/api/admin/performance/sentry/route.ts",
  ];
  const still = REMOVED.filter((f) => fs.existsSync(path.join(ROOT, f)));
  check("fichiers inutilises supprimes (10 composants, 5 routes)", still.length === 0, still.join(", "));

  // Decision F : purge quotidienne, memes durees que le bloc F.
  check("purge lancee par la tache quotidienne", /step\("retention", \(\) => purgeExpiredRows\(now\)\)/.test(read("lib/pilotage/daily-task.ts")));
  const f04 = read("supabase/manual/execution/04_bloc_F.sql");
  const sqlRules = [...f04.matchAll(/\(\d, '(\w+)', '(\w+)', '(\d+) months'\)/g)].map((m) => `${m[1]}.${m[2]}.${m[3]}`).sort().join(",");
  // Tables du bloc F (les tables du controle quotidien, SQL 39, ont leurs propres durees).
  // Serie 3 (26/12) : les alertes de securite (SQL 63, sans donnee de client)
  // ont aussi leur propre duree, hors bloc F, fixee ici a sa valeur exacte.
  const HORS_BLOC_F = /^(controle_|seo_positions_daily|securite_alertes$)/;
  const codeRules = RETENTION_RULES.filter((r) => !HORS_BLOC_F.test(r.table)).map((r) => `${r.table}.${r.column}.${r.months}`).sort().join(",");
  check("durees de conservation identiques au bloc F", sqlRules === codeRules && codeRules === "admin_auth_log.created_at.12,chatbot_logs.created_at.6,property_views.viewed_at.13,tracking_events.created_at.13", `${codeRules} / ${sqlRules}`);
  const alertesRules = RETENTION_RULES.filter((r) => r.table === "securite_alertes").map((r) => `${r.table}.${r.column}.${r.days ?? `${r.months}m`}`).join(",");
  check("alertes de securite : 12 mois, dans la limite de 13 mois de la politique (logs techniques)", alertesRules === "securite_alertes.ouverte_le.12m" && /logs techniques\s:\s13\smois maximum/.test(read("lib/legal/rgpd.ts")), alertesRules);
  const controleRules = RETENTION_RULES.filter((r) => /^(controle_|seo_positions_daily)/.test(r.table)).map((r) => `${r.table}.${r.column}.${r.days ?? `${r.months}m`}`).sort().join(",");
  check("controle quotidien : resultats et passages purges par la fonction SQL 46 seulement", controleRules === "controle_google_quota.day.90,seo_positions_daily.day.12m" && (PURGE_FUNCTIONS as readonly string[]).includes("controle_results_purge"), controleRules);
  const ret = read("lib/pilotage/retention.ts");
  check("purge : seules les tables de RETENTION_RULES", (ret.match(/\.from\(/g) ?? []).length === 1 && /\.from\(rule\.table\)/.test(ret) && /\.lt\(rule\.column, cutoff\)/.test(ret));
  check("purge : 6 mois avant le 31 mars 2026 = 30 septembre 2025", retentionCutoff(6, new Date("2026-03-31T05:00:00Z")).toISOString() === "2025-09-30T05:00:00.000Z");
  check("purge : 13 mois avant le 5 octobre 2026 = 5 septembre 2025", retentionCutoff(13, new Date("2026-10-05T05:00:00Z")).toISOString() === "2025-09-05T05:00:00.000Z");
  check("purge : 12 mois avant le 29 fevrier 2028 = 28 fevrier 2027", retentionCutoff(12, new Date("2028-02-29T05:00:00Z")).toISOString() === "2027-02-28T05:00:00.000Z");
});

// ===========================================================================
// M. Fiche de bien publique et coordonnees protegees
// ===========================================================================
// Coordonnees interdites dans le HTML servi par le serveur (decision de
// Julien, oct. 2026) : adresse du compte admin, liens mailto: et tel:,
// numero de Julien en clair (toutes graphies courantes).
const FORBIDDEN_IN_HTML: [string, RegExp][] = [
  ["admin@mapagroup.org", /admin@mapagroup\.org/i],
  ["lien mailto:", /(?<![a-z])mailto:/i],
  ["lien tel:", /(?<![a-z])tel:/i],
  ["numero de Julien", /691[\s.-]*620[\s.-]*127/],
  // Second numero et e-mail du site (oct. 2026) : reveles au clic
  // seulement, jamais en clair dans le HTML servi.
  ["second numero", /691[\s.-]*113[\s.-]*018/],
  ["site@mapagroup.org", /site@mapagroup\.org/i],
];
export function forbiddenHits(text: string): string[] {
  return FORBIDDEN_IN_HTML.filter(([, re]) => re.test(text)).map(([label]) => label);
}
/**
 * Coordonnees refusees sur une page. 30 dec. 2026 : une seule exception, l'adresse
 * admin@mapagroup.org sur trois pages, les mentions legales (loi luxembourgeoise du
 * 14 aout 2000), la politique RGPD et les CGV (decision de Julien). Un lien mailto,
 * un numero ou une autre adresse y sont refuses.
 * `page` : adresse de la page ou chemin de son fichier dans le build.
 */
export function coordonneesRefusees(page: string, text: string): string[] {
  const permise = /[\\/]legal[\\/](?:mentions-legales|rgpd|cgv)(?:[.\\/?#]|$)/.test(page);
  return forbiddenHits(permise ? text.replaceAll("admin@mapagroup.org", "") : text);
}
partie("M. Fiche de bien et coordonnees", () => {
  // Photos : decision A (photos de l'admin, ordre de l'admin, Apimo masque).
  const A = "https://dutfkblygfvhhwpzxmfz.supabase.co/storage/v1/object/public/property-images/p/a.webp";
  const B = "https://dutfkblygfvhhwpzxmfz.supabase.co/storage/v1/object/public/property-images/p/b.webp";
  const X = "https://media.apimo.pro/cache/x.jpg";
  check("photos : image Apimo reconnue", isApimoImageUrl(X) && !isApimoImageUrl(A));
  check("photos : ordre de l'admin, Apimo masque des qu'une photo admin existe", selectPublicImages([{ url: X, sort: 0 }, { url: B, sort: 2 }, { url: A, sort: 1 }]).map((r) => r.url).join(",") === `${A},${B}`);
  check("photos : sans photo admin, les images Apimo restent affichees", selectPublicImages([{ url: X, sort: 0 }]).length === 1);
  const data = read("lib/data.ts");
  check("photos : fiche, cartes et accueil filtres par selectPublicImages", /return selectPublicImages\(/.test(data) && (data.match(/publicCoverUrl\(row\.property_images\)/g) ?? []).length === 3 && !/limit\(1, \{ referencedTable: "property_images" \}\)/.test(data));
  // Cache (oct. 2026, quotas Vercel) : la fiche du bien dans les trois
  // langues et sa ville, jamais toutes les fiches ni toutes les villes.
  const rvp = read("lib/revalidate-property.ts");
  check("cache : fiche du bien dans les 3 langues, sans motif de route", /for \(const l of LOCALES\) fichePaths\.add\(`\/\$\{l\}\$\{paths\[l\]\}`\)/.test(rvp) && !/revalidatePath\("\/\[locale\]/.test(rvp));
  // Nov. 2026 : l'enregistrement des photos (action et route JSON) passe par
  // lib/admin/property-photos-save.ts, qui porte l'invalidation.
  for (const f of ["lib/admin/property-photos-save.ts", "app/admin/properties/actions.ts"]) {
    const src = read(f);
    check(`cache : ${f} regenere seulement les pages du bien`, /await revalidatePropertyChange\(/.test(src) && !/revalidatePath\(`\/fr\/biens\/\$\{/.test(src) && !/revalidatePath\("\/\[locale\]/.test(src));
  }
  // Admin : chaque changement de photos est enregistre (table lue par la fiche).
  const pm = read("components/admin/PhotoManager.tsx");
  check("admin : photos envoyees enregistrees automatiquement", /if \(added > 0\) persist\(photosRef\.current\)/.test(pm) && (pm.match(/persist\(list\)/g) ?? []).length >= 3);
  check("admin : enregistrements en file, jamais en parallele", /saveChain\.current\.then\(saveLatest\)/.test(pm));
  // SQL 10 : lecture seule, un seul tableau.
  const sql10 = read("supabase/manual/execution/10_images_apimo_restantes.sql").replace(/^--.*$/gm, "");
  check("SQL 10 : lecture seule, un seul tableau", !/\b(INSERT|UPDATE|DELETE|DROP|ALTER|CREATE|TRUNCATE|GRANT|REVOKE)\b/i.test(sql10) && (sql10.match(/^SELECT /gm) ?? []).length === 1 && /media\.apimo|apimo\\\.pro/.test(sql10));
  // Galerie : photo principale visible sans animation, repli sans optimiseur.
  const gal = read("components/property/PropertyGallery.tsx");
  check("galerie : aucune opacite initiale ni animation sur la photo principale", !/opacity-0|motion\.|initial=\{\{|animate-/.test(gal));
  check("galerie : repli direct si l'optimiseur echoue", /unoptimized=\{direct\.has\(current\.url\)\}/.test(gal) && /naturalWidth === 0/.test(gal));
  check("galerie : priority deprecie non utilise", !/\bpriority\b/.test(gal));
  // Taux : fractions affichees en pourcentage.
  check("taux : 0.06 -> 6 % (fr)", formatRateFraction(0.06, "fr").replace(/\s/g, " ") === "6 %", formatRateFraction(0.06, "fr"));
  check("taux : 0.01 -> 1% (en)", formatRateFraction(0.01, "en") === "1%", formatRateFraction(0.01, "en"));
  check("taux : 0.00715 -> 0,715 % (fr)", formatRateFraction(0.00715, "fr").replace(/\s/g, " ") === "0,715 %", formatRateFraction(0.00715, "fr"));
  check("taux : plan de financement par formatRateFraction", /formatRateFraction\(li\.rate, locale\)/.test(read("components/property/AcquisitionSimulator.tsx")));
  // Metadonnees.
  const layout = read("app/[locale]/layout.tsx");
  check("metadonnees : plus de noai ni noimageai", !/noai|noimageai/.test(layout + read("next.config.ts")));
  const ogRefs = [...walk("app", (x) => /\.(ts|tsx)$/.test(x)), ...walk("lib", (x) => /\.(ts|tsx)$/.test(x)), ...walk("components", (x) => /\.(ts|tsx)$/.test(x))]
    .filter((f) => /["'`][^"'`]*\/og\/[^"'`]*["'`]/.test(read(f).replace(/^\s*\/\/.*$/gm, "")));
  check("metadonnees : aucune reference a /og/ (dossier absent)", ogRefs.length === 0, ogRefs.join(", "));
  check("metadonnees : image de partage presente dans public/", fs.existsSync(path.join(ROOT, "public/og-image.png")) && fs.existsSync(path.join(ROOT, "public/logo-mapa-property.png")));
  const fiche = read("app/[locale]/biens/[slug]/page.tsx");
  const meta = fiche.slice(fiche.indexOf("export async function generateMetadata"), fiche.indexOf("export default"));
  // Oct. 2026 : Open Graph et carte X construits ensemble par withSocial
  // (meme titre, description, image et adresse que la page).
  const social = read("lib/seo-page-meta.ts");
  check("metadonnees : carte X de la fiche = Open Graph (image et description)",
    /withSocial\([\s\S]*?\{ image: shareImage \}/.test(meta)
    && /openGraph: \{[\s\S]*?title,[\s\S]*?description,[\s\S]*?url,[\s\S]*?images: \[sized\]/.test(social)
    && /twitter: \{[\s\S]*?title,[\s\S]*?description,[\s\S]*?images: \[opts\.image \? \(title \? \{ url: image, alt: String\(title\) \} : image\) : \{ url: image, alt: shareImageAlt\(locale\) \}\]/.test(social)
    // Lancement (dec. 2026) : image propre a la page avec texte alternatif = titre.
    && /const sized = opts\.image \? \{ url: image, \.\.\.\(title \? \{ alt: String\(title\) \} : \{\}\) \}/.test(social));
  // Oct. 2026 : images Google et partage de public/brand (anciens fichiers gardes).
  check("metadonnees : logo et image de partage dans public/brand, anciens fichiers gardes",
    ["public/brand/google-logo.png", "public/brand/partage.png", "public/og-image.png", "public/logo-mapa-property.png"].every((f) => fs.existsSync(path.join(ROOT, f)))
    && read("lib/og.ts").includes('SITE_SHARE_IMAGE_PATH = "/brand/partage.png"') && read("lib/og.ts").includes('SITE_LOGO_PATH = "/brand/google-logo.png"'));
  // Coordonnees dans le code des pages publiques.
  const publicSources = [...walk("app/[locale]", (x) => /\.(ts|tsx)$/.test(x)), ...walk("components", (x) => /\.(ts|tsx)$/.test(x) && !x.startsWith("components/admin/")), "lib/seo.ts", ...walk("lib/legal", (x) => x.endsWith(".ts")), "messages/fr.json", "messages/en.json", "messages/de.json", "public/llms.txt", "lib/contact/reveal-lines.ts"];
  // 30 dec. 2026 : une seule exception, admin@mapagroup.org dans les mentions
  // legales (loi luxembourgeoise du 14 aout 2000 : une adresse de courrier
  // electronique est obligatoire), la politique RGPD et les CGV. Tout le reste y
  // est toujours refuse.
  const AVEC_ADRESSE = ["lib/legal/mentions.ts", "lib/legal/rgpd.ts", "lib/legal/cgv.ts"];
  const sansAdresseLegale = (f: string) => (AVEC_ADRESSE.includes(f) ?read(f).replaceAll("admin@mapagroup.org", "") : read(f));
  const leaks = publicSources.filter((f) => /admin@mapagroup\.org|j\.brebion@mapagroup\.org|site@mapagroup\.org|691[\s.]?620[\s.]?127|691[\s.]?113[\s.]?018|href=["'](tel|mailto):/i.test(sansAdresseLegale(f)));
  check("coordonnees : aucune en clair dans les sources publiques", leaks.length === 0, leaks.join(", "));
  const reveal = read("components/contact-reveal.tsx");
  check("coordonnees : adresse admin retiree de ContactReveal", !/EMAIL_ADMIN|\["admin"\]/.test(reveal) && !/\["admin"\]/.test(read("lib/contact/reveal-lines.ts")));
  // Revelation (oct. 2026) : telephone et e-mail de Julien, puis le second
  // numero sans nom ni libelle, puis site@mapagroup.org dessous, meme mise
  // en forme que l'e-mail de Julien. Echoue si l'un disparait.
  const lines = revealLines();
  const at = String.fromCharCode(64);
  check("revelation : second numero present, sans nom", lines[2]?.kind === "phone" && lines[2].display === "+352 691 113 018" && lines[2].href === "tel:+352691113018" && lines[2].ariaKey === "aria_call_secondary");
  check("revelation : site@mapagroup.org sous le second numero, comme l'e-mail de Julien", lines.length === 4 && lines[3]?.kind === "email" && lines[3].display === `site${at}mapagroup.org` && lines[3].href === `mailto:site${at}mapagroup.org` && lines[1].kind === "email");
  check("revelation : aucune adresse admin, Julien en premier", lines[0].display === "+352 691 620 127" && lines[1].display === `j.brebion${at}mapagroup.org` && !lines.some((l) => /^admin/.test(l.display)));
  check("revelation : chaque ligne affichee par ContactReveal apres le clic", /\{lines\.map\(\(line\) => \(\s*<ContactLine/.test(reveal) && /import type \{ RevealLine \}/.test(reveal) && /icon=\{line\.kind === "phone" \? <PhoneIcon \/> : <MailIcon \/>\}/.test(reveal) && /!revealed \?/.test(reveal));
  const ariaOk = (["fr", "en", "de"] as const).every((l) => {
    const c = JSON.parse(read(`messages/${l}.json`)).contact as Record<string, string>;
    return ["aria_call_julien", "aria_email_julien", "aria_call_secondary", "aria_email_secondary"].every((k) => typeof c[k] === "string" && c[k].length > 0) && !/fr[eé]d[eé]ric|mannis/i.test(c.aria_call_secondary + c.aria_email_secondary);
  });
  check("revelation : libelles accessibles des quatre lignes, trois langues, sans nom pour la seconde ligne", ariaOk);
  check("version imprimee : coordonnees seulement apres clic", /<PrintAdvisorContact/.test(fiche) && /useContactRevealed\(\)/.test(read("components/property/fiche/PrintAdvisorContact.tsx")));
  check("version imprimee : numeros RCS, TVA, AE retires", !/RCS Luxembourg|TVA : LU|AE N/.test(fiche));
  // HTML prerendu par le build : test-security.ts. Le controle lui-meme detecte bien chaque cas.
  check("controle HTML : detecte admin@, mailto:, tel:, numero", forbiddenHits('<a href="mailto:x">admin@mapagroup.org</a><a href="tel:+352691620127">+352 691 620 127</a>').length === 4 && forbiddenHits('<input type="tel" autocomplete="tel-national"> Stadtviertel: x').length === 0);
  check("controle HTML : admin@ permis sur les mentions legales, la politique RGPD et les CGV seulement, rien d'autre n'y est permis",
    ["/fr/legal/mentions-legales", ".next/server/app/de/legal/mentions-legales.html", ".next/server/app/en/legal/mentions-legales.segments/x.rsc", "/en/legal/rgpd", ".next/server/app/fr/legal/rgpd.html", "/de/legal/cgv", ".next/server/app/fr/legal/cgv.segments/x.rsc"].every((p) => coordonneesRefusees(p, "admin@mapagroup.org").length === 0 && coordonneesRefusees(p, '<a href="mailto:admin@mapagroup.org">+352 691 620 127 site@mapagroup.org').length === 3)
    && ["/fr", "/fr/legal/cgu", "/fr/legal/honoraires", "/fr/legal/intelligence-artificielle", ".next/server/app/fr/legal/cgu.html", "/fr/legal/rgpd-x", "/fr/cgv", "/fr/mentions-legales-x"].every((p) => coordonneesRefusees(p, "admin@mapagroup.org").length === 1));
  check("controle HTML : detecte le second numero et site@", forbiddenHits("+352 691 113 018").length === 1 && forbiddenHits("site@mapagroup.org").length === 1 && forbiddenHits("691.113.018 site@MAPAGROUP.org").length === 2);
});

// ===========================================================================
// N. Cartes depliables, accroches, visionneuse, Passkey, region
// ===========================================================================
partie("N. Cartes, visionneuse, Passkey, region", () => {
  // Region d'execution : arn1 (Stockholm), a cote de la base Supabase.
  const vj = JSON.parse(read("vercel.json")) as { regions?: string[] };
  check("region des fonctions : arn1 uniquement", JSON.stringify(vj.regions) === JSON.stringify(["arn1"]), JSON.stringify(vj.regions));
  // Cartes retournables : plus de hauteur fixe, hauteur mesuree.
  const flip = read("components/ui/HoverFlipCard.tsx");
  check("cartes : hauteur mesuree, jamais fixe", /ResizeObserver/.test(flip) && /minHeight/.test(flip) && !/height = "h-/.test(flip));
  for (const f of ["components/home/CoverageGrid.tsx", "components/home/MandatesGrid.tsx"]) {
    check(`${f} : hauteur minimale seulement`, /minHeight="min-h-/.test(read(f)) && !/\sheight="h-/.test(read(f)));
  }
  check("cartes : une colonne sous 640 px", /grid grid-cols-1 gap-3 sm:grid-cols-2/.test(read("components/home/CoverageGrid.tsx")));
  check("cartes : transition de hauteur symetrique", /\.flip-card \{[\s\S]*?transition: height 500ms/.test(read("app/globals.css")));
  // Accroches : jamais une virgule devant une majuscule.
  for (const l of ["fr", "en", "de"]) {
    const m = JSON.parse(read(`messages/${l}.json`)) as { method_coverage: { subtitle: string } };
    check(`accroche ${l} : trois phrases`, !/, \p{Lu}/u.test(m.method_coverage.subtitle) && (m.method_coverage.subtitle.match(/\./g) ?? []).length === 3, m.method_coverage.subtitle);
  }
  // Visionneuse.
  const lb = read("components/property/PropertyLightbox.tsx");
  check("visionneuse : glissement qui suit le doigt (embla)", /useEmblaCarousel\(/.test(lb) && /from "embla-carousel-react"/.test(lb));
  check("visionneuse : pincement sans changer de photo", /touches\.length > 1\) return false/.test(lb) && /isPageZoomed\(\)/.test(lb));
  check("visionneuse : touches Gauche, Droite, Echap", /"Escape"/.test(lb) && /"ArrowRight"/.test(lb) && /"ArrowLeft"/.test(lb));
  check("visionneuse : glisser vers le bas pour fermer", /CLOSE_DISTANCE/.test(lb) && /translateY/.test(lb));
  check("visionneuse : compteur et photos voisines prechargees", /gallery_counter/.test(lb) && /PRELOAD_RADIUS/.test(lb) && /loading="eager"/.test(lb));
  check("visionneuse : page derriere figee", /body\.style\.position = "fixed"/.test(lb) && /window\.scrollTo\(0, scrollY\)/.test(lb));
  check("visionneuse : branchee sur la galerie des fiches", /<PropertyLightbox/.test(read("components/property/PropertyGallery.tsx")));
  // Passkey : l'action de fin n'est plus detournee par le proxy.
  check("proxy : action serveur sur la page de connexion jamais redirigee", adminPageRedirect("/admin/login", "mfa_required", { serverAction: true }) === null && adminPageRedirect("/admin/login", "admin", { serverAction: true }) === null);
  check("proxy : navigation vers la connexion avec session toujours redirigee", adminPageRedirect("/admin/login", "mfa_required")?.path === "/admin/mfa" && adminPageRedirect("/admin/login", "admin")?.path === "/admin");
  check("proxy : action serveur hors pages publiques toujours protegee", adminPageRedirect("/admin/leads", "anonymous", { serverAction: true })?.path === "/admin/login" && adminPageRedirect("/admin/leads", "mfa_required", { serverAction: true })?.path === "/admin/mfa");
  check("proxy : detection de l'action serveur", /request\.method === "POST" && request\.headers\.has\("next-action"\)/.test(read("proxy.ts")));
  const pkc = read("components/admin/PasskeyClient.tsx");
  const startBody = pkc.slice(pkc.indexOf("const start = async"), pkc.indexOf("const label ="));
  check("Passkey : chaque appel du parcours a un delai maximal", /withTimeout\(passkeyLoginStartAction/.test(startBody) && /withTimeout\(askPasskey\(/.test(startBody) && /withTimeout\(passkeyLoginCompleteAction/.test(startBody));
  check("Passkey : aucune attente nue d'un appel du parcours", !/await (passkeyLogin\w+Action|askPasskey)\(/.test(startBody));
  check("Passkey : erreurs affichees et journalisees, mot de passe propose", (startBody.match(/catch \(e\)/g) ?? []).length >= 3 && /passkey_use_password/.test(pkc) && /console\.error/.test(pkc));
  check("Passkey : ceremonie annulee au delai depasse", /abort\.abort\(\)/.test(startBody));
  const pka = read("app/admin/passkey-actions.ts");
  check("Passkey : debut et reussite des etapes journalises", /reason: "turnstile:start"/.test(pka) && /turnstile:ok/.test(pka) && /reason: "complete:start"/.test(pka) && /complete:\$\{level\}/.test(pka));
  check("Passkey : etapes du navigateur acceptees seulement pendant une tentative", /if \(!\(await attemptIsOpen\(\)\)\) return/.test(pka) && /await hitLimit\(/.test(pka));
  check("Passkey : aal2 jamais fabrique, lu dans le jeton Supabase", /getAuthenticatorAssuranceLevel\(\)/.test(pka) && !/aal2:\s*true/.test(pka));
});

// ===========================================================================
// O. Inactivite : jamais a cause d'une session precedente
// ===========================================================================
partie("O. Inactivite et nouvelle session", () => {
  // Delai ramene a 30 minutes (etape 1, 7 dec. 2026).
  const TIMEOUT = 30 * 60_000;
  check("inactivite : delai de 30 minutes au plus, source unique (proxy et navigateur)", Number((read("lib/admin/security-config.ts").match(/ADMIN_IDLE_TIMEOUT_MINUTES = (\d+);/) ?? [])[1]) === 30 && /timeoutMs: ADMIN_IDLE_TIMEOUT_MINUTES \* 60_000/.test(read("proxy.ts")) && /ADMIN_IDLE_TIMEOUT_MINUTES \* 60_000/.test(read("components/admin/AdminIdleWatcher.tsx")));
  const at = (iso: string) => new Date(iso).getTime();
  const passkeyStart = at("2026-10-05T16:20:32.000Z");
  const claimsNew = { session_id: "session-nouvelle", amr: [{ method: "passkey", timestamp: Math.floor(passkeyStart / 1000) }] };
  const oldActivity = at("2026-10-05T16:20:20.365Z") - 5 * 3600_000; // ancienne activite vieille de cinq heures (au-dela du delai)
  const base = { timeoutMs: TIMEOUT, loginInProgress: false };
  // Sequence du journal du 5 octobre (id 7 a 14).
  // id 7 : ouverture de la page de connexion avec l'ANCIENNE session, inactive depuis 5 h : deconnexion legitime.
  const id7 = evaluateAdminIdle({ ...base, now: at("2026-10-05T16:20:20.365Z"), cookieValue: `session-ancienne:${oldActivity}`, sessionId: "session-ancienne", sessionStartMs: oldActivity - 3600_000 });
  check("journal id 7 : ancienne session inactive deconnectee", id7.action === "logout");
  check("heure d'ouverture lue dans le jeton", sessionStartFromClaims(claimsNew) === passkeyStart);
  // id 11 : action serveur du parcours Passkey avec la NOUVELLE session, l'ancien cookie toujours present (deux formats).
  for (const stale of [`session-ancienne:${oldActivity}`, String(oldActivity)]) {
    for (const loginInProgress of [true, false]) {
      const d = evaluateAdminIdle({ timeoutMs: TIMEOUT, loginInProgress, now: at("2026-10-05T16:20:32.570Z"), cookieValue: stale, sessionId: claimsNew.session_id, sessionStartMs: sessionStartFromClaims(claimsNew) });
      check(`journal id 11 : nouvelle session conservee (cookie ${stale.includes(":") ? "d'une autre session" : "ancien format"}, parcours ${loginInProgress ? "en cours" : "termine"})`, d.action === "keep" && parseActivityCookie(d.action === "keep" ? d.cookieValue ?? "" : "").sessionId === "session-nouvelle", JSON.stringify(d));
    }
  }
  // id 13 et 14 : fin de connexion puis ouverture de l'admin, toujours conservee.
  const id14 = evaluateAdminIdle({ ...base, now: at("2026-10-05T16:20:33.000Z"), cookieValue: `session-ancienne:${oldActivity}`, sessionId: "session-nouvelle", sessionStartMs: passkeyStart });
  check("journal id 13 et 14 : session Passkey jamais supprimee", id14.action === "keep");
  // La regle des 30 minutes reste appliquee a la session en cours.
  const lastNew = at("2026-10-05T16:20:33.000Z");
  check("29 minutes sans activite : session conservee", evaluateAdminIdle({ ...base, now: lastNew + 29 * 60_000, cookieValue: `session-nouvelle:${lastNew}`, sessionId: "session-nouvelle", sessionStartMs: passkeyStart }).action === "keep");
  check("31 minutes sans activite : deconnexion", evaluateAdminIdle({ ...base, now: lastNew + 31 * 60_000, cookieValue: `session-nouvelle:${lastNew}`, sessionId: "session-nouvelle", sessionStartMs: passkeyStart }).action === "logout");
  check("cookie expire sur une session ancienne : deconnexion", evaluateAdminIdle({ ...base, now: lastNew + 5 * 3600_000, cookieValue: undefined, sessionId: "session-nouvelle", sessionStartMs: passkeyStart }).action === "logout");
  check("parcours de connexion en cours : jamais de deconnexion", evaluateAdminIdle({ ...base, loginInProgress: true, now: lastNew + 6 * 3600_000, cookieValue: `session-nouvelle:${lastNew}`, sessionId: "session-nouvelle", sessionStartMs: passkeyStart }).action === "keep");
  // Audit C1 (28 dec. 2026) : la session inactive n'est jamais renouvelee, meme
  // pendant une connexion ; date future refusee ; cookies signes.
  const login = evaluateAdminIdle({ ...base, loginInProgress: true, now: lastNew + 6 * 3600_000, cookieValue: `session-nouvelle:${lastNew}`, sessionId: "session-nouvelle", sessionStartMs: passkeyStart });
  check("parcours de connexion : session deja inactive jamais renouvelee", login.action === "keep" && login.cookieValue === null);
  check("cookie date dans le futur : deconnexion", evaluateAdminIdle({ ...base, now: lastNew + 5 * 3600_000, cookieValue: `session-nouvelle:${lastNew + 9 * 3600_000}`, sessionId: "session-nouvelle", sessionStartMs: passkeyStart }).action === "logout");
  check("proxy et gardes : cookie d'activite signe, lu apres verification", /cookieValue: presence,/.test(read("proxy.ts")) && /presence = openSigned\("admin-presence"/.test(read("proxy.ts")) && /signValue\("admin-presence", idle\.cookieValue\)/.test(read("proxy.ts")) && /cookieValue: openSigned\("admin-presence"/.test(read("lib/admin/activity.ts")));
  check("Passkey : tentative signee, verifiee par le proxy et par l'action", /passkeyAttemptIsOpen\(/.test(read("proxy.ts")) && /signValue\("passkey-attempt"/.test(read("app/admin/passkey-actions.ts")) && /return passkeyAttemptIsOpen\(/.test(read("app/admin/passkey-actions.ts")));
  // Branchement reel.
  const px = read("proxy.ts");
  check("proxy : decision d'inactivite partagee et testee", /evaluateAdminIdle\(\{/.test(px) && /supabase\.auth\.getClaims\(\)/.test(px) && /sessionStartFromClaims\(claims\)/.test(px));
  check("proxy : parcours de connexion exempte (action publique, tentative Passkey)", /isServerAction && ADMIN_PUBLIC_PATHS\.has\(pathname\)/.test(px) && /PASSKEY_ATTEMPT_COOKIE/.test(px));
  check("proxy : cookie supprime sur son propre chemin", /res\.cookies\.delete\(\{ name: ADMIN_ACTIVITY_COOKIE, path: ADMIN_ACTIVITY_COOKIE_PATH \}\)/.test(px) && !/res\.cookies\.delete\(ADMIN_ACTIVITY_COOKIE\)/.test(px) &&
    // Pose et supprime avec la meme constante ; "/" pour que /api/admin le recoive (dec. 2026).
    /path: ADMIN_ACTIVITY_COOKIE_PATH,\s*maxAge: ADMIN_ACTIVITY_COOKIE_MAX_AGE_SECONDS/.test(px) && /path: ADMIN_ACTIVITY_COOKIE_PATH/.test(read("lib/admin/activity.ts")) && /ADMIN_ACTIVITY_COOKIE_PATH = "\/"/.test(read("lib/admin/security-config.ts")));
  check("gardes serveur : session abandonnee refusee hors du proxy", /adminSessionIsIdle\(supabase\)/.test(read("lib/admin/require-admin.ts")) && (read("lib/admin/sales-auth.ts").match(/adminSessionIsIdle\(supabase\)/g) ?? []).length === 2);
  check("proxy : deconnexion d'inactivite limitee a ce navigateur", /signOut\(\{ scope: "local" \}\)/.test(px));
  const aa = read("app/admin/auth-actions.ts");
  check("remise a zero : mot de passe, code, nouvel appareil", (aa.match(/resetAdminActivity\(supabase\)/g) ?? []).length >= 3);
  check("remise a zero : Passkey", /resetAdminActivity\(supabase\)/.test(read("app/admin/passkey-actions.ts")));
  check("remise a zero : lien e-mail (reinitialisation)", /resetAdminActivity\(supabase\)/.test(read("app/admin/auth/callback/route.ts")));
  // L'inactivite ne peut que deconnecter : jamais d'acces ni de niveau accorde.
  const idleSrc = read("lib/admin/idle.ts");
  check("inactivite : ne decide que deconnexion ou maintien, jamais aal", !/aal2|currentLevel|evaluateAdminAccess/.test(idleSrc.replace(/^\s*\/\/.*$/gm, "")) && !/from "@\/lib\/admin\/idle"/.test(read("lib/admin/admin-access.ts")));
});

// ===========================================================================
// P. Admin sur telephone (aucune largeur imposee au-dela de l'ecran)
// ===========================================================================
/** Selecteurs propres a la feuille de l'admin : test-security.ts les cherche dans les feuilles compilees. */
export const SELECTEURS_ADMIN = /\[data-admin-(sticky-save|shell|sidebar|main)\]/;
partie("P. Admin sur telephone", () => {
  // Largeur d'ecran la plus etroite visee (telephones courants). Une
  // largeur minimale ou fixe au-dela, sans prefixe d'ecran large (sm:,
  // md:, lg:, xl:, 2xl:), ferait defiler la page de l'admin a l'horizontale.
  const SCREEN_PX = 360;
  const toPx = (n: number, unit: string) => (unit === "rem" ? n * 16 : n);
  const adminFiles = [...walk("app/admin", (x) => /\.(tsx|ts)$/.test(x)), ...walk("components/admin", (x) => /\.(tsx|ts)$/.test(x))];
  const offenders: string[] = [];
  for (const f of adminFiles) {
    const src = read(f);
    for (const m of src.matchAll(/(^|[\s"'`])((?:[a-z0-9-]+:)*)(min-w|w)-\[(\d+(?:\.\d+)?)(px|rem)\]/g)) {
      const responsive = /(^|:)(sm|md|lg|xl|2xl):/.test(m[2]);
      if (!responsive && toPx(Number(m[4]), m[5]) > SCREEN_PX) offenders.push(`${f} : ${m[2]}${m[3]}-[${m[4]}${m[5]}]`);
    }
    for (const m of src.matchAll(/(^|[\s"'`])((?:[a-z0-9-]+:)*)grid-cols-\[([^\]]+)\]/g)) {
      const responsive = /(^|:)(sm|md|lg|xl|2xl):/.test(m[2]);
      const fixed = [...m[3].matchAll(/(\d+(?:\.\d+)?)(px|rem)/g)].reduce((a, x) => a + toPx(Number(x[1]), x[2]), 0);
      if (!responsive && fixed > SCREEN_PX) offenders.push(`${f} : grid-cols-[${m[3]}]`);
    }
    for (const m of src.matchAll(/\b(minWidth|width)\s*:\s*["']?(\d+)(px)?["']?/g)) {
      if (Number(m[2]) > SCREEN_PX && !/matchMedia|max-width/.test(src.slice(Math.max(0, m.index! - 40), m.index! + 40))) offenders.push(`${f} : ${m[1]} ${m[2]}`);
    }
  }
  check(`aucune page de l'admin n'impose une largeur superieure a ${SCREEN_PX} px (${adminFiles.length} fichiers)`, offenders.length === 0, offenders.slice(0, 10).join(" ; "));
  // Le controle lui-meme detecte une largeur imposee.
  const probe = 'className="min-w-[480px]" className="md:min-w-[900px]" className="grid-cols-[260px_1fr]"';
  const probeHits = [...probe.matchAll(/(^|[\s"'`])((?:[a-z0-9-]+:)*)(min-w|w)-\[(\d+)(px)\]/g)].filter((m) => !/(sm|md|lg|xl|2xl):/.test(m[2]) && Number(m[4]) > SCREEN_PX).length;
  check("controle des largeurs : detecte min-w-[480px], ignore md:", probeHits === 1);

  // Coque mobile.
  const layout = read("app/admin/layout.tsx");
  check("coque : barre laterale masquee sous 768 px, grille seulement en md", /<div className="hidden md:block">\s*<AdminSidebar \/>/.test(layout) && /md:grid md:grid-cols-\[260px_1fr\]/.test(layout));
  check("coque : en-tete compact, barre au pouce, cartes de tableaux", /<AdminMobileHeader \/>/.test(layout) && /<AdminMobileNav \/>/.test(layout) && /<AdminTableCards \/>/.test(layout));
  // 27/12 : menu en six espaces (components/admin/admin-menu.ts), meme menu
  // dans la barre laterale et dans le tiroir du telephone.
  const nav = read("components/admin/admin-menu.ts");
  check("barre du bas : Ma journee, Leads, Biens, Activite commerciale", /MENU_POUCE[^=]*= \[\s*\{ id: "auj\.journee", thumb: "thumb_dashboard" \},\s*\{ id: "clients\.leads", thumb: "thumb_leads" \},\s*\{ id: "biens\.liste", thumb: "thumb_properties" \},\s*\{ id: "pilot\.activite", thumb: "thumb_activity" \},/.test(nav));
  const mnav = read("components/admin/AdminMobileNav.tsx");
  check("menu complet : tiroir du telephone avec le meme menu que l'ordinateur (six espaces, compte et securite)", /<AdminMenu focusRecherche=\{focusRecherche\} \/>/.test(mnav) && /<AdminMenu \/>/.test(read("components/admin/AdminSidebar.tsx")) && /useAdminNav\(\)/.test(mnav) && /id: "auj"/.test(nav) && /id: "pilot"/.test(nav) && /MENU_COMPTE/.test(nav));
  check("barre du bas : zones de 64 px et marge de la barre d'accueil", /min-h-16/.test(mnav) && /env\(safe-area-inset-bottom\)/.test(mnav));
  // Regles generales (feuille propre a l'admin).
  const css = read("app/admin/admin-mobile.css");
  check("feuille mobile : chargee seulement par l'admin", /import "\.\/admin-mobile\.css";/.test(layout) && ![...walk("app/[locale]", (x) => /\.(tsx|ts|css)$/.test(x)), ...walk("components", (x) => /\.(tsx|ts)$/.test(x) && !x.startsWith("components/admin/"))].some((f) => /admin-mobile\.css/.test(read(f))));
  check("feuille mobile : limitee a body[data-admin] sous 768 px", /@media \(max-width: 767\.98px\)/.test(css) && !/^\s*[^@\s/*}][^{]*\{/m.test(css.replace(/body\[data-admin\][^{]*\{[^}]*\}/g, "").replace(/html:has\(> body\[data-admin\]\)[^{]*\{[^}]*\}/g, "").replace(/@media[^{]*\{/g, "").replace(/\/\*[\s\S]*?\*\//g, "")) && /<body data-admin/.test(layout));
  check("feuille mobile : pas de defilement horizontal", /overflow-x: clip/.test(css));
  check("feuille mobile : champs a 16 px, cibles de 44 px, texte utile a 14 px minimum", /:is\(input, select, textarea\) \{\s*font-size: 16px !important;/.test(css) && /min-height: 44px;/.test(css) && /\.text-\\\[10px\\\][^{]*\{\s*font-size: 14px !important;/.test(css));
  check("feuille mobile : tableaux en cartes, aucune colonne coupee", /table\[data-cards\] td\[data-label\]::before/.test(css) && /white-space: normal !important;/.test(css));
  // Leads : actions rapides.
  const lt = read("components/admin/LeadsTable.tsx");
  check("leads : carte avec appel, e-mail, statut et note", /function LeadCard/.test(lt) && /href=\{telHref\}/.test(lt) && /mailto:\$\{lead\.email\}/.test(lt) && /updateWorkflowStatus\(lead\.id, next\)/.test(lt) && /addAdminNote\(lead\.id, note\)/.test(lt));
  check("leads : filtres et tri dans un panneau", /<AdminFilterPanel/.test(lt) && /\{sortControl\}/.test(lt));
  // Fiche d'un bien.
  const pef = read("components/admin/PropertyEditForm.tsx");
  check("fiche d'un bien : sections repliables, enregistrement toujours accessible", /<details open data-admin-section/.test(pef) && /data-admin-sticky-save/.test(pef) && /\[data-admin-sticky-save\] \{\s*position: sticky;/.test(css));
  const pm = read("components/admin/PhotoManager.tsx");
  check("photos : appareil photo ou galerie", /capture="environment"/.test(pm) && /t\("photo_gallery"\)/.test(pm));
  check("photos : reordonnancement au doigt, confirmation avant suppression", /onPointerDown=\{onHandlePointerDown\(idx\)\}/.test(pm) && /setPointerCapture/.test(pm) && /confirm\(t\("confirm_delete_photo"\)\)/.test(pm));
  // Graphiques : trace telephone a 340 unites, texte 14.
  check("graphiques : trace telephone lisible, sans largeur minimale", /const MOBILE: Layout = \{ W: 340, H: 0, padL: 44, padB: 36, font: 14/.test(read("components/admin/analytics/LineChart.tsx")) && !/min-w-\[480px\]/.test(read("components/admin/analytics/LineChart.tsx")));
  // Connexion : code a 6 chiffres.
  check("code a 6 chiffres : remplissage automatique de l'iPhone", /autoComplete="one-time-code"/.test(read("components/admin/MfaPanel.tsx")) && /inputMode="numeric"/.test(read("components/admin/MfaPanel.tsx")));
  // Ecran d'accueil : manifeste sans donnees, jamais indexe, aucun cache hors ligne.
  const mf = read("app/admin/manifest.webmanifest/route.ts");
  check("ecran d'accueil : manifeste de l'admin, perimetre /admin, non indexe", /scope: "\/admin"/.test(mf) && /"x-robots-tag": "noindex, nofollow, noarchive"/.test(mf) && /manifest: "\/admin\/manifest\.webmanifest"/.test(layout) && /appleWebApp: \{ capable: true/.test(layout));
  const sw = [...walk("app", (x) => /\.(tsx|ts|js)$/.test(x)), ...walk("components", (x) => /\.(tsx|ts|js)$/.test(x)), ...walk("public", (x) => /\.js$/.test(x))].filter((f) => /serviceWorker\.register|navigator\.serviceWorker/.test(read(f)));
  // 25 dec. 2026 : un seul service worker, celui des notifications de l'admin ;
  // il n'intercepte aucune requete et n'enregistre rien sur l'appareil.
  const swCode = read("app/admin/sw.js/route.ts");
  check("ecran d'accueil : service worker de l'admin seulement, rien en cache hors ligne", sw.every((f) => f === "app/admin/alertes-securite/_components/Notifications.tsx") && !/"fetch"|\bcaches\b|indexedDB|importScripts/.test(swCode), sw.join(", "));
  // Site public inchange : aucune page publique prerendue ne charge la
  // feuille mobile de l'admin.
  // (pages compilees : test-security.ts, qui reconnait la feuille a ces selecteurs).
  check("feuille mobile : reconnaissable a ses selecteurs, jamais dans la feuille publique", SELECTEURS_ADMIN.test(css) && !SELECTEURS_ADMIN.test(read("app/globals.css")));
  check("ecran d'accueil : manifeste hors du proxy, sans donnee", /\.\*\\\\\.\.\*/.test(read("proxy.ts")) && !/supabase|from\(/.test(mf));

  // ---------- Seconde passe telephone (oct. 2026) ----------
  // 1. Largeurs : cartes de statistiques et barres.
  const gridOffenders: string[] = [];
  const barOffenders: string[] = [];
  for (const f of adminFiles) {
    const src = read(f);
    // Grille sans nombre de colonnes de base mais avec colonnes sur ecran
    // large : piste "auto" dimensionnee sur le plus long texte non coupe.
    for (const m of src.matchAll(/className=\{?[`"]([^`"]*)[`"]/g)) {
      const toks = m[1].split(/\s+/);
      if (!toks.includes("grid")) continue;
      const base = toks.some((x) => /^grid-cols-/.test(x));
      const wide = toks.some((x) => /^(sm|md|lg|xl|2xl):grid-cols-/.test(x));
      if (wide && !base) gridOffenders.push(`${f} : ${m[1].slice(0, 60)}`);
    }
    // Grille de cartes de statistiques : 1 ou 2 colonnes sur telephone.
    for (const m of src.matchAll(/className="([^"]*\bgrid\b[^"]*)"[^>]*>\s*<Stat\b/g)) {
      const base = m[1].split(/\s+/).find((x) => /^grid-cols-\d+$/.test(x));
      if (!base || Number(base.split("-")[2]) > 2) gridOffenders.push(`${f} : statistiques "${m[1]}"`);
    }
    // Barres : largeur toujours en pourcentage, jamais en pixels.
    for (const m of src.matchAll(/style=\{\{[^\n]*?\bwidth:\s*([^\n]*?)\s*(?:,|\}\})/g)) {
      if (!/%/.test(m[1])) barOffenders.push(`${f} : width ${m[1].trim()}`);
    }
  }
  check("statistiques et listes : aucune grille a piste automatique, cartes de statistiques sur 2 colonnes au plus", gridOffenders.length === 0, gridOffenders.slice(0, 8).join(" ; "));
  check("barres : largeur en pourcentage uniquement", barOffenders.length === 0, barOffenders.slice(0, 8).join(" ; "));
  const ui = read("components/admin/pilotage/ui.tsx");
  const tl = read("components/admin/analytics/TopList.tsx");
  check("cartes de statistiques, cartes et barres : largeur minimale nulle (texte coupe, jamais la page)",
    /min-w-0 rounded-2xl border bg-bg-soft/.test(ui) && /<article className="min-w-0/.test(ui) && /data-admin-bars/.test(tl) && /min-w-0 break-words/.test(tl) && !/truncate/.test(tl) &&
    /body\[data-admin\] main \.grid > \* \{\s*min-width: 0;/.test(css));
  // Le controle detecte une grille fautive.
  const gridProbe = 'className="grid gap-4 lg:grid-cols-2" className="grid grid-cols-1 gap-4 lg:grid-cols-2"';
  const gridProbeHits = [...gridProbe.matchAll(/className="([^"]*)"/g)].filter((m) => { const k = m[1].split(" "); return k.includes("grid") && k.some((x) => /^lg:grid-cols-/.test(x)) && !k.some((x) => /^grid-cols-/.test(x)); }).length;
  check("controle des grilles : detecte une piste automatique", gridProbeHits === 1);

  // 2. Journal de securite compact.
  const jAt = (h: number) => new Date(Date.UTC(2026, 9, 6, h, 0, 0)).toISOString();
  const jEntries = [
    { at: jAt(9), source: "auth" as const, event: "mfa", actor: "exemple120@domaine-test.lu", success: true, detail: null, ip: null },
    { at: jAt(8), source: "auth" as const, event: "login", actor: "exemple120@domaine-test.lu", success: true, detail: null, ip: null },
    { at: jAt(7), source: "auth" as const, event: "passkey_login", actor: "exemple120@domaine-test.lu", success: true, detail: null, ip: null },
    { at: jAt(6), source: "auth" as const, event: "login", actor: "exemple121@domaine-test.lu", success: false, detail: "bad", ip: null },
    { at: jAt(5), source: "admin" as const, event: "property_deleted", actor: "exemple120@domaine-test.lu", success: true, detail: null, ip: null },
    { at: jAt(4), source: "admin" as const, event: "property_created", actor: "exemple120@domaine-test.lu", success: true, detail: null, ip: null },
  ];
  const essential = journalLines(jEntries, { type: "all", result: "all", view: "essential" });
  const grouped = essential.filter((l) => l.kind === "sign_ins");
  check("journal : connexions reussies regroupees en une ligne par jour (2 connexions abouties)", grouped.length === 1 && grouped[0].kind === "sign_ins" && grouped[0].count === 2);
  check("journal : par defaut, echecs et evenements sensibles seulement", essential.length === 3 && essential.some((l) => l.kind === "event" && l.entry.event === "property_deleted") && !essential.some((l) => l.kind === "event" && l.entry.event === "property_created"));
  check("journal : filtres type et resultat", journalLines(jEntries, { type: "auth", result: "failed", view: "essential" }).length === 1 && journalLines(jEntries, { type: "admin", result: "all", view: "all" }).length === 2);
  check("journal : pages de 20", paginate(Array.from({ length: 45 }, (_, i) => i), 3).items.length === 5 && paginate(Array.from({ length: 45 }, (_, i) => i), 9).page === 3 && paginate([], 1).pages === 1);
  check("journal : compte abrege", abbreviateAccount("exemple122@domaine-test.lu") === "exe…@domaine-test.lu" && abbreviateAccount(null) === "");
  const sum = journalSummary(jEntries, 7, new Date(jAt(12)).getTime());
  check("journal : resume 7 jours", sum.signIns === 2 && sum.failures === 1 && sum.sensitive === 1);
  check("journal : parametres invalides ignores", JSON.stringify(parseJournalParams({ type: "x", result: "ok", vue: "tout", page: "2" })) === JSON.stringify({ type: "all", result: "ok", view: "all", page: 2 }));
  const jp = read("app/admin/journal/page.tsx");
  check("journal : vue telephone compacte, tableau inchange sur ordinateur", /md:hidden" data-admin-journal-mobile/.test(jp) && /<div className="hidden space-y-12 md:block">/.test(jp) && /data-admin-chips/.test(jp));

  // 3. Un seul titre par page sur telephone.
  const mh = read("components/admin/AdminMobileNav.tsx");
  check("titre unique : l'en-tete reprend le h1, masque dans la page avec son surtitre", /main\[data-admin-main\] h1/.test(mh) && /MutationObserver/.test(mh) &&
    /main\[data-admin-main\] h1 \{\s*position: absolute;/.test(css) && /:is\(p, div\):has\(\+ h1\) \{\s*display: none;/.test(css) && /h1 \+ p \{[^}]*display: block;/.test(css) && !/line-clamp/.test(css));

  // 4. Filtres sur une ligne, tri dans le panneau.
  const chipPages = ["app/admin/mandats/page.tsx", "app/admin/liste-attente/page.tsx", "app/admin/leads/page.tsx", "app/admin/properties/page.tsx", "app/admin/ventes-realisees/page.tsx", "app/admin/arcova/page.tsx", "app/admin/offmarket/requests/page.tsx"];
  const noChips = chipPages.filter((f) => !/data-admin-chips/.test(read(f)));
  check("filtres de statut et de type : ligne defilante (Mandats, Liste d'attente, Leads, Biens, Ventes, ARCOVA, Off-Market)", noChips.length === 0 && /AdminFilterPanel/.test(read("components/admin/OffmarketListFilters.tsx")), noChips.join(", "));
  check("filtres : ligne defilante avec marges internes de 16 px", /\[data-admin-chips\] \{\s*flex-wrap: nowrap !important;\s*overflow-x: auto;\s*margin-inline: -16px;\s*padding: 2px 16px 6px;/.test(css));
  const sortPages = ["app/admin/mandats/page.tsx", "app/admin/liste-attente/page.tsx", "app/admin/estimations/page.tsx"];
  const sortOut = sortPages.filter((f) => !/<AdminMobileFilterPanel>/.test(read(f)));
  check("tri : dans le panneau Filtres et tri sur telephone (Mandats, Liste d'attente, Estimations, Leads)", sortOut.length === 0 && /\{sortControl\}/.test(read("components/admin/LeadsTable.tsx")) &&
    /hidden items-center gap-2 rounded-full md:inline-flex/.test(read("app/admin/mandats/page.tsx")) && /<div className="hidden md:block">\s*<DateSortToggle basePath="\/admin\/estimations"/.test(read("app/admin/estimations/page.tsx")), sortOut.join(", "));

  // 5. Cartes compactes et vrais interrupteurs.
  const swSrc = read("components/admin/AdminSwitch.tsx");
  check("interrupteurs : role switch, piste et curseur distincts, zone de 44 px sur le bouton exterieur", /role="switch"/.test(swSrc) && /aria-checked=\{checked\}/.test(swSrc) && /data-track/.test(swSrc) && /data-thumb/.test(swSrc) &&
    /\[data-admin-switch\] \{\s*min-height: 44px;\s*min-width: 44px;/.test(css) && /\[data-admin-switch\] \[data-track\] \{\s*width: 52px;\s*height: 32px;/.test(css));
  const oldSwitch = adminFiles.filter((f) => f !== "components/admin/AdminSwitch.tsx" && /<button[^>]*className=\{?`[^`]*relative inline-flex h-6 w-10/.test(read(f)));
  check("interrupteurs : plus de bouton dessine deforme par les 44 px", oldSwitch.length === 0, oldSwitch.join(", "));
  const lc = read("components/admin/AdminListCard.tsx");
  const cardLists = { Biens: "components/admin/PropertiesTable.tsx", Documents: "components/admin/DocumentsManager.tsx", Blog: "app/admin/blog/page.tsx", Avis: "app/admin/reviews/page.tsx" };
  const noCard = Object.entries(cardLists).filter(([, f]) => !/AdminListCard|card: \{/.test(read(f))).map(([k]) => k);
  check("listes : cartes compactes (vignette, titre, une ligne, actions qui passent a la ligne sur carte etroite) sur Biens, Blog, Documents, Avis", noCard.length === 0 && /size-16 shrink-0/.test(lc) && /data-admin-card-actions/.test(lc) &&
    /<ul className="space-y-3 md:hidden" data-admin-list-cards>/.test(read("components/admin/SimpleTable.tsx")) && /\[data-admin-card-actions\] > div:first-child \{\s*flex-wrap: wrap !important;/.test(css), noCard.join(", "));

  // 6. Images du blog.
  const bf = read("components/admin/BlogPostForm.tsx");
  const ba = read("app/admin/blog/actions.ts");
  check("blog : apercu de la couverture, appareil photo ou galerie, adresse web en option", /data-admin-blog-cover/.test(bf) && /capture="environment"/.test(bf) && /onError=\{\(\) => setCoverBroken\(true\)\}/.test(bf) && /name="cover_image"/.test(bf));
  check("blog : envoi d'image garde aal2, bucket blog-covers, image reconvertie", /export async function uploadBlogImage[\s\S]{0,120}const admin = await requireAdmin\(\);\s*if \(!admin\.ok\) return/.test(ba) && /COVER_BUCKET = "blog-covers"/.test(ba) && /processUploadedImage/.test(ba));
  check("blog : couverture affichable (https ou chemin du site), hote non optimise charge directement",
    displayableImageSrc("assets/x.jpg") === null && displayableImageSrc("http://a/b.jpg") === null && displayableImageSrc("https://a/b.jpg") === "https://a/b.jpg" &&
    isOptimizedImageSrc("https://dutfkblygfvhhwpzxmfz.supabase.co/storage/v1/object/public/blog-covers/a.webp") && !isOptimizedImageSrc("https://example.com/a.jpg") &&
    ["app/[locale]/blog/page.tsx", "components/blog/BookletReader.tsx", "components/home/BlogTeaser.tsx"].every((f) => /<CoverImage/.test(read(f))) &&
    /useState\(!isOptimizedImageSrc\(src\)\)/.test(read("components/blog/CoverImage.tsx")) && /unoptimized=\{direct\}/.test(read("components/blog/CoverImage.tsx")));
  const cleaned = sanitizeArticleForTest('<img data-src="https://a/b.jpg" src="data:image/gif;base64,R0"><img src="assets/c.jpg"><script>x</script>');
  check("blog : image du texte a chargement differe recuperee, image relative retiree, script retire", /src="https:\/\/a\/b\.jpg"/.test(cleaned) && !/assets\/c/.test(cleaned) && !/script/.test(cleaned));
  const sqlRead = read("supabase/manual/execution/11_blog_images_lecture.sql").replace(/--.*$/gm, "");
  check("blog : fichier SQL de diagnostic en lecture seule", /storage\.objects/.test(sqlRead) && !/\b(INSERT|UPDATE|DELETE|ALTER|DROP|CREATE|TRUNCATE|GRANT|REVOKE)\b/i.test(sqlRead));

  // 7. Editeur visuel et nettoyage.
  check("blog : editeur visuel (tiptap deja installe), plus de saisie HTML brute par defaut", /<BlogBodyEditor/.test(bf) && !/name=\{`content_\$\{lang\}`\}/.test(bf) && /from "@tiptap\/react"/.test(read("components/admin/BlogBodyEditor.tsx")));
  check("blog : texte nettoye cote serveur a l'enregistrement", /content_fr: cleanBody\(formData\.get\("content_fr"\)\)/.test(ba) && /sanitizeArticleHtml\(String\(v \?\? ""\)\)/.test(ba));
  const sqlDash = read("supabase/manual/execution/12_blog_tirets.sql");
  check("blog : fichier SQL des tirets rejouable, sauvegarde prealable, tableau final, aucun tiret ecrit",
    /IF to_regclass\('public\.blog_posts_sauvegarde_tirets_20261006'\) IS NULL/.test(sqlDash) && /CREATE TABLE public\.blog_posts_sauvegarde_tirets_20261006 AS TABLE public\.blog_posts/.test(sqlDash) &&
    /chr\(8212\)/.test(sqlDash) && /chr\(8211\)/.test(sqlDash) && !/[\u2013\u2014]/.test(sqlDash) && /FROM tirets_resultat/.test(sqlDash.slice(sqlDash.lastIndexOf("COMMIT;"))));

  // 8. Barre du bas et textes d'aide.
  const thumbOk = (["fr", "en", "de"] as const).every((l) => {
    const n = JSON.parse(read(`messages/${l}.json`)).admin_nav;
    return ["thumb_dashboard", "thumb_leads", "thumb_properties", "thumb_activity", "thumb_menu"].every((k) => typeof n[k] === "string" && n[k].length <= 10);
  });
  const fr = JSON.parse(read("messages/fr.json")).admin_nav;
  check("barre du bas : Accueil, Leads, Biens, Activite, Menu (trois langues, une ligne)", thumbOk && fr.thumb_dashboard === "Accueil" && fr.thumb_activity === "Activité" && /\{t\(thumb\)\}/.test(mnav) && !/line-clamp|truncate/.test(mnav));
  const clickTexts = (["fr", "en", "de"] as const).flatMap((l) => {
    const all = JSON.parse(read(`messages/${l}.json`));
    const out: string[] = [];
    const walkMsg = (o: unknown, p: string) => {
      if (typeof o === "string") { if (/\b(cliqu|clic\b|click|klick)/i.test(o) && !/col_clicks|admin_controle\.(clicks_chart|totals)$/.test(p)) out.push(`${l}:${p}`); return; }
      if (o && typeof o === "object") for (const [k, v] of Object.entries(o)) walkMsg(v, p ? `${p}.${k}` : k);
    };
    for (const [ns, v] of Object.entries(all)) if (ns.startsWith("admin_")) walkMsg(v, ns);
    return out;
  });
  check("textes d'aide de l'admin : aucun \"cliquez\" (geste tactile)", clickTexts.length === 0, clickTexts.join(", "));

  // Julien Brebion, seul agent et seul contact (oct. 2026). Le nom de
  // Frederic Mannis ne reste que dans les textes juridiques (lib/legal/ :
  // gerant de la societe, referent RGPD), en attente de decision de Julien.
  const nameRe = /fr[eé]d[eé]ric|mannis/i;
  const codeFiles = [...walk("app", (x) => /\.(tsx?|css)$/.test(x)), ...walk("components", (x) => /\.(tsx?)$/.test(x)), ...walk("lib", (x) => /\.tsx?$/.test(x) && !x.startsWith("lib/legal/"))];
  // Contact complet (dec. 2026, demande de Julien) : seule exception, la
  // liste fermee des personnes de MAPA (charge du contact, auteur d'une
  // validation) : le code "frederic_mannis" dans lib/crm/fiche.ts et son
  // libelle admin_contact_complet.listes.personnes. Nulle part ailleurs.
  const sansListeMapa = (f: string, src: string) => (f === "lib/crm/fiche.ts" ? src.replace(/^export const PERSONNES_MAPA = liste\(\["julien_brebion", "frederic_mannis"\]\);$/m, "") : src);
  const nameInCode = codeFiles.filter((f) => nameRe.test(sansListeMapa(f, read(f).replace(/^\s*\/\/.*$/gm, ""))));
  check("Frederic : absent du code de l'admin et du site (hors textes juridiques)", nameInCode.length === 0, nameInCode.join(", "));
  const nameInMessages = (["fr", "en", "de"] as const).filter((l) => {
    const m = JSON.parse(read(`messages/${l}.json`));
    if (m.admin_contact_complet?.listes?.personnes) delete m.admin_contact_complet.listes.personnes.frederic_mannis;
    return nameRe.test(JSON.stringify(m));
  });
  check("Frederic : absent des libelles (trois langues)", nameInMessages.length === 0, nameInMessages.join(", "));
  check("ventes : Julien seul agent propose et accepte", /ALLOWED_AGENTS = new Set\(\["julien"\]\)/.test(read("lib/admin/sales-auth.ts")) && /type Agent = "julien";/.test(read("app/admin/ventes-realisees/SaleForm.tsx")) && /KNOWN_AGENTS = \["julien"\]/.test(read("app/admin/ventes-realisees/page.tsx")));
  check("contact : seul le contact de Julien peut etre revele", !/MAPA_PHONE_FREDERIC|"frederic"/.test(read("app/api/contact-reveal/route.ts")));
  const sqlAgent = read("supabase/manual/execution/13_ventes_agent_julien.sql");
  // Avis clients (oct. 2026) : uniquement les colonnes reelles de
  // public.reviews, relevees en base par Julien.
  const REVIEWS_IN_DB = ["id", "name", "rating", "review_date", "comment", "comment_en", "comment_de", "source_lang", "source", "is_published", "apimo_id_link", "created_at"];
  check("avis : liste des colonnes identique a la base", JSON.stringify([...REVIEW_COLUMNS].sort()) === JSON.stringify([...REVIEWS_IN_DB].sort()));
  const reviewWrites = (["fr", "en", "de"] as const).flatMap((lang) => [
    buildReviewWrite({ name: "A", rating: "5", review_date: "2026-10-06", lang, text: "Tres bien", carousel: true }),
    buildReviewWrite({ name: "A", rating: "4", review_date: "2026-10-06", lang, text: "Tres bien", carousel: false, previous_lang: lang === "fr" ? "en" : "fr" }),
  ]);
  const badCols = reviewWrites.flatMap((w) => (w.ok ? Object.keys(w.data) : ["(saisie refusee)"])).filter((k) => !REVIEWS_IN_DB.includes(k));
  check("avis : le formulaire n'ecrit que dans les colonnes de la table", badCols.length === 0, [...new Set(badCols)].join(", "));
  const wEn = buildReviewWrite({ name: "A", rating: "5", review_date: "2026-10-06", lang: "en", text: "Great", carousel: false, previous_lang: "fr" });
  check("avis : texte dans la colonne de la langue, langue dans source_lang, carrousel dans is_published",
    wEn.ok && wEn.data.comment_en === "Great" && wEn.data.source_lang === "en" && wEn.data.is_published === false && wEn.data.comment === null && !("lang" in wEn.data));
  check("avis : saisies invalides refusees avec un motif", ["0", "6", "x"].every((r) => { const w = buildReviewWrite({ name: "A", rating: r, review_date: "2026-10-06", lang: "fr", text: "t", carousel: true }); return !w.ok && w.error === "err_rating"; }) &&
    !buildReviewWrite({ name: "A", rating: "5", review_date: "2026-10-06", lang: "it", text: "t", carousel: true }).ok);
  const ra = read("app/admin/reviews/actions.ts");
  const extraKeys = [...ra.matchAll(/\.(?:insert|update)\(\{\s*\.\.\.built\.data,?\s*([^}]*)\}/g)].flatMap((m) => [...m[1].matchAll(/([a-z_]+)\s*:/g)].map((x) => x[1])).filter((k) => !REVIEWS_IN_DB.includes(k));
  check("avis : actions sans colonne ajoutee hors de la table, plus d'ancien envoi \"lang\"", extraKeys.length === 0 && !/buildReviewPayload|\blang:\s*String/.test(ra) && /buildReviewWrite\(readForm\(formData\)\)/.test(ra), extraKeys.join(", "));
  const reviewReadFiles = ["lib/data.ts", "app/admin/reviews/page.tsx", "app/admin/reviews/[id]/edit/page.tsx"];
  const badRead = reviewReadFiles.flatMap((f) => [...read(f).matchAll(/from\("reviews"\)\s*\.select\("([^"]*)"\)/g)].flatMap((m) => m[1] === "*" ? [`${f} : *`] : m[1].split(",").map((c) => c.trim()).filter((c) => !REVIEWS_IN_DB.includes(c)).map((c) => `${f} : ${c}`)));
  check("avis : lectures limitees aux colonnes de la table", badRead.length === 0, badRead.join(", "));
  const rf = read("components/admin/ReviewForm.tsx");
  const formNames = [...rf.matchAll(/\bname="([a-z_]+)"/g)].map((m) => m[1]);
  check("avis : champs du formulaire connus de l'action", formNames.length > 0 && formNames.every((n) => ["name", "rating", "review_date", "lang", "text", "carousel", "previous_lang"].includes(n)), formNames.join(", "));
  check("avis : texte public dans la langue de la page, sinon l'original", reviewTextFor({ id: 1, name: "A", rating: 5, review_date: null, comment: null, comment_en: "Great", comment_de: null, source_lang: "en", is_published: true }, "fr") === "Great" &&
    reviewTextFor({ id: 1, name: "A", rating: 5, review_date: null, comment: "Bien", comment_en: "Good", comment_de: null, source_lang: "fr", is_published: true }, "en") === "Good" && /reviewTextFor\(r, locale\)/.test(read("components/home/ReviewsCarousel.tsx")));
  check("erreurs de base : motif clair (colonne inconnue, regle d'acces, valeur manquante)", dbErrorReason({ code: "PGRST204", message: "Could not find the 'lang' column of 'reviews' in the schema cache" }).value === "lang" &&
    dbErrorReason({ code: "42501", message: "new row violates row-level security policy" }).key === "db_forbidden" && dbErrorReason({ code: "23502", message: 'null value in column "id" violates not-null constraint' }).value === "id");
  // Partie 2 (oct. 2026) : motifs d'erreur explicites dans tout l'admin.
  const serverActionFiles = [...walk("app/admin", (x) => /\.ts$/.test(x)), ...walk("lib/admin", (x) => /\.ts$/.test(x))].filter((f) => usageUseServer(read(f)) === "fichier");
  check("fichiers d'actions de l'admin trouves", serverActionFiles.length >= MINIMUMS.actionsAdmin, `${serverActionFiles.length} trouves`);
  const rawThrows = serverActionFiles.filter((f) => /throw new Error\(/.test(read(f)));
  check("actions de l'admin : plus aucune exception brute (texte masque par Next.js en production)", rawThrows.length === 0, rawThrows.join(", "));
  const resultFiles = ["app/admin/leads/actions.ts", "app/admin/mandats/actions.ts", "app/admin/liste-attente/actions.ts", "app/admin/arcova/actions.ts", "app/admin/offmarket/actions.ts", "app/admin/documents/actions.ts", "app/admin/properties/actions.ts"];
  const voidActions = resultFiles.flatMap((f) => [...read(f).matchAll(/export async function (\w+)\([^)]*\)\s*(?::\s*Promise<([^>]+)>)?\s*\{/g)].filter((m) => !m[2] || m[2] === "void").map((m) => `${f} ${m[1]}`));
  check("actions de l'admin : chaque action exportee renvoie un resultat { ok, error }", voidActions.length === 0, voidActions.join(", "));
  const notices = JSON.parse(read("messages/fr.json")).admin_notices as Record<string, string>;
  check("motifs communs : session, reseau, inattendu, HTTP, colonne, regle d'acces", ["err_session", "err_network", "err_unexpected", "err_http", "db_unknown_column", "db_forbidden", "db_missing_value", "db_other"].every((k) => typeof notices[k] === "string"));
  const removedKeys = ["error_save", "error_generic", "export_error", "quick_error", "upload_error", "api_save_failed", "refresh_error", "err_code_save_failed", "errors.saveFailed"];
  const adminCode = [...walk("app/admin", (x) => /\.tsx?$/.test(x)), ...walk("components/admin", (x) => /\.tsx?$/.test(x)), ...walk("app/api/admin", (x) => /\.ts$/.test(x))].map((f) => [f, read(f)] as const);
  const stillUsed = removedKeys.flatMap((k) => adminCode.filter(([, src]) => new RegExp(`["'\`.]${k}["'\`]`).test(src)).map(([f]) => `${f}:${k}`));
  check("libelles vagues retires et plus utilises", stillUsed.length === 0, stillUsed.join(", "));
  const vague = (["fr", "en", "de"] as const).flatMap((l) => {
    const all = JSON.parse(read(`messages/${l}.json`)) as Record<string, unknown>;
    const out: string[] = [];
    const w = (o: unknown, p: string) => {
      if (typeof o === "string") {
        if (/(a échoué|failed|fehlgeschlagen)\.?\s*(réessayez|veuillez réessayer|try again|versuchen sie es)/i.test(o) && !/\{/.test(o)) out.push(`${l}:${p}`);
        return;
      }
      if (o && typeof o === "object") for (const [k, v] of Object.entries(o)) w(v, `${p}.${k}`);
    };
    for (const [ns, v] of Object.entries(all)) if (ns.startsWith("admin_")) w(v, ns);
    return out;
  });
  check("admin : aucun message \"a echoue, reessayez\" sans motif (trois langues)", vague.length === 0, vague.slice(0, 6).join(", "));
  // Partie 3 (oct. 2026) : qualite des annonces.
  const lq = read("lib/pilotage/listing-quality.ts");
  check("qualite : couverture = premiere photo du site (publicCoverUrl), plus de rang 0 exige", /if \(!publicCoverUrl\(r\.property_images\)\) issues\.push\("no_cover"\)/.test(lq) && !/sort \?\? 0\) === 0/.test(lq) &&
    /const cover = publicCoverUrl\(/.test(read("app/admin/properties/page.tsx")) && (read("lib/data.ts").match(/publicCoverUrl\(row\.property_images\)/g) ?? []).length === 3);
  // Etape 0 (dec. 2026) : bouton Mistral retire ; traduction par Claude
  // (lib/claude/translate-listing.ts, lib/claude/translate-fields.ts).
  const tr = read("app/admin/properties/claude-actions.ts");
  check("traduction : admin aal2, debit limite", /const admin = await requireAdmin\(\);/.test(tr) && /actionRateLimit\(/.test(tr));
  const promptSrc = (read("lib/claude/translate-listing.ts") + read("lib/claude/translate-fields.ts") + read("lib/claude/client.ts")).replace(/^\s*\/\/.*$/gm, "");
  check("traduction : aucune mention de Julien ni de MAPA ajoutee par le code", !/julien|mapa/i.test(promptSrc));
  const pefTr = read("components/admin/ClaudeTranslateButton.tsx");
  check("traduction : confirmation avant de remplacer un texte deja saisi", /window\.confirm\(t\("confirm_overwrite"/.test(pefTr));
  // Titres : motif du fichier SQL 15 reproduit a l'identique en JavaScript.
  const sql15 = read("supabase/manual/execution/15_titres_mentions_vente.sql");
  check("titres : SQL rejouable, sauvegarde prealable de properties, tableau avant et apres, aucun tiret ecrit", /IF to_regclass\('public\.properties_sauvegarde_titres_20261006'\) IS NULL/.test(sql15) && /CREATE TABLE public\.properties_sauvegarde_titres_20261006 AS TABLE public\.properties/.test(sql15) && /titre_avant[\s\S]*titre_apres/.test(sql15.slice(sql15.lastIndexOf("COMMIT;"))) && !/[\u2013\u2014]/.test(sql15));
  const ch = String.fromCharCode;
  const motif15 = new RegExp(`^[\\s${ch(160)}]*([aA${ch(224)}${ch(192)}]\\s+vendre|vente\\s+d['${ch(8217)}]\\s*une?|for\\s+sale|zu\\s+verkaufen)[\\s${ch(160)}]*[:,;.!|/${ch(8211)}${ch(8212)}-]*[\\s${ch(160)}]*`, "i");
  const clean = (x: string) => { const r = x.replace(motif15, ""); return r.trim() ? r.charAt(0).toUpperCase() + r.slice(1) : x; };
  const cases: [string, string][] = [
    [`${ch(192)} Vendre : Villa contemporaine`, "Villa contemporaine"], ["A vendre: Maison", "Maison"], [`${ch(192)} VENDRE, Penthouse`, "Penthouse"],
    [`${ch(192)} vendre, appartement`, "Appartement"], ["Vente d'un appartement lumineux", "Appartement lumineux"], [`Vente d${ch(8217)}une villa`, "Villa"],
    [`For sale ${ch(8211)} house`, "House"], ["Zu verkaufen: Haus", "Haus"], [`Villa ${ch(224)} vendre`, `Villa ${ch(224)} vendre`], ["A vendre", "A vendre"],
  ];
  const bad15 = cases.filter(([a, b]) => clean(a) !== b).map(([a, b]) => `${a} -> ${clean(a)} (attendu ${b})`);
  check("titres : mentions retirees en tete seulement, majuscule remise, titre vide jamais", bad15.length === 0 && /\^\[\[:space:\]' \|\| chr\(160\) \|\| '\]\*\(/.test(sql15), bad15.join(" ; "));
  check("avis et blog : plus de message d'erreur generique", !/save_error|delete_error/.test(rf + read("components/admin/BlogPostForm.tsx")) && /setError\(r\.error\)/.test(rf) && /setError\(r\.error\)/.test(read("components/admin/BlogPostForm.tsx")));
  check("ventes : fichier SQL de reattribution avec sauvegarde prealable et tableau avant et apres", /CREATE TABLE public\.mapa_historical_sales_sauvegarde_agent_20261006 AS TABLE public\.mapa_historical_sales/.test(sqlAgent) &&
    /SET agent = 'julien'\s*WHERE agent = 'frederic'/.test(sqlAgent) && /ventes_avant[\s\S]*ventes_apres/.test(sqlAgent.slice(sqlAgent.lastIndexOf("COMMIT;"))));
});

// ===========================================================================
// R. Avis de valeur PDF (mission C, oct. 2026)
// ===========================================================================
partie("R. Avis de valeur PDF", async () => {
  // Meme estimation fictive et meme point d'entree que le bouton de l'admin
  // et les PDF d'essai (lib/estimation/value-opinion-generate).
  const sample = VALUE_OPINION_SAMPLE;
  const FORBIDDEN = /tegova|\bevs\b|[\u2013\u2014]|fr[eé]d[eé]ric|mannis/i;
  for (const lang of VALUE_OPINION_LANGS) {
    const messages = JSON.parse(read(`messages/${lang}.json`));
    const texts: string[] = [];
    const trace: TraceEvent[] = [];
    const pdf = await generateValueOpinionPdf(sample, lang, { now: new Date("2026-10-06T10:00:00Z"), collect: texts, trace });
    const raw = pdf.toString("latin1");
    const pages = (raw.match(/\/Type \/Page\b/g) ?? []).length;
    const all = texts.join("\n");
    const bad = texts.filter((x) => FORBIDDEN.test(x));
    // Mise en page resserree : sections enchainees, nombre de pages variable.
    const content = trace.filter((t) => t.kind !== "footer");
    const lastPage = Math.max(...trace.map((t) => t.page));
    const emptyPages = Array.from({ length: lastPage }, (_, i) => i + 1).filter((p) => !content.some((t) => t.page === p));
    const orphans = content.filter((t, i) => t.kind === "title" && content[i + 1]?.page !== t.page).map((t) => t.text);
    const overflow = content.filter((t) => t.bottom > 841.89 - 54 + 1).map((t) => t.text.slice(0, 30));
    const coverAlone = content.filter((t) => t.page === 1).every((t) => t.kind !== "title");
    check(`avis de valeur ${lang} : PDF valide, pages = trace (${pages})`, raw.startsWith("%PDF-") && pages === lastPage && pages >= 2 && pages < 9, `${pages} pages`);
    check(`avis de valeur ${lang} : aucune page vide, aucun titre orphelin, aucun debordement, couverture a part`, emptyPages.length === 0 && orphans.length === 0 && overflow.length === 0 && coverAlone,
      `vides ${emptyPages.join(",")} ; orphelins ${orphans.join(" | ")} ; debordements ${overflow.join(" | ")}`);
    check(`avis de valeur ${lang} : ni TEGoVA, ni EVS, ni tiret long ou moyen, ni Frederic Mannis`, bad.length === 0 && !/tegova|\(EVS|\bEVS\b/i.test(raw), bad.slice(0, 3).join(" | "));
    const vo = messages.value_opinion;
    check(`avis de valeur ${lang} : titre, sous-titre, mention "pas une expertise", signataire unique`,
      all.includes(vo.title) && all.includes(vo.subtitle) && all.includes(vo.not_expertise) && all.includes("Julien Brebion") && all.includes("Real Estate Director") && all.includes(vo.brand_line) && all.includes("26 Rue du Commerce, L-3450 Dudelange"));
    // Mission logo (oct. 2026) : mention "pas une expertise" discrete,
    // mentions legales du document, tableaux sans ligne isolee.
    const firstPage = trace.filter((t) => t.page === 1 && t.kind !== "footer").map((t) => t.text);
    check(`avis de valeur ${lang} : couverture avec une seule ligne "pas une expertise", mention complete une seule fois (mentions legales)`,
      firstPage.filter((x) => x === vo.not_expertise_short).length === 1 && !firstPage.includes(vo.not_expertise) && texts.filter((x) => x === vo.not_expertise).length === 1);
    check(`avis de valeur ${lang} : mentions legales redigees pour le document`, ["legal_p1", "legal_p2", "legal_p3"].every((k) => texts.includes(vo[k])) &&
      !texts.some((x) => /sur ce site|on this site|auf dieser Website/i.test(x)) && /ce document|this document|diesem Dokument/.test(vo.legal_p1));
    const rowGroups = new Map<number, Map<number, number>>();
    for (const tr of trace.filter((x) => x.kind === "row" && x.group !== undefined)) {
      const g = rowGroups.get(tr.group!) ?? new Map<number, number>();
      g.set(tr.page, (g.get(tr.page) ?? 0) + 1);
      rowGroups.set(tr.group!, g);
    }
    // Deux textes par ligne (libelle et valeur) : 2 = une ligne seule.
    const isolated = [...rowGroups.entries()].filter(([, g]) => g.size > 1 && [...g.values()].some((c) => c === 2));
    check(`avis de valeur ${lang} : aucun tableau coupe en laissant une ligne isolee`, rowGroups.size >= 3 && isolated.length === 0, isolated.map(([k]) => k).join(","));
    check(`avis de valeur ${lang} : contexte de marche titre "${vo.s_market.split(",")[0]}, [date]" seulement`, texts.some((x) => x === vo.s_market.replace("{date}", "") + x.slice(vo.s_market.indexOf("{date}"))) && !/STATEC|Observatoire/.test(texts.filter((x) => x.startsWith(vo.s_market.split(",")[0])).join("")));
    // Signature : telephone et e-mail de Julien (document remis au client ;
    // la regle anti-collecte vise le HTML du site). Aucune donnee du client.
    const at = String.fromCharCode(64);
    check(`avis de valeur ${lang} : signature avec telephone et e-mail de Julien, aucune coordonnee du client`, !/client@example\.com/i.test(all) &&
      all.includes(vo.signer_phone.replace("{phone}", "+352 691 620 127")) && all.includes(vo.signer_email.replace("{email}", `j.brebion${at}mapagroup.org`)) && !/691[\s.]?113[\s.]?018|admin@|site@/i.test(all));
    check(`avis de valeur ${lang} : poids reels (50, 30, 20, 0) et valeur ponderee 760 500`, ["50", "30", "20", "0"].every((w) => all.includes(voPercent(Number(w) / 100, lang, 0))) && all.includes(voPrice(760500, lang)));
    check(`avis de valeur ${lang} : prix au m² formate, rendement en pourcentage, terrasse une fois`, all.includes(voPrice(7711, lang)) && all.includes(voPercent(0.03, lang, 2)) && !/7710[.,]84/.test(all) && !/\b0[.,]03\b/.test(all) && (texts.filter((x) => x === messages.admin_estimations.inputs.terrace).length === 1));
  }
  // Annexes (oct. 2026) : deux photos, un plan et un PDF fictifs, assembles
  // comme dans le navigateur (pdf-lib), dans les trois langues.
  {
    const sharp = (await import("sharp")).default;
    const { PDFDocument: PdfLibDoc } = await import("pdf-lib");
    const PdfKit = (await import("pdfkit")).default;
    const jpeg = async (w: number, h: number, r: number, g: number, b: number) => ({
      bytes: new Uint8Array(await sharp({ create: { width: w, height: h, channels: 3, background: { r, g, b } } }).jpeg({ quality: 80 }).toBuffer()),
      format: "jpg" as const,
      width: w,
      height: h,
    });
    const pdfkitBytes = (pages: number, opts: Record<string, unknown> = {}) =>
      new Promise<Uint8Array>((resolve) => {
        const d = new PdfKit({ size: "A4", ...opts });
        const parts: Buffer[] = [];
        d.on("data", (c: Buffer) => parts.push(c));
        d.on("end", () => resolve(new Uint8Array(Buffer.concat(parts))));
        for (let i = 0; i < pages; i++) {
          if (i) d.addPage();
          d.fontSize(20).text(`Document ${i + 1}`);
        }
        d.end();
      });
    const docPdf = await pdfkitBytes(2);
    const locked = await pdfkitBytes(1, { userPassword: "secret", ownerPassword: "owner" });
    const lockedInfo = await inspectPdf(locked);
    const docInfo = await inspectPdf(docPdf);
    check("annexes : PDF protege signale (non joint), PDF lisible compte", !lockedInfo.ok && lockedInfo.reason === "protected" && docInfo.ok && docInfo.pages === 2);
    const input: AnnexInput = {
      photos: [{ caption: "Sejour", image: await jpeg(800, 600, 210, 180, 140) }, { caption: "", image: await jpeg(600, 800, 120, 140, 160) }],
      plans: [{ caption: "Plan du rez-de-chaussee", kind: "image", image: await jpeg(1200, 900, 240, 240, 240) }],
      documents: [{ name: "passeport-energetique.pdf", kind: "energy_passport", pdf: docPdf, pages: 2 }],
    };
    const meta = annexMetaOf(input);
    const metaKeys = new Set<string>();
    const collectKeys = (o: unknown) => { if (o && typeof o === "object") for (const [k, v] of Object.entries(o)) { if (!Array.isArray(o)) metaKeys.add(k); collectKeys(v); } };
    collectKeys(meta);
    const allowedKeys = new Set(["photos", "plans", "documents", "caption", "ratio", "kind", "pages", "name"]);
    check("annexes : seules des metadonnees partent au serveur (aucun octet de fichier)", [...metaKeys].every((k) => allowedKeys.has(k)) && JSON.stringify(meta).length < 1000, [...metaKeys].join(","));
    for (const lang of VALUE_OPINION_LANGS) {
      const trace: TraceEvent[] = [];
      const base = await generateValueOpinionPdf(VALUE_OPINION_SAMPLE, lang, { now: new Date("2026-10-06T10:00:00Z"), trace, annexes: meta });
      const finalBytes = await assembleValueOpinion(new Uint8Array(base), input);
      const finalDoc = await PdfLibDoc.load(finalBytes);
      const basePages = (await PdfLibDoc.load(new Uint8Array(base))).getPageCount();
      const total = finalDoc.getPageCount();
      const vo = JSON.parse(read(`messages/${lang}.json`)).value_opinion;
      const content = trace.filter((t) => t.kind !== "footer");
      const lastPage = Math.max(...trace.map((t) => t.page));
      const empty = Array.from({ length: lastPage }, (_, i) => i + 1).filter((p) => !content.some((t) => t.page === p));
      const orphans = content.filter((t, i) => t.kind === "title" && content[i + 1]?.page !== t.page);
      const overflow = content.filter((t) => t.bottom > 841.89 - 54 + 1);
      const footerTotal = trace.filter((t) => t.kind === "footer").map((t) => t.text).filter((x) => /\d/.test(x));
      const expectedLabel = vo.page.replace("{n}", "1").replace("{total}", String(total));
      check(`annexes ${lang} : avis + sommaire + 1 page de photos + 1 page de plan + 2 pages de document (${total} pages lues)`, total === basePages + 2 && basePages === lastPage && trace.some((t) => t.kind === "annex" && t.text === vo.annex_title));
      check(`annexes ${lang} : numerotation sur le total final, aucune page vide, aucun titre orphelin, aucun debordement`, footerTotal.includes(expectedLabel) && empty.length === 0 && orphans.length === 0 && overflow.length === 0,
        `${footerTotal[0]} ; vides ${empty.join(",")} ; orphelins ${orphans.length} ; debordements ${overflow.length}`);
      check(`annexes ${lang} : legendes et sommaire (type de document, nombre de pages)`, content.some((t) => t.text === "Sejour") && content.some((t) => t.text === "Plan du rez-de-chaussee") && content.some((t) => t.text.includes(vo.annex_kind_energy_passport) && t.text.includes("passeport-energetique.pdf")));
    }
  }
  // Logo du PDF : PNG officiel rogne, au moins 300 points par pouce sur la couverture.
  {
    const vp = read("lib/estimation/value-opinion-pdf.ts");
    const coverPt = Number(vp.match(/COVER_LOGO_WIDTH = (\d+)/)?.[1]);
    const sharpMod = (await import("sharp")).default;
    const meta = await sharpMod(path.join(ROOT, "public/logos/mapa-logo-fond-clair-1600.png")).metadata();
    check("avis de valeur : logo officiel fond clair (PNG rogne), net (>= 300 ppp en couverture), embarque une seule fois", /"mapa-logo-fond-clair-1600\.png"/.test(vp) && !!meta.width && meta.width / (coverPt / 72) >= 300 && meta.hasAlpha === true && /logo: string \| null/.test(vp));
  }
  // Mission logo (oct. 2026) : site en mode clair, avis lisibles, filaments.
  {
    const svgSrc = read("brand-sources/logo-mapa-fond-clair.svg");
    const svgPub = read("public/logos/mapa-logo-fond-clair.svg");
    check("logo mode clair : SVG officiel, dessin et couleurs inchanges (seul le cadre est resserre)",
      svgSrc.replace(/viewBox="[^"]*"/, "") === svgPub.replace(/viewBox="[^"]*"/, "") && /#03200A/i.test(svgPub) && /<linearGradient/.test(svgPub));
    const oldLight = [...walk("app", (x) => /\.tsx?$/.test(x)), ...walk("components", (x) => /\.tsx?$/.test(x))].filter((f) => /logo_mapa_jour\.png/.test(read(f).replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "")));
    check("logo : plus aucun ancien logo clair affiche (en-tete, pied de page, fiche imprimable)", oldLight.length === 0, oldLight.join(", "));
    // Contraste WCAG du texte des avis en mode clair (encre sur fond clair).
    const css = read("app/globals.css");
    const tok = (name: string) => css.match(new RegExp(`:root \\{[\\s\\S]*?--${name}:\\s*(#[0-9A-Fa-f]{6})`))?.[1] ?? "";
    const lum = (hex: string) => {
      const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
      return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
    };
    const ratio = (a: string, b: string) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
    const ink = tok("ink");
    const bg = tok("bg");
    const rc = read("components/home/ReviewsCarousel.tsx");
    const contrast = ink && bg ? ratio(ink, bg) : 0;
    check(`avis clients : texte en encre foncee sur fond clair (contraste ${contrast.toFixed(2)}:1 >= 4,5:1), or seulement en mode sombre`,
      contrast >= 4.5 && /data-review-text/.test(rc) && /text-ink[^"]*dark:text-gold/.test(rc) && !/style=\{\{ color: "#e0af6e" \}\}/.test(rc));
    const amb = read("components/effects/AmbientBackgroundLite.tsx");
    // 30 dec. 2026 (Julien) : aucune ligne decorative. Les courbes sont retirees.
    check("fond du site : couleur unie, aucune courbe, aucune animation ni script",
      /backgroundColor: "var\(--ambient-bg\)"/.test(amb) && !/<svg|<path|<animate|use client|useEffect/.test(amb) && !/ambient-filament|mapa-filament-drift|--ambient-stroke/.test(css));
  }
  // Fiche de l'admin : memes corrections (alias et objets).
  const entries = estimationInputEntries({ terrace: 12, terraceSurface: 12, rentData: { rentPerM2Month: 31.2, yieldRate: 0.03 } });
  check("fiche d'estimation : terrasse une seule fois, loyer et rendement separes", entries.filter(([k]) => /terrace/i.test(k)).length === 1 && entries.some(([k]) => k === "yieldRate") && !entries.some(([k]) => k === "rentData"));
  const route = read("app/api/admin/exports/estimations/[id]/avis-de-valeur/route.ts");
  check("avis de valeur : admin aal2, debit limite, journal, aucun stockage", /const admin = await requireAdminRoute\(\);\s*if \(!admin\.ok\) return admin\.response;/.test(route) && /rateLimit\(req,/.test(route) && /action: "estimation_value_opinion"/.test(route) && !/storage\.from|\.upload\(/.test(route));
  const visible = (["fr", "en", "de"] as const).filter((l) => /tegova|\bEVS\b/i.test(read(`messages/${l}.json`)));
  check("TEGoVA et EVS absents des libelles (trois langues)", visible.length === 0, visible.join(", "));
});

// Quotas Vercel (oct. 2026) : logo du dossier public servi tel quel
// (aucune transformation d'image), cache immuable d'un an.
// Decision de Julien (28 dec. 2026) : sapin en mode clair, or en mode
// sombre, aucun autre fichier. Le PDF et Google gardent leur propre logo.
partie("Logo du site", () => {
  const sansCommentaires = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
  const IMAGE = /[^"'`\s]*\.(?:png|svg|webp|avif|gif|jpe?g)\b/gi;
  const code = sansCommentaires(read("components/brand/Logo.tsx"));
  const regles = sansCommentaires(read("lib/brand/logo.ts"));
  const cfg = read("next.config.ts");
  const SAPIN = JSON.stringify({ src: "/logos/mapa-logo-sapin.png", largeur: 1080, hauteur: 247 });
  const OR = JSON.stringify({ src: "/logo_mapa_nuit.png", largeur: 2000, hauteur: 458 });
  const servi = (f: FondDuLogo) => JSON.stringify(logoPourFond(f));
  check("logo : sapin en mode clair en PNG servi tel quel et mis en cache un an, logo or en mode sombre, aucune autre variante",
    servi("creme") === SAPIN && servi("blanc") === SAPIN && servi("cuivre") === SAPIN && servi("sapin") === OR && servi("photo") === OR &&
    (regles.match(IMAGE) ?? []).join() === "/logo_mapa_nuit.png,/logos/mapa-logo-sapin.png" && !IMAGE.test(code) &&
    code.includes('{image(logoPourFond("creme"), "dark:hidden", "lazy")}') && code.includes('{image(logoPourFond("sapin"), "hidden dark:block", loading)}') &&
    [...code.matchAll(/logoPourFond\(([^)]*)\)/g)].map((m) => m[1]).join() === '"creme","sapin",fond,fond' &&
    !/LOGO_(CUIVRE|SAPIN)/.test(code) && (code.match(/\bimage\(/g) ?? []).length === 4 && (code.match(/\bimage\(logoPourFond\(/g) ?? []).length === 4 &&
    (code.match(/<Image\b/g) ?? []).length === 1 && !/<img\b|<svg\b|url\(/.test(code) && (code.match(/\bsrc=\S+/g) ?? []).join() === "src={logo.src}" &&
    /\n\s*unoptimized\n/.test(code) && fs.existsSync(path.join(ROOT, "public/logos/mapa-logo-sapin.png")) && fs.existsSync(path.join(ROOT, "public/logo_mapa_nuit.png")) &&
    /STATIC_ASSET_CACHE = "public, max-age=31536000, immutable"/.test(cfg) && /source: "\/:dir\([^)]*\blogos\b[^)]*\)\/:path\*",\s*headers: \[\{ key: "Cache-Control", value: STATIC_ASSET_CACHE \}\]/.test(cfg) &&
    /"logo_mapa_nuit\.png"/.test(cfg) && /source: `\/:file\(\$\{ROOT_STATIC_FILES\}\)`,\s*headers: \[\{ key: "Cache-Control", value: STATIC_ASSET_CACHE \}\]/.test(cfg));
});

// ===========================================================================
// Q. Performance mobile et diffusion (garde-fous)
// ===========================================================================
partie("Q. Cause du LCP", () => {
  // Cause du LCP (oct. 2026) : deux formes de reponse Lighthouse.
  const node = { type: "node", selector: "main > section > img.hero", snippet: '<img src="/images/hero/poster.jpg">', nodeLabel: "Image principale" };
  const lh12 = { lighthouseResult: { audits: {
    "largest-contentful-paint-element": { details: { type: "list", items: [
      { type: "table", items: [{ node }] },
      { type: "table", items: [{ phase: "TTFB", timing: 420 }, { phase: "Load Delay", timing: 1800 }, { phase: "Load Time", timing: 900 }, { phase: "Render Delay", timing: 2700 }] },
    ] } },
    "render-blocking-resources": { score: 0.2, title: "Eliminez les ressources qui bloquent le rendu", details: { type: "opportunity", overallSavingsMs: 650 } },
    "unused-javascript": { score: 0.4, title: "Reduisez le JavaScript inutilise", metricSavings: { LCP: 1200 }, details: { type: "opportunity", overallSavingsMs: 300 } },
    "uses-optimized-images": { score: 0.5, title: "Encodez les images", metricSavings: { LCP: 150 }, details: { type: "opportunity" } },
    "modern-image-formats": { score: 0.5, title: "Formats recents", metricSavings: { LCP: 90 }, details: { type: "opportunity" } },
    "server-response-time": { score: 1, title: "Reponse du serveur", metricSavings: { LCP: 0 } },
  } } };
  const d = extractLcpDiagnosis(lh12);
  check("cause du LCP : element, quatre phases, trois pistes triees par gain",
    d?.element?.selector === node.selector && d?.element?.snippet === node.snippet &&
    JSON.stringify(d?.phases) === JSON.stringify({ ttfb: 420, load_delay: 1800, load_time: 900, render_delay: 2700 }) &&
    d?.opportunities.map((o) => o.id).join(",") === "unused-javascript,render-blocking-resources,uses-optimized-images" && d?.opportunities[0].savings_ms === 1200);
  const insight = { lighthouseResult: { audits: { "lcp-breakdown-insight": { details: { type: "list", items: [
    { type: "table", items: [{ subpart: "timeToFirstByte", label: "Delai", duration: 300 }, { subpart: "elementRenderDelay", label: "Rendu", duration: 1500 }] },
    { type: "node", selector: "h1.t-h1", snippet: "<h1>" },
  ] } } } } };
  const d2 = extractLcpDiagnosis(insight);
  check("cause du LCP : forme insights (sous-parties nommees)", d2?.element?.selector === "h1.t-h1" && d2?.phases.ttfb === 300 && d2?.phases.render_delay === 1500);
  check("cause du LCP : reponse vide, aucune invention", extractLcpDiagnosis({}) === null && extractLcpDiagnosis({ lighthouseResult: { audits: {} } }) === null);
  const psi = read("lib/pilotage/psi.ts");
  check("cause du LCP : enregistree avec la mesure, titres en francais, repli sans la colonne", /lcp_diagnosis: extractLcpDiagnosis\(j\)/.test(psi) && /params\.append\("locale", "fr"\)/.test(psi) && /PGRST204/.test(psi));
  const sante = read("app/admin/sante/page.tsx");
  check("cause du LCP : affichee sous chaque ligne mobile, repliable", /r\.strategy === "mobile" && !r\.error/.test(sante) && /<details[^>]*data-lcp-details/.test(sante));
});
partie("Q. Banniere des cookies", async () => {
  // H27 (28 dec. 2026) : la banniere est vraiment rendue comme le fait le
  // serveur, au lieu de chercher le nom d'une variable dans son code.
  const { createElement } = await import("react");
  const { renderToString } = await import("react-dom/server");
  // Meme exemplaire de next-intl que le composant (.tsx, charge par require).
  const { NextIntlClientProvider } = createRequire(__filename)("next-intl") as typeof import("next-intl");
  const { CookieConsentBanner } = await import("../../components/consent/CookieConsentBanner");
  const { CONSENT_DECIDED_SCRIPT } = await import("../../lib/consent/decided-script");
  const layout = read("app/[locale]/layout.tsx");
  for (const locale of ["fr", "en", "de"]) {
    const messages = JSON.parse(read(`messages/${locale}.json`)) as { cookies: Record<string, string> };
    const html = renderToString(createElement(NextIntlClientProvider as unknown as FunctionComponent<Record<string, unknown>>, { locale, messages, timeZone: "Europe/Luxembourg" }, createElement(CookieConsentBanner)));
    const textes = html.replace(/<[^>]+>/g, "|").replace(/&#x27;/g, "'").replace(/&amp;/g, "&");
    check(`banniere cookies ${locale} : dans le HTML servi, avec accepter, refuser et personnaliser`, /<div data-consent-banner=/.test(html) && /role="dialog"/.test(html) && (html.match(/<button\b/g) ?? []).length === 3 && ["accept_all", "reject_all", "customize"].every((k) => Boolean(messages.cookies[k]) && textes.includes(messages.cookies[k])), `${html.length} caracteres`);
  }
  check("banniere cookies : rendue dans le HTML, masquee avant affichage si choix", !/setMounted/.test(read("components/consent/CookieConsentBanner.tsx")) && /<CookieConsentBanner\b/.test(layout) && /<script dangerouslySetInnerHTML=\{\{ __html: CONSENT_DECIDED_SCRIPT \}\} \/>/.test(layout) && /classList\.add\(["']consent-decided["']\)/.test(CONSENT_DECIDED_SCRIPT) && /html\.consent-decided \[data-consent-banner\]\s*\{[^}]*display:\s*none/.test(read("app/globals.css")));
});
partie("Q. Elena : adresses", async () => {
  // H13 (28 dec. 2026) : ce qu'Elena dit vraiment (l'ancien chatbot-knowledge.ts
  // est supprime) : reponses validees du fichier et de leur SQL, reponses
  // figees, consigne donnee a l'IA.
  const { FILE_ENTRIES } = await import("../../lib/elena/qa");
  const { elenaSystem } = await import("../../lib/elena/claude-answer");
  const { reponsesVerrouillees } = await import("../test-helpers/elena-verrouillee");
  const DUDELANGE = "26 Rue du Commerce, L-3450 Dudelange";
  const langues = ["fr", "en", "de"] as const;
  const ou = FILE_ENTRIES.find((e) => e.question.fr === "Où se trouve votre agence ?");
  check("chatbot : adresse publique de Dudelange dans les trois langues", langues.every((l) => ou?.answer[l].includes(DUDELANGE) && elenaSystem({ entries: FILE_ENTRIES, faqs: [], properties: [] }, l).includes(DUDELANGE)));
  const dits: [string, string][] = [
    ...FILE_ENTRIES.flatMap((e) => langues.map((l): [string, string] => [`${e.id} ${l}`, `${e.question[l]}\n${e.answer[l]}\n${e.button?.label[l] ?? ""}`])),
    ...reponsesVerrouillees().map((r): [string, string] => [`reponse figee ${r.sujet} ${r.langue}`, r.texte]),
    ...langues.map((l): [string, string] => [`consigne ${l}`, elenaSystem({ entries: [], faqs: [], properties: [] }, l)]),
    ["SQL 37", read("supabase/sql/37_elena_reponses.sql")],
  ];
  // Toute adresse (numero et voie, ou code postal) autre que celle de Dudelange.
  const VOIE = "(?:rue|avenue|av\\.|boulevard|bd|route|place|all[ée]e|mont[ée]e|c[ôo]te|impasse|chemin|val|street|stra(?:ss|ß)e|weg|platz)";
  const ADRESSE = new RegExp(`\\b\\d{1,4}\\s?[a-z]?\\s*,?\\s+${VOIE}\\s+\\p{L}|\\bL\\s?-\\s?\\d{4}\\b|\\p{L}{3,}(?:strasse|straße)\\s+\\d`, "iu");
  const autreAdresse = (t: string) => ADRESSE.test(t.replaceAll(DUDELANGE, ""));
  check("chatbot : le controle reconnait une autre adresse", ["12, rue de la Gare", "3 bd Royal", "L-1234 Luxembourg", "Hauptstrasse 5"].every(autreAdresse) && !autreAdresse(`Bureau : ${DUDELANGE}. Trois chambres, 120 m2.`));
  const fuites = dits.filter(([, t]) => autreAdresse(t)).map(([ou]) => ou);
  check("chatbot : adresse de Luxembourg-Ville jamais communiquee", dits.length > 300 && fuites.length === 0, `${dits.length} textes ; ${fuites.join(", ")}`);
});
partie("Q. Performance mobile et diffusion", () => {
  const src = [...walk("app", (x) => /\.(ts|tsx)$/.test(x)), ...walk("components", (x) => /\.(ts|tsx)$/.test(x)), ...walk("lib", (x) => /\.(ts|tsx)$/.test(x))];
  // Composants client seulement (oct. 2026) : un composant serveur peut lire
  // un namespace serveur avec useTranslations (rendu cote serveur).
  const misuse = publicEntries().flatMap((e: string) => clientNamespaces(e).filter((ns: string) => SERVER_ONLY_NAMESPACES.has(ns)).map((ns: string) => `${e} : ${ns}`));
  check("messages : aucun namespace serveur lu par un composant client", misuse.length === 0 && src.length > 0, misuse.join(", "));
  const sample = clientMessages({ admin_leads: {}, hero: {}, nav: {} });
  check("messages : admin et namespaces serveur jamais envoyes au navigateur", Object.keys(sample).join(",") === "nav");
  const layout = read("app/[locale]/layout.tsx");
  check("layout public : messages filtres", /pickMessages\(\(await getMessages\(\)\) as Record<string, unknown>, LAYOUT_CLIENT_NAMESPACES\)/.test(layout));
  check("layout public : aucun preconnect vers Apimo, Supabase ou Cloudflare", !/rel="preconnect"/.test(layout));
  check("layout public : police des etiquettes non prechargee", /preload: false/.test(layout));
  check("Turnstile : charge a l'approche du formulaire ou au premier geste", /new IntersectionObserver/.test(read("components/ui/Turnstile.tsx")) && /"pointerdown", "keydown", "focusin"/.test(read("components/ui/Turnstile.tsx")));
  check("logos et pastille du chatbot : jamais precharges", !/<Logo[^>]*priority/.test(read("components/layout/Header.tsx")) && /fetchPriority="low"/.test(read("components/chatbot/ChatbotBubble.tsx")) && /fetchPriority=\{priority \? undefined : "low"\}/.test(read("components/brand/Logo.tsx")));
  // Accueil compile : test-security.ts.
  // IndexNow : envoi apres la reponse, jamais bloquant ; cle publique servie seulement si definie.
  const inx = read("lib/indexnow.ts");
  check("IndexNow : envoi apres la reponse et journalise", /after\(async \(\) =>/.test(inx) && /recordCronRun\("indexnow"/.test(inx) && !/user-agent/i.test(inx));
  check("IndexNow : active seulement par INDEXNOW_KEY et hors beta", /process\.env\.INDEXNOW_KEY/.test(inx) && /SITE_URL\.includes\("beta\."\)/.test(inx));
  check("IndexNow : fichier de cle a la racine", /source: "\/:key\(\[a-f0-9\]\{8,128\}\)\.txt"/.test(read("next.config.ts")));
  check("accueil : image principale servie par le site, pas par r2.dev", !/r2\.dev/.test(read("components/home/Hero.tsx").replace(/\/\*[\s\S]*?\*\/|^\s*\/\/.*$/gm, "")) && /HeroPoster/.test(read("components/home/Hero.tsx")) && /\/images\/hero\/mapa-showcase-poster/.test(read("components/home/HeroPoster.tsx")));
  check("IndexNow : biens et articles signales", /revalidateBlogChange\(\{ slugs: \[prev\?\.slug, next\.slug\]/.test(read("app/admin/blog/actions.ts")) && (read("lib/revalidate-property.ts").match(/scheduleIndexNow\(/g) ?? []).length === 2);
});

// Menu de l'admin en six espaces et protection des noms (27/12).
partie("R. Menu admin et protection des noms", () => controlesMenuAdmin(check, read));
