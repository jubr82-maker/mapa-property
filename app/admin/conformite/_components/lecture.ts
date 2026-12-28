// Chantier 2B (dec. 2026) : petites lectures partagees par les pages de
// l'espace conformite. Serveur seulement ; chaque fonction recoit le client
// de service cree par la page APRES sa garde admin (jamais cree ici).
// Audit du 28 dec. 2026 (IA18) : une lecture en echec rend null ou
// illisible = true, jamais « 0 », « aucun » ou « pret ».
import type { SupabaseClient } from "@supabase/supabase-js";
import { chiffresAnnee, erreurSchema, type AffaireResume, type ChiffresAnnee, type EtatListe, type PartieResume, type ReglagesConformite } from "@/lib/conformite/ecrans/espace";
import { DOCUMENTS_SIGNES, type Signature } from "@/lib/conformite/ecrans/signatures";

type Ligne = Record<string, unknown>;

export const un = <T>(x: T | T[] | null | undefined): T | null => (Array.isArray(x) ? (x[0] ?? null) : (x ?? null));

const PAGE = 1000;

/**
 * Toutes les lignes d'une table, par pages de 1 000 (la base n'en rend jamais
 * plus par lecture). Une page en echec : lignes = null, jamais une liste coupee.
 */
export async function lireTout(svc: SupabaseClient, table: string, colonnes: string, filtre?: { dans?: [string, string[]] }): Promise<{ lignes: Ligne[] | null; sql: boolean }> {
  const lignes: Ligne[] = [];
  for (let de = 0; ; de += PAGE) {
    let q = svc.from(table).select(colonnes);
    if (filtre?.dans) q = q.in(filtre.dans[0], filtre.dans[1]);
    const { data, error } = await q.order("id").range(de, de + PAGE - 1);
    if (error || !data) {
      console.error("[conformite/espace] lecture impossible", { table, code: error?.code });
      return { lignes: null, sql: erreurSchema(error?.code) };
    }
    lignes.push(...(data as unknown as Ligne[]));
    if (data.length < PAGE) return { lignes, sql: false };
  }
}

/** illisible : la lecture a echoue (a ne pas confondre avec des reglages absents). */
export async function lireReglages(svc: SupabaseClient): Promise<{ reglages: ReglagesConformite | null; sql: boolean; illisible: boolean }> {
  const { data, error } = await svc.from("conformite_reglages").select("*").eq("id", 1).maybeSingle();
  if (error) return { reglages: null, sql: erreurSchema(error.code), illisible: true };
  if (!data) return { reglages: null, sql: false, illisible: false };
  const d = data as Ligne;
  const texte = (k: string) => (typeof d[k] === "string" && d[k] !== "" ? (d[k] as string) : null);
  return {
    sql: false,
    illisible: false,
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

/** Nombre de lignes d'une table, avec un filtre simple facultatif ; null si la lecture echoue. */
export async function compter(svc: SupabaseClient, table: string, filtre?: { eq?: [string, string]; dans?: [string, string[]] }): Promise<number | null> {
  let q = svc.from(table).select("id", { count: "exact", head: true });
  if (filtre?.eq) q = q.eq(filtre.eq[0], filtre.eq[1]);
  if (filtre?.dans) q = q.in(filtre.dans[0], filtre.dans[1]);
  const { count, error } = await q;
  return error || typeof count !== "number" ? null : count;
}

export async function derniereDate(svc: SupabaseClient, table: string, col: string): Promise<{ date: string | null; illisible: boolean }> {
  const { data, error } = await svc.from(table).select(col).order(col, { ascending: false }).limit(1);
  if (error) return { date: null, illisible: true };
  const l = ((data ?? []) as unknown as Ligne[])[0];
  return { date: l && typeof l[col] === "string" ? (l[col] as string) : null, illisible: false };
}

// ---------------------------------------------------------------------------
// Espace conformite (dec. 2026) : lectures des actions de l'espace
// ---------------------------------------------------------------------------

/** Documents signes deposes (SQL 52). Table absente : liste vide et sql = true. */
export async function lireSignatures(svc: SupabaseClient): Promise<{ signatures: Signature[]; sql: boolean; illisible: boolean }> {
  const { data, error } = await svc.from("conformite_documents_signes").select("id,document,signe_le,signataire,version,depose_le").order("depose_le", { ascending: false }).limit(200);
  if (error) return { signatures: [], sql: erreurSchema(error.code), illisible: true };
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
  return { signatures, sql: false, illisible: false };
}

/** Controles a cocher dans chaque dossier : nombre de dossiers ou ils manquent (null : lecture impossible). */
export async function compterControlesManquants(svc: SupabaseClient): Promise<{ ppe: number; presse: number; beneficiaires: number } | null> {
  const { lignes } = await lireTout(svc, "kyc_dossiers", "id,ppe_controle_fait,etat_c_beneficiaires,kyc_filtrages(source)");
  if (!lignes) return null;
  let ppe = 0;
  let presse = 0;
  let beneficiaires = 0;
  for (const d of lignes) {
    if (d.ppe_controle_fait !== true) ppe++;
    if (!((d.kyc_filtrages as { source?: string }[] | null) ?? []).some((f) => f.source === "presse_defavorable")) presse++;
    if (d.etat_c_beneficiaires === "a_faire") beneficiaires++;
  }
  return { ppe, presse, beneficiaires };
}

/** Affaires resumees ; null si la lecture echoue. */
export async function lireAffaires(svc: SupabaseClient): Promise<AffaireResume[] | null> {
  const { lignes } = await lireTout(svc, "crm_affaires", "id,type_affaire,prix,statut,cree_le");
  return (
    lignes?.map((a) => ({
      id: a.id as string,
      type_affaire: String(a.type_affaire),
      prix: a.prix === null || a.prix === undefined ? null : Number(a.prix),
      statut: String(a.statut),
      cree_le: String(a.cree_le ?? ""),
    })) ?? null
  );
}

/** Parties resumees, avec la societe representee ; null si la lecture echoue. */
export async function lireParties(svc: SupabaseClient): Promise<(PartieResume & { societe: string | null })[] | null> {
  const { lignes } = await lireTout(svc, "crm_parties", "id,affaire_id,contact_id,role,societe_representee_id,crm_contacts!crm_parties_contact_id_fkey(type_contact)");
  return (
    lignes?.map((p) => ({
      affaire_id: p.affaire_id as string,
      contact_id: p.contact_id as string,
      role: String(p.role),
      type_contact: (un(p.crm_contacts as Ligne | Ligne[] | null)?.type_contact as string) ?? null,
      societe: (p.societe_representee_id as string) ?? null,
    })) ?? null
  );
}

/** Declarations a la CRF de l'annee ; null si la lecture echoue. */
export async function compterDeclarations(svc: SupabaseClient, annee: number): Promise<number | null> {
  const { count, error } = await svc
    .from("kyc_alertes")
    .select("id", { count: "exact", head: true })
    .eq("decision", "declaration_crf")
    .gte("signale_le", `${annee}-01-01`)
    .lt("signale_le", `${annee + 1}-01-01`);
  return error || typeof count !== "number" ? null : count;
}

/** Chiffres de l'annee, pour le modele 08 prerempli (memes calculs que l'ecran) ; null si une lecture echoue. */
export async function lireChiffresAnnee(svc: SupabaseClient, annee: number): Promise<ChiffresAnnee | null> {
  const affaires = await lireAffaires(svc);
  const parties = await lireParties(svc);
  const { lignes } = await lireTout(svc, "kyc_dossiers", "id,mode_rencontre,crm_parties(affaire_id,contact_id)");
  const declarationsCrf = await compterDeclarations(svc, annee);
  if (!affaires || !parties || !lignes || declarationsCrf === null) return null;
  const dossiers = lignes.map((d) => {
    const p = un(d.crm_parties as Ligne | Ligne[] | null);
    return { contact_id: (p?.contact_id as string) ?? null, affaire_id: (p?.affaire_id as string) ?? null, mode_rencontre: (d.mode_rencontre as string) ?? null };
  });
  return chiffresAnnee({ annee, affaires, parties, dossiers, declarationsCrf });
}
