// Comparaison des cles de Julien (scripts/security/cles-comparees.ts), 28 dec.
// 2026 : aucune valeur ne sort jamais, meme en partie. Cles inventees, tirees
// au hasard, dans un faux fichier temporaire. Le vrai fichier de Julien n'est
// jamais ouvert ici : chaque lecture recoit le chemin du faux fichier.
// Lancement :
//   node --import ./scripts/test-helpers/no-network.mjs --import tsx scripts/test-cles-comparees.mts
import { strict as assert } from "node:assert";
import { randomBytes } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { AUCUNE_VALEUR, chargerCles, cheminDesCles, fichierAffichable, nomsTrouves } from "./security/cles-comparees";

let ok = 0;
let ko = 0;
const test = (nom: string, fn: () => void) => {
  try {
    fn();
    ok++;
    console.log(`PASS ${nom}`);
  } catch (e) {
    ko++;
    console.log(`FAIL ${nom}\n  ${e instanceof Error ? e.message.slice(0, 300) : "erreur"}`);
  }
};
const dossier = mkdtempSync(join(tmpdir(), "mapa-cles-"));
const faux = join(dossier, "faux.txt");
const hasard = () => randomBytes(24).toString("hex");
const env = { MAPA_FICHIER_CLES: faux, HOME: dossier };
/** Aucun morceau de 6 caracteres d'une valeur dans ce texte. */
const sansValeur = (texte: string, valeurs: string[]) => {
  for (const v of valeurs) for (let i = 0; i + 6 <= v.length; i++) assert.ok(!texte.includes(v.slice(i, i + 6)), "un morceau de valeur est sorti");
};

try {
  test("chemin : MAPA_FICHIER_CLES, sinon le coffre dans le dossier de l'utilisateur", () => {
    assert.equal(cheminDesCles({ MAPA_FICHIER_CLES: "/ailleurs/cles.txt", HOME: "/Users/exemple" }), "/ailleurs/cles.txt");
    for (const vide of [undefined, "", "  "]) assert.equal(cheminDesCles({ MAPA_FICHIER_CLES: vide, HOME: "/Users/exemple" }), ["", "Users", "exemple", "Coffre-MAPA", "mapa.env"].join("/"));
  });
  test("toutes les ecritures d'une ligne sont lues ; trouvee, seul le NOM sort", () => {
    const [a, b, c, d, e] = [hasard(), hasard(), hasard(), hasard(), hasard()];
    writeFileSync(faux, [`CRON_SECRET=${a}`, `export SMTP_PASSWORD="${b}"`, `  R2_ACCESS_KEY_ID = '${c}' # note`, `TRACKING_IP_SALT=${d} # note`, `NEXT_PUBLIC_SUPABASE_ANON_KEY=${e}`, "# commentaire", "SMTP_HOST=serveur.exemple.test"].join("\r\n"));
    const r = chargerCles(env);
    assert.equal(r.probleme, null);
    assert.deepEqual([...r.secrets.keys()], ["CRON_SECRET", "SMTP_PASSWORD", "R2_ACCESS_KEY_ID", "TRACKING_IP_SALT"]);
    for (const [nom, v] of [["CRON_SECRET", a], ["SMTP_PASSWORD", b], ["R2_ACCESS_KEY_ID", c], ["TRACKING_IP_SALT", d]]) {
      const sortie = nomsTrouves(r.secrets, `debut ${v} fin`);
      assert.deepEqual(sortie, [nom]);
      sansValeur(JSON.stringify(sortie), [a, b, c, d, e]);
    }
    assert.deepEqual(nomsTrouves(r.secrets, `rien ici, sauf la cle publique ${e}`), []);
  });
  test("valeur longue (JSON, cle privee, plusieurs lignes) : trouvee sous toutes ses formes, la variable suivante aussi", () => {
    const corps = Array.from({ length: 4 }, () => randomBytes(48).toString("base64"));
    const titre = (m: string) => `-----${m} PRIVATE ${"KEY"}-----`;
    const pem = [titre("BEGIN"), ...corps, titre("END"), ""].join("\n");
    const json = JSON.stringify({ type: "service_account", private_key: pem });
    const joli = JSON.stringify({ type: "service_account", private_key: pem }, null, 2);
    const ecritures = [`'${json}'`, json, `"${json.replace(/[\\"]/g, "\\$&")}"`, `'${joli}'`, `"${joli}"`, `"${pem}"`, `"${pem.replace(/\n/g, "\\n")}"`];
    for (const [i, ecrit] of ecritures.entries()) {
      const apres = hasard();
      writeFileSync(faux, `GA4_SERVICE_ACCOUNT_KEY=${ecrit}\nCRON_SECRET=${apres}\n`);
      const r = chargerCles(env);
      assert.deepEqual([[...r.secrets.keys()], r.nonComparees], [["GA4_SERVICE_ACCOUNT_KEY", "CRON_SECRET"], []], `ecriture ${i}`);
      for (const copie of [json, joli, pem, corps[2]]) assert.deepEqual(nomsTrouves(r.secrets, `x ${copie} y`), ["GA4_SERVICE_ACCOUNT_KEY"], `ecriture ${i}`);
      assert.deepEqual(nomsTrouves(r.secrets, `${titre("BEGIN")} service_account private_key`), [], `ecriture ${i}`);
      assert.deepEqual(nomsTrouves(r.secrets, apres), ["CRON_SECRET"]);
    }
  });
  test("valeur trop courte ou incomplete : son nom est dit, jamais passee sous silence", () => {
    const [a, b, c, d] = [hasard(), hasard(), hasard(), hasard()];
    writeFileSync(faux, [`SMTP_PASS=court`, `CRON_SECRET="${a}`, `PGPASSWORD=${b}"`, `OPENAI_APIKEY="${c}" # note`, "VIDE_KEY=", "GA4_SERVICE_ACCOUNT_KEY={", `  "private_key": "${d}"`, "}"].join("\n"));
    const r = chargerCles(env);
    assert.deepEqual(r.nonComparees, ["SMTP_PASS", "CRON_SECRET", "GA4_SERVICE_ACCOUNT_KEY"]);
    for (const [v, nom] of [[a, "CRON_SECRET"], [b, "PGPASSWORD"], [c, "OPENAI_APIKEY"]]) assert.deepEqual(nomsTrouves(r.secrets, `x${v}x`), [nom]);
    sansValeur(JSON.stringify(r.nonComparees), [a, b, c, d]);
    // Valeur courte suivie d'un commentaire, valeur qui commence par « # », valeur vide, faux nom.
    for (const l of ["SMTP_PASS=court # mot de passe de la boite", 'SMTP_PASS="court" # mot de passe de la boite', "SMTP_PASS=#court"]) {
      writeFileSync(faux, `CRON_SECRET=${a}\n${l}`);
      assert.deepEqual(chargerCles(env).nonComparees, ["SMTP_PASS"], l);
    }
    writeFileSync(faux, `${"SMTP_PASSWORD"}=#${a}\nCRON_SECRET= # a remplir\nLEAD_KEY="" # vide\nAB12CD34EF56GH78JK90KEY=${b}`);
    const s = chargerCles(env);
    assert.deepEqual([nomsTrouves(s.secrets, `#${a}`), s.nonComparees], [["SMTP_PASSWORD"], []]);
    sansValeur([...s.secrets.keys()].join(), ["AB12CD34EF56GH78JK90"]);
    // Une valeur dans le nom d'un fichier : le nom est cache.
    sansValeur(fichierAffichable(r.secrets, `public/${b}.txt`), [b]);
    assert.equal(fichierAffichable(r.secrets, "public/logo.svg"), "public/logo.svg");
  });
  test("fichier absent, illisible ou sans cle : echec clair, sans chemin donne ni contenu", () => {
    const colle = hasard();
    const absent = chargerCles({ MAPA_FICHIER_CLES: join(dossier, colle), HOME: dossier });
    assert.match(absent.probleme ?? "", /fichier de cles absent \(le chemin donne par MAPA_FICHIER_CLES\)/);
    assert.match(chargerCles({ HOME: dossier }).probleme ?? "", /absent \(le chemin par defaut, \$HOME\/Coffre-MAPA/);
    assert.match(chargerCles({ MAPA_FICHIER_CLES: dossier, HOME: dossier }).probleme ?? "", /fichier de cles illisible/);
    writeFileSync(faux, `${colle}\nune phrase ${colle}\nCRON_SECRET=court`);
    const vide = chargerCles(env);
    assert.match(vide.probleme ?? "", /aucune cle reconnue/);
    assert.equal(vide.secrets.size, 0);
    sansValeur(`${absent.probleme} ${vide.probleme}`, [colle]);
  });
  test("la suite de Julien passe par ce module et n'ecrit que des noms", () => {
    const suite = readFileSync(join(import.meta.dirname, "security/test-security.ts"), "utf8");
    // Les valeurs ne servent qu'a nomsTrouves : aucune autre lecture possible.
    const usages = suite.split("\n").filter((l) => l.includes("envSecrets")).map((l) => l.trim());
    assert.deepEqual(usages, [
      "const { secrets: envSecrets, nonComparees, probleme } = chargerCles();",
      "for (const nom of nomsTrouves(envSecrets, `${f}\\n${text}`)) hits.push(`${fichierAffichable(envSecrets, f)} : valeur de ${nom}`);",
      "const f = fichierAffichable(envSecrets, chemin);",
      "for (const nom of nomsTrouves(envSecrets, `${chemin}\\n${text}`)) hits.push(`${f} : valeur de ${nom}`);",
      "const hits = htmlFiles.flatMap((f) => s.coordonneesRefusees(f, read(f)).map((l) => `${fichierAffichable(envSecrets, f)} : ${l}`));",
    ]);
    assert.ok(!/\.env\.local|dotenv|loadEnv/.test(suite));
    assert.equal(AUCUNE_VALEUR, "aucune valeur trouvée dans le dépôt ni le build");
    assert.match(suite, /if \(probleme === null && nonComparees\.length === 0 && depotLu && clientFiles\.length > 0 && valeursTrouvees === 0\) console\.log\(`Cles : \$\{AUCUNE_VALEUR\}`\);/);
    const code = readFileSync(join(import.meta.dirname, "security/cles-comparees.ts"), "utf8");
    assert.ok(!/console\.|process\.std|\.message|writeFile/.test(code),"le module n'ecrit rien lui-meme");
  });
} finally {
  rmSync(dossier, { recursive: true, force: true });
}
console.log(`\n${ok} PASS, ${ko} FAIL`);
process.exit(ko ? 1 : 0);
