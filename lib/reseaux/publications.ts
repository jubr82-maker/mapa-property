// Etat des publications (25 dec. 2026) : date, validation, textes modifies,
// resultats. Une ligne absente en base = valeurs proposees par le catalogue,
// statut « A valider ». Rien n'est envoye a un reseau social. Serveur seulement.
import type { SupabaseClient } from "@supabase/supabase-js";
import { sqlAbsent } from "@/lib/crm/contacts-outils";
import { luxembourgIsoDate } from "@/lib/datetime";
import { notifier } from "@/lib/push/envoi";
import { ajouterJours, CALENDRIER_PROPOSE, cleDeCampagne, contenuDe, paireDe, PUBLICATIONS, publicationDe, type Contenu, type Langue, type Publication } from "@/lib/reseaux/catalogue";

export type Statut = "a_valider" | "validee" | "publiee";
type Ligne = { cle: string; prevue_le: string | null; statut: Statut; valide_par: string | null; valide_le: string | null; textes: Partial<Record<Langue, string>> | null; publiee_le: string | null; notifiee_le: string | null };
export type EtatPublication = Publication & { prevue_le: string | null; statut: Statut; valide_par: string | null; valide_le: string | null; textes: Partial<Record<Langue, string>>; publiee_le: string | null; notifiee_le: string | null };
const COLONNES = "cle,prevue_le,statut,valide_par,valide_le,textes,publiee_le,notifiee_le";

const etat = (p: Publication, l?: Ligne): EtatPublication => ({
  ...p,
  prevue_le: l ? l.prevue_le : (CALENDRIER_PROPOSE.get(p.cle) ?? null),
  statut: l?.statut ?? "a_valider", valide_par: l?.valide_par ?? null, valide_le: l?.valide_le ?? null,
  textes: l?.textes ?? {}, publiee_le: l?.publiee_le ?? null, notifiee_le: l?.notifiee_le ?? null,
});

export async function chargerPublications(svc: SupabaseClient): Promise<{ sql66: boolean; erreur: boolean; publications: EtatPublication[] }> {
  const { data, error } = await svc.from("reseaux_publications").select(COLONNES).limit(500);
  const l = new Map(((data ?? []) as Ligne[]).map((x) => [x.cle, x]));
  return { sql66: !sqlAbsent(error), erreur: Boolean(error) && !sqlAbsent(error), publications: PUBLICATIONS.map((p) => etat(p, l.get(p.cle))) };
}

export async function chargerPublication(svc: SupabaseClient, cle: string): Promise<{ sql66: boolean; erreur: boolean; p: EtatPublication | null }> {
  const pub = publicationDe(cle);
  if (!pub) return { sql66: true, erreur: false, p: null };
  const { data, error } = await svc.from("reseaux_publications").select(COLONNES).eq("cle", cle).limit(1);
  return { sql66: !sqlAbsent(error), erreur: Boolean(error) && !sqlAbsent(error), p: etat(pub, ((data ?? []) as Ligne[])[0]) };
}

/** Texte modifie par Julien, sinon celui du catalogue. */
export function contenuEffectif(p: EtatPublication, langue: Langue): Contenu {
  const c = contenuDe(p, langue);
  return { ...c, legende: p.textes[langue] ?? c.legende };
}

export type Resultat = "ok" | "invalide" | "non_validee" | "sql66" | "echec";

async function ecrire(svc: SupabaseClient, p: EtatPublication, plus: Partial<Ligne>): Promise<Resultat> {
  // La ligne entiere : la date proposee ne se perd pas a la premiere ecriture.
  const { error } = await svc.from("reseaux_publications").upsert(
    { cle: p.cle, prevue_le: p.prevue_le, statut: p.statut, valide_par: p.valide_par, valide_le: p.valide_le, textes: p.textes, publiee_le: p.publiee_le, notifiee_le: p.notifiee_le, ...plus },
    { onConflict: "cle" },
  );
  return !error ? "ok" : sqlAbsent(error) ? "sql66" : "echec";
}

export type Geste = { type: "valider" } | { type: "retirer" } | { type: "publiee" } | { type: "date"; date: string | null } | { type: "texte"; langue: Langue; texte: string };

export async function appliquer(svc: SupabaseClient, cle: string, g: Geste, qui: string, now = new Date()): Promise<Resultat> {
  const { p, sql66, erreur } = await chargerPublication(svc, cle);
  if (!p) return "invalide";
  if (!sql66) return "sql66";
  // Lecture en panne : ecrire effacerait une validation ou un texte.
  if (erreur) return "echec";
  if (g.type === "valider") return ecrire(svc, p, { statut: "validee", valide_par: qui, valide_le: now.toISOString() });
  if (g.type === "retirer") return ecrire(svc, p, { statut: "a_valider", valide_par: null, valide_le: null, publiee_le: null, notifiee_le: null });
  if (g.type === "publiee") return p.statut === "a_valider" ? "non_validee" : ecrire(svc, p, { statut: "publiee", publiee_le: now.toISOString() });
  if (g.type === "texte") {
    const texte = g.texte.replace(/\r\n/g, "\n").trim();
    if (texte.length < 10 || texte.length > 2200) return "invalide";
    // Un texte change apres validation doit etre valide de nouveau.
    return ecrire(svc, p, { textes: { ...p.textes, [g.langue]: texte }, ...(p.statut === "validee" ? { statut: "a_valider" as const, valide_par: null, valide_le: null } : {}) });
  }
  const r = await ecrire(svc, p, { prevue_le: g.date, notifiee_le: null });
  // La question et sa reponse : toujours a un jour d'ecart.
  const paire = paireDe(p.cle);
  if (r !== "ok" || !paire) return r;
  const autre = await chargerPublication(svc, paire);
  if (!autre.p || autre.erreur) return "echec";
  return ecrire(svc, autre.p, { prevue_le: g.date ? ajouterJours(g.date, p.modele === "prix_question" ? 1 : -1) : null, notifiee_le: null });
}

/**
 * Estimations et inscriptions amenees par publication. Une estimation compte
 * une seule fois : campagne de l'adresse de la page (27 dec. 2026), sinon
 * celle des visiteurs ayant accepte les statistiques. null : une lecture a
 * echoue, aucun total n'est montre (I137).
 */
export async function resultatsParPublication(svc: SupabaseClient): Promise<Map<string, { estimations: number; inscriptions: number }> | null> {
  const out = new Map<string, { estimations: number; inscriptions: number }>();
  const [a, b, l] = await Promise.all([
    svc.from("estimation_requests").select("id,campagne:inputs->origine->>campagne").like("inputs->origine->>campagne", "pub-%").neq("status", "deleted").limit(1000),
    svc.from("estimation_requests").select("id,campagne:inputs->attribution->>utmCampaign").like("inputs->attribution->>utmCampaign", "pub-%").neq("status", "deleted").limit(1000),
    svc.from("leads").select("campagne:utm_campaign").like("utm_campaign", "pub-%").limit(1000),
  ]);
  const erreur = a.error ?? b.error ?? l.error;
  if (erreur) {
    console.warn("[reseaux] resultats illisibles", { code: erreur.code });
    return null;
  }
  const demandes = new Map<string, { campagne: string | null }>();
  for (const x of [...(b.data ?? []), ...(a.data ?? [])] as { id: string; campagne: string | null }[]) demandes.set(x.id, x);
  const ajouter = (lignes: unknown, champ: "estimations" | "inscriptions") => {
    for (const x of (lignes ?? []) as { campagne: string | null }[]) {
      const cle = cleDeCampagne(x.campagne);
      if (!cle) continue;
      const r = out.get(cle) ?? { estimations: 0, inscriptions: 0 };
      r[champ]++;
      out.set(cle, r);
    }
  };
  ajouter([...demandes.values()], "estimations");
  ajouter(l.data, "inscriptions");
  return out;
}

export const jourLuxembourg = (now: Date) => luxembourgIsoDate(now);

/**
 * « Publication prete » pour ce qui est prevu aujourd'hui ET valide, une seule
 * fois. Appelee par la tache du matin ET juste apres une validation ou un
 * changement de date (une publication validee a 10 h pour le jour meme est
 * annoncee tout de suite). Aucun appareil atteint : rien n'est note, l'annonce
 * sera retentee.
 */
export async function annoncerPublicationsDuJour(svc: SupabaseClient, now = new Date(), prevenir: typeof notifier = notifier): Promise<{ ok: boolean; detail: string }> {
  const { data, error } = await svc.from("reseaux_publications").select("cle").eq("prevue_le", jourLuxembourg(now)).eq("statut", "validee").is("notifiee_le", null).limit(20);
  if (error) return sqlAbsent(error) ? { ok: true, detail: "sql66_absent" } : { ok: false, detail: "lecture" };
  const cles = ((data ?? []) as { cle: string }[]).map((x) => x.cle).filter((c) => publicationDe(c));
  if (!cles.length) return { ok: true, detail: "aucune" };
  const n = await prevenir("publication", cles.length === 1 ? `/admin/reseaux/${cles[0]}` : "/admin/reseaux");
  if (!n) return { ok: true, detail: "aucun_appareil" };
  const note = await svc.from("reseaux_publications").update({ notifiee_le: now.toISOString() }).in("cle", cles);
  // Annonce partie mais pas notee : elle repartira demain matin ou a la prochaine validation, la tache le dit (I138).
  if (note.error) {
    console.warn("[reseaux] annonce non notee", { code: note.error.code });
    return { ok: false, detail: "note_impossible" };
  }
  return { ok: true, detail: `${cles.length} publication(s), ${n} appareil(s)` };
}
