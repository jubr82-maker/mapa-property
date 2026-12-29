// Import des donnees officielles du marche (Observatoire de l'Habitat).
// Lit data/opendata/manifeste.json et les fichiers qu'il nomme, puis ecrit
// data/opendata/sortie/marche-officiel.json et import-marche.sql.
// Ne telecharge rien, n'ecrit rien en base : le SQL est a coller par Julien.
// Lancement : pnpm import:marche
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { extname, join } from "node:path";
import ExcelJS from "exceljs";
import type { ValeurOfficielle } from "../../lib/marche/officiel";
import { lireCsv, lireTableau, problemesManifeste, sqlImport, type Cellule, type EntreeManifeste } from "./lecture";

/** Feuille .xlsx en lignes simples (texte riche, liens et formules : leur resultat). */
export async function lireXlsx(chemin: string, feuille?: string): Promise<Cellule[][]> {
  const classeur = new ExcelJS.Workbook();
  await classeur.xlsx.readFile(chemin);
  const f = feuille ? classeur.getWorksheet(feuille) : classeur.worksheets[0];
  if (!f) throw new Error(`feuille absente : ${feuille ?? "(premiere)"}`);
  const lignes: Cellule[][] = [];
  for (let r = 1; r <= f.rowCount; r++) {
    const ligne: Cellule[] = [];
    for (let c = 1; c <= f.columnCount; c++) {
      const cellule = f.getRow(r).getCell(c);
      ligne.push(typeof cellule.result === "number" ? cellule.result : typeof cellule.value === "number" ? cellule.value : cellule.text);
    }
    lignes.push(ligne);
  }
  return lignes;
}

export async function importer(dossier: string): Promise<{ valeurs: ValeurOfficielle[]; rapport: string[]; erreurs: string[] }> {
  const rapport: string[] = [];
  const erreurs: string[] = [];
  const valeurs = new Map<string, ValeurOfficielle>();
  const cheminManifeste = join(dossier, "manifeste.json");
  if (!existsSync(cheminManifeste)) return { valeurs: [], rapport, erreurs: ["manifeste.json absent : voir docs/nuit-2026-12-29/estimateur-donnees-officielles.md"] };
  const manifeste = JSON.parse(readFileSync(cheminManifeste, "utf8")) as { fichiers?: EntreeManifeste[] };
  for (const e of manifeste.fichiers ?? []) {
    const nom = e.fichier ?? "(sans nom)";
    const problemes = problemesManifeste(e);
    if (problemes.length) { erreurs.push(...problemes.map((p) => `${nom} : ${p}`)); continue; }
    const chemin = join(dossier, e.fichier);
    if (!existsSync(chemin)) { erreurs.push(`${nom} : fichier absent`); continue; }
    const ext = extname(nom).toLowerCase();
    if (ext !== ".csv" && ext !== ".xlsx") { erreurs.push(`${nom} : format non lu. Ouvrez-le et enregistrez-le en .xlsx ou .csv (UTF-8)`); continue; }
    try {
      const r = lireTableau(ext === ".csv" ? lireCsv(readFileSync(chemin, "utf8")) : await lireXlsx(chemin, e.feuille), e);
      erreurs.push(...r.erreurs.map((x) => `${nom} : ${x}`));
      rapport.push(`${nom} : ${r.valeurs.length} valeurs, ${r.masquees} cases vides ou masquees, ${r.ignorees.length} lignes ignorees`, ...r.ignorees.map((x) => `  ${x}`));
      for (const v of r.valeurs) {
        const cle = `${v.jeu}|${v.zone}|${v.trimestre}`;
        const deja = valeurs.get(cle);
        // Deux fichiers pour la meme case : la publication la plus recente gagne.
        if (!deja || deja.publie_le < v.publie_le) valeurs.set(cle, v);
        else if (deja.publie_le === v.publie_le && deja.valeur !== v.valeur) erreurs.push(`${nom} : ${cle} a deux valeurs differentes, publiees le meme jour`);
      }
    } catch (x) {
      erreurs.push(`${nom} : ${x instanceof Error ? x.message : "lecture impossible"}`);
    }
  }
  if (!manifeste.fichiers?.length) erreurs.push("manifeste.json : aucun fichier");
  return { valeurs: [...valeurs.values()], rapport, erreurs };
}

if (process.argv[1]?.endsWith("importer.mts")) {
  const dossier = join(import.meta.dirname, "..", "..", "data", "opendata");
  const { valeurs, rapport, erreurs } = await importer(dossier);
  for (const l of rapport) console.log(l);
  if (erreurs.length) {
    console.error(`\nARRET : ${erreurs.length} probleme(s), aucun fichier ecrit.`);
    for (const l of erreurs) console.error(`- ${l}`);
    process.exit(1);
  }
  const sortie = join(dossier, "sortie");
  mkdirSync(sortie, { recursive: true });
  writeFileSync(join(sortie, "marche-officiel.json"), `${JSON.stringify(valeurs, null, 1)}\n`);
  writeFileSync(join(sortie, "import-marche.sql"), sqlImport(valeurs));
  console.log(`\n${valeurs.length} valeurs. Fichiers ecrits dans data/opendata/sortie/. Rien n'a ete envoye en base.`);
}
