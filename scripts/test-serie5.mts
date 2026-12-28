// Serie 5 (26 dec. 2026) : preuves des points 1 a 5.
//   1. mot inconnu d'une annonce masque par defaut ; « C'est un mot normal »
//      le laisse passer, mot par mot, sans jamais lever les trois barrieres ;
//   2. nom de famille d'un contact qui est aussi une localite du Luxembourg ;
//   3. visiteurs : vocabulaire ferme et accord RGPD de l'estimateur inchanges ;
//   4. Apimo : un bien nouveau n'est jamais publie directement ;
//   5. vitesse de la barriere 2 (noms dechiffres une fois, memoire 5 minutes).
// Noms visiblement inventes, fausse base en memoire, faux Claude, aucun
// reseau, cle de chiffrement creee en memoire, aucun fichier de cles lu.
// Lancement : node --import tsx scripts/test-serie5.mts
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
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
for (const k of ["SMTP_HOST", "SMTP_USER", "SMTP_PASSWORD", "TURNSTILE_SECRET_KEY", "ANTHROPIC_API_KEY", "APIMO_PROVIDER_ID", "APIMO_TOKEN", "APIMO_AGENCY_ID"]) delete process.env[k];
process.env.CRON_SECRET = "secret-de-test-sans-valeur";

const db = installFakeSupabase();
const { appelerIA, preparerEnvoi } = await import("@/lib/ia/passerelle");
const { apercuPour, accordPour, lireMasques } = await import("@/lib/ia/apercu");
const { indexDesContacts, viderIndexContacts } = await import("@/lib/ia/contacts-base");
const { barrieres, indexerContacts, estLocaliteLu } = await import("@/lib/ia/barrieres");
const vider = () => { for (const k of Object.keys(db.tables)) delete db.tables[k]; db.missing.clear(); db.calls.length = 0; db.external = undefined; viderIndexContacts(); };
const ID = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

// Faux Claude : garde chaque corps envoye et renvoie le texte recu.
type Corps = { messages?: { content: unknown }[] };
const envoyes: string[] = [];
const fetcher = (async (_u: string, init: RequestInit) => {
  envoyes.push(String(init.body));
  const b = JSON.parse(String(init.body)) as Corps;
  const texte = (b.messages ?? []).map((m) => (typeof m.content === "string" ? m.content : JSON.stringify(m.content))).join("\n");
  return new Response(JSON.stringify({ content: [{ type: "text", text: texte }], stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 } }), { status: 200 });
}) as never;
const opts = { apiKey: "cle-de-test-sans-valeur", fetcher };
const composerTrad = (p: Record<string, string>) => ({ consigne: "Traduire en anglais.", messages: [{ role: "user" as const, content: Object.entries(p).map(([k, v]) => `${k}: ${v}`).join("\n") }] });

// Envoi complet comme depuis l'ecran : apercu, accord, appel.
async function envoyer(champs: Record<string, string>, masques: string[]) {
  const a = await apercuPour("traduction", champs, masques);
  if (!a.ok) return { apercu: a, appel: null };
  const acc = await accordPour("traduction", champs, masques, a.empreinte);
  assert.ok(acc.ok, "accord donne");
  envoyes.length = 0;
  const appel = await appelerIA({ fonction: "traduction", champs, masques, accord: (acc as { accord: string }).accord, composer: composerTrad, maxTokens: 200 } as never, opts);
  return { apercu: a, appel };
}

// ============================================================ POINT 1

await test("1 : mot inconnu masque par defaut ; l'apercu est exactement le texte envoye ; le mot reprend sa place au retour", async () => {
  vider();
  const champs = { description: "Belle maison a Mamer. Residence Belvorian, jardin et garage." };
  const { apercu, appel } = await envoyer(champs, []);
  assert.ok(apercu.ok && appel?.ok, JSON.stringify(appel));
  const texte = apercu.champs[0].texte;
  assert.ok(!texte.includes("Belvorian") && /\[\[R1\]\]/.test(texte), `masque : ${texte}`);
  assert.deepEqual(apercu.signales.filter((s) => s.masque).map((s) => [s.mot, s.raison]), [["Belvorian", "inconnu"]]);
  assert.equal(envoyes.length, 1);
  assert.ok(!envoyes[0].includes("Belvorian"), "le mot n'est pas parti");
  assert.ok(JSON.parse(envoyes[0]).messages[0].content.includes(`description: ${texte}`), "texte envoye = texte de l'apercu");
  assert.ok(appel.text.includes("Residence Belvorian, jardin"), "mot remis a sa place exacte au retour");
  assert.ok(!appel.text.includes("[[R"), "aucun repere restant");
});

await test("1 : « C'est un mot normal » (\"=mot\") laisse passer ce mot seul ; texte de l'apercu = texte envoye ; nouvel accord exige", async () => {
  vider();
  const champs = { description: "Residence Belvorian a Mamer, quartier Tamberlix." };
  const sans = await apercuPour("traduction", champs, []);
  assert.ok(sans.ok);
  assert.deepEqual(sans.signales.filter((s) => s.masque).map((s) => s.mot).sort(), ["Belvorian", "Tamberlix"]);
  const { apercu, appel } = await envoyer(champs, ["=Belvorian"]);
  assert.ok(apercu.ok && appel?.ok, JSON.stringify(appel));
  const texte = apercu.champs[0].texte;
  assert.ok(texte.includes("Belvorian") && !texte.includes("Tamberlix"), `seul le mot choisi passe : ${texte}`);
  assert.ok(apercu.signales.some((s) => s.mot === "Belvorian" && s.raison === "inconnu" && !s.masque), "signale, non masque");
  assert.ok(JSON.parse(envoyes[0]).messages[0].content.includes(`description: ${texte}`), "texte envoye = texte de l'apercu");
  assert.ok(appel.text.includes("Residence Belvorian a Mamer, quartier Tamberlix."), "retour complet");
  // L'accord donne pour le texte masque ne vaut pas pour le texte libere.
  const acc = await accordPour("traduction", champs, [], sans.empreinte);
  assert.ok(acc.ok);
  const r = await appelerIA({ fonction: "traduction", champs, masques: ["=Belvorian"], accord: (acc as { accord: string }).accord, composer: composerTrad, maxTokens: 50 } as never, opts);
  assert.equal(r.ok, false, "accord d'un autre texte refuse");
  // Choix recus de l'ecran : "=mot" valable, rien d'autre.
  assert.deepEqual(lireMasques(["=Belvorian", "=", "==x", "=exemple1@domaine-test.lu", "Tamberlix"]), ["=Belvorian", "Tamberlix"]);
});

await test("1 : le bouton ne fait jamais passer un nom de contact, un telephone, un e-mail, un IBAN ou une adresse", async () => {
  vider();
  db.tables.crm_contacts = [{ id: ID(1), prenom: "Zorbax", nom: "Quintillon" }];
  db.tables.leads = [];
  envoyes.length = 0;
  const cas: [string, string[], string][] = [
    ["Maison a Mamer, quintillon a deja visite.", ["=quintillon", "=Quintillon"], "barriere_contact"],
    ["Zorbax Quintillon vend sa maison a Mamer.", ["=Zorbax", "=Quintillon"], "barriere_contact"],
    ["Visite avec Madame Belvorian a Mamer.", ["=Belvorian"], "barriere_formule"],
    ["Appeler le 621 000 001 pour visiter.", ["=Appeler", "=621 000 001"], "barriere_donnee"],
    ["Ecrire a exemple1@domaine-test.lu pour visiter.", ["=exemple1", "=domaine-test.lu"], "barriere_donnee"],
    ["Virement sur LU28 0019 4006 4475 0000.", ["=LU28 0019 4006 4475 0000", "=Virement"], "barriere_donnee"],
    ["Maison situee 12 rue Belvorian a Mamer.", ["=Belvorian", "=rue Belvorian"], "barriere_donnee"],
  ];
  for (const [description, masques, raison] of cas) {
    const p = await preparerEnvoi({ fonction: "traduction", champs: { description }, masques });
    assert.ok(!p.ok && p.raison === raison, `${description} => ${JSON.stringify(p.ok ? "ok" : p.raison)}`);
    const a = await apercuPour("traduction", { description }, masques);
    assert.equal(a.ok, false, "apercu bloque");
    const r = await appelerIA({ fonction: "traduction", champs: { description }, masques, accord: null, composer: composerTrad, maxTokens: 50 } as never, opts);
    assert.equal(r.ok, false);
  }
  assert.equal(envoyes.length, 0, "zero appel");
});

await test("1 : \"=mot\" ne vaut que pour un mot inconnu (pas apres une formule, pas un nom frequent, pas un mot masque par Julien)", async () => {
  vider();
  // Nom frequent en minuscules : masque, meme declare normal.
  const p1 = await preparerEnvoi({ fonction: "traduction", champs: { description: "Maison a Mamer, le jardin de dupont est grand." }, masques: ["=dupont"] });
  assert.ok(p1.ok, JSON.stringify(p1));
  assert.ok(!p1.propres.description.includes("dupont"), "nom frequent toujours masque");
  // Mot masque par Julien et declare normal a la fois : le masque l'emporte.
  const p2 = await preparerEnvoi({ fonction: "traduction", champs: { description: "Residence Belvorian a Mamer." }, masques: ["Belvorian", "=Belvorian"] });
  assert.ok(p2.ok && !p2.propres.description.includes("Belvorian"), "masque choisi garde");
});

await test("1 : ecran : bouton « C'est un mot normal » pour un mot inconnu masque, « Masquer a nouveau » ensuite (trois langues)", () => {
  const c = lire("components/admin/ApercuEnvoiIA.tsx");
  assert.match(c, /data-apercu-mot-normal/);
  assert.match(c, /data-apercu-remasquer/);
  assert.match(c, /changer\(`=\$\{mot\}`, oui\)/);
  const attendus: Record<string, string> = { fr: "C'est un mot normal", en: "This is a normal word", de: "Das ist ein normales Wort" };
  for (const l of ["fr", "en", "de"]) {
    const m = JSON.parse(lire(`messages/${l}.json`)).admin_ia_apercu;
    assert.equal(m.mot_normal, attendus[l], l);
    assert.ok(m.remasquer && !/[\u2013\u2014]/.test(m.mot_normal + m.remasquer + m.intro + m.raison_inconnu), `${l} : textes sans tiret long`);
  }
});

// ============================================================ POINT 2

await test("2 : nom de contact qui est une localite : ne bloque plus seul ; bloque a cote du prenom, apres une civilite ou une formule", async () => {
  vider();
  db.tables.crm_contacts = [{ id: ID(1), prenom: "Ottavia", nom: "Bertrange" }, { id: ID(2), prenom: "Zorbax", nom: "Quintillon" }];
  db.tables.leads = [{ id: ID(3), first_name: "Kasimir", last_name: "Mamer" }];
  assert.ok(estLocaliteLu(["bertrange"]) && estLocaliteLu(["mamer"]) && !estLocaliteLu(["quintillon"]));
  for (const description of ["Maison a Bertrange, proche de Mamer.", "Bertrange : appartement lumineux.", "Kasimir est un prenom, Mamer une commune."]) {
    const p = await preparerEnvoi({ fonction: "traduction", champs: { description } });
    assert.ok(p.ok, `${description} => ${JSON.stringify(p.ok ? "ok" : p.raison)}`);
  }
  const bloques: [string, string][] = [
    ["Ottavia Bertrange vend sa maison.", "barriere_contact"],
    ["Maison de Bertrange Ottavia, a Mamer.", "barriere_contact"],
    ["Kasimir Mamer a deja visite.", "barriere_contact"],
    ["Visite avec Madame Bertrange.", "barriere_formule"],
    ["Contactez Bertrange pour visiter.", "barriere_formule"],
    ["Herr Mamer verkauft.", "barriere_formule"],
    ["Quintillon vend sa maison.", "barriere_contact"],
  ];
  for (const [description, raison] of bloques) {
    const p = await preparerEnvoi({ fonction: "traduction", champs: { description } });
    assert.ok(!p.ok && p.raison === raison, `${description} => ${JSON.stringify(p.ok ? "ok" : p.raison)}`);
  }
  // Serie 6 (decision de Julien, point 3, puis controle neutre) : chez le
  // visiteur, la paire ne bloque plus. Avant : rv.ok === false et zero appel.
  // Apres : un appel, exactement le meme que si Ottavia Bertrange n'etait pas
  // cliente ; « Ottavia » est retire, « Bertrange » et « Mamer » restent comme
  // localites. Raison : un refus ou un envoi propre aux contacts revelait
  // qu'une personne est cliente de l'agence.
  const phraseV = "Ottavia Bertrange cherche a Mamer";
  const composerV = (p: Record<string, string>) => ({ consigne: "x", messages: [{ role: "user" as const, content: p.phrase }] });
  envoyes.length = 0;
  const rv = await appelerIA({ fonction: "recherche", champs: { phrase: phraseV }, composer: composerV, maxTokens: 50 } as never, opts);
  const envoiClient = [...envoyes];
  db.tables.crm_contacts = [{ id: ID(2), prenom: "Zorbax", nom: "Quintillon" }];
  viderIndexContacts();
  envoyes.length = 0;
  const rn = await appelerIA({ fonction: "recherche", champs: { phrase: phraseV }, composer: composerV, maxTokens: 50 } as never, opts);
  assert.deepEqual([rv.ok, envoiClient], [rn.ok, [...envoyes]], "client et non-client : meme envoi");
  assert.equal(envoiClient.length, 1);
  assert.ok(!/ottavia/i.test(envoiClient[0]), envoiClient[0]);
});

await test("2 et 1 (controle neutre) : partie d'un prenom compose ou initiale a cote d'un nom-localite : bloque ; mot compose avec une partie inconnue : masque", async () => {
  const idx = indexerContacts([{ prenom: "Jean-Pierre", nom: "Bertrange" }, { prenom: "Marie-Claire", nom: "Mersch" }, { prenom: "Anne-Kasimira", nom: "Mamer" }, { prenom: "Ottavia", nom: "Bertrange" }, { prenom: "Anne", nom: "Bertrange" }]);
  for (const t of ["Pierre Bertrange vend sa maison.", "Claire Mersch vend sa maison a Mamer.", "Kasimira Mamer vend.", "O. Bertrange vend sa maison", "Bertrange Pierre"]) assert.equal(barrieres(t, { index: idx })?.barriere, "contact", t);
  for (const t of ["Maison à Bertrange, proche de Mamer.", "Maison a Bertrange.", "Appartement a Mersch."]) assert.equal(barrieres(t, { index: idx }), null, t);
  vider();
  for (const d of ["Residence Klein-Belvorian a Mamer.", "Belvorian-Zimmer a Mamer."]) {
    const p = await preparerEnvoi({ fonction: "traduction", champs: { description: d } });
    assert.ok(p.ok && !p.propres.description.includes("Belvorian"), `${d} => masque`);
  }
  const k = await preparerEnvoi({ fonction: "traduction", champs: { description: "Klein aber fein, Keller und Zimmer." } });
  assert.ok(k.ok && k.propres.description === "Klein aber fein, Keller und Zimmer.", "mots courants intacts");
});

// ============================================================ POINT 3

await test("3 : visiteurs inchanges : vocabulaire ferme (nom sans formule retire) et accord RGPD de l'estimateur, couverts par les tests existants", async () => {
  vider();
  envoyes.length = 0;
  const r = await appelerIA({ fonction: "recherche", champs: { phrase: "maison 3 chambres pour Edwige Kronsteg a Strassen" }, composer: (p: Record<string, string>) => ({ consigne: "x", messages: [{ role: "user" as const, content: p.phrase }] }), maxTokens: 50 } as never, opts);
  assert.ok(r.ok && envoyes.length === 1 && !/Edwige|Kronsteg/.test(envoyes[0]) && envoyes[0].includes("Strassen"), "vocabulaire ferme du visiteur");
  // Le choix "=mot" n'existe pas pour le visiteur : le nom est retire quand meme.
  envoyes.length = 0;
  await appelerIA({ fonction: "recherche", champs: { phrase: "maison pour Edwige Kronsteg a Strassen" }, masques: ["=Edwige", "=Kronsteg"], composer: (p: Record<string, string>) => ({ consigne: "x", messages: [{ role: "user" as const, content: p.phrase }] }), maxTokens: 50 } as never, opts);
  assert.ok(envoyes.length === 1 && !/Edwige|Kronsteg/.test(envoyes[0]), "visiteur : aucun mot libere");
  const s4 = lire("scripts/test-serie4.mts");
  assert.ok(s4.includes("1e (controle neutre) : chez le visiteur, un nom sans formule est toujours retire") && s4.includes('r.indexOf("consent_required") < r.indexOf("await persistEstimationRequest(")'), "tests existants presents");
  const c = lire("components/forms/EstimateQuestionnaire.tsx");
  assert.match(c, /const contactReady = contactValid && s\.rgpdConsent && captchaReady;/);
  assert.match(lire("scripts/test-questionnaire-estimation.mts"), /accords separes jamais coches d'avance/);
});

// ============================================================ POINT 4

await test("4 (doublure, route executee) : bien nouveau enregistre hors ligne ; bien publie garde son etat ; bien hors ligne le reste ; lecture impossible : rien touche", async () => {
  process.env.APIMO_PROVIDER_ID = "0";
  process.env.APIMO_TOKEN = "jeton-faux";
  process.env.APIMO_AGENCY_ID = "0";
  const BIEN = ID(401);
  const fetchBase = globalThis.fetch;
  let panneLecture = false;
  globalThis.fetch = (async (u: RequestInfo | URL, i?: RequestInit) => {
    if (panneLecture && String(u).includes("/rest/v1/properties") && String(u).includes("apimo_id=eq") && (!i?.method || i.method === "GET")) return new Response(JSON.stringify({ code: "XX000", message: "panne de test" }), { status: 500, headers: { "content-type": "application/json" } });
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
    return (await r.json()) as { synced?: number; errors?: { reason: string }[] };
  };
  const bien = (is_published: boolean) => ({ id: BIEN, apimo_id: 4242, slug: "bien-exemple", is_published, updated_at: "2026-12-20T00:00:00.000Z", created_at: "2026-12-01T00:00:00.000Z" });
  try {
    // a. Bien cree pour la premiere fois : hors ligne, comme a la main.
    vider();
    db.tables.properties = [];
    const j = await lancer();
    assert.equal(j.synced, 1, JSON.stringify(j));
    assert.equal(db.tables.properties.length, 1, "bien cree");
    assert.equal(db.tables.properties[0].is_published, false, "nouveau : jamais publie directement");
    // b. Bien deja publie, attente libre : garde son etat.
    vider();
    db.tables.properties = [bien(true)];
    db.tables.bien_avant_premiere = [];
    await lancer();
    assert.equal(db.tables.properties[0].is_published, true, "publie : reste publie");
    // c. Bien deja publie qui attend son avant-premiere : garde son etat.
    vider();
    db.tables.properties = [bien(true)];
    db.tables.bien_avant_premiere = [{ bien_id: BIEN, envoi_id: null, statut: "en_attente", publier_apres: new Date(Date.now() + 6 * 3600_000).toISOString() }];
    await lancer();
    assert.equal(db.tables.properties[0].is_published, true, "publie en attente : reste publie");
    // d. Bien connu hors ligne, sans attente : reste hors ligne.
    vider();
    db.tables.properties = [bien(false)];
    await lancer();
    assert.equal(db.tables.properties[0].is_published, false, "hors ligne : le reste");
    // e. Lecture du bien existant impossible : bien non touche, erreur notee.
    vider();
    db.tables.properties = [bien(false)];
    panneLecture = true;
    const je = await lancer();
    panneLecture = false;
    assert.equal(db.tables.properties[0].is_published, false);
    assert.equal(db.tables.properties[0].updated_at, "2026-12-20T00:00:00.000Z", "bien non modifie");
    assert.ok((je.errors ?? []).some((e) => e.reason === "lecture_bien_existant"), JSON.stringify(je));
  } finally {
    globalThis.fetch = fetchBase;
    for (const k of ["APIMO_PROVIDER_ID", "APIMO_TOKEN", "APIMO_AGENCY_ID"]) delete process.env[k];
    db.external = undefined;
  }
});

// ============================================================ POINT 5

const { sceller } = await import("@/lib/conformite/chiffrement");
const cle = randomBytes(32);
const syl = ["ka", "lo", "mi", "zu", "ber", "tan", "vel", "dro", "pin", "sor", "gal", "rek"];
const nomInvente = (i: number) => `${syl[i % 12]}${syl[(i >> 3) % 12]}${syl[(i >> 6) % 12]}x${i}`;
const contactsInventes = (n: number) => Array.from({ length: n }, (_, i) => sceller("crm_contacts", { id: ID(10_000 + i), prenom: `P${nomInvente(i + 7)}`, nom: `N${nomInvente(i)}` }, { key: cle }));

await test("5 : 500 et 5 000 contacts chiffres (cle en memoire) : premiere lecture < 300 ms, puis memoire ; rien au journal", async () => {
  const logs: string[] = [];
  const orig = { log: console.log, warn: console.warn, error: console.error, info: console.info };
  const capter = (...a: unknown[]) => { logs.push(a.map(String).join(" ")); };
  const mesures: string[] = [];
  try {
    for (const n of [500, 5000]) {
      vider();
      db.tables.crm_contacts = contactsInventes(n);
      db.tables.leads = [];
      assert.ok(String(db.tables.crm_contacts[0].nom).startsWith("f1:"), "noms chiffres en base");
      console.log = console.warn = console.error = console.info = capter;
      // Meilleur de cinq essais, meme limite (audit H25) : le Mac occupe par un
      // autre programme ne fait plus echouer, un code trop lent l'est cinq fois.
      let froid = Infinity;
      let chaud = Infinity;
      let r = await indexDesContacts(Date.now(), { cle });
      let r2 = r;
      for (let essai = 0; essai < 5; essai++) {
        viderIndexContacts();
        db.calls.length = 0;
        const t0 = performance.now();
        r = await indexDesContacts(Date.now(), { cle });
        froid = Math.min(froid, performance.now() - t0);
        assert.ok(db.calls.some((c) => c.startsWith("crm_contacts:")), "vraie premiere lecture, pas la memoire");
        const t1 = performance.now();
        r2 = await indexDesContacts(Date.now(), { cle });
        chaud = Math.min(chaud, performance.now() - t1);
      }
      const lectures = db.calls.filter((c) => c.startsWith("crm_contacts:")).length;
      await indexDesContacts(Date.now(), { cle });
      Object.assign(console, orig);
      assert.ok(r.ok && r2.ok, "index lisible");
      assert.equal(db.calls.filter((c) => c.startsWith("crm_contacts:")).length, lectures, "deuxieme message : aucune relecture");
      assert.ok(froid < 300, `${n} : premiere lecture ${froid.toFixed(0)} ms`);
      assert.ok(chaud < 5, `${n} : message suivant ${chaud.toFixed(2)} ms`);
      const b = barrieres(`Maison a Mamer. ${`P${nomInvente(42 + 7)}`} ${`N${nomInvente(42)}`} a deja visite.`, { index: r.index });
      assert.equal(b?.barriere, "contact", "contact dechiffre reconnu");
      mesures.push(`${n} contacts : premiere lecture ${froid.toFixed(0)} ms, ensuite ${chaud.toFixed(2)} ms`);
    }
  } finally {
    Object.assign(console, orig);
  }
  assert.ok(!logs.some((l) => /[PN](?:ka|lo|mi|zu|ber|tan|vel|dro|pin|sor|gal|rek)\w*x\d/.test(l)), "aucun nom dechiffre au journal");
  for (const m of mesures) console.log(`     ${m} (fausse base locale, sans reseau)`);
});

await test("5 : contact ajoute ou modifie : pris en compte en moins de cinq minutes (memoire de 5 minutes par instance)", async () => {
  vider();
  db.tables.crm_contacts = contactsInventes(50);
  db.tables.leads = [];
  const t = Date.now();
  const a = await indexDesContacts(t, { cle });
  assert.ok(a.ok);
  const phrase = "Maison a Mamer. Wendeline Ozymarck a deja visite.";
  assert.equal(barrieres(phrase, { index: a.index }), null, "contact pas encore en base");
  db.tables.crm_contacts.push(sceller("crm_contacts", { id: ID(99_999), prenom: "Wendeline", nom: "Ozymarck" }, { key: cle }));
  const b = await indexDesContacts(t + 4 * 60_000, { cle });
  assert.ok(b.ok && barrieres(phrase, { index: b.index }) === null, "4 minutes : encore la memoire");
  const c = await indexDesContacts(t + 5 * 60_000 + 1, { cle });
  assert.ok(c.ok && barrieres(phrase, { index: c.index })?.barriere === "contact", "apres 5 minutes : nouveau contact bloque");
  // Nom modifie : l'ancien n'est plus dans l'index, le nouveau l'est.
  db.tables.crm_contacts[db.tables.crm_contacts.length - 1] = sceller("crm_contacts", { id: ID(99_999), prenom: "Wendeline", nom: "Pravolsk" }, { key: cle });
  const d = await indexDesContacts(t + 10 * 60_000 + 2, { cle });
  assert.ok(d.ok && barrieres("Wendeline Pravolsk a visite.", { index: d.index })?.barriere === "contact", "nom modifie pris en compte");
  const src = lire("lib/ia/contacts-base.ts");
  assert.match(src, /const DUREE_CACHE_MS = 5 \* 60_000;/);
  assert.ok(!/console\.|writeFile|appendFile/.test(src), "aucun journal ni fichier dans la lecture des noms");
});

await test("5 : 50 000 contacts : la liste n'est plus jugee incomplete (envoi possible, rien ne part si la lecture echoue)", async () => {
  vider();
  db.tables.crm_contacts = contactsInventes(50_000);
  db.tables.leads = [];
  const r = await indexDesContacts(Date.now(), { cle });
  assert.ok(r.ok, "50 000 contacts : index complet");
  vider();
  db.missing.add("crm_contacts");
  const k = await indexDesContacts(Date.now(), { cle });
  assert.equal(k.ok, false, "base illisible : rien ne part");
  assert.ok(indexerContacts([]).paires.size === 0);
});

console.log(`\n${ok} OK, ${ko} ECHEC`);
process.exit(ko ? 1 : 0);
