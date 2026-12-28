// Audit du 28 dec. 2026, lot 2 : copie hors ligne du KYC (E17, E18, A40,
// I175, A32). Fausse base en memoire, personnes inventees, aucun reseau.
// Lancement :
//   node --import ./scripts/test-helpers/no-network.mjs --import tsx scripts/test-audit-2-copie-kyc.mts
import { strict as assert } from "node:assert";
import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { FAKE_SUPABASE_URL, installFakeSupabase, type FakeDb } from "./test-helpers/fake-supabase";
import { dechiffrerCopie, TABLES_COPIE } from "../lib/conformite/copie-hors-ligne";
import { ID_PIEGE } from "../lib/security/piege";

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

type Env = Record<string, string | undefined>;
type Sortie = { info: (l: string) => void; erreur: (l: string) => void };
type Principal = (args: string[], env: Env, sortie: Sortie, opts?: Record<string, unknown>) => Promise<number>;
const charger = async (f: string) => ((await import(pathToFileURL(join(import.meta.dirname, f)).href)) as { principal: Principal }).principal;
const copier = await charger("copie-hors-ligne-kyc.mts");
const relire = await charger("relire-copie-kyc.mts");

const CLE = randomBytes(32).toString("base64");
const PROJET = "abcdefghijklmnopqrst";
const env = (extra: Env = {}): Env => ({ NEXT_PUBLIC_SUPABASE_URL: FAKE_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY: "fake-service", KYC_OFFLINE_KEY: CLE, ...extra });
const base = mkdtempSync(join(process.env.TMPDIR || tmpdir(), "mapa-kyc-audit-"));
let n = 0;
const dossier = () => {
  const d = join(base, `d${++n}`);
  mkdirSync(d);
  return d;
};
const capture = () => {
  const infos: string[] = [];
  const erreurs: string[] = [];
  return { sortie: { info: (l: string) => void infos.push(l), erreur: (l: string) => void erreurs.push(l) }, infos, erreurs, tout: () => [...infos, ...erreurs].join("\n") };
};

const U = (x: number) => `00000000-0000-4000-8000-000000000${x}`;
const PIECE = `KYC-2026-0001/piece/${U(901)}.enc`;
const LE = new Date("2026-12-15T09:00:00Z");
/** Deux clients : 401 avec un dossier KYC, 402 sans operation. */
const LIGNES: Record<string, Record<string, unknown>[]> = {
  conformite_reglages: [{ id: 1, seuil_ressemblance: 0.85 }],
  crm_contacts: [
    { id: U(401), reference: "C-2026-0001", nom: "f1:tenu", empreinte_email: "h1:tenu", empreinte_telephone: null, fusionne_dans: null },
    { id: U(402), reference: "C-2026-0002", nom: "f1:libre", email: "f1:libre", empreinte_email: "h1:libre", empreinte_telephone: null, fusionne_dans: null, fiche_complete: "f1:libre" },
    { id: ID_PIEGE, reference: "C-1999-9999", nom: "f1:piege", empreinte_email: null },
  ],
  crm_affaires: [{ id: U(301), reference: "A-2026-0001", property_id: U(701) }],
  crm_parties: [{ id: U(201), affaire_id: U(301), contact_id: U(401), role: "vendeur", societe_representee_id: null }],
  kyc_dossiers: [{ id: U(101), reference: "KYC-2026-0001", partie_id: U(201), ppe_preuve_chemin: null }],
  kyc_pieces: [{ id: U(801), dossier_id: U(101), type_piece: "piece_identite", fichier_chemin: PIECE, statut: "recue" }],
  crm_demandes: [
    { id: U(601), contact_id: U(402), source: "apimo", reference_source: "1", message: "f1:libre", demande: null, bien_id: null },
    { id: U(602), contact_id: ID_PIEGE, source: "apimo", reference_source: "2", message: "f1:piege", demande: null, bien_id: null },
  ],
  crm_historique: [{ id: U(611), contact_id: U(402), type_echange: "note", texte: "f1:libre", par: "x" }],
  crm_fusions: [{ id: U(621), garde_id: U(402), absorbe_id: U(401), avant_garde: { nom: "f1:libre" }, avant_absorbe: { nom: "f1:libre" } }],
  kyc_parcours_attentes: [{ id: U(631), dossier_id: U(101), question: "rencontre", par: "x", levee_le: null }],
};
const installer = (): FakeDb => {
  const db = installFakeSupabase(LIGNES);
  db.storage[`conformite/${PIECE}`] = Buffer.from("MAPAF1 factice");
  return db;
};
const fichierDe = (d: string) => join(d, readdirSync(d).find((f) => f.endsWith(".hl1"))!);

await test("E17 : piece introuvable, copie dite incomplete, code 1, date pas notee", async () => {
  const db = installer();
  delete db.storage[`conformite/${PIECE}`];
  const d = dossier();
  const c = capture();
  assert.equal(await copier(["--vers", d], env(), c.sortie, { maintenant: () => LE }), 1);
  assert.match(c.erreurs.join("\n"), /COPIE INCOMPLETE/);
  assert.equal((db.tables.kyc_copies_hors_ligne ?? []).length, 0, "le rappel mensuel doit continuer");
  assert.equal(readdirSync(d).length, 2, "le fichier reste : il vaut mieux que rien");
});
await test("E17 : table absente, copie dite incomplete avec le nom de la table", async () => {
  const db = installer();
  db.missing.add("registre_formations");
  const c = capture();
  assert.equal(await copier(["--vers", dossier()], env(), c.sortie, { maintenant: () => LE }), 1);
  assert.match(c.erreurs.join("\n"), /COPIE INCOMPLETE[\s\S]*registre_formations/);
  assert.equal((db.tables.kyc_copies_hors_ligne ?? []).length, 0);
});
await test("E17 : copie complete, code 0 et date notee", async () => {
  const db = installer();
  const c = capture();
  assert.equal(await copier(["--vers", dossier()], env(), c.sortie, { maintenant: () => LE }), 0, c.tout());
  assert.equal(db.tables.kyc_copies_hors_ligne.length, 1);
  assert.doesNotMatch(c.tout(), /INCOMPLETE/);
});

await test("A40, I175 : demandes, historique, fusions et questions en attente sont copiees, jamais la fiche piege", async () => {
  installer();
  const d = dossier();
  await copier(["--vers", d], env(), capture().sortie, { maintenant: () => LE });
  const { tables } = dechiffrerCopie(readFileSync(fichierDe(d)), Buffer.from(CLE, "base64")).manifeste;
  for (const [t, nb] of [["crm_demandes", 1], ["crm_historique", 1], ["crm_fusions", 1], ["kyc_parcours_attentes", 1], ["crm_contacts", 2]] as const) assert.equal(tables[t]?.length, nb, t);
  assert.ok(!JSON.stringify(tables).includes(ID_PIEGE));
  // Chaque table vient apres celles qu'elle cite.
  const rang = (t: string) => TABLES_COPIE.findIndex((x) => x.table === t);
  for (const [avant, apres] of [["crm_imports", "crm_contacts"], ["crm_contacts", "crm_historique"], ["crm_demandes_valeurs", "crm_demandes"], ["kyc_dossiers", "kyc_parcours_attentes"]]) {
    assert.ok(rang(avant) >= 0 && rang(avant) < rang(apres), `${avant} avant ${apres}`);
  }
});

// ---------------------------------------------------------------------------
// E18 : reprise reelle, dans un nouveau projet vide
// ---------------------------------------------------------------------------
/** Nouveau projet simule : la fausse base repond sous l'adresse d'un projet Supabase. */
function nouveauProjet(lignes: Record<string, Record<string, unknown>[]> = {}, ref = PROJET): FakeDb {
  const db = installFakeSupabase({ conformite_reglages: [{ id: 1 }], registre_veille: [{ id: U(1) }], crm_contacts: [{ id: ID_PIEGE }], ...lignes });
  const faux = globalThis.fetch;
  globalThis.fetch = ((i: RequestInfo | URL, init?: RequestInit) => {
    const u = String(typeof i === "string" ? i : i instanceof URL ? i.href : i.url);
    return faux(u.replace(`https://${ref}.supabase.co`, FAKE_SUPABASE_URL), init);
  }) as typeof fetch;
  return db;
}
installer();
const disque = dossier();
await copier(["--vers", disque], env(), capture().sortie, { maintenant: () => LE });
const COPIE = fichierDe(disque);
const vise = (ref = PROJET) => env({ NEXT_PUBLIC_SUPABASE_URL: `https://${ref}.supabase.co` });
const phrase = `REPRISE DANS LE PROJET ${PROJET}`;
const lancer = async (sql: string, opts: { ref?: string; reponse?: string; plus?: string[] } = {}) => {
  const c = capture();
  const code = await relire([COPIE, "--reprise-reelle", sql, ...(opts.plus ?? [])], vise(opts.ref), c.sortie, { demander: async () => opts.reponse ?? phrase });
  return { code, ...c };
};

await test("E18 : refus vers la base du site, vers une adresse inconnue, et sans la phrase tapee", async () => {
  const db = nouveauProjet();
  const sql = join(dossier(), "reprise.sql");
  for (const ref of ["dutfkblygfvhhwpzxmfz", "exemple"]) {
    const r = await lancer(sql, { ref });
    assert.equal(r.code, 1, ref);
    assert.match(r.erreurs.join("\n"), /Refus/, ref);
  }
  const r = await lancer(sql, { reponse: "oui" });
  assert.equal(r.code, 1);
  assert.match(r.erreurs.join("\n"), /annulee/);
  assert.ok(!existsSync(sql));
  assert.deepEqual(db.storage, {});
});
await test("E18 : refus si le projet contient deja un client, ou si une table manque ou ne se lit pas", async () => {
  const sql = join(dossier(), "reprise.sql");
  let db = nouveauProjet({ crm_contacts: [{ id: ID_PIEGE }, { id: U(999) }] });
  let r = await lancer(sql);
  assert.equal(r.code, 1);
  assert.match(r.erreurs.join("\n"), /crm_contacts[\s\S]*contient deja/);
  db = nouveauProjet();
  db.missing.add("kyc_alertes");
  r = await lancer(sql);
  assert.equal(r.code, 1);
  assert.match(r.erreurs.join("\n"), /kyc_alertes/);
  assert.ok(!existsSync(sql) && !Object.keys(db.storage).length);
});
await test("E18 : refus d'ecrire le SQL dans le dossier d'un projet", async () => {
  nouveauProjet();
  const r = await lancer(join(import.meta.dirname, "reprise-refusee.sql"));
  assert.equal(r.code, 1);
  assert.ok(!existsSync(join(import.meta.dirname, "reprise-refusee.sql")));
});
await test("E18 : reprise acceptee, pieces deposees et SQL qui garde les numeros, verifie et annule tout en cas d'erreur", async () => {
  const db = nouveauProjet({ effacements: [] });
  const chemin = join(dossier(), "reprise.sql");
  const r = await lancer(chemin);
  assert.equal(r.code, 0, r.tout());
  assert.ok(db.storage[`conformite/${PIECE}`]);
  assert.equal(statSync(chemin).mode & 0o777, 0o600);
  const sql = readFileSync(chemin, "utf8");
  // Tout ou rien, base verifiee vide, declencheurs suspendus (sinon chaque reference serait renumerotee).
  assert.ok(sql.indexOf("BEGIN;") < sql.indexOf("DISABLE TRIGGER USER") && sql.trimEnd().lastIndexOf("COMMIT;") > sql.lastIndexOf("ENABLE TRIGGER USER"));
  for (const t of ["crm_contacts", "crm_affaires", "kyc_dossiers"]) {
    assert.ok(sql.includes(`ALTER TABLE public."${t}" DISABLE TRIGGER USER;`), t);
    assert.ok(sql.includes(`ALTER TABLE public."${t}" ENABLE TRIGGER USER;`), t);
  }
  assert.ok(sql.includes("contient deja des lignes") && sql.includes(ID_PIEGE));
  assert.ok(sql.includes("C-2026-0001") && sql.includes("KYC-2026-0001"));
  // Bien absent du nouveau projet : le lien est vide et signale, la reprise n'echoue pas.
  assert.ok(sql.includes("EXISTS (SELECT 1 FROM public.properties") && sql.includes("sans leur bien"));
  assert.doesNotMatch(r.tout(), /f1:|C-2026|A-2026/, "aucune valeur affichee");
});

await test("A32 : une personne effacee depuis la copie revient vide, un client avec dossier KYC est garde", async () => {
  const chemin = join(dossier(), "reprise.sql");
  nouveauProjet({ effacements: [{ empreinte: "h1:libre", efface_le: "2026-12-20T10:00:00Z" }, { empreinte: "h1:tenu", efface_le: "2026-12-20T10:00:00Z" }] });
  const r = await lancer(chemin);
  assert.equal(r.code, 0, r.tout());
  const sql = readFileSync(chemin, "utf8");
  assert.ok(!sql.includes("f1:libre"), "la personne effacee ne doit pas revenir");
  assert.ok(sql.includes("f1:tenu"));
  assert.ok(sql.includes("C-2026-0002"), "la fiche vide garde sa reference");
  assert.match(r.tout(), /1 personne effacee depuis la copie/);
});
await test("A32 : liste des personnes effacees absente, dit a l'ecran ; une copie plus recente la donne", async () => {
  const chemin = join(dossier(), "reprise.sql");
  const db = nouveauProjet();
  db.missing.add("effacements");
  const r = await lancer(chemin);
  assert.equal(r.code, 0, r.tout());
  assert.match(r.tout(), /liste des personnes effacees/i);

  const source = installer();
  source.tables.effacements = [{ empreinte: "h1:libre", efface_le: "2026-12-20T10:00:00Z" }];
  const d2 = dossier();
  assert.equal(await copier(["--vers", d2], env(), capture().sortie, { maintenant: () => new Date("2026-12-25T09:00:00Z") }), 0);
  nouveauProjet().missing.add("effacements");
  const chemin2 = join(dossier(), "reprise.sql");
  const r2 = await lancer(chemin2, { plus: ["--effacements", fichierDe(d2)] });
  assert.equal(r2.code, 0, r2.tout());
  assert.ok(!readFileSync(chemin2, "utf8").includes("f1:libre"));
});

console.log(`\n${ok} reussis, ${ko} echecs`);
process.exit(ko ? 1 : 0);
