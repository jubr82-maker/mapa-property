// E-mails clients (16 dec. 2026) : qui peut recevoir quoi (B3). Fonctions
// pures (sans base, sans reseau) : les faits du contact sont calcules par
// lib/crm/liste-enrichie.ts. Tout le reste est ecarte automatiquement, avec
// la raison affichee.
//   - suivi-demande : seulement un contact issu d'une demande, sans accord
//     encore, un seul envoi par contact ;
//   - tous les autres modeles : contact avec accord, ou client ayant une
//     affaire conclue (vente, achat, location) ;
//   - jamais un contact en refus ;
//   - jamais un contact dont le dernier contact venant de lui a plus de
//     3 ans et qui n'est pas client (vue « A anonymiser ») ;
//   - acquereurs-secteur : seulement si des recherches actives
//     correspondent vraiment a ce secteur.

export const ANS_SANS_CONTACT = 3;

export type FaitsEnvoi = {
  /** Adresse e-mail presente (jamais la valeur ici). */
  email: boolean;
  /** Accord des envois : true (donne), false (refus), null (a demander). */
  consentement: boolean | null;
  /** Client : partie d'une affaire conclue (acte ou bail signe). */
  client: boolean;
  /** Au moins une demande recue (site ou Apimo). */
  deDemande: boolean;
  /** Le modele « suivi-demande » lui a deja ete envoye. */
  suiviDemandeEnvoye: boolean;
  /** Dernier contact venant de lui (demande, e-mail recu, visite, rendez-vous, choix), sinon creation de la fiche. */
  dernierContactLe: string | null;
  /** Identite deja effacee. */
  anonymise: boolean;
  /** Recherches actives (autres contacts) qui correspondent a son secteur : pour acquereurs-secteur. */
  acquereursSecteur?: number;
};

export type RaisonRegle =
  | "anonymise"
  | "sans_email"
  | "refus"
  | "plus_de_3_ans"
  | "sans_demande"
  | "accord_deja_donne"
  | "suivi_deja_envoye"
  | "sans_accord"
  | "pas_d_acquereurs";

export const RAISONS_REGLE: readonly RaisonRegle[] = [
  "anonymise", "sans_email", "refus", "plus_de_3_ans", "sans_demande", "accord_deja_donne", "suivi_deja_envoye", "sans_accord", "pas_d_acquereurs",
];

/** Plus de 3 ans sans contact venant de lui (date absente : jamais vu, donc trop ancien). */
export function sansContactDepuis3Ans(dernierContactLe: string | null, maintenant: Date): boolean {
  const t = dernierContactLe ? Date.parse(dernierContactLe) : NaN;
  if (!Number.isFinite(t)) return true;
  const limite = new Date(maintenant);
  limite.setUTCFullYear(limite.getUTCFullYear() - ANS_SANS_CONTACT);
  return t < limite.getTime();
}

/** Vue « A anonymiser (plus de 3 ans) » : pas client, pas deja anonymise, plus de 3 ans sans contact venant de lui. */
export function aAnonymiser(f: Pick<FaitsEnvoi, "client" | "anonymise" | "dernierContactLe">, maintenant: Date): boolean {
  return !f.client && !f.anonymise && sansContactDepuis3Ans(f.dernierContactLe, maintenant);
}

export type Verdict = { ok: true } | { ok: false; raison: RaisonRegle };

/** Le contact peut-il recevoir ce modele ? Raison fermee sinon. */
export function peutRecevoir(modele: string, f: FaitsEnvoi, maintenant: Date): Verdict {
  if (f.anonymise) return { ok: false, raison: "anonymise" };
  if (!f.email) return { ok: false, raison: "sans_email" };
  if (f.consentement === false) return { ok: false, raison: "refus" };
  if (aAnonymiser(f, maintenant)) return { ok: false, raison: "plus_de_3_ans" };
  if (modele === "suivi-demande") {
    if (!f.deDemande) return { ok: false, raison: "sans_demande" };
    if (f.consentement === true) return { ok: false, raison: "accord_deja_donne" };
    if (f.suiviDemandeEnvoye) return { ok: false, raison: "suivi_deja_envoye" };
    return { ok: true };
  }
  if (f.consentement !== true && !f.client) return { ok: false, raison: "sans_accord" };
  if (modele === "acquereurs-secteur" && !(f.acquereursSecteur && f.acquereursSecteur > 0)) return { ok: false, raison: "pas_d_acquereurs" };
  return { ok: true };
}

/** Etat de l'accord pour l'ecran : vert (donne), orange (a demander), rouge (refus). */
export type EtatAccord = "oui" | "a_demander" | "non";
export const etatAccord = (consentement: boolean | null): EtatAccord => (consentement === true ? "oui" : consentement === false ? "non" : "a_demander");
