// Chantier 2B (dec. 2026) : valeurs du formulaire de contact (serveur) :
// listes fermees, communes officielles du Luxembourg, valeurs de depart.
import { codes, LANGUES, OPTIONS_BIEN, PROJETS, ROLES_CONTACT, SOURCES_CONTACT, TYPES_BIEN_RECHERCHE, TYPES_CONTACT } from "@/lib/conformite/listes";
import type { ContactLu } from "@/lib/crm/contacts";
import { versSaisieLocale } from "@/lib/crm/contacts-outils";
import { LU_COMMUNES } from "@/lib/geo/lu-localities";
import { codePaysDepuisNom, paysTries } from "@/lib/geo/pays";
import { codesPostauxLu, villesLu } from "@/lib/crm/fiche-adresse";
import type { FicheForm, ListesFormulaire, ValeursContact } from "./ContactForm";

export const LISTES_FORMULAIRE: ListesFormulaire = {
  types_contact: codes(TYPES_CONTACT),
  langues: codes(LANGUES),
  sources_contact: codes(SOURCES_CONTACT),
  roles_contact: codes(ROLES_CONTACT),
  projets: codes(PROJETS),
  types_bien_recherche: codes(TYPES_BIEN_RECHERCHE),
  options_bien: codes(OPTIONS_BIEN),
};

export const COMMUNES = LU_COMMUNES.map((c) => c.name).sort((a, b) => a.localeCompare(b, "fr"));

export const FICHE_VIDE: FicheForm = {
  telephone_pays: "",
  civilite: "", nom_naissance: "", nom_usage: "", raison_nom_usage: "", prenoms: [""], date_naissance: "", ville_naissance: "", pays_naissance: "",
  nationalites: [], etat_civil: "", regime_matrimonial: "", profession: "", secteur: "", piece_type: "", piece_numero: "", piece_pays: "",
  piece_expiration: "", origine_fonds: "", origine_fonds_precision: "", banque: "", banque_pays: "", mode_paiement: "", ppe_reponse: "", forme_juridique: "",
  rcs_numero: "", rcs_pays: "", tva_numero: "", date_constitution: "", activite: "", representants: [], beneficiaires: [],
};

const z = (v: string | null | undefined) => v ?? "";

/** Fiche lue (dechiffree) -> valeurs du formulaire. */
function ficheDe(c: ContactLu): FicheForm {
  const f = c.fiche;
  const out = { ...FICHE_VIDE };
  for (const k of Object.keys(FICHE_VIDE) as (keyof FicheForm)[]) {
    const x = (f as Record<string, unknown>)[k];
    if (typeof x === "string") (out as Record<string, unknown>)[k] = x;
  }
  out.prenoms = f.prenoms?.length ? [...f.prenoms] : [""];
  out.nationalites = f.nationalites?.length ? [...f.nationalites] : [];
  out.representants = f.representants ?? [];
  out.beneficiaires = f.beneficiaires ?? [];
  if (!out.date_naissance && c.ancien_date_naissance && /^\d{4}-\d{2}-\d{2}$/.test(c.ancien_date_naissance)) out.date_naissance = c.ancien_date_naissance;
  if (!out.ville_naissance && !out.pays_naissance && c.ancien_lieu_naissance) out.ville_naissance = c.ancien_lieu_naissance.slice(0, 120);
  if (!out.nationalites.length && c.ancien_nationalite) out.nationalites = c.ancien_nationalite.split(",").map((x) => codePaysDepuisNom(x.trim())).filter((x): x is string => !!x).slice(0, 5);
  return out;
}

export const VALEURS_VIDES: ValeursContact = {
  type_contact: "personne_physique",
  nom: "",
  prenom: "",
  telephone: "",
  email: "",
  adresse: "",
  langue: "fr",
  source: "",
  roles: [],
  projet: "",
  types_bien: [],
  communes: [],
  chambres_min: "",
  budget_min: "",
  budget_max: "",
  options_bien: [],
  consentement_offres: false,
  prochaine_action: "",
  prochaine_action_le: "",
  reference_externe: "",
  charge_par: "",
  adresse_rue: "",
  adresse_code_postal: "",
  adresse_ville: "",
  adresse_pays: "LU",
  vend_types_bien: [],
  vend_commune: "",
  vend_prix: "",
  fiche: FICHE_VIDE,
};

const s = (v: number | null) => (v === null ? "" : String(v));

export function valeursDe(c: ContactLu): ValeursContact {
  return {
    type_contact: c.type_contact,
    nom: c.nom ?? "",
    prenom: c.prenom ?? "",
    telephone: c.telephone ?? "",
    email: c.email ?? "",
    adresse: c.adresse ?? "",
    langue: c.langue,
    source: c.source ?? "",
    roles: c.roles,
    projet: c.projet ?? "",
    types_bien: c.types_bien,
    communes: c.communes,
    chambres_min: s(c.chambres_min),
    budget_min: s(c.budget_min),
    budget_max: s(c.budget_max),
    options_bien: c.options_bien,
    consentement_offres: c.consentement_offres === true,
    prochaine_action: c.prochaine_action ?? "",
    prochaine_action_le: versSaisieLocale(c.prochaine_action_le),
    reference_externe: c.reference_externe ?? "",
    charge_par: c.charge_par ?? "",
    // Ancienne adresse sur une ligne : reprise dans « Numero et rue », pays a choisir.
    adresse_rue: z(c.adresse4.rue) || (!c.adresse4.code_postal && !c.adresse4.ville ? z(c.adresse) : ""),
    adresse_code_postal: z(c.adresse4.code_postal),
    adresse_ville: z(c.adresse4.ville),
    adresse_pays: c.adresse4.pays ?? (c.adresse4.rue || c.adresse4.ville || c.adresse ? "" : "LU"),
    vend_types_bien: c.vend_types_bien,
    vend_commune: z(c.vend_commune),
    vend_prix: s(c.vend_prix),
    fiche: ficheDe(c),
  };
}

/** Listes d'adresse passees au formulaire (calculees cote serveur). */
export const ADRESSE_FORMULAIRE = () => ({ pays: paysTries("fr"), codesPostaux: codesPostauxLu(), villesLu: villesLu() });
