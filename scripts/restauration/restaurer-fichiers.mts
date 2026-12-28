// Remise en place des photos et documents copies chaque nuit (audit du
// 28 dec. 2026, E2). A lancer par Julien dans Terminal.app, apres la
// restauration de la base. Mode d'emploi : docs/sauvegarde.md.
//
//   Relire la copie sans rien envoyer (essai conseille une fois par mois) :
//     node --import tsx scripts/restauration/restaurer-fichiers.mts --verifier
//   Remettre les fichiers dans le projet Supabase de la cible :
//     node --import tsx scripts/restauration/restaurer-fichiers.mts --restaurer
// Options : --espace <nom> (un seul espace) ; --inventaire <objet R2>.
// Cible : variables MAPA_CIBLE_URL et MAPA_CIBLE_CLE_SERVICE du Terminal,
// jamais dans la commande ni dans un fichier.
//
// Un fichier deja present dans la cible n'est JAMAIS remplace : arrete en
// route, le script se relance et finit le travail. Les fichiers effaces du
// site ne sont pas remis. Aucun nom de fichier n'est affiche.
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createInterface } from "node:readline/promises";
import { dernierInventaire, lireInventaire, ouvrirEnveloppe, PREFIXE_INVENTAIRES, type Espace } from "../../lib/backup/fichiers";

const PRODUCTION_REF = "dutfkblygfvhhwpzxmfz";
/** Espaces qui ne doivent jamais devenir publics, meme si la copie dit le contraire. */
const TOUJOURS_PRIVES = ["documents", "conformite", "offmarket-photos"];

export type Cible = {
  espaces: () => Promise<{ id: string; public: boolean }[]>;
  creer: (e: Espace) => Promise<void>;
  deposer: (espace: string, chemin: string, contenu: Buffer, type: string | null) => Promise<"depose" | "present">;
};
export type Copie = { lister: (prefixe: string) => Promise<{ key: string }[]>; lire: (cle: string) => Promise<Buffer> };

/** Remise en place, dependances injectees (testee sans reseau). Rend le code de sortie. */
export async function restaurerFichiers(o: { copie: Copie; cible: Cible | null; cle: Buffer; espace?: string; inventaire?: string; afficher?: (m: string) => void }): Promise<number> {
  const afficher = o.afficher ?? console.log;
  const nom = o.inventaire ?? dernierInventaire(await o.copie.lister(PREFIXE_INVENTAIRES));
  if (!nom) {
    afficher("ECHEC : aucune copie de fichiers trouvee dans R2.");
    return 1;
  }
  const inv = lireInventaire(await o.copie.lire(nom), o.cle);
  afficher(`Inventaire : ${nom}`);
  afficher(`Derniere copie complete : ${inv.dernier_complet ?? "AUCUNE, la copie n'est pas finie"}`);
  const lignes = inv.fichiers.filter((l) => !l.disparu_le && (!o.espace || l.espace === o.espace));
  const noms = [...new Set([...inv.espaces.map((e) => e.id), ...lignes.map((l) => l.espace)])].filter((id) => !o.espace || id === o.espace).sort();
  if (o.espace && !noms.length) {
    afficher("ECHEC : cet espace n'est pas dans la copie.");
    return 1;
  }

  if (o.cible) {
    const presents = new Map((await o.cible.espaces()).map((e) => [e.id, e.public]));
    for (const id of noms) {
      // Espace inconnu de la copie : prive, on pourra toujours l'ouvrir ensuite.
      const voulu = inv.espaces.find((e) => e.id === id) ?? { id, public: false };
      const estPublic = voulu.public && !TOUJOURS_PRIVES.includes(id);
      if (presents.has(id)) {
        if (presents.get(id) && !estPublic) {
          afficher(`ECHEC : l'espace ${id} est public dans la cible et doit etre prive. Le corriger dans Storage, puis relancer.`);
          return 1;
        }
        continue;
      }
      await o.cible.creer({ ...voulu, public: estPublic });
      afficher(`Espace cree : ${id} (${estPublic ? "public" : "prive"})`);
    }
  }

  let echecs = 0;
  for (const id of noms) {
    const file = lignes.filter((l) => l.espace === id);
    const total = file.length;
    let bons = 0;
    let deja = 0;
    let rates = 0;
    await Promise.all(Array.from({ length: 3 }, async () => {
      for (let l = file.shift(); l; l = file.shift()) {
        try {
          const { entete, contenu } = ouvrirEnveloppe(await o.copie.lire(l.cle), o.cle);
          if (entete.espace !== l.espace || entete.chemin !== l.chemin || entete.sha256 !== l.sha256) throw new Error("fichier_different");
          if (o.cible && (await o.cible.deposer(l.espace, l.chemin, contenu, l.type)) === "present") deja++;
          bons++;
        } catch {
          rates++;
        }
      }
    }));
    echecs += rates;
    afficher(`${rates ? "ECART " : "OK    "} ${id} : ${bons} sur ${total}${o.cible ? `, dont ${deja} deja en place` : " relus et intacts"}`);
  }
  const incomplet = !inv.dernier_complet;
  if (echecs) afficher(`RESULTAT : ${echecs} fichier(s) en echec. Relancer la meme commande : elle ne reprend que ce qui manque.`);
  else if (incomplet) afficher("RESULTAT : ce qui est copie est bon, mais la copie n'a encore jamais ete complete.");
  else afficher(o.cible ? "RESULTAT : tous les fichiers sont en place." : "RESULTAT : la copie des fichiers se relit et elle est complete.");
  return echecs || incomplet ? 1 : 0;
}

async function main(): Promise<number> {
  const option = (nom: string) => {
    const i = process.argv.indexOf(`--${nom}`);
    return i > 0 ? process.argv[i + 1] : undefined;
  };
  const restaurer = process.argv.includes("--restaurer");
  if (restaurer === process.argv.includes("--verifier")) throw new Error("indiquer --verifier ou --restaurer.");
  const { config } = await import("dotenv");
  config({ path: join(dirname(fileURLToPath(import.meta.url)), "..", "..", ".env.local"), quiet: true });
  const { parseBackupKey } = await import("../../lib/backup/crypto");
  const { getBackupFromR2, isBackupR2Configured, listBackupR2Objects } = await import("../../lib/r2");
  if (!isBackupR2Configured()) throw new Error("stockage des sauvegardes non configure (R2_ACCOUNT_ID, R2_BACKUP_...).");
  const cle = parseBackupKey(process.env.BACKUP_ENCRYPTION_KEY);

  let cible: Cible | null = null;
  if (restaurer) {
    const url = process.env.MAPA_CIBLE_URL?.trim();
    const service = process.env.MAPA_CIBLE_CLE_SERVICE?.trim();
    if (!url || !service) throw new Error("MAPA_CIBLE_URL et MAPA_CIBLE_CLE_SERVICE manquent (voir docs/sauvegarde.md).");
    if (url.includes(PRODUCTION_REF)) {
      const attendu = `REMETTRE LES FICHIERS EN PRODUCTION ${PRODUCTION_REF}`;
      const rl = createInterface({ input: process.stdin, output: process.stdout });
      const reponse = await rl.question(`ATTENTION : la cible est le site EN LIGNE.\nTapez exactement : ${attendu}\n> `);
      rl.close();
      if (reponse.trim() !== attendu) throw new Error("confirmation incorrecte, rien n'a ete envoye.");
    }
    const { createClient } = await import("@supabase/supabase-js");
    const stockage = createClient(url, service, { auth: { persistSession: false } }).storage;
    cible = {
      espaces: async () => {
        const { data, error } = await stockage.listBuckets();
        if (error) throw new Error("espaces de la cible illisibles (adresse ou cle fausse).");
        return data;
      },
      creer: async (e) => {
        const { error } = await stockage.createBucket(e.id, { public: e.public, fileSizeLimit: e.file_size_limit ?? undefined, allowedMimeTypes: e.allowed_mime_types ?? undefined });
        if (error) throw new Error(`espace ${e.id} non cree.`);
      },
      deposer: async (espace, chemin, contenu, type) => {
        const { error } = await stockage.from(espace).upload(chemin, contenu, { contentType: type ?? "application/octet-stream", upsert: false });
        if (!error) return "depose";
        if (/exists|duplicate/i.test(error.message)) return "present";
        throw new Error("envoi_refuse");
      },
    };
  }
  return restaurerFichiers({ copie: { lister: listBackupR2Objects, lire: getBackupFromR2 }, cible, cle, espace: option("espace"), inventaire: option("inventaire") });
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main()
    .then((code) => process.exit(code))
    .catch((e) => {
      console.error(`ECHEC : ${e instanceof Error ? e.message : String(e)}`);
      process.exit(1);
    });
}
