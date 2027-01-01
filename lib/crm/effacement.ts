// Effacement d'une personne (audit du 28 dec. 2026, defauts A6, A7, A8, A35
// et A36). Serveur seulement, TOUJOURS appele apres une garde administrateur.
//   - jamais automatique : une liste d'abord (lecture seule), puis un
//     effacement confirme pour cette liste exacte ;
//   - ligne au journal AVANT d'effacer (sans journal, rien n'est efface) ;
//   - une table en echec arrete tout et rend une erreur : jamais « reussi » a
//     moitie. Relancer finit le travail : les empreintes de la fiche ne sont
//     videes qu'apres toutes les autres tables ;
//   - operations et conformite (KYC) : gardees, avec la raison ;
//   - la table `effacements` (SQL 78b) garde des empreintes a cle et une date,
//     rien d'autre : un import ou une reprise ne ramene pas la personne. Une
//     demande recue APRES l'effacement est acceptee.
// Aucune donnee ne part vers une IA. Aucun nom dans un journal ni une erreur.
import { createHash } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { empreinteImport, sceller } from "@/lib/conformite/chiffrement";
import { BUCKET_CONFORMITE } from "@/lib/conformite/fichiers";
import { journaliser } from "@/lib/conformite/journal";
import { estRefContact, sqlAbsent } from "@/lib/crm/contacts-outils";
import { sansContactDepuis3Ans } from "@/lib/email/regles-envoi";
import {
  CHAMPS_FORMULAIRES, CHAMPS_JSON_FORMULAIRES, cleFormulaire, empreintesRecherche, scellerFormulaire, TABLES_FORMULAIRES, type TableFormulaire,
} from "@/lib/security/formulaires-crypto";
import { REF_PIEGE } from "@/lib/security/piege";

export const NOM_ANONYME = "Anonyme";

type Brut = Record<string, unknown>;
type Erreur = { code?: string; message?: string } | null;
export type Echec = { ok: false; erreur: string };
type Res<T> = { ok: true; valeur: T } | Echec;

const txt = (v: unknown): string | null => (typeof v === "string" && v !== "" ? v : null);
/** Table pas encore creee : rien a y effacer. Une COLONNE absente n'est jamais ignoree (l'effacement serait incomplet). */
const tableAbsente = (e: Erreur): boolean => !!e && (e.code === "42P01" || e.code === "PGRST205");
const echecDe = (scope: string, e: Erreur): Echec => {
  console.error(`[crm/effacement] ${scope}`, { code: e?.code });
  return { ok: false, erreur: "ecriture" };
};

// ---------------------------------------------------------------------------
// Ou se trouvent les donnees d'une personne
// ---------------------------------------------------------------------------

/** Tables rattachees a une fiche contact : ce que l'effacement y vide. */
const TABLES_FICHE: { table: string; colonne: string; vider: Brut | "supprimer" }[] = [
  { table: "crm_demandes", colonne: "contact_id", vider: { message: null, demande: null } },
  { table: "crm_historique", colonne: "contact_id", vider: { texte: null } },
  { table: "crm_controles_manuels", colonne: "contact_id", vider: { note: null } },
  { table: "crm_recherche_details", colonne: "contact_id", vider: "supprimer" },
  // Agenda (SQL 94) : lieu, note et lien vers la personne partent avec le rendez-vous.
  { table: "rendez_vous", colonne: "contact_id", vider: "supprimer" },
  // Lien signe d'un ancien e-mail : ne doit plus pouvoir ecrire sur la fiche videe.
  { table: "email_envoi_destinataires", colonne: "contact_id", vider: { jeton_empreinte: null, jeton_expire_le: null } },
];

/** Endroits du site qui peuvent nommer une personne et que l'outil ne cherche pas : cites a l'ecran (admin_effacement.a_la_main), a regarder a la main. */
const A_LA_MAIN = ["chatbot_logs", "elena_unanswered", "email_log", "email_envois", "estimation_avis", "estimation_refusals", "estimation_raisons_journal", "estimation_visite_journal", "documents", "properties_offmarket", "offmarket_audit_log", "reviews"] as const;

/** Classement de chaque table qui porte une donnee de personne (controle : scripts/test-audit-1-effacement.mts). */
export const TABLES_PERSONNES: Record<string, "effacable" | "a_garder" | "a_la_main"> = {
  ...Object.fromEntries(A_LA_MAIN.map((t) => [t, "a_la_main"] as const)),
  crm_contacts: "effacable",
  crm_fusions: "effacable",
  ...Object.fromEntries(TABLES_FICHE.map((t) => [t.table, "effacable"] as const)),
  ...Object.fromEntries(TABLES_FORMULAIRES.map((t) => [t, "effacable"] as const)),
  // Refus des e-mails : gardes, sinon on ecrirait de nouveau a la personne.
  email_preferences: "a_garder",
  email_preferences_jetons: "a_garder",
  // Copies de retour arriere des SQL 81 et 81b, retirees par Julien.
  email_preferences_sauvegarde_81: "a_garder",
  email_preferences_sauvegarde_81b: "a_garder",
  // Operations et conformite : 5 ans apres la fin de la relation.
  crm_affaires: "a_garder",
  crm_parties: "a_garder",
  crm_controles: "a_garder",
  crm_sanctions_revues: "a_garder",
  crm_validations: "a_garder",
  kyc_dossiers: "a_garder",
  kyc_beneficiaires: "a_garder",
  kyc_pieces: "a_garder",
  kyc_filtrages: "a_garder",
  kyc_alertes: "a_garder",
  vendeur_acces: "a_garder",
  vendeur_demandes: "a_garder",
  vendeur_etapes: "a_garder",
  vendeur_visites: "a_garder",
  mapa_historical_sales: "a_garder",
  conformite_documents_signes: "a_garder",
  envois_documents_client: "a_garder",
  kyc_copies_hors_ligne: "a_garder",
  registre_veille: "a_garder",
  // Preuves : journaux des acces et de securite, jamais modifiables.
  journal_acces_conformite: "a_garder",
  security_journal: "a_garder",
  admin_auth_log: "a_garder",
  bo_audit_log: "a_garder",
};

/** Ce que le site ne peut pas effacer : montre a l'ecran a chaque fois. */
export const HORS_DU_SITE = ["apimo", "messagerie", "sauvegardes", "disque_kyc"] as const;

/** Operations et conformite rattachees a une fiche : elle est gardee, avec son extrait RBE. */
const TABLES_CONFORMITE = [["crm_parties", "contact_id"], ["crm_parties", "societe_representee_id"], ["kyc_beneficiaires", "personne_id"], ["kyc_beneficiaires", "societe_id"], ["kyc_filtrages", "contact_id"], ["crm_validations", "contact_id"]] as const;

/** Colonnes techniques en clair qui designent aussi la personne (videes si elles existent). */
const TECHNIQUES = ["source_ip", "user_agent", "ip_hash", "session_id"] as const;
/** Mandat en cours ou conclu : c'est une operation, il est garde. */
const MANDAT_GARDE = new Set(["actif", "vendu", "loue"]);

/** Lecture complete par pages (une page tronquee laisserait des donnees). Table absente : vide. */
async function toutLire(svc: SupabaseClient, table: string, cols: string, cle: string, colonne: string, valeurs: readonly string[]): Promise<Res<Brut[]>> {
  const out: Brut[] = [];
  const uniques = [...new Set(valeurs)].filter(Boolean);
  for (let i = 0; i < uniques.length; i += 100) {
    for (let de = 0; ; de += 1000) {
      const { data, error } = await svc.from(table).select(cols).in(colonne, uniques.slice(i, i + 100)).order(cle, { ascending: true }).range(de, de + 999);
      if (tableAbsente(error)) return { ok: true, valeur: [] };
      if (error) {
        console.error("[crm/effacement] lecture impossible", { table, code: error.code });
        return { ok: false, erreur: "lecture_incomplete" };
      }
      const lignes = (data as unknown as Brut[] | null) ?? [];
      out.push(...lignes);
      if (lignes.length < 1000) break;
    }
  }
  return { ok: true, valeur: out };
}

// ---------------------------------------------------------------------------
// Table des effacements (SQL 78b)
// ---------------------------------------------------------------------------

/** Empreinte de la reference Apimo d'un contact. */
export const empreinteRefApimo = (ref: string) => empreinteImport(`ref:${ref.trim().toLowerCase()}`);

export type Effaces = {
  /** La personne a-t-elle ete effacee depuis cette date ? Date inconnue : oui, dans le doute. */
  bloque: (empreintes: readonly (string | null | undefined)[], recueLe: string | null | undefined) => boolean;
  /**
   * Meme regle que lignesFormulaires : l'e-mail ou la reference Apimo d'une
   * personne effacee suffit. Son telephone seul, sur une ligne qui porte un
   * AUTRE e-mail (couple), ne bloque pas : la ligne passe, et est signalee.
   */
  juger: (qui: { apimo?: string | null; email: string | null; telephones: readonly (string | null)[] }, recueLe: string | null | undefined) => "efface" | "a_verifier" | null;
};

/** Personnes effacees. Table absente ou illisible : erreur, l'appelant s'arrete (sinon il recreerait la personne). */
export async function chargerEffaces(svc: SupabaseClient): Promise<Res<Effaces>> {
  const dates = new Map<string, number>();
  for (let de = 0; ; de += 1000) {
    const { data, error } = await svc.from("effacements").select("empreinte,efface_le").order("empreinte", { ascending: true }).range(de, de + 999);
    if (error) return { ok: false, erreur: tableAbsente(error) ? "sql78b" : "lecture" };
    const lignes = (data as Brut[] | null) ?? [];
    for (const l of lignes) dates.set(String(l.empreinte), Date.parse(String(l.efface_le)));
    if (lignes.length < 1000) break;
  }
  const bloque: Effaces["bloque"] = (empreintes, recueLe) => {
    const recue = Date.parse(String(recueLe ?? ""));
    return empreintes.some((e) => {
      const efface = e ? dates.get(e) : undefined;
      return efface !== undefined && !(recue > efface);
    });
  };
  return {
    ok: true,
    valeur: {
      bloque,
      juger: (qui, recueLe) => (bloque([qui.apimo, qui.email], recueLe) ? "efface" : bloque(qui.telephones, recueLe) ? (qui.email ? "a_verifier" : "efface") : null),
    },
  };
}

async function noterEffaces(svc: SupabaseClient, empreintes: Iterable<string>, le: string): Promise<Echec | null> {
  const lignes = [...new Set(empreintes)].map((empreinte) => ({ empreinte, efface_le: le }));
  // Lecture d'essai meme sans empreinte : sans la table, un import futur ramenerait la personne.
  const essai = await svc.from("effacements").select("empreinte").limit(1);
  if (essai.error) return { ok: false, erreur: tableAbsente(essai.error) ? "sql78b" : "ecriture" };
  if (!lignes.length) return null;
  const { error } = await svc.from("effacements").upsert(lignes, { onConflict: "empreinte" });
  return error ? echecDe("effacements", error) : null;
}

// ---------------------------------------------------------------------------
// Formulaires du site, mandats, recherches
// ---------------------------------------------------------------------------

const sansCles = (v: unknown, cles: readonly string[]): unknown => {
  if (!v || typeof v !== "object" || Array.isArray(v)) return v;
  return Object.fromEntries(Object.entries(v as Brut).filter(([k]) => !cles.includes(k)));
};

/** Ligne d'un formulaire sans donnee personnelle. Seules les colonnes presentes dans la ligne lue sont touchees. */
export function videeFormulaire(table: TableFormulaire, ligne: Brut): Brut {
  const out: Brut = {};
  for (const c of [...CHAMPS_FORMULAIRES[table], ...TECHNIQUES, "empreinte_email", "empreinte_telephone"]) if (c in ligne && ligne[c] !== null) out[c] = null;
  for (const [col, cles] of Object.entries(CHAMPS_JSON_FORMULAIRES[table] ?? {})) if (ligne[col]) out[col] = sansCles(ligne[col], cles);
  // Copie de la saisie gardee par le calcul de l'estimation.
  const interne = ligne.internal_output as Brut | null | undefined;
  if (table === "estimation_requests" && interne && typeof interne === "object" && interne.inputs_snapshot) {
    out.internal_output = { ...interne, inputs_snapshot: sansCles(interne.inputs_snapshot, CHAMPS_JSON_FORMULAIRES.estimation_requests!.inputs) };
  }
  // Suivi : dates et statuts gardes, textes libres retires.
  if (Array.isArray(ligne.workflow_history)) out.workflow_history = (ligne.workflow_history as unknown[]).map((e) => sansCles(e, ["note", "reason"]));
  return out;
}

/** Vide une ligne. Colonne obligatoire de la base (NOT NULL) : « Anonyme », chiffre comme le reste. */
async function viderFormulaire(svc: SupabaseClient, table: TableFormulaire, ligne: Brut): Promise<Echec | null> {
  const cle = cleFormulaire(table);
  const patch = videeFormulaire(table, ligne);
  if (!Object.keys(patch).length) return null;
  for (let essai = 0; essai < 12; essai++) {
    const { data, error } = await svc.from(table).update(patch).eq(cle, String(ligne[cle])).select(cle);
    if (!error) return Array.isArray(data) && data.length ? null : echecDe(table, null);
    const col = error.code === "23502" ? /column "([a-z_]+)"/.exec(error.message ?? "")?.[1] : undefined;
    if (!col || patch[col] !== null || !(CHAMPS_FORMULAIRES[table] as readonly string[]).includes(col)) return echecDe(table, error);
    patch[col] = (scellerFormulaire(table, { [col]: NOM_ANONYME }) as Brut)[col];
  }
  return echecDe(table, null);
}

type LigneFormulaire = { table: TableFormulaire; id: string; decision: Decision; raison: string; ligne: Brut };

/** Demande de moins de 3 ans qui serait effacee : table et date, jamais un nom. */
export type Recente = { table: string; le: string | null };

/** Moins de 3 ans. Date absente ou illisible : recente, dans le doute (l'effacement est definitif). */
const estRecente = (le: string | null, maintenant: Date): boolean => !Number.isFinite(Date.parse(le ?? "")) || !sansContactDepuis3Ans(le, maintenant);

/** Demandes recentes parmi les lignes a effacer. property_search_private n'a que updated_at (SQL 18). */
const recentesDe = (formulaires: readonly LigneFormulaire[], maintenant: Date): Recente[] =>
  formulaires.filter((f) => f.decision === "effacable").map((f) => ({ table: f.table, le: txt(f.ligne.created_at) ?? txt(f.ligne.updated_at) })).filter((x) => estRecente(x.le, maintenant));

/**
 * Lignes des formulaires de la personne. L'e-mail suffit ; le telephone seul
 * ne suffit pas quand la ligne porte un autre e-mail (telephone partage par
 * un couple) : elle est montree « a verifier », jamais effacee.
 */
async function lignesFormulaires(svc: SupabaseClient, emails: ReadonlySet<string>, telephones: ReadonlySet<string>): Promise<Res<LigneFormulaire[]>> {
  const out: LigneFormulaire[] = [];
  for (const table of TABLES_FORMULAIRES) {
    const cle = cleFormulaire(table);
    const vues = new Set<string>();
    for (const [col, valeurs] of [["empreinte_email", emails], ["empreinte_telephone", telephones]] as const) {
      const r = await toutLire(svc, table, "*", cle, col, [...valeurs]);
      if (!r.ok) return r;
      for (const l of r.valeur) {
        const id = String(l[cle]);
        if (vues.has(id)) continue;
        vues.add(id);
        const e = txt(l.empreinte_email);
        // Meme si la fiche n'a pas d'e-mail : celui de la ligne est alors celui de quelqu'un d'autre.
        const autre = !!e && !emails.has(e);
        const garde = table === "mandats" && MANDAT_GARDE.has(String(l.status));
        out.push({ table, id, ligne: l, decision: garde ? "a_garder" : autre ? "a_verifier" : "effacable", raison: garde ? "mandat" : autre ? "autre_email" : "formulaire" });
      }
    }
  }
  return { ok: true, valeur: out };
}

// ---------------------------------------------------------------------------
// Fiches contact
// ---------------------------------------------------------------------------

/** Colonnes de la fiche a remettre a vide (seulement celles qui existent dans la base). */
const FICHE_VIDE: Brut = {
  prenom: null, telephone: null, email: null, adresse: null, date_naissance: null, lieu_naissance: null, nationalite: null, prochaine_action: null,
  adresse_rue: null, adresse_code_postal: null, adresse_ville: null, adresse_pays: null, fiche_complete: null,
  empreinte_telephone: null, empreinte_email: null, empreinte_controle: null, reference_externe: null, reference_apimo: null,
  origine_table: null, origine_id: null, vend_commune: null, vend_prix: null, prochaine_action_le: null, saluer_prenom: false, connu_personnellement: false,
  rbe_fichier_chemin: null, rbe_fichier_type: null, rbe_depose_le: null,
};

/**
 * Extraits RBE des fiches (E11) : tout le dossier contacts/<reference>/rbe/,
 * donc aussi les extraits remplaces. Seule une societe en a, ou une fiche qui
 * en cite un. Le chemin ne porte aucun nom.
 */
async function extraitsRbe(svc: SupabaseClient, fiches: readonly Brut[]): Promise<Res<{ fiche: string; chemin: string }[]>> {
  const out: { fiche: string; chemin: string }[] = [];
  for (const f of fiches) {
    if (!estRefContact(f.reference) || !(f.type_contact === "societe" || txt(f.rbe_fichier_chemin))) continue;
    const dossier = `contacts/${f.reference}/rbe`;
    for (let de = 0; ; de += 100) {
      const { data, error } = await svc.storage.from(BUCKET_CONFORMITE).list(dossier, { limit: 100, offset: de, sortBy: { column: "name", order: "asc" } });
      if (error || !data) {
        console.error("[crm/effacement] extraits illisibles");
        return { ok: false, erreur: "stockage" };
      }
      out.push(...data.map((x) => ({ fiche: String(f.id), chemin: `${dossier}/${x.name}` })));
      if (data.length < 100) break;
    }
  }
  return { ok: true, valeur: out };
}

/** Efface les extraits, puis relit : le stockage peut repondre sans erreur et ne rien effacer. */
async function effacerExtraits(svc: SupabaseClient, fiches: readonly Brut[]): Promise<Echec | null> {
  const avant = await extraitsRbe(svc, fiches);
  if (!avant.ok) return avant;
  if (!avant.valeur.length) return null;
  for (let i = 0; i < avant.valeur.length; i += 100) await svc.storage.from(BUCKET_CONFORMITE).remove(avant.valeur.slice(i, i + 100).map((x) => x.chemin));
  const apres = await extraitsRbe(svc, fiches);
  if (!apres.ok) return apres;
  if (!apres.valeur.length) return null;
  console.error("[crm/effacement] extraits non effaces", { n: apres.valeur.length });
  return { ok: false, erreur: "stockage" };
}

/** Fiches et toutes les fiches qu'elles ont absorbees (jusqu'au bout de la chaine). */
async function avecAbsorbees(svc: SupabaseClient, fiches: Brut[]): Promise<Res<Brut[]>> {
  const out = new Map(fiches.map((f) => [String(f.id), f]));
  let suite = [...out.keys()];
  while (suite.length) {
    const r = await toutLire(svc, "crm_contacts", "*", "id", "fusionne_dans", suite);
    if (!r.ok) return r;
    suite = r.valeur.map((f) => String(f.id)).filter((id) => !out.has(id));
    for (const f of r.valeur) out.set(String(f.id), f);
  }
  return { ok: true, valeur: [...out.values()] };
}

function empreintesDe(fiches: readonly Brut[]): { emails: Set<string>; telephones: Set<string>; apimo: Set<string> } {
  const prend = (col: string) => new Set(fiches.map((f) => txt(f[col])).filter((x): x is string => !!x));
  return { emails: prend("empreinte_email"), telephones: prend("empreinte_telephone"), apimo: new Set([...prend("reference_apimo")].map(empreinteRefApimo)) };
}

/**
 * Efface des fiches (avec leurs fiches absorbees) et les lignes de
 * formulaires donnees. Ordre : effacements, formulaires, extraits RBE, tables
 * liees, fiches, et la date d'anonymisation en DERNIER.
 */
async function effacerTout(svc: SupabaseClient, qui: string, fiches: Brut[], formulaires: LigneFormulaire[], empreintes: Iterable<string>, maintenant: Date): Promise<Echec | null> {
  const le = maintenant.toISOString();
  const note = await noterEffaces(svc, empreintes, le);
  if (note) return note;
  for (const f of formulaires) {
    const e = await viderFormulaire(svc, f.table, f.ligne);
    if (e) return e;
  }
  const ids = fiches.map((f) => String(f.id));
  if (!ids.length) return null;
  const extraits = await effacerExtraits(svc, fiches);
  if (extraits) return extraits;
  for (const { table, colonne, vider } of TABLES_FICHE) {
    const { error } = vider === "supprimer" ? await svc.from(table).delete().in(colonne, ids) : await svc.from(table).update(vider).in(colonne, ids);
    if (error && !tableAbsente(error)) return echecDe(table, error);
  }
  // Copies d'avant une fusion : videes, et la fusion ne s'annule plus (elle remettrait les anciennes valeurs).
  for (const col of ["garde_id", "absorbe_id"]) {
    const { error } = await svc.from("crm_fusions").update({ avant_garde: {}, avant_absorbe: {}, annulable_jusqu: le }).in(col, ids);
    if (error && !tableAbsente(error)) return echecDe("crm_fusions", error);
  }
  let nom: Brut;
  try {
    nom = sceller("crm_contacts", { nom: NOM_ANONYME });
  } catch {
    return { ok: false, erreur: "cle" };
  }
  for (const f of fiches) {
    const vide = Object.fromEntries(Object.entries(FICHE_VIDE).filter(([k]) => k in f));
    const { data, error } = await svc.from("crm_contacts").update({ ...nom, ...vide }).eq("id", String(f.id)).select("id");
    if (error || !data?.length) return echecDe("crm_contacts", error);
  }
  const { data, error } = await svc.from("crm_contacts").update({ anonymise_le: le, anonymise_par: qui.slice(0, 200) || "inconnu" }).in("id", ids).select("id");
  if (error || (data ?? []).length !== ids.length) return echecDe("crm_contacts", error);
  return null;
}

/**
 * Anonymisation d'une fiche (lib/crm/anonymiser.ts, qui a deja verifie la
 * confirmation et les 3 ans) : la fiche, ses fiches absorbees, ses textes et
 * les formulaires de la meme personne. gardes : lignes laissees (mandat).
 * Une demande de moins de 3 ans, pas encore reprise dans la fiche : la
 * personne n'est pas « sans contact », rien n'est efface. Quelqu'un qui
 * DEMANDE son effacement passe par effacerPersonne, qui montre la demande.
 */
export async function effacerFiche(svc: SupabaseClient, qui: string, contact: { id: string; reference: string }, detail: string, maintenant: Date): Promise<{ ok: true; gardes: number } | Echec> {
  const f = await toutLire(svc, "crm_contacts", "*", "id", "id", [contact.id]);
  if (!f.ok) return f;
  if (!f.valeur.length) return { ok: false, erreur: "introuvable" };
  const fiches = await avecAbsorbees(svc, f.valeur);
  if (!fiches.ok) return fiches;
  const e = empreintesDe(fiches.valeur);
  const forms = await lignesFormulaires(svc, e.emails, e.telephones);
  if (!forms.ok) return forms;
  if (recentesDe(forms.valeur, maintenant).length) return { ok: false, erreur: "demande_recente" };
  // Extrait RBE d'une fiche liee a la conformite : jamais efface (la duree de garde est a decider par Julien).
  const extraits = await extraitsRbe(svc, fiches.valeur);
  if (!extraits.ok) return extraits;
  if (extraits.valeur.length) {
    const ids = fiches.valeur.map((x) => String(x.id));
    for (const [table, col] of TABLES_CONFORMITE) {
      const r = await toutLire(svc, table, `id,${col}`, "id", col, ids);
      if (!r.ok) return r;
      if (r.valeur.length) return { ok: false, erreur: "conformite" };
    }
  }
  if (!(await journaliser(svc, { qui, objet: "contact", action: "anonymisation", cible_id: contact.id,cible_reference: contact.reference, detail }))) return { ok: false, erreur: "journal" };
  const echec = await effacerTout(svc, qui, fiches.valeur, forms.valeur.filter((l) => l.decision === "effacable"), [...e.emails, ...e.telephones, ...e.apimo], maintenant);
  if (echec) return echec;
  return { ok: true, gardes: forms.valeur.filter((l) => l.decision !== "effacable").length };
}

// ---------------------------------------------------------------------------
// Une personne, partout (A36) : liste, puis effacement confirme
// ---------------------------------------------------------------------------

export type Decision = "effacable" | "a_garder" | "a_verifier";
/** Une ligne de la liste : table, reference ou identifiant, nombre. Jamais un nom. */
export type LignePersonne = { table: string; id: string; reference: string | null; nombre: number; decision: Decision; raison: string };
export type ListePersonne = { lignes: LignePersonne[]; /** Demandes de moins de 3 ans qui seraient effacees : montrees, et a confirmer en plus. */ recentes: Recente[]; hors_du_site: readonly (typeof HORS_DU_SITE)[number][]; signature: string };

type Recherche = { liste: ListePersonne; fiches: Brut[]; formulaires: LigneFormulaire[]; empreintes: string[] };

async function chercherPersonne(svc: SupabaseClient, saisie: unknown, maintenant: Date): Promise<Res<Recherche>> {
  const texte = typeof saisie === "string" ? saisie.trim().slice(0, 254) : "";
  const s = empreintesRecherche(texte);
  if (!s.email && !s.telephone) return { ok: false, erreur: "saisie" };
  const trouvees = new Map<string, Brut>();
  for (const [col, v] of [["empreinte_email", s.email], ["empreinte_telephone", s.telephone]] as const) {
    if (!v) continue;
    const r = await toutLire(svc, "crm_contacts", "*", "id", col, [v]);
    if (!r.ok) return r;
    for (const f of r.valeur) if (f.reference !== REF_PIEGE) trouvees.set(String(f.id), f);
  }
  // Une fiche absorbee trouvee : la fiche gardee est la meme personne.
  let parents = [...trouvees.values()].map((f) => txt(f.fusionne_dans)).filter((x): x is string => !!x && !trouvees.has(x));
  while (parents.length) {
    const r = await toutLire(svc, "crm_contacts", "*", "id", "id", parents);
    if (!r.ok) return r;
    for (const f of r.valeur) trouvees.set(String(f.id), f);
    parents = r.valeur.map((f) => txt(f.fusionne_dans)).filter((x): x is string => !!x && !trouvees.has(x));
  }
  const toutes = await avecAbsorbees(svc, [...trouvees.values()]);
  if (!toutes.ok) return toutes;
  const ids = toutes.valeur.map((f) => String(f.id));

  // Operations et conformite : ces fiches sont gardees, avec leurs dossiers.
  const lignes: LignePersonne[] = [];
  const tenues = new Set<string>();
  const parties = new Set<string>();
  const affaires = new Set<string>();
  for (const [table, col] of TABLES_CONFORMITE) {
    const r = await toutLire(svc, table, "*", "id", col, ids);
    if (!r.ok) return r;
    for (const l of r.valeur) {
      tenues.add(String(l[col]));
      if (table === "crm_parties") {
        parties.add(String(l.id));
        affaires.add(String(l.affaire_id));
      } else if (!lignes.some((x) => x.table === table && x.id === String(l.id))) lignes.push({ table, id: String(l.id), reference: null, nombre: 1, decision: "a_garder", raison: "conformite" });
    }
  }
  for (const [table, col, valeurs] of [["crm_affaires", "id", affaires], ["kyc_dossiers", "partie_id", parties]] as const) {
    const r = await toutLire(svc, table, `id,reference,${col}`, "id", col, [...valeurs]);
    if (!r.ok) return r;
    for (const l of r.valeur) lignes.push({ table, id: String(l.id), reference: txt(l.reference), nombre: 1, decision: "a_garder", raison: "conformite" });
  }
  // Une fiche et celles qu'elle a absorbees forment un tout : une seule tenue les garde toutes.
  const racine = (f: Brut): string => {
    let x: Brut | undefined = f;
    for (let i = 0; i < 50 && x && txt(x.fusionne_dans); i++) x = toutes.valeur.find((y) => String(y.id) === String(x!.fusionne_dans)) ?? undefined;
    return String((x ?? f).id);
  };
  const racinesTenues = new Set(toutes.valeur.filter((f) => tenues.has(String(f.id))).map(racine));
  const libres = toutes.valeur.filter((f) => !racinesTenues.has(racine(f)));
  for (const f of toutes.valeur) {
    const garde = racinesTenues.has(racine(f));
    if (!garde && txt(f.anonymise_le)) continue;
    lignes.push({ table: "crm_contacts", id: String(f.id), reference: txt(f.reference), nombre: 1, decision: garde ? "a_garder" : "effacable", raison: garde ? "conformite" : "fiche" });
  }
  const extraits = await extraitsRbe(svc, toutes.valeur.filter((f) => racinesTenues.has(racine(f)) || !txt(f.anonymise_le)));
  if (!extraits.ok) return extraits;
  for (const f of toutes.valeur) {
    const nombre = extraits.valeur.filter((x) => x.fiche === String(f.id)).length;
    const garde = racinesTenues.has(racine(f));
    if (nombre) lignes.push({ table: "extrait_rbe", id: String(f.id), reference: txt(f.reference), nombre, decision: garde ? "a_garder" : "effacable", raison: garde ? "conformite" : "fiche" });
  }
  const idsLibres = libres.map((f) => String(f.id));
  const recentes: Recente[] = [];
  for (const [table, col] of [...TABLES_FICHE.map((t) => [t.table, t.colonne] as const), ["crm_fusions", "garde_id"] as const]) {
    const r = await toutLire(svc, table, table === "crm_demandes" ? `${col},recue_le` : col, col, col, idsLibres);
    if (!r.ok) return r;
    if (table === "crm_demandes") recentes.push(...r.valeur.map((l) => ({ table, le: txt(l.recue_le) })).filter((x) => estRecente(x.le, maintenant)));
    const parFiche = new Map<string, number>();
    for (const l of r.valeur) parFiche.set(String(l[col]), (parFiche.get(String(l[col])) ?? 0) + 1);
    for (const [id, nombre] of parFiche) lignes.push({ table, id, reference: txt(libres.find((f) => String(f.id) === id)?.reference), nombre, decision: "effacable", raison: "fiche" });
  }

  const e = empreintesDe(toutes.valeur);
  if (s.email) e.emails.add(s.email);
  if (s.telephone) e.telephones.add(s.telephone);
  const forms = await lignesFormulaires(svc, e.emails, e.telephones);
  if (!forms.ok) return forms;
  for (const f of forms.valeur) lignes.push({ table: f.table, id: f.id, reference: null, nombre: 1, decision: f.decision, raison: f.raison });
  recentes.push(...recentesDe(forms.valeur, maintenant));

  // Refus des e-mails : garde. Adresse en clair, ou par son empreinte (SQL 81 ; colonne absente avant lui).
  if (s.email) {
    let nombre = 0;
    for (const [col, v] of [["email", texte.toLowerCase()], ["email_empreinte", s.email]] as const) {
      const { data, error } = await svc.from("email_preferences").select(col).eq(col, v).limit(10);
      if (error && !sqlAbsent(error)) {
        console.error("[crm/effacement] lecture impossible", { table: "email_preferences", code: error.code });
        return { ok: false, erreur: "lecture_incomplete" };
      }
      nombre = Math.max(nombre, (data ?? []).length);
    }
    if (nombre) lignes.push({ table: "email_preferences", id: "adresse", reference: null, nombre, decision: "a_garder", raison: "refus" });
  }
  lignes.sort((a, b) => `${a.table}|${a.id}`.localeCompare(`${b.table}|${b.id}`));
  const signature = createHash("sha256").update(JSON.stringify([s, lignes])).digest("hex");
  return {
    ok: true,
    valeur: {
      liste: { lignes, recentes, hors_du_site: HORS_DU_SITE, signature },
      fiches: libres.filter((f) => !txt(f.anonymise_le)),
      formulaires: forms.valeur.filter((f) => f.decision === "effacable"),
      empreintes: [...e.emails, ...e.telephones, ...empreintesDe(libres).apimo],
    },
  };
}

/** Premiere etape, lecture seule : ou sont les donnees de cette personne, et ce qui peut etre efface. */
export async function listerPersonne(svc: SupabaseClient, qui: string, saisie: unknown, maintenant = new Date()): Promise<Res<ListePersonne>> {
  const r = await chercherPersonne(svc, saisie, maintenant);
  if (!r.ok) return r;
  if (!(await journaliser(svc, { qui, objet: "contact", action: "ouverture", detail: `recherche_effacement lignes:${r.valeur.liste.lignes.length}` }))) return { ok: false, erreur: "journal" };
  return { ok: true, valeur: r.valeur.liste };
}

/**
 * Deuxieme etape, confirmee : la signature est celle de la liste montree. Si
 * une ligne a change depuis, rien n'est efface et la liste est a revoir. Une
 * personne a droit a son effacement meme avec une demande recente : elle est
 * montree, et recentesVues (true) dit que l'administrateur l'a confirmee.
 */
export async function effacerPersonne(svc: SupabaseClient, qui: string, saisie: unknown, signature: unknown, maintenant = new Date(), recentesVues: unknown = false): Promise<Res<{ effacees: number; gardees: number }>> {
  const r = await chercherPersonne(svc, saisie, maintenant);
  if (!r.ok) return r;
  const { liste, fiches, formulaires, empreintes } = r.valeur;
  if (typeof signature !== "string" || signature !== liste.signature) return { ok: false, erreur: "liste_changee" };
  const effacees = fiches.length + formulaires.length;
  if (!effacees) return { ok: false, erreur: "rien_a_effacer" };
  if (liste.recentes.length && recentesVues !== true) return { ok: false, erreur: "demande_recente" };
  const seule = fiches.length === 1 ? fiches[0] : null;
  if (!(await journaliser(svc, { qui, objet: "contact", action: "anonymisation", cible_id: seule ? String(seule.id) : null, cible_reference: seule ? txt(seule.reference) : null, detail: `demande_effacement fiches:${fiches.length} formulaires:${formulaires.length}` }))) return { ok: false, erreur: "journal" };
  const echec = await effacerTout(svc, qui, fiches, formulaires, empreintes, maintenant);
  if (echec) return echec;
  return { ok: true, valeur: { effacees, gardees: liste.lignes.filter((l) => l.decision !== "effacable").length } };
}

// ---------------------------------------------------------------------------
// Une estimation deja supprimee (A35)
// ---------------------------------------------------------------------------

/**
 * Retire les donnees personnelles d'une estimation deja supprimee (statut
 * « deleted »), sur confirmation de son identifiant. Le calcul, le bien (sans
 * son adresse exacte) et les dates restent pour les statistiques.
 */
export async function effacerEstimation(svc: SupabaseClient, qui: string, id: string, confirmee: unknown): Promise<{ ok: true } | Echec> {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(id))) return { ok: false, erreur: "saisie" };
  if (confirmee !== id) return { ok: false, erreur: "confirmation" };
  const r = await toutLire(svc, "estimation_requests", "*", "id", "id", [id]);
  if (!r.ok) return r;
  const ligne = r.valeur[0];
  if (!ligne) return { ok: false, erreur: "introuvable" };
  if (ligne.status !== "deleted") return { ok: false, erreur: "pas_supprimee" };
  if (!(await journaliser(svc, { qui, objet: "contact", action: "anonymisation", cible_id: id, detail: "estimation_supprimee" }))) return { ok: false, erreur: "journal" };
  return (await viderFormulaire(svc, "estimation_requests", ligne)) ?? { ok: true };
}
