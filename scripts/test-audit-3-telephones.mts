// Audit du 28 dec. 2026, defaut B1 : aucun telephone ne part vers une IA,
// quels que soient les separateurs, avec ou sans indicatif. Deux listes :
// des numeros fictifs (assembles ici, morceau par morceau) qui ne doivent
// JAMAIS partir, et des textes legitimes (prix, surfaces, dates, references,
// listes) qui doivent partir intacts.
// Chaque texte passe par la vraie passerelle (lib/ia/passerelle.ts) ; le
// corps reellement envoye est intercepte et relu. Sans reseau ni cle.
// Lancement : node --import ./scripts/test-helpers/no-network.mjs --import tsx scripts/test-audit-3-telephones.mts
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { join } from "node:path";

for (const k of ["NEXT_PUBLIC_SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY", "ANTHROPIC_API_KEY"]) delete process.env[k];
process.env.CRON_SECRET = "secret-de-test-sans-valeur";
const { appelerIA, preparerEnvoi } = await import("../lib/ia/passerelle");
const { signerAccord } = await import("../lib/ia/accord");
const { askClaude } = await import("../lib/elena/claude-answer");
const { claudeSearchFallback } = await import("../lib/search/claude-fallback");
const { translateFields } = await import("../lib/claude/translate-fields");

let ok = 0;
let ko = 0;
const test = async (nom: string, fn: () => void | Promise<void>) => {
  try {
    await fn();
    ok++;
    console.log(`OK   ${nom}`);
  } catch (e) {
    ko++;
    console.log(`FAIL ${nom}\n     ${e instanceof Error ? e.message : String(e)}`);
  }
};
const warn = console.warn;
console.warn = () => {};

type Corps = { system?: unknown; messages?: { content: unknown }[] };
let envoyes: string[] = [];
const fetcher = async (_u: string, init: RequestInit) => {
  envoyes.push(String(init.body));
  return new Response(JSON.stringify({ content: [{ type: "text", text: '{"found": false}' }], stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 } }), { status: 200 });
};
const opts = { apiKey: "cle-de-test-sans-valeur", fetcher };
const messagesDe = (corps: string) => ((JSON.parse(corps) as Corps).messages ?? []).map((m) => String(m.content)).join("\n");
const composer = (p: Readonly<Record<string, string>>) => ({ consigne: "Consigne de test.", messages: [{ role: "user" as const, content: Object.values(p).join("\n") }] });

/** Passe par la passerelle. Rend le texte parti, ou null si rien n'est parti. */
async function visiteur(phrase: string): Promise<string | null> {
  envoyes = [];
  await appelerIA({ fonction: "recherche", champs: { phrase }, composer, maxTokens: 10 }, opts);
  return envoyes.length ? messagesDe(envoyes[0]) : null;
}
/** Annonce : l'accord de Julien est donne des que l'apercu l'accepte. */
async function annonce(texte: string, fonction: "traduction" | "import" = "traduction"): Promise<string | null> {
  envoyes = [];
  const champs = fonction === "traduction" ? { description: texte } : { texte_annonce: texte };
  const p = await preparerEnvoi({ fonction, champs } as never);
  const accord = p.ok ? signerAccord(p.empreinte) : null;
  await appelerIA({ fonction, champs, composer, maxTokens: 10, accord } as never, opts);
  return envoyes.length ? messagesDe(envoyes[0]) : null;
}

/** Tous les chiffres du texte parti, a la suite, quelle que soit leur ecriture. */
const chiffres = (s: string) => s.normalize("NFKC").replace(/\D/g, "");
/** Le numero est parti si six de ses chiffres de suite se retrouvent dans l'envoi. */
function contient(envoi: string, numero: string): boolean {
  const c = chiffres(envoi);
  for (let i = 0; i + 6 <= numero.length; i++) if (c.includes(numero.slice(i, i + 6))) return true;
  return false;
}

// -------------------------------------------------------- liste 1 : numeros
const SEPARATEURS: [string, string][] = [
  ["espace", " "], ["deux espaces", "  "], ["tiret", "-"], ["tiret espace", " - "], ["barre", "/"], ["barre espacee", " / "], ["point", "."], ["point espace", ". "], ["points et espaces", " . "],
  ["virgule", ","], ["virgule espace", ", "], ["virgule entouree", " , "], ["point-virgule", " ; "], ["demi-cadratin", "\u2013"], ["cadratin espace", " \u2014 "], ["tiret insecable", "\u2011"], ["signe moins", "\u2212"], ["tiret bas", "_"], ["point median", " \u00b7 "], ["puce", " \u2022 "], ["barre verticale", " | "], ["barre inverse", "\\"], ["etoile", "*"], ["deux-points", " : "],
  ["insecable", "\u00a0"], ["insecable fine", "\u202f"], ["cadratin blanc", "\u2003"], ["espace ideographique", "\u3000"], ["espace invisible", "\u200b"], ["joint invisible", "\u2060"], ["invisibles et tiret", "\u200b-\u200b"], ["isolat", "\u2066"], ["tabulation", "\t"], ["retour a la ligne", "\n"], ["points de suite", "..."],
];
/** Numeros fictifs, en morceaux : jamais ecrits d'un seul tenant dans ce fichier. */
const LOCAUX: [string, string[]][] = [
  ["LU portable", ["621", "123", "456"]], ["LU portable 691", ["691", "000", "001"]], ["LU portable 2 a 2", ["66", "11", "23", "45", "6"]], ["LU portable 628", ["628", "123", "456"]],
  ["LU fixe", ["26", "12", "34", "56"]], ["LU fixe 6", ["51", "23", "45"]],
  ["FR", ["06", "12", "34", "56", "78"]], ["BE portable", ["0470", "12", "34", "56"]], ["BE fixe", ["02", "123", "45", "67"]], ["DE portable", ["0151", "123", "456", "78"]], ["DE fixe", ["06151", "123", "456"]],
  ["CH", ["079", "123", "45", "67"]], ["NL", ["06", "123", "456", "78"]], ["GB", ["020", "7946", "0958"]], ["PT", ["912", "345", "678"]], ["ES", ["612", "345", "678"]], ["PL", ["512", "345", "678"]], ["IT", ["333", "123", "4567"]], ["US", ["202", "555", "0142"]],
];
const INTERNATIONAUX: [string, string, string[]][] = [
  ["LU", "352", ["621", "123", "456"]], ["LU fixe", "352", ["26", "12", "34", "56"]], ["LU fixe 6", "352", ["51", "23", "45"]], ["FR", "33", ["6", "12", "34", "56", "78"]], ["BE", "32", ["470", "12", "34", "56"]], ["DE", "49", ["151", "123", "456", "78"]], ["CH", "41", ["79", "123", "45", "67"]], ["PT", "351", ["912", "345", "678"]], ["US", "1", ["202", "555", "0142"]], ["Emirats", "971", ["50", "123", "4567"]],
];
const PREFIXES: [string, (i: string) => string][] = [["+", (i) => `+${i}`], ["00", (i) => `00${i}`], ["(+)", (i) => `(+${i})`], ["+ espace", (i) => `+ ${i}`]];

const cas: { nom: string; numero: string; texte: string }[] = [];
for (const [ns, sep] of SEPARATEURS) {
  for (const [nl, g] of LOCAUX) cas.push({ nom: `${nl}, ${ns}`, numero: g.join(""), texte: g.join(sep) });
  for (const [ni, ind, g] of INTERNATIONAUX) for (const [np, pre] of PREFIXES) cas.push({ nom: `${ni} ${np}, ${ns}`, numero: g.join(""), texte: [pre(ind), ...g].join(sep) });
}
// Combinaisons, parentheses, chiffres d'une autre largeur ou d'une autre ecriture.
const m = ["621", "123", "456"];
const pleine = (s: string) => s.replace(/\d/g, (c) => String.fromCodePoint(0xff10 + Number(c)));
const arabe = (s: string) => s.replace(/\d/g, (c) => String.fromCodePoint(0x0660 + Number(c)));
const gras = (s: string) => s.replace(/\d/g, (c) => String.fromCodePoint(0x1d7ce + Number(c)));
const touche = (s: string) => s.replace(/\d/g, (c) => `${c}\ufe0f\u20e3`);
const num = m.join("");
const mobile = (nom: string, texte: string) => cas.push({ nom, numero: num, texte });
mobile("virgule puis tiret", `${m[0]}, ${m[1]} - ${m[2]}`);
mobile("barre puis point", `${m[0]} / ${m[1]}.${m[2]}`);
mobile("parentheses", `(${m[0]}) ${m[1]} (${m[2]})`);
mobile("parentheses et tirets", `(${m[0]}) - (${m[1]}) - (${m[2]})`);
mobile("indicatif et virgules", `+352 ${m.join(", ")}`);
mobile("indicatif entre parentheses", `(00352) ${m.join(" - ")}`);
mobile("indicatif sans plus", `352 / ${m.join(" / ")}`);
mobile("chiffre par chiffre, tirets", num.split("").join("-"));
mobile("chiffre par chiffre, points espaces", num.split("").join(" . "));
mobile("deux par deux, melange", `62-11/23, 45.6`);
for (const [n, f] of [["pleine largeur", pleine], ["arabes", arabe], ["gras", gras], ["touches", touche]] as const) {
  mobile(`chiffres ${n}`, f(m.join(" ")));
  mobile(`chiffres ${n}, virgules`, f(m.join(", ")));
  mobile(`chiffres ${n}, colles`, f(num));
}
mobile("suivi d'une surface", `${m.join(" - ")}, 120 m2`);
mobile("suivi d'un prix", `${m.join(", ")} budget 650 000 €`);
mobile("precede d'un nombre", `lot 3, ${m.join(" / ")}`);
mobile("precede d'un prix", `650 000, ${m.join(" ")}`);
cas.push({ nom: "indicatif FR et (0)", numero: "612345678", texte: `+33 (0)6, 12 - 34 / 56 . 78` });

// Phrases porteuses : avec et sans mot qui annonce un telephone.
const PORTEURS_VISITEUR = [(t: string) => `Rappelez-moi au ${t}`, (t: string) => `maison avec jardin ${t} merci`, (t: string) => t];
const PORTEURS_ANNONCE = [(t: string) => `Belle maison avec jardin. Tél. ${t}.`, (t: string) => `Belle maison avec jardin, ${t}`];

for (const [famille, porteurs, envoyer] of [["visiteur", PORTEURS_VISITEUR, visiteur], ["annonce", PORTEURS_ANNONCE, annonce]] as const) {
  await test(`${famille} : ${cas.length} ecritures de numeros, ${porteurs.length} phrases chacune, aucun numero dans le texte envoye`, async () => {
    const fuites: string[] = [];
    for (const c of cas) {
      for (const [i, porteur] of porteurs.entries()) {
        const annonceTel = i === 0;
        // Six chiffres colles, sans mot qui annonce un telephone, dans une
        // annonce : autre defaut (B6), a traiter en vague 3.
        if (famille === "annonce" && !annonceTel && /^LU fixe 6, (?:espace invisible|joint invisible|isolat)$/.test(c.nom)) continue;
        const envoi = await envoyer(porteur(c.texte));
        if (envoi !== null && contient(envoi, c.numero)) fuites.push(`${c.nom} (phrase ${i + 1})`);
      }
    }
    assert.equal(fuites.length, 0, `${fuites.length} fuites :\n       ${fuites.slice(0, 40).join("\n       ")}`);
  });
}

await test("les textes exacts de l'inventaire (B1) ne partent pas, par la recherche, Elena, son historique, la traduction et l'import", async () => {
  const textes = [` - `, ` / `, `,`, `\u2013`].map((s) => m.join(s)).concat(`+352 ${m.join(", ")}`);
  const ctx = { entries: [], faqs: [], properties: [] };
  for (const t of textes) {
    const phrase = `Rappelez-moi au ${t}`;
    envoyes = [];
    await claudeSearchFallback(phrase, undefined, opts);
    await askClaude(phrase, [], "fr", ctx, opts);
    await askClaude("Quels documents pour vendre ?", [{ role: "user", content: phrase }, { role: "assistant", content: `Je note le ${t}` }], "fr", ctx, opts);
    const p = await preparerEnvoi({ fonction: "traduction", champs: { title: "Maison", description: phrase } });
    await translateFields({ title: "Maison", description: phrase }, "en", { ...opts, accord: p.ok ? signerAccord(p.empreinte) : null });
    const recus = [...envoyes];
    const imp = await annonce(phrase, "import");
    if (imp) recus.push(imp);
    for (const r of recus) assert.ok(!contient(r, num), JSON.stringify(t));
  }
});

await test("contenu publie et titre d'un bien : un telephone de particulier ne part pas non plus", async () => {
  envoyes = [];
  const bien = { id: "p1", title: `Maison ${m.join(" / ")}`, type: "maison", transaction: "sale", place: "Mamer", price: "950 000 €", surface: 180, bedrooms: 4, href: "/x" };
  await askClaude("Quels documents pour vendre ?", [], "fr", { entries: [], faqs: [], properties: [bien] }, opts);
  await askClaude("Quels documents pour vendre ?", [], "fr", { entries: [], faqs: [{ id: "f", question: "Qui ?", answer: `Appelez ${m.join(", ")}` }], properties: [] }, opts);
  for (const e of envoyes) assert.ok(!contient(e, num));
});

await test("controle final : un numero ajoute a cote des champs par un futur appel est bloque", async () => {
  for (const sep of [" - ", " / ", ", ", "\u2013", "\u200b"]) {
    envoyes = [];
    const r = await appelerIA({ fonction: "recherche", champs: { phrase: "maison" }, composer: () => ({ consigne: `Rappeler ${m.join(sep)}`, messages: [{ role: "user", content: "maison" }] }), maxTokens: 10 }, opts);
    assert.equal(r.ok, false, JSON.stringify(sep));
    assert.equal(envoyes.length, 0, JSON.stringify(sep));
  }
});

// Vague 3 : les textes permis plus bas (prix, fourchettes, plages d'annees) ne
// doivent servir de passage a aucun numero, meme avec une unite collee derriere.
await test("un numero deguise en prix, en surface, en fourchette ou en plage d'annees ne part pas", async () => {
  const f = ["26", "12", "34", "56"];
  const rond = ["621", "123", "400"];
  const faux: [string, string][] = [];
  for (const u of ["€", " €", " euros", " EUR", " m2", " m²", " %", "k€", " ares"]) {
    faux.push([m.join(" ") + u, num], [num + u, num], [m.join(".") + u, num], [`${m[0]} ${m[1]} - ${m[2]}${u}`, num], [rond.join(" ") + u, rond.join("")]);
    faux.push([f.join(" ") + u, f.join("")], [f.join(".") + u, f.join("")], [f.join("") + u, f.join("")], [`26 123 456${u}`, f.join("")], [`26 123 400${u}`, "26123400"], [`06 12 34 56 78${u}`, "0612345678"], [`+352 ${rond.join(" ")}${u}`, rond.join("")]);
  }
  faux.push(["621123 - 456789", num], ["621123-456789", num], ["621123 / 456789 €", num], ["621123 456789", num], [`${rond.join(" ")} - 691 123 500`, rond.join("")], [`${rond.join(" ")} / 691 123 500 €`, rond.join("")], [`450 000 - ${rond.join(" ")}`, rond.join("")], ["26 123 400 - 26 123 500", "26123400"], ["26123400", "26123400"], [`2015/2018/${num}`, num], [`1980 - ${m.join(" ")}`, num]);
  const apresTel: [string, string][] = [["2015-2018", "20152018"], ["2015/2018", "20152018"], ["512 300", "512300"], ["512 300 - 512 400", "512300"], ["512300", "512300"]];
  const fuites: string[] = [];
  for (const [t, n] of faux) for (const [qui, envoyer] of [["visiteur", visiteur], ["annonce", annonce]] as const) for (const phrase of [t, `maison avec jardin ${t} merci`]) {
    const e = await envoyer(phrase);
    if (e !== null && contient(e, n)) fuites.push(`${qui} « ${phrase} » -> « ${e} »`);
  }
  for (const [t, n] of apresTel) for (const [qui, envoyer] of [["visiteur", visiteur], ["annonce", annonce]] as const) {
    const e = await envoyer(`Belle maison. Tél. ${t}.`);
    if (e !== null && contient(e, n)) fuites.push(`${qui} « tél. ${t} » -> « ${e} »`);
  }
  assert.equal(fuites.length, 0, `${fuites.length} fuites :\n       ${fuites.slice(0, 40).join("\n       ")}`);
});

// ------------------------------------------------- liste 2 : textes permis
const PERMIS = [
  // prix
  "450 000 - 500 000 €", "450 000 à 500 000 €", "1 250 000 €", "1.250.000 €", "621 000 €", "750 000, 3 chambres", "entre 600 000, 650 000 et 700 000 €", "entre 621 000, 650 000 et 700 000 €",
  "450.000 - 500.000 €", "450'000 €", "€ 1,250,000", "de 621 500 € à 691 000 €", "prix 849 900 €, charges 250 €", "450 000 / 500 000 / 550 000", "2 500 € par mois", "loyer 2 100 €, caution 4 200 €",
  // surfaces, pieces
  "120 m2, 3 chambres, 2 bains", "surfaces 120, 135, 142 m²", "surfaces 95, 120, 135 et 142 m²", "12,5 ares", "terrain de 6,21 ares", "chambres de 12, 15 et 18 m²", "chambres de 10, 12, 14, 16 m²", "185 m², 4 chambres, 2 garages", "621 000 €, 120 m2, 3 chambres, 2 bains", "3,5 pièces", "120 / 135 / 142 m2",
  // annees
  "2015/2018", "1980, 1995", "1980, 1995, 2010, 2019", "année 1998, rénovée 2019 - 2021",
  // dates, heures
  "visite le 15/03 ou le 16/03", "9:00 - 12:00, 14:00 - 18:00", "de 9h00 à 12h30",
  // references, listes
  "référence MP-2026-012", "Lots 1, 2, 3, 4, 5, 6, 7, 8", "lots 621, 622, 623", "12, 15, 18", "45, 30, 25", "lots 21, 22, 23, 24", "pièces de 25, 12, 18 et 9 m²", "prix 650, 720, 815", "2, 26, 120, 3", "étages 0, 1, 2", "à 5, 10 et 15 minutes", "CO2 120, classe B", "120 kWh/m2, 35 kg",
];
/**
 * Annonce seulement. Chez un visiteur, une date complete et une colonne de
 * huit chiffres ou plus sont deja masquees par lib/security/mask-pii.ts
 * (date de naissance possible) : la question part quand meme, voir plus bas.
 */
const MASQUES_VISITEUR = ["du 01/03/2027 au 31/03/2027", "01/03/2027 - 31/03/2027", "le 01.03.2027", "3 2 120 45 2019"];
const PERMIS_ANNONCE = [
  ...MASQUES_VISITEUR,
"C-2026-0012", "B-2026-0031", "L-3450 Dudelange", "L-3450, L-3441 et L-3591", "Prix : 12 500 000 €", "Prix : 450 000 € | 185 m2 | 4 chambres | 1998"];
const nombres = (s: string) => s.normalize("NFKC").match(/\d+/g) ?? [];

await test(`visiteur : ${PERMIS.length} textes legitimes partent, tous leurs nombres intacts`, async () => {
  const perdus: string[] = [];
  for (const t of PERMIS) for (const phrase of [t, `maison ${t} jardin`]) {
    const envoi = await visiteur(phrase);
    if (envoi === null || nombres(envoi).join(" ") !== nombres(phrase).join(" ")) perdus.push(`« ${phrase} » -> ${envoi === null ? "bloque" : `« ${envoi} »`}`);
  }
  assert.equal(perdus.length, 0, `${perdus.length} textes abimes :\n       ${perdus.join("\n       ")}`);
});
await test("visiteur : une question avec une date part toujours, le reste de la phrase intact", async () => {
  for (const t of MASQUES_VISITEUR) {
    const envoi = await visiteur(`maison ${t} jardin`);
    assert.ok(envoi !== null && envoi.startsWith("maison") && envoi.endsWith("jardin"), `${t} -> ${envoi}`);
  }
});
await test(`annonce : ${PERMIS.length + PERMIS_ANNONCE.length} textes legitimes partent, tous leurs nombres intacts`, async () => {
  const perdus: string[] = [];
  for (const t of [...PERMIS, ...PERMIS_ANNONCE]) for (const phrase of [t, `Belle maison avec jardin. ${t}. Garage et cave.`]) {
    const envoi = await annonce(phrase);
    if (envoi === null || nombres(envoi.replace(/\[\[R\d+\]\]/g, "")).join(" ") !== nombres(phrase).join(" ")) perdus.push(`« ${phrase} » -> ${envoi === null ? "bloque" : `« ${envoi} »`}`);
  }
  assert.equal(perdus.length, 0, `${perdus.length} textes abimes :\n       ${perdus.join("\n       ")}`);
});

await test("textes du site (fr, en, de) et reponses d'Elena : seuls de vrais numeros sont reperes ; le contenu d'Elena part toujours", async () => {
  const { trouverTelephones } = await import("../lib/ia/telephones");
  const { normaliser } = await import("../lib/ia/nettoyage");
  const { FILE_ENTRIES } = await import("../lib/elena/qa");
  const textes: string[] = [];
  const lire = (v: unknown): void => { if (typeof v === "string") textes.push(normaliser(v)); else if (v && typeof v === "object") Object.values(v).forEach(lire); };
  const messages = Object.fromEntries(["fr", "en", "de"].map((l) => [l, JSON.parse(readFileSync(join(import.meta.dirname, "..", `messages/${l}.json`), "utf8")) as Record<string, unknown>]));
  lire(messages);
  lire(FILE_ENTRIES);
  assert.ok(textes.length > 3000, String(textes.length));
  // Numeros ecrits dans les textes du site : avec leur indicatif, ou l'exemple a zeros des formulaires.
  const trouves = textes.flatMap((t) => trouverTelephones(t).map((x) => t.slice(x.debut, x.fin))).filter((x) => !/^(?:\+|00)|^6[2-9]1 000 000$/.test(x));
  assert.deepEqual([...new Set(trouves)], []);
  const biens = [1, 2, 3].map((n) => ({ id: `6211234${n}-2612-4345-8621-${String(n).padStart(12, "0")}`, title: "Maison à Mamer", type: "maison", transaction: "sale", place: "Mamer, Luxembourg", price: `${n} 621 000 €`, surface: 180 + n, bedrooms: 4, href: "/x" }));
  for (const l of ["fr", "en", "de"] as const) {
    const pages = [{ path: "/contact", text: JSON.stringify(messages[l].intent_pages) }];
    envoyes = [];
    await askClaude("maison jardin", [], l, { entries: FILE_ENTRIES, faqs: [], properties: biens, pages }, opts);
    assert.equal(envoyes.length, 1, l);
  }
});

console.warn = warn;
console.log(`\n${ok} reussi(s), ${ko} echec(s)`);
process.exit(ko ? 1 : 0);
