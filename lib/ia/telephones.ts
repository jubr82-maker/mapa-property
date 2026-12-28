// Reperage des numeros de telephone avant une IA (audit du 28 dec. 2026,
// defaut B1). Fonctions pures. Le separateur ne compte pas : espaces, tirets,
// barres, points, virgules, parentheses, signes invisibles, melanges. Ce qui
// decide, c'est la suite de chiffres, avec ou sans indicatif.
// Prix, surfaces, annees, dates, references et listes de nombres ne sont pas
// des numeros. En cas de vrai doute, le numero l'emporte (rien ne part).
// Utilise par lib/ia/barrieres.ts (blocage) et lib/ia/nettoyage.ts (masquage
// et controle final). Controle : scripts/test-audit-3-telephones.mts.
import { INDICATIFS } from "@/lib/geo/indicatifs";

export type Telephone = { debut: number; fin: number };
type Groupe = { v: string; debut: number; fin: number; sep: string; plus: number };

const CODES = new Set(Object.values(INDICATIFS).map((i) => i.indicatif.slice(1)));
const indicatifConnu = (c: string) => [1, 2, 3].some((n) => CODES.has(c.slice(0, n)));

/** Tout chiffre Unicode devient 0-9, a la meme position (le texte garde sa longueur). */
export function chiffresSimples(texte: string): string {
  return texte.replace(/\p{Nd}/gu, (c) => {
    if (c >= "0" && c <= "9") return c;
    const simple = c.normalize("NFKC");
    if (/^\d$/.test(simple)) return simple.padEnd(c.length, "\u2060");
    // Les chiffres d'une ecriture se suivent, de 0 a 9 : la valeur est le rang.
    const cp = c.codePointAt(0) ?? 0;
    let rang = 0;
    while (/\p{Nd}/u.test(String.fromCodePoint(cp - rang - 1))) rang++;
    return String(rang % 10).padEnd(c.length, "\u2060");
  });
}

// ------------------------------------------------ nombres qui ne sont pas des numeros

const effacer = (m: string) => "x".repeat(m.length);
const ANNEE = "(?:1[89]|20)\\d{2}";
/** Plage ou liste d'annees : « 2015/2018 », « 1980 - 1995 ». */
export const ANNEES_LIEES = new RegExp(`(?<![\\d+][ ./-]?)${ANNEE}(?:\\s*[/-]\\s*${ANNEE})+(?![ ./-]?\\d)`, "g");
// Huit chiffres : un prix seulement s'il finit par 000 (« 12 500 000 »), sinon
// un fixe luxembourgeois (« 26 123 400 »). Neuf chiffres : jamais un prix.
const PRIX_ROND = "(?:[1-9]\\d{0,2}[ .'’]\\d{3}|[1-9][ .'’]\\d{3}[ .'’]\\d{3}|[1-9]\\d[ .'’]\\d{3}[ .'’]000)(?<=00)";
/** Fourchette de prix ronds : « 450 000 - 500 000 », « 450.000 / 500.000 ». */
export const PRIX_LIES = new RegExp(`(?<![\\d+][ .,/-]?)${PRIX_ROND}(?:\\s*[/-]\\s*${PRIX_ROND})+(?![ .,/-]?\\d)`, "g");
const REPERES = /\[\[R\d{1,4}\]\]/g;
const UUID = /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi;
/** Un IBAN est deja arrete sous son propre type (DONNEES_PAR_TYPE, nettoyage.ts : meme motif). */
const IBAN = /\b[A-Z]{2}\d{2}(?: ?[A-Z0-9]{4}){2,7}(?: ?[A-Z0-9]{1,4})?\b/g;
const REFERENCES = new RegExp(`\\b[A-Z]{1,6}-${ANNEE}-\\d{2,5}\\b(?!-?\\d)`, "g");
const HEURE = /(?<![\d:])(?:[01]?\d|2[0-3]):[0-5]\d(?![\d:])/g;
const DATE_ISO = new RegExp(`(?<![\\d-])${ANNEE}-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\\d|3[01])(?![\\d-])`, "g");
const DATE = new RegExp(`(?<!\\d)(?:0?[1-9]|[12]\\d|3[01])([ ./-])(?:0?[1-9]|1[0-2])\\1${ANNEE}(?!\\d)`, "g");

/** Prix, surface : le nombre qui precede n'est pas un numero. */
const UNITE_FORTE = /^\s*(?:€|\$|£|%|(?:eur|euros?|chf|k|k€|m[23²³]|qm|sqm|ares?|ha|kwh|millions?|mio|mille)(?![\p{L}\d'’]))/iu;
/** Pieces, durees, distances : seulement apres un nombre d'un ou deux chiffres. */
const UNITE_FAIBLE = /^\s*(?:chambres?|pi[eè]ces?|bains?|sdb|wc|[ée]tages?|places?|voitures?|garages?|parkings?|caves?|lots|logements?|unit[ée]s|appartements?|km|m|cm|min|minutes?|kg|h|ans?|mois|jours?|zimmer|b[aä]der|stellpl[aä]tze|jahre?|bedrooms?|bathrooms?|rooms?|years?|months?|floors?)(?![\p{L}\d'’])/iu;
/** « 12, 15 et 18 m² » : l'unite de la fin vaut pour toute la liste. */
const SUITE_DE_LISTE = /^\s*(?:et|ou|[àa]|and|or|to|und|oder|bis)\s+\d+(?:[ .,]\d+)*/iu;
const MOT_PRIX = /(?:€|\$|£|(?<!\p{L})(?:eur|prix|budget|loyer|price|rent|preis|kaufpreis|miete))[\s:]{0,4}$/iu;

/** Mots apres lesquels vient un numero, dans la meme phrase. */
const MOTS_TEL = "t[ée]l(?:[ée]phon\\p{L}*)?\\.?|gsm|mobile?|portable|fax|phone|telefon\\p{L}*|telem[óo]vel|handy|whats ?app|sms";
const MOTS_APPEL = "r?app?el\\p{L}*|joindre|joign\\p{L}*|contact\\p{L}*|kontakt\\p{L}*|call|r[uü]f\\p{L}*|anruf\\p{L}*|erreich\\p{L}*|(?:mon|notre|son|my|our|meine?|unsere?)\\s+(?:num[ée]ro|number|nummer)";
const ANNONCE_TEL = new RegExp(`(?<!\\p{L})(?:${MOTS_TEL})(?!\\p{L})[^\\d\\n.!?]{0,24}$`, "iu");
const ANNONCE_APPEL = new RegExp(`(?<!\\p{L})(?:${MOTS_TEL}|${MOTS_APPEL})(?!\\p{L})[^\\d\\n.!?]{0,24}$`, "iu");

// ------------------------------------- numero court apres un mot d'appel

// Reprise de B1 (controle neutre du 28 dec. 2026) : un fixe luxembourgeois peut
// n'avoir que six chiffres. Apres un mot d'appel, toute suite de six chiffres
// ou plus est un numero, quelle que soit sa coupe (« 512-345 », « 5 12 345 »,
// « 512345-1 »), meme si elle finit par 00. Seuls restent un nombre suivi d'une
// unite, ou juste apres un mot de prix, de reference ou de liste.
const APPEL_COURT = `${MOTS_TEL}|${MOTS_APPEL}|phon\\p{L}*|ring(?:ing|s)?|dial|reach|compos(?:ez|er)|texto|uruf\\p{L}*|w[äa]hl(?:en|e|t)|meld(?:en|et|e)|mellt|landline|festnetz\\p{L}*|(?:mon|notre|ligne)\\s+(?:num|fixe)|[\\u260E\\u260F\\u2706\\u{1F4DE}\\u{1F4F1}\\u{1F4F2}]`;
/** Dans la meme phrase ; le point d'une abreviation (« M. », « tél. ») ne la finit pas. */
const MEME_PHRASE = "(?:[^\\d.!?]|(?<=(?<!\\p{L})(?:mr?|mmes?|mrs|dr|hr|fr|t[ée]l|n[or]?))\\.)";
const APPEL_PROCHE = new RegExp(`(?:(?<!\\p{L})(?:${APPEL_COURT})(?!\\p{L})${MEME_PHRASE}{0,24}|(?<![\\p{L}\\d])(?:t|ph)\\s?[.:][\\s(]*)$`, "iu");
const APPEL_LOIN = new RegExp(`(?<!\\p{L})(?:${APPEL_COURT})(?!\\p{L})${MEME_PHRASE}{0,90}$`, "iu");
/** Le nombre est annonce directement : « appelez-nous 51... », « ... au 51... », « ... : 51... ». */
const APPEL_DIRECT = new RegExp(`(?:(?<!\\p{L})(?:${APPEL_COURT})(?:[\\s-]+(?:moi|nous|me|us|uns|mich|eis|mech|sie|an))*|(?<!\\p{L})(?:aux?|le|on|at|unter|sous|op|num[ée]ro|number|nummer)|:)[\\s(-]*$`, "iu");
/** « Bitte unter 51... anrufen » : le mot d'appel vient apres. */
const APPEL_APRES = /^[\s)]*(?:\p{L}+\s+){0,2}(?:anrufen|erreichbar|erreichen|uruffen|uzeruffen|melden|joignable|pour\s+(?:me|nous)\s+joindre)(?!\p{L})/iu;
/** « ... ou le 51... » apres un numero deja repere. */
const NUMERO_SUIVANT = /^[\s,;/)]*(?:(?:ou|et|or|and|oder|und|sinon|puis)\s+)?(?:(?:aux?|le|on|at|unter|op)\s+)?[\s(]*$/iu;
/** « avant 18h », « 24/7 » entre le mot d'appel et le numero : ce ne sont pas des chiffres du numero. */
const HORAIRE = /(?<!\d)\d{1,2}(?:\s?(?:h(?:eures?)?(?:\s?\d{2})?|uhr|auer|am|pm)(?![\p{L}\d])|\s?j?\s?\/\s?[67]\s?j?(?=\s+\p{L}))/giu;
const PRIX_JUSTE_AVANT = /(?:€|\$|£|(?<!\p{L})(?:eur|prix|budget|loyer|price|rent|preis|kaufpreis|kaafpr[äe]is|miete)(?:\s+(?:de(?:\s+(?:vente|d[ée]part))?|demand[ée]|est|von|of|is|ist))*)[\s:]{0,4}$/iu;
const MONTANT_JUSTE_AVANT = /(?<!\p{L})(?:partir\s+de|jusqu['’]?\s*[àa]|moins\s+de|plus\s+de|environ|vendue?s?|up\s+to|ab)[\s:]{0,4}$/iu;
const REFERENCE_JUSTE_AVANT = /(?<!\p{L})(?:r[ée]f(?:[ée]rences?)?|referenz|dossier|mandat|objekt(?:nummer)?)[\s:.#-]{0,4}(?:n[°o]\.?\s*)?$/iu;
const LISTE_JUSTE_AVANT = /(?<!\p{L})(?:lots?|surfaces?|fl[äa]chen?|chambres?|pi[eè]ces?|[ée]tages?|niveaux|bedrooms?|floors?|units?|zimmer)(?:\s+(?:de|von|of))?[\s:]{0,4}$/iu;

function sansNombresOrdinaires(t: string): string {
  return t
    .replace(REPERES, effacer)
    .replace(UUID, effacer)
    .replace(IBAN, effacer)
    .replace(REFERENCES, effacer)
    .replace(HEURE, effacer)
    .replace(DATE_ISO, effacer)
    .replace(DATE, (m, sep: string, pos: number, tout: string) => {
      const avant = tout.slice(Math.max(0, pos - 40), pos);
      // Un numero dont la fin ressemble a une date (« 06 12 12 1980 ») reste un numero.
      if (new RegExp(`(?:\\d|\\+)\\${sep}$`).test(avant) || new RegExp(`^\\${sep}\\d`).test(tout.slice(pos + m.length)) || ANNONCE_TEL.test(avant)) return m;
      return effacer(m);
    });
}

// ----------------------------------------------------------------- lecture

/** Chaines de groupes de chiffres sans lettre, monnaie ni pourcentage entre eux. */
function lireChaines(t: string): Groupe[][] {
  const out: Groupe[][] = [];
  let ch: Groupe[] = [];
  let fin = 0;
  for (const m of t.matchAll(/\d+/g)) {
    const debut = m.index ?? 0;
    const sep = t.slice(fin, debut);
    // « m2 », « A3 », « km2 » : le chiffre appartient au mot.
    const colle = m[0].length <= 2 && /(?<!\p{L})(?:\p{L}|[kcdm]m)$/u.test(t.slice(Math.max(0, debut - 3), debut));
    if (colle || /[\p{L}€$£%]/u.test(sep) || sep.length > 8) {
      if (ch.length) out.push(ch);
      ch = [];
    }
    const apresPlus = /\+[^\p{L}\d+]{0,4}$/u.exec(t.slice(Math.max(fin, debut - 5), debut));
    if (!colle) ch.push({ v: m[0], debut, fin: debut + m[0].length, sep: ch.length ? sep : "", plus: apresPlus ? debut - apresPlus[0].length : -1 });
    fin = debut + m[0].length;
  }
  if (ch.length) out.push(ch);
  return out;
}

/** Nombre ecrit par milliers (« 621 000 ») ou groupe seul : indices et valeur. */
type Nombre = { a: number; b: number; v: string; rond: boolean };
/** Huit chiffres : prix si « 12 500 000 », sinon la forme d'un fixe luxembourgeois. */
const HUIT_ROND = /^[1-9]\d{4}000$/;
function lireNombres(ch: readonly Groupe[]): Nombre[] {
  const out: Nombre[] = [];
  for (let a = 0; a < ch.length; ) {
    let b = a;
    if (ch[a].v.length <= 3 && ch[a].v[0] !== "0") while (b + 1 < ch.length && ch[b + 1].v.length === 3 && /^[^\S\n]$|^[.,'’]$/.test(ch[b + 1].sep) && (b === a || ch[b + 1].sep === ch[b].sep)) b++;
    const v = ch.slice(a, b + 1).map((g) => g.v).join("");
    const milliers = b > a && v.length <= 8;
    out.push({ a, b, v, rond: v.length === 8 ? HUIT_ROND.test(v) : (milliers && /(?:00|50)$/.test(v)) || (a === b && /^[1-9]\d{2,4}00$/.test(v)) });
    a = b + 1;
  }
  return out;
}

const ESPACE = /^\s+$/;
/** Separateur de liste (« , », « ; », « | », retour a la ligne) ; une virgule collee aux chiffres lie. */
const deListe = (sep: string) => /[,;|\n]/.test(sep) && sep !== ",";
const valeur = (g: readonly Groupe[]) => g.map((x) => x.v).join("");
const toutes = (g: readonly Groupe[], f: (x: Groupe, i: number) => boolean) => g.slice(1).every((x, i) => f(x, i + 1));
/** Lots, etages, tailles : liste qui ne fait que monter. */
const monte = (g: readonly Groupe[], pas?: number) => toutes(g, (x, i) => (pas ? Number(x.v) === Number(g[i - 1].v) + pas : Number(x.v) > Number(g[i - 1].v)));
const jourMois = (a: string, b: string) => Number(a) >= 1 && Number(a) <= 31 && Number(b) >= 1 && Number(b) <= 12;

/** « 01/03 - 31/03 », « 01/03/27 - 31/03/27 » : jours et mois, pas un numero. */
function datesCourtes(g: readonly Groupe[]): boolean {
  if (!g.every((x) => x.v.length === 2)) return false;
  for (const n of [2, 3]) {
    if (g.length % n || (n === 2 && g.length === 2)) continue;
    let ok = true;
    for (let i = 0; i < g.length && ok; i += n) {
      const s = g[i + 1].sep;
      ok = /^[./-]$/.test(s) && jourMois(g[i].v, g[i + 1].v) && (n === 2 || g[i + 2].sep === s) && (i === 0 || (g[i].sep !== s && !ESPACE.test(g[i].sep)));
    }
    if (ok) return true;
  }
  return false;
}

// ------------------------------------------------------------------ formes

/** Numero ecrit avec son indicatif mais sans « + » ni « 00 » (pays voisins et frequents). */
const AVEC_CODE: [string, RegExp][] = [
  ["352", /^(?:6[2-9][18]\d{6}|[2-9]\d{7})$/], ["33", /^[1-9]\d{8}$/], ["32", /^(?:4\d{8}|[1-9]\d{7})$/], ["49", /^[1-9]\d{8,10}$/], ["351", /^[29]\d{8}$/],
  ["39", /^[03]\d{8,9}$/], ["31", /^[1-9]\d{8}$/], ["41", /^[1-9]\d{8}$/], ["44", /^[1-9]\d{9}$/], ["34", /^[6-9]\d{8}$/], ["48", /^[1-9]\d{8}$/],
];

/** Formes sures, quel que soit le separateur. `g` : groupes entiers. */
function formeSure(g: readonly Groupe[], annonce: boolean): boolean {
  const v = valeur(g);
  if (v.length < 9 || v.length > 14) return false;
  const liste = toutes(g, (x) => deListe(x.sep));
  if (!annonce) {
    // « lots 621, 622, 623 », « 01, 02, 03, 04, 05 ».
    if (g.length > 2 && liste && monte(g, 1)) return false;
    // Colonnes de nombres courts (« 6 2 1 120 45 2 »).
    if (g[0].v.length === 1 && g.some((x) => x.v.length > 2) && toutes(g, (x) => ESPACE.test(x.sep) || deListe(x.sep))) return false;
  }
  if (/^6[2-9][18]\d{6}$/.test(v)) return true;
  if (/^0[1-9]\d{7,10}$/.test(v)) return !datesCourtes(g) && (annonce || g.every((x) => x.v.length > 1) || g.every((x) => x.v.length === 1) || !liste);
  // 352 621 123 456 ; 33 6 12 34 56 78 (seul le deuxieme groupe peut etre un chiffre).
  return g.length > 2 && AVEC_CODE.some(([c, re]) => g[0].v === c && re.test(v.slice(c.length))) && (annonce || g.every((x, i) => i === 1 || x.v.length > 1));
}

/** Formes qui ressemblent aussi a une liste : separateur et contexte comptent. */
function formeProbable(g: readonly Groupe[], annonce: boolean): boolean {
  const v = valeur(g);
  const liste = g.slice(1).some((x) => deListe(x.sep));
  if (g.length < 2 || datesCourtes(g) || (liste && (monte(g) || monte([...g].reverse())) && !annonce)) return false;
  // Deux par deux : « 26 - 12 - 34 - 56 », « 51/23/45 ».
  if (g.every((x) => x.v.length === 2)) {
    if (g.length > 7 || (g.length === 3 && jourMois(g[0].v, g[1].v) && g[1].sep === g[2].sep && !annonce)) return false;
    // Liste separee par des virgules : seulement 6 ou 8 chiffres qui
    // commencent comme un fixe luxembourgeois (« 51, 23, 45 »).
    const fixe = Number(g[0].v) >= 20 && g.length <= 4;
    return g.length >= 3 && (annonce || fixe || (g.length >= 4 && !liste));
  }
  if (g.some((x) => x.v.length < 2) && !g.every((x) => x.v.length === 1)) return false;
  // Fixe luxembourgeois a 8 chiffres, autrement groupe : « 26 - 123 - 456 ».
  if (/^2\d{7}$/.test(v) && (g[0].v.length === 2 || g[0].v.length >= 4)) return !liste || annonce;
  // Portugal, Espagne, Pologne : trois groupes de trois ; Etats-Unis, Italie : dix chiffres.
  const longueurs = g.map((x) => x.v.length).join("");
  if (longueurs === "333" && /^[5-9]/.test(v)) return !g.every((x) => /0$/.test(x.v));
  return (longueurs === "334" && /^[2-9]/.test(v)) || (/^3\d{9}$/.test(v) && g[0].v.length === 3 && !liste) || (g.every((x) => x.v.length === 1) && !liste && g.length >= 8 && g.length <= 15);
}

/** Debut du numero entier qui finit la chaine, juste avant une unite ; -1 : un vrai prix ou une vraie surface. */
function numeroAvantUnite(ch: readonly Groupe[], dernier: Nombre): number {
  if (dernier.v.length === 8 && !dernier.rond) return dernier.a;
  for (let i = 0; i < ch.length - 1; i++) {
    const g = ch.slice(i);
    if (g.slice(1).some((x) => deListe(x.sep) || x.sep === ",") || datesCourtes(g)) continue;
    const v = valeur(g);
    if (/^(?:6[2-9][18]\d{6}|0[1-9]\d{7,9})$/.test(v) && g.every((x) => x.v.length > 1)) return i;
    if (g.length === 4 && /^[2-9]/.test(v) && g.every((x) => x.v.length === 2 && x.sep === (x === g[0] ? x.sep : g[1].sep))) return i;
  }
  return -1;
}

/** Positions de tous les numeros de telephone du texte, dans l'ordre. */
export function trouverTelephones(texte: string): Telephone[] {
  if ((texte.match(/\p{Nd}/gu)?.length ?? 0) < 6) return [];
  const t = sansNombresOrdinaires(chiffresSimples(texte));
  const out: Telephone[] = [];
  /** Fin de la chaine precedente, si elle portait un numero. */
  let finNumero = -1;
  for (const ch of lireChaines(t)) {
    const nombres = lireNombres(ch);
    const avant = t.slice(Math.max(0, ch[0].debut - 60), ch[0].debut);
    const apres = t.slice(ch[ch.length - 1].fin);
    const annonce = ANNONCE_APPEL.test(avant);
    const pris = new Array<boolean>(ch.length).fill(false);
    const suivant = finNumero >= 0 && NUMERO_SUIVANT.test(t.slice(finNumero, ch[0].debut));
    finNumero = -1;
    const prendre = (i: number, j: number) => {
      finNumero = ch[ch.length - 1].fin;
      out.push({ debut: ch[i].plus >= 0 ? ch[i].plus : ch[i].debut, fin: ch[j].fin });
      pris.fill(true, i, j + 1);
    };
    // Le dernier nombre porte une unite (« ..., 120 m2 », « ..., 3 chambres ») : mis de cote.
    let fin = ch.length;
    const dernier = nombres[nombres.length - 1];
    const forte = UNITE_FORTE.test(apres);
    // Une unite collee derriere un numero entier n'en fait pas un prix :
    // « 26 12 34 56 € », « 26 123 456 € », « 621 123 - 456 m2 ».
    const deguise = forte ? numeroAvantUnite(ch, dernier) : -1;
    if (deguise >= 0) prendre(deguise, ch.length - 1);
    else if (dernier.v.length <= 8 && (forte || (dernier.v.length <= 2 && UNITE_FAIBLE.test(apres)))) {
      fin = dernier.a;
      // Decimales : « 12,5 ares ».
      if (fin > 0 && dernier.v.length <= 2 && /^[.,]$/.test(ch[dernier.a].sep)) fin = nombres[nombres.length - 2].a;
    }
    // Une fenetre ne coupe jamais un prix rond (« 621 000, 650 000 »).
    const coupe = (i: number) => nombres.some((n) => n.rond && n.a < i && i <= n.b);

    // 1. Indicatif international : « + » ou « 00 », puis 8 a 15 chiffres.
    for (let i = 0; i < fin; i++) {
      const zero = ch[i].v.startsWith("00") && !/^[.,]$/.test(ch[i].sep);
      if (pris[i] || (ch[i].plus < 0 && !zero)) continue;
      const n = nombres.find((x) => x.a === i);
      // « 500 000 + 120 000 » : une somme.
      if (ch[i].plus >= 0 && n?.rond && i > 0 && ch[i].debut - ch[i].plus > 1) continue;
      let v = "";
      let mieux = -1;
      for (let j = i; j < fin && (j === i || ch[j].plus < 0); j++) {
        v += ch[j].v;
        const utile = ch[i].plus >= 0 ? v.replace(/^00/, "") : v.slice(2);
        if (utile.length > 15) break;
        if (utile.length >= 8 && indicatifConnu(utile)) mieux = j;
      }
      if (mieux >= 0) prendre(i, mieux);
    }
    // 2. Formes sures : le plus long d'abord.
    for (let i = 0; i < fin; i++) {
      if (pris[i] || coupe(i) || (i > 0 && ch[i].v[0] === "0" && /^[.,]$/.test(ch[i].sep) && ch[i - 1].v.length > 2)) continue;
      for (let j = Math.min(fin, i + 14) - 1; j >= i; j--) {
        if (pris[j] || (j + 1 < fin && coupe(j + 1)) || !formeSure(ch.slice(i, j + 1), annonce)) continue;
        prendre(i, j);
        break;
      }
    }
    // Deux blocs colles qui commencent comme un portable (« 621123 - 456789 ») :
    // ce ne sont pas deux prix, sauf s'ils sont ronds tous les deux.
    for (let i = 0; i + 1 < ch.length; i++) {
      const [a, b] = [ch[i].v, ch[i + 1].v];
      if (pris[i] || pris[i + 1] || deListe(ch[i + 1].sep) || a.length < 5 || a.length > 8 || b.length < 5 || !/^(?:6[2-9][18]|0[1-9])/.test(a) || (/00$/.test(a) && /00$/.test(b))) continue;
      prendre(i, i + 1);
    }
    const suite = SUITE_DE_LISTE.exec(apres);
    const listeAvecUnite = suite && (UNITE_FORTE.test(apres.slice(suite[0].length)) || UNITE_FAIBLE.test(apres.slice(suite[0].length)));
    const uniforme = ch.length > 1 && ch.slice(2).every((g) => g.sep === ch[1].sep);
    // Mot d'appel dans la phrase : tout morceau restant de six chiffres ou plus.
    const phrase = t.slice(Math.max(0, ch[0].debut - 130), ch[0].debut).replace(HORAIRE, effacer);
    const proche = suivant || APPEL_PROCHE.test(phrase) || APPEL_APRES.test(apres);
    if (proche || APPEL_LOIN.test(phrase)) {
      const direct = APPEL_DIRECT.test(phrase);
      // « appelez le 51 23 45 € » : coupe ainsi, ce n'est pas un prix.
      const borne = direct && forte && nombres.length > 1 && ch.slice(1).every((g) => /^[\s.]+$/.test(g.sep)) ? ch.length : fin;
      for (let i = 0; i < borne; i++) {
        if (pris[i]) continue;
        let j = i;
        while (j + 1 < borne && !pris[j + 1]) j++;
        const g = ch.slice(i, j + 1);
        const lus = nombres.filter((n) => n.a >= i && n.b <= j);
        const rond = lus.length > 0 && lus.every((n) => n.rond);
        const juste = t.slice(Math.max(0, ch[i].debut - 40), ch[i].debut);
        const ordinaire =
          PRIX_JUSTE_AVANT.test(juste) || REFERENCE_JUSTE_AVANT.test(juste) || (rond && MONTANT_JUSTE_AVANT.test(juste)) ||
          (LISTE_JUSTE_AVANT.test(juste) && toutes(g, (x) => deListe(x.sep))) ||
          (!direct && ((rond && !!(forte || (suite && UNITE_FORTE.test(apres.slice(suite[0].length))))) || (forte && uniforme && ch.length > 2) || g.every((x) => new RegExp(`^${ANNEE}$`).test(x.v))));
        // Loin du mot d'appel, un nombre rond peut etre un prix, sauf « ... au 512 300 ».
        if (valeur(g).length >= 6 && !ordinaire && (proche || direct || !rond)) prendre(i, j);
        i = j;
      }
    }
    // 3. Formes probables : jamais dans une liste de prix, de surfaces ou d'annees.
    if (!annonce && (listeAvecUnite || (forte && (uniforme || fin === 0)) || MOT_PRIX.test(avant))) continue;
    if (annonce && fin > 0 && !pris.some(Boolean)) {
      const lus = nombres.filter((n) => n.a < fin);
      const total = lus.reduce((s, n) => s + n.v.length, 0);
      // « Tél. 2015-2018 », « tél. 512 300 » : apres le mot telephone, plus rien n'est un prix ni une annee.
      const ordinaires = !(ANNONCE_TEL.test(avant) && !MOT_PRIX.test(avant)) && lus.every((n) => n.rond || new RegExp(`^${ANNEE}$`).test(n.v));
      if (total >= (ANNONCE_TEL.test(avant) ? 6 : 8) && !(ordinaires && (lus.length > 1 || total < 8))) {
        prendre(0, fin - 1);
        continue;
      }
    }
    let i = 0;
    while (i < fin) {
      const bloque = (k: number) => pris[k] || new RegExp(`^${ANNEE}$`).test(ch[k].v) || nombres.some((n) => n.rond && n.a <= k && k <= n.b);
      if (bloque(i)) { i++; continue; }
      let j = i;
      while (j + 1 < fin && !bloque(j + 1)) j++;
      // Fenetre la plus longue du morceau, bornee aux changements de separateur.
      let trouve = -1;
      for (let k = j; k > i && trouve < 0; k--) {
        const borne = (x: number, y: number) => x < 0 || y >= fin || ch[y].sep !== ch[Math.min(i + 1, fin - 1)].sep || deListe(ch[y].sep);
        if (borne(i - 1, i) && borne(k, k + 1) && formeProbable(ch.slice(i, k + 1), annonce)) trouve = k;
      }
      if (trouve >= 0) { prendre(i, trouve); i = trouve + 1; } else i++;
    }
  }
  return out.sort((a, b) => a.debut - b.debut);
}

/** Mots devant un montant, au-dela de MOT_PRIX : seulement pour un nombre qui finit par 00 ou 50. */
const DEVANT_MONTANT = /(?:€|(?<!\p{L})(?:partir\s+de|jusqu['’]?\s*[àa]|max(?:imum)?|moins\s+de|plus\s+de|environ|vendue?s?|vendre|vente|pour|entre|ab|bis|unter|[üu]ber|f[üu]r|verkauf|from|up\s+to|under|sale|for))[\s:.]{0,4}$/iu;
const DEVANT_REFERENCE = /(?<!\p{L})(?:r[ée]f(?:[ée]rences?)?|referenz|id|code|dossier|annonce|objekt(?:nummer)?|property|mandat)[\s:.#-]{0,4}(?:n[°o]\.?\s*)?$/iu;
/**
 * Fixe luxembourgeois a six chiffres sans separateur, ou coupe en deux
 * (« 261234 », « 26 1234 », « 512-345 »), un par un (« 2 6 1 2 3 4 ») ou avec
 * un poste (« 512345-1 »), sans mot d'appel : masque, sans bloquer la phrase.
 * Un prix (rond, annonce ou suivi d'une unite), une reference et une annee
 * restent.
 */
const SIX_CHIFFRES = /(?<![\p{L}\d][-./]?|\d[ .,/-]{1,3})(?:[2-9]\d{5}|[2-9]\d[ .-](?!(?:1[89]|20)\d{2})\d{4}|[2-9]\d{2}[ ./-]\d{3}|[2-9]([ ./-])\d(?:\1\d){4}|[2-9]\d([ .])\d{2}\2\d{2}(?=-\d{1,2}(?!\d)))(?:-\d{1,2})?(?![ .,/-]{0,3}\d|\p{L})/gu;
export function remplacerSixChiffres(texte: string, par: (numero: string) => string): string {
  return texte.replace(SIX_CHIFFRES, (m, _s1: string, _s2: string, pos: number) => {
    const avant = texte.slice(Math.max(0, pos - 30), pos);
    const apres = texte.slice(pos + m.length);
    if (UNITE_FORTE.test(apres) || MOT_PRIX.test(avant) || DEVANT_REFERENCE.test(avant)) return m;
    // « 512 300 », « 250-300 » : prix ou fourchette ; « de 312 480 à 512 345 € » : l'unite vient a la fin.
    if (/^\d{3}[ ./-]\d{3}$/.test(m)) {
      const suite = SUITE_DE_LISTE.exec(apres);
      if (/(?:00|50)$/.test(m) || (suite && UNITE_FORTE.test(apres.slice(suite[0].length)))) return m;
    }
    if (/000$/.test(m) || (/(?:00|50)$/.test(m) && m.length === 6 && DEVANT_MONTANT.test(avant))) return m;
    return par(m);
  });
}

/** Remplace chaque numero (de la fin vers le debut). */
export function remplacerTelephones(texte: string, par: (numero: string) => string): string {
  let s = texte;
  for (const x of trouverTelephones(texte).reverse()) s = s.slice(0, x.debut) + par(s.slice(x.debut, x.fin)) + s.slice(x.fin);
  return s;
}
