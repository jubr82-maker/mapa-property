// Copie hors ligne des dossiers KYC (dec. 2026), lancee par Julien une fois
// par mois, coffre charge (NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY
// et KYC_OFFLINE_KEY dans l'environnement) :
//
//   node --import tsx scripts/copie-hors-ligne-kyc.mts --vers /Volumes/<disque>/MAPA-KYC
//   node --import tsx scripts/copie-hors-ligne-kyc.mts --essai     (compte, n'ecrit rien)
//
// Ecrit mapa-kyc-AAAA-MM-JJ.hl1 (chiffre avec KYC_OFFLINE_KEY) et
// mapa-kyc-AAAA-MM-JJ.hl1.sha256 (verifiable par « shasum -a 256 -c »),
// relit le fichier ecrit pour verifier qu'il se dechiffre, puis note la date
// dans public.kyc_copies_hors_ligne (des nombres seulement). Une piece
// introuvable ou une table absente : « COPIE INCOMPLETE », code 1, date pas
// notee.
// N'affiche que des nombres et le nom du fichier ecrit, jamais une valeur.
// Tables copiees : TABLES_COPIE dans lib/conformite/copie-hors-ligne.ts.
import { closeSync, existsSync, fsyncSync, openSync, readFileSync, realpathSync, renameSync, statSync, unlinkSync, writeSync } from "node:fs";
import { basename, dirname, join, resolve, sep } from "node:path";
import { pathToFileURL } from "node:url";
import { createClient } from "@supabase/supabase-js";
import {
  chiffrerCopie,
  cleCopie,
  compter,
  compteursPourBase,
  construireArchive,
  CopieKycError,
  dechiffrerCopie,
  empreinteSha256,
  ligneSha256,
  lignesComptes,
  nomCopie,
  tablesManquantes,
} from "../lib/conformite/copie-hors-ligne";

export type Sortie = { info: (l: string) => void; erreur: (l: string) => void };
type Env = Record<string, string | undefined>;

const RACINE_DEPOT = resolve(import.meta.dirname, "..");

/** Vrai si le dossier est dans le depot, ou dans n'importe quel dossier suivi par git. */
export function dansUnDepot(dossier: string, racineDepot = RACINE_DEPOT): boolean {
  const reel = realpathSync(dossier);
  const racine = existsSync(racineDepot) ? realpathSync(racineDepot) : racineDepot;
  if (reel === racine || reel.startsWith(racine + sep)) return true;
  for (let d = reel; ; d = dirname(d)) {
    if (existsSync(join(d, ".git"))) return true;
    if (dirname(d) === d) return false;
  }
}

function ecrireSansEcraser(chemin: string, contenu: Buffer | string): void {
  const fd = openSync(chemin, "wx", 0o600);
  try {
    writeSync(fd, typeof contenu === "string" ? Buffer.from(contenu, "utf8") : contenu);
    fsyncSync(fd);
  } finally {
    closeSync(fd);
  }
}

function nomLibre(dossier: string, d: Date): string {
  const base = nomCopie(d);
  if (!existsSync(join(dossier, base)) && !existsSync(join(dossier, `${base}.sha256`))) return base;
  for (let i = 2; ; i++) {
    const n = base.replace(/\.hl1$/, `-${i}.hl1`);
    if (!existsSync(join(dossier, n)) && !existsSync(join(dossier, `${n}.sha256`))) return n;
  }
}

export async function principal(
  args: string[],
  env: Env,
  sortie: Sortie,
  opts: { racineDepot?: string; maintenant?: () => Date; taillePage?: number } = {},
): Promise<number> {
  const essai = args.includes("--essai");
  const iVers = args.indexOf("--vers");
  const vers = iVers >= 0 ? args[iVers + 1] : undefined;
  const inconnus = args.filter((a, i) => a.startsWith("--") && a !== "--essai" && a !== "--vers" && i !== iVers + 1);
  if (inconnus.length || (iVers >= 0 && (!vers || vers.startsWith("--")))) {
    sortie.erreur("Usage : node --import tsx scripts/copie-hors-ligne-kyc.mts --vers <dossier du disque externe> [--essai]");
    return 2;
  }
  if (!vers && !essai) {
    sortie.erreur("Dossier cible manquant. Usage : node --import tsx scripts/copie-hors-ligne-kyc.mts --vers /Volumes/<disque>/MAPA-KYC");
    return 2;
  }

  const manquantes = ["NEXT_PUBLIC_SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY", "KYC_OFFLINE_KEY"].filter((k) => !env[k]?.trim());
  if (manquantes.length) {
    sortie.erreur(`Variable${manquantes.length > 1 ? "s" : ""} manquante${manquantes.length > 1 ? "s" : ""} : ${manquantes.join(", ")}. Charger le coffre puis relancer.`);
    return 1;
  }
  const lue = cleCopie(env);
  if ("erreur" in lue) {
    sortie.erreur(lue.erreur);
    return 1;
  }

  let dossier: string | null = null;
  if (vers) {
    dossier = resolve(vers);
    if (!existsSync(dossier) || !statSync(dossier).isDirectory()) {
      sortie.erreur("Le dossier cible n'existe pas. Brancher le disque externe et creer le dossier, puis relancer.");
      return 1;
    }
    if (dansUnDepot(dossier, opts.racineDepot ?? RACINE_DEPOT)) {
      sortie.erreur("Refus : le dossier cible est dans un depot git. Une copie KYC ne doit jamais finir dans git. Choisir un dossier du disque externe.");
      return 1;
    }
  }

  const maintenant = opts.maintenant ?? (() => new Date());
  let provisoire: string | null = null;
  try {
    const svc = createClient(env.NEXT_PUBLIC_SUPABASE_URL!, env.SUPABASE_SERVICE_ROLE_KEY!, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    });
    const archive = await construireArchive(svc, { taillePage: opts.taillePage, maintenant });
    const comptes = compter(archive);
    const fichier = chiffrerCopie(archive, lue.cle);

    sortie.info(essai ? "Copie hors ligne KYC, essai (rien n'est ecrit) :" : "Copie hors ligne KYC :");
    for (const l of lignesComptes(comptes)) sortie.info(l);
    if (comptes.pieces_introuvables > 0) sortie.info(`ATTENTION : ${comptes.pieces_introuvables} piece(s) introuvable(s) dans l'espace conformite.`);
    const manquantesBase = tablesManquantes(comptes);
    if (manquantesBase.length) sortie.info(`ATTENTION : table(s) absente(s) de la base : ${manquantesBase.join(", ")}.`);

    if (essai || !dossier) {
      sortie.info(`Taille de la copie : ${fichier.length} octets. Essai termine, aucun fichier ecrit.`);
      return 0;
    }

    const nom = nomLibre(dossier, maintenant());
    const chemin = join(dossier, nom);
    provisoire = `${chemin}.partiel`;
    ecrireSansEcraser(provisoire, fichier);
    renameSync(provisoire, chemin);
    provisoire = null;
    const empreinte = empreinteSha256(fichier);
    ecrireSansEcraser(`${chemin}.sha256`, ligneSha256(empreinte, nom));

    // Relecture du fichier ecrit : meme empreinte, se dechiffre, memes nombres.
    const relu = readFileSync(chemin);
    const comptesRelus = compter(dechiffrerCopie(relu, lue.cle));
    if (empreinteSha256(relu) !== empreinte || JSON.stringify(comptesRelus) !== JSON.stringify(comptes)) {
      sortie.erreur("La copie ecrite ne se relit pas a l'identique. Verifier le disque et relancer.");
      return 1;
    }

    sortie.info(`Fichier ecrit : ${chemin} (${fichier.length} octets)`);
    sortie.info(`Empreinte de controle : ${basename(chemin)}.sha256`);
    sortie.info("Relecture : la copie se dechiffre et contient les memes nombres.");

    // Copie incomplete : le fichier reste (mieux que rien), mais elle n'est pas
    // notee comme faite, et le rappel mensuel continue (audit, E17).
    if (comptes.pieces_introuvables > 0 || manquantesBase.length) {
      sortie.erreur("COPIE INCOMPLETE : la date n'est PAS notee dans la base, le rappel mensuel continue.");
      if (comptes.pieces_introuvables > 0) sortie.erreur(`  ${comptes.pieces_introuvables} piece(s) citee(s) par un dossier et introuvable(s) dans l'espace conformite.`);
      if (manquantesBase.length) sortie.erreur(`  Table(s) absente(s) : ${manquantesBase.join(", ")}. Passer d'abord les SQL du projet qui les creent.`);
      sortie.erreur("  Garder ce fichier, corriger, puis relancer la copie.");
      return 1;
    }

    const { error } = await svc.from("kyc_copies_hors_ligne").insert({
      faite_le: archive.manifeste.faite_le,
      taille_octets: fichier.length,
      empreinte_sha256: empreinte,
      compteurs: compteursPourBase(comptes),
    });
    sortie.info(error ? "Date non notee dans la base (table kyc_copies_hors_ligne absente ou refusee) : la copie reste valable." : "Date de la copie notee dans la base.");
    return 0;
  } catch (e) {
    const code = e instanceof CopieKycError ? e.message : "erreur_inattendue";
    sortie.erreur(`Copie interrompue (${code}). Aucune donnee affichee. Relancer ; si cela persiste, garder ce code.`);
    // Fichier provisoire eventuel (chiffre, incomplet) : retire.
    if (provisoire && existsSync(provisoire)) unlinkSync(provisoire);
    return 1;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const code = await principal(process.argv.slice(2), process.env, { info: (l) => console.log(l), erreur: (l) => console.error(l) });
  process.exit(code);
}
