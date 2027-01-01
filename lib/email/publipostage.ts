// E-mails clients (16 dec. 2026) : publipostage. Remplit la salutation et
// les passages entre crochets des modeles valides depuis la fiche du contact
// (type de bien, commune, reference, affaire conclue). Code seulement, jamais
// une IA. Fonctions pures, sans acces a la base (testees par
// scripts/test-emails-crm.mts).
//
// Les crochets sont reconnus par leur texte valide (lib/email/modeles-emails.json) :
// chaque passage a un « genre » (forme grammaticale), le meme dans les 4
// langues. Seuls deux noms precis sont declines (maison, appartement, les
// exemples des textes valides) ; tout autre type de bien devient le mot
// general des textes valides (bien, property, Immobilie, Immobilie).
// Donnee manquante pour un passage obligatoire : le contact est ecarte avec
// la raison (jamais de texte invente).
import { avecAnnee, CHAMP_CROCHETS, estChampLibre, modele,TEXTES_EMAIL, type LangueEmail } from "@/lib/email/modeles-clients";
import { EMAIL_CLIENT_COLORS as C, emailClient, escapeHtml as esc, type BlocCorps, type ChoixContact } from "@/lib/email/layout";

// ---------------------------------------------------------------------------
// Salutation
// ---------------------------------------------------------------------------

export type Civilite = "madame" | "monsieur" | null;
export type PourSalutation = { civilite: Civilite; nom: string | null; prenom: string | null; saluerPrenom: boolean; typeContact?: string };

/**
 * Formelle (civilite + nom) ; par le prenom si la case est cochee et le
 * prenom connu ; « Bonjour, » si la civilite manque (jamais devinee).
 */
export function salutation(l: LangueEmail, c: PourSalutation): string {
  const s = TEXTES_EMAIL.salutations;
  const prenom = (c.prenom ?? "").trim();
  const nom = (c.nom ?? "").trim();
  if (c.saluerPrenom && prenom && c.typeContact !== "societe") return s.prenom[l].replace("{Prenom}", prenom);
  if (c.civilite && nom && c.typeContact !== "societe") {
    const [madame, monsieur] = /\{([^|}]+)\|([^}]+)\}/.exec(s.formel[l])!.slice(1);
    return s.formel[l].replace(/\{[^|}]+\|[^}]+\}/, c.civilite === "madame" ? madame : monsieur).replace("{Nom}", nom);
  }
  return s.sans_civilite[l];
}

// ---------------------------------------------------------------------------
// Noms et articles
// ---------------------------------------------------------------------------

export type NomBien = "maison" | "appartement" | "bien";
/** Type de bien du CRM vers le nom employe dans l'e-mail. */
export const nomBienDe = (type: string | null | undefined): NomBien => (type === "maison" || type === "appartement" ? type : "bien");

type Genre = "m" | "f" | "n";
const NOMS: Record<NomBien, { fr: [string, Genre]; en: string; de: [string, string, Genre]; lb: [string, Genre] }> = {
  maison: { fr: ["maison", "f"], en: "house", de: ["Haus", "Hauses", "n"], lb: ["Haus", "n"] },
  appartement: { fr: ["appartement", "m"], en: "apartment", de: ["Wohnung", "Wohnung", "f"], lb: ["Appartement", "m"] },
  bien: { fr: ["bien", "m"], en: "property", de: ["Immobilie", "Immobilie", "f"], lb: ["Immobilie", "f"] },
};

/** Commune dans la langue : la Ville de Luxembourg a son nom propre a chaque langue. */
export function communeEn(l: LangueEmail, commune: string): { nom: string; prep: string } {
  const ville = /^luxembourg(-ville)?$/i.test(commune.trim());
  if (l === "fr") return { nom: ville ? "Luxembourg-Ville" : commune, prep: "à" };
  if (l === "en") return { nom: ville ? "Luxembourg City" : commune, prep: "in" };
  if (l === "de") return { nom: ville ? "Luxemburg-Stadt" : commune, prep: "in" };
  return ville ? { nom: "der Stad", prep: "an" } : { nom: commune, prep: "zu" };
}
const lieu = (l: LangueEmail, commune: string | null) => {
  if (!commune) return "";
  const c = communeEn(l, commune);
  return ` ${c.prep} ${c.nom}`;
};
const voyelle = (s: string) => /^[aeiouyAEIOUYà-ÿ]/.test(s);

type Forme = "indef" | "indef_de" | "dat_indef" | "poss_nom" | "poss_dat" | "poss_gen" | "def_ref";

/** Groupe nominal decline : « une maison », « d'une maison », « Ihres Hauses », « Ärem Haus »... */
function groupe(l: LangueEmail, n: NomBien, f: Forme): string {
  const N = NOMS[n];
  if (l === "fr") {
    const [mot, g] = N.fr;
    const un = g === "f" ? "une" : "un";
    if (f === "indef" || f === "dat_indef") return `${un} ${mot}`;
    if (f === "indef_de") return `d'${un} ${mot}`;
    if (f === "def_ref") return voyelle(mot) ? `l'${mot}` : `${g === "f" ? "la" : "le"} ${mot}`;
    return `votre ${mot}`;
  }
  if (l === "en") {
    const a = voyelle(N.en) ? "an" : "a";
    if (f === "indef" || f === "dat_indef") return `${a} ${N.en}`;
    if (f === "indef_de") return `for ${a} ${N.en}`;
    if (f === "def_ref") return `the ${N.en}`;
    return `your ${N.en}`;
  }
  if (l === "de") {
    const [mot, gen, g] = N.de;
    const fem = g === "f";
    if (f === "indef" || f === "indef_de") return `${fem ? "eine" : "ein"} ${mot}`;
    if (f === "dat_indef") return `${fem ? "einer" : "einem"} ${mot}`;
    if (f === "poss_nom") return `${fem ? "Ihre" : "Ihr"} ${mot}`;
    if (f === "poss_dat") return `${fem ? "Ihrer" : "Ihrem"} ${mot}`;
    if (f === "poss_gen") return `${fem ? "Ihrer" : "Ihres"} ${gen}`;
    return `${fem ? "der" : "des"} ${gen}`;
  }
  const [mot, g] = N.lb;
  const fem = g === "f";
  if (f === "indef" || f === "indef_de") return `${fem ? "eng" : "en"} ${mot}`;
  if (f === "dat_indef") return `${fem ? "enger" : "engem"} ${mot}`;
  if (f === "poss_nom") return `${fem ? "Är" : g === "m" ? "Ären" : "Äert"} ${mot}`;
  if (f === "poss_dat" || f === "poss_gen") return `${fem ? "Ärer" : "Ärem"} ${mot}`;
  return `${fem ? "der" : "dem"} ${mot}`;
}

// ---------------------------------------------------------------------------
// Passages entre crochets : genre de chaque passage, par modele
// ---------------------------------------------------------------------------

/** Genre des passages, dans l'ordre ou ils apparaissent (objet puis paragraphes), le meme dans les 4 langues. */
export type GenreChamp =
  | "demande_ref" // la maison a Steinfort, ref. 1234
  | "recherche_de" // d'une maison a Steinfort (objet recherche d'achat)
  | "recherche" // une maison a Steinfort
  | "location_de" // d'un appartement a Luxembourg-Ville (objet location, selection)
  | "location" // un appartement a Luxembourg-Ville (eine Wohnung zur Miete)
  | "vend_gen" // votre maison a Mamer (avis de valeur)
  | "vend_commune" // a Steinfort
  | "vend_indef" // une maison a Steinfort (acquereurs du secteur)
  | "vend_nom" // votre appartement a Esch (bailleur)
  | "affaire_court" // votre maison (objet anniversaire)
  | "affaire_gen" // votre maison a Bertrange
  | "affaire_action" // la vente de votre appartement a Dudelange
  | "lien_avis" // lien vers l'avis Google
  | "secteur" // votre secteur, Strassen
  | "liste_biens" // [LISTE_BIENS]
  | "document"; // [document manquant] : nom du papier, dans la langue de l'e-mail

export const GENRES_PAR_MODELE: Readonly<Record<string, readonly GenreChamp[]>> = {
  "suivi-demande": ["demande_ref"],
  "recherche-achat": ["recherche_de", "recherche"],
  "recherche-location": ["location_de", "location"],
  "avis-de-valeur": ["vend_gen"],
  "acquereurs-secteur": ["vend_commune", "vend_indef"],
  bailleur: ["vend_nom"],
  anniversaire: ["affaire_court", "affaire_gen"],
  "avis-google": ["affaire_action", "lien_avis"],
  rentree: ["secteur"],
  selection: ["location_de", "liste_biens"],
  "relance-vendeur": ["vend_gen"],
  "piece-manquante": ["document"],
};

/** Passages valides (texte exact du JSON) vers leur genre, pour un modele et une langue. */
export function passagesValides(id: string, l: LangueEmail): Map<string, GenreChamp> {
  const m = modele(id);
  const out = new Map<string, GenreChamp>();
  if (!m) return out;
  const genres = GENRES_PAR_MODELE[id] ?? [];
  // Passages dans l'ordre (objet puis paragraphes) ; le meme passage peut revenir
  // (objet et paragraphe identiques en allemand) : il garde le genre de sa premiere place.
  // Champs libres ([prénom], [commune du bien]) : remplis par leur nom, jamais par leur place.
  const parOrdre = [m.objet[l], ...m.paragraphes[l]].flatMap((t) => [...t.matchAll(CHAMP_CROCHETS)].map((x) => x[1])).filter((p) => !estChampLibre(p));
  parOrdre.forEach((p, i) => {
    if (!out.has(p) && genres[i]) out.set(p, genres[i]);
  });
  return out;
}

// ---------------------------------------------------------------------------
// Donnees du contact utiles au remplissage
// ---------------------------------------------------------------------------

export type AffaireConclue = { type: "vente" | "location"; role: "vendeur" | "acquereur" | "bailleur" | "locataire" | "mandataire"; typeBien: string | null; commune: string | null };

export type DonneesContact = PourSalutation & {
  langue: LangueEmail;
  /** Recherche : premier type et premiere commune. */
  recherche: { type: string | null; commune: string | null };
  /** Ce qu'il vend ou loue : type et commune. */
  vend: { type: string | null; commune: string | null };
  /** Derniere demande : type du bien, commune, reference. */
  demande: { type: string | null; commune: string | null; reference: string | null } | null;
  /** Derniere affaire conclue (vente, achat, location). */
  affaire: AffaireConclue | null;
  /** Commune de l'adresse, pour le secteur. */
  communeAdresse: string | null;
  /** Document a demander (piece-manquante), deja dans la langue de l'e-mail ; absent d'un envoi groupe. */
  document?: string | null;
};

export type RaisonEcart = "commune_manquante" | "affaire_manquante" | "demande_manquante" | "location_non_traduite" | "champ_inconnu" | "biens_manquants" | "document_manquant";

function remplir(g: GenreChamp, l: LangueEmail, d: DonneesContact): string | { ecarte: RaisonEcart } {
  const ref = (r: string | null) => (r ? `, ${l === "fr" ? "réf." : l === "en" ? "ref." : "Ref."} ${r}` : "");
  switch (g) {
    case "demande_ref": {
      const x = d.demande;
      if (!x) return { ecarte: "demande_manquante" };
      return `${groupe(l, nomBienDe(x.type), "def_ref")}${lieu(l, x.commune)}${ref(x.reference)}`;
    }
    case "recherche_de":
      return `${groupe(l, nomBienDe(d.recherche.type), "indef_de")}${lieu(l, d.recherche.commune)}`;
    case "recherche":
      return `${groupe(l, nomBienDe(d.recherche.type), "indef")}${lieu(l, d.recherche.commune)}`;
    case "location_de": {
      const n = nomBienDe(d.recherche.type);
      const x = l === "de" ? `nach ${groupe(l, n, "dat_indef")}` : l === "lb" ? `no ${groupe(l, n, "dat_indef")}` : groupe(l, n, "indef_de");
      return `${x}${lieu(l, d.recherche.commune)}`;
    }
    case "location":
      return `${groupe(l, nomBienDe(d.recherche.type), "indef")}${l === "de" ? " zur Miete" : ""}${lieu(l, d.recherche.commune)}`;
    case "vend_gen":
      return `${groupe(l, nomBienDe(d.vend.type), "poss_gen")}${lieu(l, d.vend.commune)}`;
    case "vend_commune":
      return d.vend.commune ? lieu(l, d.vend.commune).trim() : { ecarte: "commune_manquante" };
    case "vend_indef":
      return `${groupe(l, nomBienDe(d.vend.type), "indef")}${lieu(l, d.vend.commune)}`;
    case "vend_nom":
      return `${groupe(l, nomBienDe(d.vend.type), "poss_nom")}${lieu(l, d.vend.commune)}`;
    case "affaire_court":
      return d.affaire ? groupe(l, nomBienDe(d.affaire.typeBien), "poss_dat") : { ecarte: "affaire_manquante" };
    case "affaire_gen":
      return d.affaire ? `${groupe(l, nomBienDe(d.affaire.typeBien), "poss_gen")}${lieu(l, d.affaire.commune)}` : { ecarte: "affaire_manquante" };
    case "affaire_action": {
      const a = d.affaire;
      if (!a) return { ecarte: "affaire_manquante" };
      const n = nomBienDe(a.typeBien);
      const achat = a.role === "acquereur";
      if (a.type === "location") {
        // Allemand et luxembourgeois : la phrase validee (« beim [...] ») n'a pas de forme pour une location.
        if (l === "de" || l === "lb") return { ecarte: "location_non_traduite" };
        return `${l === "fr" ? "la location de" : "the rental of"} ${groupe(l, n, "poss_gen")}${lieu(l, a.commune)}`;
      }
      if (l === "fr") return `${achat ? "l'achat de" : "la vente de"} ${groupe(l, n, "poss_gen")}${lieu(l, a.commune)}`;
      if (l === "en") return `${achat ? "the purchase of" : "the sale of"} ${groupe(l, n, "poss_gen")}${lieu(l, a.commune)}`;
      if (l === "de") return `${achat ? "Kauf" : "Verkauf"} ${groupe(l, n, "poss_gen")}${lieu(l, a.commune)}`;
      return `${achat ? "Kaf" : "Verkaf"} vun ${groupe(l, n, "poss_dat")}${lieu(l, a.commune)}`;
    }
    case "secteur": {
      const c = d.recherche.commune ?? d.vend.commune ?? d.communeAdresse;
      if (!c) return { ecarte: "commune_manquante" };
      const nom = communeEn(l, c).nom.replace(/^der Stad$/, "Stad");
      return `${l === "fr" ? "votre secteur" : l === "en" ? "your area" : l === "de" ? "Ihre Gegend" : "Är Regioun"}, ${nom}`;
    }
    case "document":
      return d.document ? d.document : { ecarte: "document_manquant" };
    case "lien_avis":
    case "liste_biens":
      return ""; // Blocs construits a part (lien, liste des biens).
  }
}

// ---------------------------------------------------------------------------
// Champs libres (24 dec. 2026) : [prénom] et [commune du bien]
// ---------------------------------------------------------------------------

/** Prenom pour l'e-mail : jamais pour une societe. */
export const prenomPourEmail = (d: Pick<DonneesContact, "prenom" | "typeContact">): string => (d.typeContact === "societe" ? "" : (d.prenom ?? "").trim());

/** Commune du bien : affaire conclue, sinon derniere demande, bien vendu ou loue, recherche. */
export function communeDuBien(d: DonneesContact): string | null {
  return d.affaire?.commune ?? d.demande?.commune ?? d.vend.commune ?? d.recherche.commune ?? null;
}

/**
 * Remplit [prénom] et [commune du bien]. Donnee absente : le champ
 * disparait avec ce qui l'annonce (virgule, preposition), sans laisser de
 * trou : « Joyeux Noël, [prénom] ! » devient « Joyeux Noël ! » ; « projet à
 * [commune du bien] a été » devient « projet a été ».
 */
export function remplirChampsLibres(t: string, l: LangueEmail, d: DonneesContact): string {
  const commune = communeDuBien(d);
  const valeurs: Record<string, string> = { "prénom": prenomPourEmail(d), "commune du bien": commune ? communeEn(l, commune).nom : "" };
  return t.replace(/(,[ \u00a0]*|[ \u00a0]+(?:à|au|in|an|zu|en)[ \u00a0]+|[ \u00a0]+)?\[(prénom|commune du bien)\]/g, (_, avant: string | undefined, champ: string) => {
    const v = valeurs[champ];
    return v ? `${avant ?? ""}${v}` : "";
  });
}

/** Premier paragraphe qui tient lieu de salutation : court, avec [prénom], finit par une virgule. */
export const estLigneSalutation = (p: string | undefined): boolean => !!p && p.includes("[prénom]") && /,\s*$/.test(p) && p.trim().length <= 60;

export type BienSelection = { titre: string; prix: string; lien: string; photo: string | null };

export type EmailRempli = { objet: string; paragraphes: BlocCorps[]; salutation: string };

/**
 * Remplit un texte de modele (objet et paragraphes, valides ou modifies
 * par Julien) pour un contact. Un passage entre crochets inconnu ou une
 * donnee obligatoire manquante : contact ecarte avec la raison.
 */
export function remplirModele(id: string, l: LangueEmail, texteBrut: { objet: string; paragraphes: readonly string[] }, d: DonneesContact, opts: { biens?: readonly BienSelection[] } = {}): { ok: true; email: EmailRempli } | { ok: false; raison: RaisonEcart } {
  const passages = passagesValides(id, l);
  // Salutation ecrite dans le texte (« Bonjour [prénom], ») : prenom connu, elle remplace la salutation automatique ;
  // sinon la salutation automatique reste (formelle, ou « Bonjour, »).
  let saluer = salutation(l, d);
  let paras = [...texteBrut.paragraphes];
  if (estLigneSalutation(paras[0])) {
    if (prenomPourEmail(d)) saluer = remplirChampsLibres(paras[0], l, d).trim();
    paras = paras.slice(1);
  }
  const texte = { objet: remplirChampsLibres(texteBrut.objet, l, d), paragraphes: paras.map((p) => remplirChampsLibres(p, l, d)) };
  let ecart: RaisonEcart | null = null;
  const valeur = (p: string): string => {
    const g = passages.get(p);
    if (!g) {
      ecart ??= "champ_inconnu";
      return "";
    }
    const r = remplir(g, l, d);
    if (typeof r !== "string") {
      ecart ??= r.ecarte;
      return "";
    }
    return r;
  };
  const objet = texte.objet.replace(CHAMP_CROCHETS, (_, p: string) => valeur(p));
  const paragraphes: BlocCorps[] = [];
  for (const brut of texte.paragraphes) {
    const g = /^\s*\[([^\]]+)\]\s*$/.exec(brut);
    if (g && passages.get(g[1]) === "liste_biens") {
      if (!opts.biens?.length) return { ok: false, raison: "biens_manquants" };
      paragraphes.push(listeBiens(opts.biens));
      continue;
    }
    const lien = [...brut.matchAll(CHAMP_CROCHETS)].find((x) => passages.get(x[1]) === "lien_avis");
    if (lien) {
      paragraphes.push(paragrapheAvecLien(brut, lien[1], TEXTES_EMAIL.avis_google, valeur));
      continue;
    }
    paragraphes.push(brut.replace(CHAMP_CROCHETS, (_, p: string) => valeur(p)));
  }
  if (ecart) return { ok: false, raison: ecart };
  return { ok: true, email: { objet, paragraphes, salutation: saluer } };
}

/** Paragraphe avec le lien de l'avis : texte du passage en lien dore (HTML), adresse a la place (texte). */
function paragrapheAvecLien(brut: string, passage: string, url: string, valeur: (p: string) => string): BlocCorps {
  const [avant, apres] = brut.split(`[${passage}]`);
  const fill = (s: string) => s.replace(CHAMP_CROCHETS, (_, p: string) => valeur(p));
  const a = fill(avant ?? "");
  const b = fill(apres ?? "");
  return {
    html: `<p style="margin:0 0 16px 0">${esc(a)}<a href="${esc(url)}" style="color:${C.orLien};font-weight:600;text-decoration:underline">${esc(passage)}</a>${esc(b)}</p>`,
    texte: `${a}${url}${b}`,
  };
}

/** Liste des biens (modele « selection ») : photo, titre, prix, lien vers la page du bien, en tableau e-mail. */
export function listeBiens(biens: readonly BienSelection[]): BlocCorps {
  const lignes = biens.map((b) => {
    const photo = b.photo
      ? `<td width="120" style="padding:0 14px 0 0;vertical-align:top"><a href="${esc(b.lien)}"><img src="${esc(b.photo)}" width="120" height="80" alt="${esc(b.titre)}" style="display:block;border:0;width:120px;height:80px;border-radius:8px;object-fit:cover"></a></td>`
      : "";
    return `<tr><td style="padding:0 0 14px 0"><table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%"><tr>${photo}<td style="vertical-align:top;font-size:15px;line-height:1.45"><a href="${esc(b.lien)}" style="color:${C.texte};font-weight:600;text-decoration:none">${esc(b.titre)}</a><br><span style="color:${C.nom}">${esc(b.prix)}</span><br><a href="${esc(b.lien)}" style="color:${C.orLien};font-size:14px;text-decoration:underline">${esc(b.lien.replace(/^https:\/\//, ""))}</a></td></tr></table></td></tr>`;
  });
  return {
    html: `<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="margin:0 0 6px 0">${lignes.join("")}</table>`,
    texte: biens.map((b) => `${b.titre}, ${b.prix}\n${b.lien}`).join("\n\n"),
  };
}

// ---------------------------------------------------------------------------
// E-mail complet d'un modele pour un contact
// ---------------------------------------------------------------------------

export type EmailCompose = { objet: string; text: string; html: string };

/**
 * Modele rempli puis mis en page (lib/email/layout.ts) : salutation,
 * paragraphes, phrase de disponibilite, question et deux choix (tous les
 * e-mails), formule, signature, bandeau des fetes, mentions grises.
 */
export function composerEmail(
  id: string,
  l: LangueEmail,
  texte: { objet: string; paragraphes: readonly string[] },
  d: DonneesContact,
  liens: ChoixContact,
  opts: { biens?: readonly BienSelection[] } = {},
): { ok: true; email: EmailCompose } | { ok: false; raison: RaisonEcart } {
  const m = modele(id);
  if (!m) return { ok: false, raison: "champ_inconnu" };
  const r = remplirModele(id, l, texte, d, opts);
  if (!r.ok) return r;
  const bandeau = m.bandeau_gif ? { chemin: m.bandeau_gif, alt: avecAnnee(id, m.bandeau_alt?.[l] ?? "") } : null;
  const e = emailClient({
    lang: l,
    salutation: r.email.salutation,
    paragraphes: r.email.paragraphes,
    disponibilite: true,
    // suivi-demande : le texte annonce deja les deux choix, pas de question grise.
    choix: { ...liens, question: !m.boutons_garder_contact },
    bandeau,
  });
  return { ok: true, email: { objet: r.email.objet, text: e.text, html: e.html } };
}
