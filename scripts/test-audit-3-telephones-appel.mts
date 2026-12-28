// Reprise du defaut B1 (controle neutre du 28 dec. 2026) : apres un mot
// d'appel (appelez, joindre, call, anrufen, uruffen...), un numero court, a
// partir de six chiffres, ne part jamais vers une IA, quelle que soit sa coupe.
// Tableau 1 : numeros inventes de 6, 7, 8 et 9 chiffres, toutes les coupes,
// tous les separateurs, avec et sans poste (« -1 »), en francais, anglais,
// allemand et luxembourgeois, dans une annonce et dans un message de visiteur.
// Tableau 2 : prix, surfaces, references, annees, dates, codes postaux et
// charges, qui doivent partir intacts, meme a cote d'un mot d'appel.
// Meme preparation que les vrais envois (preparerEnvoi). Sans reseau ni cle.
// Lancement : node --import ./scripts/test-helpers/no-network.mjs --import tsx scripts/test-audit-3-telephones-appel.mts
import { strict as assert } from "node:assert";
import { installFakeSupabase } from "./test-helpers/fake-supabase";

process.env.CRON_SECRET = "secret-de-test-sans-valeur";
installFakeSupabase();
const { preparerEnvoi } = await import("../lib/ia/passerelle");

let ok = 0;
let ko = 0;
const test = async (nom: string, fn: () => Promise<void>) => {
  try { await fn(); ok++; console.log(`OK   ${nom}`); } catch (e) { ko++; console.log(`FAIL ${nom}\n     ${e instanceof Error ? e.message : String(e)}`); }
};

type Famille = "visiteur" | "annonce";
const FAMILLES: Famille[] = ["annonce", "visiteur"];
/** Ce qui partirait vers l'IA, ou null si l'envoi est bloque. */
async function part(f: Famille, texte: string): Promise<{ texte: string | null; raison: string }> {
  const p = f === "visiteur" ? await preparerEnvoi({ fonction: "recherche", champs: { phrase: texte } }) : await preparerEnvoi({ fonction: "traduction", champs: { description: texte } });
  return p.ok ? { texte: Object.values(p.propres).join("\n"), raison: "" } : { texte: null, raison: p.raison };
}
/** Fuite des que quatre chiffres de suite du numero se retrouvent dans l'envoi. */
function contient(envoi: string, numero: string): boolean {
  const c = envoi.replace(/\[\[R\d+\]\]/g, "|").normalize("NFKC").replace(/[^\d|]/g, "");
  for (let i = 0; i + 4 <= numero.length; i++) if (c.includes(numero.slice(i, i + 4))) return true;
  return false;
}

// -------------------------------------------------- tableau 1 : numeros
const seul = (n: number) => Array.from({ length: n }, () => 1);
/** Numeros inventes, avec leurs coupes. Neuf chiffres : assembles, jamais ecrits d'un tenant. */
const NUMEROS: [string, number[][]][] = [
  ...["512345", "261234", "512300", "512000"].map((n): [string, number[][]] => [n, [[6], [3, 3], [2, 2, 2], [1, 2, 3], [2, 4], [4, 2], [3, 1, 2], [3, 2, 1], [1, 5], seul(6)]]),
  ["2612345", [[7], [3, 4], [4, 3], [3, 2, 2], [2, 2, 3], [1, 2, 2, 2], [1, 3, 3], seul(7)]],
  ["26123456", [[8], [2, 2, 2, 2], [2, 3, 3], [4, 4], [3, 3, 2], [2, 6], seul(8)]],
  [["621", "123", "456"].join(""), [[9], [3, 3, 3], [3, 2, 2, 2], [3, 6], seul(9)]],
];
const SEPARATEURS = [" ", "\u00a0", "\u202f", ".", "-", "/", " - ", " / ", " . "];
const couper = (n: string, coupe: number[]) => { let i = 0; return coupe.map((l) => n.slice(i, (i += l))); };
const ECRITURES: { numero: string; texte: string }[] = [];
for (const [numero, coupes] of NUMEROS) for (const coupe of coupes) {
  const g = couper(numero, coupe);
  const formes = g.length === 1 ? [g[0], `(${g[0]})`] : [...SEPARATEURS.map((s) => g.join(s)), `(${g[0]}) ${g.slice(1).join(" ")}`, `(${g[0]})${g.slice(1).join("-")}`, g.map((x) => `(${x})`).join(" ")];
  for (const f of new Set(formes)) for (const poste of ["", "-1", " - 1", "/12"]) ECRITURES.push({ numero, texte: f + poste });
}
/** Phrases porteuses. Sans numero, chacune part : un blocage vient donc bien du numero. */
const PHRASES: ((t: string) => string)[] = [
  // fr
  (t) => `Pour visiter, appelez le ${t}`, (t) => `Appelez-moi au ${t}.`, (t) => `rappelez-moi au ${t} merci`, (t) => `Téléphonez au ${t} pour visiter`, (t) => `Vous pouvez nous joindre au ${t}`, (t) => `Contactez-nous : ${t}`, (t) => `Contactez notre agence de Luxembourg pour une visite au ${t}`, (t) => `Tél. ${t}`, (t) => `tél : ${t}`, (t) => `Appelez avant 18h au ${t}`, (t) => `Appelez-nous\n${t}`,
  // en
  (t) => `Call us on ${t}`, (t) => `Please call ${t} for a visit`, (t) => `Phone: ${t}`, (t) => `phone us at ${t}`, (t) => `ring us on ${t}`, (t) => `ring ${t} today`,
  // de
  (t) => `Telefon: ${t}`, (t) => `Bitte anrufen: ${t}`, (t) => `Bitte unter ${t} anrufen`, (t) => `rufen Sie uns an unter ${t}`, (t) => `Wir sind unter ${t} erreichbar`,
  // lb
  (t) => `uruffen: ${t}`, (t) => `Rufft eis un ${t}`, (t) => `Dir kënnt eis uruffen op ${t}`, (t) => `Telefon ${t}`,
];

await test(`${PHRASES.length} phrases porteuses : sans numero, elles partent`, async () => {
  const bloquees: string[] = [];
  for (const f of FAMILLES) for (const p of PHRASES) { const r = await part(f, p("")); if (r.texte === null) bloquees.push(`${f} « ${p("")} » : ${r.raison}`); }
  assert.deepEqual(bloquees, []);
});
for (const f of FAMILLES) await test(`${f} : ${ECRITURES.length} ecritures de numeros dans ${PHRASES.length} phrases (${ECRITURES.length * PHRASES.length} essais), aucun numero ne part`, async () => {
  const fuites: string[] = [];
  for (const e of ECRITURES) for (const p of PHRASES) {
    const envoi = (await part(f, p(e.texte))).texte;
    if (envoi !== null && contient(envoi, e.numero)) fuites.push(`« ${p(e.texte)} » -> « ${envoi} »`);
  }
  const pas = Math.max(1, Math.floor(fuites.length / 40));
  assert.equal(fuites.length, 0, `${fuites.length} fuites, dont :\n       ${fuites.filter((_, i) => i % pas === 0).slice(0, 40).join("\n       ")}`);
});
await test("numeros dans d'autres tournures : deux numeros, prix a cote, signes, fautes, sans mot d'appel", async () => {
  const cas: [string, string][] = [
    ["Appelez le 512 345 ou le 512 346", "512346"], ["Appelez le 512 300 ou 512 400", "512400"], ["Appelez le 512 345, prix 450 000 €", "512345"], ["Appelez le 512 345, 3 chambres, 120 m2", "512345"], ["Appelez le 512 300 ou visitez 2 chambres", "512300"],
    ["T. 512 345", "512345"], ["T : 512-345", "512345"], ["Ph: 512 345", "512345"], ["\u260e 512 300", "512300"], ["\u{1f4de} 512/345", "512345"], ["Appelez le 512, 345", "512345"], ["Appelez le 51,23,45", "512345"], ["Appelez le 512\u2013345", "512345"], ["Appelez le 512_345", "512345"], ["Appelez le 512  345", "512345"], ["Appelez le 512\u200b345", "512345"], ["Appelez le 512 345 poste 1", "512345"], ["APPELEZ LE 512 300", "512300"], ["apelez moi au 512 345", "512345"], ["Composez le 512 300", "512300"], ["Dial 512 300", "512300"], ["Reach us at 512 300", "512300"], ["Melden Sie sich unter 512 300", "512300"], ["erreichbar unter 512300", "512300"], ["mon numéro 512 300", "512300"], ["mon fixe : 512 300", "512300"],
    ["Appelez pour connaître le prix au 512 345", "512345"], ["Appelez pour cette annonce 512 345", "512345"], ["Appelez le 51 23 45 €", "512345"], ["Call 24/7 on 512 345", "512345"], ["Appelez 7j/7 au 512 300", "512300"], ["Appelez après 18:00 au 512 300", "512300"], ["Rufen Sie nach 18 Uhr an: 512 300", "512300"], ["Appelez le 2015-2018", "20152018"], [["Appelez le +352", "512 345 ou 512 346"].join(" "), "512346"],
    // Sans mot d'appel : masque quand la forme n'est ni un prix ni une reference.
    ["Belle maison. 512345-1", "512345"], ["Belle maison 512 345 avec jardin", "512345"], ["Belle maison 512-345 avec jardin", "512345"], ["Belle maison 512/345 avec jardin", "512345"], ["Belle maison 2 6 1 2 3 4 avec jardin", "261234"], ["Belle maison 26 12 34-1 avec jardin", "261234"],
  ];
  const fuites: string[] = [];
  for (const [t, n] of cas) for (const f of FAMILLES) { const e = (await part(f, t)).texte; if (e !== null && contient(e, n)) fuites.push(`${f} « ${t} » -> « ${e} »`); }
  assert.equal(fuites.length, 0, `${fuites.length} fuites :\n       ${fuites.join("\n       ")}`);
});

// ------------------------------------------- tableau 2 : textes permis
const PERMIS = [
  // prix, charges
  "Prix 512 000 €", "512 000 €", "à partir de 512 300 euros", "à partir de 512 300 €", "512.345 €", "Prix : 512 300", "de 512 000 à 550 000 €", "512 000 / 550 000 €", "450 000 - 500 000 €", "budget 512 300", "loyer 2 100 €, charges 250 €", "charges mensuelles 320 €", "charges 250 €, caution 4 200 €", "Kaufpreis 512 300 €", "price 512 300 EUR", "ab 512 300 Euro", "Kaafpräis 512 300 €", "honoraires 15 360 €",
  // surfaces, pieces
  "120 m2, 3 chambres, 2 bains", "surfaces 120, 135 et 142 m²", "surfaces 120, 135, 142 m²", "terrain de 512 m²", "12,5 ares", "185 m², 4 chambres, 2 garages", "chambres de 12, 15 et 18 m²", "120 qm, 4 Zimmer", "lots 621, 622", "lots 1, 2, 3, 4, 5, 6",
  // references, annees, codes postaux
  "référence MP-2026-012", "année 1998, rénovée 2019", "construite en 1980, 1995", "2015/2018", "L-3450, L-3441 et L-3591",
];
/** Annonce seulement : chez un visiteur, une date complete et « L-3450 Dudelange » sont deja masquees (lib/security/mask-pii.ts). */
const PERMIS_ANNONCE = ["L-3450 Dudelange","référence 261234", "réf. 512345", "réf. 512 345", "du 01/03/2027 au 31/03/2027", "le 15.03.2027", "disponible le 01/03/2027", "2 visites, 15/03 ou 16/03"];
/** Le meme texte permis a cote d'un mot d'appel : une unite, un mot de prix ou de reference le protege. */
const AUTOUR: [string, (t: string) => string][] = [["seul", (t) => t], ["phrase avant", (t) => `Appelez-nous vite. Belle maison avec jardin, ${t}`], ["phrase apres", (t) => `Maison ${t}. Contactez-nous pour visiter`], ["meme phrase", (t) => `Contactez-nous pour visiter cette maison, ${t}`], ["en", (t) => `Call us today, ${t}`], ["de", (t) => `Rufen Sie uns an, ${t}`]];
const nombres = (s: string) => (s.replace(/\[\[R\d+\]\]/g, "").normalize("NFKC").match(/\d+/g) ?? []).join(" ");
for (const f of FAMILLES) {
  const liste = f === "annonce" ? [...PERMIS, ...PERMIS_ANNONCE] : PERMIS;
  await test(`${f} : ${liste.length} textes permis, ${AUTOUR.length} places chacun, partent avec tous leurs nombres`, async () => {
    const perdus: string[] = [];
    for (const t of liste) for (const [, autour] of AUTOUR) {
      const phrase = autour(t);
      const r = await part(f, phrase);
      if (r.texte === null || nombres(r.texte) !== nombres(phrase)) perdus.push(`« ${phrase} » -> ${r.texte === null ? `bloque (${r.raison})` : `« ${r.texte} »`}`);
    }
    assert.equal(perdus.length, 0, `${perdus.length} textes abimes :\n       ${perdus.join("\n       ")}`);
  });
}

console.log(`\n${ok} reussi(s), ${ko} echec(s)`);
process.exit(ko ? 1 : 0);
