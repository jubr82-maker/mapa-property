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
  CHAMPS_IMPORT, champsDuGenre, choixLanguesValides, choixListesValides, choixTypesValides, estChoixDoublon, estGenreFichier, estLangueImport, LISTES_DEMANDE, NOUVELLE_VALEUR, TAILLE_LOT_APERCU, TAILLE_LOT_IMPORT,
  type ChampImport, type ChoixDoublon, type ChoixListes, type ChoixType, type GenreFichier, type LangueImport, type LigneBrute, type TypeFichier,
} from "@/lib/crm/import-apimo";
import type { LibellesNote, OptionsLigne } from "@/lib/crm/import-apimo-lignes";
import {
  analyserLignes, annulerLot, creerLot, importerLignes, sql57Present, sql59Present, terminerLot, valeursListes,
  type BilanLot, type Lot, type ResultatApercu,
} from "@/lib/crm/import-apimo-serveur";
import { INDICATIFS } from "@/lib/geo/indicatifs";
import { supabaseService } from "@/lib/supabase-service";

type Echec = { ok: false; erreur: string };
const qui = (email: string | null | undefined) => email ?? "inconnu";

/** Textes longs (message, demande, notes) : 8000 caracteres ; autres : 2000. */
const LONGS = new Set<ChampImport>(["message", "demande", "notes"]);

/** Lignes recues de l'ecran : numero, champs de la liste fermee du genre, textes bornes. */
function lireLignes(v: unknown, max: number, genre: GenreFichier): LigneBrute[] | null {
  if (!Array.isArray(v) || v.length > max) return null;
  const permis = new Set<string>(champsDuGenre(genre));
  const out: LigneBrute[] = [];
  for (const x of v) {
    if (!x || typeof x !== "object") return null;
    const { n, v: cellules, x: nombres, notes } = x as { n?: unknown; v?: unknown; x?: unknown; notes?: unknown };
    if (!Number.isInteger(n) || (n as number) < 1 || (n as number) > 100000) return null;
    if (!cellules || typeof cellules !== "object" || Array.isArray(cellules)) return null;
    const propre: LigneBrute["v"] = {};
    for (const [k, c] of Object.entries(cellules as Record<string, unknown>)) {
      if (!permis.has(k) || typeof c !== "string") return null;
      propre[k as ChampImport] = c.slice(0, LONGS.has(k as ChampImport) ? 8000 : 2000);
    }
    const b: LigneBrute = { n: n as number, v: propre };
    if (nombres !== undefined) {
      if (!Array.isArray(nombres) || nombres.length > CHAMPS_IMPORT.length || !nombres.every((c) => typeof c === "string" && permis.has(c))) return null;
      b.x = nombres as ChampImport[];
    }
    if (notes !== undefined) {
      if (!Array.isArray(notes) || notes.length > 120) return null;
      const propres: { e: string; v: string }[] = [];
      for (const no of notes) {
        if (!no || typeof no !== "object" || typeof (no as { e?: unknown }).e !== "string" || typeof (no as { v?: unknown }).v !== "string") return null;
        propres.push({ e: (no as { e: string }).e.slice(0, 80), v: (no as { v: string }).v.slice(0, 2000) });
      }
      b.notes = propres;
    }
    out.push(b);
  }
  return out;
}

type OptionsRecues = {
  genre: GenreFichier;
  paysDefaut: string;
  types: Record<string, ChoixType>;
  langues: Record<string, LangueImport>;
  langueDefaut: LangueImport;
  listes: ChoixListes;
};

function lireOptions(o: unknown): OptionsRecues | null {
  if (!o || typeof o !== "object") return null;
  const { genre, paysDefaut, types, langues, langueDefaut, listes } = o as Record<string, unknown>;
  const g = genre ?? "contacts";
  if (!estGenreFichier(g)) return null;
  if (typeof paysDefaut !== "string" || !INDICATIFS[paysDefaut]) return null;
  const t = types ?? {};
  if (!choixTypesValides(t)) return null;
  const l = langues ?? {};
  if (!choixLanguesValides(l)) return null;
  const ld = langueDefaut ?? "fr";
  if (!estLangueImport(ld)) return null;
  const li = listes ?? {};
  if (!choixListesValides(li)) return null;
  return { genre: g, paysDefaut, types: t, langues: l, langueDefaut: ld, listes: li };
}

/**
 * Options completes : valeurs des listes deja dans le CRM, et choix de
 * Julien verifies (une valeur du CRM existante ou « nouvelle valeur »).
 */
async function optionsCompletes(svc: ReturnType<typeof supabaseService>, o: OptionsRecues): Promise<OptionsLigne | null> {
  const connues = await valeursListes(svc);
  for (const liste of LISTES_DEMANDE) {
    for (const cible of Object.values(o.listes[liste] ?? {})) if (cible !== NOUVELLE_VALEUR && !connues[liste].includes(cible)) return null;
  }
  return { ...o, listesConnues: connues, libelles: await libellesNote() };
}

async function libellesNote(): Promise<LibellesNote> {
  const t = await getTranslations({ locale: ADMIN_LOCALE, namespace: "admin_import.note" });
  const tc = await getTranslations({ locale: ADMIN_LOCALE, namespace: "admin_import.champs" });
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
    telephone_a_verifier: t("telephone_a_verifier"),
    champs: Object.fromEntries(CHAMPS_IMPORT.map((c) => [c, tc(c)])),
  };
}

// Appelee juste apres la garde admin, ecrite en tete de chaque action.
async function preparer(email: string | null | undefined): Promise<{ ok: true; svc: ReturnType<typeof supabaseService>; email: string } | Echec> {
  if (!cleDisponible()) return { ok: false, erreur: "cle_absente" };
  const svc = supabaseService();
  if (!(await sql57Present(svc))) return { ok: false, erreur: "sql57" };
  if (!(await sql59Present(svc))) return { ok: false, erreur: "sql59" };
  return { ok: true, svc, email: qui(email) };
}

/** Apercu : nombres et empreintes par ligne (aucune valeur renvoyee). */
export async function analyserImportAction(input: { lignes: unknown; options: unknown }): Promise<{ ok: true; resultats: ResultatApercu[] } | Echec> {
  const admin = await requireAdmin();
  if (!admin.ok) return { ok: false, erreur: "interdit" };
  const p = await preparer(admin.user.email);
  if (!p.ok) return p;
  const o = lireOptions(input?.options);
  const lignes = o ? lireLignes(input?.lignes, TAILLE_LOT_APERCU, o.genre) : null;
  if (!lignes || !o) return { ok: false, erreur: "saisie" };
  const opts = await optionsCompletes(p.svc, o);
  if (!opts) return { ok: false, erreur: "saisie" };
  const r = await analyserLignes(p.svc, lignes, opts);
  return r.ok ? { ok: true, resultats: r.valeur } : { ok: false, erreur: r.erreur };
}

/** Nouveau lot d'import (numero attribue par la base). */
export async function creerLotAction(input: { fichier_nom: unknown; fichier_type: unknown; lignes_total: unknown; genre?: unknown }): Promise<{ ok: true; id: string; numero: string } | Echec> {
  const admin = await requireAdmin();
  if (!admin.ok) return { ok: false, erreur: "interdit" };
  const p = await preparer(admin.user.email);
  if (!p.ok) return p;
  const genre = input?.genre ?? "contacts";
  if (typeof input?.fichier_nom !== "string" || (input.fichier_type !== "csv" && input.fichier_type !== "xlsx") || !Number.isInteger(input.lignes_total) || !estGenreFichier(genre)) return { ok: false, erreur: "saisie" };
  const r = await creerLot(p.svc, p.email, { fichier_nom: input.fichier_nom, fichier_type: input.fichier_type as TypeFichier, lignes_total: input.lignes_total as number, genre });
  return r.ok ? { ok: true, ...r.valeur } : { ok: false, erreur: r.erreur };
}

/** Un lot de lignes importe (barre d'avancement de l'ecran). */
export async function importerLotAction(input: { lot: unknown; lignes: unknown; options: unknown; doublons: unknown }): Promise<{ ok: true; bilan: BilanLot } | Echec> {
  const admin = await requireAdmin();
  if (!admin.ok) return { ok: false, erreur: "interdit" };
  const p = await preparer(admin.user.email);
  if (!p.ok) return p;
  if (!estUuid(input?.lot)) return { ok: false, erreur: "lot" };
  const o = lireOptions(input?.options);
  const lignes = o ? lireLignes(input?.lignes, TAILLE_LOT_IMPORT, o.genre) : null;
  if (!lignes || !o || !estChoixDoublon(input?.doublons)) return { ok: false, erreur: "saisie" };
  const opts = await optionsCompletes(p.svc, o);
  if (!opts) return { ok: false, erreur: "saisie" };
  const r = await importerLignes(p.svc, p.email, input.lot as string, lignes, { ...opts, doublons: input.doublons as ChoixDoublon });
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
export async function annulerLotAction(lot: unknown): Promise<{ ok: true; supprimes: number; gardes: number; retires: number; demandes: number } | Echec> {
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
