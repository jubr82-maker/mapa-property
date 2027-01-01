// Espace proprietaire (janv. 2027) : ce que voit le proprietaire avec son
// lien prive. Serveur seulement.
//   - le bien vient UNIQUEMENT du lien retrouve par l'empreinte du jeton ;
//   - lien inconnu, expire ou revoque : meme reponse, sans dire laquelle ;
//   - aucun nom, e-mail, telephone ni message d'un acquereur n'est lu : des
//     nombres seulement (lecture sans contenu, « head ») ;
//   - une lecture en panne n'est jamais montree comme un zero.
import type { SupabaseClient } from "@supabase/supabase-js";
import { sqlAbsent } from "@/lib/crm/contacts-outils";
import { empreinteJeton, estJeton } from "@/lib/email/jetons";
import { publicCoverUrl } from "@/lib/property-images";
import { hitLimit } from "@/lib/rate-limit";
import { comparer, type Comparaison } from "@/lib/proprietaire/comparaison";
import type { LangueProprietaire } from "@/lib/proprietaire/regles";

const MINUTE_MS = 60_000;
/** Ouvertures par minute : par visiteur (avant toute lecture), puis par lien. */
export const OUVERTURES_VISITEUR = 10;
export const OUVERTURES_LIEN = 20;

/** Un nombre, « panne » (lecture impossible), ou « absent » (rien ne l'enregistre encore). */
export type Nombre = number | "panne" | "absent";
export type EspaceProprietaire = {
  titre: string | null;
  ville: string | null;
  photo: string | null;
  enLigne: boolean;
  vues: { mois: Nombre; total: Nombre };
  demandes: Nombre;
  visites: { faites: Nombre; prevues: Nombre };
  avis: { texte: string; le: string } | "panne" | null;
  comparaison: Comparaison | null;
};
export type Ouverture = { etat: "ok"; espace: EspaceProprietaire } | { etat: "invalide" | "limite" | "panne" };

type Brut = Record<string, unknown>;
const txt = (v: unknown): string | null => (typeof v === "string" && v.trim() !== "" ? v : null);
const nb = (v: unknown): number | null => (v === null || v === undefined || v === "" || !Number.isFinite(Number(v)) ? null : Number(v));

/** Bien du lien, ou null (lien refuse), ou undefined (base illisible). */
async function bienDuLien(svc: SupabaseClient, jeton: string, now: Date): Promise<{ id: string; bien: string } | null | undefined> {
  const { data, error } = await svc.from("liens_proprietaires").select("id,property_id,expire_le,revoque_le").eq("empreinte", empreinteJeton(jeton)).limit(1);
  // SQL 95 absent : aucun lien n'existe encore.
  if (error) return sqlAbsent(error) ? null : signaler("lien", error);
  const l = ((data ?? []) as { id: string; property_id: string; expire_le: string; revoque_le: string | null }[])[0];
  return !l || l.revoque_le || !(Date.parse(l.expire_le) > now.getTime()) ? null : { id: l.id, bien: l.property_id };
}
function signaler(quoi: string, e: { code?: string } | null): undefined {
  console.warn("[espace-proprietaire] lecture impossible", { quoi, code: e?.code });
  return undefined;
}

async function contenu(svc: SupabaseClient, id: string, langue: LangueProprietaire, now: Date): Promise<EspaceProprietaire | null> {
  const b = await svc.from("properties").select("slug,title_fr,title_en,title_de,transaction,property_type,country,city,city_commune:listing_data->facts->>city_commune,price,price_on_demand,surface,living_surface,usable_surface,land_surface,is_published,property_images(url,sort)").eq("id", id).limit(1);
  const bien = ((b.data ?? []) as unknown as Brut[])[0];
  if (b.error || !bien) return (signaler("bien", b.error), null);
  const compter = async (quoi: string, q: PromiseLike<{ count: number | null; error: { code?: string; message?: string } | null }>): Promise<Nombre> => {
    const { count, error } = await q;
    // Table absente, lecture sans contenu : la librairie ne rend ni erreur ni
    // nombre. Jamais un faux zero.
    if (!error) return count ?? "absent";
    if (sqlAbsent(error)) return "absent";
    signaler(quoi, error);
    return "panne";
  };
  const vues = () => svc.from("property_views").select("property_id", { count: "exact", head: true }).eq("property_id", id);
  const visites = () => svc.from("rendez_vous").select("id", { count: "exact", head: true }).eq("property_id", id).eq("type", "visite_acquereur");
  const slug = txt(bien.slug);
  const [mois, total, demandes, faites, prevues, avis] = await Promise.all([
    compter("vues", vues().gte("viewed_at", new Date(now.getTime() - 30 * 86_400_000).toISOString())),
    compter("vues", vues()),
    compter("demandes", svc.from("leads").select("id", { count: "exact", head: true }).in("property_ref", slug ? [slug, id] : [id])),
    compter("visites", visites().eq("etat", "fait")),
    compter("visites", visites().eq("etat", "prevu").gte("debut", now.toISOString())),
    svc.from("avis_prix_proprietaires").select("texte_fr,texte_en,texte_de,maj_le").eq("property_id", id).limit(1),
  ]);
  if (avis.error && !sqlAbsent(avis.error)) signaler("avis", avis.error);
  const a = ((avis.data ?? []) as Brut[])[0];
  // Pas de texte dans cette langue : le francais, sinon rien.
  const texte = a ? (txt(a[`texte_${langue}`]) ?? txt(a.texte_fr)) : null;
  return {
    titre: txt(bien[`title_${langue}`]) ?? txt(bien.title_fr),
    ville: txt(bien.city),
    photo: publicCoverUrl((Array.isArray(bien.property_images) ? bien.property_images : []) as { url: string; sort?: number | null }[]),
    enLigne: bien.is_published === true,
    vues: { mois, total },
    demandes,
    visites: { faites, prevues },
    avis: avis.error && !sqlAbsent(avis.error) ? "panne" : texte ? { texte, le: String(a.maj_le) } : null,
    comparaison: comparer({
      transaction: txt(bien.transaction), property_type: txt(bien.property_type), country: txt(bien.country), city: txt(bien.city), commune: txt(bien.city_commune),
      price: nb(bien.price), price_on_demand: bien.price_on_demand === true, surface: nb(bien.surface), living_surface: nb(bien.living_surface), usable_surface: nb(bien.usable_surface), land_surface: nb(bien.land_surface),
    }),
  };
}

export async function ouvrirEspaceProprietaire(svc: SupabaseClient, jeton: unknown, ip: string, langue: LangueProprietaire, now = new Date()): Promise<Ouverture> {
  if (!(await hitLimit(ip, { windowMs: MINUTE_MS, max: OUVERTURES_VISITEUR, namespace: "espace-proprietaire" })).ok) return { etat: "limite" };
  if (!estJeton(jeton)) return { etat: "invalide" };
  const lien = await bienDuLien(svc, jeton, now);
  if (!lien) return { etat: lien === undefined ? "panne" : "invalide" };
  if (!(await hitLimit(lien.id, { windowMs: MINUTE_MS, max: OUVERTURES_LIEN, namespace: "espace-proprietaire-lien" })).ok) return { etat: "limite" };
  const espace = await contenu(svc, lien.bien, langue, now);
  if (!espace) return { etat: "panne" };
  const { error } = await svc.from("liens_proprietaires").update({ derniere_ouverture_le: now.toISOString() }).eq("id", lien.id);
  if (error) console.warn("[espace-proprietaire] derniere ouverture non notee", { code: error.code });
  return { etat: "ok", espace };
}
