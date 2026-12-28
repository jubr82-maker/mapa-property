// Tous les indicatifs telephoniques (13 dec. 2026) : table fermee
// lib/geo/indicatifs.ts, decoupage des numeros (indicatif le plus long,
// pays enregistre, pays principal), ordre de la liste, recherche. Numeros
// inventes, sans reseau.
// Lancement : node --import tsx scripts/test-indicatifs.mts
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { CODES_PAYS } from "../lib/geo/pays";
import { COUNTRIES } from "../lib/countries";
import { combinerNumero, decouperNumero, filtrerPays, INDICATIFS, numeroPlausible, PAYS_PRINCIPAL, paysIndicatifs, SANS_INDICATIF } from "../lib/geo/indicatifs";
import { lireTelephone } from "../lib/forms/saisie";

const root = join(import.meta.dirname, "..");
const read = (p: string) => readFileSync(join(root, p), "utf8");
let pass = 0;
let fail = 0;
const test = (name: string, fn: () => void) => {
  try {
    fn();
    pass++;
    console.log(`PASS ${name}`);
  } catch (e) {
    fail++;
    console.log(`FAIL ${name}\n  ${e instanceof Error ? e.message : e}`);
  }
};

const codes = Object.keys(INDICATIFS);
const distincts = new Set(Object.values(INDICATIFS).map((i) => i.indicatif));

test(`nombre : ${codes.length} pays et territoires, ${distincts.size} indicatifs distincts, ${SANS_INDICATIF.length} territoires sans indicatif`, () => {
  assert.equal(codes.length + SANS_INDICATIF.length, CODES_PAYS.length, "chaque code de lib/geo/pays.ts a un indicatif ou est liste sans");
  for (const c of CODES_PAYS) assert.ok(INDICATIFS[c] || SANS_INDICATIF.includes(c), c);
  for (const c of codes) assert.ok(CODES_PAYS.includes(c), `${c} absent de lib/geo/pays.ts`);
  for (const c of ["AQ", "BV", "HM"]) assert.ok(SANS_INDICATIF.includes(c) && !INDICATIFS[c], c);
  for (const i of distincts) assert.match(i, /^\+[1-9]\d{0,2}$/);
  assert.ok(codes.length > 240 && distincts.size > 200, `${codes.length} / ${distincts.size}`);
});
test("lib/countries.ts intact : 65 pays, et chaque indicatif y est le meme que dans la nouvelle table", () => {
  assert.equal(COUNTRIES.length, 65);
  for (const c of COUNTRIES) assert.equal(INDICATIFS[c.code]?.indicatif, c.phone_prefix, c.code);
});
test("indicatifs partages : chacun a un pays principal qui le porte", () => {
  const partages = [...distincts].filter((i) => codes.filter((c) => INDICATIFS[c].indicatif === i).length > 1);
  for (const i of ["+1", "+7", "+44", "+47", "+262", "+590"]) assert.ok(partages.includes(i), i);
  for (const i of partages) assert.equal(INDICATIFS[PAYS_PRINCIPAL[i]]?.indicatif, i, i);
  assert.deepEqual([PAYS_PRINCIPAL["+1"], PAYS_PRINCIPAL["+7"], PAYS_PRINCIPAL["+44"]], ["US", "RU", "GB"]);
});
test("decoupage LU, FR, US, CA, GB, RU, KZ (numeros inventes)", () => {
  assert.deepEqual(decouperNumero("+352 621 000 001"), { code: "LU", national: "621 000 001" });
  assert.deepEqual(decouperNumero("+352621000001"), { code: "LU", national: "621000001" });
  assert.deepEqual(decouperNumero("+33 6 00 00 00 01"), { code: "FR", national: "6 00 00 00 01" });
  assert.deepEqual(decouperNumero("+1 202 000 0101"), { code: "US", national: "202 000 0101" });
  assert.deepEqual(decouperNumero("+1 613 000 0101", "CA"), { code: "CA", national: "613 000 0101" });
  assert.deepEqual(decouperNumero("+44 20 0000 0001"), { code: "GB", national: "20 0000 0001" });
  assert.deepEqual(decouperNumero("+7 495 000 00 01"), { code: "RU", national: "495 000 00 01" });
  assert.deepEqual(decouperNumero("+7 701 000 00 01"), { code: "KZ", national: "701 000 00 01" }, "debut propre au Kazakhstan");
  assert.deepEqual(decouperNumero("+7 701 000 00 01", "KZ"), { code: "KZ", national: "701 000 00 01" });
  assert.equal(decouperNumero("0033600000001").code, "FR");
});
test("indicatif le plus long : +352 avant +35x, +1 268 (Antigua) avant +1, +590 avant +59", () => {
  assert.equal(decouperNumero("+3526210000").code, "LU");
  assert.equal(decouperNumero("+35850000001").code, "FI");
  assert.equal(decouperNumero("+1 268 000 0001").code, "AG");
  assert.equal(decouperNumero("+590 690 00 00 01").code, "GP");
  assert.equal(decouperNumero("+599 9 000 0001").code, "CW");
});
test("ancien numero sans pays enregistre : pays principal ; pays enregistre : retrouve a la reouverture", () => {
  assert.equal(decouperNumero("+1 613 000 0101").code, "US");
  assert.equal(decouperNumero("+1 613 000 0101", null).code, "US");
  assert.equal(decouperNumero("+44 1534 000001").code, "GB");
  assert.equal(decouperNumero("+44 1534 000001", "JE").code, "JE");
  assert.equal(decouperNumero("+262 262 00 00 01").code, "RE");
  assert.equal(decouperNumero("+262 269 00 00 01").code, "YT");
  assert.equal(decouperNumero("+47 000 00 001", "SJ").code, "SJ");
  assert.equal(decouperNumero("+1 202 000 0101", "FR").code, "US", "pays enregistre incoherent : ignore");
});
test("valeur enregistree au meme format qu'avant (« +352 621 000 000 »), numero inchange apres aller-retour", () => {
  assert.equal(combinerNumero("LU", "621 000 001"), "+352 621 000 001");
  assert.equal(combinerNumero("CA", "613 000 0101"), "+1 613 000 0101");
  assert.equal(combinerNumero("LU", ""), "");
  for (const [v, p] of [["+352 621 000 001", null], ["+1 613 000 0101", "CA"], ["+7 701 000 00 01", null], ["+44 20 0000 0001", null]] as const) {
    const d = decouperNumero(v, p);
    assert.equal(combinerNumero(d.code, d.national), v);
  }
});
test("ordre : Luxembourg, France, Belgique, Allemagne, puis alphabetique dans la langue de l'ecran", () => {
  for (const l of ["fr", "en", "de"] as const) {
    const liste = paysIndicatifs(l);
    assert.deepEqual(liste.slice(0, 4).map((p) => p.code), ["LU", "FR", "BE", "DE"]);
    const reste = liste.slice(4).map((p) => p.nom);
    assert.deepEqual(reste, [...reste].sort((a, b) => a.localeCompare(b, l)), l);
    assert.equal(liste.length, codes.length);
    for (const p of liste) assert.ok(p.nom && p.nom !== p.code && p.drapeau, `${l} ${p.code}`);
  }
  assert.equal(paysIndicatifs("de")[3].nom, "Deutschland");
});
test("recherche par nom (sans accents) ou par indicatif", () => {
  const fr = paysIndicatifs("fr");
  assert.ok(filtrerPays(fr, "allem").some((p) => p.code === "DE"));
  assert.ok(filtrerPays(fr, "etats").some((p) => p.code === "US"));
  assert.ok(filtrerPays(fr, "352").every((p) => p.indicatif.startsWith("+352")));
  assert.deepEqual(filtrerPays(fr, "+352").map((p) => p.code), ["LU"]);
  assert.ok(filtrerPays(fr, "+7").some((p) => p.code === "KZ") && filtrerPays(fr, "+7").some((p) => p.code === "RU"));
  assert.equal(filtrerPays(fr, "").length, fr.length);
});
test("controle serveur des formulaires publics : tous les indicatifs, longueurs minimales gardees", () => {
  assert.ok(numeroPlausible("+352 621 000 001"));
  assert.ok(!numeroPlausible("+352 621"));
  assert.ok(numeroPlausible("+690 0000001"), "Tokelau, absent de l'ancienne liste");
  assert.ok(!numeroPlausible("621 000 001"));
  for (const f of ["app/api/lead/route.ts", "app/api/nda-request/route.ts"]) assert.ok(/lireTelephone\(body\.phone\)/.test(read(f)), f);
  assert.deepEqual(lireTelephone("+352 621 000 001"), { phone: "+352 621 000 001" });
  assert.deepEqual(lireTelephone("+352 621"), { aVerifier: "+352 621" }, "numero douteux signale, jamais efface");
  assert.deepEqual(lireTelephone(""), {});
});
test("F10 : un numero tape avec son indicatif reste entier, sans second indicatif devant", () => {
  assert.equal(combinerNumero("LU", "+352 621 000 001"), "+352 621 000 001");
  assert.equal(combinerNumero("LU", "00352 621 000 001"), "+352 621 000 001");
  assert.equal(combinerNumero("LU", "+33 6 00 00 00 01"), "+33 6 00 00 00 01");
});
test("champ : liste de la nouvelle table, recherche, drapeau, nom et indicatif visibles, textes traduits", () => {
  const ui = read("components/ui/PhoneInput.tsx");
  assert.ok(/paysIndicatifs\(langue\)/.test(ui) && /filtrerPays\(/.test(ui) && /COUNTRIES\b/.test(ui) === false);
  assert.ok(/\{p\.drapeau\}/.test(ui) && /\{p\.nom\}/.test(ui) && /\{p\.indicatif\}/.test(ui));
  assert.ok(!/truncate|text-ellipsis|line-clamp/.test(ui), "aucun texte coupe");
  for (const l of ["fr", "en", "de"]) {
    const c = JSON.parse(read(`messages/${l}.json`)).common;
    for (const k of ["phone_code_aria", "phone_country_search", "phone_country_none"]) assert.equal(typeof c[k], "string", `${l} ${k}`);
  }
  const form = read("app/admin/contacts/_components/ContactForm.tsx");
  assert.ok(/pays=\{initial\.fiche\.telephone_pays/.test(form) && /majF\("telephone_pays", iso\)/.test(form));
  for (const f of ["components/forms/ContactForm.tsx", "components/forms/EstimateQuestionnaire.tsx", "components/forms/NDAForm.tsx"]) assert.ok(/<PhoneInput/.test(read(f)), f);
});

console.log(`\n${pass} PASS, ${fail} FAIL`);
if (fail) process.exit(1);
