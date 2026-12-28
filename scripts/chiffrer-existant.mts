// Barriere IA (15 dec. 2026) : reprise des lignes deja en base des tables
// de formulaires (leads, estimation_requests, offmarket_requests,
// nda_requests, arcova_waitlist), et depuis l'audit du 28 dec. 2026 des
// mandats et des donnees privees des recherches (property_search_private).
// Lancee par Julien, coffre charge (NEXT_PUBLIC_SUPABASE_URL,
// SUPABASE_SERVICE_ROLE_KEY, FIELD_ENCRYPTION_KEY dans l'environnement ; la
// MEME cle que le site en ligne). Ordre exact, sans sauter d'etape :
//
//   1. SQL 78 (supabase/manual/78_chiffrement_mandats.sql) : copie de
//      sauvegarde et colonnes d'empreinte ;
//   2. mise en ligne du site ;
//   3. essai, puis reprise :
//   node --import tsx scripts/chiffrer-existant.mts               essai (par defaut) : compte, n'ecrit rien
//   node --import tsx scripts/chiffrer-existant.mts --appliquer   chiffre et calcule les empreintes
//      puis un nouvel essai : attendu, 0 a chiffrer partout ;
//   4. SQL 79 (contraintes) : la base refuse ensuite une valeur en clair.
//
// Cle : a l'essai comme en vrai, le script essaie d'abord la cle sur des
// valeurs deja chiffrees de la base. Une seule ne s'ouvre pas : arret, rien
// n'est ecrit. Aucune valeur chiffree dans la base : arret aussi, le message
// dit quoi faire ; --sans-temoin passe outre, apres avoir compare soi-meme la
// cle avec celle du site.
//
// Coupure au milieu : relancer la meme commande, elle reprend ce qui reste.
// Ligne modifiee dans l'admin pendant la reprise : jamais ecrasee, comptee
// dans les echecs ; relancer la meme commande.
//
// Pour chaque ligne : les champs personnels encore en clair sont chiffres
// (f1:, contexte table.champ) ; ce qui est deja chiffre est laisse tel
// quel ; les empreintes h1: de l'e-mail et du telephone sont calculees si
// elles manquent (valeur dechiffree en memoire seulement). Une ligne qui
// contient une valeur chiffree avec une autre cle n'est pas touchee du tout
// (« illisibles »). Rien n'est supprime. Relancable sans risque : une ligne
// deja faite est sautee. N'affiche QUE des nombres par table, jamais une valeur.
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import {
  CHAMPS_FORMULAIRES,
  CHAMPS_JSON_FORMULAIRES,
  cleFormulaire,
  DONNEE_ILLISIBLE,
  ligneEnClair,
  ouvrirFormulaire,
  scellerFormulaire,
  SOURCES_EMPREINTE,
  TABLES_FORMULAIRES,
  type TableFormulaire,
} from "../lib/security/formulaires-crypto";
import { empreinteEmail, empreinteTelephone } from "../lib/conformite/chiffrement";
import { fieldKey } from "../lib/security/field-crypto";
import { ecrireSiInchangee, FORMAT_CHIFFRE, lireOptions, phraseEchecs, USAGE, verifierCle, type Ligne, type Sortie } from "./chiffrement/outils-reprise";

type Env = Record<string, string | undefined>;
export type Compte = { lues: number; a_chiffrer: number; empreintes_a_calculer: number; deja_faites: number; illisibles: number; ecrites: number; echecs: number };

const vide = (v: unknown) => v === null || v === undefined || (typeof v === "string" && v.trim() === "");
const chiffre = (v: unknown) => typeof v === "string" && v.startsWith("f1:");

/** Une valeur deja chiffree, a n'importe quel niveau de la ligne, ne s'ouvre pas avec cette cle. */
function fermee(brut: unknown, ouvert: unknown): boolean {
  if (typeof brut === "string") return FORMAT_CHIFFRE.test(brut) && ouvert === DONNEE_ILLISIBLE;
  return !!brut && typeof brut === "object" && Object.entries(brut).some(([k, v]) => fermee(v, (ouvert as Ligne | undefined)?.[k]));
}

/**
 * Modifications a ecrire pour une ligne (seulement les colonnes qui
 * changent), ou null si rien a faire. Fonction pure, cle fournie. Une valeur
 * chiffree avec une autre cle : la ligne entiere est laissee telle quelle,
 * jamais chiffree une seconde fois.
 */
export function reprendreLigne(table: TableFormulaire, ligne: Ligne, key: Buffer): { patch: Ligne | null; clair: boolean; empreintes: boolean; illisible: boolean } {
  if (fermee(ligne, ouvrirFormulaire(table, ligne, { key }))) return { patch: null, clair: false, empreintes: false, illisible: true };
  const src = SOURCES_EMPREINTE[table];
  const clair = ligneEnClair(table, ligne);
  const manqueEmail = !vide(ligne[src.email]) && vide(ligne.empreinte_email);
  const manqueTel = src.telephone !== null && !vide(ligne[src.telephone]) && vide(ligne.empreinte_telephone);
  if (!clair && !manqueEmail && !manqueTel) return { patch: null, clair: false, empreintes: false, illisible: false };

  const scelle = scellerFormulaire(table, ligne, { key }) as Ligne;
  // Champ deja chiffre sans empreinte : dechiffre en memoire pour la calculer.
  if (manqueEmail && chiffre(ligne[src.email]) && vide(scelle.empreinte_email)) {
    const v = (ouvrirFormulaire(table, { [src.email]: ligne[src.email] }, { key }) as Ligne)[src.email];
    if (v !== DONNEE_ILLISIBLE) scelle.empreinte_email = empreinteEmail(String(v), { key });
  }
  if (manqueTel && src.telephone && chiffre(ligne[src.telephone]) && vide(scelle.empreinte_telephone)) {
    const v = (ouvrirFormulaire(table, { [src.telephone]: ligne[src.telephone] }, { key }) as Ligne)[src.telephone];
    if (v !== DONNEE_ILLISIBLE) scelle.empreinte_telephone = empreinteTelephone(String(v), { key });
  }
  const colonnes = [...CHAMPS_FORMULAIRES[table], ...Object.keys(CHAMPS_JSON_FORMULAIRES[table] ?? {}), "workflow_history", "empreinte_email", "empreinte_telephone"];
  const patch: Ligne = {};
  for (const c of colonnes) {
    if (!(c in scelle)) continue;
    if (JSON.stringify(scelle[c] ?? null) !== JSON.stringify(ligne[c] ?? null)) patch[c] = scelle[c];
  }
  return { patch: Object.keys(patch).length ? patch : null, clair, empreintes: manqueEmail || manqueTel, illisible: false };
}

async function reprendreTable(svc: SupabaseClient, table: TableFormulaire, key: Buffer, appliquer: boolean, taillePage: number): Promise<Compte | "sql_absent" | "table_absente"> {
  const cle = cleFormulaire(table);
  const c: Compte = { lues: 0, a_chiffrer: 0, empreintes_a_calculer: 0, deja_faites: 0, illisibles: 0, ecrites: 0, echecs: 0 };
  for (let debut = 0; ; debut += taillePage) {
    const { data, error } = await svc.from(table).select("*").order(cle, { ascending: true }).range(debut, debut + taillePage - 1);
    if (error) {
      if (error.code === "42P01" || error.code === "PGRST205") return "table_absente";
      throw new Error(`lecture_${table}`);
    }
    const lignes = (data ?? []) as Ligne[];
    if (debut === 0 && lignes.length && !("empreinte_email" in lignes[0])) return "sql_absent";
    for (const l of lignes) {
      c.lues++;
      const r = reprendreLigne(table, l, key);
      if (r.illisible) c.illisibles++;
      if (!r.patch) {
        if (!r.illisible) c.deja_faites++;
        continue;
      }
      if (r.clair) c.a_chiffrer++;
      if (r.empreintes) c.empreintes_a_calculer++;
      if (!appliquer) continue;
      // Une empreinte se calcule depuis l'e-mail ou le telephone : eux aussi doivent etre inchanges.
      const src = SOURCES_EMPREINTE[table];
      const sources = [..."empreinte_email" in r.patch ? [src.email] : [], ..."empreinte_telephone" in r.patch && src.telephone ? [src.telephone] : []];
      const surveillees = [...new Set([...Object.keys(r.patch), ...sources])];
      if (await ecrireSiInchangee(svc, { table, cle, lue: l, patch: r.patch, surveillees })) c.ecrites++;
      else c.echecs++;
    }
    if (lignes.length < taillePage) break;
  }
  return c;
}

export async function principal(args: string[], env: Env, sortie: Sortie, opts: { taillePage?: number } = {}): Promise<number> {
  const options = lireOptions(args);
  if (!options) {
    sortie.erreur(`Usage : node --import tsx scripts/chiffrer-existant.mts ${USAGE}`);
    return 2;
  }
  const { appliquer } = options;
  const manquantes = ["NEXT_PUBLIC_SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY", "FIELD_ENCRYPTION_KEY"].filter((k) => !env[k]?.trim());
  if (manquantes.length) {
    sortie.erreur(`Variable(s) manquante(s) : ${manquantes.join(", ")}. Charger le coffre puis relancer.`);
    return 1;
  }
  let key: Buffer;
  try {
    key = fieldKey(env.FIELD_ENCRYPTION_KEY);
  } catch {
    sortie.erreur("FIELD_ENCRYPTION_KEY invalide (32 octets en base64 attendus). Aucune valeur affichee.");
    return 1;
  }
  const svc = createClient(env.NEXT_PUBLIC_SUPABASE_URL!, env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
  sortie.info(appliquer ? "Reprise des formulaires : chiffrement applique." : "Reprise des formulaires : ESSAI, rien n'est ecrit (ajouter --appliquer pour ecrire).");
  if (!(await verifierCle(svc, key, options.sansTemoin, sortie))) return 1;
  let erreurs = 0;
  for (const table of TABLES_FORMULAIRES) {
    try {
      const r = await reprendreTable(svc, table, key, appliquer, opts.taillePage ?? 500);
      if (r === "table_absente") {
        sortie.info(`${table} : table absente, sautee.`);
        continue;
      }
      if (r === "sql_absent") {
        sortie.erreur(`${table} : colonnes d'empreinte absentes. Executer le SQL ${table === "mandats" || table === "property_search_private" ? 78 : 56} avant la reprise.`);
        erreurs++;
        continue;
      }
      sortie.info(
        `${table} : ${r.lues} lues, ${r.a_chiffrer} a chiffrer, ${r.empreintes_a_calculer} empreintes a calculer, ${r.deja_faites} deja faites, ${r.illisibles} illisibles` +
          (appliquer ? `, ${r.ecrites} ecrites, ${r.echecs} echecs` : ""),
      );
      if (r.echecs) sortie.erreur(`${table} : ${phraseEchecs(r.echecs)}`);
      if (r.echecs || r.illisibles) erreurs++;
    } catch {
      sortie.erreur(`${table} : lecture impossible. Aucune valeur affichee.`);
      erreurs++;
    }
  }
  sortie.info(erreurs ? "Termine avec des points a verifier (voir ci-dessus)." : appliquer ? "Termine." : "Essai termine.");
  return erreurs ? 1 : 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const code = await principal(process.argv.slice(2), process.env, { info: (l) => console.log(l), erreur: (l) => console.error(l) });
  process.exit(code);
}
