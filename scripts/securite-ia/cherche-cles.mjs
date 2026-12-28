#!/usr/bin/env node
// Barriere IA (15 dec. 2026) : cherche des cles reconnaissables (liste des
// types : lib/security/motifs-cles.mjs) dans le depot. N'affiche QUE le
// fichier et le type de cle, jamais la valeur.
//
//   node scripts/securite-ia/cherche-cles.mjs              fichiers suivis par git
//   node scripts/securite-ia/cherche-cles.mjs --historique  tout l'historique git (une fois)
//   node scripts/securite-ia/cherche-cles.mjs --index       fichiers prets a etre commites
//                                                           (crochet avant chaque commit)
// Code de sortie : 0 rien trouve, 1 cle trouvee, 2 erreur ou fichier illisible.
// Un fichier de cles (.env et ses variantes, mapa.env, coffre) suivi par git
// est signale pour son NOM, sans jamais etre ouvert ; seul .env.example est lu.
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { chercherCles } from "../../lib/security/motifs-cles.mjs";

const MAX_OCTETS = 2 * 1024 * 1024;
const BINAIRE = /\.(png|jpe?g|gif|webp|avif|ico|pdf|zip|gz|bundle|woff2?|ttf|otf|mp4|mov|webm|docx|xlsx|enc)$/i;
const git = (args, opts = {}) => execFileSync("git", args, { encoding: "utf8", maxBuffer: 512 * 1024 * 1024, ...opts });

/** Fichier de cles, copie ou variante comprise : jamais lu, meme suivi par erreur. */
function interdit(fichier) {
  if (/Coffre-MAPA/i.test(fichier)) return true;
  const nom = fichier.split("/").pop();
  return (/^\.env(\.|$)/i.test(nom) && nom !== ".env.example") || /^mapa\.env(\.|$)/i.test(nom);
}

function analyser(bilan, fichier, lireContenu) {
  // Le nom d'abord : un fichier de cles est signale meme s'il est binaire ou gros.
  if (interdit(fichier)) {
    bilan.trouves.push({ fichier, type: "fichier_de_cles_suivi_par_git" });
    return;
  }
  if (BINAIRE.test(fichier)) {
    bilan.binaires++;
    return;
  }
  let contenu;
  try {
    contenu = lireContenu();
  } catch {
    bilan.illisibles.push(fichier);
    return;
  }
  if (contenu === null) return;
  if (contenu.length > MAX_OCTETS) {
    bilan.gros.push(fichier);
    return;
  }
  bilan.lus++;
  for (const type of chercherCles(contenu)) bilan.trouves.push({ fichier, type });
}

function historique(bilan) {
  // Tous les noms qu'un fichier a portes, dans tous les commits : un meme
  // contenu peut avoir plusieurs noms, et rev-list n'en donne qu'un.
  const noms = new Set(git(["log", "--all", "-m", "--no-renames", "--format=", "--name-only", "-z"]).split(/[\0\n]/).filter(Boolean));
  for (const n of noms) if (interdit(n)) bilan.trouves.push({ fichier: n, type: "fichier_de_cles_suivi_par_git" });
  // Chaque version de chaque fichier, une seule fois (objets git uniques),
  // lue en deux passes groupees (git cat-file --batch).
  const nomDe = new Map();
  for (const ligne of git(["rev-list", "--all", "--objects"]).split("\n").filter(Boolean)) {
    const i = ligne.indexOf(" ");
    if (i > 0 && !nomDe.has(ligne.slice(0, i))) nomDe.set(ligne.slice(0, i), ligne.slice(i + 1));
  }
  const infos = git(["cat-file", "--batch-check=%(objectname) %(objecttype) %(objectsize)"], { input: [...nomDe.keys()].join("\n") + "\n" }).split("\n");
  const blobs = [];
  for (const [sha, genre, taille] of infos.map((l) => l.split(" "))) {
    if (genre !== "blob") continue;
    const nom = nomDe.get(sha) ?? "";
    if (!interdit(nom) && !BINAIRE.test(nom) && Number(taille) <= MAX_OCTETS) blobs.push(sha);
    else if (BINAIRE.test(nom)) bilan.binaires++;
    else if (!interdit(nom)) bilan.gros.push(nom);
  }
  for (let k = 0; k < blobs.length; k += 500) {
    const lot = blobs.slice(k, k + 500);
    const brut = execFileSync("git", ["cat-file", "--batch"], { input: lot.join("\n") + "\n", maxBuffer: 1024 * 1024 * 1024 });
    let pos = 0;
    for (const sha of lot) {
      const fin = brut.indexOf(10, pos);
      const [, , taille] = brut.subarray(pos, fin).toString("utf8").split(" ");
      const debut = fin + 1;
      const contenu = brut.subarray(debut, debut + Number(taille)).toString("utf8");
      pos = debut + Number(taille) + 1;
      analyser(bilan, nomDe.get(sha), () => contenu);
    }
  }
  // « (historique) » seulement a l'affichage : le nom est deja controle.
  for (const t of bilan.trouves) t.fichier += " (historique)";
}

/** Recherche complete : cas trouves, et ce qui a ete lu ou saute. */
export function examinerDepot(mode = "suivis") {
  const bilan = { trouves: [], lus: 0, binaires: 0, gros: [], illisibles: [] };
  if (mode === "historique") historique(bilan);
  else if (mode === "index") {
    for (const f of git(["diff", "--cached", "--name-only", "--diff-filter=ACMR", "-z"]).split("\0").filter(Boolean)) analyser(bilan, f, () => git(["show", `:${f}`]));
  } else {
    // Fichier suivi mais supprime du disque : rien a lire.
    for (const f of git(["ls-files", "-z"]).split("\0").filter(Boolean)) analyser(bilan, f, () => (existsSync(f) ? readFileSync(f, "utf8") : null));
  }
  // Sans doublon (meme fichier, meme type).
  bilan.trouves = [...new Map(bilan.trouves.map((t) => [`${t.fichier}|${t.type}`, t])).values()];
  return bilan;
}

/** Cas trouves seulement ; un fichier illisible fait echouer. */
export function chercherDansDepot(mode = "suivis") {
  const { trouves, illisibles } = examinerDepot(mode);
  if (illisibles.length) throw new Error(`fichiers illisibles : ${illisibles.join(", ")}`);
  return trouves;
}

const lanceDirectement = process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href;
if (lanceDirectement) {
  const mode = process.argv.includes("--historique") ? "historique" : process.argv.includes("--index") ? "index" : "suivis";
  try {
    const { trouves, lus, binaires, gros, illisibles } = examinerDepot(mode);
    const ou = mode === "historique" ? "historique complet" : mode === "index" ? "fichiers à commiter" : "fichiers suivis";
    if (trouves.length) {
      console.log(`Clés dans le code : ${trouves.length} cas trouvé(s). Valeurs jamais affichées.`);
      for (const t of trouves) console.log(`  ${t.fichier} : ${t.type}`);
      if (mode === "index") console.log("Commit refusé : retirer la clé du fichier (la garder dans le coffre), puis recommencer.");
    } else if (illisibles.length) console.log(`Clés dans le code : recherche incomplète (${ou}).`);
    else console.log(`Clés dans le code : aucune trouvée (${ou}).`);
    console.log(`  ${lus} fichier(s) lu(s), ${binaires} binaire(s) et ${gros.length} de plus de 2 Mo non lu(s).`);
    for (const f of new Set(gros)) console.log(`  Non lu, plus de 2 Mo : ${f}`);
    for (const f of illisibles) console.log(`  ILLISIBLE : ${f}`);
    process.exit(trouves.length ? 1 : illisibles.length ? 2 : 0);
  } catch {
    console.log("Clés dans le code : recherche impossible (dépôt git introuvable ?).");
    process.exit(2);
  }
}
