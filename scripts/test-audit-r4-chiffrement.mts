// Audit du 28 dec. 2026, controle neutre DE, N1 a N4 : les quatre scripts de
// chiffrement s'arretent si la cle n'est pas celle du site, ne chiffrent
// jamais deux fois, n'ecrasent jamais une modification faite pendant la
// reprise ; les anciens documents oublies sont dits, un bon fichier n'est
// jamais efface sur une reponse perdue.
// Fausse base en memoire, personnes inventees, cles tirees au hasard ici,
// aucun reseau, aucun fichier de cles. Lancement :
//   node --import ./scripts/test-helpers/no-network.mjs --import tsx scripts/test-audit-r4-chiffrement.mts
import { strict as assert } from "node:assert";
import { randomBytes } from "node:crypto";
import { FAKE_SUPABASE_URL, installFakeSupabase } from "./test-helpers/fake-supabase";
import { installerListeEspace } from "./test-helpers/liste-espace";

let reussis = 0;
let echecs = 0;
type Ligne = Record<string, unknown>;
const CLE = randomBytes(32).toString("base64");
const AUTRE = randomBytes(32).toString("base64");
const db = installFakeSupabase({});
const liste = installerListeEspace(db);

/** Appele juste avant chaque modification recue par la base ; rend « perdue » pour couper la reponse apres l'ecriture. */
let avantEcriture: ((table: string) => "perdue" | void) | null = null;
/** Table dont les lectures tombent en panne. */
let enPanne: string | null = null;
const suite = globalThis.fetch;
globalThis.fetch = (async (u: RequestInfo | URL, i?: RequestInit) => {
  const url = new URL(u instanceof Request ? u.url : String(u));
  const table = url.pathname.replace("/rest/v1/", "");
  const methode = (i?.method ?? "GET").toUpperCase();
  const panne = () => new Response(JSON.stringify({ code: "57014", message: "simule" }), { status: 500, headers: { "content-type": "application/json" } });
  if (table === enPanne && methode === "GET") return panne();
  if (methode === "PATCH") {
    const suivi = avantEcriture?.(table);
    const r = await suite(u, i);
    return suivi === "perdue" ? panne() : r;
  }
  return suite(u, i);
}) as typeof fetch;

const vider = () => {
  for (const k of Object.keys(db.tables)) delete db.tables[k];
  for (const k of Object.keys(db.storage)) delete db.storage[k];
  db.storagePanne = false;
  liste.panne = false;
  avantEcriture = null;
  enPanne = null;
  process.env.FIELD_ENCRYPTION_KEY = CLE;
};
const test = async (nom: string, fn: () => void | Promise<void>) => {
  vider();
  try {
    await fn();
    reussis++;
    console.log(`OK   ${nom}`);
  } catch (e) {
    echecs++;
    console.log(`FAIL ${nom}\n     ${(e instanceof Error ? e.message : String(e)).slice(0, 500)}`);
  }
};

const fc = await import("../lib/security/formulaires-crypto");
const { sceller, ouvrir } = await import("../lib/conformite/chiffrement");
const { chiffrerDocument, lireDocument } = await import("../lib/documents/fichier-document");
type Principal = (a: string[], e: Record<string, string | undefined>, s: { info: (l: string) => void; erreur: (l: string) => void }) => Promise<number>;
const charger = async (nom: string) => ((await import(`./${nom}` as string)) as { principal: Principal }).principal;
const SCRIPTS: Record<string, Principal> = {
  "chiffrer-existant.mts": await charger("chiffrer-existant.mts"),
  "chiffrer-documents.mts": await charger("chiffrer-documents.mts"),
  "chiffrer-existant-kyc.mts": await charger("chiffrer-existant-kyc.mts"),
  "chiffrer-preferences.mts": await charger("chiffrer-preferences.mts"),
};
/** Lance un script avec une cle : celle du site (CLE) ou une autre, valable aussi. */
const lancer = async (nom: string, args: string[], cle = CLE) => {
  process.env.FIELD_ENCRYPTION_KEY = cle;
  const l: string[] = [];
  const code = await SCRIPTS[nom](args, { NEXT_PUBLIC_SUPABASE_URL: FAKE_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY: "fake-service", FIELD_ENCRYPTION_KEY: cle }, { info: (x) => void l.push(x), erreur: (x) => void l.push(x) });
  process.env.FIELD_ENCRYPTION_KEY = CLE;
  const sortie = l.join("\n");
  assert.ok(!/Inventee|domaine-test|f1:|h1:/.test(sortie), `valeur affichee : ${sortie}`);
  assert.ok(!sortie.includes(cle), "cle affichee");
  return { code, sortie };
};

const PDF = Buffer.from("%PDF-1.4\nMandat de Personne Inventee\n%%EOF");
const adresse = (p: string) => `${FAKE_SUPABASE_URL}/storage/v1/object/public/documents/${p}`;
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const NOTE = "Note de Personne Inventee";
const claire = (n: number): Ligne => ({ id: id(n), name: "Personne Inventee", email: `exemple${n}@domaine-test.lu`, phone: null, message: "Texte Inventee", admin_notes: NOTE, workflow_history: [{ at: "x", note: NOTE }], empreinte_email: null, empreinte_telephone: null });
/** Une valeur en clair a reprendre pour chacun des quatre scripts. */
const semer = () => {
  db.tables.leads = [claire(1)];
  db.tables.kyc_dossiers = [{ id: id(2), justification_risque: "Texte de Personne Inventee", conditions_decision: null }];
  db.tables.email_preferences = [{ id: id(3), email: "exemple3@domaine-test.lu", email_empreinte: null, email_chiffre: null }];
  db.tables.documents = [{ id: id(4), file_url: adresse("ancien.pdf") }];
  db.storage["documents/ancien.pdf"] = PDF;
};
/** Valeur deja chiffree par le site : la preuve que la cle est la bonne. */
const temoin = () => {
  db.tables.crm_historique = [{ id: id(9), ...sceller("crm_historique", { texte: "Echange de Personne Inventee" }) }];
};
const remplies = () => JSON.stringify([Object.entries(db.tables).filter(([, l]) => l.length).sort(), Object.entries(db.storage).map(([k, v]) => [k, v.toString("base64")]).sort()]);

// ---------------------------------------------------------------------- N1
for (const nom of Object.keys(SCRIPTS)) {
  await test(`N1 : ${nom} : autre cle valable, arret a l'essai comme en vrai, rien n'est ecrit`, async () => {
    semer();
    temoin();
    const avant = remplies();
    for (const args of [[], ["--appliquer"], ["--appliquer", "--sans-temoin"]]) {
      const r = await lancer(nom, args, AUTRE);
      assert.equal(r.code, 1, r.sortie);
      assert.match(r.sortie, /n'est pas celle du site/);
      assert.equal(remplies(), avant, args.join(" "));
    }
    const bon = await lancer(nom, ["--appliquer"]);
    assert.equal(bon.code, 0, bon.sortie);
    assert.notEqual(remplies(), avant, "avec la bonne cle, la reprise se fait");
  });
  await test(`N1 : ${nom} : aucune valeur temoin, arret explique ; seule l'option ecrite par Julien passe`, async () => {
    semer();
    const avant = remplies();
    for (const args of [[], ["--appliquer"]]) {
      const r = await lancer(nom, args);
      assert.equal(r.code, 1, r.sortie);
      assert.match(r.sortie, /--sans-temoin/);
      assert.equal(remplies(), avant);
    }
    assert.equal((await lancer(nom, ["--sans-temoin"])).code, 0);
    assert.equal(remplies(), avant, "l'option seule reste un essai");
    const r = await lancer(nom, ["--appliquer", "--sans-temoin"]);
    assert.equal(r.code, 0, r.sortie);
    assert.notEqual(remplies(), avant);
  });
  await test(`N1 : ${nom} : temoin illisible faute de base, arret ; option inconnue refusee`, async () => {
    semer();
    temoin();
    enPanne = "crm_historique";
    const avant = remplies();
    assert.equal((await lancer(nom, ["--appliquer"])).code, 1);
    assert.equal((await lancer(nom, ["--appliquer", "--essai"])).code, 2);
    assert.equal((await lancer(nom, ["--nimporte"])).code, 2);
    assert.equal(remplies(), avant);
  });
}
await test("N1 : base melangee (deux cles) : arret, avec le nom de la colonne", async () => {
  semer();
  temoin();
  db.tables.leads.push({ id: id(5), ...fc.scellerFormulaire("leads", { notes: "Personne Inventee" }, { key: Buffer.from(AUTRE, "base64") }) });
  const avant = remplies();
  const r = await lancer("chiffrer-existant.mts", ["--appliquer"]);
  assert.equal(r.code, 1);
  assert.match(r.sortie, /leads\.notes/);
  assert.equal(remplies(), avant);
});
await test("N1 : un texte tape par un visiteur, « f1: bonjour », n'est pas un temoin et se chiffre", async () => {
  semer();
  temoin();
  db.tables.leads[0].message = "f1: bonjour, je cherche une maison avec un jardin pour ma famille";
  assert.equal((await lancer("chiffrer-existant.mts", ["--appliquer"])).code, 0);
  assert.match((fc.ouvrirFormulaire("leads", db.tables.leads[0]) as Ligne).message as string, /^f1: bonjour/);
});
await test("N1 : une valeur deja chiffree avec une autre cle n'est jamais chiffree une seconde fois", async () => {
  const { reprendreLigne } = (await import("./chiffrer-existant.mts" as string)) as { reprendreLigne: (t: string, l: Ligne, k: Buffer) => { patch: Ligne | null; illisible: boolean } };
  const autre = { key: Buffer.from(AUTRE, "base64") };
  const moitie = { ...claire(1), message: (fc.scellerFormulaire("leads", { message: "x" }, autre) as Ligne).message };
  const suivi = { ...claire(1), workflow_history: [{ note: NOTE }, ...((fc.scellerFormulaire("leads", { workflow_history: [{ note: "y" }] }, autre) as Ligne).workflow_history as Ligne[])] };
  const demande = { id: id(1), contact_name: "Personne Inventee", inputs: (fc.scellerFormulaire("estimation_requests", { inputs: { contactName: "z" } }, autre) as Ligne).inputs };
  for (const [t, l] of [["leads", moitie], ["leads", suivi], ["estimation_requests", demande]] as const) {
    const r = reprendreLigne(t, l, Buffer.from(CLE, "base64"));
    assert.deepEqual([r.patch, r.illisible], [null, true], t);
  }
});

// ---------------------------------------------------------------------- N2
await test("N2 : note, suivi et reponse modifies pendant la reprise : gardes, echec compte et dit, relance complete", async () => {
  for (const [table, ligne, change] of [
    ["leads", claire(1), { admin_notes: "Nouvelle note Inventee" }],
    ["leads", claire(1), { workflow_history: [{ at: "x", note: NOTE }, { at: "y", note: "Suivi ajoute Inventee" }] }],
    ["estimation_requests", { id: id(1), contact_name: "Personne Inventee", contact_email: null, contact_phone: null, inputs: { contactName: "Personne Inventee", delaiVente: "a", surface: 90 }, empreinte_email: null, empreinte_telephone: null }, { inputs: { contactName: "Personne Inventee", delaiVente: "b", surface: 90 } }],
  ] as [string, Ligne, Ligne][]) {
    vider();
    temoin();
    db.tables[table] = [structuredClone(ligne)];
    avantEcriture = (t) => {
      if (t !== table) return;
      avantEcriture = null;
      Object.assign(db.tables[table][0], structuredClone(change));
    };
    const r = await lancer("chiffrer-existant.mts", ["--appliquer"]);
    const lue = fc.ouvrirFormulaire(table as "leads", db.tables[table][0]) as Ligne;
    for (const [k, v] of Object.entries(change)) assert.deepEqual(lue[k], v, `${table}.${k} ecrase`);
    assert.equal(r.code, 1, r.sortie);
    assert.match(r.sortie, /0 ecrites, 1 echecs/);
    assert.match(r.sortie, /relancer/i);
    assert.equal((await lancer("chiffrer-existant.mts", ["--appliquer"])).code, 0);
    for (const [k, v] of Object.entries(change)) assert.deepEqual((fc.ouvrirFormulaire(table as "leads", db.tables[table][0]) as Ligne)[k], v);
    assert.equal(fc.ligneEnClair(table as "leads", db.tables[table][0]), false);
  }
});
await test("N2 : ligne effacee pendant la reprise : jamais comptee comme ecrite", async () => {
  temoin();
  db.tables.leads = [claire(1)];
  avantEcriture = () => void (db.tables.leads = []);
  const r = await lancer("chiffrer-existant.mts", ["--appliquer"]);
  assert.equal(r.code, 1);
  assert.match(r.sortie, /0 ecrites, 1 echecs/);
});
await test("N2 : un texte tres long se chiffre (il ne part pas dans l'adresse), et reste protege", async () => {
  const long = "é".repeat(20_000);
  for (const [nom, table, champ] of [["chiffrer-existant.mts", "leads", "message"], ["chiffrer-existant-kyc.mts", "kyc_dossiers", "justification_risque"]] as const) {
    vider();
    temoin();
    db.tables[table] = table === "leads" ? [{ ...claire(1), message: long }] : [{ id: id(1), justification_risque: long, conditions_decision: null }];
    const adresses: number[] = [];
    const base = globalThis.fetch;
    globalThis.fetch = (async (u: RequestInfo | URL, i?: RequestInit) => (adresses.push(String(u instanceof Request ? u.url : u).length), base(u, i))) as typeof fetch;
    const r = await lancer(nom, ["--appliquer"]).finally(() => void (globalThis.fetch = base));
    assert.equal(r.code, 0, r.sortie);
    assert.ok(Math.max(...adresses) < 6000, `adresse de ${Math.max(...adresses)} caracteres`);
    const l = db.tables[table][0];
    assert.equal(table === "leads" ? (fc.ouvrirFormulaire("leads", l) as Ligne)[champ] : (ouvrir("kyc_dossiers", l) as Ligne)[champ], long);
  }
});
await test("N2 : KYC, preferences et documents : meme protection, ligne non touchee = echec", async () => {
  for (const [nom, table, change] of [
    ["chiffrer-existant-kyc.mts", "kyc_dossiers", { justification_risque: "Autre texte Inventee" }],
    ["chiffrer-preferences.mts", "email_preferences", { email: "exemple8@domaine-test.lu" }],
    ["chiffrer-documents.mts", "documents", { file_url: adresse("remplace.pdf") }],
  ] as [string, string, Ligne][]) {
    vider();
    semer();
    temoin();
    db.storage["documents/remplace.pdf"] = PDF;
    avantEcriture = (t) => {
      if (t !== table) return;
      avantEcriture = null;
      Object.assign(db.tables[table][0], change);
    };
    const r = await lancer(nom, ["--appliquer"]);
    assert.equal(r.code, 1, `${nom} : ${r.sortie}`);
    for (const [k, v] of Object.entries(change)) assert.equal(db.tables[table][0][k], v, `${nom} : ${k} ecrase`);
    if (table === "email_preferences") assert.equal(db.tables[table][0].email_chiffre, null, "texte chiffre d'une autre adresse");
  }
});

// ------------------------------------------------------------------ N3, N4
const document = () => lireDocument(db.storage[decodeURIComponent(String(db.tables.documents[0].file_url).split("/public/")[1])], decodeURIComponent(String(db.tables.documents[0].file_url).split("/public/documents/")[1]));
await test("N3 : ancien fichier lisible qu'aucun document ne cite : dit a l'essai comme en vrai, sans son nom", async () => {
  temoin();
  const neuf = chiffrerDocument(PDF, "pdf");
  const oublie = chiffrerDocument(PDF, "pdf");
  db.tables.documents = [{ id: id(4), file_url: adresse(neuf.chemin) }];
  db.storage[`documents/${neuf.chemin}`] = neuf.chiffre;
  db.storage[`documents/${oublie.chemin}`] = oublie.chiffre;
  assert.equal((await lancer("chiffrer-documents.mts", [])).code, 0, "un fichier chiffre non cite n'est pas lisible");
  db.storage["documents/2026/mandat-Personne-Inventee.pdf"] = PDF;
  const avant = remplies();
  for (const args of [[], ["--appliquer"]]) {
    const r = await lancer("chiffrer-documents.mts", args);
    assert.equal(r.code, 1, r.sortie);
    assert.match(r.sortie, /1 fichier\(s\) lisible\(s\) cite\(s\) par aucun document/);
  }
  assert.equal(remplies(), avant, "rien n'est efface par le script");
  delete db.storage["documents/2026/mandat-Personne-Inventee.pdf"];
  liste.panne = true;
  assert.equal((await lancer("chiffrer-documents.mts", [])).code, 1, "liste impossible : dit, jamais vert");
});
await test("N3 : effacement en panne, l'ancien fichier est encore signale au passage suivant", async () => {
  semer();
  temoin();
  db.storagePanne = true;
  assert.equal((await lancer("chiffrer-documents.mts", ["--appliquer"])).code, 1);
  db.storagePanne = false;
  const r = await lancer("chiffrer-documents.mts", ["--appliquer"]);
  assert.equal(r.code, 1);
  assert.match(r.sortie, /1 fichier\(s\) lisible/);
});
await test("N4 : reponse de la base perdue apres l'ecriture : le bon fichier n'est pas efface", async () => {
  semer();
  temoin();
  avantEcriture = () => "perdue";
  const r = await lancer("chiffrer-documents.mts", ["--appliquer"]);
  assert.deepEqual([document()?.contenu.equals(PDF), document()?.chiffre], [true, true], "document perdu");
  assert.equal(r.code, 0, r.sortie);
  assert.equal(db.storage["documents/ancien.pdf"], undefined, "ancien fichier lisible retire");
});
await test("N4 : reponse perdue, puis base illisible : aucun des deux fichiers n'est efface", async () => {
  semer();
  temoin();
  avantEcriture = () => ((enPanne = "documents"), "perdue");
  const r = await lancer("chiffrer-documents.mts", ["--appliquer"]);
  assert.equal(r.code, 1);
  assert.equal(document().contenu.equals(PDF), true);
  assert.ok(db.storage["documents/ancien.pdf"]);
  enPanne = null;
  avantEcriture = null;
  assert.match((await lancer("chiffrer-documents.mts", ["--appliquer"])).sortie, /1 fichier\(s\) lisible/);
});
await test("aucun appel reseau exterieur", () => assert.deepEqual(db.blocked, []));

console.log(`\n${reussis} reussis, ${echecs} echoues`);
process.exit(echecs ? 1 : 0);
