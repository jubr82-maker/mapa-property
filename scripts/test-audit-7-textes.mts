// Audit du 28 dec. 2026, lot 7 : textes publics (J15, J16, J72, J76, J78, J79,
// J85). Aucun reseau, aucune base, aucun fichier de cles.
// Lancement : node --import ./scripts/test-helpers/no-network.mjs --import tsx scripts/test-audit-7-textes.mts
import { strict as assert } from "node:assert";
import fr from "../messages/fr.json" with { type: "json" };
import en from "../messages/en.json" with { type: "json" };
import de from "../messages/de.json" with { type: "json" };
import { mentions } from "../lib/legal/mentions";

const LANGUES = { fr, en, de } as unknown as Record<"fr" | "en" | "de", Record<string, unknown>>;
let ok = 0;
let ko = 0;
const test = (nom: string, fn: () => void) => {
  try {
    fn();
    ok++;
    console.log(`PASS ${nom}`);
  } catch (e) {
    ko++;
    console.log(`FAIL ${nom}\n  ${e instanceof Error ? e.message.slice(0, 900) : e}`);
  }
};
/** Tous les textes d'un objet, avec leur cle complete. */
const textes = (o: unknown, cle = ""): [string, string][] =>
  typeof o === "string" ? [[cle, o]] : o && typeof o === "object" ? Object.entries(o).flatMap(([k, v]) => textes(v, cle ? `${cle}.${k}` : k)) : [];
const lire = (l: "fr" | "en" | "de", cle: string): string | undefined => {
  const v = cle.split(".").reduce<unknown>((o, k) => (o as Record<string, unknown> | undefined)?.[k], LANGUES[l]);
  return typeof v === "string" ? v : undefined;
};
const cles = (l: "fr" | "en" | "de", motif: RegExp) => textes(LANGUES[l]).filter(([, v]) => motif.test(v)).map(([k]) => k);

test("J15 : adresse du site toujours sans www, messages et mentions legales", () => {
  for (const l of ["fr", "en", "de"] as const) {
    assert.deepEqual(cles(l, /www\.mapaproperty/), [], l);
    assert.ok(!/www\.mapaproperty/.test(JSON.stringify(mentions[l])), `mentions ${l}`);
  }
});

test("J16, J79 : aucun lien vers une page n'est appele « PDF »", () => {
  for (const l of ["fr", "en", "de"] as const) assert.ok(!/PDF/.test(lire(l, "footer.fees_pdf") ?? ""), l);
});

test("J79 : aucun mot d'une autre langue aux endroits signales", () => {
  for (const l of ["fr", "de"] as const) for (const c of ["footer.hq", "contact_page.hq_label"]) assert.notEqual(lire(l, c), "HQ", `${l} ${c}`);
  assert.deepEqual(cles("fr", /\bApartment\b|\bDisclaimer\b/), []);
  assert.ok(!/compromise/.test(lire("en", "page_sell.step_three_text")!));
  assert.ok(!/decryption/i.test(lire("en", "blog_page.intro")!));
  assert.ok(!/entschlüsselung/i.test(lire("de", "blog_page.intro")!));
  assert.ok(!/hover/i.test(lire("de", "coverage.hover_hint")!));
  assert.deepEqual(textes(LANGUES.de.borrowing_capacity).filter(([, v]) => /Makler/.test(v)).map(([k]) => k), []);
  assert.deepEqual(cles("de", /Hypothekenmakler/), []);
  assert.deepEqual(cles("fr", /dossieraccessible/), []);
  assert.deepEqual(cles("en", /fileaccessible/), []);
});

test("J78 : Elena ne promet pas d'envoyer un document, et se dit assistante IA", () => {
  assert.ok(!/transmettre|envoyer/.test(lire("fr", "chatbot.greeting_offmarket")!));
  assert.ok(!/send you/.test(lire("en", "chatbot.greeting_offmarket")!));
  assert.ok(!/zusenden|schicken/.test(lire("de", "chatbot.greeting_offmarket")!));
  assert.match(lire("fr", "chatbot.avatar_alt")!, /assistante IA/);
  assert.match(lire("en", "chatbot.avatar_alt")!, /AI assistant/);
  assert.match(lire("de", "chatbot.avatar_alt")!, /KI-Assistentin/);
});

test("J76 : l'accueil ne promet plus « chaque nouveau bien »", () => {
  assert.ok(!/chaque nouveau bien/.test(lire("fr", "home_waitlist.subtitle")!));
  assert.ok(!/every new property/.test(lire("en", "home_waitlist.subtitle")!));
  assert.ok(!/jedes neue Objekt/.test(lire("de", "home_waitlist.subtitle")!));
});

test("J72 : la carte des marches ne promet ni prix medians ni loyers", () => {
  assert.ok(!/médian|loyer/.test(lire("fr", "services_page.cards.markets.body")!));
  assert.ok(!/median|rental/i.test(lire("en", "services_page.cards.markets.body")!));
  assert.ok(!/Median|Miet/.test(lire("de", "services_page.cards.markets.body")!));
});

test("J85, I24 : aucun texte mort avec d'anciens chiffres", () => {
  for (const l of ["fr", "en", "de"] as const)
    for (const c of ["simulators_page.disclaimer_title", "simulators_page.disclaimer_p1", "hero.pill", "hero.meta_catalog", "hero.meta_segments", "hero.meta_coverage", "hero.meta_status", "contact_cta.title", "quote_band.text"])
      assert.equal(lire(l, c), undefined, `${l} ${c}`);
});

console.log(`\n${ok} PASS, ${ko} FAIL`);
process.exit(ko ? 1 : 0);
