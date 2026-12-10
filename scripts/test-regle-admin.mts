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

const root = join(import.meta.dirname, "..");
const DOSSIERS = ["scripts/controle-visuel", "scripts/captures-2b"];

const fichiers = DOSSIERS.flatMap((d) =>
  readdirSync(join(root, d))
    .map((f) => `${d}/${f}`)
    .filter((p) => statSync(join(root, p)).isFile() && /\.(mjs|js|cjs|ts|tsx|mts)$/.test(p)),
);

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
const check = (nom: string, cond: boolean, detail = "") => {
  if (cond) {
    ok++;
    console.log(`  OK    ${nom}`);
  } else {
    ko++;
    console.log(`  ECHEC ${nom}${detail ? `\n        ${detail}` : ""}`);
  }
};

check("scripts lus (au moins controler.mjs, regles.mjs, construire.tsx, capturer.mjs)", ["scripts/controle-visuel/controler.mjs", "scripts/controle-visuel/regles.mjs", "scripts/captures-2b/construire.tsx", "scripts/captures-2b/capturer.mjs"].every((f) => fichiers.includes(f)), fichiers.join(", "));

for (const f of fichiers) {
  const src = readFileSync(join(root, f), "utf8");
  for (const [nom, re] of INTERDITS) {
    const m = src.match(re);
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

console.log(`\n${ok} OK, ${ko} echec(s)`);
if (ko) process.exit(1);
