"use server";

// Import manuel des prix annonces de l'Observatoire (25 dec. 2026) : lecture
// puis enregistrement. Le fichier est relu a l'enregistrement : rien de ce
// que le navigateur renvoie n'est cru sur parole.
import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/admin/require-admin";
import { sqlAbsent } from "@/lib/crm/contacts-outils";
import { lireClasseur, lireCsv, type ModuleExcel } from "@/lib/crm/import-apimo";
import { estTypeAnnonce, lirePrixAnnonces, type LignePrix } from "@/lib/pilotage/prix-annonces";
import { logSensitive } from "@/lib/security/journal";
import { supabaseService } from "@/lib/supabase-service";

export type Retour = { ok: true; lignes: LignePrix[]; inconnues: string[]; enregistre: boolean } | { ok: false; erreur: string };

export async function importerPrixAction(f: FormData): Promise<Retour> {
  const admin = await requireAdmin();
  if (!admin.ok) return { ok: false, erreur: "interdit" };
  const fichier = f.get("fichier");
  const type = f.get("type");
  const periode = String(f.get("periode") ?? "").replace(/\s+/g, " ").trim();
  const publie = String(f.get("publie_le") ?? "");
  if (!(fichier instanceof File) || !estTypeAnnonce(type)) return { ok: false, erreur: "invalide" };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(publie) || Number.isNaN(Date.parse(publie)) || periode.length < 4 || periode.length > 40) return { ok: false, erreur: "dates" };
  const octets = new Uint8Array(await fichier.arrayBuffer());
  const zip = octets[0] === 0x50 && octets[1] === 0x4b;
  // Ancien format .xls (OLE) : non lisible par exceljs.
  if (octets[0] === 0xd0 && octets[1] === 0xcf) return { ok: false, erreur: "xls" };
  const lu = zip ? await lireClasseur(octets, (await import("exceljs")).default as unknown as ModuleExcel) : lireCsv(octets);
  if (typeof lu === "string") return { ok: false, erreur: "fichier" };
  let dernier: Retour = { ok: false, erreur: "colonnes" };
  for (const feuille of Array.isArray(lu) ? lu : [lu]) {
    const r = lirePrixAnnonces([feuille.entetes, ...feuille.lignes], type);
    if (!r.ok) { dernier = { ok: false, erreur: r.erreur }; continue; }
    if (f.get("enregistrer") !== "oui") return { ...r, enregistre: false };
    const { error } = await supabaseService().from("observatoire_prix_annonces").upsert(
      r.lignes.map((l) => ({ type, periode, commune: l.commune, nb: l.nb, prix_m2: l.prix_m2, publie_le: publie, importe_le: new Date().toISOString(), par: admin.user.email ?? "inconnu" })),
      { onConflict: "type,periode,commune" },
    );
    if (error) return { ok: false, erreur: sqlAbsent(error) ? "sql65" : "echec" };
    await logSensitive({ actor: admin.user.email, action: "settings", detail: "prix_annonces", target: "settings", count: r.lignes.length });
    revalidatePath("/admin/estimations/prix-annonces");
    return { ...r, enregistre: true };
  }
  return dernier;
}
