// Copie de nuit des fichiers du stockage Supabase (audit du 28 dec. 2026, E2),
// lancee par /api/cron/backup apres la sauvegarde des tables.
//   - tous les espaces (documents, conformite, photos...), les prives d'abord ;
//   - seulement les fichiers nouveaux ou changes ; une copie arretee par le
//     temps reprend la nuit suivante, la ou elle en etait ;
//   - tout est chiffre avec BACKUP_ENCRYPTION_KEY, noms de fichiers compris,
//     dans le bucket prive des sauvegardes, sous « fichiers/ » (jamais sous
//     « backups/ », que les rotations effacent) ;
//   - un fichier efface du site quitte la copie apres 30 jours.
// Un objet copie = fichiers/objets/<empreinte>.enc : en-tete JSON (espace,
// chemin, type, taille, sha256) suivi du contenu. L'inventaire chiffre
// fichiers/inventaires/<date>.json.gz.enc dit quel objet est quel fichier.
// Dependances injectees : testable sans reseau. Jamais d'exception.
// Remise en place : scripts/restauration/restaurer-fichiers.mts.
import { createHash } from "node:crypto";
import { gunzipSync, gzipSync } from "node:zlib";
import { decryptBackup, encryptBackup, parseBackupKey } from "@/lib/backup/crypto";
import { stampOf, type StoredObject } from "@/lib/backup/rotation";
import { codeErreur } from "@/lib/security/safe-log";

export const PREFIXE_OBJETS = "fichiers/objets/";
export const PREFIXE_INVENTAIRES = "fichiers/inventaires/";
export const TACHE_FICHIERS = "backup_fichiers";
/** Un fichier efface du site reste encore ce nombre de jours dans la copie. */
export const CONSERVATION_EFFACES_JOURS = 30;
/** Au-dela, sans copie complete, l'alerte part. */
export const AGE_MAX_COPIE_JOURS = 7;
const INVENTAIRES_GARDES = 30;
/** Un fichier est lu en memoire : au-dela, il est refuse et signale. */
export const TAILLE_MAX_FICHIER = 100 * 1024 * 1024;
const PAGE = 1000;
const EN_PARALLELE = 3;
const RESTE_MINIMUM_MS = 20_000;
const DELAI_OPERATION_MS = 30_000;
const MARGE_FIN_MS = 25_000;
const JOUR = 86_400_000;

export type Espace = { id: string; public: boolean; file_size_limit?: number | null; allowed_mime_types?: string[] | null };
/** Ligne rendue par storage.list() : un dossier n'a pas d'identifiant. */
export type Entree = { name: string; id: string | null; updated_at?: string | null; metadata?: Record<string, unknown> | null };
export type LigneInventaire = { espace: string; chemin: string; cle: string; type: string | null; taille: number; sha256: string; copie_le: string; disparu_le: string | null };
export type Inventaire = { format: "mapa-fichiers-v1"; commence_le: string; dernier_complet: string | null; espaces: Espace[]; fichiers: LigneInventaire[] };

export type DepsFichiers = {
  configure: boolean;
  cleBase64: string | undefined;
  /** Heure (ms) apres laquelle plus aucun fichier n'est commence. */
  finMs: number;
  espaces: () => Promise<Espace[]>;
  lister: (espace: string, dossier: string, debut: number, limite: number) => Promise<Entree[]>;
  lire: (espace: string, chemin: string) => Promise<Buffer>;
  deposer: (cle: string, corps: Buffer) => Promise<void>;
  inventorier: (prefixe: string) => Promise<StoredObject[]>;
  relire: (cle: string) => Promise<Buffer>;
  effacer: (cle: string) => Promise<void>;
  noter: (tache: string, ok: boolean, detail: string) => Promise<void>;
  maintenant?: () => number;
};

/** Cause d'un echec, en code court (libelle : admin_alerts.backup_cause_<code>). */
export type CauseSauvegarde = "cle_absente" | "cle_invalide" | "r2_absent" | "inventaire" | "copie" | "disparition" | "retard" | "autre";
export type ResultatFichiers = { ok: boolean; complet: boolean; detail: string; cause: CauseSauvegarde | null; fichiers: number; copies: number };

export function causeSauvegarde(message: string): CauseSauvegarde {
  if (message.includes("backup_key_missing")) return "cle_absente";
  if (message.includes("backup_key_invalid")) return "cle_invalide";
  if (/R2 not configured|r2_absent/i.test(message)) return "r2_absent";
  if (message.includes("inventaire_illisible")) return "inventaire";
  return "autre";
}

const sha256 = (v: Buffer | string) => createHash("sha256").update(v).digest("hex");
export const cleObjet = (espace: string, chemin: string, version: string) => `${PREFIXE_OBJETS}${sha256(`${espace}\0${chemin}\0${version}`)}.enc`;

export function fermerEnveloppe(entete: Record<string, unknown>, contenu: Buffer, cle: Buffer): Buffer {
  const tete = Buffer.from(JSON.stringify(entete), "utf8");
  const longueur = Buffer.alloc(4);
  longueur.writeUInt32BE(tete.length);
  return encryptBackup(Buffer.concat([longueur, tete, contenu]), cle);
}

/** Contenu d'un objet copie, controle avec son empreinte. */
export function ouvrirEnveloppe(objet: Buffer, cle: Buffer): { entete: { espace: string; chemin: string; type: string | null; taille: number; sha256: string }; contenu: Buffer } {
  const clair = decryptBackup(objet, cle);
  const n = clair.readUInt32BE(0);
  const entete = JSON.parse(clair.subarray(4, 4 + n).toString("utf8"));
  const contenu = clair.subarray(4 + n);
  if (contenu.length !== entete.taille || sha256(contenu) !== entete.sha256) throw new Error("contenu_different");
  return { entete, contenu };
}

export function lireInventaire(objet: Buffer, cle: Buffer): Inventaire {
  try {
    const inv = JSON.parse(gunzipSync(decryptBackup(objet, cle)).toString("utf8")) as Inventaire;
    if (inv.format === "mapa-fichiers-v1" && Array.isArray(inv.fichiers) && Array.isArray(inv.espaces)) return inv;
  } catch {
    // mauvaise cle ou fichier abime : dit ci-dessous, jamais ecrase
  }
  throw new Error("inventaire_illisible");
}

export const dernierInventaire = (objets: StoredObject[]): string | null =>
  objets.map((o) => o.key).filter((k) => k.startsWith(PREFIXE_INVENTAIRES) && k.endsWith(".json.gz.enc")).sort().at(-1) ?? null;

async function avecDelai<T>(p: Promise<T>, ms: number): Promise<T> {
  let minuteur: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([p, new Promise<never>((_, non) => { minuteur = setTimeout(() => non(new Error("delai_depasse")), ms); })]);
  } finally {
    clearTimeout(minuteur);
  }
}

export async function copierFichiers(d: DepsFichiers): Promise<ResultatFichiers> {
  let r: ResultatFichiers;
  try {
    r = await passage(d);
  } catch (e) {
    const message = codeErreur(e);
    r = { ok: false, complet: false, detail: `echec ${message}`.slice(0, 300), cause: causeSauvegarde(message), fichiers: 0, copies: 0 };
  }
  await d.noter(TACHE_FICHIERS, r.ok, r.detail).catch(() => undefined);
  return r;
}

async function passage(d: DepsFichiers): Promise<ResultatFichiers> {
  const maintenant = d.maintenant ?? Date.now;
  // Cle et stockage verifies AVANT toute lecture : jamais de copie en clair.
  const cle = parseBackupKey(d.cleBase64);
  if (!d.configure) throw new Error("r2_absent");
  const debut = maintenant();
  const iso = new Date(debut).toISOString();
  const tempsEcoule = () => maintenant() >= d.finMs;
  // Deux essais : une coupure passagere n'est pas un echec. Une operation deja
  // commencee a la fin du temps se termine ou s'arrete dans MARGE_FIN_MS.
  const tenter = async <T>(f: () => Promise<T>, minimum = 5_000): Promise<T> => {
    const delai = () => Math.max(minimum, Math.min(DELAI_OPERATION_MS, d.finMs + MARGE_FIN_MS - maintenant()));
    try {
      return await avecDelai(f(), delai());
    } catch (e) {
      if (maintenant() >= d.finMs + MARGE_FIN_MS) throw e;
      return avecDelai(f(), delai());
    }
  };

  const precedents = await tenter(() => d.inventorier(PREFIXE_INVENTAIRES));
  const dernier = dernierInventaire(precedents);
  const inv: Inventaire = dernier
    ? lireInventaire(await tenter(() => d.relire(dernier)), cle)
    : { format: "mapa-fichiers-v1", commence_le: iso, dernier_complet: null, espaces: [], fichiers: [] };
  const lignes = new Map(inv.fichiers.map((l) => [l.cle, l]));
  const enRetard = () => debut - Date.parse(inv.dernier_complet ?? inv.commence_le) > AGE_MAX_COPIE_JOURS * JOUR;
  const gardes = () => [...lignes.values()].filter((l) => !l.disparu_le).length;

  if (d.finMs - debut < RESTE_MINIMUM_MS) {
    // La sauvegarde des tables a pris tout le temps : pas un echec, sauf si cela dure.
    return { ok: !enRetard(), complet: false, detail: `reporte fichiers=${gardes()}${enRetard() ? " retard" : ""}`, cause: enRetard() ? "retard" : null, fichiers: gardes(), copies: 0 };
  }

  const nomInventaire = `${PREFIXE_INVENTAIRES}${stampOf(new Date(debut))}.json.gz.enc`;
  const enregistrer = async () => {
    const corps = encryptBackup(gzipSync(Buffer.from(JSON.stringify({ ...inv, fichiers: [...lignes.values()] }), "utf8")), cle);
    await tenter(() => d.deposer(nomInventaire, corps), 15_000);
  };

  // Ce qui est vraiment dans la copie : un objet perdu est recopie.
  const presents = new Map((await tenter(() => d.inventorier(PREFIXE_OBJETS))).map((o) => [o.key, o.lastModified?.getTime() ?? debut]));
  const espaces = (await tenter(() => d.espaces())).map(({ id, public: p, file_size_limit, allowed_mime_types }) => ({ id, public: p, file_size_limit, allowed_mime_types }));
  espaces.sort((a, b) => Number(a.public) - Number(b.public) || a.id.localeCompare(b.id));
  const connus = new Set(espaces.map((e) => e.id));
  inv.espaces = [...espaces, ...inv.espaces.filter((e) => !connus.has(e.id) && inv.fichiers.some((l) => l.espace === e.id))];

  const vus = new Set<string>();
  const cheminsVus = new Set<string>();
  const listes = new Set<string>();
  let copies = 0;
  let octets = 0;
  let restants = 0;
  let echecs = 0;

  const copier = async (espace: string, chemin: string, e: Entree) => {
    const taille = typeof e.metadata?.size === "number" ? e.metadata.size : null;
    const marque = typeof e.metadata?.eTag === "string" ? e.metadata.eTag : (e.updated_at ?? "");
    const objet = cleObjet(espace, chemin, `${marque}:${taille ?? ""}`);
    cheminsVus.add(`${espace}\0${chemin}`);
    vus.add(objet);
    const connue = lignes.get(objet);
    if (connue && presents.has(objet)) {
      connue.disparu_le = null;
      return;
    }
    // Tant que la nouvelle version n'est pas copiee, l'ancienne reste la bonne.
    const garderAncienne = () => { for (const l of lignes.values()) if (l.espace === espace && l.chemin === chemin) vus.add(l.cle); };
    if (tempsEcoule()) {
      restants++;
      garderAncienne();
      return;
    }
    try {
      if ((taille ?? 0) > TAILLE_MAX_FICHIER) throw new Error("trop_gros");
      const contenu = await tenter(async () => {
        const c = await d.lire(espace, chemin);
        if (taille !== null && c.length !== taille) throw new Error("taille_differente");
        return c;
      });
      const type = typeof e.metadata?.mimetype === "string" ? e.metadata.mimetype : null;
      const entete = { espace, chemin, type, taille: contenu.length, sha256: sha256(contenu) };
      const corps = fermerEnveloppe(entete, contenu, cle);
      await tenter(() => d.deposer(objet, corps));
      lignes.set(objet, { ...entete, cle: objet, copie_le: iso, disparu_le: null });
      presents.set(objet, maintenant());
      copies++;
      octets += contenu.length;
    } catch {
      echecs++;
      garderAncienne();
    }
  };

  for (const { id: espace } of espaces) {
    const dossiers = [""];
    try {
      while (dossiers.length && !tempsEcoule()) {
        const dossier = dossiers.pop()!;
        for (let debutPage = 0; ; debutPage += PAGE) {
          const page = await tenter(() => d.lister(espace, dossier, debutPage, PAGE));
          const fichiers: [string, Entree][] = [];
          for (const e of page) {
            const chemin = dossier ? `${dossier}/${e.name}` : e.name;
            if (e.id === null) dossiers.push(chemin);
            else if (e.name !== ".emptyFolderPlaceholder") fichiers.push([chemin, e]);
          }
          const avant = copies;
          await Promise.all(Array.from({ length: EN_PARALLELE }, async () => {
            for (let f = fichiers.shift(); f; f = fichiers.shift()) await copier(espace, f[0], f[1]);
          }));
          // Enregistre au fur et a mesure : un arret brutal ne perd que la page en cours.
          if (copies > avant) await enregistrer();
          if (page.length < PAGE) break;
          if (tempsEcoule()) {
            // Dossier lu en partie : l'espace n'est pas « lu en entier ».
            dossiers.push(dossier);
            break;
          }
        }
      }
      if (dossiers.length) restants++;
      else listes.add(espace);
    } catch {
      echecs++;
    }
  }

  // Fichiers qui ne sont plus sur le site : seulement dans les espaces lus en entier.
  const disparus: string[] = [];
  for (const espace of new Set([...lignes.values()].map((l) => l.espace))) {
    if (connus.has(espace) && !listes.has(espace)) continue;
    const actifs = [...lignes.values()].filter((l) => l.espace === espace && !l.disparu_le);
    let perdus = 0;
    for (const l of actifs) {
      if (vus.has(l.cle)) continue;
      l.disparu_le = iso;
      if (!cheminsVus.has(`${espace}\0${l.chemin}`)) perdus++;
    }
    // Espace supprime, ou vide d'un coup : c'est peut-etre un accident.
    if ((!connus.has(espace) && perdus > 0) || (perdus >= 10 && perdus * 2 >= actifs.length)) disparus.push(espace);
  }

  const aEffacer = [...lignes.values()].filter((l) => l.disparu_le && debut - Date.parse(l.disparu_le) > CONSERVATION_EFFACES_JOURS * JOUR).map((l) => l.cle);
  for (const k of aEffacer) lignes.delete(k);
  const complet = !echecs && !restants && [...connus].every((e) => listes.has(e));
  if (complet) inv.dernier_complet = iso;
  await enregistrer();

  // Objets sans ligne (arret brutal) : retires apres deux jours, et seulement apres un passage complet.
  if (complet) for (const [k, depuis] of presents) if (!lignes.has(k) && !aEffacer.includes(k) && debut - depuis > 2 * JOUR) aEffacer.push(k);
  let effaces = 0;
  for (const k of aEffacer) {
    if (!presents.has(k)) continue;
    if (tempsEcoule()) {
      // La ligne est deja retiree : l'objet part a la nuit suivante, avec les objets sans ligne.
      break;
    }
    try {
      await tenter(() => d.effacer(k));
      effaces++;
    } catch {
      echecs++;
    }
  }
  const anciens = [...new Set([...precedents.map((o) => o.key), nomInventaire])].filter((k) => k.endsWith(".json.gz.enc")).sort().slice(0, -INVENTAIRES_GARDES);
  if (!tempsEcoule()) for (const k of anciens) await tenter(() => d.effacer(k)).catch(() => undefined);

  const retard = enRetard();
  const cause: CauseSauvegarde | null = disparus.length ? "disparition" : echecs ? "copie" : retard ? "retard" : null;
  const detail = [
    complet ? "ok complet" : "en cours", `fichiers=${gardes()}`, `copies=${copies}`, `octets=${octets}`, `restants=${restants}`, `echecs=${echecs}`, `effaces=${effaces}`,
    disparus.length ? `disparition=${disparus.join(",")}` : "", retard ? "retard" : "",
  ].filter(Boolean).join(" ");
  return { ok: cause === null, complet, detail: detail.slice(0, 300), cause, fichiers: gardes(), copies };
}
