// Trois barrieres avant tout appel a une IA (serie 4, 26 dec. 2026).
// Fonctions pures, appelees par le point de passage unique
// (lib/ia/passerelle.ts, preparerEnvoi) sur CHAQUE champ envoye, avant tout
// nettoyage. Une barriere ne masque rien : elle BLOQUE l'envoi et dit quel
// passage est en cause. Zero appel vers l'IA.
//   1. formule qui introduit une personne (« Madame », « Herr », « appelez »,
//      « famille »...) suivie d'un mot ;
//   2. nom d'un contact de la base (comparaison faite ici, cote serveur ;
//      les noms viennent de lib/ia/contacts-base.ts et ne sortent jamais) ;
//   3. telephone, e-mail, IBAN, adresse exacte, numero cadastral, date de
//      naissance.
// Majuscules et accents ne comptent pas.
import { cleMot, DONNEES_PAR_TYPE, NOMS_FREQUENTS, PARTICULE, PAS_UN_NOM } from "@/lib/ia/nettoyage";
import { MOTS_COURANTS } from "@/lib/ia/mots-courants";
import { trouverTelephones } from "@/lib/ia/telephones";
import { LU_PLACES } from "@/lib/geo/lu-localities";

export type Barriere = "formule" | "contact" | "donnee";
/**
 * Passage en cause : `passage` est montre a Julien sur l'ecran d'apercu de
 * l'admin, jamais ecrit dans un journal. `mot` : ce qu'il peut masquer.
 */
export type Blocage = { barriere: Barriere; type: string; passage: string; mot: string };

/**
 * Meme longueur que le texte d'origine (les positions restent valables) :
 * minuscules, accents retires lettre par lettre.
 */
function plier(texte: string): string {
  let out = "";
  for (const c of texte) {
    const b = c.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
    out += b.length === c.length ? b : c.toLowerCase().length === c.length ? c.toLowerCase() : c;
  }
  return out;
}

/** Quelques mots autour du passage, pour que Julien le retrouve. */
function extrait(texte: string, debut: number, fin: number): string {
  const avant = texte.slice(Math.max(0, debut - 25), debut).replace(/^\S*\s/, "");
  const apres = texte.slice(fin, fin + 25).replace(/\s\S*$/, "");
  return `${debut > 25 ? "…" : ""}${avant}${texte.slice(debut, fin)}${apres}${fin + 25 < texte.length ? "…" : ""}`.replace(/\s+/g, " ").trim();
}

// ------------------------------------------------------------ barriere 1

/**
 * Civilites : apres elles, tout mot qui peut etre un nom bloque, meme un mot
 * courant (« Frau Zimmer », « Madame Klein »).
 */
const CIVILITES = [
  "monsieur", "madame", "mademoiselle", "mme", "mlle", "messieurs", "mesdames",
  "herr", "herrn", "frau", "har", "madamm", "mister", "missus",
  "mr", "mrs", "ms", "dr",
  // Controle neutre (serie 4) : civilites d'autres langues de la clientele.
  "mevrouw", "meneer", "signora", "signore", "senora", "senor", "senhora", "senhor",
];
/** « M. », « Mr. », « Hr. », « Fr. » : abreviations a point, jamais apres un nombre (« 120 m. »). */
const ABREVIATIONS = ["m", "mr", "mrs", "ms", "hr", "fr", "dr"];
/**
 * Autres formules qui introduisent une personne : apres elles, un mot
 * courant n'est pas un nom (« famille nombreuse », « contact form »).
 */
const AUTRES_FORMULES = [
  // fr
  "appelez", "appeler", "appelle", "appelles", "contactez", "contacter", "contact", "demandez", "demander", "joignez", "joindre", "telephonez", "telephoner", "telephonez a",
  "famille", "familles", "interlocuteur", "interlocutrice", "proprietaire", "proprietaires", "vendeur", "vendeuse", "bailleur", "bailleresse",
  "cordialement", "salutations", "bien a vous",
  // Controle neutre (serie 4) : fautes de frappe courantes, vendeur annonce, couple.
  "apelez", "appellez", "apellez", "apeler", "contatez", "contacez", "contacte",
  "vendu par", "vendue par", "vendus par", "vendues par", "propose par", "proposee par", "aupres de", "merci a", "epoux", "epouse", "conjoint", "conjointe",
  // en
  "call", "call me", "ask", "ask for", "owner", "landlord", "seller", "family", "miss", "sir", "regards", "kind regards", "best regards",
  "sold by", "offered by", "listed by", "thanks to", "husband", "wife",
  // de
  "familie", "kontakt", "kontaktieren sie", "rufen sie", "fragen sie", "fragen sie nach", "wenden sie sich an", "eigentumer", "eigentumerin", "besitzer", "besitzerin",
  "vermieter", "vermieterin", "verkaufer", "verkauferin", "ansprechpartner", "ansprechpartnerin", "verkauft von", "angeboten von", "eheleute", "ehepaar", "ehemann", "ehefrau", "mit freundlichen grussen", "viele grusse", "liebe grusse", "beste grusse", "grusse",
];
/**
 * Presentations : le nom suit a coup sur, tout mot bloque. Motifs ecrits
 * pour le texte replie (minuscules, sans accent).
 */
const PRESENTATIONS = [
  "je\\s+m['’\\s]?\\s*appelle", "mon\\s+(?:nom|prenom)\\s+(?:est|c['’]est)", "je\\s+me\\s+(?:nomme|prenomme)", "moi\\s+c['’]\\s*est",
  "nom\\s+de\\s+famille\\s*:?", "nom\\s*:", "prenom\\s*:", "name\\s*:", "de\\s+la\\s+part\\s+de", "signee?\\s+par", "signee?\\s*:",
  "signed(?:\\s+by)?", "my\\s+name\\s+is", "my\\s+name['’]s", "i['’]m\\s+called",
  "ich\\s+hei(?:ß|ss)e", "mein\\s+(?:vor|nach|familien)?name\\s+(?:ist|lautet)", "ech\\s+heeschen", "m[äa]in\\s+numm\\s+ass",
].join("|");

const echapper = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const motif = (l: readonly string[]) => [...new Set(l.map((x) => plier(x)))].sort((a, b) => b.length - a.length).map((x) => echapper(x).replace(/ /g, "\\s+").replace(/'/g, "['’]?\\s*")).join("|");

type Formule = { re: RegExp; sorte: "civilite" | "autre" | "presentation"; brut?: boolean };
const FORMULES: Formule[] = [
  { re: new RegExp(`(?<![\\p{L}\\d])(?:${PRESENTATIONS})(?![\\p{L}])`, "gu"), sorte: "presentation" },
  { re: new RegExp(`(?<![\\p{L}\\d])(?<!\\d\\s?)(?:${motif(CIVILITES)})\\.?(?![\\p{L}])`, "gu"), sorte: "civilite" },
  { re: new RegExp(`(?<![\\p{L}\\d])(?<!\\d\\s?)(?:${motif(ABREVIATIONS)})\\.`, "gu"), sorte: "civilite" },
  { re: new RegExp(`(?<![\\p{L}\\d])(?:${motif(AUTRES_FORMULES)})(?![\\p{L}])`, "gu"), sorte: "autre" },
  // Controle neutre (serie 4) : « M Kronsteg », M majuscule seul devant un
  // mot a majuscule, lu sur le texte d'origine (« 120 m jardin » passe).
  { re: /(?<![\p{L}\d])(?<!\d\s?)M(?=[ \t]+\p{Lu})/gu, sorte: "civilite", brut: true },
];

/**
 * Barriere 1 : une formule qui introduit une personne, suivie d'un mot qui
 * peut etre un nom. Sur le texte replie (minuscules, sans accent).
 * Ne bloque pas : un mot outil (« contactez-nous », « Madame et Monsieur »),
 * un repere de mot masque par Julien ([[R1]]), et apres une formule qui
 * n'est pas une civilite, un mot courant qui n'est pas aussi un prenom ou un
 * nom frequent (« famille nombreuse » passe, « appelez pierre » bloque).
 */
export function barriereFormule(texte: string): Blocage | null {
  const p = plier(texte);
  for (const { re, sorte, brut } of FORMULES) {
    for (const f of (brut ? texte : p).matchAll(re)) {
      let i = (f.index ?? 0) + f[0].length;
      for (let essai = 0; essai < 2; essai++) {
        // Controle neutre (serie 4) : point colle au nom accepte (« Mme.Kronsteg »).
        const sep = /^\.?[ \t]*(?:[:,\-–][ \t]*)?\n?[ \t]*/.exec(p.slice(i))?.[0] ?? "";
        const m = /^\p{L}[\p{L}'’.-]*/u.exec(p.slice(i + sep.length));
        if (!m) break;
        const debut = i + sep.length;
        // « d'Wiltz » : la particule colle au nom.
        const dp = /^d['’](?=\p{L}{2,})/u.exec(m[0]);
        if (dp) { i = debut + dp[0].length; continue; }
        // « de Wiltz », « von Berg » : la particule n'est pas le nom.
        if (essai === 0 && PARTICULE.test(m[0]) && /^\s+\p{L}/u.test(p.slice(debut + m[0].length))) { i = debut + m[0].length; continue; }
        const mot = m[0].replace(/[.'’-]+$/, "");
        if (mot.length < 2 || /^[lj]['’]/.test(mot) || PAS_UN_NOM.has(cleMot(mot))) break;
        // Mot courant qui n'est pas aussi un prenom ou un nom frequent
        // (« famille nombreuse » passe, « appelez pierre » bloque).
        if (sorte === "autre" && MOTS_COURANTS.has(cleMot(mot)) && !NOMS_FREQUENTS.has(cleMot(mot))) break;
        const motOrig = texte.slice(debut, debut + mot.length);
        return { barriere: "formule", type: sorte, passage: extrait(texte, f.index ?? 0, debut + mot.length), mot: motOrig };
      }
    }
  }
  return null;
}

// ------------------------------------------------------------ barriere 2

/** Contact de la base reduit a ses noms (prenom et nom de famille). */
export type NomContact = { prenom: string | null; nom: string | null };
/** Index des noms : jamais ecrit dans un journal, jamais envoye. */
export type IndexContacts = { paires: Set<string>; noms: Map<string, string[][]>; initiales?: Set<string> };

const mots = (s: string | null | undefined): string[] => (String(s ?? "").match(/\p{L}+/gu) ?? []).map(cleMot).filter((x) => x.length >= 2);

/**
 * Serie 5 (decision de Julien) : localites, communes et quartiers du
 * Luxembourg, sous la meme forme que les noms indexes. Un nom de famille de
 * contact qui en est un ne bloque plus seul (« Maison a Bertrange ») ; il
 * bloque toujours a cote du prenom de ce contact (paires), et apres une
 * civilite ou une formule (barriere 1).
 */
let localites: Set<string> | null = null;
export function estLocaliteLu(nom: readonly string[]): boolean {
  localites ??= new Set(LU_PLACES.map((p) => mots(p.name).join(" ")).filter(Boolean));
  return localites.has(nom.join(" "));
}

export function indexerContacts(liste: readonly NomContact[]): IndexContacts {
  const paires = new Set<string>();
  const noms = new Map<string, string[][]>();
  const initiales = new Set<string>();
  for (const c of liste) {
    const pr = mots(c.prenom);
    const no = mots(c.nom);
    if (!no.length) continue;
    // Prenom et nom cote a cote, dans les deux ordres.
    if (pr.length) {
      paires.add([...pr, ...no].join(" "));
      paires.add([...no, ...pr].join(" "));
      // Controle neutre (serie 5) : chaque partie d'un prenom compose
      // (« Pierre » de « Jean-Pierre ») et l'initiale suivie d'un point
      // (« O. Bertrange ») bloquent aussi a cote du nom.
      if (pr.length > 1) {
        for (const p of pr) {
          paires.add([p, ...no].join(" "));
          paires.add([...no, p].join(" "));
        }
      }
      initiales.add([pr[0][0], ...no].join(" "));
    }
    // Nom de famille seul : seulement s'il n'est pas un mot courant, ni une localite (serie 5).
    if ((no.length > 1 || !MOTS_COURANTS.has(no[0])) && !estLocaliteLu(no)) {
      const l = noms.get(no[0]) ?? [];
      if (!l.some((x) => x.join(" ") === no.join(" "))) l.push(no);
      noms.set(no[0], l);
    }
  }
  return { paires, noms, initiales };
}

/** Passage qui nomme un contact : positions dans le texte, mots compris. */
export type PassageContact = { debut: number; fin: number; type: "prenom_nom" | "nom"; mots: { debut: number; fin: number }[] };

/**
 * Tous les passages qui nomment un contact de la base : prenom et nom cote a
 * cote (dans les deux ordres, prenom compose, initiale suivie d'un point), ou
 * nom de famille qui n'est ni un mot courant ni une localite. Le texte entier
 * est toujours lu (serie 6 : meme travail qu'il y ait un contact ou non).
 */
export function trouverContacts(texte: string, index: IndexContacts): PassageContact[] {
  const out: PassageContact[] = [];
  if (!index.paires.size && !index.noms.size) return out;
  const jetons = [...texte.matchAll(/\p{L}+/gu)].map((m) => ({ cle: cleMot(m[0]), debut: m.index ?? 0, fin: (m.index ?? 0) + m[0].length }));
  const prendre = (i: number, n: number, type: PassageContact["type"]) => {
    const mots = jetons.slice(i, i + n).map((j) => ({ debut: j.debut, fin: j.fin }));
    out.push({ debut: jetons[i].debut, fin: jetons[i + n - 1].fin, type, mots });
    return n;
  };
  for (let i = 0; i < jetons.length; i++) {
    let pris = 0;
    // Paires : de 2 a 6 mots (prenoms et noms composes) ; la plus longue d'abord.
    for (let n = Math.min(6, jetons.length - i); n >= 2 && !pris; n--) {
      if (index.paires.has(jetons.slice(i, i + n).map((j) => j.cle).join(" "))) pris = prendre(i, n, "prenom_nom");
    }
    // Initiale suivie d'un point, puis le nom (« O. Bertrange »).
    if (!pris && index.initiales && jetons[i].cle.length === 1 && texte[jetons[i].fin] === ".") {
      for (let n = Math.min(5, jetons.length - i); n >= 2 && !pris; n--) {
        if (index.initiales.has(jetons.slice(i, i + n).map((j) => j.cle).join(" "))) pris = prendre(i, n, "prenom_nom");
      }
    }
    if (!pris) {
      for (const nom of index.noms.get(jetons[i].cle) ?? []) {
        if (nom.every((x, k) => jetons[i + k]?.cle === x)) {
          pris = prendre(i, nom.length, "nom");
          break;
        }
      }
    }
    if (pris) i += pris - 1;
  }
  return out;
}

/**
 * Barriere 2 : un prenom et un nom d'un meme contact cote a cote, ou un nom
 * de famille de contact qui n'est pas un mot courant. Textes d'annonce
 * (admin) seulement depuis la serie 6 ; chez un visiteur, le nom est masque
 * (masquerContactsVisiteur).
 */
export function barriereContacts(texte: string, index: IndexContacts): Blocage | null {
  const p = trouverContacts(texte, index)[0];
  if (!p) return null;
  return { barriere: "contact", type: p.type, passage: extrait(texte, p.debut, p.fin), mot: texte.slice(p.debut, p.fin) };
}

/**
 * Serie 6 (26 dec. 2026, decision de Julien) : chez un visiteur (Elena,
 * recherche), le nom d'un contact est masque EN SILENCE, exactement comme un
 * nom inconnu, pour que personne ne puisse deviner qui est client. Chaque
 * mot du nom devient un mot qui n'existe pas (« Qzxw », meme casse) : le
 * nettoyage du visiteur le traite ensuite comme n'importe quel mot inconnu
 * ([mot], ou [nom] [nom] a cote d'un prenom frequent), par le meme chemin.
 * Restent tels quels, pour la meme raison :
 *   - un prenom ou nom frequent, et un mot courant qui est aussi un nom : le
 *     nettoyage les traite deja comme ceux d'un inconnu ;
 *   - un mot d'une ou deux lettres (initiale) : le nettoyage les garde aussi
 *     chez un inconnu.
 * Le texte est lu en entier dans tous les cas. `retires` recoit les mots
 * d'origine : le controle final bloque l'envoi s'ils reapparaissent.
 */
export const MOT_MASQUE_CONTACT = "qzxw";
export function masquerContactsVisiteur(texte: string, index: IndexContacts, garder: (mot: string) => boolean, retires?: Set<string>): string {
  const passages = trouverContacts(texte, index);
  let out = "";
  let pos = 0;
  for (const p of passages) {
    for (const m of p.mots) {
      const mot = texte.slice(m.debut, m.fin);
      if (mot.length <= 2 || garder(mot)) continue;
      retires?.add(mot);
      const remplacant = mot === mot.toUpperCase() ? MOT_MASQUE_CONTACT.toUpperCase() : /^\p{Lu}/u.test(mot) ? MOT_MASQUE_CONTACT[0].toUpperCase() + MOT_MASQUE_CONTACT.slice(1) : MOT_MASQUE_CONTACT;
      out += texte.slice(pos, m.debut) + remplacant;
      pos = m.fin;
    }
  }
  return out + texte.slice(pos);
}

// ------------------------------------------------------------ barriere 3

/** Ce qui ressemble a un numero de telephone ou a une adresse e-mail deguises. */
const DEGUISES: { type: string; re: RegExp }[] = [
  { type: "email", re: /\b(?:arobase|arrobase|klammeraffe|at sign)\b|\b(?:point|dot|punkt)\s+(?:lu|com|fr|de|be|net|org|eu|ch)\b|[([{]\s*(?:at|a)\s*[)\]}]/giu },
  { type: "telephone", re: /(?<!\p{L})(?:(?:z[ée]ro|un|deux|trois|quatre|cinq|six|sept|huit|neuf|zero|oh|one|two|three|four|five|seven|eight|nine|null|eins|zwei|drei|vier|f[üu]nf|sechs|sieben|acht|neun)[\s,.-]+){5,}(?:z[ée]ro|un|deux|trois|quatre|cinq|six|sept|huit|neuf|zero|oh|one|two|three|four|five|six|seven|eight|nine|null|eins|zwei|drei|vier|f[üu]nf|sechs|sieben|acht|neun)(?!\p{L})/giu },
];
/**
 * Voies avec numero du texte libre, toute casse (« Luxemburger Strasse 12 »,
 * « 3 route d'Arlon », « place de la Gare 2 ») ; sans numero, une voie n'est
 * pas une adresse exacte (« place de parking », « route calme »).
 */
const ADRESSES_LIBRES: RegExp[] = [
  /\b\d{1,4}[a-z]?\s*,?\s+(?:route|place|c[ôo]te|mont[ée]e|quai|grand[- ]rue)\s+(?:(?:de|du|des|la|le|les)\s+|d['’]|l['’])*[\p{L}'’-]{3,}/giu,
  /\b(?:route|place|c[ôo]te|mont[ée]e|quai|grand[- ]rue)\s+(?:(?:de|du|des|la|le|les)\s+|d['’]|l['’])*[\p{L}'’-]{3,}\s*,?\s*\d{1,4}[a-z]?\b(?!\s*(?:€|eur|m2|m²|%|km|min|chambres?|pi[eè]ces?|places?|voitures?))/giu,
  /\b\p{L}{3,}\s+(?:stra(?:ss|ß)e|str\.|weg|platz|gasse|allee)\s+\d{1,4}[a-z]?\b/giu,
  /\b[\p{L}-]{3,}(?:stra(?:ss|ß)e|gasse|allee|strooss)\s+\d{1,4}[a-z]?\b/giu,
];

/**
 * Barriere 3 : telephone, e-mail, IBAN, adresse exacte (numero et voie),
 * numero cadastral, date de naissance.
 */
export function barriereDonnees(texte: string): Blocage | null {
  // Audit B1 : telephone, quels que soient les separateurs (lib/ia/telephones.ts).
  const tel = trouverTelephones(texte)[0];
  if (tel) return { barriere: "donnee", type: "telephone", passage: extrait(texte, tel.debut, tel.fin), mot: texte.slice(tel.debut, tel.fin) };
  const candidats: { type: string; re: RegExp }[] = [
    ...DONNEES_PAR_TYPE,
    ...ADRESSES_LIBRES.map((re) => ({ type: "adresse", re })),
    ...DEGUISES,
  ];
  for (const { type, re } of candidats) {
    for (const m of texte.matchAll(new RegExp(re.source, re.flags.includes("g") ? re.flags : `${re.flags}g`))) {
      if (!m[0].trim()) continue;
      // « seit 2026 um bis zu », « Baujahr 2019 am Waldrand » : une annee
      // n'est pas un numero de rue.
      if (type === "adresse" && /^\s*(?:1[89]|20)\d{2}\b/.test(m[0])) continue;
      const debut = (m.index ?? 0) + (m[0].length - m[0].trimStart().length);
      const fin = (m.index ?? 0) + m[0].trimEnd().length;
      return { barriere: "donnee", type, passage: extrait(texte, debut, fin), mot: texte.slice(debut, fin) };
    }
  }
  return null;
}

/** Les trois barrieres, dans l'ordre. `index` absent : barriere 2 sautee (texte deja publie). */
export function barrieres(texte: string, o: { index?: IndexContacts; formules?: boolean } = {}): Blocage | null {
  const t = String(texte ?? "");
  return barriereDonnees(t) ?? (o.formules === false ? null : barriereFormule(t)) ?? (o.index ? barriereContacts(t, o.index) : null);
}
