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
import { cleMot, DONNEES_PAR_TYPE, NOMS_FREQUENTS, normaliser, PARTICULE, PAS_UN_NOM } from "@/lib/ia/nettoyage";
import { MOTS_COURANTS } from "@/lib/ia/mots-courants";
import { numeroEnLettres } from "@/lib/ia/nombres-lettres";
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

const ENTITES: Record<string, string> = { nbsp: " ", amp: "&", lt: "<", gt: ">", quot: "\"", apos: "'", ensp: " ", emsp: " ", thinsp: " ", shy: "", ndash: "-", mdash: "-", middot: "·", rsquo: "'", lsquo: "'", commat: "@", period: ".", plus: "+", hyphen: "-" };
const ACCENTS = /^([a-z])(acute|grave|circ|uml|cedil|tilde|ring|slash|caron)$/i;
const SIGNES: Record<string, string> = { acute: "\u0301", grave: "\u0300", circ: "\u0302", uml: "\u0308", cedil: "\u0327", tilde: "\u0303", ring: "\u030a", caron: "\u030c" };
function sansCodes(t: string): string {
  return t.replace(/&(?:#(\d{1,7})|#x([0-9a-f]{1,6})|([a-z]{2,8}));?/giu, (m, d?: string, h?: string, nom?: string) => {
    if (nom) {
      const a = ACCENTS.exec(nom);
      if (a && SIGNES[a[2].toLowerCase()]) return `${a[1]}${SIGNES[a[2].toLowerCase()]}`.normalize("NFC");
      return ENTITES[nom.toLowerCase()] ?? (nom.toLowerCase() === "szlig" ? "ß" : m);
    }
    const cp = d ? Number(d) : parseInt(h ?? "", 16);
    return cp > 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : m;
  });
}
const BALISE_BLOC = /<\/?(?:p|div|br|li|ul|ol|table|tr|td|th|h[1-6]|section|article|hr|dl|dt|dd|blockquote)\b[^<>]*>/giu;
const BALISE = /<!--[\s\S]*?-->|<\/?[a-z][^<>]*>/giu;

/**
 * Ecritures a relire (audit B3) : le texte tel quel, puis tel qu'il s'affiche,
 * sans balises ni codes HTML ni gras Markdown. Une balise peut separer deux
 * mots (« Madame<b>Stein</b> ») ou couper un numero (« 621<b>123</b>456 ») :
 * les deux lectures sont faites.
 */
function lectures(texte: string): string[] {
  let t = texte;
  if (/&(?:#|[a-z])/i.test(t)) t = sansCodes(sansCodes(t));
  const out = [texte];
  if (t !== texte || /<[a-z!/]|\*\*|__/i.test(t)) {
    const nu = t.replace(BALISE_BLOC, "\n").replace(/\*\*|__/g, "");
    for (const espace of ["", " "]) {
      const l = normaliser(nu.replace(BALISE, espace)).replace(/ {2,}/g, " ").replace(/\s*\n\s*/g, "\n");
      if (!out.includes(l)) out.push(l);
    }
  }
  return out;
}
function premiere(texte: string, lire: (t: string) => Blocage | null): Blocage | null {
  for (const t of lectures(texte)) {
    const b = lire(t);
    if (b) return b;
  }
  return null;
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
/** Succession et famille d'un defunt (controle neutre du 28 dec. 2026, N5) : regle propre, voir nomApresHeritage. */
const HERITAGE = [
  "succession", "heritier", "heritiers", "heritiere", "heritieres", "veuve", "veuf", "consorts", "indivision", "indivisaire", "indivisaires", "hoirie", "defunt", "defunte",
  "estate of", "heir of", "heirs of", "heirs", "widow", "widower", "widow of", "widower of",
  "erbengemeinschaft", "erben", "erbe", "erbin", "nachlass", "witwe", "witwer", "ierwen",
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

type Formule = { re: RegExp; sorte: "civilite" | "autre" | "presentation"; brut?: boolean; heritage?: boolean };
const FORMULES: Formule[] = [
  { re: new RegExp(`(?<![\\p{L}\\d])(?:${PRESENTATIONS})(?![\\p{L}])`, "gu"), sorte: "presentation" },
  { re: new RegExp(`(?<![\\p{L}\\d])(?<!\\d\\s?)(?:${motif(CIVILITES)})\\.?(?![\\p{L}])`, "gu"), sorte: "civilite" },
  { re: new RegExp(`(?<![\\p{L}\\d])(?<!\\d\\s?)(?:${motif(ABREVIATIONS)})\\.`, "gu"), sorte: "civilite" },
  { re: new RegExp(`(?<![\\p{L}\\d])(?:${motif(AUTRES_FORMULES)})(?![\\p{L}])`, "gu"), sorte: "autre" },
  { re: new RegExp(`(?<![\\p{L}\\d])(?:${motif(HERITAGE)})(?![\\p{L}])`, "gu"), sorte: "autre", heritage: true },
  // Controle neutre (serie 4) : « M Kronsteg », M majuscule seul devant un
  // mot a majuscule, lu sur le texte d'origine (« 120 m jardin » passe).
  { re: /(?<![\p{L}\d])(?<!\d\s?)M(?=[ \t]+\p{Lu})/gu, sorte: "civilite", brut: true },
];

/** Formules apres lesquelles vient toujours un nom, meme si ce nom est un mot courant (« vendu par Brique »). */
const SUIVIE_D_UN_NOM = /^(?:vendue?s?\s+par|proposee?\s+par|sold\s+by|offered\s+by|listed\s+by|verkauft\s+von|angeboten\s+von|familles?|epoux|eheleute|ehepaar)$/;
/** Mots courants portes comme noms de famille (audit B2) : aucun nom reel d'un client, seulement des mots. */
const COURANTS_PORTES = new Set((
  "blanc blanche brun noir gris rouge vert roux bois brique pierre petit grand beau bel long maison jardin moulin fontaine grange marbre chalet neuf clair bas haut " +
  "stein holz wald feld bach wiese see berg weiss schwarz grau braun rot roth grun gelb neu alt hell schon fein gross klein lang breit hoch ziegel glas beton keller zimmer koch hof halle dach laden lager speicher scheune garten " +
  "stone wood brown white green black gray grey red blue young long small little large bright hill price rose bell garden hall day may"
).split(/\s+/));
/** Verbe ou mot outil apres un nom : « famille blanc vend », « Familie Stein und Kinder ». */
const VERBES = new Set((
  "vend vends vendent vendre vendait cherche cherchent recherche recherchent habite habitent loue louent achete achetent souhaite souhaitent possede propose proposent est sont a ont fait font demenage demenagent quitte quittent " +
  "verkauft verkaufen sucht suchen wohnt wohnen vermietet vermieten kauft ist sind hat haben zieht ziehen mochte bietet " +
  "sells sell lives live is are has have wants looks seeks rents buys owns moves verkeeft sicht wunnt"
).split(/\s+/));
/**
 * Audit B2 : un mot courant est ici un nom de famille. Oui s'il a une
 * majuscule et suit une formule toujours suivie d'un nom ; ou si c'est un
 * nom de famille repandu, suivi d'un verbe, d'un mot outil ou de la fin.
 * Non pour « Family house », « Propriétaire : grande maison ».
 */
function courantMaisNom(formule: string, sep: string, motOrig: string, apres: string): boolean {
  const cle = cleMot(motOrig);
  const majuscule = /^\p{Lu}/u.test(motOrig) && !/^\p{Lu}{2,}$/u.test(motOrig);
  const suivant = /^[ \t]+(\p{L}+)/u.exec(apres)?.[1];
  const seul = suivant === undefined || VERBES.has(cleMot(suivant)) || PAS_UN_NOM.has(cleMot(suivant));
  if (SUIVIE_D_UN_NOM.test(formule) && majuscule && !/[:,\n]/.test(sep) && seul && !/^(?:nombreuses?|recomposees?|monoparentales?)$/.test(cle)) return true;
  return COURANTS_PORTES.has(cle) && (seul || (majuscule && !MOTS_COURANTS.has(cleMot(suivant))));
}

/**
 * N5 : « Succession Blanc », « veuve Bois » nomment une personne ;
 * « Succession. Maison a renover », « succession maison », « succession a
 * Luxembourg » non. Un mot inconnu sans majuscule passe ici : le nettoyage le
 * masque ensuite.
 */
function nomApresHeritage(sep: string, motOrig: string, apres: string): boolean {
  const cle = cleMot(motOrig);
  if (/^(?:maison|haus|house|appartement|wohnung|terrain|immeuble|luxembourg|luxemburg)$/.test(cle)) return false;
  const majuscule = /^\p{Lu}/u.test(motOrig);
  const courant = MOTS_COURANTS.has(cle) || COURANTS_PORTES.has(cle);
  if (/[.,\n]/.test(sep) && (courant || !majuscule)) return false;
  if (courant && !(majuscule && NOMS_FREQUENTS.has(cle))) return courantMaisNom("famille", sep, motOrig, apres);
  return majuscule || NOMS_FREQUENTS.has(cle);
}

/**
 * Barriere 1 : une formule qui introduit une personne, suivie d'un mot qui
 * peut etre un nom. Sur le texte replie (minuscules, sans accent).
 * Ne bloque pas : un mot outil (« contactez-nous », « Madame et Monsieur »),
 * un repere de mot masque par Julien ([[R1]]), et apres une formule qui
 * n'est pas une civilite, un mot courant qui n'est pas aussi un prenom ou un
 * nom de famille (« famille nombreuse » passe, « appelez pierre » bloque).
 */
export const barriereFormule = (texte: string): Blocage | null => premiere(texte, formuleDans);
function formuleDans(texte: string): Blocage | null {
  const p = plier(texte);
  for (const { re, sorte, brut, heritage } of FORMULES) {
    for (const f of (brut ? texte : p).matchAll(re)) {
      let i = (f.index ?? 0) + f[0].length;
      for (let essai = 0; essai < 2; essai++) {
        // Controle neutre (serie 4) : point colle au nom accepte (« Mme.Kronsteg »).
        const sep = /^\.?[ \t]*(?:[:,\-–][ \t]*)?\n?[ \t]*(?:[«»"“”„'‘’][ \t]*)?/.exec(p.slice(i))?.[0] ?? "";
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
        // « Madame, Monsieur » : la seconde civilite est lue a son tour.
        if (sorte === "civilite" && /^(?:monsieur|madame|messieurs|mesdames|mademoiselle)$/.test(mot)) break;
        const motOrig = texte.slice(debut, debut + mot.length);
        // Mot courant qui n'est pas aussi un prenom ou un nom de famille
        // (« famille nombreuse » passe, « appelez pierre » bloque).
        if (heritage) {
          if (!nomApresHeritage(sep, motOrig, texte.slice(debut + mot.length))) break;
        } else if (sorte === "autre" && MOTS_COURANTS.has(cleMot(mot)) && !NOMS_FREQUENTS.has(cleMot(mot)) && !courantMaisNom(f[0].trim(), sep, motOrig, texte.slice(debut + mot.length))) break;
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
      initiales.add([...no, pr[0][0]].join(" "));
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

function initialeDevant(texte: string, j: { cle: string; debut: number; fin: number }): boolean {
  if (j.cle.length !== 1) return false;
  if (texte[j.fin] === ".") return true;
  const lettre = texte.slice(j.debut, j.fin);
  if (!/^[A-Z]$/.test(lettre)) return false;
  return !/^[AY]$/.test(lettre) || /[\p{L},][ \t]+$/u.test(texte.slice(0, j.debut));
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
    // Initiale puis le nom (« O. Bertrange »), ou le nom puis l'initiale
    // (« Bertrange O. »). Audit B19 : le point est facultatif apres une
    // majuscule, sauf « A » en debut de phrase (« A Mersch, belle maison »).
    if (!pris && index.initiales && (initialeDevant(texte, jetons[i]) || jetons[i].cle.length >= 2)) {
      for (let n = Math.min(5, jetons.length - i); n >= 2 && !pris; n--) {
        const dernier = jetons[i + n - 1];
        if (jetons[i].cle.length >= 2 && !(dernier.cle.length === 1 && /^\p{Lu}$/u.test(texte.slice(dernier.debut, dernier.fin)) && texte[dernier.fin] === ".")) continue;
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
export const barriereContacts = (texte: string, index: IndexContacts): Blocage | null => premiere(texte, (t) => contactDans(t, index));
function contactDans(texte: string, index: IndexContacts): Blocage | null {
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
  // Audit B3 : lu tel qu'il s'affiche, contact ou non (une balise ne cache
  // pas un nom, et la question d'un visiteur n'a pas besoin de balises).
  texte = lectures(texte)[1] ?? texte;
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
];
/**
 * Numero de piece d'identite ou matricule (29 dec. 2026) : le nom de la piece,
 * puis presque aussitot un code d'au moins cinq chiffres. « Quelle piece
 * d'identite pour un bien a 450000 euros ? » passe.
 */
const PIECE_IDENTITE = new RegExp(
  "(?<!\\p{L})(?:passe?ports?|cartes?\\s+(?:nationale\\s+)?d['’\\s]?\\s*identit[ée]|pi[èe]ces?\\s+d['’\\s]?\\s*identit[ée]|titre\\s+de\\s+s[ée]jour|permis\\s+de\\s+conduire|matricules?|num[ée]ro\\s+national|s[ée]curit[ée]\\s+sociale|identity\\s+card|id\\s+card|residence\\s+permit|driving\\s+licen[cs]e|social\\s+security|reisepass|personalausweis|aufenthaltstitel|f[üu]hrerschein|sozialversicherung)(?:nummer)?(?!\\p{L})" +
    "(?:[\\s:,.#-]+|(?:n[°o]|num[ée]ro|number|nummer|nr|est|is|ist|lautet|le|la|the|de|du)(?![\\p{L}\\d]))*" +
    "(?=(?:[\\p{L}-]*\\d){5})[\\p{L}\\d][\\p{L}\\d-]{4,}",
  "giu",
);
/** Unites apres un nombre : ce n'est pas un numero de rue. Suivi d'un separateur ou de la fin. */
const PAS_UN_NUMERO = "(?![\\p{L}\\d])(?!\\s*(?:€|eur|m2|m²|%|km|m\\b|min|h\\b|er\\b|e\\b|[èe]me|ares?|ha\\b|hectares?|chambres?|pi[eè]ces?|places?|voitures?|garages?|parkings?|emplacements?|salles?|bains?|caves?|terrasses?|balcons?|logements?|appartements?|unit[ée]s|lots?|maisons?|studios?|[ée]tages?|niveaux|minutes?|zimmer|schlafzimmer|wohnungen|einheiten|r[äa]ume|b[äa]der|stellpl[äa]tze|minuten|bedrooms?|bathrooms?|rooms?|units?|apartments?|houses?|floors?))";
const PARTICULES = "(?:(?:de|du|des|la|le|les|den|der)\\s+|d['’]|l['’])";
/** Voies et lieux qui ont un numero sans etre une « rue » (audit B4). */
const VOIE = "(?:cit[ée]|clos|val|r[ée]sidence|domaine|passage|cour|lotissement|hameau|square|esplanade|promenade|venelle|ruelle|faubourg|parvis|dr[èe]ve|villa|parc|rond-point|quartier|coin|clo[iî]tre)";
const MOT_DE_VOIE = "(?!(?:en|avec|au|aux|[àa]|et|ou|sur|pour|sans|lots?|bloc|est|dans|pr[eè]s|proche|calme|neuve?|pav[ée]e|priv[ée]e|int[ée]rieure|construite?|r[ée]nov[ée]e?)(?![\\p{L}]))[\\p{L}'’-]{2,}";
/** « Am Bach 12 », « op der Heed 12 » : lieu-dit allemand ou luxembourgeois. */
const DEVANT_LIEU = "(?:am|im|zum|zur|beim|um|op|an\\s+(?:der|den|dem)|in\\s+(?:der|den|dem)|auf\\s+(?:der|den|dem)|bei\\s+(?:der|den|dem)|unter\\s+(?:der|den|dem)|hinter\\s+(?:der|den|dem)|vor\\s+(?:der|den|dem)|op\\s+(?:der|den|dem)|bei\\s+(?:de|der)|unter)";
const PAS_UN_LIEU = "(?!(?:erdgescho(?:ss|ß)|obergescho(?:ss|ß)|dachgescho(?:ss|ß)|untergescho(?:ss|ß)|gescho(?:ss|ß)|etage|stock|stack|keller|haus|garten|jahr[e]?|monat|umkreis|zentrum|preis|durchschnitt|n[äa]he|stadt|ort|dorf|wert|bereich|kaufpreis|januar|februar|m[äa]rz|april|mai|juni|juli|august|september|oktober|november|dezember|montag|dienstag|mittwoch|donnerstag|freitag|samstag|sonntag|verkauf|innenhof|wohnzimmer|schlafzimmer|der|den|dem)(?![\\p{L}]))";
/** « 2 zur Miete », « 3 zur Gartenseite » : pas un lieu-dit. */
const PAS_UN_LIEU_DIT = "(?!(?:mieten?|vermietung|verf[üu]gung|auswahl|nutzung|gartenseite|stra(?:ss|ß)enseite|stra(?:ss|ß)e|h[äa]lfte|zeit|besichtigung|kauf|renovierung|ausbau|abschluss)(?![\\p{L}]))";
/** « rte », « bvd », « blvd »... (controle neutre, N4) ; « r. » et « pl. » seulement devant « de », « du », « des ». */
const VOIE_ABREGEE = `(?:(?:rte|bvd|blvd|bld|boul|ave)\\.?\\s+${PARTICULES}*|(?:r|pl)\\.\\s*(?=(?:de|du|des)\\s|d['’])${PARTICULES}+)`;
const GRAND_RUE = "grande?(?:\\s*[-'’]\\s*|\\s+)rue(?!\\p{L})";
const NUMERO_ECRIT = "(?:(?:n[°o]\\.?|num[ée]ro|nr\\.?)\\s*)?";
/** Ni une annee, ni le debut d'un prix (« Grand-Rue, 450 000 € »). */
const NUMERO_DE_RUE = `(?!(?:1[89]|20)\\d{2}(?!\\d))\\d{1,4}\\s?(?:bis|ter|[a-l](?!\\p{L}))?(?![ .]\\d{3}(?!\\d))${PAS_UN_NUMERO}`;
const FIN_ADRESSE ="(?=\\s*(?:$|[,.;:)\\n<]|in\\b|zu\\b|[àa]\\b|L-?\\d{4}|\\d{4,5}\\b))";
/**
 * Voies avec numero du texte libre, toute casse (« Luxemburger Strasse 12 »,
 * « 3 route d'Arlon », « place de la Gare 2 ») ; sans numero, une voie n'est
 * pas une adresse exacte (« place de parking », « route calme »).
 */
const ADRESSES_LIBRES: RegExp[] = [
  /\b\d{1,4}[a-z]?\s*,?\s+(?:route|place|c[ôo]te|mont[ée]e|quai|grand[- ]rue)\s+(?:(?:de|du|des|la|le|les)\s+|d['’]|l['’])*[\p{L}'’-]{3,}/giu,
  /\b(?:route|place|c[ôo]te|mont[ée]e|quai|grand[- ]rue)\s+(?!de\s+(?:parking|stationnement)\b)(?:(?:de|du|des|la|le|les)\s+|d['’]|l['’])*[\p{L}'’-]{3,}\s*,?\s*\d{1,4}[a-z]?\b(?!\s*(?:€|eur|m2|m²|%|km|min|chambres?|pi[eè]ces?|places?|voitures?))/giu,
  /\b\p{L}{3,}\s+(?:stra(?:ss|ß)e|str\.|weg|platz|gasse|allee)\s+\d{1,4}[a-z]?\b/giu,
  /\b[\p{L}-]{3,}(?:stra(?:ss|ß)e|gasse|allee|strooss)\s+\d{1,4}[a-z]?\b/giu,
  // Audit B4 : cite, clos, val, residence... numero devant (« 12 clos du Bois ») ou derriere.
  new RegExp(`(?<![\\p{L}\\d])\\d{1,4}[a-z]?\\s*,?\\s+${VOIE}\\s+${PARTICULES}+(?!vie\\b|travail\\b|jeux\\b|charme\\b)${MOT_DE_VOIE}`, "giu"),
  new RegExp(`(?<![\\p{L}\\d])\\d{1,4}[a-z]?\\s*,?\\s+(?:[Cc]it[ée]|[Cc]los|[Vv]al|[Rr][ée]sidence|[Ss]quare|[Hh]ameau|[Pp]assage|[Vv]enelle)\\s+\\p{Lu}[\\p{L}'’-]+`, "gu"),
  new RegExp(`(?<!\\p{L})${VOIE}\\s+${PARTICULES}*${MOT_DE_VOIE}(?:\\s+${MOT_DE_VOIE}){0,3}\\s*,?\\s*(?:(?:n[°o]\\.?|num[ée]ro|nr\\.?)\\s*)?(?!(?:1[89]|20)\\d{2}\\b)\\d{1,4}[a-z]?${PAS_UN_NUMERO}`, "giu"),
  // « rue de l'Alzette, n° 12 » : toute voie suivie de « n° ».
  new RegExp(`(?<!\\p{L})(?:rue|route|avenue|av\\.|boulevard|bd|chemin|all[ée]e|impasse|quai|mont[ée]e|sentier|place|c[ôo]te|grand[- ]rue)\\s+[^.;:|<>\\n\\d]{2,50}?,?\\s*(?:n[°o]\\.?|num[ée]ro|nr\\.?)\\s*\\d{1,4}\\s?[a-z]?(?![\\p{L}\\d])`, "giu"),
  // « Am Bach 12 », « op der Heed 12 », « 12, op der Heed ».
  new RegExp(`(?<!\\p{L})${DEVANT_LIEU}\\s+${PAS_UN_LIEU}\\p{L}[\\p{L}'’-]{2,}\\s+\\d{1,3}\\s?[a-z]?(?![\\p{L}\\d.])${FIN_ADRESSE}`, "giu"),
  // « passer Am Bach 12 demain » : lieu a majuscule, puis un mot sans majuscule qui n'est pas une unite.
  new RegExp(`(?<!\\p{L})(?:[Aa]m|[Ii]m|[Uu]m|[Zz]um|[Zz]ur|[Bb]eim|[Aa]n\\s+de[rn]|[Oo]p\\s+de[rnm]|[Uu]nter\\s+de[rnm])\\s+(?=\\p{Lu})(?!(?:Erdgescho|Obergescho|Dachgescho|Untergescho|Gescho|Etage|Stock|Keller|Haus|Garten|Jahr|Monat|Umkreis|Zentrum|Preis|Durchschnitt|N[äa]he|Stadt|Ort|Dorf|Bereich|Januar|Februar|M[äa]rz|April|Mai|Juni|Juli|August|September|Oktober|November|Dezember|Montag|Dienstag|Mittwoch|Donnerstag|Freitag|Samstag|Sonntag|Sommer|Winter|Fr[üu]hling|Herbst))[\\p{L}'’-]{3,}\\s+\\d{1,3}[a-z]?${PAS_UN_NUMERO}(?!\\s*(?:qm|uhr|grad|bis|freie|gro(?:ss|ß)e|helle|kleine|neue|weitere|sch[öo]ne)(?!\\p{L}))(?=\\s+\\p{Ll})`, "gu"),
  new RegExp(`(?<![\\p{L}\\d][.,]?)\\d{1,3}[a-z]?\\s*,\\s*${DEVANT_LIEU}\\s+${PAS_UN_LIEU}\\p{L}[\\p{L}'’-]{2,}`, "giu"),
  // Controle neutre (28 dec. 2026), N2 : « 12, Grand-Rue », « Grand-Rue 12 », « Grand-Rue n° 12 ».
  new RegExp(`(?<![\\p{L}\\d])\\d{1,4}\\s?(?:bis|ter|[a-l](?!\\p{L}))?\\s*,?\\s*${GRAND_RUE}`, "giu"),
  new RegExp(`(?<!\\p{L})${GRAND_RUE}\\s*,?\\s*${NUMERO_ECRIT}${NUMERO_DE_RUE}`, "giu"),
  // N4 : « 12 rte d'Arlon », « bvd Royal 12 ».
  new RegExp(`(?<![\\p{L}\\d])\\d{1,4}\\s?(?:bis|ter|[a-l](?!\\p{L}))?\\s*,?\\s+${VOIE_ABREGEE}(?!(?:parking|stationnement)\\b)${MOT_DE_VOIE}`, "giu"),
  new RegExp(`(?<!\\p{L})${VOIE_ABREGEE}${MOT_DE_VOIE}(?:\\s+${MOT_DE_VOIE}){0,3}\\s*,?\\s*${NUMERO_ECRIT}${NUMERO_DE_RUE}`, "giu"),
  // N4 : « 5 Beim Weiher », « 7 In der Wiese » (majuscules : un nom de lieu), puis « 5 zum Wald, Mamer ».
  new RegExp(`(?<![\\p{L}\\d]|\\d[ .,])\\d{1,3}[a-z]?[ \\t]*,?[ \\t]+(?:Beim|Zum|Zur|Im|(?:In|Auf|Unter|Hinter|Bei)[ \\t]+de[rnm])[ \\t]+(?=\\p{Lu})(?!(?:Erdgescho|Obergescho|Dachgescho|Untergescho|Gescho|Etage|Stock|Keller|Haus|Garten|Jahr|Monat|Umkreis|Zentrum|Preis|Durchschnitt|N[äa]he|Stadt|Ort|Dorf|Bereich|Kauf|Verkauf|Miete|Vermietung|Verf[üu]gung|Auswahl|Nutzung|Gartenseite|Stra(?:ss|ß)e|Wohnzimmer|Schlafzimmer|Innenhof))\\p{L}[\\p{L}'’-]{2,}`, "gu"),
  new RegExp(`(?<![\\p{L}\\d]|\\d[ .,])\\d{1,3}[a-z]?\\s+(?:beim|zum|zur)\\s+${PAS_UN_LIEU}${PAS_UN_LIEU_DIT}\\p{L}[\\p{L}'’-]{2,}${FIN_ADRESSE}`, "giu"),
  // « 8 oak street » : un ou deux mots, sans majuscule, qui ne sont pas ceux d'une description.
  /(?<![\p{L}\d.,])\d{1,4}[a-z]?\s+(?!(?:bed|bath|min|quiet|main|room|new|big|large|small|wide|busy|calm|car|park|lane|way|from|to|the|on|off|streets?|roads?)\p{L}*\b)\p{L}{3,}\s+(?:street|road|lane|avenue|drive|close|court)\b/giu,
];

/**
 * Barriere 3 : telephone, e-mail, IBAN, adresse exacte (numero et voie),
 * numero cadastral, date de naissance.
 */
export const barriereDonnees = (texte: string): Blocage | null => premiere(texte, donneeDans);
function donneeDans(texte: string): Blocage | null {
  // Audit B1 et B6 : telephone, quels que soient les separateurs, en chiffres
  // (lib/ia/telephones.ts) ou en lettres (lib/ia/nombres-lettres.ts).
  const tel = trouverTelephones(texte)[0] ?? numeroEnLettres(texte);
  if (tel) return { barriere: "donnee", type: "telephone", passage: extrait(texte, tel.debut, tel.fin), mot: texte.slice(tel.debut, tel.fin) };
  const candidats: { type: string; re: RegExp }[] = [
    ...DONNEES_PAR_TYPE,
    ...ADRESSES_LIBRES.map((re) => ({ type: "adresse", re })),
    ...DEGUISES,
    { type: "piece", re: PIECE_IDENTITE },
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
