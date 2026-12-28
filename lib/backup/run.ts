// Lancement d'une sauvegarde (oct. 2026) : partage entre la tache nocturne
// (/api/cron/backup) et le bouton "Lancer une sauvegarde maintenant" de
// Sante du site (action admin). Meme export, meme chiffrement, meme depot,
// meme journal cron_runs (tache "backup"). La copie des fichiers du stockage
// (28 dec. 2026, tache "backup_fichiers") suit la sauvegarde de la nuit.
import { supabaseService } from "@/lib/supabase-service";
import { exportDatabase } from "@/lib/backup/export";
import { causeSauvegarde, copierFichiers, type Entree, type ResultatFichiers } from "@/lib/backup/fichiers";
import { runNightlyBackup, type NightlyResult } from "@/lib/backup/nightly";
import { recordCronRun } from "@/lib/pilotage/health";
import { sendAdminAlert } from "@/lib/pilotage/alerts";
import { deleteBackupFromR2, getBackupFromR2, isBackupR2Configured, listBackupR2Objects, uploadBackupToR2 } from "@/lib/r2";

// Duree maximale d'une fonction (formule Hobby, Fluid Compute : 300 s).
// L'export s'arrete de lui-meme a 240 s, avec une cause explicite.
export const BACKUP_EXPORT_BUDGET_MS = 240_000;
/**
 * Plus aucun fichier commence apres 180 s, comptees depuis le debut de la
 * fonction ; une operation deja commencee a encore 25 s au plus. Il reste
 * assez de temps pour les controles de la nuit, sous la limite de 300 s.
 */
export const FICHIERS_BUDGET_MS = 180_000;

/** origin : "nuit" (tache planifiee) ou "manuelle" (bouton admin), note dans le journal. */
export async function runBackupNow(origin: "nuit" | "manuelle"): Promise<NightlyResult> {
  const started = Date.now();
  const resultat = await runNightlyBackup({
    exportDb: () => exportDatabase(supabaseService(), { deadlineMs: started + BACKUP_EXPORT_BUDGET_MS }),
    put: async (key, body, type) => {
      await uploadBackupToR2(body, key, type);
    },
    read: (key) => getBackupFromR2(key),
    list: (prefix) => listBackupR2Objects(prefix),
    remove: (key) => deleteBackupFromR2(key),
    record: (task, ok, detail) => recordCronRun(task, ok, origin === "manuelle" ? `manuelle : ${detail}` : detail),
    // Lue a chaque lancement, jamais journalisee ni renvoyee.
    keyBase64: process.env.BACKUP_ENCRYPTION_KEY,
  });
  // Echec : alerte tout de suite, sans attendre le compte rendu du matin.
  if (!resultat.ok) await sendAdminAlert("backup_failed", { backup_part: "t:backup_part_base", backup_cause: `t:backup_cause_${causeSauvegarde(resultat.detail)}` });
  return resultat;
}

/** Copie des fichiers, dans le temps laisse par la sauvegarde des tables. Jamais d'exception. */
export async function runFilesBackup(startedAt: number): Promise<ResultatFichiers> {
  const resultat = await copierFichiers({
    configure: isBackupR2Configured(),
    cleBase64: process.env.BACKUP_ENCRYPTION_KEY,
    finMs: startedAt + FICHIERS_BUDGET_MS,
    espaces: async () => {
      const { data, error } = await supabaseService().storage.listBuckets();
      if (error || !data) throw new Error("espaces_illisibles");
      return data;
    },
    lister: async (espace, dossier, debut, limite) => {
      const { data, error } = await supabaseService().storage.from(espace).list(dossier, { limit: limite, offset: debut, sortBy: { column: "name", order: "asc" } });
      if (error || !data) throw new Error("dossier_illisible");
      return data as Entree[];
    },
    lire: async (espace, chemin) => {
      const { data, error } = await supabaseService().storage.from(espace).download(chemin);
      if (error || !data) throw new Error("fichier_illisible");
      return Buffer.from(await data.arrayBuffer());
    },
    deposer: async (cle, corps) => {
      await uploadBackupToR2(corps, cle, "application/octet-stream");
    },
    inventorier: (prefixe) => listBackupR2Objects(prefixe),
    relire: (cle) => getBackupFromR2(cle),
    effacer: (cle) => deleteBackupFromR2(cle),
    noter: (tache, ok, detail) => recordCronRun(tache, ok, detail),
  });
  if (!resultat.ok) await sendAdminAlert("backup_failed", { backup_part: "t:backup_part_fichiers", backup_cause: `t:backup_cause_${resultat.cause ?? "autre"}` });
  return resultat;
}
