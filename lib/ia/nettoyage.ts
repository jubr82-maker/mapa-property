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
import { PERSONNES_MAPA } from "@/lib/crm/fiche";
import { MOTS_COURANTS } from "@/lib/ia/mots-courants";
import { numeroEnLettres } from "@/lib/ia/nombres-lettres";
import { ANNEES_LIEES, chiffresSimples, PRIX_LIES, remplacerSixChiffres, remplacerTelephones, trouverTelephones } from "@/lib/ia/telephones";

/** Une seule forme d'ecriture : chiffres de toute ecriture, caracteres invisibles, espaces speciaux. */
export function normaliser(texte: string): string {
  return chiffresSimples(String(texte ?? "").normalize("NFKC"))
    .replace(/[\p{Cf}\u034F\u115F\u1160\u3164\uFFA0\uFE00-\uFE0F]/gu, "")
    .replace(/(?<=\d)\p{Me}/gu, "")
    .replace(/\p{Zs}/gu, " ");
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
    "damien daniel daniela danielle david denis didier dominique edouard elena elisabeth elise elodie emilie emma emmanuel eric erika esther etienne eva fabien fabienne fabio fabrice felix fernand fernando florence florian francis francisco franck francois francoise frank " +
    "gabriel gaston genevieve georges gerard gilbert gilles giovanni gregory guillaume guy hans heinz helene henri herve hubert hugo ines ingrid irene isabelle ivan jacqueline jacques james jean jeanne jennifer jerome jessica joana joao joel johanna john jorge jose josee joseph josette josiane julia julie julien juliette jurgen " +
    "karim karin karl katia klaus kevin laetitia laura laurence laurent lea leon lena liliane linda lisa louis louise luc luca lucas lucie ludovic luis luisa lydie madeleine manuel manuela marc marcel marco margot maria marianne marie marine mario marion martin martine mathieu mathilde matthias maurice max maxime melanie michael michel michele miguel mireille mohamed monika monique myriam " +
    "nadia nadine nathalie nicolas nicole noemie norbert oliver olivier oscar pascal patricia patrick paul paula paulo pedro peter petra philippe pierre rachel ralph raymond regis remi renate rene ricardo richard robert roger roland romain rosa rui sabine samuel sandra sandrine sara sarah sebastien serge silvia simon simone sofia sonia sophie stefan stephan stephane stephanie susanne suzanne sven sylvain sylvie " +
    "tania thierry thomas tom valerie veronique victor vincent virginie vivian walter werner william wolfgang xavier yann yannick yasmine yves yvette yvonne zoe " +
    "almeida alves bauer becker berg bernardi bertrand carvalho costa da-silva dias dos-santos dubois dupond dupont durand faber fernandes ferreira feller fischer fonseca garcia gomes goncalves gonzalez hansen hoffmann huber jacobs kayser keller kieffer klein koch kohn kremer krier lambert lang lefebvre legrand leroy lopes lopez ludwig marques martinez martins meier mendes meyer molitor moreau muller nguyen oliveira pereira peters petit perez pinto reding reuter ribeiro richter rodrigues rossi rousseau santos schaefer schiltz schmidt schmit schmitz schneider schroeder schumacher schulz silva simon smith soares sousa thill theis teixeira thoma wagner weber weis weiss welter weyland wolff zimmer"
  )
    .split(/\s+/)
    // Personnes de MAPA Property : prises dans la seule liste fermee qui les
    // nomme (lib/crm/fiche.ts), jamais recopiees ici (serie 3, 26/12).
    .concat(PERSONNES_MAPA.flatMap((p) => p.split("_"))),
);

/**
 * Mots courants qui sont aussi des noms de famille ou des prenoms (defauts 15
 * du controle et A4 du 26 dec.). Ils restent dans NOMS_FREQUENTS, mais ne
 * sont plus masques automatiquement, quelle que soit leur ecriture
 * (« 4-Zimmer-Wohnung », « drei Zimmer », « Klein aber hell ») : dans une
 * annonce ils sont SIGNALES a Julien, qui decide ; chez un visiteur ils
 * passent. Apres une formule qui annonce un nom (« Madame Weiss »,
 * « je m'appelle pierre »), ils sont retires comme tout autre mot.
 */
export const MOTS_AUSSI_NOMS: ReadonlySet<string> = new Set("berg claire frank guy keller klein koch lang marine max olivier petit pierre rosa weiss zimmer".split(" "));
const motAussiNom = (mot: string): boolean => MOTS_AUSSI_NOMS.has(cleMot(mot));

// ------------------------------------------- formules qui annoncent un nom

/**
 * Formules apres lesquelles vient souvent un nom (A3 et A5 du 26 dec.), dans
 * les langues du site. Les mots qui suivent sont traites comme un nom MEME
 * en minuscules et MEME s'ils sont aussi une localite (« appelez Mersch »).
 */
const FORMULES_NOM_I = [
  // fr
  "appel(?:ez|er|les)", "contact(?:ez|er)", "demand(?:ez|er)", "monsieur", "madame", "mademoiselle", "mme", "mlle", "propri[ée]taires?",
  "joign(?:ez|re)", "t[ée]l[ée]phon(?:ez|er)(?:\\s+[àa])?", "interlocut(?:eur|rice)", "vendeu(?:r|se)\\s*:", "bailleu(?:r|se)\\s*:",
  // en
  "call", "contact", "ask(?:\\s+for)?", "owner", "miss", "mister", "madam", "sir", "landlord", "seller\\s*:",
  // de
  "rufen\\s+sie", "kontaktieren\\s+sie", "fragen\\s+sie(?:\\s+nach)?", "wenden\\s+sie\\s+sich\\s+an", "herrn?", "frau", "eigent[üu]mer(?:in)?",
  "kontakt", "ansprechpartner(?:in)?", "besitzer(?:in)?", "vermieter(?:in)?", "verk[äa]ufer(?:in)?",
  // lb
  "h[äa]r", "madamm",
].join("|");
/**
 * Presentation et signature : le nom suit a coup sur. Jusqu'a trois mots
 * sont retires, meme courants (« je m'appelle pierre mersch »).
 */
const PRESENTATIONS_I = [
  "je\\s+m['’\\s]\\s*appelle", "nom\\s+de\\s+famille\\s*:?", "de\\s+la\\s+part\\s+de", "sign(?:é|ée)(?:\\s+par)?", "signed(?:\\s+by)?", "je\\s+me\\s+(?:nomme|pr[ée]nomme)", "mon\\s+(?:nom|pr[ée]nom)\\s+(?:est|c['’]est)", "moi\\s+c['’]est", "nom\\s*:", "pr[ée]nom\\s*:",
  "cordialement", "bien\\s+[àa]\\s+vous", "salutations",
  "call\\s+me", "my\\s+name\\s+is", "my\\s+name['’]s", "i['’]m\\s+called", "name\\s*:", "regards",
  "ich\\s+hei(?:ß|ss)e", "mein\\s+(?:vor|nach|familien)?name\\s+(?:ist|lautet)", "(?:mit\\s+freundlichen|viele|liebe|beste)\\s+gr[üu](?:ß|ss)en?", "gr[üu](?:ß|ss)e",
  "ech\\s+heeschen", "m[äa]in\\s+numm\\s+ass",
].join("|");
/** « M. » : ecriture exacte (« m. » serait aussi « 120 m. »). */
const FORMULES_NOM_C = "M\\.";
/** Autres civilites abregees, toute casse, jamais apres un nombre (« 8 hr »). */
const FORMULES_NOM_ABR = "mrs?\\.?|ms\\.?|hr\\.?|fr\\.|dr\\.|sr\\.";
const PRESENTATION = new RegExp(`(?<![\\p{L}])(?:${PRESENTATIONS_I})(?![\\p{L}])`, "giu");
const FORMULES_NOM: RegExp[] = [
  new RegExp(`(?<![\\p{L}])(?:${FORMULES_NOM_I})(?![\\p{L}])`, "giu"),
  new RegExp(`(?<![\\p{L}])(?:${FORMULES_NOM_C})`, "gu"),
  new RegExp(`(?<![\\p{L}\\d])(?<!\\d\\s?)(?:${FORMULES_NOM_ABR})(?![\\p{L}])`, "giu"),
];
/** Particule d'un nom (« Monsieur de Wiltz », « Madame d'Wiltz ») : sautee, le mot suivant est le nom. */
export const PARTICULE = /^(?:de|du|von|vom|van|der|den)$/i;

/** Mots qui ne peuvent pas etre un nom apres une formule : la lecture s'arrete. */
export const PAS_UN_NOM: ReadonlySet<string> = new Set((
  "nous notre nos vous votre vos moi me te le la les un une des du de au aux a et ou en pour par sur dans avec sans chez agence agences mapa property ce cet cette ces qui que quoi dont il elle ils elles on je tu y ne pas plus si ici svp merci afin depuis des " +
  "directement rapidement vite maintenant aujourd demain lundi mardi mercredi jeudi vendredi samedi dimanche matin soir info infos information informations renseignements details detail visite visites rendez rdv agent agents numero telephone mail email " +
  "us our the an your you my and or for by at in on to with now today directly please more any of from via about if whether questions question " +
  "uns unser unsere unseren unserem ihr ihre ihren ihnen sie den die das dem der ein eine einen einem und oder fur mit bei zu jetzt heute direkt bitte ich bin mehr unter " +
  "mir mich iech mat"
).split(/\s+/));

export type MotNom = { debut: number; fin: number; mot: string };

/**
 * Mots places juste apres une formule qui annonce un nom : un a trois, la
 * lecture s'arrete au premier mot qui ne peut pas etre un nom (« nous »,
 * « pour », « the »...) ou a la fin de la ligne.
 */
export function motsApresFormule(texte: string, vocabulaire?: ReadonlyMap<string, string>): MotNom[] {
  const out: MotNom[] = [];
  const trouvees = [
    ...[...texte.matchAll(PRESENTATION)].map((f) => ({ f, presentation: true })),
    ...FORMULES_NOM.flatMap((re) => [...texte.matchAll(re)].map((f) => ({ f, presentation: false }))),
  ];
  for (const { f, presentation } of trouvees) {
    let i = (f.index ?? 0) + f[0].length;
    for (let n = 0; n < 3; n++) {
      const sep = /^[ \t]*(?:[:,\-–][ \t]*)?\n?[ \t]*/.exec(texte.slice(i))?.[0] ?? "";
      if (n > 0 && /[:,\n]/.test(sep)) break;
      const m = /^\p{L}[\p{L}'’.-]*/u.exec(texte.slice(i + sep.length));
      if (!m) break;
      // « d'Wiltz » : la particule colle au nom.
      const dp = /^d['’](?=\p{L}{2,})/iu.exec(m[0]);
      if (dp) { i += sep.length + dp[0].length; n--; continue; }
      // « de Wiltz », « von Berg » : la particule n'arrete pas la lecture.
      if (n === 0 && PARTICULE.test(m[0]) && /^\s+\p{L}/u.test(texte.slice(i + sep.length + m[0].length))) { i += sep.length + m[0].length; n--; continue; }
      const mot = m[0].replace(/[.'’-]+$/, "");
      if (mot.length < 2 || /^[dlj]['’]/i.test(mot) || PAS_UN_NOM.has(cleMot(mot)) || /^\[/.test(mot)) break;
      // Apres « Madame », « appelez »... : le 2e et le 3e mot ne sont un nom
      // que s'ils ont une majuscule ou sont inconnus du site (« Madame Weiss
      // cherche » : « cherche » reste). Apres une presentation : toujours.
      if (n > 0 && !presentation && vocabulaire && mot === mot.toLowerCase() && vocabulaire.has(cleMot(mot))) break;
      const debut = i + sep.length;
      if (!out.some((x) => x.debut === debut)) out.push({ debut, fin: debut + mot.length, mot });
      i = debut + mot.length;
    }
  }
  return out;
}

/** Remplace des mots reperes par leur position (de la fin vers le debut). */
function remplacerMots(texte: string, mots: readonly MotNom[], par: (m: MotNom) => string): string {
  let s = texte;
  for (const m of [...mots].sort((a, b) => b.debut - a.debut)) s = s.slice(0, m.debut) + par(m) + s.slice(m.fin);
  return s;
}

// ---------------------------------------------------------------- visiteur

/** Rue nommee sans numero (« j'habite rue du Commerce ») et voie puis numero. */
const RUE_NOMMEE = /\b(?:rue|avenue|boulevard|bd|impasse|all[ée]e|chemin|sentier|ruelle)\s+(?!(?:calme|pi[ée]tonne|commer[cç]ante|passante|tranquille|principale)\b)(?:(?:de|du|des|la|le|les)\s+|d['’]|l['’])*[\p{L}'’-]+(?:\s+(?!(?:a|à|au|et|ou|en|je|pour|avec|mais|dans|sur|pr[eè]s|est|il|elle)\b)[\p{L}'’-]+){0,3}(?:\s*,?\s*\d{1,4}[a-z]?\b)?/giu;
/**
 * Autres voies (route, place, cote, montee, quai, Grand-Rue) : seulement
 * avec un nom a majuscule ou un numero, pour garder « place de parking ».
 */
export const RUE_AUTRE: RegExp[] = [
  /\bgrand[- ]rue\b(?:\s*,?\s*\d{1,4}[a-z]?\b)?/giu,
  /(?:\b\d{1,4}[a-z]?\s*,?\s+)?\b(?:route|place|c[ôo]te|mont[ée]e|quai)\s+(?:(?:de|du|des|la|le|les)\s+|d['’]|l['’])*\p{Lu}[\p{L}'’-]+(?:\s*,?\s*\d{1,4}[a-z]?\b)?/gu,
  /\b\d{1,4}[a-z]?\s*,?\s+(?:route|place|c[ôo]te|mont[ée]e|quai)\s+(?:(?:de|du|des|la|le|les)\s+|d['’]|l['’])*[\p{L}'’-]{3,}/giu,
  /\b(?:route|place|c[ôo]te|mont[ée]e|quai)\s+(?:(?:de|du|des|la|le|les)\s+|d['’]|l['’])*[\p{L}'’-]{3,}\s*,?\s*\d{1,4}[a-z]?\b(?!\s*(?:€|eur|m2|m²|%|km|min|chambres?|pi[eè]ces?|places?|voitures?))/giu,
  // « Luxemburger Strasse 12 » : voie allemande en deux mots, avec numero.
  /\b\p{L}{3,}\s+(?:stra(?:ss|ß)e|str\.|weg|platz|gasse|allee)\s+\d{1,4}[a-z]?\b/giu,
];
export const RUE_DE = /\b[\p{L}-]{3,}(?:stra(?:ss|ß)e|gasse|allee)\b(?:\s+\d{1,4}[a-z]?\b)?/giu;
export const CADASTRE = /\b(?:num[ée]ro|n[°o]\.?)?\s*(?:cadastral(?:e|es)?|cadastre|parcelle|parzelle|kataster(?:nummer)?|cadastral number|plot number)\s*(?:num[ée]ro|n[°o]\.?|nr\.?|number|:)?\s*:?\s*(?=[\w/ .-]*\d)[A-Z]{0,3}\s?\d[\d/ .-]*/giu;
/** « 123/4567 » seul ; ni une date (01/03/2027) ni une plage d'annees (2015/2018). */
export const NUMERO_CADASTRAL_SEUL = /(?<![\d/])\d{1,5}\/(?!(?:19|20)\d{2}\b)\d{3,6}\b(?!\/)/g;
const MOIS = "(?:janvier|f[ée]vrier|mars|avril|mai|juin|juillet|ao[uû]t|septembre|octobre|novembre|d[ée]cembre|january|february|march|april|may|june|july|august|september|october|november|december|januar|februar|m[äa]rz|juni|juli|oktober|dezember|abr[ëe]ll|mee|janeiro|fevereiro|mar[çc]o|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro)";
/** « 3 mai 1980 », « 1er mai 1980 », « 3 de maio de 1980 », « May 3, 1980 », « 03/05/1980 ». */
const DATE_ENTIERE = `(?:\\d{1,2}(?:er|st|nd|rd|th|\\.)?\\s*(?:de\\s+|of\\s+)?${MOIS}\\.?,?\\s+(?:de\\s+)?\\d{2,4}|${MOIS}\\s+\\d{1,2}(?:st|nd|rd|th)?,?\\s+\\d{2,4}|\\d{1,2}\\s*[./-]\\s*\\d{1,2}\\s*[./-]\\s*\\d{2,4})`;
/** « a Wiltz », « in Esch an der Alzette » : le lieu, entre « ne » et la date (audit B5). */
const LIEU_NAISSANCE = "(?:[ \\t]*,?[ \\t]+(?:[àa]|in|at|zu|em|en)[ \\t]+\\p{L}[\\p{L}'’-]*(?:[ \\t]+(?!(?:le|on|am|den|the|a)[ \\t])[\\p{L}'’-]+){0,4})?";
/** Un projet ou un immeuble « ne en 2019 » n'est pas une personne. */
const PAS_UNE_PERSONNE = "(?<!(?:projet|programme|r[ée]sidence|maison|immeuble|b[âa]timent|lotissement|quartier|concept|id[ée]e|agence|marque)s?\\s+(?:est\\s+|sont\\s+)?)";
export const NAISSANCE = new RegExp(
  `(?<!\\p{L})(?:` +
    `${PAS_UNE_PERSONNE}n[ée]{1,2}(?:\\(?e\\)?)?s?\\s+(?:le|en)\\s*:?\\s*\\d[\\d\\s./-]*(?:\\s*${MOIS}\\s+\\d{2,4})?` +
    `|(?:(?:date\\s+de\\s+)?naissance|born|date\\s+of\\s+birth|birth\\s*date|geboren|gebuer(?:en)?|geburtsdatum)(?:\\s+(?:on|am|den))?\\s*:?\\s*\\d[\\d\\s./-]*(?:\\s*${MOIS}\\s+\\d{2,4})?` +
    `|(?:n[ée]{1,2}(?:\\(?e\\)?)?s?|naissance|born|geboren|geb\\.|gebuer(?:en)?|nascid[oa]s?|date\\s+of\\s+birth)${LIEU_NAISSANCE}\\s*[,:]?\\s*(?:(?:le|on|am|den|the|em|a)\\s+)?${DATE_ENTIERE}` +
    `)`,
  "giu",
);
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
 * Serie 6 (controle neutre, point 3) : vrai si le nettoyage visiteur garde ce
 * mot tel quel ou le corrige vers un mot du site (localite, vocabulaire, mot
 * courant aussi nom). Le masquage des contacts ne touche pas ces mots : un
 * contact et un non-client du meme nom donnent alors le meme texte.
 */
export function gardeParLeVisiteur(mot: string, vocabulaire: ReadonlyMap<string, string>): boolean {
  if (mot.length <= 2) return true;
  const cle = cleMot(mot);
  return vocabulaire.has(cle) || motAussiNom(mot) || motProche(cle, vocabulaire) !== null;
}

/**
 * Texte d'un visiteur : masque, puis reduit aux mots connus du site.
 * `retires` (facultatif) recoit les mots inconnus retires, pour le controle
 * final de la passerelle (un texte brut glisse ailleurs est reconnu).
 */
export function nettoyerTexteVisiteur(texte: string, vocabulaire: ReadonlyMap<string, string>, connues: readonly ValeurConnue[] = [], retires?: Set<string>): string {
  let s = normaliser(texte);
  // Nom annonce (« je m'appelle », « Madame », « appelez »...), meme en
  // minuscules et meme s'il est aussi un mot du site ou une localite.
  s = remplacerMots(s, motsApresFormule(s, vocabulaire), (m) => {
    if (m.mot.length >= 3) retires?.add(m.mot);
    return "[nom]";
  });
  s = remplacerSixChiffres(remplacerTelephones(s, () => "[téléphone]"), () => "[nombre]");
  s = s.replace(CADASTRE, " [cadastre] ").replace(NUMERO_CADASTRAL_SEUL, "[cadastre]").replace(NAISSANCE, "[naissance]");
  // Plages d'annees et fourchettes de prix : mises a l'abri, maskPii les
  // prendrait pour un telephone (audit B1).
  const plages: string[] = [];
  const garder = (m: string) => `\uE010${String.fromCharCode(0xe200 + plages.push(m) - 1)}\uE011`;
  s = texteVersIA(s.replace(ANNEES_LIEES, garder).replace(PRIX_LIES, garder), connues);
  s = s.replace(/\uE010(.)\uE011/gu, (_m, c: string) => plages[c.charCodeAt(0) - 0xe200] ?? "");
  // Adresses retirees : suivies par le controle final (aucune ne doit ressortir ailleurs).
  const adresse = (m: string) => { if (m.trim().length >= 6) retires?.add(m.trim()); return "[adresse]"; };
  s = s.replace(RUE_NOMMEE, adresse).replace(RUE_DE, adresse);
  for (const re of RUE_AUTRE) s = s.replace(re, adresse);
  // Nom complet sans formule (A-1 du controle) : deux mots qui sont des
  // prenoms ou noms frequents (« pierre weiss »), ou deux mots a majuscule
  // dont l'un en est un (« Claire Lang here ») : retires.
  s = s.replace(/(?<![\p{L}\d'’-])(\p{L}[\p{L}'’-]+)\s+(\p{L}[\p{L}'’-]+)(?![\p{L}'’-])/gu, (m, a: string, b: string) => {
    const freq = (x: string) => NOMS_FREQUENTS.has(cleMot(x)) || motAussiNom(x);
    const maj = (x: string) => /^\p{Lu}/u.test(x);
    if ((freq(a) && freq(b)) || (maj(a) && maj(b) && (freq(a) || freq(b)))) {
      for (const x of [a, b]) if (x.length >= 3) retires?.add(x);
      return "[nom] [nom]";
    }
    return m;
  });
  // Reperes et references mis a l'abri pendant le controle des mots.
  const abri: string[] = [];
  const cacher = (m: string) => `\uE000${String.fromCharCode(0xe100 + abri.push(m) - 1)}\uE001`;
  s = s.replace(REPERE_MASQUE, cacher).replace(REFERENCE, cacher);
  // Suite de 6 ou 7 chiffres sans unite et qui n'est pas un prix rond : retiree.
  s = s.replace(/(?<![\d.,])\d(?:[ .]?\d){5,6}(?![\d])/g, (m, pos: number, tout: string) => {
    const chiffres = m.replace(/\D/g, "");
    return UNITE.test(tout.slice(pos + m.length)) || /00$/.test(chiffres) ? m : cacher("[nombre]");
  });
  s = s.replace(/\p{L}+/gu, (mot) => {
    if (mot.length <= 2) return mot;
    const cle = cleMot(mot);
    if (vocabulaire.has(cle) || motAussiNom(mot)) return mot;
    const proche = motProche(cle, vocabulaire);
    if (proche) return proche;
    if (mot.length >= 3) retires?.add(mot);
    return cacher("[mot]");
  });
  s = s.replace(/\uE000(.)\uE001/gu, (_m, c: string) => abri[c.charCodeAt(0) - 0xe100] ?? "");
  // Formule devenue lisible apres la correction d'une faute (« je m'apelle
  // Mersch » -> « je m'appelle ») : le nom qui suit est retire aussi.
  s = remplacerMots(s, motsApresFormule(s, vocabulaire), (m) => {
    if (m.mot.length >= 3) retires?.add(m.mot);
    return "[nom]";
  });
  s = s.replace(/(?:\[mot\][\s,.'’-]*){2,}/g, "[mot] ").replace(/[ \t]{2,}/g, " ").trim();
  // Passage encore douteux (numero ecrit en lettres, arobase deguisee...) :
  // CE passage ne part pas, le reste de la question oui (A5).
  return s.split(/(?<=[.!?\n])\s+/).map((p) => (resteDouteux(p, "visiteur") ? "[passage retiré]" : p)).join(" ").trim();
}

// ----------------------------------------------------------------- annonce

export type Reperes = Map<string, string>;

const M_CIVILITE = "(?:M\\.|Mr\\.?|Mrs\\.?|Ms\\.?|Mme|Mlle|Monsieur|Madame|Mademoiselle|Ma[iî]tre|Me|Herrn?|Frau|Dr\\.?)";
const NOM_PROPRE = "\\p{Lu}[\\p{L}'’-]+";
/**
 * Donnees personnelles reconnaissables a leur forme, par type (serie 4) :
 * servent au masquage des annonces (ci-dessous) et a la barriere 3 de
 * lib/ia/barrieres.ts, qui bloque l'envoi.
 */
export const DONNEES_PAR_TYPE: readonly { type: "email" | "telephone" | "iban" | "naissance" | "cadastre" | "adresse"; re: RegExp }[] = [
  // Lien qui porte une adresse e-mail ou un numero.
  { type: "email", re: /(?:mailto|tel|sms):[^\s"'<>]+/gi },
  { type: "email", re: /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+/g },
  { type: "iban", re: /\b[A-Z]{2}\d{2}(?: ?[A-Z0-9]{4}){2,7}(?: ?[A-Z0-9]{1,4})?\b/g },
  { type: "naissance", re: NAISSANCE },
  { type: "cadastre", re: CADASTRE },
  { type: "cadastre", re: NUMERO_CADASTRAL_SEUL },
  // Telephone international, puis portable et fixe luxembourgeois. Tous les
  // separateurs : lib/ia/telephones.ts (audit B1). « 000 » n'est pas un
  // indicatif : c'est la fin d'un prix (« 450 000 - 500 000 »).
  { type: "telephone", re: /(?:\+|\b00(?!0))\d{1,3}(?:[\s./()-]*\d){6,12}/g },
  { type: "telephone", re: /\b6[2-9]1[\s./-]?\d{3}[\s./-]?\d{3}\b/g },
  { type: "telephone", re: /(?<![\d.,])\b\d{2}(?:[ .-]\d{2}){2,4}\b(?![ .-]?\d)(?!\s*(?:€|eur\b|euros?\b|m2|m²|%))/gi },
  { type: "telephone", re: /\b(?:t[ée]l(?:[ée]phone)?|gsm|mobile|portable|phone|telefon|handy|fax)\b\.?\s*:?\s*\d[\d\s./()-]{4,}\d/gi },
  // Adresse exacte : numero et voie, voie et numero (FR, EN, DE).
  { type: "adresse", re: /\b\d{1,4}\s?(?:bis|ter|[a-z])?,?\s+(?:rue|route|avenue|av\.|boulevard|bd|chemin|place|all[ée]e|impasse|quai|cit[ée]|square|mont[ée]e|sentier|street|road|lane|drive)\b\s+[^,.;:|<>\n\d]{2,60}?(?=\s*(?:[,.;:|<>\n]|\d|\bà\b|\ba\b|$))/giu },
  // « 12, op der Heed » ; « Baujahr 2019 am Waldrand » : une annee n'est pas un numero.
  { type: "adresse", re: /\b(?!(?:1[89]|20)\d{2}\b)\d{1,4}\s?(?:bis|ter|[a-z])?,?\s+(?:um|op|am|an der)\b\s+[^,.;:|<>\n\d]{2,60}?(?=\s*(?:[,.;:|<>\n]|\d|\bà\b|\ba\b|$))/giu },
  { type: "adresse", re: /\b(?:rue|route|avenue|av\.|boulevard|bd|chemin|all[ée]e|impasse|quai|mont[ée]e|sentier)\s+[^,.;:|<>\n\d]{2,50}?,?\s*\d{1,4}\s?[a-z]?\b(?!\s*(?:€|eur|m2|m²|%|chambres?|pi[eè]ces?|min|km|m\b))/giu },
  { type: "adresse", re: /\b\p{Lu}[\p{L}-]*(?:stra(?:ss|ß)e|str\.|weg|platz|gasse|allee|strooss)\s+\d{1,4}\s?[a-z]?\b/gu },
  { type: "adresse", re: /\b\d{1,4}[A-Za-z]?\s+(?:\p{Lu}[\p{L}'-]+\s+){1,3}(?:Street|St\.|Road|Rd\.|Avenue|Lane|Drive|Way|Close|Court)\b/gu },
];
/** Motifs personnels d'une annonce, dans l'ordre d'application. */
export const MOTIFS_ANNONCE: RegExp[] = [
  ...DONNEES_PAR_TYPE.map((d) => d.re),
  // Nom annonce : civilite, ou role (contact, proprietaire, agent...).
  new RegExp(`(?<![\\p{L}\\d])${M_CIVILITE}\\s+${NOM_PROPRE}(?:\\s+${NOM_PROPRE}){0,2}`, "gu"),
];
const ROLE_NOM = new RegExp(`(\\b(?:[Cc]ontact(?:ez)?|[Aa]gent(?:e)?|[Pp]ropri[ée]taires?|[Vv]endeurs?|[Vv]endeuse|[Nn][ée]gociat(?:eur|rice)|[Cc]onseill(?:er|[eè]re)|[Oo]wner|[Ss]eller|[Ee]igent[üu]mer(?:in)?|[Vv]erk[äa]ufer(?:in)?|[Aa]nsprechpartner(?:in)?|[Rr]endez-vous avec|[Vv]isites? avec)\\s*:?\\s*\\n?\\s*)(${NOM_PROPRE}(?:\\s+${NOM_PROPRE}){0,2})`, "gu");
/** Prenom ou nom frequent suivi d'un autre nom propre : « Jean Dupont ». */
const PAIRE_NOM = new RegExp(`(?<![\\p{L}\\d-])(${NOM_PROPRE})\\s+(${NOM_PROPRE})(?![\\p{L}-])`, "gu");

export const REPERE_RE = /\[\[R\d{1,4}\]\]/g;

/**
 * Mot montre a Julien sur l'ecran « Voici exactement ce qui part vers
 * l'IA » (A1 du 26 dec.) :
 *   - formule : apres « appelez », « Madame », « proprietaire »... (masque) ;
 *   - nom_frequent : prenom ou nom frequent (masque ; serie 6 : avec ou sans
 *     majuscule, jamais liberable par « C'est un mot normal ») ;
 *   - mot_aussi_nom : « Zimmer », « klein »... (signale, pas masque) ;
 *   - inconnu : mot absent des textes du site et des mots courants (masque
 *     par defaut depuis la serie 5, sauf « C'est un mot normal ») ;
 *   - choisi : masque par Julien.
 */
export type RaisonSignal = "formule" | "nom_frequent" | "mot_aussi_nom" | "inconnu" | "choisi";
export type Signal = { mot: string; raison: RaisonSignal; masque: boolean };

/** Ajoute un signal, une fois par mot et par raison. */
function signaler(l: Signal[] | undefined, mot: string, raison: RaisonSignal, masque: boolean) {
  if (l && !l.some((x) => x.mot === mot && x.raison === raison)) l.push({ mot, raison, masque });
}

/**
 * Serie 5 (26 dec. 2026, decision de Julien) : un mot signale « inconnu »
 * est masque par defaut. Le bouton « C'est un mot normal » le laisse
 * passer, mot par mot. Ce choix voyage avec les mots masques, sous la forme
 * "=mot" (meme liste, meme empreinte, meme accord). Il ne vaut que pour la
 * raison « inconnu » : jamais pour un mot masque apres une formule, un nom
 * frequent ou un mot choisi, et les trois barrieres restent actives avant.
 */
export const PREFIXE_NORMAL = "=";
export const choixValide = (m: unknown): m is string => masqueValide(m) || (typeof m === "string" && m.startsWith(PREFIXE_NORMAL) && masqueValide(m.slice(PREFIXE_NORMAL.length)));
const cleNormal = (m: string) => normaliser(m).toLowerCase();

/** Mot que Julien a choisi de masquer : lettres, chiffres, apostrophe, tiret ; 2 a 60 signes. */
export const masqueValide = (m: unknown): m is string => typeof m === "string" && /^[\p{L}\d][\p{L}\d'’ .-]{0,58}[\p{L}\d]$|^[\p{L}\d]{2}$/u.test(m.trim()) && m.trim() === m;

/**
 * Annonce : chaque donnee personnelle devient un repere [[R1]] ; la table
 * reste chez nous. Avec `vocabulaire` (passerelle), un mot inconnu du site
 * est masque par defaut et signale a Julien. Les barrieres de
 * lib/ia/barrieres.ts bloquent avant ce nettoyage un texte qui nomme une
 * personne. `inconnus` et `mots` servent au controle de doute.
 */
export function mettreReperes(
  texte: string,
  reperes: Reperes = new Map(),
  vocabulaire?: ReadonlyMap<string, string>,
  o: { masques?: readonly string[]; signales?: Signal[] } = {},
): { texte: string; reperes: Reperes; inconnus: number; mots: number } {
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
  // Mots declares normaux par Julien (serie 5), pour la seule raison « inconnu ».
  const normaux = new Set((o.masques ?? []).filter((m) => m.startsWith(PREFIXE_NORMAL) && masqueValide(m.slice(PREFIXE_NORMAL.length))).map((m) => cleNormal(m.slice(PREFIXE_NORMAL.length))));
  // Mot inconnu : masque par defaut, sauf s'il a ete declare normal.
  const inconnu = (mot: string): string => {
    if (normaux.has(cleNormal(mot))) {
      signaler(o.signales, mot, "inconnu", false);
      return mot;
    }
    signaler(o.signales, mot, "inconnu", true);
    return poser(mot);
  };
  // 1. Mots masques par Julien sur l'ecran d'apercu, partout ou ils figurent.
  for (const m of o.masques ?? []) {
    if (!masqueValide(m)) continue;
    const re = new RegExp(`(?<![\\p{L}\\d])${m.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\p{L}\\d])`, "giu");
    s = s.replace(re, (x) => poser(x));
    signaler(o.signales, m, "choisi", true);
  }
  // 2. Mots apres une formule qui annonce un nom, meme en minuscules.
  s = remplacerMots(s, motsApresFormule(s, vocabulaire), (m) => {
    signaler(o.signales, m.mot, "formule", true);
    return poser(m.mot);
  });
  s = remplacerSixChiffres(remplacerTelephones(s, poser), poser);
  for (const re of MOTIFS_ANNONCE) {
    s = s.replace(re, (m) => {
      if (m.includes("[[R")) return m;
      const debut = m.match(/^\s*/)?.[0] ?? "";
      const fin = m.match(/\s*$/)?.[0] ?? "";
      const coeur = m.trim();
      return coeur ? `${debut}${poser(coeur)}${fin}` : m;
    });
  }
  s = s.replace(ROLE_NOM, (_m, role: string, nom: string) => {
    signaler(o.signales, nom, "formule", true);
    return `${role}${poser(nom)}`;
  });
  // Paire « Prenom Nom » : masquee si l'un des deux est un nom frequent qui
  // n'est pas aussi un mot courant ; « Klein Zimmer » est seulement signale.
  s = s.replace(PAIRE_NOM, (m, a: string, b: string) => {
    const nom = (x: string) => NOMS_FREQUENTS.has(cleMot(x)) && !motAussiNom(x);
    if (nom(a) || nom(b)) {
      signaler(o.signales, m, "nom_frequent", true);
      return poser(m);
    }
    if (motAussiNom(a) && motAussiNom(b)) signaler(o.signales, m, "mot_aussi_nom", false);
    return m;
  });
  let inconnus = 0;
  let mots = 0;
  // Les reperes deja poses ne sont pas relus (« R1 » n'est pas un mot).
  s = s.split(/(\[\[R\d{1,4}\]\])/).map((morceau, i) => (i % 2 ? morceau : morceau.replace(/\p{L}[\p{L}'’-]*/gu, (mot) => {
    if (mot.length < 3) return mot;
    mots++;
    const cles = mot.split(/['’-]/).filter((x) => x.length >= 2).map(cleMot);
    // Mot courant qui est aussi un nom : jamais masque d'office, signale.
    // Controle neutre (serie 5) : dans un mot compose, seulement si les
    // autres parties sont connues (« Klein-Belvorian » reste masque).
    if (cles.some((c) => MOTS_AUSSI_NOMS.has(c)) && cles.every((c) => MOTS_AUSSI_NOMS.has(c) || MOTS_COURANTS.has(c) || !!vocabulaire?.has(c) || !vocabulaire)) {
      signaler(o.signales, mot, "mot_aussi_nom", false);
      return mot;
    }
    // Prenom ou nom frequent en minuscules (« dupont ») : masque et signale.
    if (!/^\p{Lu}/u.test(mot)) {
      if (cles.some((c) => NOMS_FREQUENTS.has(c))) {
        signaler(o.signales, mot, "nom_frequent", true);
        return poser(mot);
      }
      if (vocabulaire && mot.length >= 4 && !cles.every((c) => vocabulaire.has(c) || MOTS_COURANTS.has(c))) return inconnu(mot);
      return mot;
    }
    // Serie 6 (26 dec. 2026, decision de Julien) : un nom de la liste des
    // noms connus (« Dupont », « Schmit ») est toujours masque, avec ou sans
    // majuscule, sans bouton « C'est un mot normal » (raison nom_frequent).
    // Exception : un mot qui est aussi un mot courant de la langue
    // (« klein », « petit », « Zimmer ») suit les regles ci-dessus et
    // dessous (defaut 15 : jamais masque d'office).
    if (cles.some((c) => NOMS_FREQUENTS.has(c) && !MOTS_COURANTS.has(c) && !MOTS_AUSSI_NOMS.has(c))) {
      signaler(o.signales, mot, "nom_frequent", true);
      return poser(mot);
    }
    if (!vocabulaire) return mot;
    if (cles.length && cles.every((c) => vocabulaire.has(c) || MOTS_COURANTS.has(c))) return mot;
    inconnus++;
    // Serie 5 (26 dec.) : un mot inconnu est masque par defaut ; sur
    // l'ecran d'apercu, « C'est un mot normal » le laisse passer. Les
    // barrieres de lib/ia/barrieres.ts bloquent l'envoi avant ce nettoyage,
    // que le mot soit masque ou non. Les noms communs courants (« Zimmer »,
    // « Keller ») sont dans MOTS_COURANTS et ne sont pas masques.
    return inconnu(mot);
  }))).join("");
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

const ARROBASE_DEGUISEE = /\b(?:arobase|arrobase|klammeraffe|at sign)\b|\b(?:point|dot|punkt)\s+(?:lu|com|fr|de|be|net|org|eu|ch)\b|[([{]\s*(?:at|a)\s*[)\]}]|[\p{L}\d]\s+at\s+[\p{L}\d-]+\s*(?:\.|\bdot\b|\bpoint\b|\bpunkt\b)\s*[a-z]{2,}/iu;

/**
 * Ce qui aurait echappe au nettoyage : code court de la raison, ou null si
 * le texte peut partir. Au moindre doute, l'appel est bloque.
 */
export function resteDouteux(texte: string, famille: "visiteur" | "annonce"): string | null {
  const s = texte.replace(REPERE_RE, " ").replace(REPERE_MASQUE, " ").replace(REFERENCE, " ");
  if (/@/.test(s)) return "arobase";
  if (ARROBASE_DEGUISEE.test(s)) return "arobase_deguisee";
  if (numeroEnLettres(s)) return "numero_en_lettres";
  if (/\b[A-Z]{2}\d{2}(?: ?[A-Z0-9]{4}){3,}/.test(s)) return "iban";
  if (/\b(?:cadastral|parcelle|parzelle|kataster)\w*[^\n]{0,20}\b\d{2,5}\/\d{2,6}\b/i.test(s)) return "cadastre";
  if (trouverTelephones(s).length) return "numero";
  // Suite de 8 chiffres ou plus : ni date, ni annees, ni montant.
  const horsPrix = s.replace(PRIX_LIES, (m) => "x".repeat(m.length));
  for (const m of horsPrix.matchAll(/(?<![\d.,])\+?\d(?:[ ./()-]{0,2}\d){7,}/g)) {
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
