// Audit du 28 dec. 2026, A16 : chiffre les textes libres de la conformite deja
// en base (justification du risque et conditions de la decision des dossiers
// KYC, description des incidents de donnees, objet des demandes d'autorite).
// Lance par Julien, coffre charge (NEXT_PUBLIC_SUPABASE_URL,
// SUPABASE_SERVICE_ROLE_KEY, FIELD_ENCRYPTION_KEY dans l'environnement ; la
// MEME cle que le site en ligne). Ordre exact :
//
//   1. mise en ligne du site (il lit le clair et le chiffre) ;
//   2. sauvegarde de la base, comme avant toute reprise ;
//   3. node --import tsx scripts/chiffrer-existant-kyc.mts               essai (par defaut) : compte, n'ecrit rien
//      node --import tsx scripts/chiffrer-existant-kyc.mts --appliquer   chiffre
//      puis un nouvel essai : attendu, 0 a chiffrer partout ;
//   4. SQL 82 (contraintes) : la base refuse ensuite un texte en clair.
//
// Cle : a l'essai comme en vrai, elle doit d'abord ouvrir les valeurs deja
// chiffrees de la base, sinon arret, rien n'est ecrit. Aucune valeur chiffree
// dans la base : arret aussi, le message dit quoi faire (--sans-temoin passe
// outre, apres avoir compare soi-meme la cle avec celle du site).
//
// Ce qui est deja chiffre est laisse tel quel, rien n'est supprime. Coupure au
// milieu, ou texte modifie pendant la reprise (jamais ecrase, compte dans les
// echecs) : relancer, il reprend ce qui reste. N'affiche QUE des nombres.
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { createClient } from "@supabase/supabase-js";
import { sceller, type TableChiffree } from "../lib/conformite/chiffrement";
import { fieldKey } from "../lib/security/field-crypto";
import { ecrireSiInchangee, lireOptions, phraseEchecs, USAGE, verifierCle, type Ligne, type Sortie } from "./chiffrement/outils-reprise";

const TEXTES: { table: TableChiffree; champs: string[] }[] = [
  { table: "kyc_dossiers", champs: ["justification_risque", "conditions_decision"] },
  { table: "registre_incidents_donnees", champs: ["description"] },
  { table: "registre_demandes_autorites", champs: ["objet"] },
];

const enClair = (v: unknown) => typeof v === "string" && v.trim() !== "" && !v.startsWith("f1:");

export async function principal(args: string[], env: Record<string, string | undefined>, sortie: Sortie, opts: { taillePage?: number } = {}): Promise<number> {
  const options = lireOptions(args);
  if (!options) {
    sortie.erreur(`Usage : node --import tsx scripts/chiffrer-existant-kyc.mts ${USAGE}`);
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
  sortie.info(appliquer ? "Textes de la conformite : chiffrement applique." : "Textes de la conformite : ESSAI, rien n'est ecrit (ajouter --appliquer pour ecrire).");
  if (!(await verifierCle(svc, key, options.sansTemoin, sortie))) return 1;
  const page = opts.taillePage ?? 500;
  let erreurs = 0;
  for (const { table, champs } of TEXTES) {
    const c = { lues: 0, a_chiffrer: 0, ecrites: 0, echecs: 0 };
    let panne = false;
    for (let de = 0; ; de += page) {
      const { data, error } = await svc.from(table).select(["id", ...champs].join(",")).order("id").range(de, de + page - 1);
      if (error) {
        panne = true;
        break;
      }
      const lignes = (data ?? []) as unknown as Ligne[];
      for (const l of lignes) {
        c.lues++;
        const clairs = champs.filter((k) => enClair(l[k]));
        if (!clairs.length) continue;
        c.a_chiffrer++;
        if (!appliquer) continue;
        const patch = sceller(table, Object.fromEntries(clairs.map((k) => [k, l[k]])), { key });
        // Le texte lu doit etre encore celui de la base : une saisie faite entre-temps n'est jamais ecrasee.
        if (await ecrireSiInchangee(svc, { table, cle: "id", lue: l, patch, surveillees: clairs })) c.ecrites++;
        else c.echecs++;
      }
      if (lignes.length < page) break;
    }
    if (panne) {
      sortie.erreur(`${table} : lecture impossible. Aucune valeur affichee.`);
      erreurs++;
      continue;
    }
    sortie.info(`${table} : ${c.lues} lues, ${c.a_chiffrer} a chiffrer${appliquer ? `, ${c.ecrites} ecrites, ${c.echecs} echecs` : ""}`);
    if (c.echecs) {
      sortie.erreur(`${table} : ${phraseEchecs(c.echecs)}`);
      erreurs++;
    }
  }
  sortie.info(erreurs ? "Termine avec des points a verifier (voir ci-dessus) : relancer." : appliquer ? "Termine." : "Essai termine.");
  return erreurs ? 1 : 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  process.exit(await principal(process.argv.slice(2), process.env, { info: (l) => console.log(l), erreur: (l) => console.error(l) }));
}
