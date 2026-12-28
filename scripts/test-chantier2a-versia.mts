// Chantier 2A (dec. 2026) : versIA(), aucun champ personnel vers une IA.
// Donnees de test fictives ; les appels a Claude sont interceptes (aucun
// reseau) et leur contenu est fouille.
// Lancement : node --import tsx scripts/test-chantier2a-versia.mts
import { strict as assert } from "node:assert";
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { texteAnnonceVersIA, champsAnnonceVersIA, listeVersIA, retirerValeursChiffrees, texteVersIA, versIA } from "../lib/conformite/versia";
import { preparerContact, sceller } from "../lib/conformite/chiffrement";
import { maskPii } from "../lib/security/mask-pii";
import { askClaude } from "../lib/elena/claude-answer";
import { claudeSearchFallback } from "../lib/search/claude-fallback";
import { translateFields } from "../lib/claude/translate-fields";
import { champsTraduction, translateListing } from "../lib/claude/translate-listing";
import { preparerEnvoi } from "../lib/ia/passerelle";
import { signerAccord } from "../lib/ia/accord";
// Serie 2 (26 dec. 2026) : une annonce ne part qu'avec l'accord de Julien pour ce texte precis.
process.env.CRON_SECRET ??= "secret-de-test-sans-valeur";
const accordTraduction = async (champs: Record<string, string>) => {
  const p = await preparerEnvoi({ fonction: "traduction", champs });
  return p.ok ? signerAccord(p.empreinte) : null;
};
import { claudeRequestBody } from "../lib/claude/client";
import { installFakeSupabase } from "./test-helpers/fake-supabase";
// Base joignable et vide : sans base, la passerelle refuse tout (audit B8).
installFakeSupabase();

let ok = 0;
let ko = 0;
const test = async (name: string, fn: () => void | Promise<void>) => {
  try {
    await fn();
    ok++;
    console.log(`OK   ${name}`);
  } catch (e) {
    ko++;
    console.log(`FAIL ${name}\n     ${e instanceof Error ? e.message : String(e)}`);
  }
};

const key = randomBytes(32);
// Donnees fictives de test.
const PERSONNE = {
  nom: "Exemplaire",
  prenom: "Clientine",
  telephone: "+352 621 000 011",
  email: "exemple134@domaine-test.lu",
  adresse: "12 rue de la Gare, L-1611 Luxembourg",
  date_naissance: "1980-04-12",
  lieu_naissance: "Esch-sur-Alzette",
  nationalite: "luxembourgeoise",
  piece_numero: "XK7781234",
};
// Numero cherche dans ce qui part : tire de la personne, avec et sans espaces
// (avant le 28 dec. 2026, un autre numero etait cherche : jamais trouve).
const LOCAL = PERSONNE.telephone.replace("+352 ", "");
const NUMERO = [LOCAL, LOCAL.replaceAll(" ", "")];
const INTERDITS = [PERSONNE.nom, PERSONNE.prenom, ...NUMERO,PERSONNE.email, "rue de la Gare", "L-1611", PERSONNE.date_naissance, PERSONNE.lieu_naissance, "luxembourgeoise", PERSONNE.piece_numero];

function aucunInterdit(texte: string, ou: string) {
  for (const x of INTERDITS) assert.ok(!texte.toLowerCase().includes(x.toLowerCase()), `${ou} contient « ${x} »`);
  assert.ok(!/\bf1:[A-Za-z0-9_-]{8,}/.test(texte), `${ou} contient une valeur chiffree`);
}

const contactClair = { id: "0c1d", reference: "C-2026-0001", type_contact: "personne_physique", langue: "fr", source: "site_internet", ...PERSONNE };
const contactChiffre = { reference: "C-2026-0001", type_contact: "personne_physique", ...preparerContact({ ...PERSONNE, piece_numero: undefined }, { key }) };
const dossier = {
  reference: "KYC-2026-0001",
  partie_reference: "C-2026-0001",
  piece_numero: PERSONNE.piece_numero,
  piece_expiration: "2031-01-01",
  justification_risque: `Client ${PERSONNE.prenom} ${PERSONNE.nom} connu`,
  niveau_risque: "eleve",
  signal_ppe: true,
  signal_paiement_tiers: true,
  ppe_reponse_detail: "ministre",
  decision: "accepter",
};

await test("versIA contact (en clair) : seulement reference, type, langue, source", () => {
  const v = versIA("contact", contactClair);
  assert.deepEqual(Object.keys(v).sort(), ["langue", "reference", "source", "type_contact"]);
  aucunInterdit(JSON.stringify(v), "contact");
});

await test("versIA contact (chiffre) : aucune valeur chiffree ni empreinte ne sort", () => {
  const v = versIA("contact", contactChiffre);
  const s = JSON.stringify(v);
  aucunInterdit(s, "contact chiffre");
  assert.ok(!s.includes("h1:"));
});

await test("versIA dossier : references, etats, risque ; ni numero de piece ni justification", () => {
  const v = versIA("dossier", dossier);
  aucunInterdit(JSON.stringify(v), "dossier");
  assert.equal(v.reference, "KYC-2026-0001");
  assert.equal(v.signaux_oui, 2);
  assert.ok(!("piece_numero" in v) && !("piece_expiration" in v) && !("justification_risque" in v) && !("ppe_reponse_detail" in v));
});

await test("versIA affaire et partie : references seulement, notaire retire", () => {
  const a = versIA("affaire", { reference: "A-2026-0003", type_affaire: "vente", prix: 850000, notaire: "Maître Fictif", bien_reference: "B-2026-0012", client: PERSONNE.nom });
  assert.deepEqual(a, { reference: "A-2026-0003", type_affaire: "vente", prix: 850000, bien_reference: "B-2026-0012" });
  const p = versIA("partie", { role: "acquereur", contact_reference: "C-2026-0001", nom: PERSONNE.nom, email: PERSONNE.email });
  assert.deepEqual(p, { role: "acquereur", contact_reference: "C-2026-0001" });
});

await test("versIA : une reference mal formee (nom glisse dedans) ne sort pas", () => {
  const v = versIA("contact", { reference: `${PERSONNE.nom} Clientine` });
  assert.equal(v.reference, null);
});

await test("versIA bien : champs publics identiques, proprietaire et adresse exacte retires", () => {
  const bien = { id: "p1", title: "Maison 4 chambres", type: "house", transaction: "sale", place: "Dudelange, LU", price: "950 000 €", surface: 180, bedrooms: 4, href: "/fr/biens/maison", owner_name: PERSONNE.nom, city_real: "12 rue de la Gare", proprietaire_telephone: PERSONNE.telephone };
  const v = versIA("bien", bien);
  assert.deepEqual(v, { id: "p1", title: "Maison 4 chambres", type: "house", transaction: "sale", place: "Dudelange, LU", price: "950 000 €", surface: 180, bedrooms: 4, href: "/fr/biens/maison" });
});

await test("texteVersIA : valeurs connues du CRM -> reference, puis masquage", () => {
  const texte = `Bonjour, ici ${PERSONNE.prenom} ${PERSONNE.nom}, tel ${PERSONNE.telephone}, mail ${PERSONNE.email}, j'habite ${PERSONNE.adresse}. Ma carte : ${PERSONNE.piece_numero}, nee le ${PERSONNE.date_naissance} a ${PERSONNE.lieu_naissance}, nationalite luxembourgeoise.`;
  const connues = [
    { valeur: `${PERSONNE.prenom} ${PERSONNE.nom}`, reference: "C-2026-0001" },
    { valeur: PERSONNE.nom, reference: "C-2026-0001" },
    { valeur: PERSONNE.prenom, reference: "C-2026-0001" },
    { valeur: PERSONNE.piece_numero, reference: "KYC-2026-0001" },
    { valeur: PERSONNE.date_naissance, reference: "C-2026-0001" },
    { valeur: PERSONNE.lieu_naissance, reference: "C-2026-0001" },
    { valeur: "luxembourgeoise", reference: "C-2026-0001" },
  ];
  const s = texteVersIA(texte, connues);
  aucunInterdit(s, "texte");
  assert.ok(s.includes("C-2026-0001") && s.includes("KYC-2026-0001"));
});

await test("texteVersIA sans valeur connue = maskPii (comportement d'Elena inchange)", () => {
  for (const t of ["Je cherche une maison a Dudelange pour 750 000 €", "Mon numero +352 621 000 011", "my name is John Smith", "Hauptstraße 12, L-3450 Dudelange"]) {
    assert.equal(texteVersIA(t), maskPii(t));
  }
});

await test("derniere barriere : valeurs chiffrees retirees de tout appel, texte normal inchange", () => {
  const enc = sceller("crm_contacts", { nom: PERSONNE.nom }, { key }).nom as string;
  const body = claudeRequestBody({ model: "claude-haiku-5-5" as never, system: `sys ${enc}`, messages: [{ role: "user", content: `valeur ${enc}` }], maxTokens: 10 });
  const s = JSON.stringify(body);
  assert.ok(!s.includes(enc) && s.includes("[chiffré]"));
  assert.equal(retirerValeursChiffrees("Maison a Dudelange, 4 chambres"), "Maison a Dudelange, 4 chambres");
});

await test("champsAnnonceVersIA : cles d'annonce gardees telles quelles, cles de personne retirees", () => {
  const v = champsAnnonceVersIA({ title: "Maison 12 rue X", description: "Belle maison", hl_0: "Jardin", client_nom: PERSONNE.nom, owner_email: PERSONNE.email });
  assert.deepEqual(v, { title: "Maison 12 rue X", description: "Belle maison", hl_0: "Jardin" });
});

// Appels interceptes : le corps envoye a Claude est fouille.
const envoyes: string[] = [];
const fetcher = async (_url: string, init: RequestInit) => {
  envoyes.push(String(init.body));
  return new Response(JSON.stringify({ content: [{ type: "text", text: '{"found": false}' }], usage: { input_tokens: 1, output_tokens: 1 } }), { status: 200 });
};

await test("Elena : question et historique du visiteur sans donnee personnelle", async () => {
  envoyes.length = 0;
  await askClaude(
    `Je suis ${PERSONNE.prenom} ${PERSONNE.nom}, appelez-moi au ${PERSONNE.telephone} ou ${PERSONNE.email}`,
    [{ role: "user", content: `my name is ${PERSONNE.prenom} ${PERSONNE.nom}, I live at ${PERSONNE.adresse}` }, { role: "assistant", content: "Bonjour" }],
    "fr",
    { entries: [], faqs: [], properties: [{ id: "p1", title: "Maison", type: "house", transaction: "sale", place: "Dudelange", price: "950 000 €", surface: 180, bedrooms: 4, href: "/fr/biens/maison" }] },
    { apiKey: "test", fetcher },
  );
  // Serie 4 (26/12) : test depasse. Avant : 1 corps envoye, donnees masquees.
  // Maintenant les barrieres bloquent cette question : 0 corps. Au moins
  // aussi strict. Une question sans donnee part avec les biens publics.
  assert.equal(envoyes.length, 0, "question avec nom, telephone, e-mail : rien ne part");
  await askClaude("Je cherche une maison a Dudelange", [], "fr", { entries: [], faqs: [], properties: [{ id: "p1", title: "Maison", type: "house", transaction: "sale", place: "Dudelange", price: "950 000 €", surface: 180, bedrooms: 4, href: "/fr/biens/maison" }] }, { apiKey: "test", fetcher });
  assert.equal(envoyes.length, 1);
  const body = JSON.parse(envoyes[0]) as { messages: { content: string }[] };
  for (const x of [PERSONNE.telephone, ...NUMERO, PERSONNE.email, "rue de la Gare", PERSONNE.nom]) {
    assert.ok(!body.messages.map((m) => m.content).join(" ").includes(x), `Elena envoie « ${x} »`);
  }
  assert.ok(envoyes[0].includes("Maison") && envoyes[0].includes("950 000"), "biens publics toujours envoyes");
});

// Serie 4 (26/12) : test depasse. Avant : la phrase partait masquee.
// Maintenant : bloquee, aucun corps (au moins aussi strict).
await test("recherche intelligente : phrase masquee", async () => {
  envoyes.length = 0;
  await claudeSearchFallback(`maison 4 chambres, contact ${PERSONNE.email} ${PERSONNE.telephone}`, undefined, { apiKey: "test", fetcher });
  assert.equal(envoyes.length, 0, "e-mail et telephone : rien ne part");
  await claudeSearchFallback("maison 4 chambres a Dudelange", undefined, { apiKey: "test", fetcher });
  assert.equal(envoyes.length, 1);
  aucunInterdit(envoyes[0], "recherche");
});

await test("traductions : une cle de personne glissee dans les champs ne part pas", async () => {
  envoyes.length = 0;
  // L'accord porte sur ce qui part vraiment : le titre seul, les cles de personne sont ecartees avant.
  await translateFields({ title: "Maison", client_nom: PERSONNE.nom, contact_email: PERSONNE.email }, "en", { apiKey: "test", fetcher, accord: await accordTraduction({ title: "Maison" }) });
  assert.equal(envoyes.length, 1);
  assert.ok(!envoyes[0].includes(PERSONNE.nom) && !envoyes[0].includes(PERSONNE.email));
  envoyes.length = 0;
  const src = { title: "Maison", description: "<p>Belle maison</p>", short: "Belle" };
  await translateListing(src, { apiKey: "test", fetcher, accord: await accordTraduction(champsTraduction(src)) });
  assert.ok(envoyes.length >= 1);
  assert.ok(envoyes.every((e) => e.includes("Belle maison")));
});

await test("listeVersIA : chaque objet passe par la liste blanche", () => {
  const l = listeVersIA("contact", [contactClair, contactClair]);
  assert.equal(l.length, 2);
  aucunInterdit(JSON.stringify(l), "liste");
});

await test("import d'annonce : e-mail et telephone masques ; adresse, commune, date et prix gardes", () => {
  const t = "Superbe maison a vendre, 12 rue de la Gare, 3450 Dudelange. Prix : 1 250 000 €. 185 m2. Disponible le 01/03/2027. Contact agence +352 621 000 011, 691.000.014 ou exemple135@domaine-test.lu.";
  const o = texteAnnonceVersIA(t);
  for (const garde of ["12 rue de la Gare, 3450 Dudelange", "1 250 000 €", "01/03/2027", "185 m2"]) assert.ok(o.includes(garde), garde);
  for (const parti of ["621 000 011", "691.000.014", "exemple135@domaine-test.lu"]) {
    assert.ok(t.includes(parti), `${parti} : dans l'annonce de depart`);
    assert.ok(!o.includes(parti), parti);
  }
  const src = readFileSync("app/admin/properties/import-actions.ts", "utf8");
  // 25 dec. 2026 : l'import passe par lib/ia/passerelle.ts, qui retire AUSSI l'adresse exacte.
  assert.ok(/champs: \{ texte_annonce: pasted\.text \}/.test(src) && !/texteAnnonceVersIA/.test(src));
});

console.log(`\n${ok} reussi(s), ${ko} echec(s)`);
process.exit(ko ? 1 : 0);
