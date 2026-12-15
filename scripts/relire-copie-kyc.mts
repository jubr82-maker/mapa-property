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
import { existsSync, readFileSync, statSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { createClient } from "@supabase/supabase-js";
import {
  adresseDeTest,
  cleCopie,
  compter,
  CopieKycError,
  dechiffrerCopie,
  empreinteSha256,
  lignesComptes,
  lireLigneSha256,
  restaurer,
  type ArchiveKyc,
} from "../lib/conformite/copie-hors-ligne";

export type Sortie = { info: (l: string) => void; erreur: (l: string) => void };
type Env = Record<string, string | undefined>;

const REFUS = "Cle incorrecte ou copie abimee.";

export async function principal(args: string[], env: Env, sortie: Sortie): Promise<number> {
  const restaurerTest = args.includes("--restaurer-test");
  const fichiers = args.filter((a) => !a.startsWith("--"));
  const inconnus = args.filter((a) => a.startsWith("--") && a !== "--restaurer-test");
  if (fichiers.length !== 1 || inconnus.length) {
    sortie.erreur("Usage : node --import tsx scripts/relire-copie-kyc.mts <fichier.hl1> [--restaurer-test]");
    return 2;
  }
  const chemin = resolve(fichiers[0]);
  if (!existsSync(chemin) || !statSync(chemin).isFile()) {
    sortie.erreur("Fichier introuvable. Verifier que le disque externe est branche et le nom du fichier.");
    return 1;
  }
  const lue = cleCopie(env);
  if ("erreur" in lue) {
    sortie.erreur(lue.erreur);
    return 1;
  }
  // Controle de l'adresse AVANT toute lecture du contenu : jamais de restauration hors test.
  if (restaurerTest) {
    if (!adresseDeTest(env.NEXT_PUBLIC_SUPABASE_URL)) {
      sortie.erreur("Refus : la restauration de test ne se fait que vers une base locale (localhost, 127.0.0.1) ou la fausse base des tests. Jamais vers la base du site.");
      return 1;
    }
    if (!env.SUPABASE_SERVICE_ROLE_KEY?.trim()) {
      sortie.erreur("Variable manquante : SUPABASE_SERVICE_ROLE_KEY (cle de la base de test).");
      return 1;
    }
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
  try {
    archive = dechiffrerCopie(contenu, lue.cle);
  } catch {
    sortie.erreur(REFUS);
    return 1;
  }
  const comptes = compter(archive);
  sortie.info(`Copie lisible (${contenu.length} octets). Contenu :`);
  for (const l of lignesComptes(comptes)) sortie.info(l);
  if (!restaurerTest) return 0;

  try {
    const svc = createClient(env.NEXT_PUBLIC_SUPABASE_URL!, env.SUPABASE_SERVICE_ROLE_KEY!, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    });
    const remis = await restaurer(svc, archive);
    const lignes = Object.values(remis.tables).reduce((s, n) => s + n, 0);
    sortie.info(`Restauration de test : ${lignes} lignes dans ${Object.keys(remis.tables).length} tables, ${remis.pieces} pieces.`);
    return 0;
  } catch (e) {
    const code = e instanceof CopieKycError ? e.message : "erreur_inattendue";
    sortie.erreur(`Restauration de test interrompue (${code}). La base de test doit etre vide et avoir le schema (SQL 49 a 55).`);
    return 1;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const code = await principal(process.argv.slice(2), process.env, { info: (l) => console.log(l), erreur: (l) => console.error(l) });
  process.exit(code);
}
