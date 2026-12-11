// Chantier 2B (dec. 2026) : petites lectures partagees par les pages de
// l'espace conformite. Serveur seulement ; chaque fonction recoit le client
// de service cree par la page APRES sa garde admin (jamais cree ici).
import type { SupabaseClient } from "@supabase/supabase-js";
import { chiffresAnnee, erreurSchema, type AffaireResume, type ChiffresAnnee, type EtatListe, type PartieResume, type ReglagesConformite } from "@/lib/conformite/ecrans/espace";
import { DOCUMENTS_SIGNES, type Signature } from "@/lib/conformite/ecrans/signatures";

type Ligne = Record<string, unknown>;

export const un = <T>(x: T | T[] | null | undefined): T | null => (Array.isArray(x) ? (x[0] ?? null) : (x ?? null));

export async function lireReglages(svc: SupabaseClient): Promise<{ reglages: ReglagesConformite | null; sql: boolean }> {
  const { data, error } = await svc.from("conformite_reglages").select("*").eq("id", 1).maybeSingle();
  if (error) return { reglages: null, sql: erreurSchema(error.code) };
  if (!data) return { reglages: null, sql: false };
  const d = data as Ligne;
  const texte = (k: string) => (typeof d[k] === "string" && d[k] !== "" ? (d[k] as string) : null);
  return {
    sql: false,
    reglages: {
      responsable_nom: texte("responsable_nom"),
      responsable_fonction: texte("responsable_fonction"),
      responsable_email: texte("responsable_email"),
      suppleant_nom: texte("suppleant_nom"),
      suppleant_email: texte("suppleant_email"),
      nomination_signee_le: texte("nomination_signee_le"),
      goaml_acces_le: texte("goaml_acces_le"),
      politique_version: texte("politique_version"),
      politique_approuvee_le: texte("politique_approuvee_le"),
      evaluation_risques_le: texte("evaluation_risques_le"),
      traduction_en_validee: d.traduction_en_validee === true,
      traduction_de_validee: d.traduction_de_validee === true,
      seuil_ressemblance: Number(d.seuil_ressemblance ?? 0.85),
      questionnaire_societe_relu_le: texte("questionnaire_societe_relu_le"),
      notice_relue_le: texte("notice_relue_le"),
    },
  };
}

/** Listes de sanctions ; null si la lecture echoue (alors aucune alerte « jamais telechargee », qui serait fausse). */
export async function lireListesSiPossible(svc: SupabaseClient): Promise<EtatListe[] | null> {
  const { data, error } = await svc.from("sanctions_listes").select("liste,version,telecharge_le,nb_entrees,active").order("telecharge_le", { ascending: false }).limit(20);
  if (error) {
    console.error("[conformite/listes] lecture impossible", { code: error.code });
    return null;
  }
  return ((data ?? []) as Ligne[]).map((l) => ({
    liste: l.liste === "onu" ? "onu" : "ue",
    version: (l.version as string) ?? null,
    telecharge_le: (l.telecharge_le as string) ?? null,
    nb_entrees: Number(l.nb_entrees ?? 0),
    active: l.active === true,
  }));
}

export async function lireListes(svc: SupabaseClient): Promise<EtatListe[]> {
  return (await lireListesSiPossible(svc)) ?? [];
}

/** Nombre de lignes d'une table, avec un filtre simple facultatif. */
export async function compter(svc: SupabaseClient, table: string, filtre?: { eq?: [string, string]; dans?: [string, string[]] }): Promise<{ n: number; sql: boolean }> {
  let q = svc.from(table).select("id", { count: "exact", head: true });
  if (filtre?.eq) q = q.eq(filtre.eq[0], filtre.eq[1]);
  if (filtre?.dans) q = q.in(filtre.dans[0], filtre.dans[1]);
  const { count, error } = await q;
  return { n: count ?? 0, sql: !!error && erreurSchema(error.code) };
}

export async function derniereDate(svc: SupabaseClient, table: string, col: string): Promise<string | null> {
  const { data } = await svc.from(table).select(col).order(col, { ascending: false }).limit(1);
  const l = ((data ?? []) as unknown as Ligne[])[0];
  return l && typeof l[col] === "string" ? (l[col] as string) : null;
}

// ---------------------------------------------------------------------------
// Espace conformite (dec. 2026) : lectures des actions de l'espace
// ---------------------------------------------------------------------------

/** Documents signes deposes (SQL 52). Table absente : liste vide et sql = true. */
export async function lireSignatures(svc: SupabaseClient): Promise<{ signatures: Signature[]; sql: boolean }> {
  const { data, error } = await svc.from("conformite_documents_signes").select("id,document,signe_le,signataire,version,depose_le").order("depose_le", { ascending: false }).limit(200);
  if (error) return { signatures: [], sql: erreurSchema(error.code) };
  const signatures = ((data ?? []) as Ligne[])
    .filter((l) => (DOCUMENTS_SIGNES as readonly string[]).includes(String(l.document)))
    .map((l) => ({
      id: String(l.id),
      document: l.document as Signature["document"],
      signe_le: String(l.signe_le ?? ""),
      signataire: String(l.signataire ?? ""),
      version: typeof l.version === "string" && l.version ? l.version : null,
      depose_le: String(l.depose_le ?? ""),
    }));
  return { signatures, sql: false };
}

/** Controles a cocher dans chaque dossier : nombre de dossiers ou ils manquent. */
export async function compterControlesManquants(svc: SupabaseClient): Promise<{ ppe: number; presse: number; beneficiaires: number } | null> {
  const { data, error } = await svc.from("kyc_dossiers").select("id,ppe_controle_fait,etat_c_beneficiaires,kyc_filtrages(source)").limit(5000);
  if (error || !data) return null;
  let ppe = 0;
  let presse = 0;
  let beneficiaires = 0;
  for (const d of data as unknown as Ligne[]) {
    if (d.ppe_controle_fait !== true) ppe++;
    if (!((d.kyc_filtrages as { source?: string }[] | null) ?? []).some((f) => f.source === "presse_defavorable")) presse++;
    if (d.etat_c_beneficiaires === "a_faire") beneficiaires++;
  }
  return { ppe, presse, beneficiaires };
}

/** Chiffres de l'annee, pour le modele 08 prerempli (memes calculs que l'ecran). */
export async function lireChiffresAnnee(svc: SupabaseClient, annee: number): Promise<ChiffresAnnee> {
  const { data: affairesBrutes } = await svc.from("crm_affaires").select("id,type_affaire,prix,statut,cree_le").limit(10000);
  const affaires: AffaireResume[] = ((affairesBrutes ?? []) as Ligne[]).map((a) => ({
    id: a.id as string,
    type_affaire: String(a.type_affaire),
    prix: a.prix === null || a.prix === undefined ? null : Number(a.prix),
    statut: String(a.statut),
    cree_le: String(a.cree_le ?? ""),
  }));
  const { data: partiesBrutes } = await svc.from("crm_parties").select("affaire_id,contact_id,role,crm_contacts!crm_parties_contact_id_fkey(type_contact)").limit(20000);
  const parties: PartieResume[] = ((partiesBrutes ?? []) as unknown as Ligne[]).map((p) => ({
    affaire_id: p.affaire_id as string,
    contact_id: p.contact_id as string,
    role: String(p.role),
    type_contact: (un(p.crm_contacts as Ligne | Ligne[] | null)?.type_contact as string) ?? null,
  }));
  const { data: dossiersBruts } = await svc.from("kyc_dossiers").select("mode_rencontre,crm_parties(affaire_id,contact_id)").limit(5000);
  const dossiers = ((dossiersBruts ?? []) as unknown as Ligne[]).map((d) => {
    const p = un(d.crm_parties as Ligne | Ligne[] | null);
    return { contact_id: (p?.contact_id as string) ?? null, affaire_id: (p?.affaire_id as string) ?? null, mode_rencontre: (d.mode_rencontre as string) ?? null };
  });
  const { count } = await svc
    .from("kyc_alertes")
    .select("id", { count: "exact", head: true })
    .eq("decision", "declaration_crf")
    .gte("signale_le", `${annee}-01-01`)
    .lt("signale_le", `${annee + 1}-01-01`);
  return chiffresAnnee({ annee, affaires, parties, dossiers, declarationsCrf: count ?? 0 });
}
