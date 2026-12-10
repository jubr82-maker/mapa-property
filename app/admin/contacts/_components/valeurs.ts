// Chantier 2B (dec. 2026) : valeurs du formulaire de contact (serveur) :
// listes fermees, communes officielles du Luxembourg, valeurs de depart.
import { codes, LANGUES, OPTIONS_BIEN, PROJETS, ROLES_CONTACT, SOURCES_CONTACT, TYPES_BIEN_RECHERCHE, TYPES_CONTACT } from "@/lib/conformite/listes";
import type { ContactLu } from "@/lib/crm/contacts";
import { versSaisieLocale } from "@/lib/crm/contacts-outils";
import { LU_COMMUNES } from "@/lib/geo/lu-localities";
import type { ListesFormulaire, ValeursContact } from "./ContactForm";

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
  };
}
