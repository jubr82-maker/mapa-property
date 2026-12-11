// Chantier 2A (dec. 2026) : mise a jour quotidienne de la copie locale des
// listes de sanctions (tables sanctions_listes et sanctions_entrees, SQL 49).
//   1. telechargement (en-tetes neutres) et empreinte SHA-256 du fichier ;
//   2. meme empreinte que la version active : rien a ajouter, seule la date
//      du telechargement est rafraichie (la liste a bien ete controlee :
//      l'alerte « plus de 48 h » ne se declenche pas a tort) ;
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

export type BilanMiseAJour = { liste: ListeSanctions; etat: "a_jour" | "mise_a_jour" | "erreur"; version?: string; entrees?: number; erreur?: string };
export type OptionsMiseAJour = { fetcher?: Fetcher; maintenant?: Date; minEntrees?: number; delaiMs?: number };

export function lireListe(liste: ListeSanctions, xml: string): ListeLue {
  return liste === "ue" ? lireListeUE(xml) : lireListeONU(xml);
}

export async function mettreAJourListe(svc: SupabaseClient, liste: ListeSanctions, opts: OptionsMiseAJour = {}): Promise<BilanMiseAJour> {
  const t = await telechargerListe(liste, { fetcher: opts.fetcher, delaiMs: opts.delaiMs });
  if (!t.ok) return { liste, etat: "erreur", erreur: t.erreur };

  const { data: active } = await svc.from("sanctions_listes").select("id,empreinte_sha256,version,nb_entrees").eq("liste", liste).eq("active", true).maybeSingle();
  if (active?.empreinte_sha256 === t.empreinte) {
    const { error } = await svc.from("sanctions_listes").update({ telecharge_le: (opts.maintenant ?? new Date()).toISOString() }).eq("id", active.id);
    if (error) return { liste, etat: "erreur", erreur: `date:${error.code ?? "?"}` };
    return { liste, etat: "a_jour", version: active.version as string, entrees: Number(active.nb_entrees ?? 0) };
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
    const lignes = lue.entrees.slice(i, i + PAQUET).map((e) => ({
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
    let { error } = await svc.from("sanctions_entrees").insert(lignes);
    if (error && details && sqlAbsent(error)) {
      details = false;
      ({ error } = await svc.from("sanctions_entrees").insert(lignes.map(({ noms: _n, lieux_naissance: _l, pieces: _p, motifs: _m, ...reste }) => reste)));
    }
    if (error) {
      await svc.from("sanctions_listes").delete().eq("id", nouvelle.id);
      return { liste, etat: "erreur", erreur: `entrees:${error.code ?? "?"}` };
    }
  }

  // Bascule : l'ancienne d'abord (une seule version active par liste).
  if (active) await svc.from("sanctions_listes").update({ active: false }).eq("id", active.id);
  const { error: e2 } = await svc.from("sanctions_listes").update({ active: true }).eq("id", nouvelle.id);
  if (e2) {
    if (active) await svc.from("sanctions_listes").update({ active: true }).eq("id", active.id);
    return { liste, etat: "erreur", erreur: `bascule:${e2.code ?? "?"}` };
  }
  const { data: anciennes } = await svc.from("sanctions_listes").select("id").eq("liste", liste).eq("active", false);
  const ids = (anciennes ?? []).map((r) => r.id as string);
  if (ids.length) await svc.from("sanctions_entrees").delete().in("liste_id", ids);
  return { liste, etat: "mise_a_jour", version, entrees: lue.entrees.length };
}
