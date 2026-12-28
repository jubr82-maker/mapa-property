// Audit du 28 dec. 2026 (C4, C7) : lecture des gardes de l'admin dans le code,
// partagee par scripts/security/audit-inventory.mjs, test-security.ts et
// scripts/test-audit-6-gardes.mts. Aucun reseau, aucun fichier de cles.
// Chaque fichier est regarde : plus aucune page ni route declaree « gardee »
// d'office parce qu'elle est sous app/admin.

const GARDE = /\b(?:requireAdminPage|requireAdmin|requireAdminRoute|requireSalesAdmin|requireSalesAdminPage|assertAdminAction)\(/;
/** Lecture ou ecriture de donnees (base, stockage, chargeurs du projet). */
const DONNEES = /\.from\(|\.rpc\(|\bsupabase(?:Service|Server|Public)?\w*\(|\b(?:load|fetch|charger|lire|get)[A-Z]\w*\(/;

/** Pages de connexion : publiques ou a moitie, chacune avec sa raison. */
export const PAGES_CONNEXION = {
  "app/admin/login/page.tsx": "formulaire de connexion, aucune donnee",
  "app/admin/forgot-password/page.tsx": "demande d'un lien, aucune donnee",
  "app/admin/reset-password/page.tsx": "lien recu par e-mail, adresse admin verifiee",
  "app/admin/mfa/page.tsx": "mot de passe deja valide, second facteur attendu",
};
/** Gabarit commun : il enveloppe aussi la connexion, il controle donc la session lui-meme. */
export const GABARIT_ADMIN = "app/admin/layout.tsx";
const GABARIT_CONTROLE = /if \(!user \|\| aal\?\.currentLevel !== "aal2"\) \{\s*return/;
/** Routes sous app/admin sans garde admin, avec leur propre controle exige. */
export const ROUTES_CONNEXION = {
  "app/admin/auth/callback/route.ts": /exchangeCodeForSession\(|verifyOtp\(/,
};
/** Fichiers fixes, les memes pour tous : fabriques a la mise en ligne, sans base ni variable. */
export const ROUTES_FIXES = ["app/admin/manifest.webmanifest/route.ts", "app/admin/sw.js/route.ts"];
/** Actions du parcours de connexion : fichier et nom, avec leur propre controle. */
export const ACTIONS_CONNEXION = {
  "app/admin/auth-actions.ts": {
    loginAction: /captchaOk\(/,
    forgotPasswordAction: /captchaOk\(/,
    logoutAction: /signOut\(/,
    mfaStatusAction: /isAdminEmail\(/,
    mfaVerifyAction: /isAdminEmail\(/,
    enrollStartAction: /isAdminEmail\(/,
    enrollConfirmAction: /isAdminEmail\(/,
    resetPasswordAction: /isAdminEmail\(/,
  },
  "app/admin/passkey-actions.ts": {
    passkeyLoginStartAction: /verifyCaptchaIfConfigured\(/,
    passkeyLoginCompleteAction: /attemptIsOpen\(/,
    passkeyLoginReportAction: /attemptIsOpen\(/,
  },
};

/** Commentaires et textes blanchis, positions gardees : un mot dans un commentaire n'est pas une garde. */
export function sansCommentaires(src) {
  const blanc = (s) => s.replace(/[^\n]/g, " ");
  return src.replace(/\/\*[\s\S]*?\*\//g, blanc).replace(/(^|[\s;{(,])\/\/[^\n]*/g, (m, avant) => avant + blanc(m.slice(avant.length)));
}

/** @returns {{ ok: boolean, raison: string }} */
export function gardePage(fichier, source) {
  const src = sansCommentaires(source);
  if (PAGES_CONNEXION[fichier]) return { ok: true, raison: PAGES_CONNEXION[fichier] };
  if (fichier === GABARIT_ADMIN) return GABARIT_CONTROLE.test(src) ? { ok: true, raison: "gabarit : rien de l'admin sans session aal2" } : { ok: false, raison: "gabarit sans controle de la session aal2" };
  // Le corps commence apres les imports : `from "..."` n'est pas une lecture.
  const corps = src.replace(/^import[\s\S]*?from\s*["'][^"']+["'];?$/gm, (m) => m.replace(/[^\n]/g, " "));
  const g = corps.search(GARDE);
  const d = corps.search(DONNEES);
  if (g < 0) return /\/layout\.tsx$/.test(fichier) && d < 0 ? { ok: true, raison: "gabarit sans aucune donnee" } : seuleRedirection(corps) ? { ok: true, raison: "redirection seule, aucune donnee" } : { ok: false, raison: "aucune garde admin dans la page" };
  return { ok: true, raison: "garde admin dans la page" };
}
const seuleRedirection = (corps) => /\b(?:redirect|permanentRedirect|notFound)\(/.test(corps) && !DONNEES.test(corps);

/** Route sous app/admin (hors app/api). */
export function gardeRouteAdmin(fichier, source) {
  const src = sansCommentaires(source);
  if (ROUTES_FIXES.includes(fichier)) {
    const fixe = /export const dynamic = "force-static"/.test(src) && !/supabase|\.from\(|\.rpc\(|process\.env|cookies\(|headers\(\)/i.test(src);
    return fixe ? { ok: true, raison: "fichier fixe, aucune donnee" } : { ok: false, raison: "fichier declare fixe, mais il lit des donnees" };
  }
  const propre = ROUTES_CONNEXION[fichier];
  if (propre) return propre.test(src) ? { ok: true, raison: "retour de lien e-mail verifie par Supabase" } : { ok: false, raison: "verification du lien absente" };
  return GARDE.test(src) ? { ok: true, raison: "garde admin dans la route" } : { ok: false, raison: "aucune garde admin dans la route" };
}

/** Une action exportee : garde admin, ou controle propre si c'est la connexion. */
export function gardeAction(fichier, nom, corps) {
  const src = sansCommentaires(corps);
  if (GARDE.test(src)) return { ok: true, raison: "garde admin" };
  const propre = ACTIONS_CONNEXION[fichier]?.[nom];
  if (propre?.test(src)) return { ok: true, raison: "parcours de connexion, controle propre" };
  return { ok: false, raison: propre ? "controle propre a la connexion absent" : "action serveur sans garde" };
}

/**
 * Fonctions exportees d'un fichier d'actions, et toute forme que le controle
 * ne sait pas lire : `export const`, `export { x }`, reexport, export default.
 * Une forme non reconnue doit faire echouer le controle (C7).
 */
export function exportsDActions(source) {
  const src = sansCommentaires(source);
  const ms = [...src.matchAll(/^export\s+async\s+function\s+(\w+)\s*(?:<[^>]*>)?\(/gm)];
  const fonctions = ms.map((m, i) => ({ nom: m[1], corps: source.slice(m.index, ms[i + 1]?.index ?? source.length) }));
  const inconnues = [...src.matchAll(/^export\b(?!\s+async\s+function\s+\w+\s*(?:<[^>]*>)?\()(?!\s+(?:type|interface)\b)[^\n]*/gm)].map((m) => m[0].slice(0, 80));
  return { fonctions, inconnues };
}

const METHODES = "GET|POST|PUT|PATCH|DELETE";
/** Texte d'une fonction ecrite au bord gauche, de `debut` a son accolade fermante. */
function jusquaLaFin(source, debut) {
  const fin = source.indexOf("\n}\n", debut);
  return source.slice(debut, fin < 0 ? source.length : fin + 3);
}
function fonctionLocale(source, nom) {
  const i = sansCommentaires(source).search(new RegExp(`^(?:async )?function ${nom}\\(`, "m"));
  return i < 0 ? null : jusquaLaFin(source, i);
}

/**
 * Methodes HTTP exportees par une route, avec le code qui les sert (N1, 28 dec.
 * 2026). Formes lues : `export async function POST(`, `export function POST(`
 * (avec les fonctions handleXxx du fichier qu'elle appelle) et `export const
 * POST = enveloppe("x", handlePost)`. Toute autre facon de citer une methode dans
 * un export (`export { x as POST }`, `export const { GET, POST } =`, `export *`,
 * fonction flechee) est rendue dans `inconnues` : le controle doit echouer.
 * @param {string} source
 * @returns {{ methodes: { nom: string, corps: string }[], inconnues: string[] }}
 */
export function methodesExportees(source) {
  const src = sansCommentaires(source);
  const methodes = [];
  const inconnues = [];
  const debuts = [...src.matchAll(/^export\b[^\n]*/gm)];
  debuts.forEach((m, i) => {
    const ligne = m[0];
    // Une fonction s'arrete a l'export suivant, comme pour les actions.
    const corps = source.slice(m.index, debuts[i + 1]?.index ?? source.length);
    const fonction = ligne.match(new RegExp(`^export\\s+(async\\s+)?function\\s+(${METHODES})\\s*\\(`));
    if (fonction) {
      const seul = fonction[1] ? corps : jusquaLaFin(source, m.index);
      const appelees = fonction[1] ? [] : [...new Set([...sansCommentaires(seul).matchAll(/\b(handle\w*)\(/g)].map((x) => x[1]))];
      const textes = appelees.map((n) => fonctionLocale(source, n));
      if (textes.includes(null)) inconnues.push(ligne.slice(0, 80));
      else methodes.push({ nom: fonction[2], corps: [seul, ...textes].join("\n") });
      return;
    }
    const enveloppe = ligne.match(new RegExp(`^export const (${METHODES}) = \\w+\\([^,()]+, (\\w+)\\)`));
    if (enveloppe) {
      const texte = fonctionLocale(source, enveloppe[2]);
      if (texte === null) inconnues.push(ligne.slice(0, 80));
      else methodes.push({ nom: enveloppe[1], corps: texte });
      return;
    }
    if (/^export\s+(?:type|interface)\b/.test(ligne)) return;
    // Export sur plusieurs lignes compris : jusqu'a la fin de l'instruction.
    const instruction = src.slice(m.index, m.index + Math.max(ligne.length, src.slice(m.index).search(/;|\n\n/)));
    const liste = /^export\s*(?:\{|(?:const|let|var)\s*[{[])/.test(ligne) ? instruction : ligne;
    if (/^export\s*\*/.test(ligne) || new RegExp(`^export\\s*(?:\\{|(?:const|let|var)\\s)[\\s\\S]*\\b(?:${METHODES})\\b`).test(liste.split("=")[0])) inconnues.push(liste.replace(/\s+/g, " ").slice(0, 80));
  });
  return { methodes, inconnues };
}

/**
 * Corps du gestionnaire POST. null si la forme n'est pas reconnue : le
 * controle echoue au lieu de relire tout le fichier (H13).
 */
export function corpsDuPost(source) {
  return methodesExportees(source).methodes.find((x) => x.nom === "POST")?.corps ?? null;
}

/**
 * Chaque envoi du formulaire est compte par withFormEvents. Deux formes : `export
 * const POST = withFormEvents("x", handlePost);`, ou une fonction POST qui ne
 * passe par handlePost qu'a l'interieur de withFormEvents, et qui l'appelle.
 */
export function envoisComptes(source) {
  const src = sansCommentaires(source);
  if (/^export const POST = withFormEvents\("[a-z_]+", handlePost\)/m.test(src)) return true;
  const i = src.search(/^export function POST\(/m);
  if (i < 0) return false;
  const post = jusquaLaFin(src, i);
  const m = post.match(/const (\w+) = withFormEvents\("[a-z_]+", async \((\w+)\) => \{([\s\S]*?)\n {4}\}\);/);
  if (!m) return false;
  const dehors = post.replace(m[0], "");
  return new RegExp(`\\bhandlePost\\(${m[2]}\\)`).test(m[3]) && !/\bhandlePost\b/.test(dehors) && new RegExp(`\\b${m[1]}\\(\\w+\\)`).test(dehors);
}

/** « use server » en tete de fichier (commentaires avant acceptes), ou dans une fonction. */
export function usageUseServer(source) {
  const src = sansCommentaires(source);
  if (/^\s*["']use server["']/.test(src)) return "fichier";
  return /(?:^|[{;\n])\s*["']use server["']\s*;?/.test(src) ? "fonction" : null;
}
