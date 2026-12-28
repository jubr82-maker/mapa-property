// E-mails clients (24 dec. 2026) : lignes de la liste d'envoi
// (/admin/emails/envoi/[id]). Fonction pure, sans base : les contacts
// viennent de chargerListeEnrichie (appelee apres la garde administrateur).
// L'administrateur connecte voit les vrais noms, prenoms et e-mails de ses
// contacts : ces lignes ne partent jamais ailleurs qu'a son ecran (ni
// journal, ni rapport, ni IA).
import type { ListeEnrichie } from "@/lib/crm/liste-enrichie";
import type { Destinataire, EtatDestinataire } from "@/lib/email/campagnes";
import { versionDuContact, type LangueEmail, type VersionEmail } from "@/lib/email/modeles-clients";

/** Echecs ou l'e-mail est peut-etre arrive : jamais renvoyes tout seuls, Julien tranche (G11). */
export const ECHECS_A_TRANCHER = ["non_confirme", "interrompu"] as const;
export const aTrancher = (d: Pick<Destinataire, "etat" | "echec_code">) => d.etat === "echec" && (ECHECS_A_TRANCHER as readonly (string | null)[]).includes(d.echec_code);

export type LigneDestinataire = {
  /** Ligne de l'envoi. */
  id: string;
  contact_id: string;
  reference: string | null;
  nom: string;
  email: string | null;
  langue: LangueEmail;
  etat: EtatDestinataire;
  raison: string | null;
  envoye_le: string | null;
  choix: "oui" | "non" | null;
  /** Ecarte « pas d'accord et pas client » : seul cas qu'on peut marquer client. */
  marquable: boolean;
  /** E-mail peut-etre arrive : deux boutons, « bien parti » ou « renvoyer ». */
  a_trancher?: boolean;
  /** Refus des envois : jamais selectionnable. */
  refus: boolean;
  client: boolean;
  connu: boolean;
  /** Version choisie a la main (null : selon « Je le connais personnellement »). */
  version_choisie: VersionEmail | null;
  /** Version qui partira : « personnel » demande mais pas rempli dans sa langue = « general ». */
  version: VersionEmail;
  repli: boolean;
  /** Comment il nous a connus. */
  source: string | null;
  origine: string | null;
  bien: string | null;
  recherche: { types: string[]; communes: string[] };
  premier_contact_le: string | null;
};

const plusAncien = (a: string | null, b: string | null) => (!a ? b : !b ? a : a < b ? a : b);

/** Lignes de la liste d'envoi ; personnelRempli : langues ou le texte « Personnel » existe. */
export function lignesDestinataires(e: Pick<ListeEnrichie, "lignes" | "contacts" | "demandes" | "biensInfos">, dest: readonly Destinataire[], personnelRempli: ReadonlySet<LangueEmail>): LigneDestinataire[] {
  const parId = new Map(e.lignes.map((l) => [l.id, l]));
  return dest.map((d) => {
    const l = parId.get(d.contact_id);
    const c = e.contacts.get(d.contact_id);
    const demandes = e.demandes.get(d.contact_id) ?? [];
    // Demandes triees de la plus recente a la plus ancienne : la premiere demande est la derniere de la liste.
    const premiere = demandes.length ? demandes[demandes.length - 1] : null;
    const bienPremiere = premiere?.bien_id ? e.biensInfos.get(premiere.bien_id) : undefined;
    const connu = !!l?.connu_perso;
    const demandee = versionDuContact(connu, d.version);
    const repli = demandee === "personnel" && !personnelRempli.has(d.langue);
    return {
      id: d.id,
      contact_id: d.contact_id,
      reference: l?.reference ?? null,
      nom: l ? [l.prenom, l.nom].filter(Boolean).join(" ") || l.reference : "",
      email: l?.email ?? null,
      langue: d.langue,
      etat: d.etat,
      raison: aTrancher(d) ? d.echec_code : d.raison,
      a_trancher: aTrancher(d),
      envoye_le: d.envoye_le,
      choix: d.choix,
      marquable: !!l && d.etat === "ecarte" && d.raison === "sans_accord" && l.accord !== "non" && !l.anonymise,
      refus: d.raison === "refus" || l?.accord === "non",
      client: !!l?.client,
      connu,
      version_choisie: d.version,
      version: repli ? "general" : demandee,
      repli,
      source: c?.source ?? null,
      origine: premiere?.origine ?? null,
      bien: bienPremiere?.titre ?? premiere?.produit ?? (premiere?.ville ? premiere.ville : null),
      recherche: { types: l?.recherche.types ?? [], communes: l?.recherche.communes ?? [] },
      premier_contact_le: plusAncien(premiere?.le ?? null, l?.cree_le ?? null),
    };
  });
}

/** Recherche (prenom, nom, e-mail, reference), sans accents ni majuscules. */
export const sansAccents = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
/**
 * Tous les mots tapes doivent se trouver dans UN MEME champ (prenom et nom,
 * ou e-mail, ou reference), dans n'importe quel ordre : « Exemple 2 » ne
 * retrouve plus tous les contacts parce que « 2 » est dans « C-2026-... ».
 */
export function correspond(l: Pick<LigneDestinataire, "nom" | "email" | "reference">, q: string): boolean {
  const mots = sansAccents(q).split(/\s+/).filter(Boolean);
  if (!mots.length) return true;
  return [l.nom, l.email ?? "", l.reference ?? ""].map(sansAccents).some((champ) => mots.every((m) => champ.includes(m)));
}

export const FILTRES_DESTINATAIRES = ["tous", "a_envoyer", "ecartes", "pas_client", "refus", "envoyes"] as const;
export type FiltreDestinataires = (typeof FILTRES_DESTINATAIRES)[number];
export function filtrer(l: Pick<LigneDestinataire, "etat" | "raison" | "refus">, f: FiltreDestinataires): boolean {
  if (f === "a_envoyer") return l.etat === "a_envoyer";
  if (f === "ecartes") return l.etat === "ecarte";
  if (f === "pas_client") return l.etat === "ecarte" && l.raison === "sans_accord";
  if (f === "refus") return l.refus;
  if (f === "envoyes") return l.etat === "envoye";
  return true;
}
