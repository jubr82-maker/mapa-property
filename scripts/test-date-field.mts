// Champ de date de l'admin (13 dec. 2026, components/ui/DateField.tsx) :
// avance automatique, retour arriere, collage, date impossible, calendrier,
// rendu (trois cases numeriques, un seul champ date cache) et absence de
// tout autre type="date" dans l'admin. Sans navigateur (le Chrome de test
// ne demarre pas dans le bac a sable) : logique pure + rendu serveur React.
// Lancement : node --import tsx scripts/test-date-field.mts
import { strict as assert } from "node:assert";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createRequire } from "node:module";
import { avancer, controleDate, depuisIso, lireCollage, ouvrirSelecteur, toucheCase, versIso } from "../lib/forms/date-field";
import { DateField } from "../components/ui/DateField";
import { luxembourgIsoDate } from "../lib/datetime";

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

test("avance automatique : 2 chiffres du jour puis du mois ; 4 a 9 (jour) et 2 a 9 (mois) passent seuls", () => {
  assert.deepEqual(avancer("j", "1"), { valeur: "1", suivante: false });
  assert.deepEqual(avancer("j", "12"), { valeur: "12", suivante: true });
  assert.deepEqual(avancer("j", "3"), { valeur: "3", suivante: false });
  for (const d of "456789") assert.deepEqual(avancer("j", d), { valeur: `0${d}`, suivante: true }, d);
  assert.deepEqual(avancer("m", "1"), { valeur: "1", suivante: false });
  assert.deepEqual(avancer("m", "0"), { valeur: "0", suivante: false });
  for (const d of "23456789") assert.deepEqual(avancer("m", d), { valeur: `0${d}`, suivante: true }, d);
  assert.deepEqual(avancer("m", "03"), { valeur: "03", suivante: true });
  assert.deepEqual(avancer("a", "1980"), { valeur: "1980", suivante: false });
  assert.deepEqual(avancer("a", "19801"), { valeur: "1980", suivante: false });
  assert.deepEqual(avancer("j", "a1/"), { valeur: "1", suivante: false }, "chiffres seulement");
});
test("retour arriere : effacer dans une case vide revient a la precedente ; fleches aux extremites", () => {
  assert.equal(toucheCase(1, "Backspace", "", 0), 0);
  assert.equal(toucheCase(2, "Backspace", "", 0), 1);
  assert.equal(toucheCase(0, "Backspace", "", 0), null);
  assert.equal(toucheCase(1, "Backspace", "0", 1), null, "case non vide : efface normalement");
  assert.equal(toucheCase(1, "ArrowLeft", "03", 0), 0);
  assert.equal(toucheCase(1, "ArrowRight", "03", 2), 2);
  assert.equal(toucheCase(2, "ArrowRight", "1980", 4), null);
});
test("collage : 12/03/1980, 12.03.1980, 1980-03-12 remplissent les trois cases", () => {
  const attendu = { j: "12", m: "03", a: "1980" };
  for (const v of ["12/03/1980", "12.03.1980", "1980-03-12", " 12-03-1980 ", "12/3/1980"]) assert.deepEqual(lireCollage(v), attendu, v);
  assert.equal(lireCollage("le 12 mars"), null);
  assert.equal(versIso(lireCollage("12/03/1980")!), "1980-03-12");
});
test("valeur AAAA-MM-JJ comme avant ; dates enregistrees relues a l'identique", () => {
  for (const v of ["1980-03-12", "2026-12-13", "2024-02-29"]) assert.equal(versIso(depuisIso(v)), v);
  assert.deepEqual(depuisIso(""), { j: "", m: "", a: "" });
  assert.deepEqual(depuisIso(null), { j: "", m: "", a: "" });
  assert.equal(versIso({ j: "5", m: "3", a: "2026" }), "2026-03-05");
});
test("date impossible (31/02, 29/02/2025, mois 13) : valeur vide et etat « impossible »", () => {
  for (const p of [{ j: "31", m: "02", a: "2026" }, { j: "29", m: "02", a: "2025" }, { j: "10", m: "13", a: "2026" }, { j: "00", m: "01", a: "2026" }]) {
    assert.equal(versIso(p), "", JSON.stringify(p));
    assert.equal(controleDate(p), "impossible", JSON.stringify(p));
  }
  assert.equal(controleDate({ j: "29", m: "02", a: "2024" }), "ok");
  assert.equal(controleDate({ j: "12", m: "", a: "" }), "incomplete");
  assert.equal(controleDate({ j: "", m: "", a: "" }), "vide");
});
test("regles min, max et « pas dans le futur » gardees", () => {
  assert.equal(controleDate({ j: "14", m: "12", a: "2026" }, { max: "2026-12-13" }), "apres_max");
  assert.equal(controleDate({ j: "13", m: "12", a: "2026" }, { max: "2026-12-13" }), "ok");
  assert.equal(controleDate({ j: "31", m: "12", a: "1899" }, { min: "1900-01-01" }), "avant_min");
  const signer = read("app/admin/conformite/_components/ActionSigner.tsx");
  assert.ok(/<DateField[^>]*name="signe_le"[^>]*max=\{aujourdhui\}[^>]*required/.test(signer), "date de signature : jamais dans le futur");
  // 28 dec. 2026 : le jour est celui de Luxembourg, dernier argument (max) du champ, transmis tel quel a DateField.
  const contact = read("app/admin/contacts/_components/ContactForm.tsx");
  assert.ok(/dateChamp\("champ-date-naissance"[^\n]*, luxembourgIsoDate\(\)\)\}/.test(contact), "naissance : pas dans le futur");
  assert.ok(/import \{[^}]*\bluxembourgIsoDate\b[^}]*\} from "@\/lib\/datetime"/.test(contact), "jour de Luxembourg, fonction commune");
  assert.ok(/const dateChamp = \([^)]*\([^)]*\) => void, max\?: string\) => \([\s\S]{0,200}?<DateField [^>]*?max=\{max\}/.test(contact), "la limite arrive au champ");
  assert.equal(luxembourgIsoDate(new Date("2026-12-28T23:30:00Z")), "2026-12-29", "minuit a Luxembourg, pas en UTC");
});
test("calendrier : showPicker du champ date cache, sinon clic", () => {
  const appels: string[] = [];
  assert.equal(ouvrirSelecteur({ showPicker: () => appels.push("picker"), click: () => appels.push("clic") }), "showPicker");
  assert.equal(ouvrirSelecteur({ click: () => appels.push("clic") }), "click");
  assert.equal(ouvrirSelecteur({ showPicker: () => { throw new Error("refuse"); }, click: () => appels.push("clic") }), "click");
  assert.deepEqual(appels, ["picker", "clic", "clic"]);
});

// Meme exemplaire de next-intl que le composant (charge en CommonJS par tsx).
const { NextIntlClientProvider } = createRequire(import.meta.url)("next-intl") as typeof import("next-intl");
const messages = { common: JSON.parse(read("messages/fr.json")).common };
const rendu = (props: Record<string, unknown>) =>
  renderToStaticMarkup(createElement(NextIntlClientProvider as never, { locale: "fr", messages, timeZone: "Europe/Luxembourg" } as never, createElement(DateField, props)));
test("rendu : trois cases numeriques larges, bouton calendrier, un seul champ date cache qui porte name, required, min, max", () => {
  const html = rendu({ name: "signe_le", defaultValue: "1980-03-12", required: true, max: "2026-12-13", ariaLabel: "Date de naissance" });
  assert.equal((html.match(/inputMode="numeric"/g) ?? []).length, 3);
  assert.equal((html.match(/type="date"/g) ?? []).length, 1);
  assert.ok(/type="date"[^>]*name="signe_le"/.test(html) && /required=""/.test(html) && /max="2026-12-13"/.test(html));
  assert.ok(/value="1980-03-12"/.test(html) && /value="12"/.test(html) && /value="03"/.test(html) && /value="1980"/.test(html));
  assert.ok(/aria-label="Ouvrir le calendrier : Date de naissance"/.test(html));
  assert.ok(/min-height:44px/.test(html) && /font-size:16px/.test(html), "utilisable au doigt, pas de zoom force sur telephone");
  assert.ok(!/text-overflow|ellipsis/.test(html));
  assert.ok(/placeholder="JJ"/.test(html) && /placeholder="MM"/.test(html) && /placeholder="AAAA"/.test(html));
});
test("textes du champ en fr, en et de, sans tiret long ni moyen", () => {
  const cles = ["date_jour", "date_mois", "date_annee", "date_jj", "date_mm", "date_aaaa", "date_calendrier", "date_impossible", "date_incomplete", "date_avant_min", "date_apres_max"];
  for (const l of ["fr", "en", "de"]) {
    const c = JSON.parse(read(`messages/${l}.json`)).common;
    for (const k of cles) {
      assert.equal(typeof c[k], "string", `${l} ${k}`);
      assert.ok(!/[–—]/.test(c[k]), `${l} ${k}`);
    }
  }
  const src = read("components/ui/DateField.tsx");
  assert.ok(!/>[A-Za-zÀ-ÿ]{3,}[^<{]*</.test(src.replace(/\{\/\*[\s\S]*?\*\/\}/g, "")), "aucun texte en dur dans le rendu");
});

// Aucun type="date" hors de DateField, dans tout le code de l'admin.
const fichiers: string[] = [];
const parcourir = (d: string) => {
  for (const f of readdirSync(d)) {
    const p = join(d, f);
    if (statSync(p).isDirectory()) parcourir(p);
    else if (/\.(tsx|ts)$/.test(f)) fichiers.push(p);
  }
};
for (const d of ["app/admin", "components/admin", "components/ui"]) parcourir(join(root, d));
test(`aucun type="date" hors de DateField (${fichiers.length} fichiers de l'admin lus)`, () => {
  const restes: string[] = [];
  for (const p of fichiers) {
    const rel = relative(root, p);
    if (rel === "components/ui/DateField.tsx") continue;
    const s = readFileSync(p, "utf8");
    const n = (s.match(/<input\b[^>]*?type="date"|type=\{[^}]*"date"[^}]*\}|,\s*"date"\)\}/g) ?? []).length;
    if (n) restes.push(`${rel} (${n})`);
  }
  assert.deepEqual(restes, []);
  const utilisations = fichiers.reduce((n, p) => n + (readFileSync(p, "utf8").match(/<DateField\b/g) ?? []).length, 0);
  console.log(`     ${utilisations} champs DateField dans l'admin`);
  assert.ok(utilisations >= 34, String(utilisations));
});

console.log(`\n${pass} PASS, ${fail} FAIL`);
if (fail) process.exit(1);
