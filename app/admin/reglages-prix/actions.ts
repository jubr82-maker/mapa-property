"use server";

// Reglages des prix (A4 et A6, 27 dec. 2026). Chaque action verifie la
// session admin en premier. Rien ne change sans un clic de Julien : une
// proposition d'apprentissage est recalculee ici avant d'etre acceptee.
import { revalidatePath, revalidateTag } from "next/cache";
import { requireAdmin } from "@/lib/admin/require-admin";
import { sqlAbsent } from "@/lib/crm/contacts-outils";
import { lireClasseur, lireCsv, type ModuleExcel } from "@/lib/crm/import-apimo";
import { clePonderation, CRITERES, DIVERS, estClePonderation, MONTANTS, propositionsApprentissage, type ReglagesPrix } from "@/lib/estimation/avis";
import { chargerReglages, derniersAvisValides, ecrireReglage, type GenreReglage } from "@/lib/estimation/avis-donnees";
import { lirePrixOfficiels, type LectureOfficielle } from "@/lib/estimation/avis-import";
import { findOfficialCommune } from "@/lib/estimation/coverage";
import { GENRES_PRIX, type GenrePrix } from "@/lib/estimation/prix-reference";
import { CLE_TARIF_TVA, CLES_TARIFS_HT } from "@/lib/estimation/tarifs-visite";
import { TARIFS_VISITE_TAG } from "@/lib/estimation/tarifs-visite-publics";
import { logSensitive } from "@/lib/security/journal";
import { supabaseService } from "@/lib/supabase-service";

export type Reponse = { ok: true; n: number } | { ok: false; erreur: string };
type Genre = Exclude<GenreReglage, "refus">;
export type Changement = { genre: Genre; cle: string; valeur: number };

/** Valeur permise pour ce reglage ? Cles fermees, bornes, pas de 1 % pour une commune. */
function valable(c: Changement): boolean {
  const v = c?.valeur;
  if (typeof v !== "number" || !Number.isFinite(v) || typeof c.cle !== "string") return false;
  if (c.genre === "commune") return findOfficialCommune(c.cle) === c.cle && Number.isInteger(v) && v >= -50 && v <= 50;
  if (c.genre === "ponderation") return estClePonderation(c.cle) && v >= -90 && v <= 100;
  // Tarifs de la visite sans projet de vente (HT, au centime) et leur taux de TVA.
  if (c.genre === "montant" && CLES_TARIFS_HT.includes(c.cle)) return v >= 1 && v <= 20_000 && Number.isInteger(Math.round(v * 1e6) / 1e4);
  if (c.genre === "divers" && c.cle === CLE_TARIF_TVA) return v >= 0 && v <= 30;
  if (c.genre === "montant") return Object.hasOwn(MONTANTS, c.cle) && v >= 0 && v <= 1_000_000;
  if (c.genre === "divers") return Object.hasOwn(DIVERS, c.cle) && v >= (c.cle === "fourchette" ? 0 : 1) && v <= (c.cle === "fourchette" ? 30 : 200);
  return false;
}
/** null : tarif de visite jamais enregistre (le site n'en garde aucun dans son code). */
function actuel(r: ReglagesPrix, c: Changement): number | null {
  if (c.genre === "commune") return r.communes[c.cle] ?? 0;
  if (c.genre === "montant") return r.montants[c.cle] ?? MONTANTS[c.cle] ?? null;
  if (c.genre === "divers") return r.divers[c.cle] ?? DIVERS[c.cle as keyof typeof DIVERS] ?? null;
  const i = c.cle.indexOf(".");
  return r.ponderations[c.cle] ?? CRITERES[c.cle.slice(0, i)][c.cle.slice(i + 1)];
}

export async function changerReglagesAction(changements: Changement[], motif: string): Promise<Reponse> {
  const admin = await requireAdmin();
  if (!admin.ok) return { ok: false, erreur: "session" };
  if (!Array.isArray(changements) || !changements.length || changements.length > 200 || !changements.every(valable)) return { ok: false, erreur: "valeurs" };
  const raison = typeof motif === "string" ? motif.replace(/\s+/g, " ").trim().slice(0, 300) || null : null;
  const sb = supabaseService();
  const { reglages, disponible } = await chargerReglages(sb);
  if (!disponible) return { ok: false, erreur: "sql70" };
  let n = 0;
  let arret = false;
  for (const c of changements) {
    const ancienne = actuel(reglages, c);
    if (ancienne === c.valeur) continue;
    const r = await ecrireReglage(sb, c.genre, c.cle, c.valeur, raison, ancienne);
    // Le site montre le nouveau tarif tout de suite, meme si une ligne suivante echoue.
    if (r.ok && c.cle.startsWith("visite_")) revalidateTag(TARIFS_VISITE_TAG, { expire: 0 });
    if (!r.ok) {
      arret = true;
      break;
    }
    n++;
  }
  if (arret && !n) return { ok: false, erreur: "enregistrement" };
  // Echec au milieu : ce qui a change est quand meme note et montre (IA92).
  await logSensitive({ actor: admin.user.email, action: "settings", detail: "reglages_prix", target: "reglages_prix", count: n });
  revalidatePath("/admin/reglages-prix");
  if (arret) return { ok: false, erreur: "partiel" };
  return { ok: true, n };
}

/** Oui : la ponderation proposee devient la valeur par defaut. Non : la meme proposition ne revient plus. */
export async function repondrePropositionAction(critere: string, option: string, propose: number, accepter: boolean, motif: string): Promise<Reponse> {
  const admin = await requireAdmin();
  if (!admin.ok) return { ok: false, erreur: "session" };
  const sb = supabaseService();
  const [{ reglages, disponible }, avis] = await Promise.all([chargerReglages(sb), derniersAvisValides(sb)]);
  if (!disponible) return { ok: false, erreur: "sql70" };
  if (!avis) return { ok: false, erreur: "enregistrement" };
  const p = propositionsApprentissage(avis, reglages).find((x) => x.critere === critere && x.option === option && x.propose === propose);
  if (!p) return { ok: false, erreur: "proposition" };
  const raison = typeof motif === "string" ? motif.slice(0, 300) || null : null;
  const r = await ecrireReglage(sb, accepter === true ? "ponderation" : "refus", clePonderation(critere, option), p.propose, raison, p.actuel);
  if (!r.ok) return { ok: false, erreur: "enregistrement" };
  await logSensitive({ actor: admin.user.email, action: "settings", detail: "reglages_prix", target: "reglages_prix", count: 1 });
  revalidatePath("/admin/reglages-prix");
  return { ok: true, n: 1 };
}

export type RetourImport = { ok: true; lecture: Extract<LectureOfficielle, { ok: true }>; enregistre: boolean } | { ok: false; erreur: string };

/** Lit le fichier ; ne l'enregistre que si « enregistrer » vaut « oui ». Le fichier est relu a chaque fois. */
export async function importerPrixOfficielsAction(f: FormData): Promise<RetourImport> {
  const admin = await requireAdmin();
  if (!admin.ok) return { ok: false, erreur: "session" };
  const fichier = f.get("fichier");
  const genre = f.get("genre") as GenrePrix;
  const periode = String(f.get("periode") ?? "").replace(/\s+/g, " ").trim();
  const source = String(f.get("source") ?? "").replace(/\s+/g, " ").trim();
  if (!(fichier instanceof File) || !GENRES_PRIX.includes(genre)) return { ok: false, erreur: "valeurs" };
  if (periode.length < 4 || periode.length > 80 || source.length < 4 || source.length > 200) return { ok: false, erreur: "valeurs" };
  const octets = new Uint8Array(await fichier.arrayBuffer());
  // Ancien format .xls : aucune bibliotheque installee ne le lit.
  if (octets[0] === 0xd0 && octets[1] === 0xcf) return { ok: false, erreur: "xls" };
  const zip = octets[0] === 0x50 && octets[1] === 0x4b;
  const lu = zip ? await lireClasseur(octets, (await import("exceljs")).default as unknown as ModuleExcel) : lireCsv(octets);
  if (typeof lu === "string") return { ok: false, erreur: "fichier" };
  let erreur = "colonnes";
  for (const feuille of Array.isArray(lu) ? lu : [lu]) {
    const lecture = lirePrixOfficiels([feuille.entetes, ...feuille.lignes], genre);
    if (!lecture.ok) {
      erreur = lecture.erreur;
      continue;
    }
    if (f.get("enregistrer") !== "oui") return { ok: true, lecture, enregistre: false };
    const sb = supabaseService();
    const { data, error } = await sb
      .from("prix_officiels_imports")
      .insert({ genre, periode, source, fichier: fichier.name.slice(0, 200), nombre: lecture.lignes.length })
      .select("id")
      .single();
    if (error || !data) return { ok: false, erreur: sqlAbsent(error) ? "sql70" : "enregistrement" };
    const id = (data as { id: string }).id;
    const { error: e2 } = await sb.from("prix_officiels_lignes").insert(lecture.lignes.map((l) => ({ import_id: id, commune: l.commune, prix: l.prix })));
    if (e2) {
      // Jamais un import sans ses lignes : il masquerait les prix deja en place.
      await sb.from("prix_officiels_imports").delete().eq("id", id);
      await logSensitive({ actor: admin.user.email, action: "delete", detail: "prix_officiels", target: "prix_officiels_imports", id });
      return { ok: false, erreur: "enregistrement" };
    }
    await logSensitive({ actor: admin.user.email, action: "settings", detail: "prix_officiels", target: "prix_officiels_imports", count: lecture.lignes.length });
    revalidatePath("/admin/reglages-prix");
    return { ok: true, lecture, enregistre: true };
  }
  return { ok: false, erreur };
}
