// Agenda (SQL 94, janv. 2027) : lecture et ecriture des rendez-vous. Serveur
// seulement, TOUJOURS apres une garde administrateur. Lieu et note sont
// chiffres ; le nom du contact vient de sa fiche. Aucun nom dans un journal.
// SQL 94 pas encore execute : « sql94 », jamais une exception.
import type { SupabaseClient } from "@supabase/supabase-js";
import { ouvrir, sceller } from "@/lib/conformite/chiffrement";
import { estRefContact, estUuid, sqlAbsent } from "@/lib/crm/contacts-outils";
import { datesDeSignature, SIGNATURES_RDV, type DatesRdv, type EtatRdv, type GenreLien, type LienChoisi, type TypeRdv, type ValeursRdv } from "@/lib/crm/rendez-vous";
import { toutesPages } from "@/lib/crm/pages";

type Brut = Record<string, unknown>;
export type EchecRdv = { ok: false; erreur: "sql94" | "lecture" };
export type RendezVous = {
  id: string;
  type: TypeRdv;
  etat: EtatRdv;
  debut: string;
  fin: string;
  lieu: string | null;
  note: string | null;
  contact: { reference: string; nom: string | null } | null;
  bien: { id: string; reference: string | null; titre: string | null } | null;
  affaire: string | null;
  estimation: string | null;
  /** Lieu ou note impossibles a ouvrir : dit a l'ecran, jamais montre vide. */
  illisible: boolean;
};

const COLONNES = "id,type,etat,debut,fin,lieu,note,estimation_id,contact:crm_contacts(reference,nom,prenom),bien:properties(id,reference,title_fr),affaire:crm_affaires(reference)";
const un = (v: unknown): Brut | null => (Array.isArray(v) ? ((v[0] as Brut | undefined) ?? null) : ((v as Brut | null | undefined) ?? null));
const txt = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v : null);
const nomDe = (c: Brut): string | null => [txt(c.prenom), txt(c.nom)].filter(Boolean).join(" ") || null;

function lireLigne(l: Brut): RendezVous {
  const r = ouvrir("rendez_vous", l);
  const brutContact = un(l.contact);
  const c = brutContact ? ouvrir("crm_contacts", brutContact) : null;
  const b = un(l.bien);
  return {
    id: String(r.id), type: r.type as TypeRdv, etat: r.etat as EtatRdv, debut: String(r.debut), fin: String(r.fin), lieu: txt(r.lieu), note: txt(r.note),
    contact: c ? { reference: String(c.reference), nom: nomDe(c) } : null,
    bien: b ? { id: String(b.id), reference: txt(b.reference), titre: txt(b.title_fr) } : null,
    affaire: txt(un(l.affaire)?.reference),
    estimation: txt(l.estimation_id),
    illisible: Boolean(r.illisibles?.length),
  };
}

const echec = (e: { code?: string } | null): EchecRdv => {
  if (sqlAbsent(e)) return { ok: false, erreur: "sql94" };
  console.error("[agenda] lecture impossible", { code: e?.code });
  return { ok: false, erreur: "lecture" };
};

/** Une seule condition a la fois. `contact` : la fiche et celles qu'elle a absorbees. */
export type FiltreRdv = { de: string; a: string } | { reportes: true } | { id: string } | { contact: string } | { bien: string } | { estimation: string } | { affaire: string };

export async function lireRendezVous(svc: SupabaseClient, f: FiltreRdv): Promise<{ ok: true; lignes: RendezVous[] } | EchecRdv> {
  let contacts: string[] = [];
  if ("contact" in f) {
    // Fiches absorbees, et celles qu'elles avaient deja absorbees.
    contacts = [f.contact];
    for (let suite = [f.contact]; suite.length; ) {
      const { data, error } = await svc.from("crm_contacts").select("id").in("fusionne_dans", suite).limit(500);
      if (error && !sqlAbsent(error)) return echec(error);
      suite = ((data ?? []) as Brut[]).map((x) => String(x.id)).filter((id) => !contacts.includes(id));
      contacts.push(...suite);
    }
  }
  const { data, error } = await toutesPages((de, a) => {
    const q = svc.from("rendez_vous").select(COLONNES);
    const r =
      "de" in f ? q.gte("debut", f.de).lt("debut", f.a)
      : "reportes" in f ? q.eq("etat", "reporte")
      : "id" in f ? q.eq("id", f.id)
      : "contact" in f ? q.in("contact_id", contacts)
      : "bien" in f ? q.eq("property_id", f.bien)
      : "estimation" in f ? q.eq("estimation_id", f.estimation)
      : q.eq("affaire_id", f.affaire);
    return r.order("debut", { ascending: true }).order("id").range(de, a);
  });
  if (error) return echec(error);
  return { ok: true, lignes: data.map(lireLigne) };
}

/**
 * Jours des prochains rendez-vous de signature, par affaire : la conformite
 * regarde la piece d'identite et les filtrages ce jour-la. SQL 94 absent : rien.
 */
export async function datesParAffaire(svc: SupabaseClient, maintenant: Date, affaireId?: string): Promise<{ ok: true; parAffaire: Map<string, DatesRdv> } | { ok: false; code?: string }> {
  const { data, error } = await toutesPages((de, a) => {
    const q = svc.from("rendez_vous").select("affaire_id,type,etat,debut").eq("etat", "prevu").in("type", [...SIGNATURES_RDV]).gte("debut", new Date(maintenant.getTime() - 86_400_000).toISOString());
    return (affaireId ? q.eq("affaire_id", affaireId) : q.not("affaire_id", "is", null)).order("debut", { ascending: true }).order("id").range(de, a);
  });
  if (error) {
    if (sqlAbsent(error)) return { ok: true, parAffaire: new Map() };
    console.error("[agenda] rendez-vous de signature illisibles", { code: error.code });
    return { ok: false, code: error.code };
  }
  const groupes = new Map<string, { type: TypeRdv; etat: EtatRdv; debut: string }[]>();
  for (const l of data) groupes.set(String(l.affaire_id), [...(groupes.get(String(l.affaire_id)) ?? []), l as { type: TypeRdv; etat: EtatRdv; debut: string }]);
  return { ok: true, parAffaire: new Map([...groupes].map(([id, l]) => [id, datesDeSignature(l, maintenant)])) };
}

/** Liens d'un rendez-vous deja lu, pour le formulaire. */
export const liensDe = (r: RendezVous): LienChoisi[] => [
  ...(r.contact ? [{ genre: "contact" as const, valeur: r.contact.reference, reference: r.contact.reference, nom: r.contact.nom }] : []),
  ...(r.bien ? [{ genre: "bien" as const, valeur: r.bien.id, reference: r.bien.reference, nom: r.bien.titre }] : []),
  ...(r.affaire ? [{ genre: "affaire" as const, valeur: r.affaire, reference: r.affaire, nom: null }] : []),
  ...(r.estimation ? [{ genre: "estimation" as const, valeur: r.estimation, reference: null, nom: null }] : []),
];

const estRefAffaire = (v: unknown): v is string => typeof v === "string" && /^A-\d{4}-\d{4,}$/.test(v);

/** Liens demandes dans l'adresse (« Ajouter un rendez-vous » depuis une fiche) ; un lien inconnu n'est pas propose. */
export async function liensDemandes(svc: SupabaseClient, d: Partial<Record<GenreLien, unknown>>): Promise<LienChoisi[]> {
  const lire = async (table: string, colonnes: string, cle: string, v: string): Promise<Brut | null> => {
    const { data, error } = await svc.from(table).select(colonnes).eq(cle, v).maybeSingle();
    if (error) console.error("[agenda] lien illisible", { table, code: error.code });
    return (data as Brut | null) ?? null;
  };
  const [c, b, a, e] = await Promise.all([
    estRefContact(d.contact) ? lire("crm_contacts", "reference,nom,prenom", "reference", d.contact) : null,
    estUuid(d.bien) ? lire("properties", "id,reference,title_fr", "id", d.bien) : null,
    estRefAffaire(d.affaire) ? lire("crm_affaires", "reference", "reference", d.affaire) : null,
    estUuid(d.estimation) ? lire("estimation_requests", "id", "id", d.estimation) : null,
  ]);
  const contact = c ? ouvrir("crm_contacts", c) : null;
  return [
    ...(contact ? [{ genre: "contact" as const, valeur: String(contact.reference), reference: String(contact.reference), nom: nomDe(contact) }] : []),
    ...(b ? [{ genre: "bien" as const, valeur: String(b.id), reference: txt(b.reference), nom: txt(b.title_fr) }] : []),
    ...(a ? [{ genre: "affaire" as const, valeur: String(a.reference), reference: String(a.reference), nom: null }] : []),
    ...(e ? [{ genre: "estimation" as const, valeur: String(e.id), reference: null, nom: null }] : []),
  ];
}

// ------------------------------------------------------------------ ecriture

/** Liens choisis a l'ecran : reference du contact et de l'affaire, identifiant du bien et de l'estimation. */
export type LiensRdv = { contact: string | null; bien: string | null; affaire: string | null; estimation: string | null };
type EchecEcriture = { ok: false; erreur: "sql94" | "lien" | "cle" | "introuvable" | "ecriture" };

/** Identifiants en base ; un lien qui n'existe pas est refuse, jamais ignore. */
async function resoudreLiens(svc: SupabaseClient, l: LiensRdv): Promise<{ ok: true; ids: Brut } | EchecEcriture> {
  const cherches = [
    ["contact_id", "crm_contacts", "reference", l.contact, estRefContact],
    ["property_id", "properties", "id", l.bien, estUuid],
    ["affaire_id", "crm_affaires", "reference", l.affaire, estRefAffaire],
    ["estimation_id", "estimation_requests", "id", l.estimation, estUuid],
  ] as const;
  const ids: Brut = {};
  for (const [colonne, table, cle, valeur, valable] of cherches) {
    if (valeur === null || valeur === undefined || valeur === "") {
      ids[colonne] = null;
      continue;
    }
    if (!valable(valeur)) return { ok: false, erreur: "lien" };
    const { data, error } = await svc.from(table).select("id").eq(cle, valeur).maybeSingle();
    if (error) {
      console.error("[agenda] lien illisible", { table, code: error.code });
      return { ok: false, erreur: "ecriture" };
    }
    if (!data) return { ok: false, erreur: "lien" };
    ids[colonne] = String((data as Brut).id);
  }
  return { ok: true, ids };
}

/** Ajoute ou modifie un rendez-vous. Lieu et note partent chiffres ; sans cle, rien n'est ecrit. */
export async function enregistrerRendezVous(svc: SupabaseClient, id: string | null, v: ValeursRdv, liens: LiensRdv, maintenant: Date): Promise<{ ok: true; id: string } | EchecEcriture> {
  const l = await resoudreLiens(svc, liens);
  if (!l.ok) return l;
  let ligne: Brut;
  try {
    ligne = sceller("rendez_vous", { ...v, ...l.ids, maj_le: maintenant.toISOString() });
  } catch {
    return { ok: false, erreur: "cle" };
  }
  const { data, error } = id ? await svc.from("rendez_vous").update(ligne).eq("id", id).select("id") : await svc.from("rendez_vous").insert(ligne).select("id");
  if (error) return rate(error);
  const fait = ((data ?? []) as Brut[])[0];
  return fait ? { ok: true, id: String(fait.id) } : { ok: false, erreur: "introuvable" };
}

export async function changerEtatRendezVous(svc: SupabaseClient, id: string, etat: EtatRdv, maintenant: Date): Promise<{ ok: true } | EchecEcriture> {
  const { data, error } = await svc.from("rendez_vous").update({ etat, maj_le: maintenant.toISOString() }).eq("id", id).select("id");
  if (error) return rate(error);
  return (data ?? []).length ? { ok: true } : { ok: false, erreur: "introuvable" };
}

function rate(e: { code?: string }): EchecEcriture {
  if (sqlAbsent(e)) return { ok: false, erreur: "sql94" };
  console.error("[agenda] enregistrement impossible", { code: e.code });
  return { ok: false, erreur: "ecriture" };
}
