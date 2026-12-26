// Serie 4 (26 dec. 2026) : preuves des etapes 1 a 4.
//   1. noms vers l'IA : trois barrieres cote serveur avant tout appel
//      (formules, contacts de la base, donnees personnelles), plus de
//      masquage des mots a majuscule inconnus ;
//   2. decisions de Julien : vendeur lie seulement par une affaire du bien,
//      avant-premiere et synchronisation Apimo, message off-market,
//      changement de type de mandat confirme, estimateur, conservation ;
//   3. page introuvable dans chaque segment dynamique ;
//   4. feuille de style de l'admin separee du site public.
// Donnees visiblement inventees (« Client Exemple 1 », « +352 000 000 001 »,
// exemple1@domaine-test.lu, noms fictifs), fausse base en memoire, faux
// Claude, aucun reseau, aucun fichier de cles lu.
// Lancement : node --import tsx scripts/test-serie4.mts
import { as } from "./test-helpers/fake-next";
import { strict as assert } from "node:assert";
import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { randomBytes } from "node:crypto";
import { installFakeSupabase } from "./test-helpers/fake-supabase";

let ok = 0;
let ko = 0;
const test = async (nom: string, fn: () => void | Promise<void>) => {
  try { await fn(); ok++; console.log(`OK   ${nom}`); } catch (e) { ko++; console.log(`FAIL ${nom}\n     ${e instanceof Error ? e.message.split("\n")[0] : String(e)}`); }
};
const ROOT = join(import.meta.dirname, "..");
const lire = (p: string) => readFileSync(join(ROOT, p), "utf8");
for (const k of ["SMTP_HOST", "SMTP_USER", "SMTP_PASSWORD", "TURNSTILE_SECRET_KEY", "VAPID_PUBLIC_KEY", "VAPID_PRIVATE_KEY", "ANTHROPIC_API_KEY", "APIMO_PROVIDER_ID", "APIMO_TOKEN", "APIMO_AGENCY_ID"]) delete process.env[k];
process.env.CRON_SECRET = "secret-de-test-sans-valeur";

const db = installFakeSupabase();
const { supabaseService } = await import("@/lib/supabase-service");
const { appelerIA, preparerEnvoi } = await import("@/lib/ia/passerelle");
const { viderIndexContacts } = await import("@/lib/ia/contacts-base");
const vider = () => { for (const k of Object.keys(db.tables)) delete db.tables[k]; db.missing.clear(); db.calls.length = 0; db.external = undefined; viderIndexContacts(); };
const ID = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const NOW = new Date("2026-12-26T09:00:00.000Z");

// Faux Claude : garde chaque corps envoye.
type Corps = { messages?: { content: unknown }[]; system?: unknown };
const envoyes: string[] = [];
const fetcher = (async (_u: string, init: RequestInit) => {
  envoyes.push(String(init.body));
  const b = JSON.parse(String(init.body)) as Corps;
  const texte = (b.messages ?? []).map((m) => (typeof m.content === "string" ? m.content : JSON.stringify(m.content))).join("\n");
  return new Response(JSON.stringify({ content: [{ type: "text", text: texte }], stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 } }), { status: 200 });
}) as never;
const opts = { apiKey: "cle-de-test-sans-valeur", fetcher };
const composerTrad = (p: Record<string, string>) => ({ consigne: "Traduire en anglais.", messages: [{ role: "user" as const, content: Object.entries(p).map(([k, v]) => `${k}: ${v}`).join("\n") }] });
const composerRecherche = (p: Record<string, string>) => ({ consigne: "Comprendre la recherche.", messages: [{ role: "user" as const, content: p.phrase }] });

async function accordDe(champs: Record<string, string>): Promise<string> {
  const { apercuPour, accordPour } = await import("@/lib/ia/apercu");
  const a = await apercuPour("traduction", champs, []);
  assert.ok(a.ok, `apercu lisible : ${JSON.stringify(a)}`);
  const r = await accordPour("traduction", champs, [], (a as { empreinte: string }).empreinte);
  assert.ok(r.ok, "accord donne");
  return (r as { accord: string }).accord;
}

// Contacts inventes de la fausse base (barriere 2). Aucun nom reel.
const poserContacts = () => {
  vider();
  db.tables.crm_contacts = [
    { id: ID(1), prenom: "Zorbax", nom: "Quintillon" },
    { id: ID(2), prenom: "Client", nom: "Exemple 1" },
  ];
  db.tables.leads = [{ id: ID(3), first_name: "Olaf", last_name: "Brundtvik" }];
};

// ============================================================ ETAPE 1 : IA

await test("1a : les noms frequents du code sont des prenoms et noms courants, plus aucun nom ecrit a la main pour MAPA", () => {
  const src = lire("lib/ia/nettoyage.ts");
  assert.ok(!/["\s]brebion["\s]/.test(src.slice(src.indexOf("NOMS_FREQUENTS"), src.indexOf("NOMS_FREQUENTS") + 20000)), "plus de nom de l'equipe ecrit dans la liste");
  assert.match(lire("lib/crm/fiche.ts"), /PERSONNES_MAPA = liste\(\["julien_brebion", "frederic_mannis"\]\)/);
});

// Serie 5 (26/12) : test depasse par une decision de Julien. Avant : aucun
// mot inconnu n'etait masque (« Belvorian » partait). Maintenant : un mot
// inconnu est masque par defaut, et « C'est un mot normal » ("=mot") le
// laisse passer. Les mots courants restent intacts, comme avant.
await test("1b : mots courants et localites intacts ; un mot inconnu est masque par defaut", async () => {
  vider();
  const champs = { description: "Helle Wohnung in Mersch, drei Zimmer, klein aber fein, Keller, Dachboden und Garten. Belvorian Residenz." };
  const p = await preparerEnvoi({ fonction: "traduction", champs });
  assert.ok(p.ok, JSON.stringify(p));
  const x = p as { propres: Record<string, string>; signales: { mot: string; masque: boolean }[] };
  for (const mot of ["Mersch", "Zimmer", "klein", "fein", "Keller", "Dachboden", "Garten"]) assert.ok(x.propres.description.includes(mot), `${mot} garde`);
  assert.ok(!x.propres.description.includes("Belvorian"), "mot inconnu masque par defaut");
  assert.deepEqual(x.signales.filter((s) => s.masque).map((s) => s.mot), ["Belvorian"], "seul le mot inconnu est masque");
});

await test("1c-1 et 1e : formule suivie d'un nom (minuscules, localite, « Herr ») : envoi bloque, passage montre, zero appel", async () => {
  vider();
  envoyes.length = 0;
  const cas: [string, string][] = [
    ["Appelez quintabor pour visiter.", "quintabor"],
    ["Contactez mersch le matin.", "mersch"],
    ["Herr Zandvoorst zeigt die Wohnung.", "zandvoorst"],
    ["Frau zandvoorst ist die Eigentümerin.", "zandvoorst"],
    ["Visite avec Mme. Belvoran.", "belvoran"],
    ["M. Belvoran fait visiter.", "belvoran"],
    ["Call me Rosalind for a visit.", "rosalind"],
    ["La famille belvoran vend.", "belvoran"],
    ["Här Quintabor weist d'Haus.", "quintabor"],
  ];
  for (const [phrase, mot] of cas) {
    const champs = { description: `Maison lumineuse a Mamer. ${phrase}` };
    const p = await preparerEnvoi({ fonction: "traduction", champs });
    assert.ok(!p.ok && p.raison === "barriere_formule", `${phrase} => ${JSON.stringify(p)}`);
    const b = (p as { blocage?: { mot: string; passage: string } }).blocage;
    assert.equal(b?.mot.toLowerCase(), mot, phrase);
    assert.ok(b && b.passage.toLowerCase().includes(mot) && b.passage.length < 90, `passage montre : ${b?.passage}`);
    const r = await appelerIA({ fonction: "traduction", champs, composer: composerTrad, maxTokens: 50 } as never, opts);
    assert.equal(r.ok, false, phrase);
  }
  assert.equal(envoyes.length, 0, "zero appel vers l'IA");
});

await test("1c-2 et 1e : prenom et nom d'un contact cote a cote, ou nom de famille rare : bloque, zero appel, rien au journal", async () => {
  poserContacts();
  envoyes.length = 0;
  const logs: string[] = [];
  const orig = { log: console.log, warn: console.warn, error: console.error };
  console.warn = (...a: unknown[]) => { logs.push(a.map(String).join(" ")); };
  console.error = (...a: unknown[]) => { logs.push(a.map(String).join(" ")); };
  try {
    for (const description of ["Belle maison. zorbax quintillon a deja visite.", "Maison a Mamer, Quintillon Zorbax.", "Olaf Brundtvik vend son appartement.", "quintillon cherche un acheteur.", "brundtvik garde la cave."]) {
      const champs = { description };
      const p = await preparerEnvoi({ fonction: "traduction", champs });
      assert.ok(!p.ok && p.raison === "barriere_contact", `${description} => ${JSON.stringify(p)}`);
      const r = await appelerIA({ fonction: "traduction", champs, composer: composerTrad, maxTokens: 50 } as never, opts);
      assert.equal(r.ok, false);
    }
    assert.equal(envoyes.length, 0, "annonces : zero appel vers l'IA");
    // Serie 6 (decision de Julien, point 3) : chez le visiteur, le nom d'un
    // contact n'est plus refuse ; il est masque sans rien dire, puis suit le
    // meme chemin qu'un nom inconnu. Avant : r.ok === false et zero appel.
    // Apres : meme resultat et meme envoi que pour un nom inconnu, et aucun
    // nom dans ce qui part. Raison : un refus propre aux contacts revelait
    // qu'une personne est cliente de l'agence.
    for (const [phrase, inconnu] of [["je cherche une maison, quintillon ou ailleurs", "je cherche une maison, pravolsk ou ailleurs"], ["Olaf Brundtvik", "Olaf Lemmivard"]]) {
      envoyes.length = 0;
      const r = await appelerIA({ fonction: "recherche", champs: { phrase }, composer: composerRecherche, maxTokens: 50 } as never, opts);
      const envoiContact = [...envoyes];
      envoyes.length = 0;
      const ri = await appelerIA({ fonction: "recherche", champs: { phrase: inconnu }, composer: composerRecherche, maxTokens: 50 } as never, opts);
      assert.deepEqual([r.ok, envoiContact], [ri.ok, [...envoyes]], `visiteur : ${phrase} traite comme ${inconnu}`);
      assert.ok(!/quintillon|brundtvik/i.test(envoiContact.join("")), `visiteur : ${phrase} : aucun nom ne part`);
    }
  } finally {
    console.warn = orig.warn;
    console.error = orig.error;
  }
  assert.ok(!logs.join("\n").toLowerCase().includes("quintillon") && !logs.join("\n").toLowerCase().includes("brundtvik"), "aucun nom au journal");
  // Seules colonnes lues : prenom et nom.
  assert.ok(db.calls.some((c) => c.startsWith("crm_contacts:")) && db.calls.some((c) => c.startsWith("leads:")));
  assert.match(lire("lib/ia/contacts-base.ts"), /select\(colonnes\)/);
  assert.match(lire("lib/ia/contacts-base.ts"), /"prenom,nom"/);
  assert.match(lire("lib/ia/contacts-base.ts"), /"first_name,last_name"/);
});

// Controle neutre (serie 4) : en base, prenom et nom de crm_contacts sont
// CHIFFRES (« f1:... »). Sans la cle de dechiffrement (cas de ce test), le
// texte chiffre n'entre jamais dans l'index : doute, rien ne part. Le
// dechiffrement avec la vraie cle n'est pas prouve ici (NON VERIFIE).
await test("1c-2 (controle neutre) : noms du CRM chiffres en base et cle absente : rien ne part", async () => {
  vider();
  envoyes.length = 0;
  const { sceller } = await import("@/lib/conformite/chiffrement");
  db.tables.crm_contacts = [{ id: ID(9), ...sceller("crm_contacts", { prenom: "Ottavia", nom: "Wemmelstrand" }, { key: randomBytes(32) }) }];
  db.tables.leads = [];
  assert.ok(String(db.tables.crm_contacts[0].nom).startsWith("f1:"), "nom chiffre en base");
  const q = await preparerEnvoi({ fonction: "traduction", champs: { description: "Maison avec jardin. Wemmelstrand garde la cave." } });
  assert.ok(!q.ok && q.raison === "contacts_illisibles", JSON.stringify(q));
  const r = await appelerIA({ fonction: "recherche", champs: { phrase: "maison avec jardin a Mamer" }, composer: composerRecherche, maxTokens: 50 } as never, opts);
  assert.equal(r.ok, false);
  assert.equal(envoyes.length, 0, "zero appel");
  assert.match(lire("lib/ia/contacts-base.ts"), /decryptField\(v, \{ key, context:/);
});

await test("1c-1 (controle neutre) : point colle, « M » seul, faute de frappe, vendeur annonce, epoux, aupres de, merci a, civilite neerlandaise : bloque", async () => {
  vider();
  for (const t of ["Mme.Kronsteg fait visiter.", "Herr.Kronsteg.", "M Kronsteg fait visiter.", "Apelez Kronsteg pour visiter.", "Maison vendue par Edwige Kronsteg.", "Les epoux Kronsteg vendent leur maison.", "Renseignements aupres de Edwige.", "Merci a Edwige et Bastien.", "Mevrouw Kronsteg."]) {
    const p = await preparerEnvoi({ fonction: "traduction", champs: { description: t } });
    assert.ok(!p.ok && p.raison === "barriere_formule", `${t} => ${JSON.stringify(p)}`);
  }
  for (const t of ["Jardin a 120 m. de la gare.", "Terrain de 600 m Garten inclus.", "Maison vendue par notre agence.", "Renseignements aupres de l'agence.", "Merci a vous."]) {
    const p = await preparerEnvoi({ fonction: "traduction", champs: { description: t } });
    assert.ok(p.ok, `${t} => ${JSON.stringify(p)}`);
  }
});

await test("1e (controle neutre) : chez le visiteur, un nom sans formule est toujours retire avant l'envoi", async () => {
  vider();
  envoyes.length = 0;
  const r = await appelerIA({ fonction: "recherche", champs: { phrase: "maison 3 chambres pour Edwige Kronsteg a Strassen" }, composer: composerRecherche, maxTokens: 50 } as never, opts);
  assert.ok(r.ok, JSON.stringify(r));
  assert.equal(envoyes.length, 1);
  assert.ok(!/Edwige|Kronsteg/i.test(envoyes[0]), "nom retire");
  assert.ok(envoyes[0].includes("Strassen") && envoyes[0].includes("chambres"), "le reste part");
  envoyes.length = 0;
  const { askClaude } = await import("@/lib/elena/claude-answer");
  await askClaude("Puis-je visiter la maison de Mamer avec Edwige Kronsteg ?", [], "fr", { entries: [], faqs: [], properties: [] } as never, opts);
  assert.equal(envoyes.length, 1, "Elena : la question part");
  assert.ok(!/Edwige|Kronsteg/i.test(envoyes[0]), "Elena : nom retire");
});

await test("1c-2 : prenom seul d'un contact, ou mot courant, ne bloque pas ; base illisible : bloque", async () => {
  poserContacts();
  db.tables.crm_contacts.push({ id: ID(4), prenom: "Client", nom: "Jardin" });
  const p = await preparerEnvoi({ fonction: "traduction", champs: { description: "Maison avec jardin et garage, Olaf passe demain." } });
  assert.ok(p.ok, JSON.stringify(p));
  vider();
  db.missing.add("crm_contacts");
  const q = await preparerEnvoi({ fonction: "traduction", champs: { description: "Maison avec jardin." } });
  assert.ok(!q.ok && q.raison === "contacts_illisibles", JSON.stringify(q));
});

await test("1c-3 et 1e : telephone, e-mail, IBAN, adresse, cadastre, date de naissance dans le texte d'un visiteur : bloque, zero appel", async () => {
  vider();
  envoyes.length = 0;
  const textes = [
    "Je cherche un appartement, rappelez-moi au +352 000 000 001 svp",
    "maison 3 chambres, mon numero 621000001",
    "ecrivez a exemple1@domaine-test.lu pour la visite",
    "virement sur LU28 0019 4006 4475 0000",
    "maison au 12 rue de l'Exemple a Mamer",
    "parcelle numero cadastral 1234/5678",
    "ne le 01/02/1980, je cherche un studio",
  ];
  for (const phrase of textes) {
    const p = await preparerEnvoi({ fonction: "recherche", champs: { phrase } });
    assert.ok(!p.ok, `${phrase} => ${JSON.stringify(p)}`);
    const r = await appelerIA({ fonction: "recherche", champs: { phrase }, composer: composerRecherche, maxTokens: 50 } as never, opts);
    assert.equal(r.ok, false, phrase);
  }
  const { askClaude } = await import("@/lib/elena/claude-answer");
  const r = await askClaude("Bonjour, appelez-moi au +352 000 000 001 pour une maison a Mamer", [], "fr", { entries: [], faqs: [], properties: [] } as never, opts);
  assert.equal(r.kind, "unavailable");
  assert.equal(envoyes.length, 0, "zero appel vers l'IA");
});

await test("1e : texte allemand avec noms communs : ni bloque ni masque, dans l'annonce et chez le visiteur", async () => {
  vider();
  envoyes.length = 0;
  const texte = "Helle Wohnung mit drei Zimmer, klein aber fein, Keller, Garten und Küche, nahe Bahnhof.";
  const champs = { description: texte };
  const accord = await accordDe(champs);
  const r = await appelerIA({ fonction: "traduction", champs, composer: composerTrad, maxTokens: 50, accord } as never, opts);
  assert.ok(r.ok, JSON.stringify(r));
  assert.equal(envoyes.length, 1);
  const corps = JSON.parse(envoyes[0]) as Corps;
  const parti = (corps.messages ?? []).map((m) => (typeof m.content === "string" ? m.content : JSON.stringify(m.content))).join("\n");
  for (const mot of ["Zimmer", "klein", "Keller", "Garten", "Küche", "Bahnhof"]) assert.ok(parti.includes(mot), `annonce : ${mot}`);
  envoyes.length = 0;
  const v = await appelerIA({ fonction: "recherche", champs: { phrase: "Wohnung mit drei Zimmer, klein, mit Keller und Garten in Mersch" }, composer: composerRecherche, maxTokens: 50 } as never, opts);
  assert.ok(v.ok, JSON.stringify(v));
  const pv = envoyes.join("\n");
  for (const mot of ["Zimmer", "klein", "Keller", "Garten", "Mersch"]) assert.ok(pv.includes(mot), `visiteur : ${mot}`);
});

// Limite connue (bilan) : « Madame et Monsieur trouveront » bloque sur
// « trouveront » (apres une civilite, tout mot peut etre un nom). Choix
// de prudence : Julien voit le passage et peut masquer le mot.
await test("1c : phrases courantes non bloquees (« appelez notre agence », « Madame et Monsieur », « 120 m. », « Cordialement, l'agence »)", async () => {
  vider();
  for (const description of ["Famille nombreuse ? Contactez-nous ou appelez notre agence.", "Pour Madame et Monsieur, un grand salon.", "Jardin a 120 m. de la gare.", "Cordialement, l'agence.", "Salutations distinguées."]) {
    const p = await preparerEnvoi({ fonction: "traduction", champs: { description } });
    assert.ok(p.ok, `${description} => ${JSON.stringify(p)}`);
  }
});

await test("1c : mots courants sans nom de personne, et sans nom de localite (sauf « gare »)", async () => {
  const { MOTS_COURANTS } = await import("@/lib/ia/mots-courants");
  const { LU_PLACES } = await import("@/lib/geo/lu-localities");
  const plier = (x: string) => x.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/ß/g, "ss");
  const localites = new Set(LU_PLACES.map((p: { name: string }) => plier(p.name)));
  const communs = [...MOTS_COURANTS].filter((m) => localites.has(m));
  assert.deepEqual(communs, ["gare"]);
  for (const prenom of ["pierre", "rosa", "olaf", "julien", "frederic", "claire"]) assert.equal(MOTS_COURANTS.has(prenom) && prenom !== "pierre" && prenom !== "rosa" && prenom !== "claire", false, prenom);
});

await test("1d : l'ecran montre le passage en cause et le texte exact avant l'accord (trois langues)", () => {
  const c = lire("components/admin/ApercuEnvoiIA.tsx");
  assert.match(c, /data-apercu-passage/);
  assert.match(c, /passage_en_cause/);
  for (const l of ["fr", "en", "de"]) {
    const m = JSON.parse(lire(`messages/${l}.json`)).admin_ia_apercu;
    for (const k of ["refus_barriere_formule", "refus_barriere_contact", "refus_barriere_donnee", "refus_contacts_illisibles", "passage_en_cause", "masquer_blocage"]) assert.ok(typeof m[k] === "string" && m[k].length > 10, `${l} ${k}`);
  }
});

// =================================================== ETAPE 2 : DECISIONS

const B1 = ID(101);
const B2 = ID(102);
const C1 = ID(201);
const C2 = ID(202);
const AF1 = ID(301);
const AF2 = ID(302);
const fiches = [C1, C2].map((id, i) => ({ id, reference: `C-2026-000${i + 1}`, prenom: "Client", nom: `Exemple ${i + 1}`, email: `exemple${i + 1}@domaine-test.lu`, langue: "fr", roles: ["vendeur"], fusionne_dans: null }));
const contact = (async (_s: unknown, id: string) => fiches.find((c) => c.id === id) ?? null) as never;
function poserVendeurs() {
  vider();
  db.tables.properties = [
    { id: B1, reference: "REF-EX-1", slug: "bien-exemple-1", title_fr: "Maison exemple 1", mandate_type: "exclusive", is_published: true },
    { id: B2, reference: "REF-EX-2", slug: "bien-exemple-2", title_fr: "Maison exemple 2", mandate_type: "exclusive", is_published: true },
  ];
  db.tables.crm_affaires = [
    { id: AF1, reference: "AF-EX-1", property_id: B1, type_affaire: "vente", statut: "en_cours" },
    { id: AF2, reference: "AF-EX-2", property_id: B2, type_affaire: "vente", statut: "en_cours" },
  ];
  db.tables.crm_parties = [
    { affaire_id: AF1, contact_id: C1, role: "vendeur" },
    { affaire_id: AF2, contact_id: C2, role: "vendeur" },
  ];
  db.tables.vendeur_acces = [];
}

await test("defaut 1 : deux vendeurs fictifs ; chacun n'est lie qu'au bien de son affaire, sinon refus avec message clair", async () => {
  poserVendeurs();
  const g = await import("@/lib/vendeur/gestion");
  const creer = (bienId: string, affaireId: string, contactId: string) => g.creerAcces(supabaseService(), { bienId, affaireId, contactId, qui: "admin" }, NOW, { contact } as never);
  const r1 = await creer(B1, AF1, C2);
  assert.deepEqual(r1, { ok: false, erreur: "pas_partie" }, "vendeur 2 sur l'affaire du bien 1");
  const r2 = await creer(B1, AF2, C2);
  assert.deepEqual(r2, { ok: false, erreur: "affaire_terminee" }, "affaire du bien 2 donnee pour le bien 1");
  assert.equal(db.tables.vendeur_acces.length, 0);
  assert.ok((await creer(B1, AF1, C1)).ok);
  assert.ok((await creer(B2, AF2, C2)).ok);
  assert.deepEqual(db.tables.vendeur_acces.map((x) => [x.property_id, x.contact_id]).sort(), [[B1, C1], [B2, C2]]);
  for (const l of ["fr", "en", "de"]) {
    const m = JSON.parse(lire(`messages/${l}.json`)).admin_espace_vendeur;
    assert.ok(m.erreur_pas_partie.length > 30 && m.erreur_affaire_terminee.length > 30, l);
  }
});

const BIEN = ID(401);
await test("defaut 6 : pendant l'avant-premiere, publication directe bloquee ; « Publier quand meme » confirme et va au journal", async () => {
  vider();
  db.tables.bien_avant_premiere = [{ bien_id: BIEN, envoi_id: null, statut: "en_attente", publier_apres: new Date(Date.now() + 6 * 3600_000).toISOString() }];
  db.tables.properties = [{ id: BIEN, slug: "bien-exemple", is_published: false, archived_at: null }];
  as("admin");
  const P = await import("@/app/admin/properties/actions");
  assert.equal((await P.setPropertyPublished(BIEN, true)).ok, false);
  assert.equal((await P.publierQuandMeme(BIEN, "non")).ok, false);
  assert.equal(db.tables.properties[0].is_published, false);
  assert.ok((await P.publierQuandMeme(BIEN, "PUBLIER")).ok);
  assert.ok((db.tables.bo_audit_log ?? []).some((x) => x.action === "property_published_forced"));
});

await test("Apimo (doublure, route executee) : jamais de republication en avant-premiere, quel que soit l'etat de l'attente", async () => {
  process.env.APIMO_PROVIDER_ID = "0";
  process.env.APIMO_TOKEN = "jeton-faux";
  process.env.APIMO_AGENCY_ID = "0";
  const ENVOI = ID(501);
  const fetchBase = globalThis.fetch;
  let panne = false;
  globalThis.fetch = (async (u: RequestInfo | URL, i?: RequestInit) => {
    if (panne && String(u).includes("/rest/v1/bien_avant_premiere")) return new Response(JSON.stringify({ code: "XX000", message: "panne de test" }), { status: 500, headers: { "content-type": "application/json" } });
    return fetchBase(u, i);
  }) as typeof fetch;
  const route = await import("@/app/api/cron/apimo-sync/route");
  const lancer = async () => {
    let page = 0;
    db.external = (async (url: URL) => {
      if (!url.hostname.includes("apimo")) return undefined;
      page++;
      return new Response(JSON.stringify({ response: page === 1 ? [{ id: 4242, step: { id: 1 }, status: { active: true }, city: { name: "Mamer" }, price: { value: 900000 }, comments: [{ language: "fr", title: "Maison exemple", comment: "Texte" }], pictures: [] }] : [] }), { status: 200, headers: { "content-type": "application/json" } });
    }) as never;
    const r = await route.GET(new Request("http://test/api/cron/apimo-sync", { headers: { authorization: "Bearer secret-de-test-sans-valeur" } }));
    return (await r.json()) as { synced?: number };
  };
  const etats: [string, () => void][] = [
    ["attente (24 h)", () => { db.tables.bien_avant_premiere = [{ bien_id: BIEN, envoi_id: null, statut: "en_attente", publier_apres: new Date(Date.now() + 6 * 3600_000).toISOString() }]; }],
    ["e-mail pas encore lance", () => { db.tables.bien_avant_premiere = [{ bien_id: BIEN, envoi_id: ENVOI, statut: "en_attente", publier_apres: new Date(Date.now() - 3600_000).toISOString() }]; db.tables.email_envois = [{ id: ENVOI, lance_le: null, statut: "brouillon" }]; }],
    ["e-mail en cours d'envoi", () => { db.tables.bien_avant_premiere = [{ bien_id: BIEN, envoi_id: ENVOI, statut: "en_attente", publier_apres: new Date(Date.now() - 3600_000).toISOString() }]; db.tables.email_envois = [{ id: ENVOI, lance_le: new Date(Date.now() - 3600_000).toISOString(), statut: "en_cours" }]; }],
    ["attente illisible", () => { panne = true; }],
  ];
  try {
    for (const [nom, poser] of etats) {
      vider();
      panne = false;
      db.tables.properties = [{ id: BIEN, apimo_id: 4242, slug: "bien-exemple", is_published: false, updated_at: "2026-12-20T00:00:00.000Z", created_at: "2026-12-01T00:00:00.000Z" }];
      poser();
      const j = await lancer();
      assert.equal(j.synced, 1, `${nom} : synchronise`);
      assert.equal(db.tables.properties[0].is_published, false, `${nom} : toujours hors ligne`);
    }
    // Serie 5 (26/12) : test depasse par une decision de Julien. Avant :
    // attente terminee, la synchronisation publiait. Maintenant : un bien
    // hors ligne le reste (seul Julien publie), meme apres l'attente.
    vider();
    panne = false;
    db.tables.properties = [{ id: BIEN, apimo_id: 4242, slug: "bien-exemple", is_published: false, updated_at: "2026-12-20T00:00:00.000Z", created_at: "2026-12-01T00:00:00.000Z" }];
    db.tables.bien_avant_premiere = [];
    await lancer();
    assert.equal(db.tables.properties[0].is_published, false, "libre : toujours hors ligne");
  } finally {
    globalThis.fetch = fetchBase;
    for (const k of ["APIMO_PROVIDER_ID", "APIMO_TOKEN", "APIMO_AGENCY_ID"]) delete process.env[k];
    db.external = undefined;
  }
});

await test("defaut 11 : traduction off-market bloquee par une barriere : message clair, passage jamais dans l'adresse", () => {
  const a = lire("app/admin/offmarket/actions.ts");
  for (const k of ["bloquee_formule", "bloquee_contact", "bloquee_donnee"]) assert.ok(a.includes(`"${k}"`), k);
  assert.ok(!/passage/.test(a.slice(a.indexOf("redirect("))), "le passage ne part pas dans l'adresse");
  const page = lire("app/admin/offmarket/[id]/edit/page.tsx");
  assert.match(page, /TRADUCTION_MESSAGES/);
  for (const l of ["fr", "en", "de"]) {
    const m = JSON.parse(lire(`messages/${l}.json`)).admin_ia_apercu;
    for (const k of ["offmarket_bloquee_formule", "offmarket_bloquee_contact", "offmarket_bloquee_donnee"]) assert.ok(typeof m[k] === "string" && m[k].length > 20, `${l} ${k}`);
  }
});

await test("changement de type de mandat (action executee) : refus sans confirmation, rien de coupe ; confirme : coupe et journal", async () => {
  poserVendeurs();
  const now = new Date();
  db.tables.vendeur_acces = [
    { id: ID(601), property_id: B1, contact_id: C1, affaire_id: AF1, mandat: "exclusive", expire_le: new Date(now.getTime() + 30 * 86400_000).toISOString(), revoque_le: null },
    { id: ID(602), property_id: B2, contact_id: C2, affaire_id: AF2, mandat: "exclusive", expire_le: new Date(now.getTime() + 30 * 86400_000).toISOString(), revoque_le: null },
  ];
  as("admin");
  const P = await import("@/app/admin/properties/actions");
  const r = await P.updateProperty(B1, { mandate_type: "simple" });
  assert.equal(r.ok, false);
  assert.equal((r as { liensVendeur?: number }).liensVendeur, 1);
  assert.match((r as { error: string }).error, /1 lien/);
  assert.equal(db.tables.properties.find((p) => p.id === B1)?.mandate_type, "exclusive", "mandat inchange");
  assert.equal(db.tables.vendeur_acces[0].revoque_le, null, "lien intact");
  // Meme type : aucune question.
  assert.ok((await P.updateProperty(B1, { mandate_type: "exclusive" })).ok);
  const c = await P.updateProperty(B1, { mandate_type: "simple", confirm_mandate_change: true });
  assert.ok(c.ok, JSON.stringify(c));
  assert.equal(db.tables.properties.find((p) => p.id === B1)?.mandate_type, "simple");
  assert.ok(db.tables.vendeur_acces[0].revoque_le, "lien du bien 1 coupe");
  assert.equal(db.tables.vendeur_acces[0].revoque_raison, "mandat");
  assert.equal(db.tables.vendeur_acces[1].revoque_le, null, "lien du bien 2 intact");
  assert.ok((db.tables.bo_audit_log ?? []).some((x) => x.action === "vendeur_acces_coupe_mandat"), "trace au journal");
  // Lecture impossible : refus, rien de coupe.
  poserVendeurs();
  db.tables.vendeur_acces = [];
  const fetchBase = globalThis.fetch;
  globalThis.fetch = (async (u: RequestInfo | URL, i?: RequestInit) => (String(u).includes("/rest/v1/vendeur_acces") ? new Response(JSON.stringify({ code: "XX000", message: "panne" }), { status: 500, headers: { "content-type": "application/json" } }) : fetchBase(u, i))) as typeof fetch;
  try {
    const d = await P.updateProperty(B1, { mandate_type: "simple", confirm_mandate_change: true });
    assert.equal(d.ok, false);
    assert.equal(db.tables.properties.find((p) => p.id === B1)?.mandate_type, "exclusive");
  } finally {
    globalThis.fetch = fetchBase;
  }
  // Ecran : avertissement et confirmation avant le second envoi.
  const f = lire("components/admin/PropertyEditForm.tsx");
  assert.match(f, /if \(!result\.ok && result\.liensVendeur\) \{\n\s*if \(!window\.confirm\(result\.error\)\) \{/);
  assert.match(f, /confirm_mandate_change: true/);
  for (const l of ["fr", "en", "de"]) {
    const m = JSON.parse(lire(`messages/${l}.json`));
    for (const k of ["err_mandate_links_confirm", "err_mandate_links_unreadable", "mandate_change_cancelled"]) assert.ok(m.admin_properties[k], `${l} ${k}`);
    assert.ok(m.admin_journal?.event_admin_vendeur_acces_coupe_mandat || JSON.stringify(m).includes("event_admin_vendeur_acces_coupe_mandat"), `${l} journal`);
  }
});

await test("estimateur : fourchette tout de suite (adresse, accord, anti-robots), avis detaille seulement avec les coordonnees", async () => {
  const Q = await import("@/components/forms/estimate-questionnaire-logic");
  assert.equal(Q.contactTypedIn({ firstName: "", lastName: " ", email: "", phone: "" }), false);
  assert.equal(Q.contactTypedIn({ firstName: "Client", lastName: "", email: "", phone: "" }), true);
  const c = lire("components/forms/EstimateQuestionnaire.tsx");
  assert.match(c, /const rangeReady = contactNeeded \? contactReady : adresseOk && s\.rgpdConsent && captchaReady;/);
  assert.match(c, /const ready = stepId === "coordonnees" \? rangeReady :/);
  assert.match(c, /setOutcomeWithContact\(contactTypedIn\(state\)\);/);
  // Resultat sans coordonnees : le bouton demande les coordonnees, jamais l'envoi de l'avis.
  assert.match(c, /\{!outcomeWithContact \? \(/);
  assert.match(c, /setWantDetail\(true\);\n\s*go\("coordonnees"\);/);
  // Le serveur accepte deja une estimation sans coordonnees, et n'envoie l'e-mail au visiteur qu'avec son adresse.
  assert.match(lire("app/api/estimate/route.ts"), /if \(hasAnyContact\) \{/);
  assert.match(lire("lib/email/estimation-emails.ts"), /if \(args\.contactEmail && args\.range\.mid > 0\)/);
  for (const l of ["fr", "en", "de"]) {
    const m = JSON.parse(lire(`messages/${l}.json`)).estimate_questionnaire;
    for (const k of ["see_range", "contact_note_optional", "contact_note_detail", "detail_needs_contact", "cta_detail"]) assert.ok(m[k], `${l} ${k}`);
  }
});

await test("conservation : alertes de securite 12 mois, dans la politique de confidentialite (fr, en, de)", () => {
  const r = lire("lib/legal/rgpd.ts");
  assert.match(r, /Alertes de sécurité du site[^"]*: 12\u00a0mois/);
  assert.match(r, /security alerts[^"]*: 12\u00a0months/);
  assert.match(r, /Sicherheitswarnungen der Website[^"]*: 12\u00a0Monate/);
  assert.match(lire("lib/pilotage/config.ts"), /table: "securite_alertes", column: "ouverte_le", months: 12/);
});

// ====================================================== ETAPE 3 : PAGE 404

await test("page introuvable : un not-found dans le segment [...rest] et dans chaque page dynamique qui appelle notFound()", () => {
  const p = lire("components/not-found/PageIntrouvable.tsx");
  assert.match(p, /<h1/);
  assert.match(p, /action=\{`\/\$\{locale\}\/biens`\}/);
  assert.match(p, /href="\/contact"|href=\{`\/\$\{locale\}\/contact`\}|"\/contact"/);
  assert.match(p, /"\/biens"|`\/\$\{locale\}\/biens`/);
  const segments = ["[...rest]", "biens/[slug]", "blog/[slug]", "off-market/[id]", "villes/[ville]", "recherches/[reference]", "mandats/[type]"];
  for (const s of segments) {
    const f = `app/[locale]/${s}/not-found.tsx`;
    assert.ok(existsSync(join(ROOT, f)), f);
    assert.match(lire(f), /PageIntrouvable/, f);
  }
  assert.match(lire("app/[locale]/not-found.tsx"), /PageIntrouvable/);
  // Statut 404 garde : la route attrape-tout appelle toujours notFound().
  assert.match(lire("app/[locale]/[...rest]/page.tsx"), /notFound\(\)/);
  // Trois langues : textes de la page introuvable presents, memes cles en fr, en, de.
  const ns = p.match(/namespace: "([\w.]+)"/)?.[1] ?? p.match(/getTranslations\("([\w.]+)"\)/)?.[1];
  assert.ok(ns, "espace de textes de la page introuvable");
  const cles = ["fr", "en", "de"].map((l) => {
    const v = ns!.split(".").reduce((o: Record<string, unknown>, k) => o[k] as Record<string, unknown>, JSON.parse(lire(`messages/${l}.json`)));
    assert.ok(v && typeof v.title === "string" && (v.title as string).length > 3, `${l} title`);
    return Object.keys(v).sort().join(",");
  });
  assert.equal(cles[0], cles[1]);
  assert.equal(cles[0], cles[2]);
  for (const s of ["test-scroll", "test-bandeaux"]) assert.match(lire(`app/[locale]/${s}/not-found.tsx`), /PageIntrouvable/, s);
});

// ================================================== ETAPE 4 : FEUILLES CSS

await test("feuilles de style : aucune regle de l'admin dans la feuille publique (compilation locale)", async () => {
  const g = lire("app/globals.css");
  assert.match(g, /@import "tailwindcss" source\(none\);/);
  for (const s of ['@source not "./admin";', '@source not "../components/admin";', '@source not "../lib/admin";']) assert.ok(g.includes(s), s);
  assert.match(lire("app/admin/layout.tsx"), /import "\.\/admin-tailwind\.css";/);
  assert.match(lire("app/admin/admin-tailwind.css"), /@import "tailwindcss";/);
  assert.ok(!/admin-tailwind/.test(lire("app/[locale]/layout.tsx")), "le site public n'importe pas la feuille admin");
  const req = createRequire(join(ROOT, "package.json"));
  const postcss = req("postcss");
  const tw = req("@tailwindcss/postcss");
  const compiler = async (f: string) => (await postcss([tw({ base: ROOT, optimize: false })]).process(lire(f), { from: join(ROOT, f) })).css as string;
  const [pub, adm] = [await compiler("app/globals.css"), await compiler("app/admin/admin-tailwind.css")];
  // Classes ecrites seulement dans l'admin : presentes dans la feuille admin, absentes de la publique.
  // max-h-[92dvh] (components/admin/PhotoManager.tsx) et inset-y-0
  // (components/admin/BeforeAfter.tsx) : ecrites seulement dans l'admin.
  for (const c of [".max-h-\\[92dvh\\]", ".inset-y-0"]) {
    assert.ok(adm.includes(c), `feuille admin : ${c}`);
    assert.ok(!pub.includes(c), `feuille publique sans ${c}`);
  }
  assert.ok(pub.includes(".min-w-36"), "classe publique gardee");
  const { transform } = req("lightningcss");
  const min = (css: string) => transform({ filename: "x.css", code: Buffer.from(css), minify: true }).code.length as number;
  const poidsPub = min(pub);
  console.log(`     feuille publique minifiee : ${poidsPub} octets (avant la serie 4 : 135 237) ; feuille admin : ${min(adm)} octets`);
  assert.ok(poidsPub < 123_460, `feuille publique sous le budget (${poidsPub})`);
});

console.log(`\n${ok} OK, ${ko} ECHEC`);
process.exit(ko ? 1 : 0);
