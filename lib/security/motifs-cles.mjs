// Barriere IA (15 dec. 2026) : motifs des cles reconnaissables. Partage par
// scripts/securite-ia/cherche-cles.mjs (fichiers suivis par git, historique,
// avant chaque commit) et par le controle de fuite quotidien
// (lib/security/controle-fuite.ts : code publie par le site).
// N'affiche et ne renvoie JAMAIS la valeur trouvee : seulement le type.
// JavaScript simple (sans TypeScript) : lancable par node sans outil.

/** Valeur d'exemple, vide ou variable : jamais une vraie cle. */
function factice(v) {
  const s = String(v ?? "").replace(/^["'`]|["'`]$/g, "");
  if (s.length < 8) return true;
  if (/^\$\{|^\$[A-Z_]|^process\.env|^<|\.\.\./i.test(s)) return true;
  // Valeur entierement faite de x, * ou 0, ou mot d'exemple suivi de separateurs
  // (« your-key-here », « changeme ») : une vraie cle qui commence par « x » compte.
  if (/^(?:x+|\*+|0+)$/i.test(s)) return true;
  if (/^(?:changeme|votre|your|example|exemple|placeholder|redacted|fake|faux|test|dummy|secret)(?:$|[-_.:\s\\])/i.test(s)) return true;
  if (/^(.)\1+$/.test(s)) return true;
  // Suite « 0123456789 » (essai), ou fin d'expression reguliere d'un controle.
  if (s.includes("0123456789") || /^\$\/[a-z]*\.test\(/.test(s)) return true;
  return false;
}

/** Jeton JWT dont la charge utile annonce le role service (Supabase). */
function jwtService(jeton) {
  try {
    const charge = JSON.parse(Buffer.from(jeton.split(".")[1], "base64url").toString("utf8"));
    return charge && (charge.role === "service_role" || charge.role === "supabase_admin");
  } catch {
    return false;
  }
}

/**
 * Noms des variables secretes, par type (audit du 28 dec. 2026, D1 et D9).
 * Liste unique : la recherche de cles, scripts/test-fuites.mjs et
 * scripts/security/test-security.ts s'en servent. Une cle ajoutee a
 * .env.example sans etre ici fait echouer scripts/test-audit-6-cles.mts.
 * `min` : longueur a partir de laquelle une valeur ecrite compte.
 */
const NOMS_PAR_TYPE = [
  { type: "cle_r2", min: 20, noms: ["R2_SECRET_ACCESS_KEY", "R2_ACCESS_KEY_ID", "R2_BACKUP_SECRET_ACCESS_KEY", "R2_BACKUP_ACCESS_KEY_ID", "AWS_SECRET_ACCESS_KEY"], valeur: "[A-Za-z0-9/+]" },
  { type: "mot_de_passe_smtp", min: 6, noms: ["SMTP_PASS", "SMTP_PASSWORD", "SMTP_PWD", "IONOS_IMAP_PASSWORD"], valeur: "[^\\s\"'`;,]" },
  { type: "cle_chiffrement", min: 32, noms: ["FIELD_ENCRYPTION_KEY", "BACKUP_ENCRYPTION_KEY", "KYC_OFFLINE_KEY"], valeur: "[A-Za-z0-9+/=_-]" },
  { type: "jeton_supabase_service", min: 20, noms: ["SUPABASE_SERVICE_ROLE_KEY"], valeur: "[A-Za-z0-9._-]" },
  { type: "cle_anthropic", min: 20, noms: ["ANTHROPIC_API_KEY"], valeur: "[A-Za-z0-9_-]" },
  { type: "secret_du_site", min: 16, noms: ["CRON_SECRET", "ALERTES_CRON_SECRET", "REVALIDATE_SECRET", "TURNSTILE_SECRET_KEY", "TRACKING_IP_SALT", "VAPID_PRIVATE_KEY", "APIMO_TOKEN", "PAGESPEED_API_KEY", "CLOUDFLARE_API_TOKEN", "VERCEL_API_TOKEN"], valeur: "[A-Za-z0-9+/=_.-]" },
  { type: "compte_de_service_google", min: 40, noms: ["GA4_SERVICE_ACCOUNT_KEY", "GOOGLE_SERVICE_ACCOUNT_KEY"], valeur: "[A-Za-z0-9+/=_-]" },
];

/** Tous les noms secrets du projet. SUPABASE_DB_URL a son motif de valeur (adresse avec mot de passe). */
export const NOMS_CLES_SECRETES = [...NOMS_PAR_TYPE.flatMap((t) => t.noms), "SUPABASE_DB_URL"];

/**
 * Types de cles et leur motif. `valeur` : motif de la valeur seule (assez
 * precis pour etre cherche dans du code publie) ; `affectation` : nom de
 * variable suivi d'une valeur (fichiers du depot seulement).
 */
export const MOTIFS_CLES = [
  { type: "cle_anthropic", valeur: /sk-ant-[A-Za-z0-9_-]{20,}/g },
  { type: "jeton_supabase_service", valeur: /eyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/g, controle: jwtService },
  { type: "jeton_supabase_service", valeur: /sb_secret_[A-Za-z0-9_-]{20,}/g },
  { type: "cle_privee", valeur: /-----BEGIN (?:RSA |EC |OPENSSH |ENCRYPTED )?PRIVATE KEY-----/g },
  { type: "jeton_compte_supabase", valeur: /\bsbp_[A-Za-z0-9]{20,}/g },
  // Adresse Postgres avec mot de passe. Un modele (« [MOT-DE-PASSE] », « <...> ») n'en est pas un.
  { type: "adresse_base_avec_mot_de_passe", valeur: /postgres(?:ql)?:\/\/[^:\s@/]+:([^@\s]{8,})@/g, controle: (_, passe) => !/^(?:[[<*]|password|motdepasse|mot[-_]de[-_]passe)/i.test(passe) },
  ...NOMS_PAR_TYPE.map(({ type, min, noms, valeur }) => ({ type, affectation: new RegExp(`\\b(?:${noms.join("|")})\\b["']?\\s*[:=](?:\\s*["'\`]|[ \\t]*)(${valeur}{${min},})`, "g") })),
];

/**
 * Types de cles trouves dans un texte (sans doublon). `publie` : seulement
 * les motifs de valeur (code publie par le site, ou les noms de variables
 * n'existent plus).
 */
export function chercherCles(texte, opts = {}) {
  const s = String(texte ?? "");
  const trouves = new Set();
  for (const m of MOTIFS_CLES) {
    if (m.valeur) {
      for (const r of s.matchAll(m.valeur)) {
        if (m.controle && !m.controle(r[0], r[1])) continue;
        if (factice((r[1] ?? r[0]).replace(/^sk-ant-|^sb_secret_|^sbp_/, ""))) continue;
        trouves.add(m.type);
      }
    }
    if (m.affectation && !opts.publie) {
      for (const r of s.matchAll(m.affectation)) if (!factice(r[1])) trouves.add(m.type);
    }
  }
  return [...trouves];
}
