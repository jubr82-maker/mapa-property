// Chantier « e-mails clients, liste des contacts et croisements » (16 dec.
// 2026). Sans reseau, sans SMTP : donnees visiblement inventees, fausse base
// en memoire (test-helpers/fake-supabase.ts). Aucun fichier reel n'est lu.
// Lancement : env -i PATH="$PATH" HOME="$HOME" TMPDIR="$TMPDIR" TESTS_SANS_RESEAU=1 node --import tsx scripts/test-emails-crm.mts
import { strict as assert } from "node:assert";
import { randomBytes } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

process.env.FIELD_ENCRYPTION_KEY ??= randomBytes(32).toString("base64");
for (const k of ["SMTP_HOST", "SMTP_PORT", "SMTP_USER", "SMTP_PASSWORD", "NEXT_PUBLIC_SITE_URL"]) delete process.env[k];

const racine = join(import.meta.dirname, "..");
const lire = (p: string) => readFileSync(join(racine, p), "utf8");
let reussis = 0;
let echecs = 0;
export const test = async (nom: string, fn: () => void | Promise<void>) => {
  try {
    await fn();
    reussis++;
    console.log(`OK   ${nom}`);
  } catch (e) {
    echecs++;
    console.log(`FAIL ${nom}\n     ${e instanceof Error ? e.message : String(e)}`);
  }
};

const M = await import("../lib/email/modeles-clients");
const P = await import("../lib/email/publipostage");
const Lay = await import("../lib/email/layout");
const { remplirNumerosLegaux } = await import("../lib/legal/ligne-legale");
const LANGUES = M.LANGUES_EMAIL;
const JSON_VALIDE = JSON.parse(lire("lib/email/modeles-emails.json"));

const DONNEES = (l: (typeof LANGUES)[number]): import("../lib/email/publipostage").DonneesContact => ({
  civilite: "madame", nom: "Exemple 1", prenom: "Client", saluerPrenom: false, langue: l,
  recherche: { type: "maison", commune: "Steinfort" }, vend: { type: "appartement", commune: "Mamer" },
  demande: { type: "maison", commune: "Steinfort", reference: "B-2026-0001" },
  affaire: { type: "vente", role: "vendeur", typeBien: "appartement", commune: "Dudelange" }, communeAdresse: "Strassen", document: "document exemple",
});
const LIENS = { oui: "https://mapaproperty.lu/fr/garder-contact/oui/JETON-EXEMPLE-OUI", non: "https://mapaproperty.lu/fr/garder-contact/non/JETON-EXEMPLE-NON" };
const BIENS = [{ titre: "Maison exemple 1", prix: "900 000 €", lien: "https://mapaproperty.lu/fr/biens/maison-exemple-1", photo: "https://mapaproperty.lu/exemple.jpg" }];

// ---------------------------------------------------------------------------
// Phase A : modele unique des e-mails clients
// ---------------------------------------------------------------------------

// 21 depuis janv. 2027 : quatre reponses proposees par les cartes du Briefing.
await test("textes valides : 21 modeles, 4 langues, objet et paragraphes complets, lus tels quels", () => {
  assert.equal(M.MODELES_EMAIL.length, 21);
  assert.deepEqual([...LANGUES], ["fr", "en", "de", "lb"]);
  assert.deepEqual(M.TEXTES_EMAIL, JSON_VALIDE, "aucun texte reecrit : le JSON valide est la source");
  for (const m of M.TEXTES_EMAIL.modeles) for (const l of LANGUES) {
    // 24 dec. 2026 : Joyeux Noel remplace en fr, en, de seulement (le luxembourgeois garde son texte) : nombre de paragraphes libre.
    assert.ok(m.objet[l] && m.paragraphes[l].length > 0 && (m.remplace_le || m.paragraphes[l].length === m.paragraphes.fr.length), `${m.id} ${l}`);
  }
  assert.deepEqual(M.GROUPES_EMAIL, ["Reprendre contact", "Propriétaires", "Clients", "Fêtes et saisons"]);
  // Ligne legale : texte valide a marqueurs {LBR} {TVA}, numeros de lib/legal (16 dec. 2026).
  for (const l of LANGUES) assert.equal(Lay.mentionsGrises(l)[1], remplirNumerosLegaux(JSON_VALIDE.mentions_grises[l].legal), l);
});

await test("passages entre crochets : meme nombre dans les 4 langues, chacun relie a un genre", () => {
  for (const m of M.TEXTES_EMAIL.modeles) {
    // Champs libres ([prénom], [commune du bien], 24 dec. 2026) : remplis par leur nom, hors decompte.
    const n = LANGUES.map((l) => [m.objet[l], ...m.paragraphes[l]].flatMap(M.champsDe).filter((c) => !M.estChampLibre(c)).length);
    assert.equal(new Set(n).size, 1, m.id);
    assert.equal(n[0], (P.GENRES_PAR_MODELE[m.id] ?? []).length, m.id);
    for (const l of LANGUES) for (const p of [m.objet[l], ...m.paragraphes[l]].flatMap(M.champsDe).filter((c) => !M.estChampLibre(c))) assert.ok(P.passagesValides(m.id, l).has(p), `${m.id} ${l} ${p}`);
  }
});

await test("salutation : formelle (civilite + nom), par le prenom si la case est cochee, « Bonjour, » sans civilite", () => {
  const c = { civilite: "madame" as const, nom: "Exemple", prenom: "Client", saluerPrenom: false };
  assert.deepEqual(LANGUES.map((l) => P.salutation(l, c)), ["Bonjour Madame Exemple,", "Hello Mrs Exemple,", "Guten Tag Frau Exemple,", "Moien Madame Exemple,"]);
  assert.deepEqual(LANGUES.map((l) => P.salutation(l, { ...c, civilite: "monsieur" })), ["Bonjour Monsieur Exemple,", "Hello Mr Exemple,", "Guten Tag Herr Exemple,", "Moien Monsieur Exemple,"]);
  assert.deepEqual(LANGUES.map((l) => P.salutation(l, { ...c, saluerPrenom: true })), ["Bonjour Client,", "Hello Client,", "Hallo Client,", "Moien Client,"]);
  assert.deepEqual(LANGUES.map((l) => P.salutation(l, { ...c, civilite: null })), ["Bonjour,", "Hello,", "Guten Tag,", "Moien,"], "jamais de civilite devinee");
  assert.equal(P.salutation("fr", { ...c, saluerPrenom: true, prenom: null }), "Bonjour Madame Exemple,", "case cochee sans prenom : formelle");
  assert.equal(P.salutation("fr", { ...c, typeContact: "societe" }), "Bonjour,", "societe : sans civilite");
});

const ORDRE = (l: (typeof LANGUES)[number]) => [JSON_VALIDE.disponibilite[l].slice(0, 30)];

await test("21 modeles x 4 langues : HTML et texte, ordre exact, aucun crochet, aucune adresse vide, images avec dimensions", () => {
  for (const m of M.TEXTES_EMAIL.modeles) for (const l of LANGUES) {
    const ctx = `${m.id} ${l}`;
    const r = P.composerEmail(m.id, l, { objet: m.objet[l], paragraphes: m.paragraphes[l] }, DONNEES(l), LIENS, { biens: BIENS });
    assert.ok(r.ok, `${ctx} ${!r.ok ? r.raison : ""}`);
    if (!r.ok) continue;
    const { html, text, objet } = r.email;
    assert.ok(!/[[\]]/.test(objet + text.replace(/https?:\S+/g, "")), `${ctx} crochet restant`);
    // Ordre : salutation, paragraphes sauf le dernier, disponibilite, dernier, question, choix, formule, signature, bandeau, mentions.
    const paras = m.paragraphes[l];
    const dernier = paras[paras.length - 1].replace(/\[[^\]]+\]/g, "").slice(0, 25);
    const pos = (s: string) => text.indexOf(s);
    // Salutation ecrite dans le texte (« Bonjour [prénom], », 24 dec. 2026) : elle remplace l'automatique, prenom connu.
    const sal = P.estLigneSalutation(paras[0]) && P.prenomPourEmail(DONNEES(l)) ? P.remplirChampsLibres(paras[0], l, DONNEES(l)).trim() : P.salutation(l, DONNEES(l));
    const ordre = [sal, ORDRE(l)[0], dernier, JSON_VALIDE.boutons_garder_contact[l][0], JSON_VALIDE.boutons_garder_contact[l][1], JSON_VALIDE.formule_fin[l], "Julien Brebion", "W https://mapasynergy.lu", JSON_VALIDE.mentions_grises[l].agence];
    const p = ordre.map(pos);
    assert.ok(p.every((x) => x >= 0), `${ctx} element manquant ${ordre[p.findIndex((x) => x < 0)]}`);
    assert.deepEqual([...p].sort((a, b) => a - b), p, `${ctx} ordre`);
    assert.ok(text.startsWith(`${sal}\n\n`), ctx);
    // Question grise : tous sauf suivi-demande (dont le texte annonce deja les deux choix).
    assert.equal(text.includes(JSON_VALIDE.question_garder_contact[l]), m.id !== "suivi-demande", `${ctx} question`);
    assert.ok(html.includes(`href="${LIENS.oui}"`) && html.includes(`href="${LIENS.non}"`), `${ctx} deux choix`);
    // Disponibilite : lien dore vers la langue du contact (lb vers /fr).
    assert.ok(html.includes(`<a href="https://mapaproperty.lu/${l === "lb" ? "fr" : l}" style="color:#B8865A`), `${ctx} lien mapaproperty.lu`);
    // Bandeau : fetes seulement, apres la signature, jamais en haut.
    const gif = html.indexOf("/email/fetes/");
    assert.equal(gif >= 0, !!m.bandeau_gif, `${ctx} bandeau`);
    if (gif >= 0) {
      assert.ok(gif > html.indexOf("embleme-mapa.png") && gif < html.indexOf(JSON_VALIDE.mentions_grises[l].confidentialite), `${ctx} bandeau entre signature et mentions`);
      assert.ok(html.includes(`src="https://mapaproperty.lu${m.bandeau_gif}" width="440" height="147" alt="${m.bandeau_alt![l].replace(/'/g, "'")}"`), `${ctx} bandeau 440 px`);
      assert.ok(existsSync(join(racine, "public", m.bandeau_gif!)), `${ctx} fichier GIF`);
    }
    // Aucune adresse vide, chaque image avec largeur, hauteur et texte alternatif, adresses absolues.
    assert.ok(!/href=""|src=""/.test(html), `${ctx} adresse vide`);
    for (const img of html.match(/<img [^>]*>/g) ?? []) {
      assert.match(img, / width="\d+" height="\d+" alt="[^"]*"/, `${ctx} ${img}`);
      assert.match(img, /src="https:\/\//, `${ctx} adresse absolue`);
    }
    for (const src of [...html.matchAll(/src="https:\/\/mapaproperty\.lu(\/email\/[^"]+)"/g)].map((x) => x[1])) assert.ok(existsSync(join(racine, "public", src)), `${ctx} ${src}`);
    assert.ok(text.includes(LIENS.oui) && text.includes(LIENS.non), `${ctx} texte : liens des choix`);
  }
});

await test("donnees manquantes : contact ecarte avec la raison, jamais de texte invente", () => {
  const d = DONNEES("fr");
  const t = (id: string, x: Partial<typeof d>) => {
    const m = M.modele(id)!;
    const r = P.composerEmail(id, "fr", { objet: m.objet.fr, paragraphes: m.paragraphes.fr }, { ...d, ...x }, LIENS, { biens: [] });
    return r.ok ? "ok" : r.raison;
  };
  assert.equal(t("suivi-demande", { demande: null }), "demande_manquante");
  assert.equal(t("acquereurs-secteur", { vend: { type: "maison", commune: null } }), "commune_manquante");
  assert.equal(t("avis-google", { affaire: null }), "affaire_manquante");
  assert.equal(t("selection", {}), "biens_manquants");
  assert.equal(t("piece-manquante", { document: null }), "document_manquant");
  assert.equal(t("recherche-achat", { recherche: { type: null, commune: null } }), "ok", "type et commune absents : « un bien »");
  const m = M.modele("avis-google")!;
  const loc = { ...d, affaire: { type: "location" as const, role: "locataire" as const, typeBien: "appartement", commune: "Mamer" } };
  assert.equal(P.composerEmail("avis-google", "de", { objet: m.objet.de, paragraphes: m.paragraphes.de }, loc, LIENS).ok, false, "location en allemand : pas de forme validee");
  // Passage inconnu (texte modifie a la main) : ecarte.
  assert.equal(P.composerEmail("rentree", "fr", { objet: "x", paragraphes: ["[champ invente]"] }, d, LIENS).ok, false);
});

await test("valeurs inserees echappees dans le HTML (nom, commune, titre de bien)", () => {
  const d = { ...DONNEES("fr"), nom: "<b>Exemple</b>", recherche: { type: "maison", commune: "<script>x</script>" } };
  const m = M.modele("recherche-achat")!;
  const r = P.composerEmail("recherche-achat", "fr", { objet: m.objet.fr, paragraphes: m.paragraphes.fr }, d, LIENS);
  assert.ok(r.ok && !r.email.html.includes("<script>x") && !r.email.html.includes("<b>Exemple") && r.email.html.includes("&lt;script&gt;"));
  const b = P.listeBiens([{ titre: '<img src=x onerror="y">', prix: "1 €", lien: "https://mapaproperty.lu/fr/biens/x", photo: null }]);
  assert.ok(typeof b !== "string" && !b.html.includes("<img src=x"));
});

await test("e-mails internes : mise en page creme inchangee ; e-mails clients existants : nouveau modele", async () => {
  const { installFakeSupabase } = await import("./test-helpers/fake-supabase");
  installFakeSupabase({ email_preferences: [], email_log: [] });
  const { withLayout } = await import("../lib/email/smtp");
  const interne = await withLayout({ to: "exemple1@domaine-test.lu", subject: "Alerte", text: "Alerte interne.", kind: "security_alert" });
  assert.ok((interne.html ?? "").includes("#F0E6CC") && !(interne.html ?? "").includes("julien-brebion.png"));
  const client = Lay.emailClient({ lang: "lb", corps: "Text." });
  assert.ok(client.html.includes("julien-brebion.png") && client.text.startsWith("Moien,\n\nText."));
});

export const fin = () => {
  console.log(`\n${reussis} reussis, ${echecs} echecs`);
  if (echecs) process.exit(1);
};
if (import.meta.url === `file://${process.argv[1]}`) fin();
