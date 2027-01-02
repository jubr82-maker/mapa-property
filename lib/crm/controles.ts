// Contact complet (dec. 2026) : controles d'un contact, cote serveur, SANS
// aucune connexion exterieure (copie locale des listes de sanctions, listes
// de pays dans le code). TOUJOURS appele apres une garde administrateur
// (ou par la tache du matin, avec son secret).
//   - noms dechiffres en memoire seulement, compares sur le serveur ;
//   - journaux : references et codes, jamais un nom ;
//   - resultat enregistre (crm_controles), dernier etat sur la fiche ;
//   - validation du client retiree des que les controles ne sont plus au
//     vert, ou qu'un champ utile change.
// Les regles elles-memes sont dans controles-regles.ts (pures, testees).
import { createHash } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { empreinteControle, ouvrir, sceller } from "@/lib/conformite/chiffrement";
import { journaliser } from "@/lib/conformite/journal";
import type { ListeSanctions } from "@/lib/conformite/listes";
import { rechercherNom, SEUIL_PAR_DEFAUT } from "@/lib/conformite/sanctions/recherche";
import type { EntreeSanctions } from "@/lib/conformite/sanctions/types";
import { estRefContact, sqlAbsent } from "@/lib/crm/contacts-outils";
import { lireContactOuPanne, lireContactParReference, type ContactLu } from "@/lib/crm/contacts";
import {
  classerCorrespondance, controleAncien, lignePaysRisque, lignePersonnesLiees, lignePiece, lignePpe, lignePresse, ligneFiche, ligneFonds, lienArticleValide, composerNotePresse,
  ligneRbe, ligneSanctions, ligneSanctionsLu, MOTIFS_PAS_LUI, pireEtat, trierLignes, validationPossible,
  type EtatLigne, type EtatSanctions, type LigneControle, type MotifPasLui, type ResultatPresse,
} from "@/lib/crm/controles-regles";
import { champsManquants, dans, doitJustifierFonds, nomsAFiltrer, PERSONNES_MAPA, valeursUtiles, type EtatFiche, type PersonneMapa } from "@/lib/crm/fiche";
import { ErreurPage } from "@/lib/admin/erreur-page";
import { luxembourgIsoDate } from "@/lib/datetime";

type Brut = Record<string, unknown>;
export type Declencheur = "bouton" | "modification" | "avant_acte" | "nouvelle_liste";
export type Resultat<T> = { ok: true; valeur: T } | { ok: false; erreur: string };

const txt = (v: unknown): string | null => (typeof v === "string" && v !== "" ? v : null);

// ---------------------------------------------------------------------------
// Copie locale des listes (une version active par liste, en memoire)
// ---------------------------------------------------------------------------

type EntreeChargee = Pick<EntreeSanctions, "identifiant_source" | "nom_principal" | "noms_normalises" | "dates_naissance" | "nationalites" | "type_entree">;
const cache = new Map<ListeSanctions, { id: string; version: string; entrees: EntreeChargee[] }>();

/** Panne de lecture : jamais confondue avec une liste absente ni avec « rien » (audit, 28 dec. 2026). */
export class ErreurLecture extends ErreurPage {
  constructor(quoi: string) {
    super("lecture", quoi);
  }
}

async function listeActive(svc: SupabaseClient, liste: ListeSanctions) {
  const { data: l, error: eL } = await svc.from("sanctions_listes").select("id,version").eq("liste", liste).eq("active", true).maybeSingle();
  if (eL && !sqlAbsent(eL)) throw new ErreurLecture("sanctions_listes");
  if (!l) return null;
  const enCache = cache.get(liste);
  if (enCache && enCache.id === (l as Brut).id) return enCache;
  const entrees: EntreeChargee[] = [];
  for (let de = 0; ; de += 1000) {
    const { data, error } = await svc
      .from("sanctions_entrees")
      .select("identifiant_source,nom_principal,noms_normalises,dates_naissance,nationalites,type_entree")
      .eq("liste_id", (l as Brut).id as string)
      .order("id")
      .range(de, de + 999);
    if (error) throw new ErreurLecture("sanctions_entrees");
    entrees.push(...((data ?? []) as EntreeChargee[]));
    if (!data || data.length < 1000) break;
  }
  const v = { id: String((l as Brut).id), version: String((l as Brut).version), entrees };
  cache.set(liste, v);
  return v;
}

/** Fiche publique d'une entree (affichee a cote de celle du client). */
export type FicheEntree = {
  liste: ListeSanctions;
  identifiant: string;
  version: string;
  nom_principal: string;
  noms: string[];
  dates_naissance: string[];
  lieux_naissance: string[];
  nationalites: string[];
  pieces: string[];
  programme: string | null;
  motifs: string | null;
};

export async function chargerFichesEntrees(svc: SupabaseClient, demandes: { liste: ListeSanctions; identifiant: string }[]): Promise<FicheEntree[]> {
  const out: FicheEntree[] = [];
  for (const liste of ["ue", "onu"] as const) {
    const ids = [...new Set(demandes.filter((d) => d.liste === liste).map((d) => d.identifiant))].slice(0, 20);
    if (!ids.length) continue;
    // Affichage seulement : une panne laisse la fiche sans le detail de l'entree (« entree absente »).
    const l = await listeActive(svc, liste).catch(() => null);
    if (!l) continue;
    let r:{ data: unknown; error: { code?: string } | null } = await svc.from("sanctions_entrees").select("identifiant_source,nom_principal,noms,dates_naissance,lieux_naissance,nationalites,pieces,programme,motifs").eq("liste_id", l.id).in("identifiant_source", ids);
    if (r.error && sqlAbsent(r.error)) r = await svc.from("sanctions_entrees").select("identifiant_source,nom_principal,dates_naissance,nationalites,programme").eq("liste_id", l.id).in("identifiant_source", ids);
    for (const e of ((r.data as Brut[] | null) ?? [])) {
      const tab = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);
      out.push({
        liste,
        identifiant: String(e.identifiant_source),
        version: l.version,
        nom_principal: String(e.nom_principal ?? ""),
        noms: tab(e.noms),
        dates_naissance: tab(e.dates_naissance),
        lieux_naissance: tab(e.lieux_naissance),
        nationalites: tab(e.nationalites),
        pieces: tab(e.pieces),
        programme: txt(e.programme),
        motifs: txt(e.motifs),
      });
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// Donnees utiles d'un contact
// ---------------------------------------------------------------------------

export function etatFiche(c: ContactLu): EtatFiche {
  return { type_contact: c.type_contact, roles: c.roles, nom: c.nom, prenom: c.prenom, telephone: c.telephone, email: c.email, adresse: c.adresse4, fiche: c.fiche };
}

/** Empreinte des champs utiles (h1:) : change des qu'un champ utile change. */
export function empreinteDe(c: ContactLu): string {
  return empreinteControle(valeursUtiles(etatFiche(c)));
}

export type Manuel = { controle: "presse" | "vigilance_pays" | "vigilance_ppe" | "rbe_comparaison"; resultat: string; note: string | null; le: string; par: string; a_jour: boolean };

async function chargerManuels(svc: SupabaseClient, contactId: string, empreinte: string): Promise<Manuel[]> {
  const { data, error } = await svc.from("crm_controles_manuels").select("controle,resultat,note,le,par,empreinte").eq("contact_id", contactId).limit(10);
  if (error && !sqlAbsent(error)) throw new ErreurLecture("crm_controles_manuels");
  if (!data) return [];
  return (data as Brut[]).map((r) => {
    const o = ouvrir("crm_controles_manuels", r) as Brut;
    return { controle: o.controle as Manuel["controle"], resultat: String(o.resultat), note: txt(o.note), le: String(o.le ?? ""), par: String(o.par ?? ""), a_jour: o.empreinte === empreinte };
  });
}

/**
 * Reponse PPE, fiche et dossiers KYC du contact reunis : la plus prudente
 * l'emporte, un « oui » d'un seul cote compte (I158, comme kyc4.ts).
 */
async function reponsePpe(svc: SupabaseClient, c: ContactLu): Promise<string | null> {
  const { data: parts, error: eP } = await svc.from("crm_parties").select("id").eq("contact_id", c.id).limit(200);
  if (eP && !sqlAbsent(eP)) throw new ErreurLecture("crm_parties");
  const ids = ((parts as Brut[] | null) ?? []).map((p) => String(p.id));
  if (!ids.length) return c.fiche.ppe_reponse ?? null;
  const { data, error } = await svc.from("kyc_dossiers").select("ppe_reponse").in("partie_id", ids);
  if (error && !sqlAbsent(error)) throw new ErreurLecture("kyc_dossiers");
  const reponses = [c.fiche.ppe_reponse, ...((data as Brut[] | null) ?? []).map((d) => txt(d.ppe_reponse))].filter((x): x is string => !!x && x !== "sans_reponse");
  return reponses.find((x) => x.startsWith("oui_")) ?? reponses[0] ?? c.fiche.ppe_reponse ?? null;
}

// ---------------------------------------------------------------------------
// Sanctions d'un contact
// ---------------------------------------------------------------------------

type Revue = { liste: string; identifiant_source: string; decision: string; automatique: boolean; empreinte_entree: string | null };

/** Empreinte des donnees publiques d'une entree : si elle change, « Ce n'est pas lui » est rouvert. */
export function empreinteEntree(e: Pick<EntreeChargee, "noms_normalises" | "dates_naissance" | "nationalites">): string {
  const tri = (v: readonly string[] | null | undefined) => [...(v ?? [])].sort();
  return createHash("sha256").update(JSON.stringify([tri(e.noms_normalises), tri(e.dates_naissance), tri(e.nationalites)])).digest("hex");
}

/**
 * MOTEUR UNIQUE du filtrage sanctions (Documents exacts, dec. 2026) : utilise
 * par « Lancer les controles » de la fiche contact ET par « Lancer le
 * filtrage » du dossier de conformite (lib/conformite/ecrans/dossier.ts).
 * Score propre aux sanctions (rechercherNom, scoreSanction), personne contre
 * personne et societe contre entite, homonymes classes automatiquement
 * quand la date de naissance ou la nationalite differe (motif enregistre
 * dans crm_sanctions_revues), « Ce n'est pas lui » et « C'est lui » repris.
 */
export async function sanctionsDe(
  svc: SupabaseClient,
  c: ContactLu,
  qui: string,
  maintenant: Date,
): Promise<{ ue: EtatSanctions; onu: EtatSanctions; versions: Record<string, string>; listes: Partial<Record<ListeSanctions, { id: string; version: string }>> }> {
  const { data: reglages, error: eReg } = await svc.from("conformite_reglages").select("seuil_ressemblance").eq("id", 1).maybeSingle();
  if (eReg && !sqlAbsent(eReg)) throw new ErreurLecture("conformite_reglages");
  const seuil = (reglages as Brut | null)?.seuil_ressemblance ? Number((reglages as Brut).seuil_ressemblance) : SEUIL_PAR_DEFAUT;
  const noms = nomsAFiltrer({ type_contact: c.type_contact, nom: c.nom, prenom: c.prenom, fiche: c.fiche });
  const { data: rv, error: eRv } = await svc.from("crm_sanctions_revues").select("liste,identifiant_source,decision,automatique,empreinte_entree").eq("contact_id", c.id).limit(500);
  if (eRv && !sqlAbsent(eRv)) throw new ErreurLecture("crm_sanctions_revues");
  const revues = ((rv as Brut[] | null) ?? []) as unknown as Revue[];
  const client = { date_naissance: c.fiche.date_naissance ?? null, nationalites: c.fiche.nationalites ?? [] };
  const versions: Record<string, string> = {};
  const listes: Partial<Record<ListeSanctions, { id: string; version: string }>> = {};
  const res: Record<ListeSanctions, EtatSanctions> = { ue: { disponible: false }, onu: { disponible: false } };
  for (const liste of ["ue", "onu"] as const) {
    const l = await listeActive(svc, liste);
    if (!l) continue;
    versions[liste] = l.version;
    listes[liste] = { id: l.id, version: l.version };
    const type = c.type_contact === "societe" ? "entite" : "personne";
    const parId = new Map<string, { score: number; e: EntreeChargee }>();
    // Audit I197 : un nom qui ne se compare pas (lettres non latines, vide) laisse la ligne « a faire ».
    let nonLisible = !noms.length;
    for (const nom of noms) {
      const r = rechercherNom(nom, l.entrees, { seuil, type });
      if (r.raison === "nom_non_lisible") nonLisible = true;
      for (const x of r.correspondances) {
        const avant = parId.get(x.identifiant_source);
        if (!avant || avant.score < x.score) parId.set(x.identifiant_source, { score: x.score, e: l.entrees.find((e) => e.identifiant_source === x.identifiant_source)! });
      }
    }
    const correspondances: Extract<EtatSanctions, { disponible: true }>["correspondances"] = [];
    const autoFp: { id: string; motif: string }[] = [];
    for (const [id, { score, e }] of parId) {
      // « C'est lui » reste acquis ; « Ce n'est pas lui » ne vaut que pour l'entree telle qu'elle etait.
      const manuelle = revues.find((r) => r.liste === liste && r.identifiant_source === id && !r.automatique && (r.decision === "confirme" || r.empreinte_entree === empreinteEntree(e)));
      const classement = type === "entite" ? ({ decision: "a_examiner" } as const) : classerCorrespondance(client, { dates_naissance: e.dates_naissance, nationalites: e.nationalites });
      const revue = manuelle ? (manuelle.decision === "confirme" ? "confirme" : "faux_positif") : null;
      correspondances.push({ identifiant: id, score, classement, revue });
      if (!manuelle && classement.decision === "faux_positif") autoFp.push({ id, motif: classement.motif });
    }
    // Faux positifs automatiques : motif, date, version, « classe automatiquement ».
    // Les anciens classements automatiques qui ne tiennent plus sont retires.
    const anciens = revues.filter((r) => r.liste === liste && r.automatique && !autoFp.some((a) => a.id === r.identifiant_source));
    if (anciens.length) await svc.from("crm_sanctions_revues").delete().eq("contact_id", c.id).eq("liste", liste).eq("automatique", true).in("identifiant_source", anciens.map((a) => a.identifiant_source));
    if (autoFp.length) {
      const { error } = await svc.from("crm_sanctions_revues").upsert(
        autoFp.map((a) => ({ contact_id: c.id, liste, identifiant_source: a.id, version_liste: l.version, decision: "faux_positif", motif: a.motif, automatique: true, le: maintenant.toISOString(), par: qui })),
        { onConflict: "contact_id,liste,identifiant_source" },
      );
      if (error) console.error("[crm/controles] classement automatique non enregistre", { code: error.code });
    }
    res[liste] = { disponible: true, version: l.version, ...(nonLisible ? { nom_non_lisible: true } : {}), correspondances:correspondances.sort((a, b) => b.score - a.score) };
  }
  return { ue: res.ue, onu: res.onu, versions, listes };
}

// ---------------------------------------------------------------------------
// Lancement
// ---------------------------------------------------------------------------

export type ResultatControles = { controleId: string | null; etat: EtatLigne; lignes: LigneControle[]; fait_le: string; validationRetiree: boolean };

/**
 * Version des regles de filtrage, gardee avec chaque controle : la changer
 * fait recontroler tous les clients valides la nuit suivante (I197 : noms non
 * lisibles, qui avaient pu etre valides avant le 28 dec. 2026).
 */
export const REGLES_SANCTIONS = "2026-12-28";

const ANCRE_EXCLUE =new Set(["piece", "origine_fonds", "banque", "nationalites"]);

/** Calcule les lignes d'un contact (sans rien enregistrer d'autre que les classements automatiques). */
async function calculerLignes(svc: SupabaseClient, c: ContactLu, qui: string, declencheur: Declencheur, maintenant: Date, profondeur: number): Promise<{ lignes: LigneControle[]; versions: Record<string, string>; empreinte: string }> {
  const empreinte = empreinteDe(c);
  const aujourdhui = luxembourgIsoDate(maintenant);
  const societe = c.type_contact === "societe";
  const [sanctions, manuels, ppe] = await Promise.all([sanctionsDe(svc, c, qui, maintenant), chargerManuels(svc, c.id, empreinte), societe ? Promise.resolve(null) : reponsePpe(svc, c)]);
  const manuel = (k: Manuel["controle"]) => manuels.find((m) => m.controle === k && m.a_jour) ?? null;
  const ue = ligneSanctions("sanctions_ue", sanctions.ue);
  const onu = ligneSanctions("sanctions_onu", sanctions.onu);
  const lignes: LigneControle[] = [ue, onu, ligneSanctionsLu(ue, onu)];
  lignes.push(lignePaysRisque({ nationalites: societe ? (c.fiche.rcs_pays ? [c.fiche.rcs_pays] : []) : (c.fiche.nationalites ?? []), residence: c.adresse4.pays, banque: c.fiche.banque_pays ?? null, societe, vigilance: manuel("vigilance_pays") ? { fait: true } : null }));
  if (!societe) {
    lignes.push(lignePpe(ppe, manuel("vigilance_ppe") ? { fait: true } : null));
    lignes.push(lignePiece(c.fiche, aujourdhui));
  }
  if (doitJustifierFonds(c.roles)) lignes.push(ligneFonds(c.fiche));
  const presse = manuel("presse");
  lignes.push(lignePresse(presse ? (presse.resultat as ResultatPresse) : null, presse?.le ?? null));
  if (societe) {
    lignes.push(ligneRbe(!!c.rbe_depose_le));
    const refs = [...new Set([...(c.fiche.representants ?? []), ...(c.fiche.beneficiaires ?? []).map((b) => b.reference)])].filter((r) => r !== c.reference).slice(0, 20);
    const personnes: { reference: string; vert: boolean }[] = [];
    for (const ref of refs) {
      if (profondeur > 0) {
        personnes.push({ reference: ref, vert: false });
        continue;
      }
      const r = await lancerControles(svc, qui, ref, declencheur, { maintenant, profondeur: profondeur + 1 });
      if (!r.ok && r.erreur === "lecture") throw new ErreurLecture("personne liee");
      personnes.push({ reference: ref, vert: r.ok && r.valeur.etat === "ok" });
    }
    lignes.push(lignePersonnesLiees(personnes, !(c.fiche.representants ?? []).length || !(c.fiche.beneficiaires ?? []).length));
  }
  const manquants = champsManquants(etatFiche(c)).filter((m) => !ANCRE_EXCLUE.has(m) && !(societe && (m === "representants" || m === "beneficiaires")));
  lignes.push(ligneFiche(manquants));
  return { lignes: trierLignes(lignes), versions: sanctions.versions, empreinte };
}

/**
 * Lance tous les controles d'un contact et enregistre le resultat. Retire
 * la validation du client si une ligne n'est plus au vert.
 */
export async function lancerControles(
  svc: SupabaseClient,
  qui: string,
  ref: string,
  declencheur: Declencheur,
  opts: { maintenant?: Date; profondeur?: number } = {},
): Promise<Resultat<ResultatControles>> {
  if (!estRefContact(ref)) return { ok: false, erreur: "reference" };
  const lecture = await lireContactOuPanne(svc, ref);
  if (!lecture.ok) return lecture;
  const lu = lecture.valeur;
  if (!lu.sql54) return { ok: false, erreur: "sql54" };
  const c = lu.contact;
  if (c.fusionne_dans) return { ok: false, erreur: "fusionne" };
  if (c.illisibles.length) return { ok: false, erreur: "illisible" };
  const maintenant = opts.maintenant ?? new Date();
  if (!(await journaliser(svc, { qui, objet: "contact", action: "modification", cible_id: c.id, cible_reference: c.reference, detail: `controles:${declencheur}` }))) return { ok: false, erreur: "journal" };
  let calcul: Awaited<ReturnType<typeof calculerLignes>>;
  try {
    calcul = await calculerLignes(svc, c, qui, declencheur, maintenant, opts.profondeur ?? 0);
  } catch (e) {
    return { ok: false, erreur: e instanceof ErreurLecture ? "lecture" : "cle_absente" };
  }
  const etat = pireEtat(calcul.lignes);
  const faitLe = maintenant.toISOString();
  const { data, error } = await svc.from("crm_controles").insert({ contact_id: c.id, fait_le: faitLe, par: qui, declencheur, etat, lignes: calcul.lignes.map((l) => Object.fromEntries(Object.entries(l).filter(([k]) => k !== "date"))), versions: { ...calcul.versions, regles: REGLES_SANCTIONS } }).select("id").single();
  if (error) {
    console.error("[crm/controles] resultat non enregistre", { code: error.code });
    return { ok: false, erreur: sqlAbsent(error) ? "sql54" : "ecriture" };
  }
  const { error: eMaj } = await svc.from("crm_contacts").update({ dernier_controle_le: faitLe, dernier_controle_etat: etat, empreinte_controle: calcul.empreinte }).eq("id", c.id);
  if (eMaj) console.error("[crm/controles] dernier etat non reporte sur la fiche", { code: eMaj.code });
  let validationRetiree = false;
  const aRetirer = !!c.valide_le && etat !== "ok";
  if (aRetirer) {
    validationRetiree = await retirerValidation(svc, qui, c, declencheur === "nouvelle_liste" ? "nouvelle_liste" : declencheur === "modification" ? "modification" : "controle", maintenant);
  }
  // Fiche encore a l'ancien etat, ou client encore « valide » a tort : jamais annonce comme fait (I178).
  if (eMaj || (aRetirer && !validationRetiree)) return { ok: false, erreur: "ecriture" };
  return { ok: true, valeur: { controleId: String((data as Brut).id), etat, lignes: calcul.lignes, fait_le: faitLe, validationRetiree } };
}

// ---------------------------------------------------------------------------
// Validation du client
// ---------------------------------------------------------------------------

export type MotifRetrait = "modification" | "nouvelle_liste" | "controle";

async function retirerValidation(svc: SupabaseClient, qui: string, c: ContactLu, motif: MotifRetrait, maintenant: Date): Promise<boolean> {
  const le = maintenant.toISOString();
  const { error } = await svc.from("crm_contacts").update({ valide_le: null, valide_par: null, validation_retiree_le: le, validation_retiree_motif: motif }).eq("id", c.id);
  if (error) {
    console.error("[crm/controles] validation non retiree", { code: error.code });
    return false;
  }
  const { error: eReg } = await svc.from("crm_validations").update({ retire_le: le, retire_motif: motif }).eq("contact_id", c.id).is("retire_le", null);
  if (eReg) console.error("[crm/controles] retrait non note au registre", { code: eReg.code });
  await journaliser(svc, { qui, objet: "contact", action: "modification", cible_id: c.id, cible_reference: c.reference, detail: `validation_retiree:${motif}` });
  return true;
}

/**
 * « Client valide » : les controles sont relances a l'instant ; la
 * validation n'est enregistree que si plus aucune ligne n'est orange ou rouge.
 */
export async function validerClient(svc: SupabaseClient, qui: string, ref: string, par: string, opts: { maintenant?: Date } = {}): Promise<Resultat<{ valide_le: string; lignes: LigneControle[] }>> {
  if (!dans(PERSONNES_MAPA, par)) return { ok: false, erreur: "valide_par" };
  const r = await lancerControles(svc, qui, ref, "bouton", opts);
  if (!r.ok) return r;
  if (!validationPossible(r.valeur.lignes)) return { ok: false, erreur: "controles_pas_verts" };
  const lecture = await lireContactOuPanne(svc, ref);
  if (!lecture.ok) return lecture;
  const lu = lecture.valeur;
  const le =(opts.maintenant ?? new Date()).toISOString();
  // Registre d'abord : pas de « Client valide » sans ligne au registre.
  const { error: e2 } = await svc.from("crm_validations").insert({ contact_id: lu.contact.id, valide_le: le, valide_par: par, saisi_par: qui, controle_id: r.valeur.controleId });
  if (e2) return { ok: false, erreur: sqlAbsent(e2) ? "sql54" : "ecriture" };
  const { error } = await svc.from("crm_contacts").update({ valide_le: le, valide_par: par as PersonneMapa, validation_retiree_le: null, validation_retiree_motif: null }).eq("id", lu.contact.id);
  if (error) return { ok: false, erreur: sqlAbsent(error) ? "sql54" : "ecriture" };
  await journaliser(svc, { qui, objet: "contact", action: "modification", cible_id: lu.contact.id, cible_reference: lu.contact.reference, detail: `client_valide:${par}` });
  return { ok: true, valeur: { valide_le: le, lignes: r.valeur.lignes } };
}

// ---------------------------------------------------------------------------
// Reponses de Julien : sanctions, presse, vigilance renforcee
// ---------------------------------------------------------------------------

export async function revoirSanction(
  svc: SupabaseClient,
  qui: string,
  ref: string,
  r: { liste: ListeSanctions; identifiant: string; decision: "faux_positif" | "confirme"; motif: MotifPasLui | null },
): Promise<Resultat<ResultatControles>> {
  if (r.liste !== "ue" && r.liste !== "onu") return { ok: false, erreur: "saisie" };
  if (typeof r.identifiant !== "string" || !r.identifiant || r.identifiant.length > 200) return { ok: false, erreur: "saisie" };
  if (r.decision === "faux_positif" && !(MOTIFS_PAS_LUI as readonly string[]).includes(String(r.motif))) return { ok: false, erreur: "motif" };
  if (r.decision !== "faux_positif" && r.decision !== "confirme") return { ok: false, erreur: "saisie" };
  const lecture = await lireContactOuPanne(svc, ref);
  if (!lecture.ok) return lecture;
  const lu = lecture.valeur;
  let l: Awaited<ReturnType<typeof listeActive>>;
  try {
    l = await listeActive(svc, r.liste);
  } catch {
    return { ok: false, erreur: "lecture" };
  }
  const entree = l?.entrees.find((e) => e.identifiant_source === r.identifiant);
  if (!l || !entree) return { ok: false, erreur: "entree" };
  const { error } = await svc.from("crm_sanctions_revues").upsert(
    { contact_id: lu.contact.id, liste: r.liste, identifiant_source: r.identifiant, version_liste: l.version, decision: r.decision, motif: r.decision === "faux_positif" ? r.motif : null, automatique: false, le: new Date().toISOString(), par: qui, empreinte_entree: empreinteEntree(entree) },
    { onConflict: "contact_id,liste,identifiant_source" },
  );
  if (error) return { ok: false, erreur: sqlAbsent(error) ? "sql54" : "ecriture" };
  await journaliser(svc, { qui, objet: "contact", action: "modification", cible_id: lu.contact.id, cible_reference: lu.contact.reference, detail: `sanction_${r.decision}:${r.liste}:${r.identifiant.slice(0, 40)}` });
  return lancerControles(svc, qui, ref, "bouton");
}

export async function enregistrerManuel(
  svc: SupabaseClient,
  qui: string,
  ref: string,
  m: { controle: "presse" | "vigilance_pays" | "vigilance_ppe" | "rbe_comparaison"; resultat: "rien_trouve" | "a_signaler" | "fait"; note: string | null },
): Promise<Resultat<ResultatControles>> {
  // Fiche KYC en 4 etapes (SQL 58) : beneficiaires compares a l'extrait du
  // registre, « rien_trouve » identique, « a_signaler » different.
  const valide =
    ((m.controle === "presse" || m.controle === "rbe_comparaison") && (m.resultat === "rien_trouve" || m.resultat === "a_signaler")) ||
    ((m.controle === "vigilance_pays" || m.controle === "vigilance_ppe") && m.resultat === "fait");
  if (!valide) return { ok: false, erreur: "saisie" };
  if (m.note !== null && (typeof m.note !== "string" || m.note.length > 2000)) return { ok: false, erreur: "texte" };
  if (m.controle === "presse" && m.resultat === "a_signaler" && !m.note?.trim()) return { ok: false, erreur: "note" };
  // Article negatif trouve : la note est le lien de l'article, verifie comme une adresse web.
  const lien = m.controle === "presse" && m.resultat === "a_signaler" ? lienArticleValide(m.note) : null;
  if (m.controle === "presse" && m.resultat === "a_signaler" && !lien) return { ok: false, erreur: "lien" };
  const lecture = await lireContactOuPanne(svc, ref);
  if (!lecture.ok) return lecture;
  const lu = lecture.valeur;
  if (m.controle === "presse") {
    // Ancienne note libre deja enregistree : gardee a la suite (rien n'est perdu).
    let existante: string | null = null;
    try {
      existante = (await chargerManuels(svc, lu.contact.id, empreinteDe(lu.contact))).find((x) => x.controle === "presse")?.note ?? null;
    } catch (e) {
      // Ancienne note non lue : rien n'est enregistre par-dessus.
      return { ok: false, erreur: e instanceof ErreurLecture ? "lecture" : "cle_absente" };
    }
    m = { ...m, note: composerNotePresse(lien, existante) };
  }
  let ligne: Brut;
  try {
    ligne = sceller("crm_controles_manuels", { contact_id: lu.contact.id, controle: m.controle, resultat: m.resultat, note: m.note?.trim() || null, le: new Date().toISOString(), par: qui, empreinte: empreinteDe(lu.contact) });
  } catch {
    return { ok: false, erreur: "cle_absente" };
  }
  const { error } = await svc.from("crm_controles_manuels").upsert(ligne, { onConflict: "contact_id,controle" });
  if (error) return { ok: false, erreur: m.controle === "rbe_comparaison" && error.code === "23514" ? "sql58" : sqlAbsent(error) ? "sql54" : "ecriture" };
  await journaliser(svc, { qui, objet: "contact", action: "modification", cible_id: lu.contact.id, cible_reference: lu.contact.reference, detail: `${m.controle}:${m.resultat}` });
  return lancerControles(svc, qui, ref, "bouton");
}

// ---------------------------------------------------------------------------
// Relances automatiques
// ---------------------------------------------------------------------------

/**
 * Apres une modification : si un champ utile a change (empreinte), la
 * validation est retiree (alerte sur la fiche) et les controles sont
 * relances, s'ils avaient deja ete lances une fois.
 */
export async function apresModification(svc: SupabaseClient, qui: string, ref: string): Promise<{ relance: boolean; validationRetiree: boolean }> {
  const lu = await lireContactParReference(svc, ref);
  if (!lu || !lu.sql54) return { relance: false, validationRetiree: false };
  const c = lu.contact;
  let empreinte: string;
  try {
    empreinte = empreinteDe(c);
  } catch {
    return { relance: false, validationRetiree: false };
  }
  if (!c.empreinte_controle || c.empreinte_controle === empreinte) return { relance: false, validationRetiree: false };
  let retiree = false;
  if (c.valide_le) retiree = await retirerValidation(svc, qui, c, "modification", new Date());
  const r = await lancerControles(svc, qui, ref, "modification");
  // Personne liee a une societe validee : la validation de la societe tombe
  // aussi, et ses controles (qui couvrent ses personnes liees) sont relances.
  let societes = false;
  if (c.type_contact !== "societe") {
    for (const s of await societesValideesLiees(svc, ref)) {
      if (await retirerValidation(svc, qui, s, "modification", new Date())) societes = true;
      await lancerControles(svc, qui, s.reference, "modification");
    }
  }
  return { relance: r.ok, validationRetiree: retiree || societes || (r.ok && r.valeur.validationRetiree) };
}

/** Societes validees dont la fiche (chiffree) cite ce contact comme representant ou beneficiaire. */
async function societesValideesLiees(svc: SupabaseClient, ref: string): Promise<ContactLu[]> {
  const societes = await toutLire((de, a) => svc.from("crm_contacts").select("reference").eq("type_contact", "societe").not("valide_le", "is", null).is("fusionne_dans", null).order("reference").range(de, a));
  if (!societes) {
    console.error("[crm/controles] societes liees illisibles, leur validation n'est pas revue");
    return [];
  }
  const out: ContactLu[] = [];
  for (const r of societes) {
    const lu = await lireContactParReference(svc, String(r.reference));
    const f = lu?.contact.fiche;
    if (lu && f && ((f.representants ?? []).includes(ref) || (f.beneficiaires ?? []).some((b) => b.reference === ref))) out.push(lu.contact);
  }
  return out;
}

/** Ouverture d'une affaire : chaque partie est recontrolee si besoin (avant l'acte). */
export async function relancerPartiesAvantActe(svc: SupabaseClient, qui: string, affaireId: string): Promise<void> {
  try {
    const { data, error } = await svc.from("crm_parties").select("contact_id").eq("affaire_id", affaireId).limit(20);
    if (error) console.error("[crm/controles] parties illisibles avant l'acte", { code: error.code });
    const ids = [...new Set(((data as Brut[] | null) ?? []).map((p) => String(p.contact_id)))];
    if (!ids.length) return;
    const { data: cs } = await svc.from("crm_contacts").select("reference").in("id", ids);
    for (const x of (cs as Brut[] | null) ?? []) {
      const lu = await lireContactParReference(svc, String(x.reference));
      if (lu?.sql54 && !lu.contact.illisibles.length) await relancerAvantActeSiBesoin(svc, qui, lu.contact);
    }
  } catch {
    console.error("[crm/controles] relance avant l'acte impossible");
  }
}

/** Avant l'acte : contact partie a une affaire en cours, dernier controle de plus de 30 jours. */
export async function relancerAvantActeSiBesoin(svc: SupabaseClient, qui: string, c: ContactLu, maintenant = new Date()): Promise<boolean> {
  // Jamais controle ou controle de plus de 30 jours.
  if (c.dernier_controle_le && !controleAncien(c.dernier_controle_le, maintenant)) return false;
  const { data } = await svc.from("crm_parties").select("id,crm_affaires(statut)").eq("contact_id", c.id).limit(50);
  const enCours = ((data as Brut[] | null) ?? []).some((p) => {
    const a = p.crm_affaires as Brut | Brut[] | null;
    const st = Array.isArray(a) ? a[0]?.statut : a?.statut;
    return st === "en_cours";
  });
  if (!enCours) return false;
  const r = await lancerControles(svc, qui, c.reference, "avant_acte", { maintenant });
  return r.ok;
}

/**
 * Nouvelle version des listes : les clients valides sont controles a
 * nouveau ; une nouvelle correspondance retire leur validation (alerte sur
 * la fiche et dans la liste). Borne dans le temps (tache du matin).
 * Audit I198 (28 dec. 2026) : seuls les clients dont le dernier controle n'est
 * pas deja au vert sur les versions actives sont repris ; ce qui n'a pas ete
 * fait un jour (temps, panne) est donc repris le lendemain. Les echecs et
 * les pannes de lecture sont comptes, jamais passes sous silence.
 */
export type BilanRecontrole = { controles: number; retraits: number; reportes: number; echecs: number; erreur: "lecture" | "listes_absentes" | null };

async function toutLire(page: (de: number, a: number) => PromiseLike<{ data: unknown; error: unknown }>): Promise<Brut[] | null> {
  const out: Brut[] = [];
  for (let de = 0; ; de += 1000) {
    const { data, error } = await page(de, de + 999);
    if (error || !Array.isArray(data)) return null;
    out.push(...(data as Brut[]));
    if (data.length < 1000) return out;
  }
}

export async function recontrolerValides(svc: SupabaseClient, opts: { budgetMs?: number; maintenant?: Date } = {}): Promise<BilanRecontrole> {
  const debut = Date.now();
  const b: BilanRecontrole = { controles: 0, retraits: 0, reportes: 0, echecs: 0, erreur: null };
  const { data: listes, error: eL } = await svc.from("sanctions_listes").select("liste,version").eq("active", true).limit(10);
  if (eL || !listes) return { ...b, erreur: "lecture" };
  if (!listes.length) return { ...b, erreur: "listes_absentes" };
  const clients = await toutLire((de, a) => svc.from("crm_contacts").select("id,reference,dernier_controle_etat").not("valide_le", "is", null).is("fusionne_dans", null).order("reference").range(de, a));
  const faits = await toutLire((de, a) => {
    let q = svc.from("crm_controles").select("contact_id").eq("etat", "ok").eq("versions->>regles", REGLES_SANCTIONS);
    for (const l of listes as Brut[]) q = q.eq(`versions->>${l.liste === "onu" ? "onu" : "ue"}`, String(l.version));
    return q.order("id").range(de, a);
  });
  if (!clients || !faits) return { ...b, erreur: "lecture" };
  const deja = new Set(faits.map((f) => String(f.contact_id)));
  // Dernier controle pas au vert alors que le client est encore valide (retrait rate) : repris aussi.
  for (const r of clients.filter((c) => !deja.has(String(c.id)) || (c.dernier_controle_etat && c.dernier_controle_etat !== "ok"))) {
    if (Date.now() - debut >= (opts.budgetMs ?? 60000)) {
      b.reportes++;
      continue;
    }
    const x = await lancerControles(svc, "systeme", String(r.reference), "nouvelle_liste", { maintenant: opts.maintenant });
    if (!x.ok) {
      b.echecs++;
      continue;
    }
    b.controles++;
    if (x.valeur.validationRetiree) b.retraits++;
    else if (x.valeur.etat !== "ok") b.echecs++;
  }
  return b;
}

// ---------------------------------------------------------------------------
// Lecture pour la fiche
// ---------------------------------------------------------------------------

export type DernierControle = { fait_le: string; declencheur: string; etat: EtatLigne; lignes: LigneControle[] } | null;

export async function dernierControle(svc: SupabaseClient, contactId: string): Promise<DernierControle> {
  const { data, error } = await svc.from("crm_controles").select("fait_le,declencheur,etat,lignes").eq("contact_id", contactId).order("fait_le", { ascending: false }).limit(1);
  if (error || !data?.length) return null;
  const r = (data as Brut[])[0];
  return { fait_le: String(r.fait_le), declencheur: String(r.declencheur), etat: r.etat as EtatLigne, lignes: Array.isArray(r.lignes) ? (r.lignes as LigneControle[]) : [] };
}

export async function manuelsPourFiche(svc: SupabaseClient, c: ContactLu): Promise<Manuel[]> {
  try {
    return await chargerManuels(svc, c.id, empreinteDe(c));
  } catch {
    return [];
  }
}
