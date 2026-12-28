// Traductions envoyees au navigateur, par page (oct. 2026, quotas Vercel),
// sans reseau. Calcule depuis les imports les namespaces lus par les
// composants client de chaque point d'entree et verifie que le layout et
// chaque page transmettent exactement ceux-la (un manque = texte absent).
// Lancement : node --import tsx scripts/seo/test-client-messages.mts
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { compteur } from "../test-helpers/compteur";
import { clientNamespaces,publicEntries } from "./client-namespaces.mjs";
import { LAYOUT_CLIENT_NAMESPACES, SERVER_ONLY_NAMESPACES } from "../../lib/i18n-client-messages";

const root = join(import.meta.dirname, "..", "..");
const read = (f: string) => readFileSync(join(root, f), "utf8");
const messages = JSON.parse(read("messages/fr.json"));
const { test, fin } = compteur();
const declared = (file: string): string[] | null => {
  const m = read(file).match(/export default withPageMessages\(\w+, \[([^\]]*)\]\)/);
  return m ? [...m[1].matchAll(/"([^"]+)"/g)].map((x) => x[1]).sort() : null;
};

test("layout : exactement les namespaces de ses composants client", () => {
  assert.deepEqual([...LAYOUT_CLIENT_NAMESPACES].sort(), clientNamespaces("app/[locale]/layout.tsx"));
  assert.ok(read("app/[locale]/layout.tsx").includes("pickMessages((await getMessages()) as Record<string, unknown>, LAYOUT_CLIENT_NAMESPACES)"));
});

test("chaque page : ses namespaces, ni plus ni moins ; pages sans composant traduit : aucun fournisseur", () => {
  for (const e of publicEntries()) {
    if (e.endsWith("layout.tsx")) continue;
    const need = clientNamespaces(e);
    const has = declared(e);
    if (need.length === 0) assert.equal(has, null, `${e} : fournisseur inutile`);
    else assert.deepEqual(has, need, e);
  }
});

test("namespaces declares : existent, jamais reserves au serveur", () => {
  for (const e of publicEntries()) for (const ns of [...(declared(e) ?? []), ...(e.endsWith("layout.tsx") ? LAYOUT_CLIENT_NAMESPACES : [])]) {
    assert.ok(messages[ns], `${e} : ${ns} absent des messages`);
    assert.ok(!SERVER_ONLY_NAMESPACES.has(ns), `${e} : ${ns} reserve au serveur`);
  }
});

test("pages de villes : aucun namespace en plus du layout", () => {
  assert.deepEqual(clientNamespaces("app/[locale]/villes/[ville]/page.tsx"), []);
});

// ---------------------------------------------------------------------------
// J69 (28 dec. 2026) : les trois langues disent la meme chose. Memes cles,
// memes variables {…}, memes nombres. Une cle oubliee n'affiche plus un code.
// ---------------------------------------------------------------------------
const LANGUES = ["fr", "en", "de"] as const;
/** Debuts de phrase propres a chaque langue : longueurs voulues differentes. */
const LISTE_LIBRE = /(^|\.)common_start(\.|$)/;
type Textes = Map<string, string>;
const aPlat = (o: unknown, cle = "", out: Textes = new Map()): Textes => {
  if (o && typeof o === "object") for (const [k, v] of Object.entries(o)) aPlat(v, cle ? `${cle}.${k}` : k, out);
  else if (!LISTE_LIBRE.test(cle)) out.set(cle, String(o));
  return out;
};
/** Variables d'un texte ICU, branches de plural et select comprises ; reste = texte sans elles. */
export function lireIcu(texte: string): { variables: string[]; reste: string } {
  const variables = new Set<string>();
  const message = (i: number, dedans: boolean): [number, string] => {
    let reste = "";
    while (i < texte.length) {
      if (texte[i] === "}" && dedans) return [i, reste];
      if (texte[i] !== "{") {
        reste += texte[i++];
        continue;
      }
      const tete = /^\{\s*(\w+)\s*(?:,\s*(\w+)\s*(,)?)?/.exec(texte.slice(i));
      if (!tete) {
        reste += texte[i++];
        continue;
      }
      variables.add(tete[1]);
      i += tete[0].length;
      if (/^(plural|select|selectordinal)$/.test(tete[2] ?? "")) {
        while (i < texte.length && texte[i] !== "}") {
          if (texte[i] !== "{") {
            i++;
            continue;
          }
          const [f, r] = message(i + 1, true);
          reste += ` ${r} `;
          i = f + 1;
        }
      } else while (i < texte.length && texte[i] !== "}") i++;
      reste += " ";
      i++;
    }
    return [i, reste];
  };
  const [, reste] = message(0, false);
  return { variables: [...variables].sort(), reste };
}
/** Nombres d'un texte, sans le separateur de milliers ni la virgule de la langue. */
export const nombresDe = (texte: string): string[] =>
  [...lireIcu(texte).reste.matchAll(/\d+(?:[.,\u00a0\u202f ]\d+)*/g)].map((m) => m[0].replace(/[\u00a0\u202f ]/g, "").replace(/[.,](?=\d{3}(?!\d))/g, "").replace(",", ".")).sort();

const FICHIERS: { nom: (l: string) => string; langues: readonly string[] }[] = [
  { nom: (l) => `messages/${l}.json`, langues: LANGUES },
  { nom: (l) => `messages/quiz/${l}.json`, langues: LANGUES },
  { nom: (l) => `messages/estimation/${l}.json`, langues: ["fr", "en", "de", "lb"] },
  { nom: (l) => `messages/reseaux/${l}.json`, langues: ["fr", "en", "lb"] },
];
const parLangue = FICHIERS.map(({ nom, langues }) => ({ nom, langues, textes: langues.map((l) => aPlat(JSON.parse(read(nom(l))))) }));
// Avis de valeur : les textes fr, en et de sont dans messages/<langue>.json,
// seul le luxembourgeois est dans messages/estimation/lb.json (VALUE_OPINION_LB).
// On le compare donc avec l'original francais, a part, et seulement pour les
// textes qu'il contient : les autres servent a l'ancien document par methodes,
// qui n'existe pas en luxembourgeois (test-avis-de-valeur fabrique le PDF lb).
{
  const lb = parLangue[2].textes[3];
  const avisLb: Textes = new Map([...lb].filter(([k]) => k.startsWith("value_opinion.")));
  for (const k of avisLb.keys()) lb.delete(k);
  assert.ok(avisLb.size > 20, "avis de valeur en luxembourgeois lu");
  parLangue.push({ nom: (l) => (l === "fr" ? "messages/fr.json" : "messages/estimation/lb.json"), langues: ["fr", "lb"], textes: [new Map([...aPlat(messages.value_opinion, "value_opinion")].filter(([k]) => avisLb.has(k))), avisLb] });
}
/**
 * Ecarts voulus, texte par texte, avec leur raison. Une exception qui ne sert
 * plus fait echouer : elle ne peut pas cacher une faute plus tard.
 */
const ECARTS_VARIABLES: Record<string, string> = {
  "messages/en.json : listing_model.title": "modele d'annonce : en anglais, le nombre de chambres se place avant le bien, avec d'autres reperes",
  "messages/de.json : listing_model.tronc": "modele d'annonce : la grammaire allemande demande une phrase par cas, avec d'autres reperes",
  "messages/en.json : admin_affaires.titre.complet": "« elide » choisit entre « de » et « d' », propre au francais",
  "messages/de.json : admin_affaires.titre.complet": "« elide » choisit entre « de » et « d' », propre au francais",
};
const ECARTS_NOMBRES: Record<string, string> = {
  "messages/de.json : common.date_incomplete": "« 4 chiffres » s'ecrit « vierstellig »",
  "messages/en.json : simulators_page.rates_row_fixed_over_1": "« plus d'un an » s'ecrit « over 1 year »",
  "messages/de.json : simulators_page.rates_row_fixed_over_1": "« plus d'un an » s'ecrit « über 1 Jahr »",
  "messages/estimation/en.json : repere.per_are": "l'are n'est pas connu des lecteurs anglais : « 100 m² » est precise",
  "messages/estimation/en.json : repere.zone_2": "« 1re » s'ecrit « first »",
  "messages/estimation/en.json : repere.zone_3": "« 2e » s'ecrit « second »",
  "messages/estimation/en.json : repere.zone_4": "« 3e » s'ecrit « third »",
  "messages/estimation/en.json : fiche.p_annee": "« dans l'année » s'ecrit « within 1 year »",
  "messages/estimation/de.json : fiche.p_annee": "« dans l'année » s'ecrit « in 1 Jahr »",
  "messages/estimation/lb.json : fiche.p_annee": "« dans l'année » s'ecrit « An 1 Joer »",
};
const sansExceptions = (fautes: string[], exceptions: Record<string, string>): string[] => {
  const cle = (f: string) => f.split(" : ").slice(0, 2).join(" : ");
  const vues = new Set(fautes.map(cle));
  return [...fautes.filter((f) => !(cle(f) in exceptions)), ...Object.keys(exceptions).filter((k) => !vues.has(k)).map((k) => `exception a retirer : ${k}`)];
};

test("trois langues : memes cles dans chaque fichier de textes", () => {
  const fautes: string[] = [];
  for (const { nom, langues, textes } of parLangue) for (let i = 1; i < langues.length; i++) {
    for (const k of textes[0].keys()) if (!textes[i].has(k)) fautes.push(`${nom(langues[i])} : ${k} manque`);
    for (const k of textes[i].keys()) if (!textes[0].has(k)) fautes.push(`${nom(langues[0])} : ${k} manque`);
  }
  assert.deepEqual(fautes, []);
});

test("trois langues : memes variables dans chaque texte", () => {
  assert.deepEqual(lireIcu("{n, plural, one {# bien a {ville}} other {# biens}} {date, date, short}").variables, ["date", "n", "ville"]);
  const fautes: string[] = [];
  for (const { nom, langues, textes } of parLangue) for (const [k, v] of textes[0]) for (let i = 1; i < langues.length; i++) {
    const autre = textes[i].get(k);
    if (autre !== undefined && String(lireIcu(v).variables) !== String(lireIcu(autre).variables)) fautes.push(`${nom(langues[i])} : ${k} : ${v} / ${autre}`);
  }
  assert.deepEqual(sansExceptions(fautes, ECARTS_VARIABLES), []);
});

test("trois langues : memes nombres dans chaque texte public", () => {
  assert.deepEqual(nombresDe("1 200 000 € et 12,5 %"), nombresDe("€1,200,000 and 12.5%"));
  const fautes: string[] = [];
  for (const { nom, langues, textes } of parLangue) for (const [k, v] of textes[0]) for (let i = 1; i < langues.length; i++) {
    if (k.startsWith("admin_")) continue;
    const autre = textes[i].get(k);
    if (autre !== undefined && String(nombresDe(v)) !== String(nombresDe(autre))) fautes.push(`${nom(langues[i])} : ${k} : ${v} / ${autre}`);
  }
  assert.deepEqual(sansExceptions(fautes, ECARTS_NOMBRES), []);
});

await fin();
