// Audit du 28 dec. 2026, F8, F23, F32, J26, J40, J43, I27, I74 : formulaires vus du
// navigateur. « Envoye » seulement si la route le dit, jeton anti-robots neuf apres
// chaque essai, raison exacte de l'echec, aucune saisie coupee ou refusee apres coup.
// Sans reseau, personnes inventees.
// Lancement : node --import ./scripts/test-helpers/no-network.mjs --import tsx scripts/test-audit-4-navigateur.mts
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { posterFormulaire } from "../lib/forms/envoi-formulaire";
import { objetContact } from "../lib/forms/listes";

const root = join(import.meta.dirname, "..");
const lire = (p: string) => readFileSync(join(root, p), "utf8");
let ok = 0;
let ko = 0;
const test = async (nom: string, fn: () => void | Promise<void>) => {
  try {
    await fn();
    ok++;
    console.log(`PASS ${nom}`);
  } catch (e) {
    ko++;
    console.log(`FAIL ${nom}\n  ${e instanceof Error ? e.message.slice(0, 500) : e}`);
  }
};

const avant = globalThis.fetch;
let recus: Record<string, unknown>[] = [];
let renouveles = 0;
const essayer = async (reponse: (init?: RequestInit) => Promise<Response>, corps: object = { a: 1 }, delai?: number) => {
  globalThis.fetch = ((_: unknown, init?: RequestInit) => {
    recus.push(JSON.parse(String(init?.body)));
    return reponse(init);
  }) as typeof fetch;
  renouveles = 0;
  try {
    return await posterFormulaire("/api/lead", corps, () => void renouveles++, delai);
  } finally {
    globalThis.fetch = avant;
    assert.equal(renouveles, 1, "un jeton neuf, une seule fois");
  }
};
const json = (corps: unknown, status = 200) => async () => Response.json(corps, { status });

await test("F8 : « envoye » seulement si la route dit ok ; chaque refus a sa raison ; coupure et lenteur sont des pannes", async () => {
  assert.deepEqual(await essayer(json({ ok: true })), { ok: true });
  assert.deepEqual(await essayer(json({ resultat: "ok" })), { ok: true });
  for (const faux of [json({}), json({ ok: false }), async () => new Response("<html>", { status: 200 })]) assert.deepEqual(await essayer(faux), { ok: false, erreur: "panne", statut: 200 });
  for (const [statut, erreur] of [[403, "captcha"], [429, "limite"], [400, "saisie"], [413, "saisie"], [500, "panne"], [503, "panne"]] as const) {
    assert.deepEqual(await essayer(json({ error: "x" }, statut)), { ok: false, erreur, statut });
  }
  assert.deepEqual(await essayer(async () => { throw new TypeError("coupure"); }), { ok: false, erreur: "panne", statut: 0 });
  const garde = setTimeout(() => {}, 5_000);
  assert.deepEqual(await essayer((init) => new Promise((_, non) => init!.signal!.addEventListener("abort", () => non(init!.signal!.reason))), {}, 20), { ok: false, erreur: "panne", statut: 0 });
  clearTimeout(garde);
});

await test("F32 : le meme contenu renvoye apres un echec garde son numero, meme avec un jeton neuf ; un autre contenu ou un nouvel envoi en prend un neuf", async () => {
  recus = [];
  const coupure = async () => { throw new TypeError("coupure"); };
  await essayer(coupure, { message: "un", turnstile_token: "a" });
  await essayer(json({ ok: true }), { message: "un", turnstile_token: "b" });
  await essayer(coupure, { message: "un", turnstile_token: "c" });
  await essayer(coupure, { message: "deux", turnstile_token: "d" });
  const [a, b, c, d] = recus.map((r) => r.envoi_id);
  assert.match(String(a), /^[0-9a-f-]{36}$/);
  assert.equal(a, b, "meme envoi");
  assert.notEqual(b, c, "apres un succes, une nouvelle demande");
  assert.notEqual(c, d, "contenu change");
});

const FORMULAIRES = ["components/forms/ContactForm.tsx", "components/forms/NDAForm.tsx", "components/forms/WaitlistForm.tsx", "components/vendeur/DemandeAction.tsx"];
await test("F8, J26 : chaque formulaire passe par l'envoi commun, avec un jeton renouvele", () => {
  for (const f of FORMULAIRES) {
    const src = lire(f);
    assert.match(src, /await posterFormulaire\(/, f);
    assert.doesNotMatch(src, /\bfetch\(/, f);
    assert.match(src, /<Turnstile[^>]*ref=\{turnstileRef\}/, `${f} : widget relie`);
    assert.match(src, /turnstileRef\.current\?\.reset\(\)/, f);
    // Widget bloque : le deblocage reste acquis, sinon le bouton se ferme pour toujours.
    assert.doesNotMatch(src, /setCaptchaFailed\(false\)|setSansVerif\(false\)/, f);
  }
  const revele = lire("components/contact-reveal.tsx");
  for (const cle of ["error_limit", "error_captcha"]) assert.ok(revele.includes(`"${cle}"`), cle);
});

await test("F8 : panne, limite, anti-robots et saisie ont chacun leur texte, dans les trois langues", () => {
  for (const l of ["fr", "en", "de"]) {
    const m = JSON.parse(lire(`messages/${l}.json`));
    const textes = ["error_limit", "error_server", "error_captcha", "error_invalid", "missing_hint"].map((k) => m.form[k]);
    assert.ok(textes.every((x) => typeof x === "string" && x.length > 20), l);
    assert.equal(new Set(textes).size, textes.length, l);
    for (const k of ["error_limit", "error_captcha"]) assert.equal(typeof m.contact[k], "string", `${l} ${k}`);
  }
  for (const f of FORMULAIRES.slice(0, 3)) for (const cle of ["error_limit", "error_server"]) assert.ok(lire(f).includes(`"${cle}"`), `${f} ${cle}`);
});

await test("F23 : les champs s'arretent a la longueur acceptee par le serveur", () => {
  for (const f of FORMULAIRES.slice(0, 3)) {
    assert.match(lire(f), /LONGUEURS\.nom/, f);
    assert.match(lire(f), /LONGUEURS\.email/, f);
  }
  for (const f of FORMULAIRES.slice(0, 2)) assert.match(lire(f), /LONGUEURS\.message/, f);
});

await test("F24 : champ piege present et envoye ; un vrai visiteur ne peut ni le voir, ni l'atteindre, ni le remplir sans le savoir", () => {
  for (const f of FORMULAIRES.slice(0, 3)) {
    const src = lire(f);
    const champs = src.match(/<input\b(?:(?!\/>)[\s\S])*name="honeypot"[\s\S]*?\/>/g) ?? [];
    assert.equal(champs.length, 1, `${f} : un champ piege`);
    for (const a of ["tabIndex={-1}", 'autoComplete="off"', "aria-hidden", "absolute -left-[9999px]", "size-0", "opacity-0"]) assert.ok(champs[0].includes(a), `${f} : ${a}`);
    assert.doesNotMatch(champs[0], /required|defaultValue/, f);
    assert.match(src, /honeypot: (String\(formData\.get\("honeypot"\) \?\? ""\)|f\.honeypot)/, `${f} : envoye a la route`);
  }
});

await test("J40 : erreur annoncee, champs reconnus par le navigateur, bouton gris explique", () => {
  for (const f of FORMULAIRES.slice(0, 3)) {
    const src = lire(f);
    assert.match(src, /role="alert"/, `${f} : erreur`);
    assert.match(src, /role="status"/, `${f} : confirmation`);
    for (const a of ["given-name", "family-name", "email"]) assert.ok(src.includes(`"${a}"`), `${f} ${a}`);
    assert.match(src, /"missing_hint"/, `${f} : bouton gris`);
    assert.match(src, /aria-describedby/, f);
  }
});

await test("J43 : l'objet de l'adresse (?subject=) est preselectionne, anciens mots compris", () => {
  assert.equal(objetContact("mise-en-location"), "mise_en_location");
  assert.equal(objetContact("gestion-locative"), "mise_en_location");
  assert.equal(objetContact("autre"), undefined);
  assert.match(lire("components/forms/ContactForm.tsx"), /objetContact\(new URLSearchParams\(window\.location\.search\)\.get\("subject"\)\)/);
});

await test("I27 : aucune couleur en dur dans les composants de formulaire", () => {
  // LuLocalityPicker : ses seules couleurs en dur sont celles de l'admin (ton « admin »).
  for (const f of ["components/contact-reveal.tsx", "components/forms/LuLocalityField.tsx", ...FORMULAIRES]) assert.doesNotMatch(lire(f), /#[0-9a-f]{6}\b/i, f);
});

await test("F12 : adresse e-mail probablement mal tapee : une proposition, jamais un refus", async () => {
  const { suggestionEmail, validateEmail } = await import("../lib/validators/contact");
  assert.equal(suggestionEmail("client.exemple@gmial.com"), "client.exemple@gmail.com");
  assert.equal(suggestionEmail("client.exemple@gmail.com"), null);
  assert.equal(validateEmail("client.exemple@gmial.com").valid, true);
  for (const f of ["components/forms/EstimateQuestionnaire.tsx", "components/forms/ImmeubleForm.tsx"]) assert.match(lire(f), /<SuggestionEmail /, f);
});

await test("J59 : fleches du clavier dans chaque groupe de choix du questionnaire", () => {
  for (const f of ["components/forms/EstimateQuestionnaire.tsx", "components/forms/estimation-champs.tsx"]) {
    const src = lire(f);
    const groupes = src.match(/role=\{?[^\n]*"?radiogroup"?/g)?.length ?? 0;
    assert.ok(groupes > 0, f);
    assert.equal(src.match(/onKeyDown=\{[^\n]*flechesRadio/g)?.length ?? 0, groupes, `${f} : ${groupes} groupes`);
  }
});

console.log(`${ok} OK, ${ko} ECHEC`);
process.exit(ko ? 1 : 0);
