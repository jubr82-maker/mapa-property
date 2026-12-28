"use server";

// Chantier 2B (dec. 2026) : actions de l'espace conformite (maquette 7),
// des registres manuels et des reglages. Admin seulement (liste autorisee +
// session aal2), verifie EN PREMIER dans chaque action.
//
// « Verifier un nom » : recherche dans la copie LOCALE des listes de
// sanctions (tables sanctions_listes et sanctions_entrees). Aucun acces
// reseau : le nom ne sort jamais du serveur, il n'est ecrit ni dans le
// journal, ni dans un log, ni dans la base.
import type { SupabaseClient } from "@supabase/supabase-js";
import { requireAdmin } from "@/lib/admin/require-admin";
import { estTableChiffree, sceller } from "@/lib/conformite/chiffrement";
import { aTerminer, COLONNE_FIN, dateValide, erreurSchema, estSlugRegistre, jourLux, nomAVerifier, REGISTRES, validerLigneRegistre, validerReglages, type ErreurRegistre, type ErreurReglages } from "@/lib/conformite/ecrans/espace";
import { journaliser } from "@/lib/conformite/journal";
import type { ListeSanctions } from "@/lib/conformite/listes";
import { rechercherNom, SEUIL_PAR_DEFAUT } from "@/lib/conformite/sanctions/recherche";
import type { EntreeSanctions } from "@/lib/conformite/sanctions/types";
import { supabaseService } from "@/lib/supabase-service";

// ---------------------------------------------------------------------------
// Verifier un nom
// ---------------------------------------------------------------------------

export type ResultatListe = {
  liste: ListeSanctions;
  disponible: boolean;
  /** La base n'a pas repondu : la liste existe peut-etre (audit I202). */
  illisible?: true;
  telechargeLe: string | null;
  resultat: "aucune_correspondance" | "a_examiner" | null;
  /** Nom impossible a comparer (lettres non latines). */
  raison?: "nom_non_lisible";
  correspondances: { nom: string; score: number }[];
};
export type ResultatVerification = { ok: true; listes: ResultatListe[] } | { ok: false; raison: "interdit" | "saisie" | "lecture" | "indisponible" };

type EntreeChargee = Pick<EntreeSanctions, "identifiant_source" | "nom_principal" | "noms_normalises" | "dates_naissance" | "nationalites" | "type_entree">;

// Copie en memoire de la version active (une par liste), rechargee si la version change.
const cacheListes = new Map<ListeSanctions, { id: string; entrees: EntreeChargee[] }>();

async function entreesActives(svc: SupabaseClient, liste: ListeSanctions): Promise<{ telechargeLe: string | null; entrees: EntreeChargee[] } | "lecture" | null> {
  const { data: l, error } = await svc.from("sanctions_listes").select("id,telecharge_le").eq("liste", liste).eq("active", true).maybeSingle();
  if (error) return erreurSchema(error.code) ? null : "lecture";
  if (!l) return null;
  const enCache = cacheListes.get(liste);
  if (enCache && enCache.id === l.id) return { telechargeLe: (l.telecharge_le as string) ?? null, entrees: enCache.entrees };
  const entrees: EntreeChargee[] = [];
  for (let de = 0; ; de += 1000) {
    const { data, error: e } = await svc
      .from("sanctions_entrees")
      .select("identifiant_source,nom_principal,noms_normalises,dates_naissance,nationalites,type_entree")
      .eq("liste_id", l.id)
      .order("id")
      .range(de, de + 999);
    if (e) return "lecture";
    entrees.push(...((data ?? []) as EntreeChargee[]));
    if (!data || data.length < 1000) break;
  }
  cacheListes.set(liste, { id: l.id as string, entrees });
  return { telechargeLe: (l.telecharge_le as string) ?? null, entrees };
}

/** Cherche un nom dans les listes de sanctions locales (UE et ONU). Rien n'est enregistre. */
export async function verifierNomAction(nom: string): Promise<ResultatVerification> {
  const admin = await requireAdmin();
  if (!admin.ok) return { ok: false, raison: "interdit" };
  const propre = nomAVerifier(nom);
  if (!propre) return { ok: false, raison: "saisie" };
  const svc = supabaseService();
  const { data: reglages, error: eR } = await svc.from("conformite_reglages").select("seuil_ressemblance").eq("id", 1).maybeSingle();
  // Seuil illisible : jamais compare avec un seuil suppose (il a pu etre abaisse).
  if (eR && !erreurSchema(eR.code)) return { ok: false, raison: "lecture" };
  const seuil = reglages?.seuil_ressemblance ? Number(reglages.seuil_ressemblance) : SEUIL_PAR_DEFAUT;
  const listes: ResultatListe[] = [];
  for (const liste of ["ue", "onu"] as const) {
    const l = await entreesActives(svc, liste);
    if (!l || l === "lecture") {
      listes.push({ liste, disponible: false, ...(l ? { illisible: true as const } : {}), telechargeLe: null, resultat: null, correspondances: [] });
      continue;
    }
    const r = rechercherNom(propre, l.entrees, { seuil });
    listes.push({ liste, disponible: true, telechargeLe: l.telechargeLe, resultat: r.resultat, ...(r.raison ? { raison: r.raison } : {}), correspondances: r.correspondances.map((c) => ({ nom: c.nom_principal, score: c.score })) });
  }
  if (listes.every((l) => !l.disponible)) return { ok: false, raison: listes.some((l) => l.illisible) ? "lecture" : "indisponible" };
  return { ok: true, listes };
}

// ---------------------------------------------------------------------------
// Reglages (organisation et page des reglages)
// ---------------------------------------------------------------------------

export type ResultatReglages = { ok: true } | { ok: false; raison: "interdit" | ErreurReglages | "journal" | "sql" | "echec"; champ?: string };

/**
 * Met a jour les reglages de la conformite (dates, version de la politique,
 * validation des traductions, seuil). Les adresses e-mail du responsable et
 * du suppleant ne passent jamais : elles se changent par SQL seulement.
 */
export async function enregistrerReglagesAction(input: Record<string, unknown>): Promise<ResultatReglages> {
  const admin = await requireAdmin();
  if (!admin.ok) return { ok: false, raison: "interdit" };
  const v = validerReglages(input);
  if (!v.ok) return { ok: false, raison: v.erreur, champ: v.champ };
  const svc = supabaseService();
  const trace = await journaliser(svc, { qui: admin.user.email ?? "inconnu", objet: "registre", action: "modification", detail: `conformite_reglages:${Object.keys(v.maj).join(",")}` });
  if (!trace) return { ok: false, raison: "journal" };
  const { error } = await svc.from("conformite_reglages").update(v.maj).eq("id", 1);
  if (error) {
    console.error("[conformite/reglages] mise a jour impossible", { code: error.code });
    return { ok: false, raison: erreurSchema(error.code) ? "sql" : "echec" };
  }
  return { ok: true };
}

// ---------------------------------------------------------------------------
// Registres manuels
// ---------------------------------------------------------------------------

export type ResultatRegistre = { ok: true } | { ok: false; raison: "interdit" | ErreurRegistre | "affaire_introuvable" | "introuvable" | "date_future" | "cle_absente" | "lecture" | "journal" | "sql" | "echec"; champ?: string };

/** Ajoute une ligne a un registre manuel (formations, controles, demandes, incidents, veille, reprise). */
export async function ajouterLigneRegistreAction(registre: string, valeurs: Record<string, unknown>): Promise<ResultatRegistre> {
  const admin = await requireAdmin();
  if (!admin.ok) return { ok: false, raison: "interdit" };
  const v = validerLigneRegistre(registre, valeurs);
  if (!v.ok) return { ok: false, raison: v.erreur, champ: v.champ };
  const def = REGISTRES[registre as keyof typeof REGISTRES];
  const svc = supabaseService();
  let ligne: Record<string, unknown> = { ...v.valeur.ligne };
  let affaireId: string | null = null;
  if (v.valeur.affaireReference) {
    const { data, error } = await svc.from("crm_affaires").select("id").eq("reference", v.valeur.affaireReference).maybeSingle();
    if (error) return { ok: false, raison: erreurSchema(error.code) ? "sql" : "lecture" };
    if (!data) return { ok: false, raison: "affaire_introuvable", champ: "affaire_reference" };
    affaireId = data.id as string;
    ligne.affaire_id = affaireId;
  }
  // Texte qui peut porter un nom (incident, demande d'autorite) : chiffre, ou rien n'est ecrit (A16).
  if (estTableChiffree(def.table)) {
    try {
      ligne = sceller(def.table, ligne);
    } catch {
      return { ok: false, raison: "cle_absente" };
    }
  }
  const trace = await journaliser(svc, {
    qui: admin.user.email ?? "inconnu",
    objet: "registre",
    action: "creation",
    cible_reference: v.valeur.affaireReference,
    cible_id: affaireId,
    detail: def.table,
  });
  if (!trace) return { ok: false, raison: "journal" };
  const { error } = await svc.from(def.table).insert(ligne);
  if (error) {
    console.error("[conformite/registre] ajout impossible", { table: def.table, code: error.code });
    return { ok: false, raison: erreurSchema(error.code) ? "sql" : "echec" };
  }
  return { ok: true };
}

/**
 * Termine une ligne : met sa date de fin (faite, corrigee, repondue, reprise
 * le) quand elle est vide, jamais autre chose (audit IA23). Une date deja mise
 * ne se remplace pas ; l'ancien etat d'une reprise reste au journal.
 */
export async function terminerLigneRegistreAction(registre: string, id: string, date: string): Promise<ResultatRegistre> {
  const admin = await requireAdmin();
  if (!admin.ok) return { ok: false, raison: "interdit" };
  const fin = estSlugRegistre(registre) ? COLONNE_FIN[registre] : undefined;
  if (!estSlugRegistre(registre) || !fin) return { ok: false, raison: "registre" };
  if (typeof id !== "string" || !/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id)) return { ok: false, raison: "introuvable" };
  if (!dateValide(date)) return { ok: false, raison: "date", champ: fin };
  if (date > jourLux(new Date())) return { ok: false, raison: "date_future", champ: fin };
  const { table } = REGISTRES[registre];
  const svc = supabaseService();
  const { data, error: eL } = await svc.from(table).select("*").eq("id", id).maybeSingle();
  if (eL) return { ok: false, raison: erreurSchema(eL.code) ? "sql" : "lecture" };
  const ligne = data as Record<string, unknown> | null;
  if (!ligne || !aTerminer(registre, ligne)) return { ok: false, raison: "introuvable" };
  const reprise = registre === "reprise-dossiers";
  const trace = await journaliser(svc, {
    qui: admin.user.email ?? "inconnu",
    objet: "registre",
    action: "modification",
    cible_id: id,
    detail: `${table}:${fin}=${date}${reprise ? `;etat:${String(ligne.etat)}>complet` : ""}`,
  });
  if (!trace) return { ok: false, raison: "journal" };
  // Terminee entre-temps ailleurs : aucune ligne changee, et l'ecran le dit.
  const { data: faites, error } = await svc.from(table).update({ [fin]: date, ...(reprise ? { etat: "complet" } : {}) }).eq("id", id).is(fin, null).select("id");
  if (error) {
    console.error("[conformite/registre] fin de ligne impossible", { table, code: error.code });
    return { ok: false, raison: erreurSchema(error.code) ? "sql" : "echec" };
  }
  return faites?.length ? { ok: true } : { ok: false, raison: "introuvable" };
}
