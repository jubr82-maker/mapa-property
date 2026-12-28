// Regle du 10 dec. 2026 : aucun outil de controle ou de capture n'accede a
// l'admin reel (vraies donnees clients), meme en local, meme en lecture.
// Echoue si un script de scripts/controle-visuel ou de scripts/captures-2b
// contient une session (storageState), la page de connexion de l'admin
// (/admin/login), une connexion (signIn), une cle de service Supabase, ou
// charge les variables d'environnement du projet (.env), ou encore si
// l'outil de controle garde un mode « connexion » ou « admin ».
// Lancement : node --import tsx scripts/test-regle-admin.mts
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { refusEnvoi } from "./test-helpers/confirmer-envoi.mjs";

const root = join(import.meta.dirname, "..");
// Dossiers d'outils de capture : trouves dans scripts/, aucun nom ecrit a la
// main (audit H21 : scripts/captures-nuit n'etait pas lu).
const DOSSIERS = readdirSync(join(root, "scripts")).filter((d) => /^(captures|controle)-/.test(d) && statSync(join(root, "scripts", d)).isDirectory()).map((d) => `scripts/${d}`);

const lister = (d: string): string[] =>
  readdirSync(join(root, d)).flatMap((f) => {
    const p = `${d}/${f}`;
    if (statSync(join(root, p)).isDirectory()) return f === "output" || f === "node_modules" ? [] : lister(p);
    return /\.(mjs|js|cjs|ts|tsx|mts|jsx)$/.test(p) && !/\.tmp\./.test(p) ? [p] : [];
  });
const fichiers = DOSSIERS.flatMap(lister);

// Motifs interdits, commentaires compris : un commentaire qui explique comment
// se connecter est aussi une invitation a le faire.
const INTERDITS: [string, RegExp][] = [
  ["session enregistree (storageState)", /storageState/i],
  ["page de connexion de l'admin (/admin/login)", /\/admin\/login/i],
  ["connexion (signIn)", /signIn/i],
  ["cle de service Supabase", /SERVICE_ROLE|service_role|serviceRole|supabaseService|sb_secret_/i],
  ["client Supabase", /createClient|createSupabase|supabaseServer|@supabase\//],
  ["variables d'environnement du projet (.env)", /dotenv|loadEnvConfig|\.env\.local|--env-file/],
  ["page de double authentification de l'admin (/admin/mfa)", /\/admin\/mfa/i],
];

let ok = 0;
let ko = 0;
/** Montres a la fin, pour ne pas se perdre dans la longue liste des reussites. */
const echecs: string[] = [];
const check = (nom: string, cond: boolean, detail = "") => {
  if (cond) {
    ok++;
    // La liste complete des reussites : ajouter --tout.
    if (process.argv.includes("--tout")) console.log(`  OK    ${nom}`);
  } else {
    ko++;
    echecs.push(`  ECHEC ${nom}${detail ? `\n        ${detail}` : ""}`);
  }
};

check("scripts lus (au moins controler.mjs, regles.mjs, construire.tsx, capturer.mjs)", ["scripts/controle-visuel/controler.mjs", "scripts/controle-visuel/regles.mjs", "scripts/captures-2b/construire.tsx", "scripts/captures-2b/capturer.mjs"].every((f) => fichiers.includes(f)), fichiers.join(", "));

/** Fausse base, variables du terminal retirees et connexions refusees : rien de reel n'est a portee. */
const HORS_LIGNE = [/installFakeSupabase\(\)/, /for \(const k of Object\.keys\(process\.env\)\) if \(!SYSTEME\.test\(k\)\) delete process\.env\[k\];/, /Socket\.prototype\.connect = function/, /throw new Error\("Reseau interdit dans les captures"\)/];
for (const f of fichiers) {
  // « aucun .env.local » : le fichier dit justement qu'il ne s'en sert pas.
  const src = readFileSync(join(root, f), "utf8").replaceAll("aucun .env.local", "");
  const horsLigne = HORS_LIGNE.every((re) => re.test(src));
  if (/supabaseService|from ["']@\/app\/admin|import\("@\/app\//.test(src)) check(`${f} : fausse base, aucune cle, aucune connexion`, horsLigne || f.startsWith("scripts/captures-2b/"));
  for (const [nom, re] of INTERDITS) {
    // La fausse base remplace la vraie : le nom de la fonction du site est alors permis.
    const m = (horsLigne ? src.replaceAll("supabaseService", "") : src).match(re);
    check(`${f} : pas de ${nom}`, !m, m ? `trouve : « ${m[0]} »` : "");
  }
}

// Outil de controle : seulement public, html et tout ; tout = public + html.
const ctl = readFileSync(join(root, "scripts/controle-visuel/controler.mjs"), "utf8");
const modes = ctl.match(/const MODES = \[([^\]]*)\]/);
check("controler.mjs : modes public, html, tout et rien d'autre", !!modes && modes[1].replace(/\s/g, "") === '"public","html","tout"', modes?.[1] ?? "liste MODES absente");
check("controler.mjs : aucun mode connexion ni admin", !/mode === "(connexion|admin)"/.test(ctl));
check("controler.mjs : aucune liste de pages /admin a ouvrir", !/["'`]\/admin\//.test(ctl));
check("controler.mjs : requetes vers /admin et /api/admin bloquees", /if \(estAdmin\(u\)\) return r\.abort\(\);/.test(ctl));
check("controler.mjs : navigateur toujours invisible", !/headless:\s*false/.test(ctl));
for (const f of fichiers) {
  const src = readFileSync(join(root, f), "utf8");
  check(`${f} : pas de navigateur visible`, !/headless:\s*false/.test(src));
}

// D37 (28 dec. 2026) : tous les scripts qui ouvrent un navigateur, ou qu'ils
// soient. Envoyer un vrai formulaire ou se servir d'une session de l'admin
// demande une confirmation de Julien, AVANT l'ouverture du navigateur.
check("dossiers de captures lus", ["scripts/captures-2b", "scripts/captures-nuit", "scripts/controle-visuel"].every((d) => DOSSIERS.includes(d)), DOSSIERS.join(", "));
const NAVIGATEUR = /from ["'](?:@playwright\/test|playwright(?:-core)?)["']/;
const ENVOI = /waitForResponse\(|\.post\(|\btype=\\?["']?email|\/api\/(?:lead|contact|estimate|nda|liste-attente|arcova|offmarket)/;
const SESSION = /storageState|ADMIN_STATE|\/admin\/login/;
/** Requetes des formulaires coupees dans la page : rien ne peut partir. */
const COUPE = /route\(["'`]\*\*\/api\/(?:estimate|lead)[^\n]*abort\(\)/;
const navigateurs = lister("scripts").filter((f) => NAVIGATEUR.test(readFileSync(join(root, f), "utf8")));
check("scripts a navigateur trouves (au moins 50)", navigateurs.length >= 50, `${navigateurs.length}`);
const sensibles = navigateurs.filter((f) => {
  const src = readFileSync(join(root, f), "utf8").replace(/^\s*(?:\/\/|\*).*$/gm, "");
  return SESSION.test(src) || (ENVOI.test(src) && !COUPE.test(src));
});
check("preuves qui envoient ou ouvrent l'admin : bien reconnues", ["bug5", "bug7", "t3", "t4", "pol2-6", "etape1c"].every((n) => sensibles.includes(`scripts/proof-${n}.mjs`)), sensibles.join(", "));
for (const f of sensibles) {
  const src = readFileSync(join(root, f), "utf8");
  const c = src.search(/^\s*(?:if \([^\n]*\) )?confirmerEnvoi\(/m);
  const l = src.search(/chromium\.launch\(/);
  check(`${f} : confirmation de Julien avant l'ouverture du navigateur`, c >= 0 && l >= 0 && c < l);
}
check("confirmation : refusee sans l'option, avec une autre adresse, ou vers un site en ligne", [
  refusEnvoi("http://localhost:3001", []),
  refusEnvoi("http://localhost:3001", ["--confirmer-envoi"]),
  refusEnvoi("http://localhost:3001", ["--confirmer-envoi=localhost:3000"]),
  refusEnvoi("https://mapaproperty.lu", ["--confirmer-envoi=mapaproperty.lu"]),
  refusEnvoi("pas une adresse", ["--confirmer-envoi=localhost:3001"]),
].every((r) => typeof r === "string") && refusEnvoi("http://localhost:3001/fr", ["--confirmer-envoi=localhost:3001"]) === null);
// Essai reel : lance sans confirmation, le script s'arrete tout de suite (code 2).
for (const f of ["scripts/proof-bug5.mjs", "scripts/proof-t3.mjs"]) {
  const r = spawnSync(process.execPath, ["--import", "./scripts/test-helpers/no-network.mjs", f], { cwd: root, encoding: "utf8", timeout: 60_000 });
  check(`${f} : lance seul, il s'arrete avant tout envoi`, r.status === 2 && /^ARRET/.test(r.stderr), `code ${r.status}`);
}

if (echecs.length) console.log(`\n${echecs.join("\n")}`);
console.log(`\n${ok} OK, ${ko} echec(s)`);
if (ko) process.exit(1);
