// Relecture d'une copie hors ligne KYC (dec. 2026), cle KYC_OFFLINE_KEY dans
// l'environnement :
//
//   node --import tsx scripts/relire-copie-kyc.mts /Volumes/<disque>/MAPA-KYC/mapa-kyc-AAAA-MM-JJ.hl1
//
// Verifie l'empreinte (.sha256 a cote, si present), dechiffre en memoire et
// compte ce que la copie contient. N'affiche que des nombres. Mauvaise cle
// ou fichier modifie : « Cle incorrecte ou copie abimee », code de sortie 1.
//
// Option --restaurer-test : remet les lignes et les pieces dans une base de
// TEST (NEXT_PUBLIC_SUPABASE_URL sur localhost, 127.0.0.1 ou la fausse base
// des tests http://fake-supabase.test), pour verifier que la copie est
// reellement utilisable. Toute autre adresse est refusee.
//
// Option --reprise-reelle <fichier.sql> (audit du 28 dec. 2026, E18) : apres
// un vrai sinistre, et seulement si la sauvegarde de nuit (qui contient toute
// la base, docs/sauvegarde.md) est perdue elle aussi.
//   1. Creer un NOUVEAU projet Supabase et y passer les SQL du projet.
//   2. Mettre NEXT_PUBLIC_SUPABASE_URL et SUPABASE_SERVICE_ROLE_KEY de CE
//      nouveau projet dans l'environnement, puis lancer cette option. La base
//      du site est refusee, un projet qui contient deja une ligne aussi, et
//      une phrase est a taper.
//   3. Les pieces sont deposees dans l'espace prive ; les lignes sont ecrites
//      dans le fichier SQL (hors de tout projet), a executer une fois dans le
//      nouveau projet. Une erreur annule tout.
//   4. Le site doit garder la MEME cle FIELD_ENCRYPTION_KEY : sans elle, les
//      noms et les pieces restent illisibles.
// Les personnes effacees depuis la copie ne reviennent pas : la liste est lue
// dans le nouveau projet, ou dans une copie plus recente
// (--effacements <copie.hl1>).
import { existsSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { createInterface } from "node:readline/promises";
import { pathToFileURL } from "node:url";
import { createClient } from "@supabase/supabase-js";
import {
  adresseDeTest,
  cleCopie,
  compter,
  CopieKycError,
  dechiffrerCopie,
  deposerPieces,
  empreinteSha256,
  lignesComptes,
  lireEffacements,
  lireLigneSha256,
  projetDeReprise,
  projetVide,
  restaurer,
  retirerEffaces,
  sqlReprise,
  type ArchiveKyc,
  type Effacement,
} from "../lib/conformite/copie-hors-ligne";
import { refuserDansUnProjet } from "./restauration/outils-pg.mjs";

export type Sortie = { info: (l: string) => void; erreur: (l: string) => void };
type Env = Record<string, string | undefined>;

const REFUS = "Cle incorrecte ou copie abimee.";
const USAGE = "Usage : node --import tsx scripts/relire-copie-kyc.mts <fichier.hl1> [--restaurer-test | --reprise-reelle <fichier.sql> [--effacements <copie plus recente.hl1>]]";

async function demanderAuClavier(question: string): Promise<string> {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  const r = await rl.question(question);
  rl.close();
  return r;
}

function client(env: Env) {
  return createClient(env.NEXT_PUBLIC_SUPABASE_URL!, env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
}

export async function principal(args: string[], env: Env, sortie: Sortie, opts: { demander?: (question: string) => Promise<string> } = {}): Promise<number> {
  const valeurs = new Map<string, string>();
  const libres: string[] = [];
  let mauvais = false;
  for (let i = 0; i < args.length; i++) {
    if (args[i] === "--reprise-reelle" || args[i] === "--effacements") {
      const v = args[++i];
      if (!v || v.startsWith("--")) mauvais = true;
      else valeurs.set(args[i - 1], v);
    } else if (args[i].startsWith("--") && args[i] !== "--restaurer-test") mauvais = true;
    else if (!args[i].startsWith("--")) libres.push(args[i]);
  }
  const restaurerTest = args.includes("--restaurer-test");
  const sortieSql = valeurs.get("--reprise-reelle");
  if (libres.length !== 1 || mauvais || (restaurerTest && valeurs.size) || (valeurs.has("--effacements") && !sortieSql)) {
    sortie.erreur(USAGE);
    return 2;
  }
  const chemin = resolve(libres[0]);
  if (!existsSync(chemin) || !statSync(chemin).isFile()) {
    sortie.erreur("Fichier introuvable. Verifier que le disque externe est branche et le nom du fichier.");
    return 1;
  }
  const lue = cleCopie(env);
  if ("erreur" in lue) {
    sortie.erreur(lue.erreur);
    return 1;
  }
  // Controle de l'adresse AVANT toute lecture du contenu.
  if (restaurerTest && !adresseDeTest(env.NEXT_PUBLIC_SUPABASE_URL)) {
    sortie.erreur("Refus : la restauration de test ne se fait que vers une base locale (localhost, 127.0.0.1) ou la fausse base des tests. Jamais vers la base du site.");
    return 1;
  }
  const projet = sortieSql ? projetDeReprise(env.NEXT_PUBLIC_SUPABASE_URL) : null;
  if (sortieSql) {
    if (!projet) {
      sortie.erreur("Refus : NEXT_PUBLIC_SUPABASE_URL doit etre l'adresse d'un NOUVEAU projet Supabase (https://<reference>.supabase.co), jamais celle du site.");
      return 1;
    }
    if (existsSync(resolve(sortieSql))) {
      sortie.erreur("Refus : le fichier SQL existe deja. Choisir un autre nom.");
      return 1;
    }
    try {
      await refuserDansUnProjet(sortieSql);
    } catch (e) {
      sortie.erreur(`Refus : ${e instanceof Error ? e.message : "dossier interdit"}`);
      return 1;
    }
  }
  if ((restaurerTest || sortieSql) && !env.SUPABASE_SERVICE_ROLE_KEY?.trim()) {
    sortie.erreur(`Variable manquante : SUPABASE_SERVICE_ROLE_KEY (cle ${sortieSql ? "du nouveau projet" : "de la base de test"}).`);
    return 1;
  }

  const contenu = readFileSync(chemin);
  const sha = `${chemin}.sha256`;
  if (existsSync(sha)) {
    const attendue = lireLigneSha256(readFileSync(sha, "utf8"));
    if (!attendue || attendue !== empreinteSha256(contenu)) {
      sortie.erreur("L'empreinte de controle ne correspond pas au fichier.");
      sortie.erreur(REFUS);
      return 1;
    }
    sortie.info("Empreinte de controle : conforme.");
  } else {
    sortie.info("Empreinte de controle : fichier .sha256 absent, non verifiee.");
  }

  let archive: ArchiveKyc;
  let autresEffacements: Effacement[] = [];
  try {
    archive = dechiffrerCopie(contenu, lue.cle);
    const autre = valeurs.get("--effacements");
    if (autre) autresEffacements = (dechiffrerCopie(readFileSync(resolve(autre)), lue.cle).manifeste.tables.effacements ?? []) as Effacement[];
  } catch {
    sortie.erreur(REFUS);
    return 1;
  }
  const comptes = compter(archive);
  sortie.info(`Copie lisible (${contenu.length} octets). Contenu :`);
  for (const l of lignesComptes(comptes)) sortie.info(l);

  if (sortieSql) {
    try {
      const svc = client(env);
      const vide = await projetVide(svc, archive);
      if (!vide.ok) {
        const raison = { absente: "absente du nouveau projet : passer d'abord les SQL du projet", lecture: "illisible : verifier la cle du nouveau projet", remplie: "contient deja des lignes : une reprise se fait dans un projet vide" }[vide.raison];
        sortie.erreur(`Refus : la table ${vide.table} ${raison}. Rien n'a ete ecrit.`);
        return 1;
      }
      const notes = await lireEffacements(svc);
      const r = retirerEffaces(archive, [...(notes ?? []), ...autresEffacements]);
      if (!notes?.length && !autresEffacements.length) sortie.info(`ATTENTION : liste des personnes effacees vide ou absente. Une personne effacee depuis le ${archive.manifeste.faite_le.slice(0, 10)} reviendrait : relancer avec --effacements <copie plus recente>, ou refaire ses effacements a la main.`);
      if (r.retirees) sortie.info(`${r.retirees} personne${r.retirees > 1 ? "s" : ""} effacee${r.retirees > 1 ? "s" : ""} depuis la copie : fiche reprise vide.`);
      if (r.gardees) sortie.info(`${r.gardees} personne(s) de la liste des effacements gardee(s) : operation ou dossier de conformite. A verifier dans l'admin.`);
      const phrase = `REPRISE DANS LE PROJET ${projet}`;
      const reponse = await (opts.demander ?? demanderAuClavier)(`Les pieces vont etre deposees dans le projet ${projet}, et le SQL ecrit dans ${sortieSql}.\nTapez exactement : ${phrase}\n> `);
      if (reponse.trim() !== phrase) {
        sortie.erreur("Confirmation incorrecte : reprise annulee, rien n'a ete ecrit.");
        return 1;
      }
      const pieces = await deposerPieces(svc, r.archive);
      writeFileSync(resolve(sortieSql), sqlReprise(r.archive), { mode: 0o600, flag: "wx" });
      sortie.info(`${pieces} piece(s) deposee(s). SQL ecrit : ${resolve(sortieSql)}`);
      sortie.info("Reste a faire : executer ce fichier UNE fois dans le nouveau projet (psql, avec l'option ON_ERROR_STOP), lire les avertissements, puis supprimer le fichier.");
      return 0;
    } catch (e) {
      const code = e instanceof CopieKycError ? e.message : "erreur_inattendue";
      sortie.erreur(`Reprise interrompue (${code}). Aucune ligne n'a ete ecrite dans la base. Corriger puis relancer : les pieces deja deposees sont simplement remises.`);
      return 1;
    }
  }
  if (!restaurerTest) return 0;

  try {
    const remis = await restaurer(client(env), archive);
    const lignes = Object.values(remis.tables).reduce((s, n) => s + n, 0);
    sortie.info(`Restauration de test : ${lignes} lignes dans ${Object.keys(remis.tables).length} tables, ${remis.pieces} pieces.`);
    return 0;
  } catch (e) {
    const code = e instanceof CopieKycError ? e.message : "erreur_inattendue";
    sortie.erreur(`Restauration de test interrompue (${code}). La base de test doit etre vide et avoir le schema (tous les SQL du projet).`);
    return 1;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const code = await principal(process.argv.slice(2), process.env, { info: (l) => console.log(l), erreur: (l) => console.error(l) });
  process.exit(code);
}
