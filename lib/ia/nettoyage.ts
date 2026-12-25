// Nettoyage des textes avant une IA (25 dec. 2026). Fonctions pures, sans
// import serveur, testees dans scripts/test-passerelle-ia.mts.
//
// Deux familles de textes, deux regles :
//   - « visiteur » (question a Elena, recherche en texte libre) : masquage des
//     donnees personnelles, puis LISTE FERMEE DE MOTS. Un mot qui n'est ni dans
//     les textes du site ni dans la liste des lieux est remplace par [mot].
//     Un nom de famille ne passe donc pas, meme tape sans majuscule ni
//     formule de presentation ;
//   - « annonce » (traduction, import) : chaque e-mail, telephone, IBAN,
//     adresse exacte, numero cadastral, date de naissance ou nom annonce est
//     remplace par un repere [[R1]]. La table de correspondance reste chez
//     nous et le texte d'origine est remis au retour.
// Dans les deux cas, un controle final cherche ce qui aurait echappe au
// nettoyage : au moindre doute, l'appel est bloque.
import { texteVersIA, type ValeurConnue } from "@/lib/conformite/versia";

/** Une seule forme d'ecriture : chiffres pleine chasse, caracteres invisibles, espaces speciaux. */
export function normaliser(texte: string): string {
  return String(texte ?? "")
    .normalize("NFKC")
    .replace(/[\u200B-\u200F\u202A-\u202E\u2060\uFEFF\u00AD]/g, "")
    .replace(/[\u00A0\u202F\u2007\u2009]/g, " ");
}

const sansAccent = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
/** Forme de comparaison d'un mot (sans accent, minuscules, ß -> ss). */
export const cleMot = (s: string) => sansAccent(s).replace(/ß/g, "ss").replace(/œ/g, "oe").replace(/æ/g, "ae");

/**
 * Prenoms et noms de famille frequents, jamais acceptes dans la liste des
 * mots meme s'ils figurent dans un texte du site (exemples, equipe, saints).
 */
export const NOMS_FREQUENTS: ReadonlySet<string> = new Set(
  (
    "adam adele adrien agnes alain alex alexandra alexandre alice aline amelie ana andre andrea andreas anna anne antoine antonio antonia arnaud arthur audrey aurelie axel " +
    "beatrice benjamin benoit bernard bettina brigitte bruno camille carine carla carlos carmen caroline catherine cecile cedric celine charles charlotte chantal christian christiane christine christophe claire claude claudia clara clement corinne cristina " +
    "damien daniel daniela danielle david denis didier dominique edouard elena elisabeth elise elodie emilie emma emmanuel eric erika esther etienne eva fabien fabienne fabio fabrice felix fernand fernando florence florian francis francisco franck francois francoise frank frederic " +
    "gabriel gaston genevieve georges gerard gilbert gilles giovanni gregory guillaume guy hans heinz helene henri herve hubert hugo ines ingrid irene isabelle ivan jacqueline jacques james jean jeanne jennifer jerome jessica joana joao joel johanna john jorge jose josee joseph josette josiane julia julie julien juliette jurgen " +
    "karim karin karl katia klaus kevin laetitia laura laurence laurent lea leon lena liliane linda lisa louis louise luc luca lucas lucie ludovic luis luisa lydie madeleine manuel manuela marc marcel marco margot maria marianne marie marine mario marion martin martine mathieu mathilde matthias maurice max maxime melanie michael michel michele miguel mireille mohamed monika monique myriam " +
    "nadia nadine nathalie nicolas nicole noemie norbert oliver olivier oscar pascal patricia patrick paul paula paulo pedro peter petra philippe pierre rachel ralph raymond regis remi renate rene ricardo richard robert roger roland romain rosa rui sabine samuel sandra sandrine sara sarah sebastien serge silvia simon simone sofia sonia sophie stefan stephan stephane stephanie susanne suzanne sven sylvain sylvie " +
    "tania thierry thomas tom valerie veronique victor vincent virginie vivian walter werner william wolfgang xavier yann yannick yasmine yves yvette yvonne zoe " +
    "almeida alves bauer becker berg bernardi bertrand brebion carvalho costa da-silva dias dos-santos dubois dupond dupont durand faber fernandes ferreira feller fischer fonseca garcia gomes goncalves gonzalez hansen hoffmann huber jacobs kayser keller kieffer klein koch kohn kremer krier lambert lang lefebvre legrand leroy lopes lopez ludwig mannis marques martinez martins meier mendes meyer molitor moreau muller nguyen oliveira pereira peters petit perez pinto reding reuter ribeiro richter rodrigues rossi rousseau santos schaefer schiltz schmidt schmit schmitz schneider schroeder schumacher schulz silva simon smith soares sousa thill theis teixeira thoma wagner weber weis weiss welter weyland wolff zimmer"
  ).split(/\s+/),
);

/**
 * Mots courants qui sont aussi des noms de famille ou des prenoms (defaut 15
 * du controle). Ils restent dans NOMS_FREQUENTS, mais un visiteur peut les
 * employer comme mots : ecrits en minuscules (« klein », « petit »), ou, pour
 * un nom commun allemand, apres un nombre (« 3 Zimmer »).
 */
const MOTS_AUSSI_NOMS: ReadonlySet<string> = new Set("berg claire frank guy klein koch lang marine max petit pierre rosa weiss zimmer".split(" "));
const NOMS_COMMUNS_ALLEMANDS: ReadonlySet<string> = new Set(["zimmer"]);
function motAussiNomPermis(mot: string, avant: string): boolean {
  const cle = cleMot(mot);
  if (!MOTS_AUSSI_NOMS.has(cle)) return false;
  if (mot === mot.toLowerCase()) return true;
  return NOMS_COMMUNS_ALLEMANDS.has(cle) && /\d\s*$/.test(avant);
}

// ---------------------------------------------------------------- visiteur

/** Rue nommee sans numero (« j'habite rue du Commerce ») et voie puis numero. */
const RUE_NOMMEE = /\b(?:rue|avenue|boulevard|bd|impasse|all[ée]e|chemin|sentier|ruelle)\s+(?!(?:calme|pi[ée]tonne|commer[cç]ante|passante|tranquille|principale)\b)(?:(?:de|du|des|la|le|les)\s+|d['’]|l['’])*[\p{L}'’-]+(?:\s+(?!(?:a|à|au|et|ou|en|je|pour|avec|mais|dans|sur|pr[eè]s|est|il|elle)\b)[\p{L}'’-]+){0,3}(?:\s*,?\s*\d{1,4}[a-z]?\b)?/giu;
const RUE_DE = /\b[\p{L}-]{3,}(?:stra(?:ss|ß)e|gasse|allee)\b(?:\s+\d{1,4}[a-z]?\b)?/giu;
const CADASTRE = /\b(?:num[ée]ro|n[°o]\.?)?\s*(?:cadastral(?:e|es)?|cadastre|parcelle|parzelle|kataster(?:nummer)?|cadastral number|plot number)\s*(?:num[ée]ro|n[°o]\.?|nr\.?|number|:)?\s*:?\s*(?=[\w/ .-]*\d)[A-Z]{0,3}\s?\d[\d/ .-]*/giu;
/** « 123/4567 » seul ; ni une date (01/03/2027) ni une plage d'annees (2015/2018). */
const NUMERO_CADASTRAL_SEUL = /(?<![\d/])\d{1,5}\/(?!(?:19|20)\d{2}\b)\d{3,6}\b(?!\/)/g;
const NAISSANCE = /\b(?:n[ée]{1,2}(?:\(?e\)?)?\s+(?:le|en)|date de naissance|born(?: on)?|date of birth|geboren(?: am)?|geburtsdatum)\s*:?\s*[\d][\d\s./-]*(?:\s*(?:janvier|f[ée]vrier|mars|avril|mai|juin|juillet|ao[uû]t|septembre|octobre|novembre|d[ée]cembre|january|february|march|april|may|june|july|august|october|december|januar|februar|m[äa]rz|juni|juli|oktober|dezember)\s+\d{2,4})?/giu;
const REPERE_MASQUE = /\[(?:email|téléphone|adresse|iban|nom|mot|nombre|chiffré|client|cadastre|naissance)\]/g;
const REFERENCE = /\b(?:C|B|A|KYC|AL)-\d{4}-\d{3,}\b/g;
/** Montant ou surface : nombre suivi d'une unite. */
const UNITE = /^\s*(?:€|eur\b|euros?\b|chf\b|\$|£|k\b|k€|m2\b|m²|qm\b|ares?\b|ha\b|%|millions?\b|mio\b|mille\b)/i;

function distanceUn(a: string, b: string): boolean {
  if (Math.abs(a.length - b.length) > 1 || a === b) return a === b;
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  if (a.length === b.length) return a.slice(i + 1) === b.slice(i + 1) || (a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2));
  return a.length > b.length ? a.slice(i + 1) === b.slice(i) : a.slice(i) === b.slice(i + 1);
}

/**
 * Mot du site le plus proche (une faute de frappe, 6 lettres au moins) :
 * c'est le mot DU SITE qui part, jamais celui tape. Sans mot proche : null.
 */
function motProche(cle: string, vocabulaire: ReadonlyMap<string, string>): string | null {
  if (cle.length < 6 || NOMS_FREQUENTS.has(cle)) return null;
  for (const [k, mot] of vocabulaire) if (k.length >= 6 && k[0] === cle[0] && distanceUn(cle, k)) return mot;
  return null;
}

/**
 * Texte d'un visiteur : masque, puis reduit aux mots connus du site.
 * `retires` (facultatif) recoit les mots inconnus retires, pour le controle
 * final de la passerelle (un texte brut glisse ailleurs est reconnu).
 */
export function nettoyerTexteVisiteur(texte: string, vocabulaire: ReadonlyMap<string, string>, connues: readonly ValeurConnue[] = [], retires?: Set<string>): string {
  let s = normaliser(texte);
  s = s.replace(CADASTRE, " [cadastre] ").replace(NUMERO_CADASTRAL_SEUL, "[cadastre]").replace(NAISSANCE, "[naissance]");
  s = texteVersIA(s, connues);
  s = s.replace(RUE_NOMMEE, "[adresse]").replace(RUE_DE, "[adresse]");
  // Reperes et references mis a l'abri pendant le controle des mots.
  const abri: string[] = [];
  const cacher = (m: string) => `\uE000${String.fromCharCode(0xe100 + abri.push(m) - 1)}\uE001`;
  s = s.replace(REPERE_MASQUE, cacher).replace(REFERENCE, cacher);
  // Suite de 6 ou 7 chiffres sans unite et qui n'est pas un prix rond : retiree.
  s = s.replace(/(?<![\d.,])\d(?:[ .]?\d){5,6}(?![\d])/g, (m, pos: number, tout: string) => {
    const chiffres = m.replace(/\D/g, "");
    return UNITE.test(tout.slice(pos + m.length)) || /00$/.test(chiffres) ? m : cacher("[nombre]");
  });
  s = s.replace(/\p{L}+/gu, (mot, pos: number, tout: string) => {
    if (mot.length <= 2) return mot;
    const cle = cleMot(mot);
    if (vocabulaire.has(cle) || motAussiNomPermis(mot, tout.slice(Math.max(0, pos - 6), pos))) return mot;
    const proche = motProche(cle, vocabulaire);
    if (proche) return proche;
    if (mot.length >= 4) retires?.add(mot);
    return cacher("[mot]");
  });
  s = s.replace(/\uE000(.)\uE001/gu, (_m, c: string) => abri[c.charCodeAt(0) - 0xe100] ?? "");
  return s.replace(/(?:\[mot\][\s,.'’-]*){2,}/g, "[mot] ").replace(/[ \t]{2,}/g, " ").trim();
}

// ----------------------------------------------------------------- annonce

export type Reperes = Map<string, string>;

const M_CIVILITE = "(?:M\\.|Mr\\.?|Mrs\\.?|Ms\\.?|Mme|Mlle|Monsieur|Madame|Mademoiselle|Ma[iî]tre|Me|Herrn?|Frau|Dr\\.?)";
const NOM_PROPRE = "\\p{Lu}[\\p{L}'’-]+";
/** Motifs personnels d'une annonce, dans l'ordre d'application. */
const MOTIFS_ANNONCE: RegExp[] = [
  // Lien qui porte une adresse e-mail ou un numero.
  /(?:mailto|tel|sms):[^\s"'<>]+/gi,
  /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+/g,
  /\b[A-Z]{2}\d{2}(?: ?[A-Z0-9]{4}){2,7}(?: ?[A-Z0-9]{1,4})?\b/g,
  NAISSANCE,
  CADASTRE,
  NUMERO_CADASTRAL_SEUL,
  // Telephone international, puis portable et fixe luxembourgeois.
  /(?:\+|\b00)\d{1,3}(?:[\s./()-]*\d){6,12}/g,
  /\b6[2-9]1[\s./-]?\d{3}[\s./-]?\d{3}\b/g,
  /(?<![\d.,])\b\d{2}(?:[ .-]\d{2}){2,4}\b(?![ .-]?\d)(?!\s*(?:€|eur\b|euros?\b|m2|m²|%))/gi,
  /\b(?:t[ée]l(?:[ée]phone)?|gsm|mobile|portable|phone|telefon|handy|fax)\b\.?\s*:?\s*\d[\d\s./()-]{4,}\d/gi,
  // Adresse exacte : numero et voie, voie et numero (FR, EN, DE).
  /\b\d{1,4}\s?(?:bis|ter|[a-z])?,?\s+(?:rue|route|avenue|av\.|boulevard|bd|chemin|place|all[ée]e|impasse|quai|cit[ée]|square|mont[ée]e|sentier|um|op|am|an der|street|road|lane|drive)\b\s+[^,.;:|<>\n\d]{2,60}?(?=\s*(?:[,.;:|<>\n]|\d|\bà\b|\ba\b|$))/giu,
  /\b(?:rue|route|avenue|av\.|boulevard|bd|chemin|all[ée]e|impasse|quai|mont[ée]e|sentier)\s+[^,.;:|<>\n\d]{2,50}?,?\s*\d{1,4}\s?[a-z]?\b(?!\s*(?:€|eur|m2|m²|%|chambres?|pi[eè]ces?|min|km|m\b))/giu,
  /\b\p{Lu}[\p{L}-]*(?:stra(?:ss|ß)e|str\.|weg|platz|gasse|allee|strooss)\s+\d{1,4}\s?[a-z]?\b/gu,
  /\b\d{1,4}[A-Za-z]?\s+(?:\p{Lu}[\p{L}'-]+\s+){1,3}(?:Street|St\.|Road|Rd\.|Avenue|Lane|Drive|Way|Close|Court)\b/gu,
  // Nom annonce : civilite, ou role (contact, proprietaire, agent...).
  new RegExp(`(?<![\\p{L}\\d])${M_CIVILITE}\\s+${NOM_PROPRE}(?:\\s+${NOM_PROPRE}){0,2}`, "gu"),
];
const ROLE_NOM = new RegExp(`(\\b(?:[Cc]ontact(?:ez)?|[Aa]gent(?:e)?|[Pp]ropri[ée]taires?|[Vv]endeurs?|[Vv]endeuse|[Nn][ée]gociat(?:eur|rice)|[Cc]onseill(?:er|[eè]re)|[Oo]wner|[Ss]eller|[Ee]igent[üu]mer(?:in)?|[Vv]erk[äa]ufer(?:in)?|[Aa]nsprechpartner(?:in)?|[Rr]endez-vous avec|[Vv]isites? avec)\\s*:?\\s*\\n?\\s*)(${NOM_PROPRE}(?:\\s+${NOM_PROPRE}){0,2})`, "gu");
/** Prenom ou nom frequent suivi d'un autre nom propre : « Jean Dupont ». */
const PAIRE_NOM = new RegExp(`(?<![\\p{L}\\d-])(${NOM_PROPRE})\\s+(${NOM_PROPRE})(?![\\p{L}-])`, "gu");

export const REPERE_RE = /\[\[R\d{1,4}\]\]/g;

/**
 * Annonce : chaque donnee personnelle devient un repere [[R1]] ; la table
 * reste chez nous. Avec `vocabulaire` (passerelle), tout mot a majuscule
 * inconnu du site devient aussi un repere : un nom sans civilite
 * (« Appelez Prenom Nom », « proprietaire Nom ») ne sort pas, et revient tel
 * quel au retour. `inconnus` et `mots` servent au controle de doute.
 */
export function mettreReperes(texte: string, reperes: Reperes = new Map(), vocabulaire?: ReadonlyMap<string, string>): { texte: string; reperes: Reperes; inconnus: number; mots: number } {
  // Un repere deja ecrit dans le texte colle ne doit pas etre pris pour un des notres.
  let s = normaliser(texte).replace(/\[\[(R\d{1,4})\]\]/g, "($1)");
  const parValeur = new Map([...reperes].map(([k, v]) => [v, k] as const));
  const poser = (v: string): string => {
    const connu = parValeur.get(v);
    if (connu) return connu;
    const r = `[[R${reperes.size + 1}]]`;
    reperes.set(r, v);
    parValeur.set(v, r);
    return r;
  };
  for (const re of MOTIFS_ANNONCE) {
    s = s.replace(re, (m) => {
      if (m.includes("[[R")) return m;
      const debut = m.match(/^\s*/)?.[0] ?? "";
      const fin = m.match(/\s*$/)?.[0] ?? "";
      const coeur = m.trim();
      return coeur ? `${debut}${poser(coeur)}${fin}` : m;
    });
  }
  s = s.replace(ROLE_NOM, (_m, role: string, nom: string) => `${role}${poser(nom)}`);
  s = s.replace(PAIRE_NOM, (m, a: string, b: string) => (NOMS_FREQUENTS.has(cleMot(a)) || NOMS_FREQUENTS.has(cleMot(b)) ? poser(m) : m));
  let inconnus = 0;
  let mots = 0;
  if (vocabulaire) {
    // Les reperes deja poses ne sont pas relus (« R1 » n'est pas un mot).
    s = s.split(/(\[\[R\d{1,4}\]\])/).map((morceau, i) => (i % 2 ? morceau : morceau.replace(/\p{L}[\p{L}'’-]*/gu, (mot) => {
      if (mot.length < 3) return mot;
      mots++;
      if (!/^\p{Lu}/u.test(mot)) return mot;
      const cles = mot.split(/['’-]/).filter((x) => x.length >= 2).map(cleMot);
      if (cles.length && cles.every((c) => vocabulaire.has(c))) return mot;
      inconnus++;
      return poser(mot);
    }))).join("");
  }
  return { texte: s, reperes, inconnus, mots };
}

/** Remet le texte d'origine a la place des reperes. `json` : la reponse est du JSON, valeurs echappees. */
export function remettreReperes(texte: string, reperes: Reperes, json = true): string {
  if (!reperes.size) return texte;
  return texte.replace(REPERE_RE, (r) => {
    const v = reperes.get(r);
    if (v === undefined) return "";
    return json ? JSON.stringify(v).slice(1, -1) : v;
  });
}

// ---------------------------------------------------------- controle final

const CHIFFRES_EN_LETTRES = "z[ée]ro|un|deux|trois|quatre|cinq|six|sept|huit|neuf|zero|oh|one|two|three|four|five|seven|eight|nine|null|eins|zwei|drei|vier|f[üu]nf|sechs|sieben|acht|neun";
const SUITE_EN_LETTRES = new RegExp(`(?<!\\p{L})(?:(?:${CHIFFRES_EN_LETTRES})[\\s,.-]+){5,}(?:${CHIFFRES_EN_LETTRES})(?!\\p{L})`, "iu");
const ARROBASE_DEGUISEE = /\b(?:arobase|arrobase|klammeraffe|at sign)\b|[([{]\s*(?:at|a)\s*[)\]}]|[\p{L}\d]\s+at\s+[\p{L}\d-]+\s*(?:\.|\bdot\b|\bpoint\b|\bpunkt\b)\s*[a-z]{2,}/iu;

/**
 * Ce qui aurait echappe au nettoyage : code court de la raison, ou null si
 * le texte peut partir. Au moindre doute, l'appel est bloque.
 */
export function resteDouteux(texte: string, famille: "visiteur" | "annonce"): string | null {
  const s = texte.replace(REPERE_RE, " ").replace(REPERE_MASQUE, " ").replace(REFERENCE, " ");
  if (/@/.test(s)) return "arobase";
  if (ARROBASE_DEGUISEE.test(s)) return "arobase_deguisee";
  if (SUITE_EN_LETTRES.test(s)) return "numero_en_lettres";
  if (/\b[A-Z]{2}\d{2}(?: ?[A-Z0-9]{4}){3,}/.test(s)) return "iban";
  if (/\b(?:cadastral|parcelle|parzelle|kataster)\w*[^\n]{0,20}\b\d{2,5}\/\d{2,6}\b/i.test(s)) return "cadastre";
  // Suite de 8 chiffres ou plus : ni date, ni annees, ni montant.
  for (const m of s.matchAll(/(?<![\d.,])\+?\d(?:[ ./()-]{0,2}\d){7,}/g)) {
    const brut = m[0].trim();
    if (UNITE.test(s.slice((m.index ?? 0) + m[0].length))) continue;
    if (/^\d{1,2}[ ./-]\d{1,2}[ ./-]\d{4}(?:[ -]+\d{1,2}[ ./-]\d{1,2}[ ./-]\d{4})?$/.test(brut) || /^\d{4}-\d{2}-\d{2}$/.test(brut)) continue;
    if (/^(?:1[89]|20)\d{2}(?:[ /-]+(?:1[89]|20)\d{2})+$/.test(brut)) continue;
    if (/^\d{1,2}(?:[ .]\d{3}){2}$/.test(brut) && famille === "annonce") continue;
    // Colonnes de nombres courts d'une annonce (« 3 2 120 45 2019 ») : pas un numero.
    if (famille === "annonce" && !/[+()]/.test(brut) && brut.split(/[ ]+/).some((x) => x.length === 1)) continue;
    return "numero";
  }
  return null;
}
