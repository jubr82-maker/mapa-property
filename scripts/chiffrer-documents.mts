// Audit du 28 dec. 2026 (E6) : reprise des fichiers deja deposes dans la page
// Documents de l'admin (espace prive « documents »), encore lisibles.
// Lancee par Julien APRES la mise en ligne, coffre charge
// (NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, FIELD_ENCRYPTION_KEY,
// la MEME cle que le site en ligne) :
//
//   node --import tsx scripts/chiffrer-documents.mts               essai : compte, n'ecrit rien
//   node --import tsx scripts/chiffrer-documents.mts --appliquer   chiffre
//      puis un nouvel essai : attendu, 0 a chiffrer.
//
// Cle : a l'essai comme en vrai, elle doit d'abord ouvrir les valeurs deja
// chiffrees de la base, sinon arret, rien n'est ecrit. Aucune valeur chiffree
// dans la base : arret aussi, le message dit quoi faire (--sans-temoin passe
// outre, apres avoir compare soi-meme la cle avec celle du site).
//
// Pour chaque document : copie chiffree deposee sous un nouveau nom, relue et
// comparee, ligne mise a jour (jamais si elle a change entre-temps), puis
// seulement ancien fichier efface. Coupure : relancer, elle reprend.
//
// A la fin, tout l'espace est lu : un fichier encore lisible qu'aucun document
// ne cite (coupure juste avant son effacement) est signale par sa date de depot
// et sa taille. Le script ne l'efface pas : le retrouver dans Supabase, Storage,
// « documents », le regarder, puis l'effacer a la main s'il ne sert plus.
// N'affiche que des nombres, des dates et des identifiants.
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { chiffrerDocument, ESPACE_DOCUMENTS, lireDocument } from "../lib/documents/fichier-document";
import { removeDocumentFile } from "../lib/documents/remove-document-file";
import { fieldKey } from "../lib/security/field-crypto";
import { extractStoragePath } from "../lib/storage-signed-url";
import { lireOptions, USAGE, verifierCle, type Sortie } from "./chiffrement/outils-reprise";

const PAGE = 500;
type Fichier = { chemin: string; depose: string; taille: number | null };

const cheminDe = (url: string | null): string | null => {
  const adresse = extractStoragePath(ESPACE_DOCUMENTS, url);
  return adresse ? decodeURIComponent(adresse) : null;
};

/** Tous les fichiers de l'espace, dossiers compris. Leve une erreur si une liste manque. */
async function toutLister(svc: SupabaseClient, dossier = ""): Promise<Fichier[]> {
  const out: Fichier[] = [];
  for (let debut = 0; ; debut += PAGE) {
    const { data, error } = await svc.storage.from(ESPACE_DOCUMENTS).list(dossier, { limit: PAGE, offset: debut, sortBy: { column: "name", order: "asc" } });
    if (error || !Array.isArray(data)) throw new Error("liste_impossible");
    for (const f of data) {
      const chemin = dossier ? `${dossier}/${f.name}` : f.name;
      if (f.id === null) out.push(...(await toutLister(svc, chemin)));
      else out.push({ chemin, depose: f.created_at ?? "date inconnue", taille: (f.metadata as { size?: number } | null)?.size ?? null });
    }
    if (data.length < PAGE) return out;
  }
}

export async function principal(args: string[], env: Record<string, string | undefined>, sortie: Sortie): Promise<number> {
  const options = lireOptions(args);
  if (!options) {
    sortie.erreur(`Usage : node --import tsx scripts/chiffrer-documents.mts ${USAGE}`);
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
  const svc = createClient(env.NEXT_PUBLIC_SUPABASE_URL!, env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false, autoRefreshToken: false } });
  if (!(await verifierCle(svc, key, options.sansTemoin, sortie))) return 1;
  const espace = svc.storage.from(ESPACE_DOCUMENTS);
  const docs: { id: string; file_url: string | null }[] = [];
  for (let debut = 0; ; debut += PAGE) {
    const { data, error } = await svc.from("documents").select("id,file_url").order("id", { ascending: true }).range(debut, debut + PAGE - 1);
    if (error) {
      sortie.erreur("Table documents illisible. Rien n'a ete modifie.");
      return 1;
    }
    docs.push(...((data ?? []) as typeof docs));
    if ((data ?? []).length < PAGE) break;
  }
  let faits = 0;
  let aFaire = 0;
  let echecs = 0;
  const echec = (id: string, quoi: string) => {
    echecs++;
    sortie.erreur(`Document ${id} : ${quoi}.`);
  };
  for (const d of docs) {
    try {
      const chemin = cheminDe(d.file_url);
      if (!chemin) {
        echec(d.id, "adresse hors de l'espace documents");
        continue;
      }
      const lu = await espace.download(chemin);
      if (lu.error || !lu.data) {
        echec(d.id, "fichier introuvable");
        continue;
      }
      const { contenu, chiffre } = lireDocument(Buffer.from(await lu.data.arrayBuffer()), chemin);
      if (chiffre) {
        faits++;
        continue;
      }
      aFaire++;
      if (!appliquer) continue;
      const nouveau = chiffrerDocument(contenu, /\.([a-z0-9]{2,5})$/i.exec(chemin)?.[1].toLowerCase() ?? "bin");
      const url = espace.getPublicUrl(nouveau.chemin).data.publicUrl;
      const depot = await espace.upload(nouveau.chemin, nouveau.chiffre, { contentType: "application/octet-stream", upsert: false });
      const relu = depot.error ? null : (await espace.download(nouveau.chemin)).data;
      const bon = relu && lireDocument(Buffer.from(await relu.arrayBuffer()), nouveau.chemin).contenu.equals(contenu);
      const maj = bon ? await svc.from("documents").update({ file_url: url }).eq("id", d.id).eq("file_url", d.file_url!).select("id") : null;
      if (!maj || maj.error || !maj.data?.length) {
        // N4 : la reponse a pu se perdre apres l'ecriture. L'effacement relit la
        // base sans exclure ce document : « partage » veut dire qu'il cite deja
        // le nouveau fichier, donc que la mise a jour est faite.
        const etat = await removeDocumentFile(null, url);
        if (etat !== "partage") {
          echec(d.id, etat === "echec" ? "reponse de la base perdue, aucun fichier efface, relancer" : "non chiffre, ancien fichier garde, relancer");
          continue;
        }
      }
      const ancienne = d.file_url;
      d.file_url = url;
      if ((await removeDocumentFile(d.id, ancienne)) === "echec") echec(d.id, "chiffre, mais l'ancien fichier lisible n'a pas pu etre efface");
      faits++;
      aFaire--;
    } catch {
      echec(d.id, "erreur, rien n'est affiche");
    }
  }
  // N3 : ancien fichier lisible reste seul apres une coupure ou un effacement en echec.
  const cites = new Set(docs.map((d) => cheminDe(d.file_url)));
  try {
    const oublies: Fichier[] = [];
    for (const f of await toutLister(svc)) {
      if (cites.has(f.chemin)) continue;
      const lu = await espace.download(f.chemin);
      if (lu.error || !lu.data) throw new Error("fichier_illisible");
      const brut = Buffer.from(await lu.data.arrayBuffer());
      // Fichier vide pose par Supabase pour garder un dossier.
      if (brut.length && brut.subarray(0, 6).toString("latin1") !== "MAPAF1") oublies.push(f);
    }
    if (oublies.length) {
      echecs++;
      sortie.erreur(`${oublies.length} fichier(s) lisible(s) cite(s) par aucun document. Dans Supabase, Storage, « documents », les regarder, puis les effacer a la main s'ils ne servent plus :`);
      for (const f of oublies) sortie.erreur(`  depose le ${f.depose}${f.taille === null ? "" : `, ${f.taille} octets`}`);
    }
  } catch {
    echecs++;
    sortie.erreur("Liste de l'espace documents impossible : un ancien fichier lisible oublie ne serait pas vu. Relancer.");
  }
  sortie.info(`${docs.length} document(s) : ${faits} chiffre(s), ${aFaire} a chiffrer, ${echecs} echec(s).${appliquer ? "" : " Essai, rien n'a ete ecrit."}`);
  return echecs ? 1 : 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  process.exit(await principal(process.argv.slice(2), process.env, { info: (l) => console.log(l), erreur: (l) => console.error(l) }));
}
