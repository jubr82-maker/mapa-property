// Rotation des sauvegardes nocturnes (oct. 2026) : 30 jours sont gardes, les
// plus anciennes supprimees par la tache elle-meme.
// Chaque sauvegarde = un fichier chiffre (.json.gz.enc) et son resume
// (.counts.json, nombres de lignes par table, sans contenu).
export const NIGHTLY_PREFIX = "backups/nightly/";
export const KEEP_BACKUPS = 30;

export type StoredObject = { key: string; lastModified?: Date; size?: number };

/** Horodatage du nom de fichier : backups/nightly/2026-10-08T01-00-04Z.json.gz.enc */
export function backupStamp(key: string): string | null {
  return key.match(/^backups\/nightly\/(\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}Z)\.(json\.gz\.enc|counts\.json)$/)?.[1] ?? null;
}

/** Fichiers de sauvegarde, avec ou sans resume, du plus recent au plus ancien. */
function fichiers(objects: StoredObject[]): { bonnes: string[]; sansResume: string[] } {
  const dates = (fin: string) => new Set(objects.filter((o) => o.key.endsWith(fin)).map((o) => backupStamp(o.key)).filter((s): s is string => !!s));
  const resumes = dates(".counts.json");
  const toutes = [...dates(".json.gz.enc")].sort().reverse();
  return { bonnes: toutes.filter((s) => resumes.has(s)), sansResume: toutes.filter((s) => !resumes.has(s)) };
}

/**
 * Sauvegardes presentes, de la plus recente a la plus ancienne. Le resume est
 * depose seulement apres la relecture complete du fichier : sans lui, le
 * fichier est abime ou n'a jamais ete relu, il ne compte pas (N5).
 */
export function listStamps(objects: StoredObject[]): string[] {
  return fichiers(objects).bonnes;
}

/** Derniere bonne sauvegarde, et nombre de fichiers plus recents ignores faute de resume. */
export function derniereBonne(objects: StoredObject[]): { cle: string | null; ignorees: number } {
  const { bonnes, sansResume } = fichiers(objects);
  return { cle: bonnes[0] ? `${NIGHTLY_PREFIX}${bonnes[0]}.json.gz.enc` : null, ignorees: sansResume.filter((s) => !bonnes[0] || s > bonnes[0]).length };
}

/** Sauvegardes du jour gardees en plus, si plusieurs ont ete lancees a la main. */
const DERNIERES_GARDEES = 5;

/**
 * Objets a supprimer : on garde la derniere sauvegarde de chacun des `keep`
 * jours les plus recents, et les cinq dernieres quoi qu'il arrive. Avant (E21),
 * 30 lancements a la main le meme jour chassaient tout l'historique. Les
 * fichiers sans resume suivent la meme regle, comptes a part : ils ne prennent
 * jamais la place d'une bonne sauvegarde et ne s'accumulent pas.
 */
export function keysToDelete(objects: StoredObject[], keep = KEEP_BACKUPS): string[] {
  const aGarder = (stamps: string[]): string[] => {
    const parJour = new Map<string, string>();
    for (const s of stamps) if (!parJour.has(s.slice(0, 10))) parJour.set(s.slice(0, 10), s);
    return [...[...parJour.values()].slice(0, keep), ...stamps.slice(0, DERNIERES_GARDEES)];
  };
  const { bonnes, sansResume } = fichiers(objects);
  const keepStamps = new Set([...aGarder(bonnes), ...aGarder(sansResume)]);
  return objects.filter((o) => {
    const s = backupStamp(o.key);
    return s !== null && !keepStamps.has(s);
  }).map((o) => o.key);
}

/**
 * Sauvegardes faites depuis le Mac (pnpm backup) a retirer : les siennes
 * seulement, jamais celles de la nuit (E22), de plus de `jours` jours, en
 * gardant toujours les cinq dernieres.
 */
export function manuellesAEffacer(objets: StoredObject[], maintenant: number, jours = 30): string[] {
  return objets
    .filter((o) => /^backups\/backup-[^/]+$/.test(o.key) && o.lastModified)
    .sort((a, b) => b.lastModified!.getTime() - a.lastModified!.getTime())
    .slice(DERNIERES_GARDEES)
    .filter((o) => maintenant - o.lastModified!.getTime() > jours * 86_400_000)
    .map((o) => o.key);
}

export function stampOf(now: Date): string {
  return now.toISOString().replace(/\.\d{3}Z$/, "Z").replace(/:/g, "-");
}
