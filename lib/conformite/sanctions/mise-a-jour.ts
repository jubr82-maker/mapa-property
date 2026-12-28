// Chantier 2A (dec. 2026) : mise a jour quotidienne de la copie locale des
// listes de sanctions (tables sanctions_listes et sanctions_entrees, SQL 49).
//   1. telechargement (en-tetes neutres) et empreinte SHA-256 du fichier ;
//   2. meme empreinte que la version active : rien a ajouter, seule la date
//      du telechargement est rafraichie (la liste a bien ete controlee :
//      l'alerte « plus de 48 h » ne se declenche pas a tort). Documents
//      exacts (dec. 2026) : si les details publics (SQL 54 : noms, lieux de
//      naissance, pieces, motifs) de la version active sont vides, le
//      fichier est relu et ces colonnes sont completees sur les entrees
//      existantes, SANS nouvelle version ni bascule ;
//   3. lecture du fichier ; moins de MIN_ENTREES entrees : refus (fichier
//      tronque ou format change), l'ancienne version reste active ;
//   4. nouvelle version enregistree, entrees ajoutees par paquets, puis
//      bascule : la nouvelle devient active, l'ancienne inactive ;
//   5. entrees des versions inactives retirees (les versions restent
//      listees : chaque filtrage garde la version utilisee).
import type { SupabaseClient } from "@supabase/supabase-js";
import type { ListeSanctions } from "@/lib/conformite/listes";
import { lireListeUE } from "@/lib/conformite/sanctions/ue";
import { lireListeONU } from "@/lib/conformite/sanctions/onu";
import { telechargerListe, URLS_LISTES, type Fetcher } from "@/lib/conformite/sanctions/telechargement";
import type { ListeLue } from "@/lib/conformite/sanctions/types";
import { sqlAbsent } from "@/lib/crm/contacts-outils";

/** Nombre minimal d'entrees pour accepter une liste officielle (garde-fou). */
export const MIN_ENTREES: Record<ListeSanctions, number> = { ue: 500, onu: 300 };
const PAQUET = 500;

export type BilanMiseAJour = { liste: ListeSanctions; etat: "a_jour" | "mise_a_jour" | "erreur"; version?: string; entrees?: number; erreur?: string; detailsCompletes?: number };
export type OptionsMiseAJour = { fetcher?: Fetcher; maintenant?: Date; minEntrees?: number; delaiMs?: number };

export function lireListe(liste: ListeSanctions, xml: string): ListeLue {
  return liste === "ue" ? lireListeUE(xml) : lireListeONU(xml);
}

/**
 * Details publics de la version active encore vides ? Une entree quelconque
 * sans aucun nom ecrit : version enregistree avant le SQL 54, ou details
 * completes a moitie (audit I202). Colonnes absentes (SQL 54 pas lance) ou
 * liste vide : non, rien a completer.
 */
export async function detailsVides(svc: SupabaseClient, listeId: string): Promise<boolean> {
  const { data, error } = await svc.from("sanctions_entrees").select("id").eq("liste_id", listeId).or("noms.is.null,noms.cd.{}").limit(1);
  if (error && !sqlAbsent(error)) console.error("[sanctions] details non verifies", { code: error.code });
  return !error && !!data?.length;
}

/**
 * Complete les details (noms, lieux de naissance, pieces, motifs) des
 * entrees EXISTANTES de la version active, a partir du meme fichier (meme
 * empreinte) : chaque entree garde son identifiant de ligne, sa version et
 * ses valeurs ; aucune nouvelle version, aucune bascule. Les entrees sont
 * rapprochees par identifiant officiel (dans l'ordre d'enregistrement pour
 * un identifiant repete). Rend le nombre d'entrees completees (0 si erreur).
 */
export async function completerDetails(svc: SupabaseClient, liste: ListeSanctions, listeId: string, xml: string): Promise<number> {
  let lue: ListeLue;
  try {
    lue = lireListe(liste, xml);
  } catch {
    return 0;
  }
  // Lignes existantes de la version active, dans l'ordre d'enregistrement.
  const ids = new Map<string, number[]>();
  for (let de = 0; ; de += 1000) {
    const { data, error } = await svc.from("sanctions_entrees").select("id,identifiant_source").eq("liste_id", listeId).order("id").range(de, de + 999);
    if (error) return 0;
    for (const r of (data ?? []) as { id: number; identifiant_source: string }[]) {
      const l = ids.get(r.identifiant_source) ?? [];
      l.push(r.id);
      ids.set(r.identifiant_source, l);
    }
    if (!data || data.length < 1000) break;
  }
  const lignes: Record<string, unknown>[] = [];
  for (const e of lue.entrees) {
    const cle = e.identifiant_source.slice(0, 200);
    const id = ids.get(cle)?.shift();
    if (id === undefined) continue;
    lignes.push({
      id,
      liste_id: listeId,
      identifiant_source: cle,
      type_entree: e.type_entree,
      nom_principal: e.nom_principal.slice(0, 500),
      noms_normalises: e.noms_normalises,
      dates_naissance: e.dates_naissance,
      nationalites: e.nationalites,
      programme: e.programme,
      noms: e.noms.slice(0, 50).map((n) => n.slice(0, 300)),
      lieux_naissance: e.lieux_naissance ?? [],
      pieces: e.pieces ?? [],
      motifs: e.motifs ?? null,
    });
  }
  let faites = 0;
  for (let i = 0; i < lignes.length; i += PAQUET) {
    const paquet = lignes.slice(i, i + PAQUET);
    const { error } = await svc.from("sanctions_entrees").upsert(paquet, { onConflict: "id" });
    if (error) {
      console.error("[sanctions] details non completes", { liste, code: error.code });
      return faites;
    }
    faites += paquet.length;
  }
  return faites;
}

export async function mettreAJourListe(svc: SupabaseClient, liste: ListeSanctions, opts: OptionsMiseAJour = {}): Promise<BilanMiseAJour> {
  const t = await telechargerListe(liste, { fetcher: opts.fetcher, delaiMs: opts.delaiMs });
  if (!t.ok) return { liste, etat: "erreur", erreur: t.erreur };

  const { data: active, error: eA } = await svc.from("sanctions_listes").select("id,empreinte_sha256,version,nb_entrees").eq("liste", liste).eq("active", true).maybeSingle();
  // Version active illisible : rien n'est enregistre par-dessus (audit I202).
  if (eA) return { liste, etat: "erreur", erreur: `lecture:${eA.code ?? "?"}` };
  if (active?.empreinte_sha256 === t.empreinte) {
    const { error } = await svc.from("sanctions_listes").update({ telecharge_le: (opts.maintenant ?? new Date()).toISOString() }).eq("id", active.id);
    if (error) return { liste, etat: "erreur", erreur: `date:${error.code ?? "?"}` };
    const bilan: BilanMiseAJour = { liste, etat: "a_jour", version: active.version as string, entrees: Number(active.nb_entrees ?? 0) };
    // Meme fichier, details encore vides (version enregistree avant le SQL 54) : completes sur place.
    if (await detailsVides(svc, active.id as string)) {
      const n = await completerDetails(svc, liste, active.id as string, t.xml);
      if (n > 0) bilan.detailsCompletes = n;
    }
    return bilan;
  }

  let lue: ListeLue;
  try {
    lue = lireListe(liste, t.xml);
  } catch (e) {
    return { liste, etat: "erreur", erreur: e instanceof Error ? e.message.slice(0, 60) : "lecture" };
  }
  const min = opts.minEntrees ?? MIN_ENTREES[liste];
  if (lue.entrees.length < min) return { liste, etat: "erreur", erreur: `trop_peu_entrees:${lue.entrees.length}` };

  const version = lue.version || (opts.maintenant ?? new Date()).toISOString();
  // Meme fichier deja enregistre mais inactif (bascule interrompue) : on le reprend.
  await svc.from("sanctions_listes").delete().eq("liste", liste).eq("empreinte_sha256", t.empreinte).eq("active", false);
  const { data: nouvelle, error: e1 } = await svc
    .from("sanctions_listes")
    .insert({ liste, empreinte_sha256: t.empreinte, version, nb_entrees: lue.entrees.length, source_url: URLS_LISTES[liste], active: false })
    .select("id")
    .single();
  if (e1 || !nouvelle) return { liste, etat: "erreur", erreur: `enregistrement:${e1?.code ?? "?"}` };

  // Contact complet (SQL 54) : details publics (orthographes, lieux de
  // naissance, pieces, motifs) ; sans le SQL 54, entrees ajoutees sans eux.
  let details = true;
  for (let i = 0; i < lue.entrees.length; i += PAQUET) {
    const lignes = () =>
      lue.entrees.slice(i, i + PAQUET).map((e) => ({
        liste_id: nouvelle.id,
        identifiant_source: e.identifiant_source.slice(0, 200),
        type_entree: e.type_entree,
        nom_principal: e.nom_principal.slice(0, 500),
        noms_normalises: e.noms_normalises,
        dates_naissance: e.dates_naissance,
        nationalites: e.nationalites,
        programme: e.programme,
        ...(details
          ? { noms: e.noms.slice(0, 50).map((n) => n.slice(0, 300)), lieux_naissance: e.lieux_naissance ?? [], pieces: e.pieces ?? [], motifs: e.motifs ?? null }
          : {}),
      }));
    let { error } = await svc.from("sanctions_entrees").insert(lignes());
    if (error && details && sqlAbsent(error)) {
      details = false;
      ({ error } = await svc.from("sanctions_entrees").insert(lignes()));
    }
    if (error) {
      await svc.from("sanctions_listes").delete().eq("id", nouvelle.id);
      return { liste, etat: "erreur", erreur: `entrees:${error.code ?? "?"}` };
    }
  }

  // Bascule : l'ancienne d'abord (une seule version active par liste).
  if (active) {
    const { error: e1b } = await svc.from("sanctions_listes").update({ active: false }).eq("id", active.id);
    if (e1b) return { liste, etat: "erreur", erreur: `bascule:${e1b.code ?? "?"}` };
  }
  const { error: e2 } = await svc.from("sanctions_listes").update({ active: true }).eq("id", nouvelle.id);
  if (e2) {
    if (active) await svc.from("sanctions_listes").update({ active: true }).eq("id", active.id);
    return { liste, etat: "erreur", erreur: `bascule:${e2.code ?? "?"}` };
  }
  // Menage : un echec ne retire rien a la nouvelle liste, il est note et repris a la prochaine version.
  const { data: anciennes, error: e3 } = await svc.from("sanctions_listes").select("id").eq("liste", liste).eq("active", false);
  const ids = (anciennes ?? []).map((r) => r.id as string);
  const { error: e4 } = ids.length ? await svc.from("sanctions_entrees").delete().in("liste_id", ids) : { error: null };
  const eMenage = e3 ?? e4;
  if (eMenage) console.error("[sanctions] anciennes entrees non retirees", { code: eMenage.code });
  return { liste, etat: "mise_a_jour", version, entrees: lue.entrees.length };
}
