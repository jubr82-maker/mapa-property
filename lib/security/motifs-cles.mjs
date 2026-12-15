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
 * Types de cles et leur motif. `valeur` : motif de la valeur seule (assez
 * precis pour etre cherche dans du code publie) ; `affectation` : nom de
 * variable suivi d'une valeur (fichiers du depot seulement).
 */
export const MOTIFS_CLES = [
  { type: "cle_anthropic", valeur: /sk-ant-[A-Za-z0-9_-]{20,}/g },
  { type: "jeton_supabase_service", valeur: /eyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/g, controle: jwtService },
  { type: "jeton_supabase_service", valeur: /sb_secret_[A-Za-z0-9_-]{20,}/g },
  { type: "cle_privee", valeur: /-----BEGIN (?:RSA |EC |OPENSSH |ENCRYPTED )?PRIVATE KEY-----/g },
  { type: "cle_r2", affectation: /\b(?:R2_SECRET_ACCESS_KEY|R2_ACCESS_KEY_ID|AWS_SECRET_ACCESS_KEY)\b["']?\s*[:=]\s*["'`]?([A-Za-z0-9/+]{20,})/g },
  { type: "mot_de_passe_smtp", affectation: /\bSMTP_(?:PASS|PASSWORD|PWD)\b["']?\s*[:=]\s*["'`]?([^\s"'`;,]{6,})/g },
  { type: "cle_chiffrement", affectation: /\b(?:FIELD_ENCRYPTION_KEY|BACKUP_ENCRYPTION_KEY|KYC_OFFLINE_KEY)\b["']?\s*[:=]\s*["'`]?([A-Za-z0-9+/=_-]{32,})/g },
  { type: "jeton_supabase_service", affectation: /\bSUPABASE_SERVICE_ROLE_KEY\b["']?\s*[:=]\s*["'`]?([A-Za-z0-9._-]{20,})/g },
  { type: "cle_anthropic", affectation: /\bANTHROPIC_API_KEY\b["']?\s*[:=]\s*["'`]?([A-Za-z0-9_-]{20,})/g },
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
        if (m.controle && !m.controle(r[0])) continue;
        if (factice(r[0].replace(/^sk-ant-|^sb_secret_/, ""))) continue;
        trouves.add(m.type);
      }
    }
    if (m.affectation && !opts.publie) {
      for (const r of s.matchAll(m.affectation)) if (!factice(r[1])) trouves.add(m.type);
    }
  }
  return [...trouves];
}
