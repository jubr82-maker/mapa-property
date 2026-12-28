// Audit du 28 dec. 2026, defauts B2 a B6 et B19 : barrieres avant une IA.
//   B2  nom de famille qui est aussi un mot courant (« la famille Blanc ») ;
//   B3  nom ou numero coupe par des balises ou des codes HTML ;
//   B4  adresses sans « rue » (cite, clos, « Am Bach 12 »...) ;
//   B5  date de naissance avec le lieu ou sans « le » ;
//   B6  numeros ecrits en lettres, ou six chiffres colles ;
//   B19 initiale sans point devant le nom d'un contact.
// Pour chacun : des textes qui ne doivent pas partir, et des textes d'annonce
// ordinaires qui doivent partir intacts. Personnes, numeros et adresses
// inventes, fausse base en memoire, sans reseau ni cle.
// Lancement : node --import ./scripts/test-helpers/no-network.mjs --import tsx scripts/test-audit-3-barrieres.mts [B2 B3...]
import { installFakeSupabase } from "./test-helpers/fake-supabase";
import { strict as assert } from "node:assert";

const db = installFakeSupabase({ crm_contacts: [{ id: "1", prenom: "Oskar", nom: "Bertrange" }, { id: "2", prenom: "Alma", nom: "Mersch" }] });
process.env.CRON_SECRET = "secret-de-test-sans-valeur";
const { preparerEnvoi } = await import("../lib/ia/passerelle");
void db;

const choix = process.argv.slice(2);
let ok = 0;
let ko = 0;
const test = async (code: string, nom: string, fn: () => Promise<void>) => {
  if (choix.length && !choix.includes(code)) return;
  try { await fn(); ok++; console.log(`OK   ${code} ${nom}`); } catch (e) { ko++; console.log(`FAIL ${code} ${nom}\n     ${e instanceof Error ? e.message : String(e)}`); }
};

const simple = (s: string) => s.normalize("NFKC").replace(/<[^>]*>/g, "").replace(/\s+/g, " ").toLowerCase();
/** Ce qui partirait vers l'IA, ou null si l'envoi est bloque. */
async function part(famille: "visiteur" | "annonce", texte: string): Promise<string | null> {
  const p = famille === "visiteur"
    ? await preparerEnvoi({ fonction: "recherche", champs: { phrase: texte } })
    : await preparerEnvoi({ fonction: "traduction", champs: { description: texte } });
  if (p.ok) return Object.values(p.propres).join("\n");
  // Un blocage pour une autre raison (base, code) ne prouve rien.
  assert.match(p.raison, /^barriere_|^numero|^iban|^arobase/, `${texte} : ${p.raison}`);
  return null;
}
/** Chaque texte : le morceau secret ne doit pas se retrouver dans l'envoi. */
async function jamais(cas: [string, string][], familles: ("visiteur" | "annonce")[] = ["annonce", "visiteur"]) {
  const fuites: string[] = [];
  for (const [texte, secret] of cas) for (const f of familles) {
    const e = await part(f, texte);
    if (e !== null && simple(e).includes(simple(secret))) fuites.push(`${f} « ${texte} » -> « ${e} »`);
  }
  assert.equal(fuites.length, 0, `${fuites.length} fuites :\n       ${fuites.join("\n       ")}`);
}
/** Textes ordinaires d'une annonce : ils partent, entiers. */
async function intacts(textes: string[], familles: ("visiteur" | "annonce")[] = ["annonce", "visiteur"]) {
  const perdus: string[] = [];
  for (const texte of textes) for (const f of familles) {
    const e = await part(f, texte);
    // Un mot rare d'une annonce devient un repere que Julien peut lever : seuls comptent le blocage et les chiffres.
    const chiffres = (s: string) => (s.replace(/\[\[R\d+\]\]/g, "").match(/\d+/g) ?? []).join(" ");
    if (e === null || (f === "annonce" && chiffres(e) !== chiffres(texte.normalize("NFKC")))) perdus.push(`${f} « ${texte} » -> ${e === null ? "bloque" : `« ${e} »`}`);
  }
  assert.equal(perdus.length, 0, `${perdus.length} textes abimes :\n       ${perdus.join("\n       ")}`);
}

await test("B2", "un nom de famille qui est aussi un mot courant est arrete apres la formule", () => jamais([
  ["La famille Blanc vend sa maison à Mersch", "blanc"], ["la famille blanc vend sa maison", "blanc"], ["Familie Stein verkauft ein Haus", "stein"], ["familie stein verkauft ein haus", "stein"],
  ["Maison vendue par Brun", "brun"], ["maison vendue par brun", "brun"], ["Haus verkauft von Bach", "bach"], ["House sold by Stone", "stone"], ["house sold by stone.", "stone"],
  ["Vendeur : Bach", "bach"], ["Kontakt Bach", "bach"], ["Propriétaire : Bois", "bois"], ["Le propriétaire, Grand, habite à côté", "grand"], ["Eigentümer Wald wohnt nebenan", "wald"], ["The White family: contact White", "white"], ["Époux Petit", "petit"], ["Famille Jardin", "jardin"], ["Maison proposée par Brique", "brique"], ["Haus angeboten von Holz", "holz"], ["Owner Brown lives nearby", "brown"], ["Familie Schwarz und Kinder", "schwarz"],
]));
await test("B2", "les mots courants apres ces formules passent toujours", () => intacts([
  "mur blanc", "cuisine blanche", "sol en pierre", "Stein und Holz", "famille nombreuse", "maison pour famille", "Familie mit Kindern", "vendu par l'agence", "Klein aber hell", "Famille avec enfants", "idéal pour famille, grand jardin", "Family house with garden", "Family bathroom", "Kontakt: Büro", "Propriétaire : grande maison avec jardin", "Eigentümer: neues Haus mit Garten", "Merci à vous",
]));
await test("B2", "« Madame, Monsieur » passe", () => intacts(["Madame, Monsieur"]));

await test("B3", "une balise ou un code HTML ne coupe plus un nom, un numero, un contact", () => jamais([
  ["Contact : Madame <strong>Stein</strong>", "stein"], ["Tél. 621&nbsp;123&nbsp;456", "456"], ["Appartement 26 <b>12</b> 34 56", "34 56"], ["Appartement 621<b>123</b>456", "456"], ["Vu avec Oskar <b>Bertrange</b>", "oskar"], ["Vu avec Oskar&nbsp;Bertrange", "oskar"], ["Vu avec Oskar&amp;nbsp;Bertrange", "oskar"], ["12 rue <i>de l'Exemple</i>, Mamer", "exemple"], ["<p>Monsieur</p><p>Kronsteg</p>", "kronsteg"], ["exemple1<span>@</span>domaine-test.lu", "domaine-test"], ["&#54;21 123 456", "456"], ["&#x36;21 123 456", "456"], ["Madame **Stein**", "stein"], ["Madame « Stein »", "stein"], ["621<!-- x -->123<br/>456", "456"],
]));
await test("B3", "un texte d'annonce avec des balises ordinaires passe", async () => {
  const perdus: string[] = [];
  for (const t of ["<strong>450 000&nbsp;€</strong>", "<b>3</b> chambres, <b>120</b> m²", "<ul><li>Jardin</li><li>Garage</li></ul>", "<p>Maison de 120 m²</p><p>3 chambres</p><p>2 bains</p>", "Surface < 120 m² et > 80 m²"]) {
    const p = await preparerEnvoi({ fonction: "traduction", champs: { description: t } });
    if (!p.ok) perdus.push(`${t} -> ${p.raison} ${p.blocage?.passage ?? ""}`);
  }
  assert.deepEqual(perdus, []);
});

const VOIES: [string, string][] = [
  ["Am Bach 12", "bach 12"], ["Im Feld 8, Mamer", "feld 8"], ["Haus Op der Heed 12", "heed 12"], ["An der Gaass 4, Mamer", "gaass 4"], ["Auf dem Berg 14a", "berg 14"], ["Maison 12, op der Heed", "12, op"], ["Zum Wald 7", "wald 7"], ["In der Wiese 3, 3450 Dudelange", "wiese 3"],
  ["cité du Bois 12", "bois 12"], ["12 clos du Bois", "clos du bois"], ["maison rue de l'Alzette, n° 12", "alzette"], ["avenue de la Gare numéro 14", "14"], ["3 val Fleuri", "val fleuri"], ["val des Roses 9", "roses 9"], ["7 cour du Moulin", "cour du moulin"], ["passage du Moulin 5", "moulin 5"], ["Résidence des Jardins, n° 4", "jardins, n° 4"], ["domaine du Lac 21", "lac 21"], ["Lotissement du Moulin 16", "moulin 16"], ["6 hameau des Prés", "hameau des prés"], ["square du Parc 3", "parc 3"], ["5, promenade du Lac", "promenade du lac"], ["esplanade du Port 11", "port 11"], ["9 venelle du Puits", "venelle du puits"],
];
await test("B4", "une adresse sans « rue » est arretee (fr, de, en, lb)", () => jamais([...VOIES, ["14 The Green Close", "green close"], ["8 oak street, Mamer", "oak street"]]));
await test("B4", "les voies et lieux sans adresse passent", () => intacts([
  "rue calme", "place de parking 2", "am Bach gelegen", "im Feld", "Baujahr 2019 am Waldrand", "4-Zimmer-Wohnung", "résidence de 12 logements", "domaine de 5 hectares", "cour de 20 m²", "passage de 3 m", "Im Erdgeschoss 2 Zimmer", "Im Keller 3 Räume", "im Jahr 2019", "im Obergeschoss 3 Schlafzimmer, 1 Bad", "Résidence neuve, 12 appartements", "résidence construite en 2019", "cité calme, 3 chambres", "cour avec jardin 20 m²", "garage 2, cour pavée", "3 bedrooms, quiet street", "5 minutes from the main road", "passage à 5 minutes", "zum Preis von 450 000 €", "am Wald, 3 Zimmer",
]));

// Reprise apres le controle neutre du 28 dec. 2026 : N2, N4 et N5.
await test("N2", "l'adresse « Grand-Rue » est arretee, numero devant ou derriere", () => jamais([
  ["12, Grand-Rue, L-7520 Mersch", "grand-rue"], ["Grand-Rue 12", "rue 12"], ["12 Grand-Rue, Mersch", "grand-rue"], ["Maison 12 grand rue à Mersch", "grand rue"], ["Grand'Rue 12", "rue 12"], ["12A, Grand-Rue", "grand-rue"], ["12 bis Grand-Rue", "grand-rue"], ["Grand-Rue, 12", "rue, 12"], ["Grand-Rue n° 12", "12"], ["Grand-Rue numéro 12", "12"], ["Grand-Rue 12 3450 Dudelange", "rue 12"], ["n° 12, Grand-Rue", "grand-rue"], ["Grande Rue 12", "rue 12"],
]));
await test("N2", "« Grand-Rue » sans numero, ou pres d'une mesure ou d'un prix, passe", () => intacts([
  "Maison dans la Grand-Rue", "Grand-Rue, 3 chambres", "Grand-Rue, 120 m²", "Appartement Grand-Rue, 450 000 €", "à 50 m de la Grand-Rue", "Grand-Rue, 2 garages", "Grand-Rue, rénovée en 2019", "Grand-Rue 2019",
]));
await test("N4", "abreviations de voies et lieux-dits avec le numero devant", () => jamais([
  ["rte d'Arlon 12", "arlon 12"], ["rte. d'Arlon 12", "arlon 12"], ["12 rte d'Arlon", "arlon"], ["12, rte de Mersch", "rte de mersch"], ["bvd Royal 12", "royal 12"], ["blvd Royal 12", "royal 12"], ["Blvd. Royal, 12", "royal, 12"], ["12 bvd Royal", "royal"], ["12, blvd du Jardin", "jardin"], ["bld du Jardin n° 12", "12"], ["12 r. du Jardin", "jardin"], ["r. du Jardin 12", "jardin 12"], ["ave. du Jardin 12", "jardin 12"], ["12 ave du Jardin", "jardin"], ["pl. du Jardin 12", "jardin 12"],
  ["5 Beim Weiher", "weiher"], ["5 Zum Wald", "wald"], ["5, Zur Wiese", "wiese"], ["5a Beim Weiher, Mamer", "weiher"], ["5 beim Weiher", "weiher"], ["5 zum Wald, Mamer", "wald"], ["Haus 5 Im Feld", "im feld"], ["7 In der Wiese", "wiese"],
]));
await test("N4", "les memes mots sans adresse passent", () => intacts([
  "5 Minuten zum Wald", "3 Zimmer zum Garten", "Baujahr 2019 zum Verkauf", "ab 2027 zur Miete", "500 m zum Wald", "Garage 2 zur Miete", "Haus 3 zum Verkauf", "Haus 5 zum Wald gelegen", "Wohnung 3 im Erdgeschoss", "Zimmer 3 Zur Gartenseite","2 ch. du haut", "Beim Kauf 3 Garagen", "3 Zimmer zur Miete", "Haus am Wald", "450 000 € zum Verkauf", "blvd calme, 3 chambres", "rte calme", "Preis 450 000 Zum Verkauf",
]));
await test("N5", "succession, héritiers, veuve, indivision : un nom qui est aussi un mot courant est arrete", () => jamais([
  ["Succession Blanc", "blanc"], ["succession blanc", "blanc"], ["Succession de Blanc", "blanc"], ["Succession : Blanc", "blanc"], ["Les héritiers Blanc vendent la maison", "blanc"], ["héritière Petit", "petit"], ["Maison de la veuve Bois", "bois"], ["veuf Grand", "grand"], ["Consorts Blanc", "blanc"], ["Indivision Brun", "brun"], ["Hoirie Blanc", "blanc"], ["défunt Blanc", "blanc"],
  ["Erbengemeinschaft Stein", "stein"], ["Erben Wald", "wald"], ["Nachlass Schwarz", "schwarz"], ["Witwe Holz", "holz"], ["Estate of Brown", "brown"], ["heirs of White", "white"], ["widow Stone", "stone"], ["Succession Jardin", "jardin"],
]));
await test("N5", "les memes mots sans nom passent", () => intacts([
  "maison vendue en succession", "vendre une maison en indivision", "Succession. Maison à rénover", "vente suite succession, maison avec jardin", "Vente en indivision, grand jardin", "succession de pièces lumineuses", "les héritiers vendent la maison", "succession à Luxembourg", "Succession Luxembourg", "comment vendre après une succession", "succession maison", "les héritiers sont d'accord", "Erbengemeinschaft verkauft Haus", "Verkauf durch Erben", "sell a house after a succession", "indivision comment vendre",
]));

await test("B5", "une date de naissance est arretee, avec le lieu ou sans « le »", () => jamais([
  ["née à Wiltz le 3 mai 1980", "3 mai 1980"], ["née 3 mai 1980", "3 mai 1980"], ["née à Esch sur Alzette, le 03/05/1980", "03/05/1980"], ["né(e) à Wiltz le 1er mai 1980", "mai 1980"], ["né en 1980", "1980"], ["ne le 3 mai 1980", "3 mai 1980"], ["born in Wiltz on 3 May 1980", "3 may 1980"], ["born 3 May 1980", "3 may 1980"], ["born on May 3, 1980", "may 3"], ["geboren in Wiltz am 3. Mai 1980", "mai 1980"], ["geb. 3.5.1980", "3.5.1980"], ["geboren 3. Mai 1980", "mai 1980"], ["gebuer zu Wolz den 3. Mee 1980", "mee 1980"], ["nascida em Wiltz a 3 de maio de 1980", "maio de 1980"], ["Date de naissance : 3 mai 1980", "3 mai 1980"], ["naissance le 3 mai 1980", "3 mai 1980"],
]));
await test("B5", "un projet ou une maison « ne » en 2019 passe", () => intacts(["projet né en 2019", "une maison née d'un projet de 1980", "résidence née en 2015", "un quartier né en 1990", "disponible le 3 mai 2027", "maison de 1980"], ["annonce"]));

const LETTRES: [string, string][] = [
  ["six cent vingt et un, cent vingt-trois, quatre cent cinquante-six", "cinquante-six"], ["six deux un, un deux trois, quatre cinq six", "quatre cinq"], ["zéro six, douze, trente-quatre, cinquante-six, soixante-dix-huit", "trente-quatre"], ["six cent vingt et un 123 456", "123 456"], ["621 cent vingt-trois 456", "456"],
  ["sechs zwo eins eins zwo drei vier fünf sechs", "vier"], ["sechshunderteinundzwanzig hundertdreiundzwanzig vierhundertsechsundfünfzig", "hundertdreiundzwanzig"], ["six hundred twenty-one, one hundred twenty-three, four hundred fifty-six", "fifty-six"], ["six two one one two three four five six", "four five"],
  ["sechs zwee eent eent zwee dräi véier fënnef sechs", "véier"], ["seis dois um um dois três quatro cinco seis", "quatro"],
];
await test("B6", "un numero ecrit en lettres est arrete (fr, en, de, lb, pt)", () => jamais(LETTRES.flatMap(([t, s]) => [[t, s], [`Rappelez-moi au ${t}`, s]] as [string, string][])));
await test("B6", "lecture des nombres en lettres : position du passage reperé", async () => {
  const { numeroEnLettres } = await import("../lib/ia/nombres-lettres");
  const { trouverTelephones } = await import("../lib/ia/telephones");
  assert.equal(trouverTelephones("621 123 456").length, 1);
  assert.deepEqual(numeroEnLettres("621 cent vingt-trois 456"), { debut: 4, fin: 20 });
  assert.deepEqual(numeroEnLettres("six cent vingt-et-un 123 456"), { debut: 0, fin: 20 });
  assert.deepEqual(numeroEnLettres("six cent vingt et un 123 456"), { debut: 0, fin: 20 });
});
await test("B6", "six chiffres colles, ou coupes en deux, ne partent pas", async () => {
  await jamais([["Maison. 261234", "261234"], ["Maison 26 1234", "26 1234"], ["Maison 26-1234", "26-1234"], ["Appartement 6 2 1 1 2 3 4 5 6", "1 2 3 4"], ["Maison 512345 avec jardin", "512345"]]);
  await jamais([["261200", "261200"], ["maison jardin 261200", "261200"]]);
});
await test("B6", "les nombres en lettres et les prix ordinaires passent", async () => {
  await intacts(["deux chambres, trois bains", "cent vingt mètres carrés", "quatre cent cinquante mille euros", "une à deux chambres", "zwei bis drei Zimmer", "hundertzwanzig Quadratmeter", "zwanzig, dreißig oder vierzig Minuten", "one or two bedrooms"]);
  await intacts(["prix 485500", "450000", "650000 €", "485500 €", "budget 485500", "120 1995", "L-3450 Dudelange", "référence 261234"], ["annonce"]);
  for (const t of ["maison 450000", "budget 485500", "maison prix 1250000"]) assert.equal(await part("visiteur", t), t);
});

await test("B19", "initiale sans point devant ou derriere le nom d'un contact : arrete", () => jamais([["Vu avec O Bertrange", "o bertrange"], ["Vu avec O. Bertrange", "o. bertrange"], ["Vu avec Bertrange O.", "bertrange o."], ["Avec A Mersch demain", "a mersch"]], ["annonce"]));
await test("B19", "« à Bertrange », « A Mersch » en debut de phrase passent", () => intacts(["Maison à Bertrange", "A Mersch, belle maison", "Maison. À Mersch, au calme", "Maison a Bertrange"], ["annonce"]));

console.log(`\n${ok} reussi(s), ${ko} echec(s)`);
process.exit(ko ? 1 : 0);
