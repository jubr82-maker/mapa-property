// Contact complet (dec. 2026) : regles PURES des controles d'un contact
// (aucun acces a la base, aucun reseau) : classement automatique d'une
// correspondance de sanctions, lignes de resultat (vert « OK », orange
// « A faire par toi », rouge « Bloquant »), validation du client possible
// ou non. Les ecrans traduisent les codes ; aucun nom de client ici.
import { codePaysDepuisNom } from "@/lib/geo/pays";
import { listesDuPays, type ListePaysRisque } from "@/lib/conformite/pays-risque";
import type { ChampManquant } from "@/lib/crm/fiche";

// ---------------------------------------------------------------------------
// Sanctions : classement automatique
// ---------------------------------------------------------------------------

export type MotifFauxPositif = "date_naissance_differente" | "nationalite_differente";
/** Motifs de « Ce n'est pas lui » (liste fermee). */
export const MOTIFS_PAS_LUI = ["date_naissance_differente", "nationalite_differente", "lieu_naissance_different", "piece_differente", "photo_differente", "autre_element"] as const;
export type MotifPasLui = (typeof MOTIFS_PAS_LUI)[number];

export type Classement =
  | { decision: "faux_positif"; motif: MotifFauxPositif }
  | { decision: "date_manquante" }
  | { decision: "a_examiner" };

/** Date d'une liste : complete (AAAA-MM-JJ), mois (AAAA-MM) ou annee (AAAA). Illisible : null. */
export function lireDateListe(v: string): { a: string; m: string | null; j: string | null } | null {
  const s = String(v ?? "").trim();
  let r = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
  if (r) return { a: r[1], m: r[2] === "00" ? null : r[2], j: r[3] === "00" ? null : r[3] };
  r = /^(\d{2})[./](\d{2})[./](\d{4})$/.exec(s);
  if (r) return { a: r[3], m: r[2], j: r[1] };
  r = /^(\d{4})-(\d{2})$/.exec(s);
  if (r) return { a: r[1], m: r[2], j: null };
  r = /^(\d{4})$/.exec(s);
  if (r) return { a: r[1], m: null, j: null };
  return null;
}

/** La date du client est-elle compatible avec une date de la liste (meme precision) ? */
export function dateCompatible(client: string, liste: { a: string; m: string | null; j: string | null }): boolean {
  const c = lireDateListe(client);
  if (!c) return true;
  if (c.a !== liste.a) return false;
  if (liste.m && c.m && c.m !== liste.m) return false;
  if (liste.j && c.j && c.j !== liste.j) return false;
  return true;
}

/**
 * Classement d'une correspondance de nom, sans intervention :
 *   1. date de naissance du client connue, l'entree en porte au moins une
 *      lisible et aucune ne concorde : faux positif ;
 *   2. l'entree ne porte AUCUNE date, nationalites du client connues, celles de
 *      l'entree toutes reconnues et aucune en commun : faux positif ;
 *   3. date de naissance du client inconnue : « ajoute la date » ;
 *   4. sinon les elements concordent : a examiner.
 * Prudence : une date ou un pays illisible dans la liste n'exclut jamais.
 * Audit I160 (28 dec. 2026) : meme nom et date qui concorde, ou date encore a
 * comparer, la nationalite seule n'ecarte plus personne. Les listes officielles
 * la donnent souvent de facon incomplete.
 */
export function classerCorrespondance(
  client: { date_naissance: string | null; nationalites: readonly string[] },
  entree: { dates_naissance: readonly string[]; nationalites: readonly string[] },
): Classement {
  if (client.date_naissance) {
    const dates = entree.dates_naissance.map(lireDateListe);
    if (dates.length && dates.every((d) => d !== null) && !dates.some((d) => dateCompatible(client.date_naissance!, d!))) {
      return { decision: "faux_positif", motif: "date_naissance_differente" };
    }
  }
  if (!entree.dates_naissance.length && client.nationalites.length && entree.nationalites.length) {
    const codes = entree.nationalites.map(codePaysDepuisNom);
    if (codes.every((c) => c !== null) && !codes.some((c) => client.nationalites.includes(c!))) {
      return { decision: "faux_positif", motif: "nationalite_differente" };
    }
  }
  if (!client.date_naissance) return { decision: "date_manquante" };
  return { decision: "a_examiner" };
}

// ---------------------------------------------------------------------------
// Lignes de resultat
// ---------------------------------------------------------------------------

export type EtatLigne = "ok" | "a_faire" | "bloquant";
export type CodeControle =
  | "sanctions_ue" | "sanctions_onu" | "sanctions_lu" | "pays_risque" | "ppe" | "piece" | "presse" | "origine_fonds"
  | "fiche" | "rbe" | "personnes_liees";

/** Ordre d'affichage (une ligne par controle). */
export const ORDRE_CONTROLES: readonly CodeControle[] = ["sanctions_ue", "sanctions_onu", "sanctions_lu", "pays_risque", "ppe", "piece", "origine_fonds", "presse", "rbe", "personnes_liees", "fiche"];

/**
 * Une ligne : etat, raison (code traduit a l'ecran), action proposee.
 * Aucun nom : des codes, des references de contact (C-...) et des
 * identifiants de liste (references officielles).
 */
export type LigneControle = {
  code: CodeControle;
  etat: EtatLigne;
  raison: string;
  /** Champs a completer (lien direct vers le champ). */
  champs?: ChampManquant[];
  /** Correspondances a examiner (liste, identifiant officiel). */
  examiner?: { liste: "ue" | "onu"; identifiant: string; score: number }[];
  /** Nombre de faux positifs classes automatiquement. */
  auto?: number;
  /** Contacts lies (societe) qui ne sont pas encore au vert. */
  references?: string[];
  /** Listes ou figure un pays du client. */
  pays?: { code: string; listes: ListePaysRisque[]; source: "nationalite" | "residence" | "banque" }[];
  /** Version de la liste utilisee. */
  version?: string | null;
  /** Date utile (expiration de la piece). */
  date?: string | null;
};

export type EtatSanctions =
  | { disponible: false }
  | {
      disponible: true;
      version: string;
      /** Audit I197 : un nom de la fiche ne peut pas etre compare (lettres non latines, vide). */
      nom_non_lisible?: boolean;
      correspondances: { identifiant: string; score: number; classement: Classement; revue: "faux_positif" | "confirme" | null }[];
    };

export function ligneSanctions(code: "sanctions_ue" | "sanctions_onu", s: EtatSanctions): LigneControle {
  const liste = code === "sanctions_ue" ? "ue" : "onu";
  if (!s.disponible) return { code, etat: "a_faire", raison: "liste_absente" };
  const c = s.correspondances;
  const confirmees = c.filter((x) => x.revue === "confirme");
  if (confirmees.length) return { code, etat: "bloquant", raison: "confirmee", version: s.version, examiner: confirmees.map((x) => ({ liste, identifiant: x.identifiant, score: x.score })) };
  const ouvertes = c.filter((x) => x.revue === null && x.classement.decision !== "faux_positif");
  const auto = c.filter((x) => x.revue === null && x.classement.decision === "faux_positif").length;
  const aExaminer = ouvertes.filter((x) => x.classement.decision === "a_examiner");
  if (aExaminer.length) return { code, etat: "a_faire", raison: "a_examiner", version: s.version, auto, examiner: aExaminer.map((x) => ({ liste, identifiant: x.identifiant, score: x.score })) };
  if (ouvertes.length) return { code, etat: "a_faire", raison: "date_manquante", version: s.version, auto, champs: ["date_naissance"] };
  // Jamais vert tant qu'un nom n'a pas pu etre compare : une personne doit l'ecrire en lettres latines.
  if (s.nom_non_lisible) return { code, etat: "a_faire", raison: "nom_non_lisible", version: s.version, auto };
  return { code, etat: "ok", raison: c.length ? "faux_positifs" : "aucune", version: s.version, auto };
}

/**
 * Resultat d'un filtrage du dossier de conformite (kyc_filtrages) a partir
 * du MEME calcul que la fiche contact : aucune correspondance retenue (faux
 * positifs automatiques ou « Ce n'est pas lui » compris), a examiner (dont
 * « ajoute la date de naissance »), ou confirmee (« C'est lui »). Liste
 * absente : null (rien a enregistrer).
 */
export function resultatFiltrageSanctions(
  code: "sanctions_ue" | "sanctions_onu",
  s: EtatSanctions,
): { resultat: "aucune_correspondance" | "a_examiner" | "confirmee"; meilleur_score: number } | null {
  if (!s.disponible) return null;
  const l = ligneSanctions(code, s);
  const resultat = l.etat === "ok" ? "aucune_correspondance" : l.etat === "bloquant" ? "confirmee" : "a_examiner";
  const meilleur = s.correspondances.reduce((m, c) => Math.max(m, c.score), 0);
  return { resultat, meilleur_score: Math.round(Math.min(1, Math.max(0, meilleur)) * 1000) / 1000 };
}

/**
 * Sanctions du Luxembourg : pas de liste nationale distincte, la loi du
 * 19 decembre 2020 applique les listes de l'Union europeenne et des Nations
 * unies. La ligne est « Couvert » et suit l'etat des deux lignes UE et ONU
 * (la plus grave des deux) : une correspondance a examiner ou confirmee
 * l'est aussi ici. Aucune action propre.
 */
export function ligneSanctionsLu(ue?: Pick<LigneControle, "etat" | "raison"> | null, onu?: Pick<LigneControle, "etat" | "raison"> | null): LigneControle {
  const deux = [ue, onu].filter((x): x is Pick<LigneControle, "etat" | "raison"> => !!x);
  if (deux.some((l) => l.etat === "bloquant")) return { code: "sanctions_lu", etat: "bloquant", raison: "confirmee" };
  if (deux.some((l) => l.etat === "a_faire" && l.raison === "liste_absente")) return { code: "sanctions_lu", etat: "a_faire", raison: "liste_absente" };
  if (deux.some((l) => l.etat === "a_faire")) return { code: "sanctions_lu", etat: "a_faire", raison: "a_examiner" };
  return { code: "sanctions_lu", etat: "ok", raison: "couvert_ue_onu" };
}

export type Vigilance = { fait: boolean };

export function lignePaysRisque(o: { nationalites: readonly string[]; residence: string | null; banque: string | null; societe: boolean; vigilance: Vigilance | null }): LigneControle {
  const pays: NonNullable<LigneControle["pays"]> = [];
  for (const n of o.nationalites) {
    const l = listesDuPays(n);
    if (l.length) pays.push({ code: n, listes: l, source: "nationalite" });
  }
  for (const [code, source] of [[o.residence, "residence"], [o.banque, "banque"]] as const) {
    const l = listesDuPays(code);
    if (code && l.length) pays.push({ code, listes: l, source });
  }
  if (!o.societe && !o.nationalites.length) return { code: "pays_risque", etat: "a_faire", raison: "nationalite_manquante", champs: ["nationalites"] };
  if (!pays.length) return { code: "pays_risque", etat: "ok", raison: "aucun" };
  if (pays.some((p) => p.listes.includes("gafi_appel_action"))) return { code: "pays_risque", etat: "bloquant", raison: "appel_action", pays };
  if (o.vigilance?.fait) return { code: "pays_risque", etat: "ok", raison: "vigilance_faite", pays };
  return { code: "pays_risque", etat: "a_faire", raison: "vigilance", pays };
}

export function lignePpe(reponse: string | null, vigilance: Vigilance | null): LigneControle {
  if (!reponse || reponse === "sans_reponse") return { code: "ppe", etat: "a_faire", raison: "attente_questionnaire" };
  if (reponse === "non") return { code: "ppe", etat: "ok", raison: "non" };
  if (vigilance?.fait) return { code: "ppe", etat: "ok", raison: "vigilance_faite" };
  return { code: "ppe", etat: "a_faire", raison: "vigilance" };
}

/** Piece d'identite presente et non expiree (alerte a 60 jours). */
export function lignePiece(f: { piece_type?: string | null; piece_numero?: string | null; piece_pays?: string | null; piece_expiration?: string | null }, aujourdhui: string): LigneControle {
  if (!f.piece_type || !f.piece_numero || !f.piece_pays || !f.piece_expiration) return { code: "piece", etat: "a_faire", raison: "manquante", champs: ["piece"] };
  if (f.piece_expiration < aujourdhui) return { code: "piece", etat: "bloquant", raison: "expiree", date: f.piece_expiration, champs: ["piece"] };
  const limite = new Date(`${aujourdhui}T12:00:00Z`);
  limite.setUTCDate(limite.getUTCDate() + 60);
  if (f.piece_expiration <= limite.toISOString().slice(0, 10)) return { code: "piece", etat: "ok", raison: "expire_bientot", date: f.piece_expiration };
  return { code: "piece", etat: "ok", raison: "valide", date: f.piece_expiration };
}

export function ligneFonds(f: { origine_fonds?: string | null; origine_fonds_precision?: string | null; banque?: string | null }): LigneControle {
  const champs: ChampManquant[] = [];
  if (!f.origine_fonds || (f.origine_fonds === "autre" && !f.origine_fonds_precision)) champs.push("origine_fonds");
  if (!f.banque) champs.push("banque");
  return champs.length ? { code: "origine_fonds", etat: "a_faire", raison: "manquante", champs } : { code: "origine_fonds", etat: "ok", raison: "renseignee" };
}

export type ResultatPresse = "rien_trouve" | "a_signaler";
/**
 * Presse (13 dec. 2026) : choix ferme. « Rien de negatif » (rien_trouve) :
 * vert, avec la date. « Article negatif trouve » (a_signaler, lien de
 * l'article en note) : a examiner. Valeurs enregistrees inchangees.
 */
export function lignePresse(r: ResultatPresse | null, le?: string | null): LigneControle {
  if (r === "rien_trouve") return { code: "presse", etat: "ok", raison: "rien_trouve", date: le ?? null };
  if (r === "a_signaler") return { code: "presse", etat: "a_faire", raison: "a_examiner", date: le ?? null };
  return { code: "presse", etat: "a_faire", raison: "a_faire" };
}

/**
 * Note du controle de presse : lien de l'article en premiere ligne (depuis
 * le 13 dec. 2026), puis l'ancienne note libre eventuelle, gardee telle
 * quelle (rien n'est perdu).
 */
export function notePresse(note: string | null | undefined): { lien: string | null; ancienne: string | null } {
  const s = String(note ?? "").trim();
  if (!s) return { lien: null, ancienne: null };
  const [premiere, ...reste] = s.split("\n");
  const lien = lienArticleValide(premiere);
  if (!lien) return { lien: null, ancienne: s };
  const ancienne = reste.join("\n").trim();
  return { lien, ancienne: ancienne || null };
}

/** Note a enregistrer : nouveau lien (ou aucun) suivi de l'ancienne note libre. */
export function composerNotePresse(lien: string | null, noteExistante: string | null | undefined): string | null {
  const ancienne = notePresse(noteExistante).ancienne;
  return [lien, ancienne].filter(Boolean).join("\n") || null;
}

/** Lien d'un article de presse : adresse web http(s) complete, 2 000 caracteres au plus. */
export function lienArticleValide(v: unknown): string | null {
  const s = typeof v === "string" ? v.trim() : "";
  if (!s || s.length > 2000 || /\s/.test(s)) return null;
  try {
    const u = new URL(s);
    if (u.protocol !== "https:" && u.protocol !== "http:") return null;
    if (!/^[^.]+(\.[^.]+)+$/.test(u.hostname) || u.username || u.password) return null;
    return u.href;
  } catch {
    return null;
  }
}

export function ligneRbe(depose: boolean): LigneControle {
  return depose ? { code: "rbe", etat: "ok", raison: "depose" } : { code: "rbe", etat: "a_faire", raison: "a_deposer" };
}

/** Personnes liees a une societe : chacune doit etre au vert. */
export function lignePersonnesLiees(personnes: { reference: string; vert: boolean }[], manquent: boolean): LigneControle {
  if (manquent) return { code: "personnes_liees", etat: "a_faire", raison: "a_ajouter", champs: ["representants", "beneficiaires"] };
  const pasVertes = personnes.filter((p) => !p.vert).map((p) => p.reference);
  return pasVertes.length ? { code: "personnes_liees", etat: "a_faire", raison: "a_controler", references: pasVertes } : { code: "personnes_liees", etat: "ok", raison: "toutes_vertes" };
}

export function ligneFiche(manquants: ChampManquant[]): LigneControle {
  return manquants.length ? { code: "fiche", etat: "a_faire", raison: "incomplete", champs: manquants } : { code: "fiche", etat: "ok", raison: "complete" };
}

export function trierLignes(l: LigneControle[]): LigneControle[] {
  return [...l].sort((a, b) => ORDRE_CONTROLES.indexOf(a.code) - ORDRE_CONTROLES.indexOf(b.code));
}

/** « Client valide » possible seulement si plus aucune ligne n'est orange ou rouge. */
export function validationPossible(lignes: readonly LigneControle[]): boolean {
  return lignes.length > 0 && lignes.every((l) => l.etat === "ok");
}

export function pireEtat(lignes: readonly LigneControle[]): EtatLigne {
  if (lignes.some((l) => l.etat === "bloquant")) return "bloquant";
  if (lignes.some((l) => l.etat === "a_faire")) return "a_faire";
  return "ok";
}

/** Plus de 30 jours depuis le dernier controle : a relancer (avant l'acte). */
export function controleAncien(faitLe: string | null, maintenant: Date, jours = 30): boolean {
  if (!faitLe) return false;
  const t = new Date(faitLe).getTime();
  return Number.isFinite(t) && maintenant.getTime() - t > jours * 86400000;
}

// ---------------------------------------------------------------------------
// « C'est lui » : e-mail au ministere des Finances, objet sans nom
// ---------------------------------------------------------------------------

export const ADRESSE_SANCTIONS = "sanctions@fi.etat.lu";
export const LIEN_GOAML = "https://justice.public.lu/fr/organisation-justice/crf/goaml.html";

/**
 * Objet du message : neutre, avec la reference C-... seulement (audit G10,
 * 28 dec. 2026). Un objet n'est pas chiffre et se lit sur un telephone
 * verrouille : ni nom, ni le mot « sanctions ». Aucune source du projet
 * n'indique un objet impose par le ministere (question posee a Julien).
 */
export function objetMailSanctions(reference: string): string {
  return /^C-\d{4}-\d{4,}$/.test(reference) ? `MAPA Property, dossier ${reference}` : "MAPA Property";
}

export function mailtoSanctions(reference: string): string {
  return `mailto:${ADRESSE_SANCTIONS}?subject=${encodeURIComponent(objetMailSanctions(reference))}`;
}

// ---------------------------------------------------------------------------
// Presse : adresse de recherche construite DANS LE NAVIGATEUR au clic
// ---------------------------------------------------------------------------

export function lienPresse(prenom: string, nom: string, langue: "fr" | "en" | "de" = "fr"): string {
  const q = `"${[prenom, nom].map((x) => x.trim()).filter(Boolean).join(" ")}"`;
  const pays = { fr: "FR", en: "GB", de: "DE" }[langue];
  return `https://news.google.com/search?q=${encodeURIComponent(q)}&hl=${langue}&gl=${pays}&ceid=${pays}:${langue}`;
}

/**
 * Personnes exposees (15 dec. 2026) : recherche Google construite DANS LE
 * NAVIGATEUR au clic, comme celle de la presse (le nom ne passe jamais par
 * le serveur ni par une IA). Requete fixe :
 * "prenom nom" ministre OR depute OR ambassadeur OR juge OR maire OR "conseil d'administration".
 */
export const TERMES_RECHERCHE_PPE = `ministre OR député OR ambassadeur OR juge OR maire OR "conseil d'administration"`;
export function lienRecherchePpe(prenom: string, nom: string): string {
  const q = `"${[prenom, nom].map((x) => x.trim()).filter(Boolean).join(" ")}" ${TERMES_RECHERCHE_PPE}`;
  return `https://www.google.com/search?q=${encodeURIComponent(q)}`;
}
