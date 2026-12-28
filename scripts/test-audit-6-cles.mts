// Audit du 28 decembre 2026, lot 6 : recherche de cles (D1, D2).
// Sans reseau, sans fichier de cles : valeurs tirees au hasard a chaque
// passage, depots git jetables dans le dossier temporaire.
// Lancement :
//   node --import ./scripts/test-helpers/no-network.mjs --import tsx scripts/test-audit-6-cles.mts
import { strict as assert } from "node:assert";
import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdirSync, mkdtempSync, readFileSync, unlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import * as motifs from "../lib/security/motifs-cles.mjs";

const root = join(import.meta.dirname, "..");
let reussis = 0;
let echecs = 0;
const test = async (nom: string, fn: () => void | Promise<void>) => {
  try {
    await fn();
    reussis++;
    console.log(`OK   ${nom}`);
  } catch (e) {
    echecs++;
    console.log(`FAIL ${nom}\n     ${e instanceof Error ? e.message : String(e)}`);
  }
};
const alea = (n = 32) => randomBytes(n).toString("hex");
const chercher = motifs.chercherCles as (t: string, o?: { publie?: boolean }) => string[];

// ---------------------------------------------------------------------------
// D1
// ---------------------------------------------------------------------------
const NOMS_D1 = ["R2_BACKUP_ACCESS_KEY_ID", "R2_BACKUP_SECRET_ACCESS_KEY", "IONOS_IMAP_PASSWORD", "VAPID_PRIVATE_KEY", "CRON_SECRET", "ALERTES_CRON_SECRET", "REVALIDATE_SECRET", "TURNSTILE_SECRET_KEY", "TRACKING_IP_SALT", "APIMO_TOKEN", "PAGESPEED_API_KEY", "GA4_SERVICE_ACCOUNT_KEY", "GOOGLE_SERVICE_ACCOUNT_KEY", "CLOUDFLARE_API_TOKEN", "VERCEL_API_TOKEN"];
await test("D1 : chaque secret du projet est reconnu, sous trois ecritures", () => {
  for (const n of [...NOMS_D1, "SMTP_PASSWORD", "FIELD_ENCRYPTION_KEY", "BACKUP_ENCRYPTION_KEY", "KYC_OFFLINE_KEY", "ANTHROPIC_API_KEY", "SUPABASE_SERVICE_ROLE_KEY", "R2_SECRET_ACCESS_KEY", "R2_ACCESS_KEY_ID"]) {
    for (const t of [`${n}=${alea()}`, `${n}: "${alea()}"`, `"${n}" :\n  '${alea()}'`]) assert.equal(chercher(t).length, 1, `${n} : ${t.slice(n.length, n.length + 4)}`);
  }
});
await test("D1 : adresse de la base avec mot de passe et jeton de compte Supabase", () => {
  const adresse = (passe: string) => ["postgresql:", "", `postgres.ref:${passe}@hote.invalid:5432/postgres`].join("/");
  assert.deepEqual(chercher(adresse(alea(8))), ["adresse_base_avec_mot_de_passe"]);
  assert.deepEqual(chercher(adresse(alea(8)), { publie: true }), ["adresse_base_avec_mot_de_passe"], "vu aussi dans le code publie");
  for (const modele of ["[MOT-DE-PASSE]", "<mot de passe>", "${process.env.X}", "PASSWORD", "********"]) assert.deepEqual(chercher(adresse(modele)), [], modele);
  assert.deepEqual(chercher(["sbp", alea(20)].join("_")), ["jeton_compte_supabase"]);
});
await test("D1 : une variable vide, suivie d'une autre ligne, n'est pas une cle", () => {
  assert.deepEqual(chercher("APIMO_TOKEN=\nAPIMO_AGENCY_ID=\nCRON_SECRET=\n"), []);
  assert.deepEqual(chercher("const CRON_SECRET = process.env.CRON_SECRET;"), []);
});
await test("D1 : liste fermee, tout nom secret de .env.example est cherche, ou sa raison est ecrite", () => {
  const RAISONS: Record<string, string> = {
    INDEXNOW_KEY: "publique par nature : le site l'affiche a une adresse connue",
    VAPID_PUBLIC_KEY: "moitie publique, envoyee au navigateur",
  };
  const noms = [...readFileSync(join(root, ".env.example"), "utf8").matchAll(/^([A-Z][A-Z0-9_]*)=/gm)].map((m) => m[1])
    .filter((n) => !n.startsWith("NEXT_PUBLIC_") && /(KEY|SECRET|TOKEN|PASSWORD|SALT)/.test(n));
  assert.ok(noms.length > 15);
  const connus = motifs.NOMS_CLES_SECRETES as string[];
  assert.deepEqual([...noms, "SUPABASE_DB_URL"].filter((n) => !connus.includes(n) && !RAISONS[n]), []);
});

// ---------------------------------------------------------------------------
// D2
// ---------------------------------------------------------------------------
const script = join(root, "scripts/securite-ia/cherche-cles.mjs");
const env = { PATH: process.env.PATH ?? "", HOME: process.env.HOME ?? "", TMPDIR: process.env.TMPDIR ?? "" } as unknown as NodeJS.ProcessEnv;
function depot(fichiers: Record<string, string | Buffer>) {
  const dir = mkdtempSync(join(tmpdir(), "cles-audit6-"));
  const git = (...a: string[]) => assert.equal(spawnSync("git", a, { cwd: dir, encoding: "utf8" }).status, 0, a.join(" "));
  git("init", "-q");
  git("config", "user.email", "exemple92@domaine-test.lu");
  git("config", "user.name", "Test");
  const ecrire = (f: Record<string, string | Buffer>) => {
    for (const [nom, contenu] of Object.entries(f)) {
      mkdirSync(dirname(join(dir, nom)), { recursive: true });
      writeFileSync(join(dir, nom), contenu);
    }
    git("add", "-f", ".");
  };
  ecrire(fichiers);
  git("commit", "-qm", "essai");
  const lancer = (...a: string[]) => spawnSync(process.execPath, [script, ...a], { cwd: dir, encoding: "utf8", env });
  return { dir, git, ecrire, lancer };
}
const POINT_ENV = ["", "env"].join(".");
await test("D2 : un ancien fichier de cles, efface depuis, est signale dans l'historique pour son nom", () => {
  const d = depot({ [POINT_ENV]: "A=1\n", "a.ts": "export {};\n" });
  unlinkSync(join(d.dir, POINT_ENV));
  d.git("commit", "-qam", "retrait");
  assert.equal(d.lancer().status, 0);
  const h = d.lancer("--historique");
  assert.equal(h.status, 1, h.stdout);
  assert.ok(h.stdout.includes(`${POINT_ENV} (historique) : fichier_de_cles_suivi_par_git`), h.stdout);
});
await test("D2 : meme contenu sous deux noms : les deux noms sont regardes", () => {
  const d = depot({ "a.txt": "B=2\n", [`${POINT_ENV}.old`]: "B=2\n" });
  assert.ok(d.lancer("--historique").stdout.includes(`${POINT_ENV}.old (historique) : fichier_de_cles`));
});
await test("D2 : toute variante du fichier de cles et toute copie est signalee, l'exemple non", () => {
  for (const nom of [POINT_ENV, `${POINT_ENV}.development`, `${POINT_ENV}.bak`, `sous/${POINT_ENV}.production`, ["mapa", "env"].join("."), ["mapa", "env", "bak"].join("."), "Coffre-MAPA/x.png"]) {
    const d = depot({ [nom]: "A=1\n" });
    const r = d.lancer();
    assert.equal(r.status, 1, nom);
    assert.ok(r.stdout.includes(`${nom} : fichier_de_cles_suivi_par_git`), r.stdout);
  }
  assert.equal(depot({ [`${POINT_ENV}.example`]: "A=\n", "docs/environnement.md": "x\n" }).lancer().status, 0);
});
await test("D2 : fichier suivi illisible = echec (code 2), jamais « aucune trouvee »", () => {
  const d = depot({ "a.ts": "export {};\n", "b.ts": "export {};\n" });
  unlinkSync(join(d.dir, "b.ts"));
  mkdirSync(join(d.dir, "b.ts"));
  const r = d.lancer();
  assert.equal(r.status, 2, r.stdout);
  assert.ok(r.stdout.includes("b.ts") && !/aucune trouvée/.test(r.stdout), r.stdout);
});
await test("D2 : le nombre de fichiers lus et sautes est affiche, avec le nom des fichiers trop gros", () => {
  const d = depot({ "a.ts": "export {};\n", "image.png": Buffer.from([1, 2]), "gros.txt": "x".repeat(2 * 1024 * 1024 + 1) });
  for (const mode of [[], ["--historique"]]) {
    const r = d.lancer(...mode);
    assert.equal(r.status, 0, r.stdout);
    assert.match(r.stdout, /1 fichier\(s\) lu\(s\), 1 binaire\(s\) et 1 de plus de 2 Mo non lu\(s\)/);
    assert.ok(r.stdout.includes("gros.txt"));
  }
});
await test("D2 : fichier supprime mais pas encore commite : saute sans erreur", () => {
  const d = depot({ "a.ts": "export {};\n", "b.ts": "export {};\n" });
  unlinkSync(join(d.dir, "b.ts"));
  assert.equal(d.lancer().status, 0);
});

console.log(`\n${reussis} reussis, ${echecs} echoues`);
process.exit(echecs ? 1 : 0);
