// La partie de pnpm test:security qui ne demande ni cle, ni reseau, ni site
// compile (H13, 28 dec. 2026) : exactement le meme code
// (scripts/security/controles-statiques.ts), dans les memes conditions (aucune
// doublure de Next). Le reste (fichier de cles, build, vraies requetes) est
// dans scripts/security/test-security.ts, lance par Julien.
// Lancement :
//   node --import ./scripts/test-helpers/no-network.mjs --import tsx scripts/test-securite-statique.mts
// SECURITY_VERBOSE=1 montre aussi les controles reussis.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { controlesStatiques, REQUIRED_HEADERS, routesAdmin, routesPlanifiees, walk } from "./security/controles-statiques";
import { methodesExportees, PAGES_CONNEXION } from "./security/gardes.mjs";
import { creerMoteur } from "./security/moteur";

/** 28 dec. 2026. A monter avec le projet ; une baisse demande une raison ecrite. */
const MINIMUM = 1200;

const m = creerMoteur();
await controlesStatiques(m);
const statiques = m.resultats.length;

await m.partie("Moteur de la suite", async () => {
  const t = creerMoteur();
  await t.partie("Un", () => t.check("bon", true));
  await t.partie("Deux", () => {
    t.check("avant la panne", true);
    throw new Error("fichier absent");
  });
  await t.partie("Trois", async () => t.check("apres la panne", true));
  await t.partie("Quatre", () => {});
  const lignes: string[] = [];
  const code = t.resumer((l) => lignes.push(l));
  const texte = lignes.join("\n");
  m.check("une partie en panne est un echec nomme, les suivantes ont lieu, le resume sort avec un code d'erreur", code === 1 && /interrompue[\s\S]*fichier absent/.test(texte) && /Trois\s+1\/1/.test(texte) && /Deux\s+1\/2/.test(texte) && /3\/5 controles reussis, 2 ECHEC/.test(texte), texte);
  const bon = creerMoteur();
  await bon.partie("Un", () => bon.check("bon", true));
  m.check("tout reussi : code 0 ; aucun controle du tout : code d'erreur", bon.resumer(() => {}) === 0 && creerMoteur().resumer(() => {}) === 1);
});

await m.partie("Suite de Julien", () => {
  const lire = (f: string) => readFileSync(join(import.meta.dirname, "security", f), "utf8");
  const suite = lire("test-security.ts");
  m.check("test-security lance ces memes controles, puis le build, puis les requetes", /await charge\.s\.controlesStatiques\(m\);\s*await partiesDuBuild\(charge\.s\);\s*await runtime\(charge\.s\);/.test(suite));
  m.check("aucune requete vers une route dont la garde n'est pas prouvee", (suite.match(/if \(!prouvees\(f\)\) \{\s*check\([^\n]*false\);\s*continue;/g) ?? []).length === 2 && /lignes\.length > 0 && lignes\.every/.test(suite));
  m.check("le resume sort toujours : panne imprevue, promesse perdue, arret avant la fin", ["uncaughtException", "unhandledRejection", "exit"].every((e) => suite.includes(`process.on("${e}"`)) && /\.finally\(\(\) => \{\s*terminer\(\);/.test(suite));
  // Le nombre de controles ne baisse pas sans que cela se voie.
  m.check("nombre de controles sans cle", statiques >= MINIMUM, `${statiques} controles, ${MINIMUM} attendus au moins`);
});

// Nombre que Julien doit lire a la fin de pnpm test:security (tout reussi) :
// fichier de cles et build (chargement 1, cles 2, build 3, HTML 1, feuille 1,
// accueil 4), puis les vraies requetes (demarrage 1, routes de l'admin 1 par
// methode, taches 3 par methode, pages de l'admin 2 chacune et 1, pages
// publiques 15 et 1, en-tetes 1 chacun et 1).
{
  const methodes = (fichiers: string[]) => fichiers.reduce((n, f) => n + methodesExportees(readFileSync(join(import.meta.dirname, "..", f), "utf8")).methodes.length, 0);
  const pages = walk("app/admin", (p) => /[\\/]page\.tsx$/.test(p)).filter((f) => !Object.hasOwn(PAGES_CONNEXION, f)).length;
  const requetes = 1 + methodes(routesAdmin()) + 3 * methodes(routesPlanifiees()) + 2 * pages + 1 + 16 + REQUIRED_HEADERS.length + 1;
  console.log(`Attendu pour pnpm test:security : ${statiques + 12 + requetes} controles, dont ${statiques} essayes ici sans cle (12 sur les cles et le build, ${requetes} avec le site demarre).`);
}

process.exit(m.resumer((l) => console.log(l), process.env.SECURITY_VERBOSE === "1"));
