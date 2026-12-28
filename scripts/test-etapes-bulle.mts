// Correctif avant mise en ligne (nov. 2026), sans reseau ni navigateur :
// defilement des etapes et bulle d'Elena. La preuve dans un vrai navigateur
// est scripts/proof-estimation-etapes-reel.mjs (Chrome du Mac).
// Lancement : node --import tsx scripts/test-etapes-bulle.mts
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { createElement } from "react";
import { MiniRendu } from "./test-helpers/mini-rendu";
import { revealFirstError, revealStep, scrollToAndFocus, useStepReveal } from "../lib/forms/step-scroll";

const root = join(import.meta.dirname, "..");
const read = (f: string) => readFileSync(join(root, f), "utf8");
let pass = 0;
let echecs = 0;
const test = (name: string, fn: () => void) => {
  try {
    fn();
    pass++;
    console.log(`PASS ${name}`);
  } catch (e) {
    echecs++;
    console.log(`FAIL ${name}\n     ${e instanceof Error ? e.message : String(e)}`);
  }
};

// ---- Execution (28 dec. 2026) : faux ecran de 800 px, en-tete fixe de 80 px.
// Chaque focus et chaque defilement est note dans l'ordre.
const journal: string[] = [];
const images: (() => void)[] = [];
const minuteries: (() => void)[] = [];
let scrollY = 0;
let reduire = false;
let bloque = false; // le navigateur interrompt le defilement (defaut de nov. 2026)
class Faux {
  type = "text";
  value = "";
  checked = false;
  constructor(public nom: string, public haut: number, public dedans: Record<string, Faux[]> = {}) {}
  getBoundingClientRect() { return { top: this.haut - scrollY, bottom: this.haut - scrollY + 40, width: 300, height: 40 }; }
  focus(o?: { preventScroll?: boolean }) { journal.push(`focus ${this.nom}${o?.preventScroll ? "" : " (avec defilement)"}`); }
  querySelectorAll(s: string) { return this.dedans[Object.keys(this.dedans).find((k) => s.includes(k)) ?? ""] ?? []; }
  querySelector(s: string) { return this.querySelectorAll(s)[0] ?? null; }
  closest() { return null; }
}
class Champ extends Faux {}
const entete = { getBoundingClientRect: () => ({ top: 0, bottom: 80, width: 1000, height: 80 }) };
Object.assign(globalThis, {
  HTMLInputElement: Champ, HTMLSelectElement: class {}, HTMLTextAreaElement: class {},
  getComputedStyle: (e: unknown) => ({ position: e === entete ? "sticky" : "static", visibility: "visible" }),
  document: { querySelectorAll: () => [entete] },
  requestAnimationFrame: (f: () => void) => images.push(f),
  cancelAnimationFrame: () => undefined,
});
const ecouteurs = new Set<() => void>();
(globalThis as { window?: unknown }).window = {
  innerHeight: 800,
  get scrollY() { return scrollY; },
  matchMedia: () => ({ matches: reduire }),
  scrollTo: ({ top, behavior }: { top: number; behavior: string }) => {
    journal.push(`defile ${top} ${behavior}`);
    if (!bloque || behavior === "auto") scrollY = top;
  },
  addEventListener: (_n: string, f: () => void) => ecouteurs.add(f),
  removeEventListener: (_n: string, f: () => void) => ecouteurs.delete(f),
  setTimeout: (f: () => void) => minuteries.push(f),
};
const tourner = (l: (() => void)[]) => { for (const f of l.splice(0)) f(); };
const depart = () => { journal.length = images.length = minuteries.length = 0; ecouteurs.clear(); scrollY = 2000; reduire = bloque = false; };
const etape = () => {
  const vide = new Champ("surface", 1200);
  const rempli = new Champ("commune", 1100);
  rempli.value = "Mamer";
  return new Faux("etape", 900, { h2: [new Faux("titre", 1000)], "input:not": [rempli, vide] }) as unknown as HTMLElement;
};

test("execution : focus sans defilement, PUIS defilement doux jusque sous l'en-tete fixe", () => {
  depart();
  scrollToAndFocus(new Faux("titre", 1000) as unknown as HTMLElement, new Champ("surface", 1200) as unknown as HTMLElement);
  // 1000 (titre) moins 80 (en-tete) moins 16 (marge).
  assert.deepEqual(journal, ["focus surface", "defile 904 smooth"]);
  for (const f of [...ecouteurs]) f();
  tourner(minuteries);
  assert.deepEqual(journal, ["focus surface", "defile 904 smooth"], "arrive au bon endroit : aucun second defilement");
});
test("execution : defilement interrompu par le navigateur : saut direct, une seule fois", () => {
  depart();
  bloque = true;
  scrollToAndFocus(new Faux("titre", 1000) as unknown as HTMLElement);
  assert.deepEqual(journal, ["focus titre", "defile 904 smooth"]);
  tourner(minuteries);
  for (const f of [...ecouteurs]) f();
  assert.deepEqual(journal, ["focus titre", "defile 904 smooth", "defile 904 auto"]);
});
test("execution : reduire les animations : jamais de defilement doux", () => {
  depart();
  reduire = true;
  scrollToAndFocus(new Faux("titre", 1000) as unknown as HTMLElement);
  assert.deepEqual(journal, ["focus titre", "defile 904 auto"]);
});
test("execution : nouvelle etape : haut = son titre, focus sur le premier champ VIDE", () => {
  depart();
  revealStep(etape());
  assert.deepEqual(journal, ["focus surface", "defile 904 smooth"]);
  depart();
  revealStep(null);
  assert.deepEqual(journal, []);
});
test("execution : champ en erreur : remontee et focus sur le premier", () => {
  depart();
  const faux = new Faux("etape", 900, { "aria-invalid": [new Champ("email", 1300), new Champ("nom", 1400)] }) as unknown as HTMLElement;
  assert.equal(revealFirstError(faux), true);
  assert.deepEqual(journal, ["focus email", "defile 1204 smooth"]);
  assert.equal(revealFirstError(new Faux("etape", 900) as unknown as HTMLElement), false, "aucune erreur : rien");
});
test("execution : le formulaire remonte a chaque changement d'etape, jamais au premier affichage", () => {
  depart();
  const ref = { current: etape() };
  const Formulaire = ({ n }: { n: number }) => { useStepReveal(n, ref); return null; };
  const ecran = new MiniRendu(createElement(Formulaire, { n: 1 }));
  tourner(images); tourner(images);
  assert.deepEqual(journal, [], "premier affichage : rien");
  ecran.changer(createElement(Formulaire, { n: 2 }));
  tourner(images);
  assert.deepEqual(journal, [], "la nouvelle etape n'est pas encore mise en page");
  tourner(images);
  assert.deepEqual(journal, ["focus surface", "defile 904 smooth"], "Suivant");
  journal.length = 0;
  scrollY = 2000;
  ecran.changer(createElement(Formulaire, { n: 2 }));
  tourner(images); tourner(images);
  assert.deepEqual(journal, [], "meme etape : rien");
  ecran.changer(createElement(Formulaire, { n: 1 }));
  tourner(images); tourner(images);
  assert.deepEqual(journal, ["focus surface", "defile 904 smooth"], "Retour");
});

test("focus AVANT le defilement, sans defilement implicite", () => {
  const s = read("lib/forms/step-scroll.ts");
  const fn = s.slice(s.indexOf("export function scrollToAndFocus"));
  assert.ok(fn.indexOf("focus({ preventScroll: true })") < fn.indexOf("window.scrollTo("));
});
test("garde-fou : fin du defilement verifiee, saut direct si l'etape n'est pas visible", () => {
  const s = read("lib/forms/step-scroll.ts");
  assert.ok(s.includes('addEventListener("scrollend", settle)') && s.includes("window.setTimeout(settle, 900)") && s.includes('behavior: "auto"') && !s.includes('"instant"'));
  assert.ok(s.includes("top >= headerOffset() - 2 && top <= window.innerHeight / 2"));
});
test("apres le rendu : deux images, titre de l'etape vise, vrai changement d'etape seulement", () => {
  const s = read("lib/forms/step-scroll.ts");
  assert.ok(/requestAnimationFrame\(\(\) => \{\s*id2 = requestAnimationFrame/.test(s));
  assert.ok(s.includes('querySelector<HTMLElement>("h2, h3, legend")'));
  assert.ok(s.includes("Object.is(prev.current, step)"));
});
test("reduire les animations : aucun defilement doux", () => {
  assert.ok(read("lib/forms/step-scroll.ts").includes('behavior: smooth ? "smooth" : "auto"'));
});
test("bulle d'Elena masquee quand une fenetre du bas est ouverte (pays, cookies)", () => {
  assert.ok(read("components/search/CountryPrompt.tsx").includes("useBottomSheet(open)"));
  assert.ok(read("components/consent/CookieConsentBanner.tsx").includes("useBottomSheet(visible)"));
  const b = read("components/chatbot/ChatbotBubble.tsx");
  assert.ok(b.includes("data-chatbot-bubble") && b.includes("data-chatbot-invite"));
  const css = read("app/globals.css");
  assert.ok(css.includes("html[data-bottom-sheet] [data-chatbot-bubble]") && css.includes("html[data-bottom-sheet] [data-chatbot-invite]"));
});
test("preuve reelle : Chrome du Mac, aucun envoi du formulaire", () => {
  const p = read("scripts/proof-estimation-etapes-reel.mjs");
  assert.ok(p.includes('chromium.launch({ channel: "chrome" })') && p.includes('"http://localhost:3006"'));
  assert.ok(p.includes('page.route("**/api/estimate**", (r) => r.abort())'));
  assert.ok(!/name: \/(calculer|estimer|compute)/i.test(p));
});
console.log(`${pass} PASS, ${echecs} FAIL`);
if (echecs) process.exitCode = 1;
