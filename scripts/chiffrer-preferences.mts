// Audit du 28 dec. 2026 (A12) : empreinte et texte chiffre des adresses deja
// dans email_preferences. Lancee par Julien, coffre charge
// (NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, FIELD_ENCRYPTION_KEY
// dans l'environnement ; la MEME cle que le site en ligne). Ordre exact :
//
//   1. mise en ligne du site, puis SQL 81 ;
//   2. node --import tsx scripts/chiffrer-preferences.mts               essai (par defaut) : compte, n'ecrit rien
//      node --import tsx scripts/chiffrer-preferences.mts --appliquer   ecrit
//      puis un nouvel essai : attendu, 0 a chiffrer ;
//   3. SQL 81b : retire les adresses en clair.
//
// N'efface rien. Coupure au milieu : relancer la meme commande. N'affiche QUE
// des nombres, jamais une adresse.
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { createClient } from "@supabase/supabase-js";
import { adresseProtegee } from "../lib/email/preferences";
import { fieldKey } from "../lib/security/field-crypto";

type Sortie = { info: (l: string) => void; erreur: (l: string) => void };

export async function principal(args: string[], env: Record<string, string | undefined>, sortie: Sortie): Promise<number> {
  if (args.some((a) => a !== "--appliquer" && a !== "--essai") || args.length > 1) {
    sortie.erreur("Usage : node --import tsx scripts/chiffrer-preferences.mts [--essai | --appliquer]");
    return 2;
  }
  const appliquer = args[0] === "--appliquer";
  const manquantes = ["NEXT_PUBLIC_SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY", "FIELD_ENCRYPTION_KEY"].filter((k) => !env[k]?.trim());
  if (manquantes.length) {
    sortie.erreur(`Variable(s) manquante(s) : ${manquantes.join(", ")}. Charger le coffre puis relancer.`);
    return 1;
  }
  try {
    fieldKey(env.FIELD_ENCRYPTION_KEY);
  } catch {
    sortie.erreur("FIELD_ENCRYPTION_KEY invalide (32 octets en base64 attendus). Aucune valeur affichee.");
    return 1;
  }
  const svc = createClient(env.NEXT_PUBLIC_SUPABASE_URL!, env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
  sortie.info(appliquer ? "Preferences e-mail : chiffrement applique." : "Preferences e-mail : ESSAI, rien n'est ecrit (ajouter --appliquer pour ecrire).");
  // Tout est lu avant la premiere ecriture : les pages ne bougent pas en route.
  const aFaire: { id: string; email: string }[] = [];
  let lues = 0;
  for (let de = 0; ; de += 500) {
    const { data, error } = await svc.from("email_preferences").select("id,email,email_empreinte,email_chiffre").order("id").range(de, de + 499);
    if (error) {
      sortie.erreur(error.code === "42703" ? "Colonnes absentes : executer d'abord le SQL 81." : "Lecture impossible. Aucune valeur affichee.");
      return 1;
    }
    const lignes = (data ?? []) as { id: string; email: string | null; email_empreinte: string | null; email_chiffre: string | null }[];
    lues += lignes.length;
    for (const l of lignes) if (l.email && !(l.email_empreinte && l.email_chiffre)) aFaire.push({ id: l.id, email: l.email });
    if (lignes.length < 500) break;
  }
  let ecrites = 0;
  let echecs = 0;
  for (const l of appliquer ? aFaire : []) {
    const p = adresseProtegee(l.email);
    const r = p ? await svc.from("email_preferences").update(p).eq("id", l.id) : null;
    if (r && !r.error) ecrites++;
    else echecs++;
  }
  sortie.info(`${lues} lues, ${aFaire.length} a chiffrer, ${lues - aFaire.length} deja faites${appliquer ? `, ${ecrites} ecrites, ${echecs} echecs` : ""}.`);
  return echecs ? 1 : 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  process.exit(await principal(process.argv.slice(2), process.env, { info: (l) => console.log(l), erreur: (l) => console.error(l) }));
}
