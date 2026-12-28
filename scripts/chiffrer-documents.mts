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
// Pour chaque document : copie chiffree deposee sous un nouveau nom, relue et
// comparee, ligne mise a jour, puis seulement ancien fichier efface. Coupure :
// relancer, elle reprend. N'affiche que des nombres et des identifiants.
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { createClient } from "@supabase/supabase-js";
import { chiffrerDocument, ESPACE_DOCUMENTS, lireDocument } from "../lib/documents/fichier-document";
import { removeDocumentFile } from "../lib/documents/remove-document-file";
import { extractStoragePath } from "../lib/storage-signed-url";

type Sortie = { info: (l: string) => void; erreur: (l: string) => void };
const PAGE = 500;

export async function principal(args: string[], env: Record<string, string | undefined>, sortie: Sortie): Promise<number> {
  if (args.some((a) => a !== "--appliquer")) {
    sortie.erreur("Usage : node --import tsx scripts/chiffrer-documents.mts [--appliquer]");
    return 2;
  }
  const appliquer = args.includes("--appliquer");
  const manquantes = ["NEXT_PUBLIC_SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY", "FIELD_ENCRYPTION_KEY"].filter((k) => !env[k]?.trim());
  if (manquantes.length) {
    sortie.erreur(`Variable(s) manquante(s) : ${manquantes.join(", ")}. Charger le coffre puis relancer.`);
    return 1;
  }
  const svc = createClient(env.NEXT_PUBLIC_SUPABASE_URL!, env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false, autoRefreshToken: false } });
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
      const adresse = extractStoragePath(ESPACE_DOCUMENTS, d.file_url);
      if (!adresse) {
        echec(d.id, "adresse hors de l'espace documents");
        continue;
      }
      const chemin = decodeURIComponent(adresse);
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
      const maj = bon ? await svc.from("documents").update({ file_url: url }).eq("id", d.id).select("id") : null;
      if (!maj || maj.error || !maj.data?.length) {
        await removeDocumentFile(d.id, url);
        echec(d.id, "non chiffre, ancien fichier garde");
        continue;
      }
      if ((await removeDocumentFile(d.id, d.file_url)) === "echec") echec(d.id, "chiffre, mais l'ancien fichier lisible n'a pas pu etre efface");
      faits++;
      aFaire--;
    } catch {
      echec(d.id, "erreur, rien n'est affiche");
    }
  }
  sortie.info(`${docs.length} document(s) : ${faits} chiffre(s), ${aFaire} a chiffrer, ${echecs} echec(s).${appliquer ? "" : " Essai, rien n'a ete ecrit."}`);
  return echecs ? 1 : 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  process.exit(await principal(process.argv.slice(2), process.env, { info: (l) => console.log(l), erreur: (l) => console.error(l) }));
}
