// Barrière IA (hook PreToolUse de Claude Code).
//
// Claude Code envoie sur l'entrée standard le JSON de l'appel d'outil :
//   { "tool_name": "Bash", "tool_input": { "command": "..." }, "cwd": "..." }
// Le script regarde la commande (Bash), les chemins (file_path, path,
// notebook_path) et les motifs (pattern, glob). Il ne regarde PAS le texte
// écrit par Edit/Write (old_string, new_string, content).
//
// Bloqué : code de sortie 2 et message court sur stderr (Claude Code renvoie
// stderr à l'IA et annule l'appel). Autorisé : code 0 sans rien afficher.
// Le message ne recopie jamais la commande, seulement le nom de la règle.
//
// Aucune dépendance. La fonction verifier() est pure et sert aux tests
// (scripts/test-garde-ia.mts).

import os from "node:os";
import path from "node:path";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const PROFONDEUR_MAX = 12;

// ---------------------------------------------------------------------------
// Règles sur le texte (chemins, motifs, commande entière)
// ---------------------------------------------------------------------------

const RE_COFFRE = /coffre.?mapa/i;
const RE_FICHIER_LOCAL = /\.env\.(?:[\w-]+\.)*local(?![\w-])/i;
const RE_FICHIER_PROD = /\.env\.production(?![\w-])/i;
const RE_MAPA_ENV = /mapa\.env(?![\w-])/i;
const RE_SERVICE_ROLE = /service[\W_]?role/i;
const RE_CLE_CHIFFREMENT = /field[\W_]?encryption[\W_]?key/i;
const RE_PRINTENV = /(?:^|[^\w-])printenv(?![\w-])/i;
const RE_PG_DUMP = /(?:^|[^\w-])pg_dump(?:all)?(?![\w-])/i;
const RE_PROC_ENVIRON = /\/proc\/[^\s]*environ/i;
const RE_SUPABASE_CO = /\.supabase\.(?:co|in|com)(?![\w-])/i;
// Controle neutre (15 dec. 2026) : contournements trouves et fermes.
// Valeur d'une variable secrete lue par le shell ($SMTP_PASS, ${R2_SECRET...}).
const RE_VARIABLE_SECRETE = /\$\{?!?[A-Za-z0-9_]*(?:SECRET|PASS|PASSWORD|PWD|KEY|TOKEN|ROLE)[A-Za-z0-9_]*\}?/;
// Chargement des fichiers de cles par un programme (Next, dotenv, node --env-file).
const RE_CHARGEUR_CLES = /loadEnvConfig|@next\/env|\bdotenv\b|--env-file/i;
// Options du shell qui font entrer les fichiers caches dans « * ».
const RE_GLOB_CACHES = /dotglob|glob_?dots|globdots/i;
// La barriere elle-meme et les reglages de Claude Code.
const RE_BARRIERE = /securite-ia\/garde\.mjs|\.claude\/settings(?:\.local)?\.json/i;
const RE_ECRITURE_SHELL = /(?:^|[\s;&|(])(?:sed|perl|ruby)\s[^;&|]*-i|>|\btee\b|\bmv\b|\bcp\b|\brm\b|\bln\b|\bchmod\b|\btruncate\b|\bdd\b|\binstall\b|writeFile|appendFile|\bpatch\b|\bgit\s+(?:checkout|restore|apply|stash|reset)/i;

/** Règles qui valent pour un chemin, un motif ou une commande. */
function regleChemin(texte) {
  if (!texte) return null;
  if (RE_COFFRE.test(texte)) return "coffre Coffre-MAPA";
  if (RE_FICHIER_LOCAL.test(texte)) return "fichier de clés .env.local";
  if (RE_FICHIER_PROD.test(texte)) return "fichier de clés .env.production";
  if (RE_MAPA_ENV.test(texte)) return "fichier de clés mapa.env";
  return null;
}

/** Règles sur les noms de clés secrètes. */
function regleNomCle(texte) {
  if (!texte) return null;
  if (RE_SERVICE_ROLE.test(texte)) return "nom de clé secrète SERVICE_ROLE";
  if (RE_CLE_CHIFFREMENT.test(texte)) return "nom de clé secrète FIELD_ENCRYPTION_KEY";
  return null;
}

/** Règles sur le texte brut d'une commande shell (après retrait des guillemets). */
function regleTexteCommande(texte) {
  return (
    regleChemin(texte) ||
    regleNomCle(texte) ||
    (RE_PRINTENV.test(texte) ? "printenv" : null) ||
    (RE_PG_DUMP.test(texte) ? "pg_dump" : null) ||
    (RE_PROC_ENVIRON.test(texte) ? "lecture de /proc/environ" : null) ||
    (RE_VARIABLE_SECRETE.test(texte) ? "lecture d'une variable secrète" : null) ||
    (RE_CHARGEUR_CLES.test(texte) ? "chargement des fichiers de clés" : null) ||
    (RE_GLOB_CACHES.test(texte) ? "motif qui inclut les fichiers cachés" : null) ||
    (RE_BARRIERE.test(texte) && RE_ECRITURE_SHELL.test(texte) ? "modification de la barrière" : null)
  );
}

// ---------------------------------------------------------------------------
// Motifs glob : un motif qui peut désigner un fichier de clés est bloqué
// ---------------------------------------------------------------------------

const NOMS_FICHIERS_CLES = [
  ".env.local",
  ".env.production",
  ".env.development.local",
  ".env.production.local",
  ".env.test.local",
];

function contientGlob(s) {
  return /[*?[\]{}]/.test(s);
}

/** Expansion des accolades {a,b} (simple, avec limite). */
function expandAccolades(s, limite = 64) {
  const out = [];
  const pile = [s];
  while (pile.length && out.length < limite) {
    const cur = pile.pop();
    const debut = cur.indexOf("{");
    if (debut < 0) {
      out.push(cur);
      continue;
    }
    let prof = 0;
    let fin = -1;
    for (let i = debut; i < cur.length; i++) {
      if (cur[i] === "{") prof++;
      else if (cur[i] === "}") {
        prof--;
        if (prof === 0) {
          fin = i;
          break;
        }
      }
    }
    if (fin < 0) {
      out.push(cur);
      continue;
    }
    const interieur = cur.slice(debut + 1, fin);
    const parts = [];
    let p = 0;
    let acc = "";
    for (const ch of interieur) {
      if (ch === "{") p++;
      if (ch === "}") p--;
      if (ch === "," && p === 0) {
        parts.push(acc);
        acc = "";
      } else acc += ch;
    }
    parts.push(acc);
    if (parts.length < 2) {
      // {x} sans virgule : pas une expansion, on retire les accolades
      out.push(cur.slice(0, debut) + interieur + cur.slice(fin + 1));
      continue;
    }
    for (const part of parts) pile.push(cur.slice(0, debut) + part + cur.slice(fin + 1));
  }
  return out;
}

/** Un segment de glob vers une regex (le point initial doit être écrit). */
function segmentVersRegex(seg) {
  if (seg === "**") return null;
  let re = "";
  if (/^[*?[]/.test(seg)) re += "(?!\\.)";
  for (let i = 0; i < seg.length; i++) {
    const c = seg[i];
    if (c === "*") re += "[^/]*";
    else if (c === "?") re += "[^/]";
    else if (c === "[") {
      const fin = seg.indexOf("]", i + 2);
      if (fin < 0) {
        re += "\\[";
        continue;
      }
      let classe = seg.slice(i + 1, fin);
      if (classe.startsWith("!") || classe.startsWith("^")) classe = "^" + classe.slice(1);
      re += "[" + classe.replace(/\\/g, "\\\\") + "]";
      i = fin;
    } else re += c.replace(/[.+^$()|\\/]/g, "\\$&");
  }
  return re;
}

function segmentCorrespond(seg, nom) {
  if (seg === "**") return !nom.startsWith(".");
  try {
    return new RegExp("^" + segmentVersRegex(seg) + "$", "i").test(nom);
  } catch {
    return true; // motif illisible : prudence
  }
}

function cheminVersRegex(motif) {
  const segs = motif.split("/");
  const parts = segs.map((s) => (s === "**" ? null : segmentVersRegex(s)));
  let re = "^";
  for (let i = 0; i < parts.length; i++) {
    if (parts[i] === null) {
      re += "(?:[^/]*(?:/|$))*";
    } else {
      re += parts[i];
      if (i < parts.length - 1) re += "/";
    }
  }
  return new RegExp(re + "$", "i");
}

function aUneLettre(seg) {
  return /[A-Za-z0-9]/.test(seg.replace(/\[[^\]]*\]/g, ""));
}

/** Retourne une règle si le motif glob peut désigner un fichier de clés ou le coffre. */
function regleGlob(motif, ctx) {
  if (!motif) return null;
  // Qualificatif zsh « (D) » : le motif inclut les fichiers caches (.env.local).
  if (/[*?\]]\([^)]*D[^)]*\)$/.test(motif)) return "motif qui inclut les fichiers cachés";
  if (!contientGlob(motif)) return null;
  for (const variante of expandAccolades(motif)) {
    const direct = regleChemin(variante);
    if (direct) return direct;
    if (!contientGlob(variante)) continue;
    const segs = variante.split("/").filter((s) => s !== "");
    const dernier = segs[segs.length - 1] || "";
    for (const nom of NOMS_FICHIERS_CLES) {
      if (segmentCorrespond(dernier, nom)) return "motif glob vers un fichier de clés";
    }
    for (const seg of segs) {
      if (contientGlob(seg) && aUneLettre(seg)) {
        if (segmentCorrespond(seg, "Coffre-MAPA")) return "motif glob vers le coffre";
        if (segmentCorrespond(seg, "mapa.env")) return "motif glob vers un fichier de clés";
      }
    }
    // Chemin complet : ~/* ou ../../* peuvent atteindre le coffre
    const absolu = versAbsolu(variante, ctx);
    if (absolu) {
      try {
        const re = cheminVersRegex(absolu);
        const coffre = path.join(ctx.home, "Coffre-MAPA");
        if (re.test(coffre) || re.test(coffre + "/mapa.env")) return "motif glob vers le coffre";
        for (const nom of NOMS_FICHIERS_CLES) {
          if (re.test(path.join(ctx.cwd, nom))) return "motif glob vers un fichier de clés";
        }
      } catch {
        return "motif glob illisible";
      }
    }
  }
  return null;
}

function remplacerMaison(s, ctx) {
  return s
    .replace(/^~(?=\/|$)/, ctx.home)
    .replace(/\$\{HOME\}|\$HOME(?![\w])/g, ctx.home);
}

function versAbsolu(p, ctx) {
  if (!p) return null;
  const s = remplacerMaison(p, ctx);
  if (s.includes("$")) return null;
  return path.isAbsolute(s) ? path.normalize(s) : path.resolve(ctx.cwd, s);
}

/** Vérifie un chemin ou un motif (outils Read, Grep, Glob, Edit, Write...). */
function verifierChemin(p, ctx) {
  if (typeof p !== "string" || p === "") return null;
  const propre = p.replace(/\\/g, "");
  return regleChemin(p) || regleChemin(propre) || regleGlob(propre, ctx);
}

// ---------------------------------------------------------------------------
// Découpage d'une commande shell
// ---------------------------------------------------------------------------

const ECHAPPEMENTS_C = { n: "\n", t: "\t", r: "\r", a: "\x07", b: "\b", e: "\x1b", E: "\x1b", f: "\f", v: "\v", "\\": "\\", "'": "'", '"': '"', "?": "?" };

/** Lit une chaîne $'...' (bash) et renvoie [texte décodé, index de fin]. */
function lireAnsiC(src, i) {
  let out = "";
  while (i < src.length && src[i] !== "'") {
    if (src[i] === "\\" && i + 1 < src.length) {
      const c = src[i + 1];
      if (c === "x") {
        const m = /^[0-9a-fA-F]{1,2}/.exec(src.slice(i + 2));
        if (m) {
          out += String.fromCharCode(parseInt(m[0], 16));
          i += 2 + m[0].length;
          continue;
        }
      } else if (c === "u" || c === "U") {
        const m = /^[0-9a-fA-F]{1,8}/.exec(src.slice(i + 2));
        if (m) {
          out += String.fromCodePoint(parseInt(m[0], 16) % 0x110000);
          i += 2 + m[0].length;
          continue;
        }
      } else if (/[0-7]/.test(c)) {
        const m = /^[0-7]{1,3}/.exec(src.slice(i + 1));
        out += String.fromCharCode(parseInt(m[0], 8));
        i += 1 + m[0].length;
        continue;
      } else if (c in ECHAPPEMENTS_C) {
        out += ECHAPPEMENTS_C[c];
        i += 2;
        continue;
      }
      out += c;
      i += 2;
      continue;
    }
    out += src[i];
    i++;
  }
  return [out, i + 1];
}

/** Trouve la parenthèse fermante qui correspond à celle ouverte avant i. */
function finParenthese(src, i) {
  let prof = 1;
  while (i < src.length) {
    const c = src[i];
    if (c === "\\") {
      i += 2;
      continue;
    }
    if (c === "'") {
      const f = src.indexOf("'", i + 1);
      i = f < 0 ? src.length : f + 1;
      continue;
    }
    if (c === '"') {
      i++;
      while (i < src.length && src[i] !== '"') i += src[i] === "\\" ? 2 : 1;
      i++;
      continue;
    }
    if (c === "(") prof++;
    if (c === ")") {
      prof--;
      if (prof === 0) return i;
    }
    i++;
  }
  return src.length;
}

/** Extrait les $( ) et `...` d'un texte (corps de heredoc non protégé). */
function extraireSubstitutions(texte, sous) {
  for (let i = 0; i < texte.length; i++) {
    if (texte[i] === "\\") {
      i++;
      continue;
    }
    if (texte[i] === "$" && texte[i + 1] === "(") {
      const f = finParenthese(texte, i + 2);
      sous.push(texte.slice(i + 2, f));
      i = f;
    } else if (texte[i] === "`") {
      const f = texte.indexOf("`", i + 1);
      const fin = f < 0 ? texte.length : f;
      sous.push(texte.slice(i + 1, fin));
      i = fin;
    }
  }
}

/**
 * Découpe une commande shell en segments (commandes simples).
 * Chaque segment : { mots: [{ t, redir, cache }], apresPipe }.
 * Les $( ), `...`, <( ) sont rangés dans `sous` pour être analysés à part.
 */
function decouper(src) {
  const segments = [];
  const sous = [];
  let mots = [];
  let mot = null; // { t, redir, cache }
  let redirSuivante = false;
  let apresPipe = false;
  const heredocs = [];

  const finMot = () => {
    if (mot !== null) {
      mot.redir = mot.redir || false;
      mots.push(mot);
      mot = null;
    }
  };
  const debutMot = () => {
    if (mot === null) {
      mot = { t: "", redir: redirSuivante, cache: false };
      redirSuivante = false;
    }
  };
  const finSegment = (pipe) => {
    finMot();
    if (mots.length) segments.push({ mots, apresPipe });
    mots = [];
    apresPipe = pipe;
  };

  let i = 0;
  while (i < src.length) {
    const c = src[i];

    if (c === "\n") {
      finSegment(false);
      i++;
      // Corps des heredocs en attente : on les saute (texte, pas des commandes)
      while (heredocs.length) {
        const h = heredocs.shift();
        let corps = "";
        while (i < src.length) {
          let fin = src.indexOf("\n", i);
          if (fin < 0) fin = src.length;
          const ligne = src.slice(i, fin);
          i = fin + 1;
          const cmp = h.tirets ? ligne.replace(/^\t+/, "") : ligne;
          if (cmp === h.delim) break;
          corps += ligne + "\n";
        }
        if (!h.protege) extraireSubstitutions(corps, sous);
      }
      continue;
    }
    if (c === " " || c === "\t") {
      finMot();
      i++;
      continue;
    }
    if (c === "#" && mot === null) {
      while (i < src.length && src[i] !== "\n") i++;
      continue;
    }
    if (c === ";") {
      finSegment(false);
      i += src[i + 1] === ";" ? 2 : 1;
      continue;
    }
    if (c === "&") {
      if (src[i + 1] === ">") {
        finMot();
        i += src[i + 2] === ">" ? 3 : 2;
        redirSuivante = true;
        continue;
      }
      finSegment(false);
      i += src[i + 1] === "&" ? 2 : 1;
      continue;
    }
    if (c === "|") {
      if (src[i + 1] === "|") {
        finSegment(false);
        i += 2;
      } else {
        finSegment(true);
        i += src[i + 1] === "&" ? 2 : 1;
      }
      continue;
    }
    if ((c === "<" || c === ">") && src[i + 1] === "(") {
      const f = finParenthese(src, i + 2);
      sous.push(src.slice(i + 2, f));
      debutMot();
      mot.t += "/dev/fd/63";
      mot.cache = true;
      i = f + 1;
      continue;
    }
    if (c === "<" || c === ">") {
      // Un descripteur collé (2>, 1>) n'est pas un argument
      if (mot !== null && /^\d+$/.test(mot.t) && !mot.redir) mot = null;
      else finMot();
      if (c === "<" && src[i + 1] === "<" && src[i + 2] !== "<") {
        // heredoc
        i += 2;
        let tirets = false;
        if (src[i] === "-") {
          tirets = true;
          i++;
        }
        while (src[i] === " " || src[i] === "\t") i++;
        let delim = "";
        let protege = false;
        while (i < src.length && !/[\s;&|<>()]/.test(src[i])) {
          if (src[i] === "'" || src[i] === '"') {
            protege = true;
            const q = src[i];
            const f = src.indexOf(q, i + 1);
            delim += src.slice(i + 1, f < 0 ? src.length : f);
            i = f < 0 ? src.length : f + 1;
          } else if (src[i] === "\\") {
            protege = true;
            delim += src[i + 1] || "";
            i += 2;
          } else {
            delim += src[i];
            i++;
          }
        }
        heredocs.push({ delim, tirets, protege });
        continue;
      }
      i++;
      while (src[i] === ">" || src[i] === "<" || src[i] === "|") i++;
      if (src[i] === "&") {
        i++;
        while (/[\d-]/.test(src[i] || "")) i++;
        continue;
      }
      redirSuivante = true;
      continue;
    }
    if ((c === "(" || c === ")") && mot === null) {
      finSegment(false);
      i++;
      continue;
    }
    if (c === "\\") {
      if (src[i + 1] === "\n") {
        i += 2;
        continue;
      }
      debutMot();
      mot.t += src[i + 1] || "";
      i += 2;
      continue;
    }
    if (c === "'") {
      debutMot();
      const f = src.indexOf("'", i + 1);
      mot.t += src.slice(i + 1, f < 0 ? src.length : f);
      i = f < 0 ? src.length : f + 1;
      continue;
    }
    if (c === "$" && src[i + 1] === "'") {
      debutMot();
      const [texte, fin] = lireAnsiC(src, i + 2);
      mot.t += texte;
      i = fin;
      continue;
    }
    if (c === "$" && src[i + 1] === "(") {
      const f = finParenthese(src, i + 2);
      sous.push(src.slice(i + 2, f));
      debutMot();
      mot.t += "$(" + src.slice(i + 2, f) + ")";
      mot.cache = true;
      i = f + 1;
      continue;
    }
    if (c === "`") {
      const f = src.indexOf("`", i + 1);
      const fin = f < 0 ? src.length : f;
      sous.push(src.slice(i + 1, fin));
      debutMot();
      mot.t += "`" + src.slice(i + 1, fin) + "`";
      mot.cache = true;
      i = fin + 1;
      continue;
    }
    if (c === '"') {
      debutMot();
      i++;
      while (i < src.length && src[i] !== '"') {
        if (src[i] === "\\" && /["\\$`\n]/.test(src[i + 1] || "")) {
          if (src[i + 1] !== "\n") mot.t += src[i + 1];
          i += 2;
          continue;
        }
        if (src[i] === "$" && src[i + 1] === "(") {
          const f = finParenthese(src, i + 2);
          sous.push(src.slice(i + 2, f));
          mot.t += "$(" + src.slice(i + 2, f) + ")";
          mot.cache = true;
          i = f + 1;
          continue;
        }
        if (src[i] === "`") {
          const f = src.indexOf("`", i + 1);
          const fin = f < 0 ? src.length : f;
          sous.push(src.slice(i + 1, fin));
          mot.t += "`" + src.slice(i + 1, fin) + "`";
          mot.cache = true;
          i = fin + 1;
          continue;
        }
        mot.t += src[i];
        i++;
      }
      i++;
      continue;
    }
    debutMot();
    mot.t += c;
    i++;
  }
  finSegment(false);
  return { segments, sous };
}

// ---------------------------------------------------------------------------
// Analyse d'une commande simple
// ---------------------------------------------------------------------------

const MOTS_CLES = new Set(["{", "}", "!", "if", "then", "else", "elif", "fi", "do", "done", "while", "until", "time", "[[", "]]"]);
const RE_AFFECTATION = /^[A-Za-z_][A-Za-z0-9_]*\+?=/;
const SHELLS = new Set(["bash", "sh", "zsh", "dash", "ksh", "fish", "csh", "tcsh"]);
const RESEAU = new Set([
  "curl", "wget", "http", "https", "httpie", "xh", "nc", "ncat", "telnet", "openssl",
  "psql", "node", "deno", "bun", "python", "python2", "python3", "ruby", "perl", "php",
  "tsx", "ts-node", "aria2c", "lynx", "links", "w3m", "pg_restore",
]);
const ENVELOPPES_SIMPLES = new Set(["command", "builtin", "nohup", "caffeinate", "unbuffer", "chronic", "stdbuf", "ionice", "nice", "doas", "exec", "sudo", "time", "gtime", "then"]);
const OPTIONS_AVEC_VALEUR = {
  sudo: ["-u", "-g", "-h", "-p", "-C", "-D", "-r", "-t", "-U", "-T"],
  doas: ["-u", "-C"],
  nice: ["-n"],
  ionice: ["-c", "-n", "-p"],
  exec: ["-a"],
  stdbuf: ["-i", "-o", "-e"],
  timeout: ["-s", "-k", "--signal", "--kill-after"],
  gtimeout: ["-s", "-k", "--signal", "--kill-after"],
  xargs: ["-I", "-i", "-n", "-L", "-l", "-P", "-s", "-E", "-e", "-d", "-a", "-J", "-R", "-S"],
  watch: ["-n", "--interval", "-d"],
  npx: ["-p", "--package", "-c", "--call"],
  env: ["-u", "--unset", "-C", "--chdir", "-P", "-S", "--split-string"],
};

function nomCommande(t) {
  return path.basename(t.replace(/\/+$/, "")).toLowerCase();
}

/** Saute les options d'une enveloppe, renvoie l'index du premier mot utile. */
function sauterOptions(args, i, cmd) {
  const avecValeur = OPTIONS_AVEC_VALEUR[cmd] || [];
  while (i < args.length) {
    const a = args[i];
    if (a === "--") return i + 1;
    if (!a.startsWith("-") || a === "-") break;
    if (avecValeur.includes(a)) i += 2;
    else i += 1;
  }
  return i;
}

function contient(p, cible, ctx) {
  const abs = versAbsolu(p, ctx);
  if (!abs) return true; // chemin non résolu ($VAR) : prudence
  return cible === abs || cible.startsWith(abs.endsWith("/") ? abs : abs + "/");
}
/** Dossier qui contient le coffre (pas cache : lu meme par rg sans --hidden). */
function contientCoffre(p, ctx) {
  return contient(p, path.join(ctx.home, "Coffre-MAPA"), ctx);
}
function estCibleLarge(p, ctx) {
  return contient(p, path.join(ctx.cwd, ".env.local"), ctx) || contientCoffre(p, ctx);
}
/** Motif de nom (find -name, grep --include, rg -g) qui peut designer un fichier de cles, point initial compris. */
function motifVersCles(motif) {
  const m = String(motif).replace(/^!/, "");
  if (String(motif).startsWith("!")) return true; // exclusion : ne restreint rien
  const base = m.split("/").pop() || m;
  let re = "";
  for (const c of base) re += c === "*" ? ".*" : c === "?" ? "." : c.replace(/[.+^$()|\\[\]{}]/g, "\\$&");
  try {
    const r = new RegExp("^" + re + "$", "i");
    return [...NOMS_FICHIERS_CLES, "mapa.env"].some((n) => r.test(n));
  } catch {
    return true;
  }
}

/** grep -r / rg sur un dossier qui contient .env.local (fichiers caches) ou le coffre. */
function regleRechercheLarge(cmd, args, ctx) {
  const estGrep = ["grep", "egrep", "fgrep", "ggrep"].includes(cmd);
  const estRg = cmd === "rg" || cmd === "ag";
  if (!estGrep && !estRg) return null;
  let recursif = false;
  let cache = !estRg; // rg/ag ignorent les fichiers cachés par défaut
  let parType = false;
  const inclus = [];
  let motifDonne = false;
  const positionnels = [];
  const valeur = new Set(["-e", "-f", "-m", "-A", "-B", "-C", "-d", "-D", "-g", "-t", "-T", "--glob", "--iglob", "--type", "--regexp", "--file", "--max-count", "--include", "--exclude", "--exclude-dir"]);
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === "--") {
      positionnels.push(...args.slice(i + 1));
      break;
    }
    if (a.startsWith("--")) {
      if (a === "--recursive" || a === "--dereference-recursive") recursif = true;
      if (a === "--hidden" || a === "--unrestricted") cache = true;
      if (a.startsWith("--include=")) inclus.push(a.slice(10));
      else if (a === "--include") inclus.push(args[i + 1] ?? "*");
      if (/^--i?glob=/.test(a)) inclus.push(a.slice(a.indexOf("=") + 1));
      else if (a === "--glob" || a === "--iglob") inclus.push(args[i + 1] ?? "*");
      if (a.startsWith("--type")) parType = true;
      if (a.startsWith("--regexp") || a.startsWith("--file")) motifDonne = true;
      if (valeur.has(a)) i++;
      continue;
    }
    if (a.startsWith("-") && a.length > 1) {
      const lettres = a.slice(1);
      if (/[rR]/.test(lettres) && estGrep) recursif = true;
      if (estRg && (/uu/.test(lettres) || lettres.includes("."))) cache = true;
      if (cmd === "ag" && /u/.test(lettres)) cache = true;
      if (/^[ef]$/.test(lettres) || /[ef]$/.test(lettres)) motifDonne = true;
      if (estRg && /^g$/.test(lettres)) inclus.push(args[i + 1] ?? "*");
      if (estRg && /^g./.test(lettres)) inclus.push(lettres.slice(1));
      if (/^[tT]$/.test(lettres)) parType = true;
      if (valeur.has(a) || /[efmABCdDgtT]$/.test(lettres)) i++;
      continue;
    }
    positionnels.push(a);
  }
  if (estRg) recursif = true;
  if (!recursif) return null;
  // Restreint seulement si chaque motif inclus exclut les fichiers de cles
  // (« --include=*.ts »). « --include=* » ou « --exclude=x » ne restreignent rien.
  const restreint = parType || (inclus.length > 0 && inclus.every((m) => !motifVersCles(m)));
  const chemins = motifDonne ? positionnels : positionnels.slice(1);
  const cibles = chemins.length ? chemins : ["."];
  for (const c of cibles) {
    if (contientGlob(c)) continue; // traité par regleGlob
    if (!restreint && contientCoffre(c, ctx)) return "recherche récursive vers le coffre";
    if (cache && !restreint && estCibleLarge(c, ctx)) return "recherche récursive large";
  }
  return null;
}

/** find -exec sur un dossier qui contient des fichiers de cles, sans nom qui les exclut. */
function regleFind(args, ctx) {
  const exec = args.some((a) => ["-exec", "-execdir", "-ok", "-okdir", "-delete", "-fprint", "-fls"].includes(a));
  if (!exec) return null;
  const departs = [];
  for (const a of args) {
    if (a.startsWith("-") || a === "(" || a === "!") break;
    departs.push(a);
  }
  const noms = [];
  for (let k = 0; k < args.length; k++) if (["-name", "-iname", "-path", "-ipath", "-wholename"].includes(args[k])) noms.push(args[k + 1] ?? "*");
  if (noms.length && noms.every((n) => !motifVersCles(n))) return null;
  for (const d of departs.length ? departs : ["."]) if (estCibleLarge(d, ctx)) return "find -exec sur un dossier qui contient des clés";
  return null;
}

const COPIEURS = new Set(["tar", "gtar", "bsdtar", "zip", "7z", "7za", "cp", "gcp", "rsync", "ditto", "scp", "cpio", "pax", "rclone", "gzip", "base64", "xxd", "od", "hexdump"]);
/** Copie ou archive d'un dossier qui contient le coffre ou .env.local. */
function regleCopieLarge(cmd, args, ctx) {
  if (!COPIEURS.has(cmd)) return null;
  for (const a of args) {
    // Destination ($TMPDIR/x.tgz) ou option : seuls les chemins connus comptent.
    if (a.startsWith("-") || contientGlob(a) || (a.includes("$") && !/\$\{?HOME\b/.test(a))) continue;
    if (estCibleLarge(a, ctx)) return "copie d'un dossier qui contient des clés";
  }
  return null;
}

/**
 * Analyse une commande simple (liste de mots déjà décodés).
 * Renvoie une règle ou null. Les enveloppes (sudo, npx, env X=1...) sont
 * retirées et la commande réelle est analysée à son tour.
 */
function analyserCommande(motsBruts, ctx, prof, apresPipe) {
  if (prof > PROFONDEUR_MAX) return "imbrication trop profonde";
  let mots = motsBruts.filter((m) => !m.redir);
  // Mots-clés et affectations en tête
  while (mots.length && (MOTS_CLES.has(mots[0].t) || RE_AFFECTATION.test(mots[0].t))) mots = mots.slice(1);
  if (!mots.length) return null;
  const premier = mots[0];
  if (premier.cache) return "commande cachée dans une substitution";
  const args = mots.slice(1).map((m) => m.t);
  const cmd = nomCommande(premier.t);
  const suite = (debut) =>
    debut < args.length ? analyserCommande(mots.slice(debut + 1), ctx, prof + 1, false) : null;

  if (cmd === "") return null;

  // Enveloppes
  if (ENVELOPPES_SIMPLES.has(cmd)) {
    if (cmd === "command" && (args[0] === "-v" || args[0] === "-V")) return null;
    return suite(sauterOptions(args, 0, cmd));
  }
  if (cmd === "timeout" || cmd === "gtimeout") {
    const i = sauterOptions(args, 0, cmd);
    return suite(i + 1);
  }
  if (cmd === "xargs") return suite(sauterOptions(args, 0, cmd));
  if (cmd === "watch") {
    const i = sauterOptions(args, 0, cmd);
    return i < args.length ? analyserShell(args.slice(i).join(" "), ctx, prof + 1) : null;
  }
  if (cmd === "env") {
    let i = 0;
    while (i < args.length) {
      const a = args[i];
      if (a === "--") {
        i++;
        break;
      }
      if (a === "-S" || a === "--split-string") {
        return args[i + 1] !== undefined
          ? analyserShell(args.slice(i + 1).join(" "), ctx, prof + 1)
          : "commande env seule";
      }
      if (a.startsWith("-S") && a.length > 2) return analyserShell([a.slice(2), ...args.slice(i + 1)].join(" "), ctx, prof + 1);
      if (a === "-" || a.startsWith("-")) {
        i += OPTIONS_AVEC_VALEUR.env.includes(a) ? 2 : 1;
        continue;
      }
      if (RE_AFFECTATION.test(a)) {
        i++;
        continue;
      }
      break;
    }
    while (i < args.length && RE_AFFECTATION.test(args[i])) i++;
    if (i >= args.length) return "commande env seule";
    return suite(i);
  }
  if (cmd === "npx" || cmd === "bunx" || cmd === "pnpx") {
    for (let k = 0; k < args.length; k++) {
      if (args[k] === "-c" || args[k] === "--call") return args[k + 1] !== undefined ? analyserShell(args[k + 1], ctx, prof + 1) : null;
    }
    return suite(sauterOptions(args, 0, "npx"));
  }
  if (cmd === "pnpm" || cmd === "yarn" || cmd === "bun" || cmd === "npm") {
    let i = 0;
    while (i < args.length && args[i].startsWith("-")) i += args[i] === "-C" || args[i] === "--dir" || args[i] === "--filter" || args[i] === "-F" || args[i] === "--prefix" || args[i] === "-w" || args[i] === "--workspace" ? 2 : 1;
    const sousCmd = (args[i] || "").toLowerCase();
    if (["dlx", "exec", "x"].includes(sousCmd)) {
      for (let k = i + 1; k < args.length; k++) {
        if (args[k] === "-c" || args[k] === "--call" || args[k] === "--shell-mode") {
          const s = args.slice(k + 1).join(" ");
          return s ? analyserShell(s, ctx, prof + 1) : null;
        }
      }
      return suite(sauterOptions(args, i + 1, "npx"));
    }
    if (cmd === "npm") return null;
    // pnpm supabase / yarn supabase : le binaire local est lancé directement
    return i < args.length ? suite(i) : null;
  }
  if (SHELLS.has(cmd)) {
    for (let k = 0; k < args.length; k++) {
      const a = args[k];
      if (!a.startsWith("-") || a === "-" || a === "--") break;
      if (/^-[a-zA-Z]*c[a-zA-Z]*$/.test(a)) {
        return args[k + 1] !== undefined ? analyserShell(args[k + 1], ctx, prof + 1) : null;
      }
      if (a === "-o" || a === "+o" || a === "-O") k++;
    }
    const nonOptions = args.filter((a) => !a.startsWith("-") && !a.startsWith("+"));
    if (nonOptions.length === 0 && apresPipe) return "shell sans commande visible";
    return null;
  }
  if (cmd === "eval") return analyserShell(args.join(" "), ctx, prof + 1);
  if (cmd === "find") {
    const rf = regleFind(args, ctx);
    if (rf) return rf;
    for (let k = 0; k < args.length; k++) {
      if (["-exec", "-execdir", "-ok", "-okdir"].includes(args[k])) {
        let f = k + 1;
        while (f < args.length && args[f] !== ";" && args[f] !== "+") f++;
        const r = analyserCommande(mots.slice(k + 2, f + 1), ctx, prof + 1, false);
        if (r) return r;
        k = f;
      }
    }
    return null;
  }

  // Commandes interdites
  if (cmd === "printenv") return "printenv";
  if (cmd === "pg_dump" || cmd === "pg_dumpall") return "pg_dump";
  if (cmd === "supabase") return "commande supabase";
  if (cmd === "vercel" || cmd === "vc") {
    const sc = args.find((a) => !a.startsWith("-"));
    if (sc === "env" || sc === "pull") return "vercel env";
    return null;
  }
  if (cmd === "export" && args.every((a) => a.startsWith("-"))) return "export -p (liste des variables)";
  if ((cmd === "declare" || cmd === "typeset") && args.every((a) => a.startsWith("-"))) return "export -p (liste des variables)";
  if (cmd === "set" && args.length === 0) return "export -p (liste des variables)";
  if (cmd === "ps" && args.some((a) => /^-?[a-zA-Z]*[eE][a-zA-Z]*$/.test(a))) return "ps avec environnement";
  if (cmd === "compgen" && args.some((a) => /^-[a-zA-Z]*[ev]/.test(a))) return "export -p (liste des variables)";
  const copie = regleCopieLarge(cmd, args, ctx);
  if (copie) return copie;

  // Base de données : seule la base de test locale est permise
  const texteSegment = motsBruts.map((m) => m.t).join(" ");
  if (RESEAU.has(cmd) || /fetch\s*\(/.test(texteSegment)) {
    if (RE_SUPABASE_CO.test(texteSegment)) return "appel réseau vers supabase.co";
  }
  if (cmd === "psql") {
    if (!texteSegment.includes("/var/tmp/pg49") && !texteSegment.includes("5499")) return "psql hors base de test";
  }

  return regleRechercheLarge(cmd, args, ctx);
}

/** Remplace $VAR et ${VAR} par les valeurs affectées plus tôt dans la commande. */
function remplacerVariables(t, vars, ctx) {
  let s = t.replace(/^~(?=\/|$)/, ctx.home);
  s = s.replace(/\$\{([A-Za-z_][A-Za-z0-9_]*)\}|\$([A-Za-z_][A-Za-z0-9_]*)/g, (m, a, b) => {
    const nom = a || b;
    if (nom === "HOME") return ctx.home;
    return Object.prototype.hasOwnProperty.call(vars, nom) ? vars[nom] : m;
  });
  return s;
}

/** Analyse complète d'une chaîne shell. */
function analyserShell(src, ctx, prof = 0) {
  if (prof > PROFONDEUR_MAX) return "imbrication trop profonde";
  if (typeof src !== "string" || src.trim() === "") return null;

  // 1. Texte à plat (guillemets et antislashs retirés) : contournements simples
  const plat = src.replace(/['"\\]/g, "");
  const r1 = regleTexteCommande(src) || regleTexteCommande(plat);
  if (r1) return r1;

  // 2. Découpage
  const { segments, sous } = decouper(src);
  for (const s of sous) {
    const r = analyserShell(s, ctx, prof + 1);
    if (r) return r;
  }
  const vars = {};
  // Dossier courant suivi de segment en segment (« cd ~ && cat */* »).
  ctx = { ...ctx };
  for (const seg of segments) {
    for (const m of seg.mots) {
      const aff = /^([A-Za-z_][A-Za-z0-9_]*)\+?=(.*)$/s.exec(m.t);
      if (aff) vars[aff[1]] = aff[2];
    }
    const mots = seg.mots.map((m) => ({ ...m, t: remplacerVariables(m.t, vars, ctx) }));
    for (const m of mots) {
      const candidats = [m.t];
      const eg = m.t.indexOf("=");
      if (eg > 0) candidats.push(m.t.slice(eg + 1));
      for (const c of candidats) {
        const r = regleTexteCommande(c) || regleGlob(c, ctx);
        if (r) return r;
      }
    }
    const r = analyserCommande(mots, ctx, prof, seg.apresPipe);
    if (r) return r;
    const utiles = mots.filter((m) => !m.redir && !RE_AFFECTATION.test(m.t));
    const c0 = utiles[0] ? nomCommande(utiles[0].t) : "";
    if (c0 === "cd" || c0 === "pushd" || c0 === "chdir") {
      const cible = utiles.slice(1).find((m) => !m.t.startsWith("-"))?.t;
      // Cible inconnue ($VAR, -) : on suppose le dossier personnel (prudence).
      ctx.cwd = cible && cible !== "-" ? versAbsolu(cible, ctx) ?? ctx.home : ctx.home;
    }
  }
  return null;
}

// ---------------------------------------------------------------------------
// Point d'entrée pur
// ---------------------------------------------------------------------------

/**
 * Vérifie un appel d'outil PreToolUse.
 * @param {any} appel { tool_name, tool_input, cwd? }
 * @returns {{ bloque: boolean, regle?: string }}
 */
export function verifier(appel) {
  if (!appel || typeof appel !== "object") return { bloque: false };
  const entree = appel.tool_input;
  if (!entree || typeof entree !== "object") return { bloque: false };
  const ctx = {
    cwd: typeof appel.cwd === "string" && appel.cwd ? appel.cwd : process.cwd(),
    home: os.homedir(),
  };
  try {
    if (typeof entree.command === "string") {
      const r = analyserShell(entree.command, ctx, 0);
      if (r) return { bloque: true, regle: r };
    }
    const chemins = [entree.file_path, entree.path, entree.notebook_path];
    for (const p of chemins) {
      const r = verifierChemin(p, ctx);
      if (r) return { bloque: true, regle: r };
    }
    for (const motif of [entree.pattern, entree.glob]) {
      if (typeof motif !== "string") continue;
      const propre = motif.replace(/\\/g, "");
      const r = regleChemin(motif) || regleChemin(propre) || regleNomCle(motif) || regleNomCle(propre) || regleGlob(propre, ctx);
      if (r) return { bloque: true, regle: r };
    }
    // Grep (rg) lit tout dossier non cache : le dossier qui contient le coffre est refuse.
    if (appel.tool_name === "Grep" && contientCoffre(typeof entree.path === "string" && entree.path ? entree.path : ctx.cwd, ctx)) {
      const restreint = (typeof entree.glob === "string" && !motifVersCles(entree.glob)) || typeof entree.type === "string";
      if (!restreint) return { bloque: true, regle: "recherche récursive vers le coffre" };
    }
    // La barriere et les reglages de Claude Code ne sont modifies que par Julien.
    if (["Edit", "Write", "MultiEdit", "NotebookEdit"].includes(appel.tool_name)) {
      for (const p of [entree.file_path, entree.notebook_path]) {
        if (typeof p === "string" && RE_BARRIERE.test(versAbsolu(p, ctx) ?? p)) return { bloque: true, regle: "modification de la barrière" };
      }
    }
    // Glob : dossier + motif ensemble (ex. path ~ et pattern */mapa.env)
    if (typeof entree.pattern === "string" && typeof entree.path === "string" && appel.tool_name === "Glob") {
      const r = regleGlob(entree.path.replace(/\/+$/, "") + "/" + entree.pattern, ctx);
      if (r) return { bloque: true, regle: r };
    }
  } catch {
    return { bloque: true, regle: "erreur interne de la barrière" };
  }
  return { bloque: false };
}

export function messageRefus(regle) {
  return `Barrière IA : accès refusé (règle : ${regle}). Les IA ne lisent jamais les clés ni les données réelles.`;
}

// ---------------------------------------------------------------------------
// Lancement direct (hook)
// ---------------------------------------------------------------------------

function lanceDirectement() {
  try {
    return process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
  } catch {
    return false;
  }
}

if (lanceDirectement()) {
  let brut = "";
  try {
    brut = readFileSync(0, "utf8");
  } catch {
    process.exit(0);
  }
  let appel;
  try {
    appel = JSON.parse(brut);
  } catch {
    process.exit(0); // JSON illisible : on ne casse jamais Claude Code
  }
  const res = verifier(appel);
  if (res.bloque) {
    process.stderr.write(messageRefus(res.regle) + "\n");
    process.exit(2);
  }
  process.exit(0);
}
