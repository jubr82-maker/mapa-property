// Refait les effacements de personnes apres une restauration (audit du
// 28 dec. 2026, A32). Une sauvegarde plus ancienne que l'effacement ramene la
// personne. La liste des effacements (table `effacements` : empreintes et
// dates, jamais un nom) est lue dans la sauvegarde la plus recente, puis chaque
// personne est effacee de nouveau avec la regle du site
// (lib/crm/effacement.ts : clients et conformite gardes, journal avant).
// A lancer par Julien dans Terminal.app, apres la restauration. Mode d'emploi :
// docs/sauvegarde.md.
//   Essai, rien n'est change :
//     node --import tsx scripts/restauration/rejouer-effacements.mts
//   Pour de vrai : ajouter --appliquer. Autre source : --key <objet R2>.
// Cible : MAPA_CIBLE_URL et MAPA_CIBLE_CLE_SERVICE, jamais dans la commande.
//
// Dans le doute, rien n'est efface : une demande recue apres l'effacement, ou
// une ligne qu'on ne peut pas attribuer a cette personne, laisse tout en place
// et la compte « a regarder a la main ». N'affiche que des nombres.
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { gunzipSync } from "node:zlib";
import type { SupabaseClient } from "@supabase/supabase-js";
import { ouvrir } from "../../lib/conformite/chiffrement";
import { effacerPersonne, listerPersonne } from "../../lib/crm/effacement";
import { cleFormulaire, DONNEE_ILLISIBLE, ouvrirFormulaire, SOURCES_EMPREINTE, TABLES_FORMULAIRES, type TableFormulaire } from "../../lib/security/formulaires-crypto";

const PRODUCTION_REF = "dutfkblygfvhhwpzxmfz";
const QUI = "restauration";
type Ligne = Record<string, unknown>;
export type Effacement = { empreinte: string; efface_le: string };
/** Ligne de la base restauree rattachee a une empreinte effacee. */
type Trouvee = { id: string; saisie: string; date: string; avant: boolean };

const texte = (v: unknown): string | null => (typeof v === "string" && v.trim() && v !== DONNEE_ILLISIBLE ? v : null);

async function lireTable(svc: SupabaseClient, table: string, cle: string): Promise<Ligne[]> {
  const out: Ligne[] = [];
  for (let de = 0; ; de += 1000) {
    const { data, error } = await svc.from(table).select("*").order(cle, { ascending: true }).range(de, de + 999);
    if (error) throw new Error(`table ${table} illisible (${error.code}) : rien n'a ete efface.`);
    out.push(...((data ?? []) as Ligne[]));
    if ((data ?? []).length < 1000) return out;
  }
}

/** Rend 0 si tout est refait, 1 s'il reste des personnes a regarder a la main. */
export async function rejouerEffacements(o: { svc: SupabaseClient; effacements: readonly Effacement[]; appliquer: boolean; afficher?: (m: string) => void }): Promise<number> {
  const afficher = o.afficher ?? console.log;
  const dates = new Map(o.effacements.map((e) => [e.empreinte, e.efface_le]));
  const trouvees: Trouvee[] = [];
  let illisibles = 0;
  const examiner = (table: string, l: Ligne, cle: string, ouvert: Ligne, colonnes: { email: string; telephone: string | null }) => {
    // L'e-mail d'abord : un telephone partage ne designe pas une personne.
    const [empreinte, saisie] = l.empreinte_email
      ? [String(l.empreinte_email), texte(ouvert[colonnes.email])]
      : [String(l.empreinte_telephone ?? ""), colonnes.telephone ? texte(ouvert[colonnes.telephone]) : null];
    const date = dates.get(empreinte);
    if (!date) return;
    if (!saisie) return void illisibles++;
    const recue = Date.parse(String(l.cree_le ?? l.created_at ?? ""));
    trouvees.push({ id: `${table}|${l[cle]}`, saisie: saisie.trim().toLowerCase(), date, avant: !(recue > Date.parse(date)) });
  };
  // Toutes les lectures d'abord : une panne arrete tout avant la premiere ecriture.
  for (const l of await lireTable(o.svc, "crm_contacts", "id")) examiner("crm_contacts", l, "id", ouvrir("crm_contacts", l), { email: "email", telephone: "telephone" });
  for (const t of TABLES_FORMULAIRES as TableFormulaire[]) for (const l of await lireTable(o.svc, t, cleFormulaire(t))) examiner(t, l, cleFormulaire(t), ouvrirFormulaire(t, l), SOURCES_EMPREINTE[t]);

  if (o.appliquer && o.effacements.length) {
    const { error } = await o.svc.from("effacements").upsert(o.effacements.map(({ empreinte, efface_le }) => ({ empreinte, efface_le })), { onConflict: "empreinte" });
    if (error) throw new Error(`liste des effacements non remise (${error.code}) : rien n'a ete efface.`);
  }
  const effacables = new Set(trouvees.filter((t) => t.avant).map((t) => t.id));
  let faites = 0;
  let gardees = 0;
  let aLaMain = 0;
  for (const saisie of new Set(trouvees.map((t) => t.saisie))) {
    const siennes = trouvees.filter((t) => t.saisie === saisie);
    const l = await listerPersonne(o.svc, QUI, saisie);
    if (!l.ok) throw new Error(`recherche d'une personne impossible (${l.erreur}), ${faites} deja refaite(s) : relancer.`);
    const aEffacer = l.valeur.lignes.filter((x) => x.decision === "effacable" && (x.table === "crm_contacts" || x.table in SOURCES_EMPREINTE));
    if (siennes.some((t) => !t.avant) || aEffacer.some((x) => !effacables.has(`${x.table}|${x.id}`))) {
      aLaMain++;
      continue;
    }
    if (!aEffacer.length) {
      gardees++;
      continue;
    }
    if (o.appliquer) {
      // Demandes recentes confirmees : deja effacees une fois a cette date, et toutes plus vieilles que l'effacement (verifie ci-dessus).
      const r = await effacerPersonne(o.svc, QUI, saisie, l.valeur.signature, new Date(siennes[0].date), true);
      if (!r.ok) throw new Error(`effacement interrompu (${r.erreur}), ${faites} personne(s) deja refaite(s) : relancer.`);
    }
    faites++;
  }
  afficher(`${dates.size} effacement(s) dans la liste.`);
  afficher(`${faites} personne(s) ${o.appliquer ? "effacee(s) de nouveau" : "a effacer de nouveau"}.`);
  if (gardees) afficher(`${gardees} personne(s) gardee(s) : mandat, operation ou conformite.`);
  if (illisibles) afficher(`${illisibles} ligne(s) illisible(s) : verifier FIELD_ENCRYPTION_KEY, la meme que celle du site.`);
  if (aLaMain) afficher(`${aLaMain} personne(s) a regarder a la main, rien n'a ete efface pour elles : une demande plus recente ou une ligne partagee avec quelqu'un d'autre. Outil : fiche du contact ou de la demande, « Effacer une personne ».`);
  return aLaMain || illisibles ? 1 : 0;
}

async function main(): Promise<number> {
  const i = process.argv.indexOf("--key");
  const url = process.env.MAPA_CIBLE_URL?.trim();
  const service = process.env.MAPA_CIBLE_CLE_SERVICE?.trim();
  if (!url || !service) throw new Error("MAPA_CIBLE_URL et MAPA_CIBLE_CLE_SERVICE manquent (voir docs/sauvegarde.md).");
  if (url.includes(PRODUCTION_REF)) throw new Error("la cible est le site en ligne : y effacer une personne se fait dans l'admin.");
  const { config } = await import("dotenv");
  config({ path: join(dirname(fileURLToPath(import.meta.url)), "..", "..", ".env.local"), quiet: true });
  const { decryptBackup, parseBackupKey } = await import("../../lib/backup/crypto");
  const { NIGHTLY_PREFIX } = await import("../../lib/backup/rotation");
  const { getBackupFromR2, isBackupR2Configured, listBackupR2Objects } = await import("../../lib/r2");
  if (!isBackupR2Configured()) throw new Error("stockage des sauvegardes non configure (R2_ACCOUNT_ID, R2_BACKUP_...).");
  const cle = parseBackupKey(process.env.BACKUP_ENCRYPTION_KEY);
  const objet = i > 0 ? process.argv[i + 1] : (await listBackupR2Objects(NIGHTLY_PREFIX)).map((x) => x.key).filter((k) => k.endsWith(".json.gz.enc")).sort().pop();
  if (!objet) throw new Error("aucune sauvegarde trouvee dans R2.");
  const contenu = JSON.parse(gunzipSync(decryptBackup(await getBackupFromR2(objet), cle)).toString("utf8")) as { data?: Record<string, Effacement[]> };
  const effacements = contenu.data?.effacements;
  if (!effacements) throw new Error("cette sauvegarde n'a pas de table effacements (SQL 78b pas lance avant elle).");
  console.log(`Liste lue dans ${objet}${process.argv.includes("--appliquer") ? "" : " (essai, rien ne sera change)"}`);
  const { createClient } = await import("@supabase/supabase-js");
  const svc = createClient(url, service, { auth: { persistSession: false } });
  return rejouerEffacements({ svc, effacements, appliquer: process.argv.includes("--appliquer") });
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main()
    .then((code) => process.exit(code))
    .catch((e) => {
      console.error(`ECHEC : ${e instanceof Error ? e.message : String(e)}`);
      process.exit(1);
    });
}
