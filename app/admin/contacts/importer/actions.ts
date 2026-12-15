"use server";

// Import Apimo (15 dec. 2026) : actions serveur de l'ecran d'import.
// Chaque action verifie l'admin EN PREMIER, valide toute entree (lignes,
// champs de la liste fermee, longueurs, identifiants), puis appelle
// lib/crm/import-apimo-serveur.ts. Codes d'erreur fermes, traduits a
// l'ecran ; jamais une valeur de cellule dans une reponse d'erreur ni dans
// un journal. Le fichier lui-meme n'arrive jamais ici : seulement les
// lignes deja decoupees par l'ecran, par petits lots.
import { revalidatePath } from "next/cache";
import { getTranslations } from "next-intl/server";
import { requireAdmin } from "@/lib/admin/require-admin";
import { ADMIN_LOCALE } from "@/lib/datetime";
import { cleDisponible } from "@/lib/crm/contacts";
import { estUuid } from "@/lib/crm/contacts-outils";
import {
  choixTypesValides, estChampImport, estChoixDoublon, TAILLE_LOT_APERCU, TAILLE_LOT_IMPORT,
  type ChoixDoublon, type ChoixType, type LigneBrute, type TypeFichier,
} from "@/lib/crm/import-apimo";
import type { LibellesNote, OptionsLigne } from "@/lib/crm/import-apimo-lignes";
import {
  analyserLignes, annulerLot, creerLot, importerLignes, sql57Present, terminerLot,
  type BilanLot, type Lot, type ResultatApercu,
} from "@/lib/crm/import-apimo-serveur";
import { INDICATIFS } from "@/lib/geo/indicatifs";
import { supabaseService } from "@/lib/supabase-service";

type Echec = { ok: false; erreur: string };
const qui = (email: string | null | undefined) => email ?? "inconnu";

/** Lignes recues de l'ecran : numero, champs de la liste fermee, textes bornes. */
function lireLignes(v: unknown, max: number): LigneBrute[] | null {
  if (!Array.isArray(v) || v.length > max) return null;
  const out: LigneBrute[] = [];
  for (const x of v) {
    if (!x || typeof x !== "object") return null;
    const { n, v: cellules } = x as { n?: unknown; v?: unknown };
    if (!Number.isInteger(n) || (n as number) < 1 || (n as number) > 100000) return null;
    if (!cellules || typeof cellules !== "object" || Array.isArray(cellules)) return null;
    const propre: LigneBrute["v"] = {};
    for (const [k, c] of Object.entries(cellules as Record<string, unknown>)) {
      if (!estChampImport(k) || typeof c !== "string") return null;
      propre[k] = c.slice(0, 2000);
    }
    out.push({ n: n as number, v: propre });
  }
  return out;
}

function lireOptions(o: unknown): { paysDefaut: string; types: Record<string, ChoixType> } | null {
  if (!o || typeof o !== "object") return null;
  const { paysDefaut, types } = o as { paysDefaut?: unknown; types?: unknown };
  if (typeof paysDefaut !== "string" || !INDICATIFS[paysDefaut]) return null;
  const t = types ?? {};
  if (!choixTypesValides(t)) return null;
  return { paysDefaut, types: t };
}

async function libellesNote(): Promise<LibellesNote> {
  const t = await getTranslations({ locale: ADMIN_LOCALE, namespace: "admin_import.note" });
  return {
    titre: t("titre"),
    notes: t("notes"),
    societe: t("societe"),
    origine: t("origine"),
    date_creation: t("date_creation"),
    surface: t("surface"),
    autre_telephone: t("autre_telephone"),
    communes_inconnues: t("communes_inconnues"),
    adresse_non_verifiee: t("adresse_non_verifiee"),
    type_a_qualifier: t("type_a_qualifier"),
  };
}

// Appelee juste apres la garde admin, ecrite en tete de chaque action.
async function preparer(email: string | null | undefined): Promise<{ ok: true; svc: ReturnType<typeof supabaseService>; email: string } | Echec> {
  if (!cleDisponible()) return { ok: false, erreur: "cle_absente" };
  const svc = supabaseService();
  if (!(await sql57Present(svc))) return { ok: false, erreur: "sql57" };
  return { ok: true, svc, email: qui(email) };
}

/** Apercu : nombres et empreintes par ligne (aucune valeur renvoyee). */
export async function analyserImportAction(input: { lignes: unknown; options: unknown }): Promise<{ ok: true; resultats: ResultatApercu[] } | Echec> {
  const admin = await requireAdmin();
  if (!admin.ok) return { ok: false, erreur: "interdit" };
  const p = await preparer(admin.user.email);
  if (!p.ok) return p;
  const lignes = lireLignes(input?.lignes, TAILLE_LOT_APERCU);
  const o = lireOptions(input?.options);
  if (!lignes || !o) return { ok: false, erreur: "saisie" };
  const opts: OptionsLigne = { ...o, libelles: await libellesNote() };
  const r = await analyserLignes(p.svc, lignes, opts);
  return r.ok ? { ok: true, resultats: r.valeur } : { ok: false, erreur: r.erreur };
}

/** Nouveau lot d'import (numero attribue par la base). */
export async function creerLotAction(input: { fichier_nom: unknown; fichier_type: unknown; lignes_total: unknown }): Promise<{ ok: true; id: string; numero: string } | Echec> {
  const admin = await requireAdmin();
  if (!admin.ok) return { ok: false, erreur: "interdit" };
  const p = await preparer(admin.user.email);
  if (!p.ok) return p;
  if (typeof input?.fichier_nom !== "string" || (input.fichier_type !== "csv" && input.fichier_type !== "xlsx") || !Number.isInteger(input.lignes_total)) return { ok: false, erreur: "saisie" };
  const r = await creerLot(p.svc, p.email, { fichier_nom: input.fichier_nom, fichier_type: input.fichier_type as TypeFichier, lignes_total: input.lignes_total as number });
  return r.ok ? { ok: true, ...r.valeur } : { ok: false, erreur: r.erreur };
}

/** Un lot de lignes importe (barre d'avancement de l'ecran). */
export async function importerLotAction(input: { lot: unknown; lignes: unknown; options: unknown; doublons: unknown }): Promise<{ ok: true; bilan: BilanLot } | Echec> {
  const admin = await requireAdmin();
  if (!admin.ok) return { ok: false, erreur: "interdit" };
  const p = await preparer(admin.user.email);
  if (!p.ok) return p;
  if (!estUuid(input?.lot)) return { ok: false, erreur: "lot" };
  const lignes = lireLignes(input?.lignes, TAILLE_LOT_IMPORT);
  const o = lireOptions(input?.options);
  if (!lignes || !o || !estChoixDoublon(input?.doublons)) return { ok: false, erreur: "saisie" };
  const r = await importerLignes(p.svc, p.email, input.lot as string, lignes, { ...o, libelles: await libellesNote(), doublons: input.doublons as ChoixDoublon });
  return r.ok ? { ok: true, bilan: r.valeur } : { ok: false, erreur: r.erreur };
}

/** Fin de l'import : lot ferme, une ligne de nombres au journal. */
export async function terminerLotAction(lot: unknown): Promise<{ ok: true; lot: Lot } | Echec> {
  const admin = await requireAdmin();
  if (!admin.ok) return { ok: false, erreur: "interdit" };
  const p = await preparer(admin.user.email);
  if (!p.ok) return p;
  if (!estUuid(lot)) return { ok: false, erreur: "lot" };
  const r = await terminerLot(p.svc, p.email, lot);
  revalidatePath("/admin/contacts");
  revalidatePath("/admin/contacts/importer");
  return r.ok ? { ok: true, lot: r.valeur } : { ok: false, erreur: r.erreur };
}

/** « Annuler cet import ». */
export async function annulerLotAction(lot: unknown): Promise<{ ok: true; supprimes: number; gardes: number; retires: number } | Echec> {
  const admin = await requireAdmin();
  if (!admin.ok) return { ok: false, erreur: "interdit" };
  const p = await preparer(admin.user.email);
  if (!p.ok) return p;
  if (!estUuid(lot)) return { ok: false, erreur: "lot" };
  const r = await annulerLot(p.svc, p.email, lot);
  revalidatePath("/admin/contacts");
  revalidatePath("/admin/contacts/importer");
  return r.ok ? { ok: true, ...r.valeur } : { ok: false, erreur: r.erreur };
}
