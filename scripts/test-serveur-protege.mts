// Protections du site compile servi par les controles (28 dec. 2026, D7, H7),
// sans build ni serveur : aucune cle du serveur n'est donnee au site, et une
// page rendue pendant l'essai n'ecrit rien dans le build.
// Lancement : node --import ./scripts/test-helpers/no-network.mjs --import tsx scripts/test-serveur-protege.mts
import { strict as assert } from "node:assert";
import fs from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import nextEnv from "@next/env";
import { compteur } from "./test-helpers/compteur";
import { protegerBuild, variablesServeurVides } from "../tests/seo/serveur-protege.mjs";

const racine = join(import.meta.dirname, "..");
const { test, fin } = compteur();
const faux = fs.mkdtempSync(join(tmpdir(), "mapa-serveur-"));
fs.mkdirSync(join(faux, ".next", "cache", "fetch-cache"), { recursive: true });
fs.writeFileSync(join(faux, ".next", "page.html"), "build");
fs.writeFileSync(join(faux, ".next", "cache", "fetch-cache", "a"), "ancienne lecture");

await test("le chargeur de Next.js ne remplace pas une variable posee vide", () => {
  const vides = variablesServeurVides(racine);
  assert.ok(Object.keys(vides).length >= 25 && Object.values(vides).every((v) => v === ""));
  assert.ok(!Object.keys(vides).some((n) => n.startsWith("NEXT_PUBLIC_")));
  // Faux fichier de reglages, dans un dossier temporaire : chaque nom y a une valeur fictive.
  fs.writeFileSync(join(faux, ".env.local"), Object.keys(vides).map((n) => `${n}=fictif`).join("\n") + "\nAUTRE_REGLAGE=lu\n");
  for (const n of Object.keys(vides)) delete process.env[n];
  Object.assign(process.env, vides);
  nextEnv.loadEnvConfig(faux, false, { info: () => {}, error: () => {} });
  assert.equal(process.env.AUTRE_REGLAGE, "lu", "le faux fichier est bien charge");
  for (const n of Object.keys(vides)) assert.equal(process.env[n], "", n);
});

await test("processus du site : variables videes et build protege AVANT next()", () => {
  const s = fs.readFileSync(join(racine, "tests/seo/server-process.mts"), "utf8");
  const ordre = ["Object.assign(process.env, variablesServeurVides(process.cwd()));", "protegerBuild(process.cwd());", "await createInProcessServer()"].map((t) => s.indexOf(t));
  assert.ok(ordre.every((i) => i > 0) && ordre[0] < ordre[1] && ordre[1] < ordre[2], ordre.join(", "));
});

await test("aucune ecriture dans .next, tout le reste ecrit normalement", async () => {
  protegerBuild(faux, { sansCache: true });
  const page = join(faux, ".next", "page.html");
  await fs.promises.writeFile(page, "page d'essai");
  await fs.promises.unlink(page);
  await fs.promises.mkdir(join(faux, ".next", "nouveau"));
  assert.equal(fs.readFileSync(page, "utf8"), "build");
  assert.ok(!fs.existsSync(join(faux, ".next", "nouveau")));
  await fs.promises.writeFile(join(faux, "ailleurs.txt"), "ecrit");
  assert.equal(fs.readFileSync(join(faux, "ailleurs.txt"), "utf8"), "ecrit");
});

await test("lectures de la base gardees par un ancien lancement : ignorees", async () => {
  await assert.rejects(fs.promises.readFile(join(faux, ".next", "cache", "fetch-cache", "a")), { code: "ENOENT" });
  assert.equal(await fs.promises.readFile(join(faux, ".next", "page.html"), "utf8"), "build");
});

fs.rmSync(faux, { recursive: true, force: true });
await fin();
