// Seconde serie de corrections (26 dec. 2026) : un test par correction.
// Chaque test a ete lance sur le commit 1935ac1 (avant), ou il echoue, puis
// sur le code corrige, ou il reussit (resultats dans docs/nuit-2026-12-25/bilan.md).
// Exceptions annoncees au bilan : le test d'execution du defaut 4 (corrige
// des la serie 1) reussit aussi avant.
//   A. noms vers l'IA : accord de Julien verifie cote serveur, formules,
//      mots signales sans masque, Elena, controle final ;
//   B. lien vendeur rattache a une affaire et a un mandat ;
//   C. avant-premiere : publication bloquee partout, « Publier quand meme »,
//      synchronisation Apimo ; defauts 4 et 6 par execution reelle ;
//   D. adresse exacte, delai et villages, « Parti ailleurs » du CRM,
//      message off-market.
// Donnees visiblement fausses, fausse base, aucun reseau.
// Lancement : node --import tsx scripts/test-serie2.mts
import { as } from "./test-helpers/fake-next";
import { strict as assert } from "node:assert";
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { installFakeSupabase } from "./test-helpers/fake-supabase";

let ok = 0;
let ko = 0;
const test = async (nom: string, fn: () => void | Promise<void>) => {
  try { await fn(); ok++; console.log(`OK   ${nom}`); } catch (e) { ko++; console.log(`FAIL ${nom}\n     ${e instanceof Error ? e.message.split("\n")[0] : String(e)}`); }
};
const lire = (p: string) => readFileSync(join(import.meta.dirname, "..", p), "utf8");
for (const k of ["SMTP_HOST", "SMTP_USER", "SMTP_PASSWORD", "TURNSTILE_SECRET_KEY", "VAPID_PUBLIC_KEY", "VAPID_PRIVATE_KEY", "ANTHROPIC_API_KEY", "APIMO_PROVIDER_ID", "APIMO_TOKEN", "APIMO_AGENCY_ID"]) delete process.env[k];
process.env.CRON_SECRET = "secret-de-test-sans-valeur";
// Refus des e-mails lus par empreinte (audit du 28 dec. 2026) : cle creee en memoire, sinon le refus est « illisible » et rien ne part.
process.env.FIELD_ENCRYPTION_KEY = randomBytes(32).toString("base64");

const db = installFakeSupabase();
const { supabaseService } = await import("@/lib/supabase-service");
const { appelerIA } = await import("@/lib/ia/passerelle");
const vider = () => { for (const k of Object.keys(db.tables)) delete db.tables[k]; db.missing.clear(); db.calls.length = 0; db.external = undefined; };
const ID = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const NOW = new Date("2026-12-26T09:00:00.000Z");

// Faux Claude : garde le corps reellement envoye et renvoie le texte recu.
type Corps = { messages?: { content: unknown }[]; system?: unknown };
const envoyes: string[] = [];
const fetcher = (async (_u: string, init: RequestInit) => {
  envoyes.push(String(init.body));
  const b = JSON.parse(String(init.body)) as Corps;
  const texte = (b.messages ?? []).map((m) => (typeof m.content === "string" ? m.content : JSON.stringify(m.content))).join("\n");
  return new Response(JSON.stringify({ content: [{ type: "text", text: texte }], stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 } }), { status: 200 });
}) as never;
const opts = { apiKey: "cle-de-test-sans-valeur", fetcher };
const tout = () => envoyes.join("\n");
const composerTrad = (p: Record<string, string>) => ({ consigne: "Traduire en anglais.", messages: [{ role: "user" as const, content: Object.entries(p).map(([k, v]) => `${k}: ${v}`).join("\n") }] });

// Accord de Julien tel que l'ecran le donne : apercu, puis accord pour CE texte.
async function accordDe(champs: Record<string, string>, masques: string[] = []): Promise<string | undefined> {
  const { apercuPour, accordPour } = await import("@/lib/ia/apercu");
  const a = await apercuPour("traduction", champs, masques);
  assert.ok(a.ok, "apercu lisible");
  const r = await accordPour("traduction", champs, masques, (a as { empreinte: string }).empreinte);
  assert.ok(r.ok, "accord donne");
  return (r as { accord: string }).accord;
}

// =================================================================== A. IA

await test("A1-A2 : sans accord de Julien pour ce texte, la passerelle bloque cote serveur", async () => {
  envoyes.length = 0;
  const champs = { description: "Maison lumineuse a Mamer, trois chambres." };
  const sans = await appelerIA({ fonction: "traduction", champs, composer: composerTrad, maxTokens: 50 }, opts);
  assert.equal(sans.ok, false, "aucun accord : bloque");
  assert.equal((sans as { raison?: string }).raison, "accord_absent");
  const faux = await appelerIA({ fonction: "traduction", champs, accord: "accord-invente", composer: composerTrad, maxTokens: 50 } as never, opts);
  assert.equal(faux.ok, false, "accord invente : bloque");
  assert.equal(envoyes.length, 0, "rien n'est parti");
  const bon = await appelerIA({ fonction: "traduction", champs, accord: await accordDe(champs), composer: composerTrad, maxTokens: 50 } as never, opts);
  assert.ok(bon.ok, "avec l'accord pour ce texte : l'appel part");
  assert.equal(envoyes.length, 1);
});

await test("A1 : texte change apres l'accord, ou accord expire : nouvel accord exigé", async () => {
  envoyes.length = 0;
  const { signerAccord, empreinteEnvoi, DUREE_ACCORD_MS } = await import("@/lib/ia/accord");
  const { preparerEnvoi } = await import("@/lib/ia/passerelle");
  const { apercuPour, accordPour } = await import("@/lib/ia/apercu");
  const vu = { description: "Maison lumineuse a Mamer." };
  const accord = await accordDe(vu);
  const r = await appelerIA({ fonction: "traduction", champs: { description: "Maison lumineuse a Mamer, avec un jardin." }, accord, composer: composerTrad, maxTokens: 50 } as never, opts);
  assert.equal((r as { raison?: string }).raison, "accord_autre_texte");
  const p = await preparerEnvoi({ fonction: "traduction", champs: vu });
  assert.ok(p.ok && p.empreinte === empreinteEnvoi("traduction", p.propres));
  const vieux = signerAccord((p as { empreinte: string }).empreinte, Date.now() - DUREE_ACCORD_MS - 60_000);
  const e = await appelerIA({ fonction: "traduction", champs: vu, accord: vieux, composer: composerTrad, maxTokens: 50 } as never, opts);
  assert.equal((e as { raison?: string }).raison, "accord_expire");
  // L'ecran : apercu lu, puis le texte change avant le clic.
  const a = await apercuPour("traduction", vu, []);
  const change = await accordPour("traduction", { description: "Autre texte a Mamer." }, [], (a as { empreinte: string }).empreinte);
  assert.deepEqual(change, { ok: false, raison: "texte_change" });
  assert.equal(envoyes.length, 0);
});

await test("A1 : un mot masque d'un clic ne part pas, et revient chez nous au retour", async () => {
  envoyes.length = 0;
  const champs = { description: "Maison a Mamer. Visite avec Corvalis le samedi." };
  const { apercuPour } = await import("@/lib/ia/apercu");
  const a = await apercuPour("traduction", champs, ["Corvalis"]);
  assert.ok(a.ok && !JSON.stringify(a.champs).includes("Corvalis"), "l'apercu montre le mot masque");
  const r = await appelerIA({ fonction: "traduction", champs, masques: ["Corvalis"], accord: await accordDe(champs, ["Corvalis"]), composer: composerTrad, maxTokens: 50 } as never, opts);
  assert.ok(r.ok, JSON.stringify(r));
  assert.ok(!tout().includes("Corvalis"));
  assert.match((r as { text: string }).text, /Corvalis/, "remis au retour");
});

await test("A1-A2 : bouton Traduire de l'admin (action serveur executee) : rien sans accord, puis envoi du texte vu", async () => {
  vider();
  process.env.ANTHROPIC_API_KEY = "cle-test";
  const appels: string[] = [];
  db.external = (async (url: URL, init?: RequestInit) => {
    if (url.hostname !== "api.anthropic.com") return undefined;
    appels.push(String(init?.body ?? ""));
    const b = JSON.parse(String(init?.body)) as Corps;
    const t = (b.messages ?? []).map((m) => (typeof m.content === "string" ? m.content : "")).join("\n");
    const i = t.indexOf("{");
    const src = i >= 0 ? JSON.parse(t.slice(i, t.lastIndexOf("}") + 1)) : { title: "House", description: "<p>Text</p>", short: "Short" };
    return new Response(JSON.stringify({ content: [{ type: "text", text: JSON.stringify(src) }], stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 } }), { status: 200 });
  }) as never;
  try {
    as("admin");
    const A = await import("@/app/admin/properties/claude-actions");
    const source = { title: "Maison a Mamer", description: "<p>Visite avec Corvalis le samedi.</p>", short: "Belle maison." };
    const sans = await A.translateWithClaude(source as never);
    assert.equal(sans.ok, false, "sans accord");
    assert.equal((sans as { code?: string }).code, "accord");
    const ap = await A.apercuTraduction({ ...source, masques: ["Corvalis"] });
    assert.ok(ap.ok, JSON.stringify(ap));
    const autre = await A.translateWithClaude({ ...source, description: "<p>Autre texte.</p>", masques: ["Corvalis"], empreinte: (ap as { empreinte: string }).empreinte } as never);
    assert.equal((autre as { code?: string }).code, "accord", "texte change depuis l'apercu");
    assert.equal(appels.length, 0, "aucun appel sans accord");
    const r = await A.translateWithClaude({ ...source, masques: ["Corvalis"], empreinte: (ap as { empreinte: string }).empreinte } as never);
    assert.ok(appels.length >= 1, `appel fait apres accord (${JSON.stringify(r).slice(0, 160)})`);
    assert.ok(appels.every((b) => !b.includes("Corvalis")), "le mot masque ne part pas");
  } finally {
    delete process.env.ANTHROPIC_API_KEY;
    db.external = undefined;
  }
});

// Serie 4 (26/12) : test depasse. Avant : le mot apres la formule etait
// masque et l'appel partait. Maintenant la barriere 1 BLOQUE l'envoi (zero
// appel) et nomme le mot. Controle au moins aussi strict : chaque phrase est
// essayee seule, chacune doit etre bloquee sur son nom, rien ne part.
await test("A3 : mot apres une formule : envoi bloque, meme en minuscules et meme si c'est une localite", async () => {
  envoyes.length = 0;
  const { preparerEnvoi } = await import("@/lib/ia/passerelle");
  const phrases: [string, string][] = [["Appelez pierre pour visiter.", "pierre"], ["Contactez mersch le matin.", "mersch"], ["Le propriétaire klein accepte les offres.", "klein"], ["Madame weiss aussi.", "weiss"], ["Rufen Sie herrn zimmer an.", "zimmer"], ["Ask for rosa.", "rosa"], ["Mme berg.", "berg"]];
  for (const [phrase, nom] of phrases) {
    const champs = { description: `Maison lumineuse a Mamer. ${phrase}` };
    const p = await preparerEnvoi({ fonction: "traduction", champs });
    assert.ok(!p.ok && p.raison === "barriere_formule" && p.blocage?.mot.toLowerCase() === nom, `${phrase} => ${JSON.stringify(p)}`);
    const r = await appelerIA({ fonction: "traduction", champs, composer: composerTrad, maxTokens: 50 } as never, opts);
    assert.equal(r.ok, false, phrase);
  }
  assert.equal(envoyes.length, 0, "rien n'est parti");
});

await test("A4 : « Zimmer », « klein » et les mots courants sont signales, pas masques", async () => {
  const { preparerEnvoi } = await import("@/lib/ia/passerelle");
  const champs = { description: "Helle 4-Zimmer-Wohnung, drei Zimmer, klein aber fein, in Mamer." };
  const p = await preparerEnvoi({ fonction: "traduction", champs });
  assert.ok(p.ok);
  const x = p as { propres: Record<string, string>; signales: { mot: string; masque: boolean }[] };
  assert.match(x.propres.description, /4-Zimmer-Wohnung/);
  assert.match(x.propres.description, /drei Zimmer/);
  assert.match(x.propres.description, /klein aber fein/);
  assert.ok(x.signales.some((s) => s.mot === "Zimmer" && !s.masque), "Zimmer signale sans masque");
  assert.ok(x.signales.some((s) => s.mot === "klein" && !s.masque), "klein signale sans masque");
});

await test("A5 : Elena retire noms annonces, e-mails, telephones, IBAN et adresses, y compris en minuscules", async () => {
  const { nettoyerTexteVisiteur } = await import("@/lib/ia/nettoyage");
  const { vocabulaireDuSite } = await import("@/lib/ia/vocabulaire");
  const voc = await vocabulaireDuSite();
  const cas: [string, string[]][] = [
    ["je m'appelle pierre weiss et je cherche une maison", ["pierre", "weiss"]],
    ["mon nom est rosa berg, je vends", ["rosa", "berg"]],
    ["my name is klein, looking for a flat", ["klein"]],
    ["ich heiße mersch und suche ein Haus", ["mersch"]],
    ["moi c'est zorbax, j'ai un terrain", ["zorbax"]],
    ["je me nomme weiss", ["weiss"]],
    ["nom : berg", ["berg"]],
    ["call me rosa", ["rosa"]],
    ["cordialement, rosa berg", ["rosa", "berg"]],
    ["regards, anna mersch", ["anna", "mersch"]],
    ["mäin numm ass pierre", ["pierre"]],
    ["ecrivez a exemple1@domaine-test.lu ou au +352 000 000 001", ["exemple1", "000 000"]],
    ["mon iban LU28 0019 4006 4475 0000", ["0019", "4475"]],
    ["j'habite 12 rue des lilas", ["lilas", "12 rue"]],
  ];
  for (const [t, interdits] of cas) {
    const r = nettoyerTexteVisiteur(t, voc).toLowerCase();
    for (const x of interdits) assert.ok(!r.includes(x), `« ${t} » => « ${r} » contient ${x}`);
  }
});

// Serie 4 (26/12) : test depasse. Avant : Elena partait avec le nom masque.
// Maintenant la barriere 1 bloque la question entiere : zero appel, Elena
// repond sans IA (code « doubt »). Au moins aussi strict : rien ne part.
await test("A5 : Elena, nom annonce en minuscules : aucun appel vers l'IA", async () => {
  envoyes.length = 0;
  const { askClaude } = await import("@/lib/elena/claude-answer");
  const ctx = { entries: [], faqs: [], properties: [] };
  for (const q of ["bonjour, je me nomme weiss, je veux vendre a Mamer. cordialement, rosa berg", "je veux vendre a Mamer. cordialement, rosa berg"]) {
    const r = await askClaude(q, [], "fr", ctx as never, opts);
    assert.equal(r.kind, "unavailable", q);
    assert.equal((r as { code?: string }).code, "doubt", q);
  }
  assert.equal(envoyes.length, 0, "aucun corps envoye");
});

await test("A6 : controle final sur toutes les chaines envoyees, quel que soit l'appel", async () => {
  envoyes.length = 0;
  // Un appel ajoute plus tard glisse une coordonnee dans la consigne.
  const r1 = await appelerIA({ fonction: "recherche", champs: { phrase: "maison a Mamer" }, composer: (p) => ({ consigne: "Rechercher. Copie a exemple9@domaine-test.lu, +352 000 000 009.", messages: [{ role: "user", content: p.phrase }] }), maxTokens: 50 }, opts);
  assert.equal(r1.ok, false, "coordonnee dans la consigne");
  // Il recolle une partie du texte brut du visiteur a cote du texte nettoye.
  const r2 = await appelerIA({ fonction: "recherche", champs: { phrase: "je m'appelle pierre weiss, maison a Mamer" }, composer: (p) => ({ consigne: "Rechercher.", messages: [{ role: "user", content: p.phrase }, { role: "assistant", content: "Note : pierre weiss" }] }), maxTokens: 50 }, opts);
  assert.equal(r2.ok, false, "nom retire recolle dans un autre message");
  assert.equal(envoyes.length, 0);
});

// ========================================================= B. lien vendeur

const B1 = ID(101);
const B2 = ID(102);
const B3 = ID(103);
const C1 = ID(201); // vendeur du bien 1
const C2 = ID(202); // vendeur du bien 2
const C3 = ID(203); // coproprietaire du bien 1
const C4 = ID(204); // role Vendeur sur sa fiche, aucune affaire
const AF1 = ID(301);
const AF2 = ID(302);
const AF3 = ID(303);
type Fiche = { id: string; reference: string; prenom: string; nom: string; email: string | null; langue: string; roles: string[]; fusionne_dans: string | null };
const fiches: Fiche[] = [];
const contact = (async (_s: unknown, id: string) => fiches.find((c) => c.id === id) ?? null) as never;
const mails: { to: unknown }[] = [];
const envoyer = (async (m: { to: unknown }) => { mails.push(m); return { ok: true }; }) as never;
function poserVendeurs() {
  vider();
  mails.length = 0;
  fiches.length = 0;
  for (const [id, n] of [[C1, 1], [C2, 2], [C3, 3], [C4, 4]] as const) fiches.push({ id, reference: `C-2026-000${n}`, prenom: "Client", nom: `Exemple ${n}`, email: `exemple${n}@domaine-test.lu`, langue: "fr", roles: ["vendeur"], fusionne_dans: null });
  // Deux biens, deux mandats du meme type (exclusif) ; un troisieme bien sans mandat.
  db.tables.properties = [
    { id: B1, reference: "REF-EX-1", title_fr: "Maison exemple 1", mandate_type: "exclusive", is_published: true },
    { id: B2, reference: "REF-EX-2", title_fr: "Maison exemple 2", mandate_type: "exclusive", is_published: true },
    { id: B3, reference: "REF-EX-3", title_fr: "Maison exemple 3", mandate_type: null, is_published: true },
  ];
  db.tables.crm_affaires = [
    { id: AF1, reference: "AF-EX-1", property_id: B1, type_affaire: "vente", statut: "en_cours" },
    { id: AF2, reference: "AF-EX-2", property_id: B2, type_affaire: "vente", statut: "en_cours" },
    { id: AF3, reference: "AF-EX-3", property_id: B3, type_affaire: "vente", statut: "en_cours" },
  ];
  db.tables.crm_parties = [
    { affaire_id: AF1, contact_id: C1, role: "vendeur" },
    { affaire_id: AF1, contact_id: C3, role: "vendeur" },
    { affaire_id: AF2, contact_id: C2, role: "vendeur" },
    { affaire_id: AF3, contact_id: C4, role: "vendeur" },
  ];
  db.tables.vendeur_acces = [];
}
const G = async () => import("@/lib/vendeur/gestion");
const creer = async (bienId: string, affaireId: string, contactId: string) => (await G()).creerAcces(supabaseService(), { bienId, affaireId, contactId, qui: "admin" } as never, NOW, { contact } as never);
// emailVu : l'adresse que l'ecran a montree (celle de la fiche a la creation).
const envoyerLien = async (bienId: string, jeton: string, affaireId: string, contactId: string) => (await G()).envoyerLien(supabaseService(), { bienId, jeton, affaireId, contactId, emailVu: fiches.find((f) => f.id === contactId)?.email ?? "" }, NOW, { envoyer, contact } as never);

await test("B1-B3 : deux vendeurs, deux biens, deux mandats du meme type : chacun ne recoit que le lien de son bien", async () => {
  poserVendeurs();
  const g = await G();
  const c1 = await g.choixDestinataires(supabaseService(), B1, { contact } as never);
  assert.ok(c1.ok);
  if (!c1.ok) return;
  assert.equal(c1.mandat, "exclusive");
  assert.equal(c1.bien.reference, "REF-EX-1");
  assert.deepEqual(c1.affaires.map((a) => a.id), [AF1]);
  assert.deepEqual(c1.affaires[0].vendeurs.map((v) => [v.nom, v.email]).sort(), [["Client Exemple 1", "exemple1@domaine-test.lu"], ["Client Exemple 3", "exemple3@domaine-test.lu"]], "nom et e-mail montres avant l'envoi");
  assert.equal((await creer(B1, AF1, C2)).ok, false, "vendeur du bien 2 sur le bien 1");
  assert.equal((await creer(B1, AF2, C2)).ok, false, "affaire du bien 2 donnee pour le bien 1");
  assert.equal((await creer(B2, AF1, C1)).ok, false, "affaire du bien 1 donnee pour le bien 2");
  assert.equal(db.tables.vendeur_acces.length, 0);
  const a = await creer(B1, AF1, C1);
  const b = await creer(B2, AF2, C2);
  assert.ok(a.ok && b.ok);
  assert.equal(db.tables.vendeur_acces.find((x) => x.contact_id === C1)?.affaire_id, AF1, "lien rattache a l'affaire");
  const ja = (a as { jeton: string }).jeton;
  assert.deepEqual(await envoyerLien(B1, ja, AF1, C2), { ok: false, erreur: "destinataire" }, "envoi a un autre contact que celui vu");
  assert.deepEqual(await envoyerLien(B1, ja, AF2, C1), { ok: false, erreur: "destinataire" }, "autre affaire que celle vue");
  assert.deepEqual(await envoyerLien(B2, ja, AF2, C2), { ok: false, erreur: "lien" }, "jeton du bien 1 envoye pour le bien 2");
  assert.equal(mails.length, 0);
  assert.deepEqual(await envoyerLien(B1, ja, AF1, C1), { ok: true });
  assert.deepEqual(mails.map((m) => m.to), ["exemple1@domaine-test.lu"]);
});

await test("B1 : coproprietaires du meme bien : un lien chacun, sans choix par defaut", async () => {
  poserVendeurs();
  const a = await creer(B1, AF1, C1);
  const c = await creer(B1, AF1, C3);
  assert.ok(a.ok && c.ok);
  assert.equal(db.tables.vendeur_acces.filter((x) => !x.revoque_le).length, 2, "le lien de l'un ne coupe pas celui de l'autre");
  assert.deepEqual(await envoyerLien(B1, (a as { jeton: string }).jeton, AF1, C3), { ok: false, erreur: "destinataire" }, "le lien de C1 ne part pas chez C3");
  // Un couple avec une seule adresse e-mail : le controle de l'adresse ne
  // suffit plus, c'est bien le contact qui doit etre refuse.
  fiches.find((f) => f.id === C3)!.email = fiches.find((f) => f.id === C1)!.email;
  assert.deepEqual(await envoyerLien(B1, (a as { jeton: string }).jeton, AF1, C3), { ok: false, erreur: "destinataire" }, "meme adresse e-mail, autre personne");
  assert.equal(mails.length, 0);
});

await test("B1-B2 : vendeur sans mandat, ou role Vendeur sans affaire : envoi bloque, l'ecran dit quoi completer", async () => {
  poserVendeurs();
  const g = await G();
  const sans = await g.choixDestinataires(supabaseService(), B3, { contact } as never);
  assert.deepEqual(sans, { ok: false, erreur: "sans_mandat" });
  assert.equal((await creer(B3, AF3, C4)).ok, false, "bien sans type de mandat");
  db.tables.crm_affaires = db.tables.crm_affaires.filter((x) => x.id !== AF1);
  const aucune = await g.choixDestinataires(supabaseService(), B1, { contact } as never);
  assert.deepEqual(aucune, { ok: false, erreur: "sans_affaire" });
  assert.equal((await creer(B1, AF1, C1)).ok, false, "role Vendeur sur la fiche, sans affaire en cours");
  assert.equal(db.tables.vendeur_acces.length, 0);
});

await test("B4 : mandat termine ou change : acces coupe, alerte dans l'admin, rien ne part au vendeur", async () => {
  poserVendeurs();
  const g = await G();
  const E = await import("@/lib/vendeur/espace");
  const a = await creer(B1, AF1, C1);
  const b = await creer(B2, AF2, C2);
  const ja = (a as { jeton: string }).jeton;
  const jb = (b as { jeton: string }).jeton;
  assert.ok(await E.accesDuJeton(supabaseService(), ja, NOW), "valable avant");
  db.tables.crm_affaires.find((x) => x.id === AF1)!.statut = "acte_signe";
  db.tables.properties.find((x) => x.id === B2)!.mandate_type = "simple";
  assert.equal(await E.accesDuJeton(supabaseService(), ja, NOW), null, "affaire terminee : plus d'acces");
  assert.equal(await g.controlerLiens(supabaseService(), NOW), 1, "le controle coupe l'autre lien");
  assert.equal(await E.accesDuJeton(supabaseService(), jb, NOW), null, "mandat change : plus d'acces");
  const alertes = await g.liensCoupes(supabaseService());
  assert.ok(alertes, "liens coupes lus");
  assert.deepEqual(alertes.map((x) => x.bienId).sort(), [B1, B2].sort(), "une alerte par lien coupe");
  assert.equal(mails.length, 0, "rien ne part au vendeur");
  const autreBien = alertes[0].bienId === B1 ? B2 : B1;
  assert.deepEqual(await g.alerteVue(supabaseService(), autreBien, alertes[0].id, "admin", NOW), { ok: false, erreur: "absent" }, "alerte d'un autre bien : pas touchee");
  assert.equal((await g.liensCoupes(supabaseService()))?.length, 2);
  assert.ok((await g.alerteVue(supabaseService(), alertes[0].bienId, alertes[0].id, "admin", NOW)).ok);
  assert.equal((await g.liensCoupes(supabaseService()))?.length, 1);
});

await test("B5 : actions du lien refusees hors session admin", async () => {
  poserVendeurs();
  const act = await import("@/app/admin/properties/[id]/espace-vendeur/actions");
  as("stranger");
  const r = await act.creerAccesAction(B1, AF1, C1);
  assert.equal((r as { ok: boolean }).ok, false);
  as("admin");
  assert.equal(db.tables.vendeur_acces.length, 0);
});

// ================================================ C. avant-premiere, defauts 4 et 6

const BIEN = ID(401);
const attendre = () => {
  vider();
  db.tables.bien_avant_premiere = [{ bien_id: BIEN, envoi_id: null, statut: "en_attente", publier_apres: new Date(Date.now() + 6 * 3600_000).toISOString() }];
};

await test("C1-C2 (defaut 6, execution reelle) : pendant l'attente, bouton et restauration bloques ; « Publier quand meme » exige le mot ecrit et va au journal", async () => {
  attendre();
  db.tables.properties = [{ id: BIEN, slug: "bien-exemple", is_published: false, archived_at: null }];
  as("admin");
  const P = await import("@/app/admin/properties/actions");
  assert.equal((await P.setPropertyPublished(BIEN, true)).ok, false, "bouton");
  db.tables.properties[0].archived_at = "2026-12-20T00:00:00.000Z";
  assert.equal((await P.restoreProperty(BIEN)).ok, false, "restauration");
  db.tables.properties[0].archived_at = null;
  assert.equal(db.tables.properties[0].is_published, false);
  const forcer = (P as unknown as { publierQuandMeme?: (id: string, c: string) => Promise<{ ok: boolean }> }).publierQuandMeme;
  assert.ok(typeof forcer === "function", "« Publier quand meme » existe");
  assert.equal((await forcer!(BIEN, "oui")).ok, false, "mot faux");
  assert.equal(db.tables.properties[0].is_published, false);
  assert.ok((await forcer!(BIEN, "PUBLIER")).ok, "mot ecrit");
  assert.equal(db.tables.properties[0].is_published, true);
  const j = (db.tables.bo_audit_log ?? []).find((x) => x.action === "property_published_forced");
  assert.ok(j, "inscrit au journal");
});

await test("C3 (execution reelle de la synchronisation Apimo) : un bien qui attend n'est pas publie", async () => {
  attendre();
  process.env.APIMO_PROVIDER_ID = "0";
  process.env.APIMO_TOKEN = "jeton-faux";
  process.env.APIMO_AGENCY_ID = "0";
  let page = 0;
  db.external = (async (url: URL) => {
    if (!url.hostname.includes("apimo")) return undefined;
    page++;
    return new Response(JSON.stringify({ response: page === 1 ? [{ id: 4242, step: { id: 1 }, status: { active: true }, city: { name: "Mamer" }, price: { value: 900000 }, comments: [{ language: "fr", title: "Maison exemple", comment: "Texte" }], pictures: [] }] : [] }), { status: 200, headers: { "content-type": "application/json" } });

  }) as never;
  try {
    db.tables.properties = [{ id: BIEN, apimo_id: 4242, slug: "bien-exemple", is_published: false, updated_at: "2026-12-20T00:00:00.000Z", created_at: "2026-12-01T00:00:00.000Z" }];
    const route = await import("@/app/api/cron/apimo-sync/route");
    const r = await route.GET(new Request("http://test/api/cron/apimo-sync", { headers: { authorization: "Bearer secret-de-test-sans-valeur" } }));
    const j = (await r.json()) as { synced?: number };
    assert.equal(j.synced, 1, "le bien a bien ete synchronise");
    assert.equal(db.tables.properties[0].is_published, false, "toujours hors ligne");
    // Serie 5 (26/12) : test depasse par une decision de Julien. Avant :
    // apres l'attente, la synchronisation publiait le bien hors ligne.
    // Maintenant : elle ne publie jamais un bien d'elle-meme ; seul Julien
    // publie. Au moins aussi strict : le bien doit rester hors ligne.
    db.tables.bien_avant_premiere = [];
    page = 0;
    await route.GET(new Request("http://test/api/cron/apimo-sync", { headers: { authorization: "Bearer secret-de-test-sans-valeur" } }));
    assert.equal(db.tables.properties[0].is_published, false);
  } finally {
    for (const k of ["APIMO_PROVIDER_ID", "APIMO_TOKEN", "APIMO_AGENCY_ID"]) delete process.env[k];
    db.external = undefined;
  }
});

await test("defaut 4 (execution reelle du proxy) : apres 31 minutes d'inactivite, la page de l'alerte est gardee", async () => {
  vider();
  const { ADMIN_EMAIL_JULIEN } = await import("@/lib/admin/admin-emails");
  const { ADMIN_ACTIVITY_COOKIE, safeAdminRedirect } = await import("@/lib/admin/security-config");
  const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString("base64url");
  const t = Math.floor(Date.now() / 1000);
  const SID = "00000000-0000-4000-8000-00000000abcd";
  const claims = { sub: ID(1), email: ADMIN_EMAIL_JULIEN, aud: "authenticated", role: "authenticated", exp: t + 3600, iat: t - 7200, aal: "aal2", session_id: SID, amr: [{ method: "password", timestamp: t - 7200 }] };
  const jwt = `${b64({ alg: "HS256", typ: "JWT" })}.${b64(claims)}.c2lnbmF0dXJlLWZhdXNzZQ`;
  const user = { id: claims.sub, email: ADMIN_EMAIL_JULIEN, aud: "authenticated", role: "authenticated", app_metadata: {}, user_metadata: {}, created_at: "2026-01-01T00:00:00Z", factors: [] };
  const session = { access_token: jwt, refresh_token: "faux", token_type: "bearer", expires_in: 3600, expires_at: t + 3600, user };
  const prec = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url);
    if (url.pathname === "/auth/v1/user") return new Response(JSON.stringify(user), { status: 200, headers: { "content-type": "application/json" } });
    if (url.pathname === "/auth/v1/logout") return new Response(null, { status: 204 });
    return prec(input, init);
  }) as typeof fetch;
  try {
    const { NextRequest } = await import("next/server");
    const proxy = (await import("../proxy")).default;
    const cookie = `sb-fake-supabase-auth-token=base64-${Buffer.from(JSON.stringify(session)).toString("base64url")}; ${ADMIN_ACTIVITY_COOKIE}=${SID}:${Date.now() - 31 * 60_000}`;
    const res = await proxy(new NextRequest("https://mapaproperty.lu/admin/alertes-securite", { headers: { cookie } }));
    const loc = new URL(res.headers.get("location") ?? "https://x/");
    assert.equal(loc.pathname, "/admin/login");
    assert.equal(loc.searchParams.get("reason"), "idle");
    assert.equal(loc.searchParams.get("from"), "/admin/alertes-securite");
    assert.equal(safeAdminRedirect(loc.searchParams.get("from")), "/admin/alertes-securite", "relu par la page de connexion");
    assert.equal(safeAdminRedirect("//exemple.invalid/x"), "/admin", "jamais vers un autre site");
  } finally {
    globalThis.fetch = prec;
  }
});

await test("C1 : l'import cree toujours un brouillon ; aucune autre ecriture ne publie sans la garde", () => {
  const src = lire("app/admin/properties/import-actions.ts");
  assert.match(src, /is_published: false,/);
  assert.doesNotMatch(src, /is_published: true/);
  const a = lire("app/admin/properties/actions.ts");
  // Bouton et « quand meme » (meme fonction), formulaire du bien, restauration.
  assert.equal((a.match(/refusAvantPremiere\(id\)/g) ?? []).length, 3);
  assert.match(a, /export async function publierQuandMeme[\s\S]{0,400}setPropertyPublishedImpl\(id, true, \{ confirmation/);
});

// ====================================================================== D.

await test("D1 (defaut 10) : adresse exacte obligatoire, a l'ecran et cote serveur (route executee)", async () => {
  const { adresseValide } = await import("@/components/forms/estimate-questionnaire-logic");
  for (const x of ["Belair 2", "L-1234 Centre", "Terrain an Mamer", "rue de la Gare", "L-3450 Dudelange", "avenue 12"]) assert.equal(adresseValide(x), false, x);
  for (const x of ["12 rue de l'Exemple", "12 Main Street", "Exemplerstrooss 4", "5, Op der Heed"]) assert.equal(adresseValide(x), true, x);
  vider();
  const route = await import("@/app/api/estimate/route");
  const post = (adresseBien: string) => route.POST(new Request("http://test/api/estimate", { method: "POST", headers: { "content-type": "application/json", "x-forwarded-for": "203.0.113.7" }, body: JSON.stringify({ type: "maison", commune: "Mamer", adresseBien, rgpdConsent: true }) }));
  const r = await post("Belair 2");
  assert.equal(r.status, 400);
  assert.equal(((await r.json()) as { field?: string }).field, "adresseBien", "refus cote serveur");
  const r2 = await post("12 rue de l'Exemple");
  assert.notEqual(((await r2.json()) as { field?: string }).field, "adresseBien", "adresse valable acceptee");
});

await test("D2 (defaut 12) : la fiche acquereur montre le delai et les villages", async () => {
  vider();
  const AP = await import("@/lib/crm/avant-premiere");
  const R = await import("@/lib/crm/recherche-acquereur");
  const { adminLuPlaces } = await import("@/lib/admin/property-location");
  const places = adminLuPlaces();
  const lieu = (n: string) => { const p = places.find((x) => x.name === n)!; return { name: p.name, commune: p.commune }; };
  const rech = { projet: "achat", types: ["maison"], lieux: [lieu("Kleinbettingen"), lieu("Mamer")], budget: 900000, chambres: 3, delai: "annee" };
  const LEAD = ID(501);
  const CT = ID(502);
  db.tables.leads = [{ id: LEAD, type: "waitlist", email: "exemple1@domaine-test.lu", first_name: "Client", last_name: "Exemple 1", lang: "fr", message: `[BUDGET] 900 000 €\n\n${R.ligneCriteres(rech as never)}\n[AVANT_PREMIERE] accord donné le 2026-12-01T10:00:00.000Z\n[OBJET] x` }];
  const enregistrer = (async () => { db.tables.crm_contacts = [{ id: CT, reference: "C-2026-0001" }]; return { ok: true, valeur: { id: CT, reference: "C-2026-0001", sql50: true } }; }) as never;
  const r = await AP.contactDepuisInscription(supabaseService(), "admin", LEAD, enregistrer);
  assert.ok((r as { ok: boolean }).ok, JSON.stringify(r));
  const d = await (AP as unknown as { rechercheDetail: (s: unknown, id: string) => Promise<{ delai: string; villages: string[] } | null> }).rechercheDetail(supabaseService(), CT);
  assert.deepEqual(d, { delai: "annee", villages: ["Kleinbettingen (Steinfort)", "Mamer"] });
  const page = lire("app/admin/contacts/[ref]/page.tsx");
  assert.match(page, /rechercheDetail\(svc, c\.id\)/);
  assert.match(page, /tv\("fiche_detail"/);
});

await test("D3 (defaut 16) : « Parti ailleurs » du CRM, relance a 3 puis 6 mois, seulement avec l'accord du contact et la validation de Julien", async () => {
  vider();
  const V = await import("@/lib/crm/vendeurs-crm");
  const A = ID(601);
  const B = ID(602);
  const vc = [
    { id: A, reference: "C-2026-0001", prenom: "Client", nom: "Exemple 1", email: "exemple1@domaine-test.lu", langue: "fr", roles: ["vendeur"], fusionne_dans: null },
    { id: B, reference: "C-2026-0002", prenom: "Client", nom: "Exemple 2", email: "exemple2@domaine-test.lu", langue: "fr", roles: ["vendeur"], fusionne_dans: null },
  ];
  const c = (async (_s: unknown, id: string) => vc.find((x) => x.id === id) ?? null) as never;
  db.tables.crm_contacts = [{ id: A, consentement_offres: true, communes: ["Mamer"] }, { id: B, consentement_offres: false, communes: ["Mamer"] }];
  db.tables.crm_vendeurs_partis = [];
  db.tables.crm_vendeurs_relances = [];
  const depart = new Date("2026-01-10T09:00:00.000Z");
  assert.equal(await V.marquerPartiAilleurs(supabaseService(), A, true, "admin", depart, { contact: c }), "ok");
  assert.equal(await V.marquerPartiAilleurs(supabaseService(), B, true, "admin", depart, { contact: c }), "ok");
  const avant = await V.chargerPartisCrm(supabaseService(), new Date("2026-03-01T09:00:00.000Z"), { contact: c });
  assert.equal(avant.relances.length, 0, "rien avant 3 mois");
  const m3 = await V.chargerPartisCrm(supabaseService(), new Date("2026-04-15T09:00:00.000Z"), { contact: c });
  assert.deepEqual(m3.relances.map((x) => [x.parti.contactId, x.palier]), [[A, "parti_3m"]], "seulement le contact qui a donne son accord");
  assert.equal(m3.partis.length, 2, "les deux restent listes");
  const parti: { to: unknown }[] = [];
  const env = (async (m: { to: unknown }) => { parti.push(m); return { ok: true }; }) as never;
  assert.equal(parti.length, 0, "rien ne part tant que Julien n'a pas valide");
  const corps = "Votre projet a-t-il avance ? Nous pouvons passer voir votre bien a Mamer.";
  assert.notEqual(await V.envoyerRelanceCrm(supabaseService(), { contactId: B, palier: "parti_3m", objet: "Votre projet immobilier", corps, qui: "admin" }, new Date("2026-04-15T09:00:00.000Z"), env, (e) => `e-${e}`, { contact: c }), "ok", "sans accord du contact");
  assert.equal(await V.envoyerRelanceCrm(supabaseService(), { contactId: A, palier: "parti_3m", objet: "Votre projet immobilier", corps, qui: "admin" }, new Date("2026-04-15T09:00:00.000Z"), env, (e) => `e-${e}`, { contact: c }), "ok");
  assert.deepEqual(parti.map((m) => m.to), ["exemple1@domaine-test.lu"]);
  const m6 = await V.chargerPartisCrm(supabaseService(), new Date("2026-07-15T09:00:00.000Z"), { contact: c });
  assert.deepEqual(m6.relances.map((x) => [x.parti.contactId, x.palier]), [[A, "parti_6m"]], "puis a 6 mois");
  const sql = lire("supabase/manual/68_vendeurs_crm_et_recherche.sql");
  assert.match(sql, /BEGIN;/);
  assert.match(sql, /crm_vendeurs_partis/);
  assert.match(sql, /RETOUR EN ARRIERE/);
  assert.match(sql, /COMMIT;/);
});

await test("D4 (defaut 11) : traduction off-market bloquee : message clair a l'ecran", async () => {
  const { translateFields } = await import("@/lib/claude/translate-fields");
  const r = await translateFields({ title: "Maison exemple" }, "en", opts);
  assert.equal(r.ok, false);
  assert.match(String((r as { raison?: string }).raison), /^accord_/, "raison rendue a l'appelant");
  const act = lire("app/admin/offmarket/actions.ts");
  assert.match(act, /raison\?\.startsWith\("accord_"\) \|\| code === "doubt" \? "bloquee" : "indisponible"/);
  assert.match(act, /redirect\(`\/admin\/offmarket\/\$\{id\}\/edit\?traduction=\$\{traduction\}`\)/);
  const page = lire("app/admin/offmarket/[id]/edit/page.tsx");
  assert.match(page, /tIa\(`offmarket_\$\{sp\.traduction\}`\)/);
  for (const l of ["fr", "en", "de"]) {
    const m = JSON.parse(lire(`messages/${l}.json`)).admin_ia_apercu;
    assert.ok(m?.offmarket_bloquee && m?.offmarket_indisponible, l);
    assert.doesNotMatch(m.offmarket_bloquee + m.offmarket_indisponible, /[–—]/);
  }
});


// ============================== contrôle neutre du 26 dec. (une seule passe)

await test("neutre A-1 : nom complet sans formule (« Claire Lang », « Pierre Weiss ») : ne part pas", async () => {
  envoyes.length = 0;
  const { askClaude } = await import("@/lib/elena/claude-answer");
  const { claudeSearchFallback } = await import("@/lib/search/claude-fallback");
  await askClaude("Hello, Claire Lang here, looking for a flat in Mersch", [], "en", { entries: [], faqs: [], properties: [] } as never, opts);
  await claudeSearchFallback("Pierre Weiss cherche maison Mersch", undefined, opts);
  const v = envoyes.map((e) => JSON.stringify((JSON.parse(e) as { messages: unknown }).messages)).join("\n");
  for (const x of ["Claire", "Lang", "Pierre", "Weiss"]) assert.ok(!v.includes(x), `${x} : ${v.slice(0, 240)}`);
});

await test("neutre A-2 : formules en minuscules, abregees, en/de/lb, sans apostrophe, avec particule ou faute de frappe", async () => {
  const { nettoyerTexteVisiteur } = await import("@/lib/ia/nettoyage");
  const { vocabulaireDuSite } = await import("@/lib/ia/vocabulaire");
  const voc = await vocabulaireDuSite();
  for (const t of ["mr mersch", "Hr. Mersch", "Fr. Wiltz", "Madam Mersch", "Mister Wiltz", "Här Mersch", "Madamm Wiltz", "je m appelle mersch", "Mein Name lautet Mersch", "nom de famille : Mersch", "ask Mersch", "landlord Mersch", "Besitzer Mersch", "de la part de Mersch", "Signé Mersch", "Monsieur de Wiltz", "je m'apelle Mersch"]) {
    const r = nettoyerTexteVisiteur(t, voc).toLowerCase();
    assert.ok(!r.includes("mersch") && !r.includes("wiltz"), `« ${t} » => « ${r} »`);
  }
  assert.match(nettoyerTexteVisiteur("je cherche une maison a Mersch", voc), /Mersch/, "une localite sans formule reste lisible");
});

await test("neutre A-3 : adresses de visiteur (cote, Strasse en deux mots, route, Grand-Rue) et arobase « chez ... point lu »", async () => {
  const { nettoyerTexteVisiteur } = await import("@/lib/ia/nettoyage");
  const { vocabulaireDuSite } = await import("@/lib/ia/vocabulaire");
  const voc = await vocabulaireDuSite();
  const cas: [string, string[]][] = [
    ["j'habite 10 cote d'Eich", ["eich"]],
    ["Ich wohne Luxemburger Strasse 12 in Mersch", ["luxemburger", "strasse 12"]],
    ["in der Route d'Esch 40", ["esch 40", "route d"]],
    ["j'habite au 26 Grand-Rue, Mersch", ["grand-rue"]],
  ];
  for (const [t, interdits] of cas) {
    const r = nettoyerTexteVisiteur(t, voc).toLowerCase();
    for (const x of interdits) assert.ok(!r.includes(x), `« ${t} » => « ${r} »`);
  }
  assert.ok(!nettoyerTexteVisiteur("ecrivez a exemple1 chez domaine-test point lu", voc).includes("exemple1"));
  assert.match(nettoyerTexteVisiteur("je cherche une place de parking a Mersch", voc), /place de parking/, "« place de parking » reste lisible");
});

await test("neutre A-4 : texte brut tronque recolle par un futur appel : bloque", async () => {
  envoyes.length = 0;
  const brut = "Kim habite 12 rue des Lilas et cherche une maison";
  const r = await appelerIA({ fonction: "recherche", champs: { phrase: brut }, composer: (p) => ({ consigne: "Rechercher.", messages: [{ role: "user", content: `${p.phrase}\n${brut.slice(0, brut.length - 3)}` }] }), maxTokens: 50 }, opts);
  assert.equal(r.ok, false);
  assert.equal(envoyes.length, 0);
});

// Serie 4 (26/12) : test depasse. Avant : nom signale et masque, l'appel
// partait. Maintenant : envoi bloque sur ce nom (barriere 1), zero appel.
await test("neutre A-5 : annonce, formules en/de/fr ajoutees : envoi bloque sur le nom", async () => {
  envoyes.length = 0;
  const { preparerEnvoi } = await import("@/lib/ia/passerelle");
  for (const t of ["Kontakt: Mersch", "Ansprechpartner: mersch.", "Verkäufer: mersch", "Vermieter Mersch", "Landlord Mersch", "Please ask Wiltz", "Visite avec Hr. Wiltz", "Madame d'Wiltz", "Joignez Mersch", "Téléphonez à Mersch", "Interlocuteur : Mersch"]) {
    const champs = { description: `Maison lumineuse. ${t}` };
    const p = await preparerEnvoi({ fonction: "traduction", champs });
    assert.ok(!p.ok && p.raison === "barriere_formule" && /mersch|wiltz/i.test(p.blocage?.mot ?? ""), `${t} => ${JSON.stringify(p)}`);
    assert.equal((await appelerIA({ fonction: "traduction", champs, composer: composerTrad, maxTokens: 50 } as never, opts)).ok, false, t);
  }
  assert.equal(envoyes.length, 0, "rien n'est parti");
});

await test("neutre A-6 : « Keller » signale sans masque ; un mot masque d'office est montre a Julien", async () => {
  const { preparerEnvoi } = await import("@/lib/ia/passerelle");
  const p = await preparerEnvoi({ fonction: "traduction", champs: { description: "Maison avec Keller et jardin a Mamer. Visite avec Corvalis." } });
  assert.ok(p.ok);
  const x = p as { propres: Record<string, string>; signales: { mot: string; raison: string; masque: boolean }[] };
  assert.match(x.propres.description, /Keller/);
  assert.ok(x.signales.some((g) => g.mot === "Keller" && !g.masque));
  assert.ok(x.signales.some((g) => g.mot === "Corvalis" && g.masque), "masque d'office, signale");
});

await test("neutre A-7 : changer un nom masque demande un nouvel accord", async () => {
  const { preparerEnvoi } = await import("@/lib/ia/passerelle");
  const a = await preparerEnvoi({ fonction: "traduction", champs: { description: "Visite avec Corvalis le samedi." } });
  const b = await preparerEnvoi({ fonction: "traduction", champs: { description: "Visite avec Vexmarel le samedi." } });
  assert.ok(a.ok && b.ok);
  assert.equal((a as { propres: Record<string, string> }).propres.description, (b as { propres: Record<string, string> }).propres.description, "meme texte envoye");
  assert.notEqual((a as { empreinte: string }).empreinte, (b as { empreinte: string }).empreinte);
});

await test("neutre B-1 : l'adresse montree a Julien est revérifiee a l'envoi", async () => {
  poserVendeurs();
  const a = await creer(B1, AF1, C1);
  assert.ok(a.ok);
  fiches.find((f) => f.id === C1)!.email = "exemple9@domaine-test.lu";
  const r = await (await G()).envoyerLien(supabaseService(), { bienId: B1, jeton: (a as { jeton: string }).jeton, affaireId: AF1, contactId: C1, emailVu: "exemple1@domaine-test.lu" } as never, NOW, { envoyer, contact } as never);
  assert.equal(r.ok, false);
  assert.equal(mails.length, 0);
});

await test("neutre B-2 : une demande ne se confirme plus apres la fin du mandat", async () => {
  poserVendeurs();
  const E = await import("@/lib/vendeur/espace");
  const a = await creer(B1, AF1, C1);
  const recus: { text: string }[] = [];
  const env = (async (m: { text: string }) => { recus.push(m); return { ok: true }; }) as never;
  const destinataire = (async () => ({ email: "exemple1@domaine-test.lu", langue: "fr" })) as never;
  assert.equal(await E.demanderAction(supabaseService(), (a as { jeton: string }).jeton, "prix", NOW, { envoyer: env, destinataire }), "ok");
  const jd = /confirmer\/([A-Za-z0-9_-]{43})/.exec(recus[0].text)![1];
  db.tables.crm_affaires.find((x) => x.id === AF1)!.statut = "acte_signe";
  const prevenu: string[] = [];
  const r = await E.confirmerDemande(supabaseService(), jd, NOW, { prevenir: (async (_t: string, l: string) => { prevenu.push(l); return 1; }) as never });
  assert.equal(r, null);
  assert.equal(prevenu.length, 0);
});

await test("neutre D-1 : adresses non exactes refusees (« 12 an Mamer », « rue 12 Luxembourg », « Wee 1 Mersch »...)", async () => {
  const { adresseValide } = await import("@/components/forms/estimate-questionnaire-logic");
  for (const x of ["12 an Mamer", "3 im Zentrum", "1 bei Luxembourg", "rue 12 Luxembourg", "Wee 1 Mersch", "Val 4 Hesperange", "Ring 5 Strassen"]) assert.equal(adresseValide(x), false, x);
  for (const x of ["12 rue de l'Exemple", "12 an der Uecht", "3 Um Bierg", "Luxemburger Strasse 12", "26 Grand-Rue", "15 Val Sainte-Croix"]) assert.equal(adresseValide(x), true, x);
});

console.log(`\n${ok} OK, ${ko} ECHEC`);
process.exit(ko ? 1 : 0);
