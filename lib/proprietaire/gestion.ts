// Espace proprietaire, cote admin (janv. 2027) : lien prive du bien et avis
// sur le prix. Serveur seulement, TOUJOURS apres la garde administrateur.
// Rien n'est envoye : Julien copie le lien et le donne lui-meme.
import type { SupabaseClient } from "@supabase/supabase-js";
import { estUuid, sqlAbsent } from "@/lib/crm/contacts-outils";
import { plusMois } from "@/lib/crm/vendeurs";
import { baseSite, nouveauJeton } from "@/lib/email/jetons";
import { AVIS_PRIX_MAX, estDureeLien, estLangueProprietaire, LANGUES_PROPRIETAIRE, type AvisPrix } from "@/lib/proprietaire/regles";

/** E-mail, lien ou numero. « +5 % » et « 1 250 000 € » restent permis : c'est un avis sur un prix. */
const contientCoordonnees = (s: string): boolean => /\S@\S|https?:|www\.|\b00[1-9]|\d(?:[\s./-]?\d){7,}|\b\d{2}[\s./-]\d{2}[\s./-]\d{2}\b/i.test(s);

export type LienProprietaire = { id: string; cree_le: string; expire_le: string; revoque_le: string | null; derniere_ouverture_le: string | null };
export type ErreurProprietaire = "sql95" | "ecriture" | "remplacement" | "duree" | "langue" | "introuvable" | "avis_long" | "avis_coordonnees";
type Echec = { ok: false; erreur: ErreurProprietaire };
type Panne = { code?: string; message?: string } | null;

const echec = (quoi: string, e: Panne): Echec => {
  if (sqlAbsent(e)) return { ok: false, erreur: "sql95" };
  console.error("[espace-proprietaire] ecriture refusee", { quoi, code: e?.code });
  return { ok: false, erreur: "ecriture" };
};

export type GestionProprietaire = { etat: "ok"; lien: LienProprietaire | null; avis: AvisPrix } | { etat: "sql95" | "lecture" };
/** Dernier lien du bien (ouvert, expire ou revoque) et avis sur le prix. */
export async function lireGestionProprietaire(svc: SupabaseClient, bien: string): Promise<GestionProprietaire> {
  const [l, a] = await Promise.all([
    svc.from("liens_proprietaires").select("id,cree_le,expire_le,revoque_le,derniere_ouverture_le").eq("property_id", bien).order("cree_le", { ascending: false }).limit(1),
    svc.from("avis_prix_proprietaires").select("texte_fr,texte_en,texte_de").eq("property_id", bien).limit(1),
  ]);
  const erreur = l.error ?? a.error;
  if (erreur) {
    if (sqlAbsent(erreur)) return { etat: "sql95" };
    console.error("[espace-proprietaire] gestion illisible", { code: erreur.code });
    return { etat: "lecture" };
  }
  const avis = ((a.data ?? []) as Record<string, string | null>[])[0];
  return { etat: "ok", lien: ((l.data ?? []) as LienProprietaire[])[0] ?? null, avis: { fr: avis?.texte_fr ?? "", en: avis?.texte_en ?? "", de: avis?.texte_de ?? "" } };
}

/** Cree le lien et coupe l'ancien. L'adresse n'est rendue qu'une fois, jamais gardee ni ecrite dans un journal. */
export async function creerLienProprietaire(svc: SupabaseClient, bien: string, mois: unknown, langue: unknown, now = new Date()): Promise<{ ok: true; adresse: string } | Echec> {
  if (!estDureeLien(mois)) return { ok: false, erreur: "duree" };
  if (!estLangueProprietaire(langue)) return { ok: false, erreur: "langue" };
  if (!estUuid(bien)) return { ok: false, erreur: "introuvable" };
  const b = await svc.from("properties").select("id").eq("id", bien).limit(1);
  if (b.error) return echec("bien", b.error);
  if (!b.data?.length) return { ok: false, erreur: "introuvable" };
  // L'ancien lien d'abord : la base n'accepte qu'un lien ouvert par bien.
  const coupe = await svc.from("liens_proprietaires").update({ revoque_le: now.toISOString() }).eq("property_id", bien).is("revoque_le", null);
  if (coupe.error) return echec("ancien lien", coupe.error);
  const n = nouveauJeton(now);
  const cree = await svc.from("liens_proprietaires").insert({ property_id: bien, empreinte: n.empreinte, cree_le: now.toISOString(), expire_le: plusMois(now.toISOString(), mois) });
  // L'ancien lien est deja coupe : le dire, jamais « rien n'a change ».
  if (cree.error) return (echec("nouveau lien", cree.error), { ok: false, erreur: "remplacement" });
  return { ok: true, adresse: `${baseSite()}/${langue}/espace-proprietaire/${n.jeton}` };
}

export async function revoquerLienProprietaire(svc: SupabaseClient, bien: string, id: string, now = new Date()): Promise<{ ok: true } | Echec> {
  if (!estUuid(bien) || !estUuid(id)) return { ok: false, erreur: "introuvable" };
  const r = await svc.from("liens_proprietaires").update({ revoque_le: now.toISOString() }).eq("id", id).eq("property_id", bien).is("revoque_le", null).select("id");
  if (r.error) return echec("revocation", r.error);
  return r.data?.length ? { ok: true } : { ok: false, erreur: "introuvable" };
}

/** Avis sur le prix, montre tout de suite au proprietaire. Trois textes vides : l'avis disparait. */
export async function enregistrerAvisPrix(svc: SupabaseClient, bien: string, avis: unknown, now = new Date()): Promise<{ ok: true } | Echec> {
  if (!estUuid(bien)) return { ok: false, erreur: "introuvable" };
  const recu = (avis && typeof avis === "object" ? avis : {}) as Record<string, unknown>;
  const ligne: Record<string, string | null> = {};
  for (const l of LANGUES_PROPRIETAIRE) {
    const t = (typeof recu[l] === "string" ? recu[l] : "").replace(/\r\n/g, "\n").trim();
    if (t.length > AVIS_PRIX_MAX) return { ok: false, erreur: "avis_long" };
    // Le texte est lu par le proprietaire : jamais les coordonnees d'un acquereur.
    if (contientCoordonnees(t)) return { ok: false, erreur: "avis_coordonnees" };
    ligne[`texte_${l}`] = t || null;
  }
  const { error } = Object.values(ligne).some(Boolean)
    ? await svc.from("avis_prix_proprietaires").upsert({ property_id: bien, ...ligne, maj_le: now.toISOString() }, { onConflict: "property_id" })
    : await svc.from("avis_prix_proprietaires").delete().eq("property_id", bien);
  return error ? echec("avis", error) : { ok: true };
}
