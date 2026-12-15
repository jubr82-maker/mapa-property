#!/usr/bin/env node
// Barriere IA (15 dec. 2026) : cherche des cles reconnaissables (cle
// Anthropic, jeton Supabase service, cle R2, mot de passe SMTP, cle de
// chiffrement, cle privee) dans le depot. N'affiche QUE le fichier et le
// type de cle, jamais la valeur.
//
//   node scripts/securite-ia/cherche-cles.mjs              fichiers suivis par git
//   node scripts/securite-ia/cherche-cles.mjs --historique  tout l'historique git (une fois)
//   node scripts/securite-ia/cherche-cles.mjs --index       fichiers prets a etre commites
//                                                           (crochet avant chaque commit)
// Code de sortie : 0 rien trouve, 1 cle trouvee, 2 erreur.
// Les fichiers .env.local et le coffre ne sont jamais suivis par git : ils
// ne sont pas lus (seul .env.example l'est, s'il est suivi).
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { chercherCles } from "../../lib/security/motifs-cles.mjs";

const MAX_OCTETS = 2 * 1024 * 1024;
const BINAIRE = /\.(png|jpe?g|gif|webp|avif|ico|pdf|zip|gz|bundle|woff2?|ttf|otf|mp4|mov|webm|docx|xlsx|enc)$/i;
const git = (args, opts = {}) => execFileSync("git", args, { encoding: "utf8", maxBuffer: 512 * 1024 * 1024, ...opts });

function interdit(fichier) {
  // Jamais lus, meme suivis par erreur : on signale sans ouvrir.
  return /(^|\/)\.env(\.[^/]*)?\.local$|(^|\/)\.env\.production$|mapa\.env$|Coffre-MAPA/i.test(fichier);
}

function analyser(fichier, lireContenu, trouves) {
  if (BINAIRE.test(fichier)) return;
  if (interdit(fichier)) {
    trouves.push({ fichier, type: "fichier_de_cles_suivi_par_git" });
    return;
  }
  let contenu;
  try {
    contenu = lireContenu();
  } catch {
    return;
  }
  if (!contenu || contenu.length > MAX_OCTETS) return;
  for (const type of chercherCles(contenu)) trouves.push({ fichier, type });
}

export function chercherDansDepot(mode = "suivis") {
  const trouves = [];
  if (mode === "historique") {
    // Chaque version de chaque fichier, une seule fois (objets git uniques),
    // lue en deux passes groupees (git cat-file --batch).
    const objets = git(["rev-list", "--all", "--objects"]).split("\n").filter(Boolean);
    const nomDe = new Map();
    for (const ligne of objets) {
      const i = ligne.indexOf(" ");
      if (i > 0 && !nomDe.has(ligne.slice(0, i))) nomDe.set(ligne.slice(0, i), ligne.slice(i + 1));
    }
    const infos = git(["cat-file", "--batch-check=%(objectname) %(objecttype) %(objectsize)"], { input: [...nomDe.keys()].join("\n") + "\n" }).split("\n");
    const blobs = infos.map((l) => l.split(" ")).filter((p) => p[1] === "blob" && Number(p[2]) <= MAX_OCTETS && !BINAIRE.test(nomDe.get(p[0]) ?? "")).map((p) => p[0]);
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
        analyser(`${nomDe.get(sha)} (historique)`, () => contenu, trouves);
      }
    }
  } else if (mode === "index") {
    const fichiers = git(["diff", "--cached", "--name-only", "--diff-filter=ACMR", "-z"]).split("\0").filter(Boolean);
    for (const f of fichiers) analyser(f, () => git(["show", `:${f}`]), trouves);
  } else {
    const fichiers = git(["ls-files", "-z"]).split("\0").filter(Boolean);
    for (const f of fichiers) analyser(f, () => readFileSync(f, "utf8"), trouves);
  }
  // Sans doublon (meme fichier, meme type).
  const cle = (t) => `${t.fichier}|${t.type}`;
  return [...new Map(trouves.map((t) => [cle(t), t])).values()];
}

const lanceDirectement = process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href;
if (lanceDirectement) {
  const mode = process.argv.includes("--historique") ? "historique" : process.argv.includes("--index") ? "index" : "suivis";
  try {
    const trouves = chercherDansDepot(mode);
    if (trouves.length === 0) {
      console.log(`Clés dans le code : aucune trouvée (${mode === "historique" ? "historique complet" : mode === "index" ? "fichiers à commiter" : "fichiers suivis"}).`);
      process.exit(0);
    }
    console.log(`Clés dans le code : ${trouves.length} cas trouvé(s). Valeurs jamais affichées.`);
    for (const t of trouves) console.log(`  ${t.fichier} : ${t.type}`);
    if (mode === "index") console.log("Commit refusé : retirer la clé du fichier (la garder dans le coffre), puis recommencer.");
    process.exit(1);
  } catch {
    console.log("Clés dans le code : recherche impossible (dépôt git introuvable ?).");
    process.exit(2);
  }
}
