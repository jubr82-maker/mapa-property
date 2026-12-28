// Numero de telephone ecrit en lettres (audit du 28 dec. 2026, defaut B6) :
// « six cent vingt et un, cent vingt-trois... », « sechs zwo eins... », en
// francais, anglais, allemand, luxembourgeois et portugais, melange ou non a
// des chiffres. Fonctions pures. Utilise par lib/ia/barrieres.ts (blocage) et
// lib/ia/nettoyage.ts (controle final).
// Controle : scripts/test-audit-3-barrieres.mts.
import { trouverTelephones, type Telephone } from "@/lib/ia/telephones";

const table = (s: string) => new Map(s.trim().split(/\s+/).map((x) => { const [mot, v] = x.split(":"); return [mot, Number(v)] as const; }));
/** Mots sans accent. « oh » : zero dicte en anglais. */
const UNITES = table(`
  zero:0 un:1 une:1 deux:2 trois:3 quatre:4 cinq:5 six:6 sept:7 huit:8 neuf:9
  oh:0 one:1 two:2 three:3 four:4 five:5 seven:7 eight:8 nine:9
  null:0 ein:1 eins:1 eine:1 zwei:2 zwo:2 drei:3 vier:4 funf:5 fuenf:5 sechs:6 sieben:7 acht:8 neun:9
  eent:1 een:1 eng:1 zwee:2 zwou:2 drai:3 veier:4 fennef:5 siwen:7 aacht:8 neng:9
  um:1 uma:1 dois:2 duas:2 tres:3 quatro:4 cinco:5 seis:6 meia:6 sete:7 oito:8 nove:9`);
const DIZAINES_PLEINES = table(`
  dix:10 onze:11 douze:12 treize:13 quatorze:14 quinze:15 seize:16
  ten:10 eleven:11 twelve:12 thirteen:13 fourteen:14 fifteen:15 sixteen:16 seventeen:17 eighteen:18 nineteen:19
  zehn:10 elf:11 zwolf:12 zwoelf:12 dreizehn:13 vierzehn:14 funfzehn:15 sechzehn:16 siebzehn:17 achtzehn:18 neunzehn:19
  zeng:10 eelef:11 zwielef:12 draizeng:13 veierzeng:14 fofzeng:15 siechzeng:16 siwwenzeng:17 uechtzeng:18 nongzeng:19
  dez:10 doze:12 treze:13 catorze:14 dezasseis:16 dezassete:17 dezoito:18 dezanove:19`);
const DIZAINES = table(`
  vingt:20 vingts:20 trente:30 quarante:40 cinquante:50 soixante:60 septante:70 huitante:80 octante:80 nonante:90
  twenty:20 thirty:30 forty:40 fifty:50 sixty:60 seventy:70 eighty:80 ninety:90
  zwanzig:20 dreissig:30 dreizig:30 vierzig:40 funfzig:50 fuenfzig:50 sechzig:60 siebzig:70 achtzig:80 neunzig:90
  zwanzeg:20 dresseg:30 veierzeg:40 fofzeg:50 sechzeg:60 siwwenzeg:70 achtzeg:80 nonzeg:90
  vinte:20 trinta:30 quarenta:40 cinquenta:50 sessenta:60 setenta:70 oitenta:80 noventa:90`);
const CENTAINES = table("cent:100 cents:100 hundred:100 hundert:100 honnert:100 cem:100 cento:100 duzentos:200 trezentos:300 quatrocentos:400 quinhentos:500 seiscentos:600 setecentos:700 oitocentos:800 novecentos:900");
/** Avec un de ces mots, c'est un montant, pas un numero. */
const MONTANT = /^(?:mille|mil|thousand|tausend|dausend|\p{L}*(?:tausend|dausend)|millions?|millionen|milliounen|milhao|milhoes|mio)$/u;
const LIEN = /^(?:et|and|und|an|e)$/;
/** Un nombre suivi d'une unite n'est pas un numero (« cent vingt metres carres »). */
const UNITE_APRES = /^[\s-]*(?:€|\$|£|%|(?:euros?|eur|chf|k|m[23²³]?|metres?|meters?|quadratmeter|qm|square|ares?|ar|hectares?|ha|km|cm|minutes?|minuten|min|heures?|stunden|hours?|jours?|days?|tage?|mois|months?|monate?|ans?|annees?|years?|jahre?|chambres?|pieces?|bains?|salles?|etages?|niveaux|garages?|places?|emplacements?|lots?|logements?|appartements?|unites?|personnes?|bedrooms?|bathrooms?|rooms?|floors?|zimmer|schlafzimmer|badezimmer|bader|etagen|stockwerke|wohnungen|einheiten|quartos?|metros?|minutos?)(?![\p{L}\d]))/u;

/** Meme longueur, minuscules sans accent. */
function plat(texte: string): string {
  let out = "";
  for (const c of texte) {
    const b = c === "ß" ? "ß" : c.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
    out += b.length === c.length ? b : c;
  }
  return out;
}

type Valeur = { sorte: "unite" | "teen" | "dizaine" | "cent"; v: number } | { sorte: "compose"; v: number };

/** « einundzwanzig », « sechshunderteinundzwanzig », « eenanzwanzeg ». */
function compose(mot: string): number | null {
  const c = /^(\p{L}*?)(?:hundert|honnert)(?:und|an)?(\p{L}*)$/u.exec(mot);
  if (c && (c[1] || c[2])) {
    const h = c[1] ? UNITES.get(c[1]) : 1;
    const r = c[2] ? petit(c[2]) : 0;
    return h === undefined || r === null ? null : h * 100 + r;
  }
  return petit(mot);
}
function petit(mot: string): number | null {
  const direct = UNITES.get(mot) ?? DIZAINES_PLEINES.get(mot) ?? DIZAINES.get(mot);
  if (direct !== undefined) return direct;
  for (const m of [/^(\p{L}+?)und(\p{L}+)$/u, /^(\p{L}+?)(?:an|a)(\p{L}+)$/u].map((re) => re.exec(mot))) {
    const u = m ? UNITES.get(m[1]) : undefined;
    const d = m ? DIZAINES.get(m[2]) : undefined;
    if (u !== undefined && d !== undefined) return d + u;
  }
  return null;
}

function lireMot(brut: string): Valeur | null {
  const mot = brut.replace(/ß/g, "ss");
  if (CENTAINES.has(mot)) return { sorte: "cent", v: CENTAINES.get(mot)! };
  if (UNITES.has(mot)) return { sorte: "unite", v: UNITES.get(mot)! };
  if (DIZAINES_PLEINES.has(mot)) return { sorte: "teen", v: DIZAINES_PLEINES.get(mot)! };
  if (DIZAINES.has(mot)) return { sorte: "dizaine", v: DIZAINES.get(mot)! };
  const v = compose(mot);
  return v === null ? null : { sorte: "compose", v };
}

type Suite = { debut: number; fin: number; groupes: string[] };

/** Suites de nombres en lettres ; un montant ou un nombre suivi d'une unite n'en est pas une. */
function lireSuites(p: string): Suite[] {
  const jetons = [...p.matchAll(/\p{L}+/gu)].map((m) => ({ mot: m[0], debut: m.index ?? 0, fin: (m.index ?? 0) + m[0].length }));
  const out: Suite[] = [];
  const colle = (a: number, b: number) => /^[\s,.;:/()–—·-]{1,4}$/.test(p.slice(jetons[a].fin, jetons[b].debut));
  for (let i = 0; i < jetons.length; i++) {
    if (!lireMot(jetons[i].mot)) continue;
    const groupes: string[] = [];
    let cur: number | null = null;
    let avant: "unite" | "autre" | "dix" | "quatre" | "zero" | null = null;
    const pousser = () => { if (cur !== null) groupes.push(avant === "zero" && cur > 0 ? `0${cur}` : String(cur)); cur = null; avant = null; };
    let j = i;
    let lie = false;
    let montant = false;
    for (;;) {
      const v = lireMot(jetons[j].mot);
      if (!v) { montant = true; break; }
      const c: number = cur ?? -1;
      const libre = c >= 100 && c % 100 === 0;
      if (v.sorte === "cent" && avant !== "zero" && v.v === 100 && c >= 1 && c <= 9) { cur = c * 100; avant = "autre"; }
      else if (v.sorte === "unite" && v.v > 0 && avant === "zero" && c === 0) cur = v.v;
      else if (v.sorte === "unite" && v.v > 0 && c >= 20 && c % 10 === 0) { cur = c + v.v; avant = v.v === 4 && libre ? "quatre" : "autre"; }
      else if (v.sorte === "unite" && v.v >= 7 && avant === "dix") { cur = c + v.v; avant = "autre"; }
      else if (v.sorte === "dizaine" && v.v === 20 && avant === "quatre") { cur = c + 76; avant = "autre"; }
      else if (v.sorte === "dizaine" && (libre || (lie && c >= 1 && c <= 9))) { cur = c + v.v; avant = "autre"; }
      else if (v.sorte === "teen" && (libre || (v.v <= 16 && c > 0 && [60, 80].includes(c % 100)))) { cur = c + v.v; avant = v.v === 10 ? "dix" : "autre"; }
      else if (v.sorte === "compose" && v.v < 100 && libre) { cur = c + v.v; avant = "autre"; }
      else {
        pousser();
        cur = v.v;
        avant = v.sorte === "unite" ? (v.v === 0 ? "zero" : v.v === 4 ? "quatre" : "unite") : v.sorte === "teen" && v.v === 10 ? "dix" : "autre";
      }
      // Mot suivant : colle, ou apres « et », « und », « and », « an », « e ».
      let k = j + 1;
      lie = false;
      if (k + 1 < jetons.length && LIEN.test(jetons[k].mot) && colle(j, k) && colle(k, k + 1) && lireMot(jetons[k + 1].mot)) { k++; lie = true; }
      if (k >= jetons.length || (!lie && !colle(j, k))) break;
      if (MONTANT.test(jetons[k].mot)) { montant = true; j = k; break; }
      if (!lireMot(jetons[k].mot)) break;
      if (/[,.;:/()]/.test(p.slice(jetons[j].fin, jetons[k].debut))) pousser();
      j = k;
    }
    pousser();
    if (!montant && !UNITE_APRES.test(p.slice(jetons[j].fin))) out.push({ debut: jetons[i].debut, fin: jetons[j].fin, groupes });
    i = j;
  }
  return out;
}

/** Premier numero ecrit en lettres, seul ou melange a des chiffres ; null s'il n'y en a pas. */
export function numeroEnLettres(texte: string): Telephone | null {
  const p = plat(texte);
  const suites = lireSuites(p);
  for (const s of suites) if (s.groupes.length >= 2 && s.groupes.join("").length >= 6) return { debut: s.debut, fin: s.fin };
  // Melange (« 621 cent vingt-trois 456 ») : les mots deviennent des chiffres,
  // puis la regle ordinaire decide. Un seul petit nombre (« neuf ») ne compte pas.
  const utiles = suites.filter((s) => s.groupes.join("").length >= 2);
  if (!utiles.length) return null;
  let converti = "";
  let pos = 0;
  const places: { debut: number; fin: number; s: Suite }[] = [];
  for (const s of utiles) {
    converti += texte.slice(pos, s.debut);
    const debut = converti.length;
    converti += s.groupes.join(" ");
    places.push({ debut, fin: converti.length, s });
    pos = s.fin;
  }
  converti += texte.slice(pos);
  for (const t of trouverTelephones(converti)) {
    const touche = places.find((x) => x.debut < t.fin && t.debut < x.fin);
    if (touche) return { debut: touche.s.debut, fin: touche.s.fin };
  }
  return null;
}
