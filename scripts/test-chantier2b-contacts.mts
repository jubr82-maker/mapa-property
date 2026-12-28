// Chantier 2B (dec. 2026) : tests des ecrans de contacts (liste, fiche,
// creation, doublons, fusion, reprise, export). Sans reseau : fausse base
// en memoire (test-helpers/fake-supabase.ts), faux Next (fake-next.ts).
// Lancement : node --import tsx scripts/test-chantier2b-contacts.mts
import { ADMIN, as } from "./test-helpers/fake-next";
import { installFakeSupabase } from "./test-helpers/fake-supabase";
import { strict as assert } from "node:assert";
import { randomBytes, randomUUID } from "node:crypto";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

process.env.FIELD_ENCRYPTION_KEY = randomBytes(32).toString("base64");

let reussis = 0;
let echecs = 0;
const test = async (nom: string, fn: () => void | Promise<void>) => {
  try {
    await fn();
    reussis++;
    console.log(`OK   ${nom}`);
  } catch (e) {
    echecs++;
    console.log(`FAIL ${nom}\n     ${e instanceof Error ? e.message : String(e)}`);
  }
};

const racine = join(import.meta.dirname, "..");
const lire = (p: string) => readFileSync(join(racine, p), "utf8");
const walk = (dir: string): string[] =>
  !existsSync(join(racine, dir)) ? [] : readdirSync(join(racine, dir)).flatMap((e) => {
    const p = join(dir, e);
    return statSync(join(racine, p)).isDirectory() ? walk(p) : [p];
  });
const charger = <T,>(f: string) => import(pathToFileURL(join(racine, f)).href) as Promise<T>;

// ---------------------------------------------------------------------------
// Fausse base : references et valeurs par defaut posees par la vraie base
// (declencheurs du SQL 49 et valeurs par defaut du SQL 50).
// ---------------------------------------------------------------------------
type Ligne = Record<string, unknown>;
const db = installFakeSupabase({
  crm_contacts: [],
  crm_historique: [],
  crm_fusions: [],
  crm_doublons_ecartes: [],
  crm_parties: [],
  journal_acces_conformite: [],
  leads: [],
  estimation_requests: [],
  mandats: [],
  properties: [],
  security_journal: [],
});
db.unique.crm_contacts = "origine_id";
let numero = 100;
const fetchBase = globalThis.fetch;
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url);
  const methode = (init?.method ?? "GET").toUpperCase();
  if (methode === "POST" && init?.body && /\/rest\/v1\/(crm_contacts|crm_fusions|crm_historique)$/.test(url.pathname)) {
    const table = url.pathname.split("/").pop();
    const ajout = (r: Ligne): Ligne => {
      if (table === "crm_contacts") return { id: randomUUID(), reference: `C-2026-${String(++numero).padStart(4, "0")}`, cree_le: new Date(Date.now() + numero).toISOString(), roles: [], types_bien: [], communes: [], options_bien: [], fusionne_dans: null, ...r };
      if (table === "crm_fusions") return { id: randomUUID(), fusionne_le: new Date().toISOString(), annulable_jusqu: new Date(Date.now() + 30 * 86_400_000).toISOString(), annulee_le: null, ...r };
      return { id: randomUUID(), le: new Date().toISOString(), ...r };
    };
    const corps = JSON.parse(String(init.body));
    init = { ...init, body: JSON.stringify(Array.isArray(corps) ? corps.map(ajout) : ajout(corps)) };
  }
  return fetchBase(input, init);
}) as typeof fetch;

const C = await charger<typeof import("../lib/crm/contacts")>("lib/crm/contacts.ts");
const O = await charger<typeof import("../lib/crm/contacts-outils")>("lib/crm/contacts-outils.ts");
const A = await charger<typeof import("../app/admin/contacts/actions")>("app/admin/contacts/actions.ts");
const { supabaseService } = await charger<typeof import("../lib/supabase-service")>("lib/supabase-service.ts");
const svc = supabaseService();
const QUI = ADMIN.email;
const contacts = () => db.tables.crm_contacts as Ligne[];
const parRef = (ref: string) => contacts().find((c) => c.reference === ref)!;
const journal = () => db.tables.journal_acces_conformite as Ligne[];
const LIBELLES = { nom: "Nom", prenom: "Prénom", telephone: "Téléphone", email: "E-mail", adresse: "Adresse", roles: "Rôles", recherche: "Recherche", budget: "Budget", consentement: "Consentement", langue: "Langue", source: "Source", vend: "Bien", fiche: "Fiche", action: "Action", charge: "Chargé", reference_externe: "Référence", titre: "Fusion avec la fiche" };

const creer = async (nom: string, prenom: string, telephone: string | null, email: string | null, opts: { forcer?: boolean } = {}) => {
  const r = await C.enregistrerContact(svc, QUI, { type_contact: "personne_physique", nom, prenom, telephone, email, langue: "fr", roles: ["acheteur"], communes: ["Mamer"], prochaine_action: "Rappeler pour la visite" }, opts);
  if (!r.ok) throw new Error(`creation refusee : ${r.erreur}`);
  return r.valeur.reference;
};

// ---------------------------------------------------------------------------
// 1. Droits d'acces
// ---------------------------------------------------------------------------
const FICHIERS_SERVEUR = ["app/admin/contacts/actions.ts", "app/api/admin/exports/contacts/route.ts"];

await test("garde en tete : chaque action serveur et la route verifient l'admin avant toute lecture ou ecriture", () => {
  for (const f of FICHIERS_SERVEUR) {
    const src = lire(f);
    const fonctions = [...src.matchAll(/export async function (\w+)\s*\(/g)];
    assert.ok(fonctions.length > 0, f);
    for (const m of fonctions) {
      const corps = src.slice(m.index!);
      const garde = Math.min(...["requireAdmin()", "requireAdminRoute()"].map((g) => (corps.indexOf(g) < 0 ? Infinity : corps.indexOf(g))));
      const premiere = Math.min(...["supabaseService()", ".from(", "fetch(", "getTranslations("].map((g) => (corps.indexOf(g) < 0 ? Infinity : corps.indexOf(g))));
      assert.ok(garde < premiere, `${f} ${m[1]}`);
    }
  }
  assert.ok(/^"use server";/.test(lire("app/admin/contacts/actions.ts")));
});

await test("pages : garde requireAdminPage dans la meme fonction que supabaseService", () => {
  const pages = walk("app/admin/contacts").filter((f) => f.endsWith("page.tsx"));
  assert.ok(pages.length >= 6, String(pages.length));
  for (const f of pages) {
    const src = lire(f);
    const g = src.indexOf("await requireAdminPage()");
    assert.ok(g > 0, f);
    const s = src.indexOf("supabaseService()");
    assert.ok(s < 0 || s > g, f);
  }
});

await test("visiteur, compte sans second facteur, inconnu : chaque action refusee sans toucher la base", async () => {
  for (const qui of ["anonymous", "no_second_factor", "stranger"] as const) {
    as(qui);
    db.calls.length = 0;
    const appels = [
      A.enregistrerContactAction({ saisie: { type_contact: "personne_physique", nom: "X" } }),
      A.ajouterEchangeAction({ reference: "C-2026-0001", type: "appel", texte: "x" }),
      A.definirProchaineActionAction({ reference: "C-2026-0001", texte: "x", le: "" }),
      A.marquerFaitAction({ reference: "C-2026-0001" }),
      A.proposerBienAction({ reference: "C-2026-0001", bien: "B-2026-0001" }),
      A.ecarterDoublonAction({ a: "C-2026-0001", b: "C-2026-0002" }),
      A.fusionnerAction({ a: "C-2026-0001", b: "C-2026-0002", choix: {} }),
      A.annulerFusionAction({ fusionId: randomUUID() }),
      A.repriseAction(),
    ];
    for (const r of await Promise.all(appels)) assert.deepEqual(r, { ok: false, erreur: "interdit" }, qui);
    // Et TOUTES les actions du fichier, lues dans le module : une action ajoutee est essayee sans rien ecrire ici.
    const toutes = Object.entries(A as Record<string, unknown>).filter((e): e is [string, (x: unknown) => Promise<unknown>] => typeof e[1] === "function");
    assert.ok(toutes.length >= 16, `${toutes.length} actions`);
    for (const [nom, action] of toutes) assert.deepEqual(await action({ reference: "C-2026-0001" }), { ok: false, erreur: "interdit" }, `${qui} ${nom}`);
    assert.deepEqual(db.calls.filter((c) => /^(crm_|journal_|leads|mandats|estimation)/.test(c)), [], qui);
  }
});

await test("export : visiteur refuse (403) ; admin sans code ressaisi ni Passkey refuse, refus journalise", async () => {
  const route = await charger<{ POST: () => Promise<Response> }>("app/api/admin/exports/contacts/route.ts");
  as("anonymous");
  assert.equal((await route.POST()).status, 403);
  as("admin");
  const avant = journal().length;
  const r = await route.POST();
  assert.equal(r.status, 403);
  assert.equal(((await r.json()) as { refus: string }).refus, "code_absent");
  const l = journal().slice(avant);
  assert.equal(l.length, 1);
  assert.deepEqual([l[0].objet, l[0].action], ["contact", "refus"]);
  const src = lire("app/api/admin/exports/contacts/route.ts");
  assert.ok(/evaluerTripleAcces\(/.test(src) && /methodesSession\(/.test(src));
  assert.ok(/logSensitive\(\{[^\n]*detail: "contacts_excel"[^\n]*target: "contacts"/.test(src));
  assert.ok(/objet: "contact", action: "export"/.test(src));
});

// ---------------------------------------------------------------------------
// 2. Validation des entrees
// ---------------------------------------------------------------------------
await test("validation : references, UUID, retour vers une affaire seulement", () => {
  for (const ok of ["C-2026-0142", "C-2026-12345"]) assert.ok(O.estRefContact(ok), ok);
  for (const ko of ["C-26-1", "C-2026-0142;drop", "c-2026-0142", "A-2026-0001", "", null, 42]) assert.ok(!O.estRefContact(ko), String(ko));
  assert.ok(O.estRefBien("B-2026-0031") && !O.estRefBien("B-2026"));
  assert.ok(O.estUuid(randomUUID()) && !O.estUuid("1 or 1=1"));
  assert.equal(O.retourAutorise("/admin/affaires/A-2026-0017"), "/admin/affaires/A-2026-0017");
  for (const ko of ["https://exemple.lu", "//exemple.lu", "/admin/contacts", "/admin/affaires/../securite", "javascript:alert(1)"]) assert.equal(O.retourAutorise(ko), null, ko);
});

await test("validation : listes fermees (roles, types, options, communes officielles), bornes", () => {
  const base = { type_contact: "personne_physique" as const, nom: "Test" };
  assert.ok(C.validerSaisie({ ...base, roles: ["acheteur"], types_bien: ["maison"], options_bien: ["jardin"], communes: ["Mamer", "Steinfort"], budget_min: 1, budget_max: 2, chambres_min: 3 }).ok);
  const refus: [Record<string, unknown>, string][] = [
    [{ roles: ["administrateur"] }, "roles"],
    [{ types_bien: ["chateau"] }, "types_bien"],
    [{ options_bien: ["helipad"] }, "options_bien"],
    [{ communes: ["Paris"] }, "communes"],
    [{ communes: Array(31).fill("Mamer") }, "communes"],
    [{ projet: "vente" }, "projet"],
    [{ budget_min: 5, budget_max: 1 }, "budget"],
    [{ budget_min: Number.NaN }, "budget"],
    [{ chambres_min: 99 }, "chambres_min"],
    [{ type_contact: "robot" }, "type_contact"],
    [{ source: "rumeur" }, "source"],
    [{ prochaine_action: "x".repeat(301) }, "prochaine_action"],
    [{ reference_externe: "<script>" }, "reference_externe"],
    [{ nom: "" }, "nom"],
  ];
  for (const [ajout, code] of refus) {
    const r = C.validerSaisie({ ...base, ...ajout } as never);
    assert.ok(!r.ok && r.erreur === code, `${JSON.stringify(ajout).slice(0, 60)} -> ${r.ok ? "accepte" : r.erreur}`);
  }
  assert.ok(C.choixValide({ nom: "a", telephone: "b" }));
  for (const ko of [{ nom: "c" }, { pirate: "a" }, [], null, "a"]) assert.ok(!C.choixValide(ko), JSON.stringify(ko));
});

await test("validation : un admin qui envoie une saisie invalide est refuse sans ecriture", async () => {
  as("admin");
  db.calls.length = 0;
  assert.deepEqual(await A.enregistrerContactAction({ saisie: { type_contact: "robot", nom: "X" } }), { ok: false, erreur: "saisie" });
  assert.deepEqual(await A.enregistrerContactAction({ reference: "C-x", saisie: { type_contact: "personne_physique", nom: "X" } }), { ok: false, erreur: "reference" });
  assert.deepEqual(await A.ajouterEchangeAction({ reference: "pas une ref", type: "appel", texte: "" }), { ok: false, erreur: "saisie" });
  assert.deepEqual(await A.proposerBienAction({ reference: "C-2026-0001", bien: "1 or 1=1" }), { ok: false, erreur: "saisie" });
  assert.deepEqual(await A.fusionnerAction({ a: "C-2026-0001", b: "C-2026-0001", choix: {} }), { ok: false, erreur: "saisie" });
  assert.deepEqual(await A.annulerFusionAction({ fusionId: "x" }), { ok: false, erreur: "saisie" });
  assert.deepEqual(await A.definirProchaineActionAction({ reference: "C-2026-0001", texte: "x", le: "demain" }), { ok: false, erreur: "date" });
  assert.equal(db.calls.filter((c) => /:(POST|PATCH|DELETE)$/.test(c)).length, 0);
});

await test("historique : fusion et reprise ne se saisissent pas a la main (liste fermee)", async () => {
  const codes = C.TYPES_ECHANGE_SAISIS.map((x) => x.code);
  assert.ok(!codes.includes("fusion") && !codes.includes("reprise") && codes.includes("appel"));
  const ref = await creer("Lambert", "Nina", "+352 691 000 014", "exemple140@domaine-test.lu");
  for (const t of ["fusion", "reprise", "texte libre"]) assert.deepEqual(await C.ajouterEchange(svc, QUI, ref, t, "x"), { ok: false, erreur: "type" });
});

// ---------------------------------------------------------------------------
// 3. Chiffrement, journal
// ---------------------------------------------------------------------------
await test("creation : champs personnels et prochaine action chiffres, empreintes posees, journal « creation »", async () => {
  const ref = await creer("Exemple 1", "Client", "+352 621 000 011", "exemple141@domaine-test.lu");
  const l = parRef(ref);
  for (const k of ["nom", "prenom", "telephone", "email", "prochaine_action"]) assert.ok(String(l[k]).startsWith("f1:"), k);
  assert.ok(String(l.empreinte_telephone).startsWith("h1:") && String(l.empreinte_email).startsWith("h1:"));
  // Une valeur chiffree est du hasard en base64 : « 621 » peut y tomber seul
  // (un essai sur deux). On separe donc : aucune donnee, meme partielle, dans
  // ce qui est lisible ; aucune donnee entiere dans ce qui est chiffre.
  const valeurs = Object.values(l).flatMap((v) => (Array.isArray(v) ? v : [v])).map((v) => (typeof v === "string" ? v : JSON.stringify(v) ?? ""));
  const lisibles = valeurs.filter((v) => !/^(f1|h1):/.test(v)).filter((v) => v !== l.id).join("\n");
  const scelles = valeurs.filter((v) => /^(f1|h1):/.test(v)).join("\n");
  assert.ok(valeurs.some((v) => v.startsWith("f1:")) && lisibles.includes(ref), "les deux parts sont bien remplies");
  for (const x of ["Exemple", "621", "000 011", "000011", "domaine-test", "Rappeler"]) assert.ok(!lisibles.includes(x), `donnee lisible : ${x}`);
  for (const x of ["Exemple 1", "621 000 011", "621000011", "exemple141@domaine-test.lu", "Rappeler pour la visite"]) assert.ok(!scelles.includes(x), `donnee en clair dans un champ chiffre : ${x}`);
  assert.deepEqual(l.roles, ["acheteur"]);
  assert.ok(journal().some((j) => j.objet === "contact" && j.action === "creation" && j.cible_reference === ref));
});

await test("creation : doublon par telephone refuse (references renvoyees), « Créer quand même » accepte", async () => {
  const r = await C.enregistrerContact(svc, QUI, { type_contact: "personne_physique", nom: "Exemple 1-Bis", prenom: "Client", telephone: "00352 621 000 011" });
  assert.ok(!r.ok && r.erreur === "doublon" && r.doublons?.length === 1 && O.estRefContact(r.doublons[0]), JSON.stringify(r));
  const forcee = await C.enregistrerContact(svc, QUI, { type_contact: "personne_physique", nom: "Exemple 1-Bis", prenom: "Client", telephone: "00352 621 000 011" }, { forcer: true });
  assert.ok(forcee.ok);
});

await test("modification : empreintes recalculees, journal « modification »", async () => {
  const ref = await creer("Exemple 14", "Client", "+352 621 000 015", null);
  const avant = parRef(ref).empreinte_telephone;
  const r = await C.enregistrerContact(svc, QUI, { type_contact: "personne_physique", nom: "Exemple 14", prenom: "Client", telephone: "+352 621 000 016", email: "exemple142@domaine-test.lu" }, { reference: ref });
  assert.ok(r.ok);
  const l = parRef(ref);
  assert.notEqual(l.empreinte_telephone, avant);
  assert.ok(String(l.empreinte_email).startsWith("h1:"));
  assert.ok(journal().some((j) => j.action === "modification" && j.cible_reference === ref));
});

await test("prochaine action et historique : toujours chiffres ; « Marquer comme fait » ecrit action_faite et vide l'action", async () => {
  const ref = await creer("Exemple 16", "Client", "+352 621 000 017", null);
  assert.deepEqual(await C.definirProchaineAction(svc, QUI, ref, "Rappeler Client Exemple 16 au +352 621 000 017", new Date().toISOString()), { ok: true, valeur: true });
  const l = parRef(ref);
  assert.ok(String(l.prochaine_action).startsWith("f1:") && !String(l.prochaine_action).includes("Exemple 16"));
  assert.deepEqual(await C.ajouterEchange(svc, QUI, ref, "appel", "Client Exemple 16 veut visiter samedi"), { ok: true, valeur: true });
  assert.deepEqual(await C.marquerFait(svc, QUI, ref), { ok: true, valeur: true });
  const h = (db.tables.crm_historique as Ligne[]).filter((x) => x.contact_id === l.id);
  assert.deepEqual(h.map((x) => x.type_echange).sort(), ["action_faite", "appel"]);
  for (const x of h) assert.ok(String(x.texte).startsWith("f1:") && !String(x.texte).includes("Exemple 16"));
  assert.equal(parRef(ref).prochaine_action, null);
  assert.equal(parRef(ref).prochaine_action_le, null);
  const lu = h.map((x) => C.contactLu({ ...x }) && x);
  assert.equal(lu.length, 2);
});

await test("fiche : ouverture journalisee avant tout dechiffrement ; journal indisponible = fiche refusee", async () => {
  const ref = await creer("Exemple 17", "Client", "+352 621 000 018", null);
  const r = await C.ouvrirFiche(svc, QUI, ref);
  assert.ok(r.ok);
  assert.equal(r.ok && r.valeur.contact.nom, "Exemple 17");
  assert.ok(journal().some((j) => j.objet === "contact" && j.action === "ouverture" && j.cible_reference === ref));
  assert.ok(parRef(ref).premiere_ouverture_le, "premiere ouverture notee");
  db.missing.add("journal_acces_conformite");
  db.calls.length = 0;
  const refus = await C.ouvrirFiche(svc, QUI, ref);
  db.missing.delete("journal_acces_conformite");
  assert.deepEqual(refus, { ok: false, erreur: "journal" });
  assert.equal(db.calls.filter((c) => c === "crm_contacts:GET").length, 1, "seule la reference est lue");
});

await test("doublons ecartes : paire rangee (contact_a < contact_b) quel que soit l'ordre, une seule ligne", async () => {
  const x = await creer("Exemple 18", "Client", "+352 621 000 019", null);
  const y = await creer("Exemple 18", "Client", "+352 621 000 019", null, { forcer: true });
  assert.deepEqual(await C.ecarterDoublon(svc, QUI, y, x), { ok: true, valeur: true });
  const e = (db.tables.crm_doublons_ecartes as Ligne[]).at(-1)!;
  assert.ok(String(e.contact_a) < String(e.contact_b));
  assert.deepEqual(O.paireRangee("b", "a"), { contact_a: "a", contact_b: "b" });
  const liste = await C.chargerListe(svc);
  assert.ok(!liste.paires.some((p) => [p.a, p.b].includes(x) && [p.a, p.b].includes(y)), "paire ecartee absente de la liste");
  assert.ok(liste.paires.length >= 1, "les autres doublons restent signales");
});

// ---------------------------------------------------------------------------
// 4. Fusion et annulation
// ---------------------------------------------------------------------------
await test("fusion : instantane, valeurs choisies, parties et historique rattaches, puis annulation complete", async () => {
  const g = await creer("Exemple 3", "Client", "+352 621 000 020", "exemple143@domaine-test.lu");
  const a = await creer("Exemple 3a", "Client", "+352 621 000 021", "exemple144@domaine-test.lu");
  const G = parRef(g);
  const Ab = parRef(a);
  const telAbsorbe = Ab.telephone;
  const affaire1 = randomUUID();
  const affaire2 = randomUUID();
  const autre = randomUUID();
  (db.tables.crm_parties as Ligne[]).push(
    { id: "p-1", affaire_id: affaire1, contact_id: Ab.id, role: "acquereur", societe_representee_id: null },
    { id: "p-2", affaire_id: affaire2, contact_id: autre, role: "mandataire", societe_representee_id: Ab.id },
    { id: "p-3", affaire_id: affaire2, contact_id: G.id, role: "vendeur", societe_representee_id: null },
  );
  await C.ajouterEchange(svc, QUI, a, "appel", "Echange de la fiche absorbee");
  const histA = (db.tables.crm_historique as Ligne[]).filter((h) => h.contact_id === Ab.id).map((h) => h.id);
  const avantG = { ...G };

  const r = await C.fusionner(svc, QUI, g, a, { telephone: "b", nom: "a" }, LIBELLES);
  assert.ok(r.ok, JSON.stringify(r));
  const fusion = (db.tables.crm_fusions as Ligne[]).at(-1)!;
  assert.equal((fusion.avant_absorbe as Ligne).telephone, telAbsorbe, "instantane : valeur chiffree copiee telle quelle");
  assert.ok(String((fusion.avant_garde as Ligne).nom).startsWith("f1:"));
  assert.equal(parRef(g).telephone, telAbsorbe, "telephone choisi sur la fiche B");
  assert.equal(parRef(g).empreinte_telephone, Ab.empreinte_telephone);
  assert.equal(parRef(a).fusionne_dans, G.id);
  const parties = db.tables.crm_parties as Ligne[];
  assert.equal(parties.find((p) => p.id === "p-1")!.contact_id, G.id);
  assert.equal(parties.find((p) => p.id === "p-2")!.societe_representee_id, G.id);
  assert.deepEqual([...(fusion.parties_deplacees as string[])].sort(), ["p-1", "p-2"]);
  for (const id of histA) assert.equal((db.tables.crm_historique as Ligne[]).find((h) => h.id === id)!.contact_id, G.id);
  const ligneFusion = (db.tables.crm_historique as Ligne[]).find((h) => h.contact_id === G.id && h.type_echange === "fusion")!;
  assert.ok(String(ligneFusion.texte).startsWith("f1:"), "valeurs non retenues chiffrees");
  assert.ok(journal().some((j) => j.action === "fusion" && j.cible_reference === g));
  const liste = await C.chargerListe(svc);
  assert.ok(!liste.contacts.some((c) => c.reference === a), "fiche fusionnee absente de la liste");

  const annul = await C.annulerFusion(svc, QUI, String(fusion.id));
  assert.ok(annul.ok, JSON.stringify(annul));
  assert.equal(parRef(a).fusionne_dans, null);
  assert.equal(parRef(g).telephone, avantG.telephone);
  assert.equal(parRef(g).empreinte_telephone, avantG.empreinte_telephone);
  assert.equal(parties.find((p) => p.id === "p-1")!.contact_id, Ab.id);
  assert.equal(parties.find((p) => p.id === "p-2")!.societe_representee_id, Ab.id);
  assert.equal(parties.find((p) => p.id === "p-3")!.contact_id, G.id, "partie propre a la fiche gardee intacte");
  for (const id of histA) assert.equal((db.tables.crm_historique as Ligne[]).find((h) => h.id === id)!.contact_id, Ab.id);
  assert.ok((db.tables.crm_fusions as Ligne[]).at(-1)!.annulee_le);
  assert.deepEqual(await C.annulerFusion(svc, QUI, String(fusion.id)), { ok: false, erreur: "deja_annulee" });
});

await test("fusion : refusee si les deux fiches sont dans la meme affaire au meme role ; annulation refusee apres 30 jours", async () => {
  const g = await creer("Exemple 19", "Client", "+352 621 000 022", null);
  const a = await creer("Exemple 19", "Client", "+352 621 000 022", null, { forcer: true });
  const affaire = randomUUID();
  (db.tables.crm_parties as Ligne[]).push(
    { id: "p-10", affaire_id: affaire, contact_id: parRef(g).id, role: "vendeur", societe_representee_id: null },
    { id: "p-11", affaire_id: affaire, contact_id: parRef(a).id, role: "vendeur", societe_representee_id: null },
  );
  const avant = (db.tables.crm_fusions as Ligne[]).length;
  assert.deepEqual(await C.fusionner(svc, QUI, g, a, {}, LIBELLES), { ok: false, erreur: "parties_conflit" });
  assert.equal((db.tables.crm_fusions as Ligne[]).length, avant, "rien ecrit");
  db.tables.crm_parties = (db.tables.crm_parties as Ligne[]).filter((p) => p.id !== "p-11");
  const r = await C.fusionner(svc, QUI, g, a, {}, LIBELLES);
  assert.ok(r.ok);
  const plusTard = new Date(Date.now() + 31 * 86_400_000);
  assert.deepEqual(await C.annulerFusion(svc, QUI, r.ok ? r.valeur.fusionId : "", { maintenant: plusTard }), { ok: false, erreur: "delai_depasse" });
  assert.deepEqual(await C.fusionner(svc, QUI, g, a, {}, LIBELLES), { ok: false, erreur: "deja_fusionne" });
});

// ---------------------------------------------------------------------------
// 5. Reprise des demandes
// ---------------------------------------------------------------------------
await test("reprise : apercu en comptes, nouveaux contacts chiffres, rattachements, rejouee = zero creation", async () => {
  const existant = await creer("Exemple 5", "Client", "+352 621 000 023", null);
  db.tables.leads = [
    { id: "l-1", created_at: "2026-11-01T10:00:00.000Z", first_name: "Clientine", last_name: "Exemple 13", email: "exemple145@domaine-test.lu", phone: "+352 661 000 001", type: "buy", message: "Je cherche une maison", status: "new" },
    { id: "l-2", created_at: "2026-11-05T10:00:00.000Z", first_name: "Clientine", last_name: "Exemple 13", email: "EXEMPLE145@DOMAINE-TEST.LU", phone: null, type: "contact", message: "Relance", status: "new" },
    { id: "l-3", created_at: "2026-11-06T10:00:00.000Z", first_name: "Client", last_name: "Exemple 5", email: null, phone: "00352 621 000 023", type: "sell", message: null, status: "new" },
    { id: "l-4", created_at: "2026-11-07T10:00:00.000Z", first_name: "Client", last_name: "Exemple 99", email: "exemple146@domaine-test.lu", phone: null, type: "buy", message: null, status: "deleted" },
  ];
  db.tables.estimation_requests = [{ id: "e-1", created_at: "2026-11-08T10:00:00.000Z", contact_email: "exemple147@domaine-test.lu", contact_phone: null, contact_name: "Luc Wagner", status: "new" }];
  db.tables.mandats = [{ id: "m-1", created_at: "2026-11-09T10:00:00.000Z", client_name: "Client Exemple 15", client_email: "exemple148@domaine-test.lu", client_phone: "+352 621 000 024", type_transaction: "vente", status: "actif" }];
  const nbAvant = contacts().length;

  const plan = await C.planifierReprise(svc);
  assert.ok(plan.ok);
  assert.deepEqual(plan.ok && plan.valeur.comptes, { leads: { nouveau: 1, rattache: 2, deja: 0, efface: 0 }, estimations: { nouveau: 1, rattache: 0, deja: 0, efface: 0 }, mandats: { nouveau: 1, rattache: 0, deja: 0, efface: 0 } });
  assert.equal(contacts().length, nbAvant, "l'apercu n'ecrit rien");

  const r1 = await C.executerReprise(svc, QUI);
  assert.deepEqual(r1, { ok: true, valeur: { crees: 3, rattaches: 2, deja: 0, echecs: 0 } });
  const nouveaux = contacts().slice(nbAvant);
  assert.equal(nouveaux.length, 3);
  for (const c of nouveaux) {
    assert.ok(String(c.nom).startsWith("f1:") && String(c.email).startsWith("f1:"));
    assert.ok(c.origine_table && c.origine_id);
  }
  const sara = nouveaux.find((c) => c.origine_id === "l-1")!;
  assert.deepEqual(sara.roles, ["acheteur"]);
  assert.equal(sara.source, "site_internet");
  assert.deepEqual(nouveaux.find((c) => c.origine_id === "m-1")!.roles, ["vendeur"]);
  assert.equal(nouveaux.find((c) => c.origine_id === "m-1")!.source, "reprise_dossier");
  const hist = db.tables.crm_historique as Ligne[];
  assert.ok(hist.some((h) => h.contact_id === sara.id && h.type_echange === "demande" && h.le === "2026-11-01T10:00:00.000Z"), "date d'origine gardee");
  assert.ok(hist.some((h) => h.contact_id === sara.id && h.type_echange === "reprise" && h.le === "2026-11-05T10:00:00.000Z"), "seconde demande rattachee a Sara");
  assert.ok(hist.some((h) => h.contact_id === parRef(existant).id && h.type_echange === "reprise"), "demande rattachee au contact existant");
  const lj = journal().filter((j) => j.action === "reprise").at(-1)!;
  assert.equal(lj.detail, "crees:3 rattaches:2 deja:0 echecs:0");
  assert.ok(!/Clientine|Exemple 13|exemple14[5-8]@/i.test(JSON.stringify(journal())));

  const nbHist = hist.length;
  const r2 = await C.executerReprise(svc, QUI);
  assert.deepEqual(r2, { ok: true, valeur: { crees: 0, rattaches: 0, deja: 5, echecs: 0 } });
  assert.equal(contacts().length, nbAvant + 3, "aucun doublon a la seconde reprise");
  assert.equal((db.tables.crm_historique as Ligne[]).length, nbHist, "aucune ligne d'historique en double");
});

await test("reprise : sans cle de chiffrement, rien n'est ecrit en clair", async () => {
  const cle = process.env.FIELD_ENCRYPTION_KEY;
  delete process.env.FIELD_ENCRYPTION_KEY;
  const n = contacts().length;
  const r = await C.executerReprise(svc, QUI);
  process.env.FIELD_ENCRYPTION_KEY = cle;
  assert.deepEqual(r, { ok: false, erreur: "cle_absente" });
  assert.equal(contacts().length, n);
});

// ---------------------------------------------------------------------------
// 6. Score, recherche, IA
// ---------------------------------------------------------------------------
await test("biens qui correspondent : score sur type, commune, budget, chambres ; autre projet exclu", () => {
  const crit = { projet: "achat" as const, types_bien: ["maison"], communes: ["Mamer"], chambres_min: 4, budget_min: 1_000_000, budget_max: 1_500_000 };
  const bien = { id: "1", reference: "B-2026-0031", titre: "Maison", commune: "Mamer", ville: "Mamer", prix: 1_400_000, chambres: 4, type_slug: "maison-individuelle", transaction: "sale" };
  assert.equal(O.scoreBien(crit, bien)?.score, 100);
  assert.equal(O.scoreBien(crit, { ...bien, transaction: "rent" }), null);
  const cher = O.scoreBien(crit, { ...bien, prix: 1_545_000 });
  assert.ok(cher && cher.score < 100 && cher.au_dessus_pct === 3);
  assert.equal(O.typeBienDeSlug("penthouse"), "appartement");
  assert.equal(O.typeBienDeSlug("terrain-a-batir"), "terrain");
  assert.equal(O.scoreBien({ projet: null, types_bien: [], communes: [], chambres_min: null, budget_min: null, budget_max: null }, bien), null);
});

await test("recherche de la liste : nom sans accent, reference partielle, telephone normalise", () => {
  const c = { reference: "C-2026-0142", nom: "Exemple 1", prenom: "Client", telephone: "+352 621 000 011" };
  assert.ok(O.correspondRecherche(c, "client exem"));
  assert.ok(O.correspondRecherche(c, "EXÉMPLE 1"));
  assert.ok(O.correspondRecherche(c, "0142"));
  assert.ok(O.correspondRecherche(c, "C-2026-0142"));
  assert.ok(O.correspondRecherche(c, "621 000 0"));
  assert.ok(!O.correspondRecherche(c, "Exemple 5"));
});

await test("IA : aucun fichier des contacts n'appelle une IA ni ne cite une adresse d'API", () => {
  const fichiers = [...walk("app/admin/contacts"), ...walk("lib/crm").filter((f) => /contacts/.test(f)), "app/api/admin/exports/contacts/route.ts"];
  for (const f of fichiers) {
    const src = lire(f);
    assert.ok(!/@\/lib\/(claude|elena|chatbot|search\/claude|mistral)|versIA|api\.anthropic|api\.mistral|api\.openai/.test(src), f);
  }
});

// ---------------------------------------------------------------------------
// 7. Ecrans : textes, couleurs, traductions
// ---------------------------------------------------------------------------
const ECRANS = [...walk("app/admin/contacts"), "app/api/admin/exports/contacts/route.ts", "lib/crm/contacts.ts", "lib/crm/contacts-outils.ts", "scripts/captures-2b/ecrans-contacts.tsx"];

await test("ecrans : aucun tiret long ou moyen, aucun code hexadecimal de couleur, aucun texte coupe", () => {
  for (const f of ECRANS) {
    const src = lire(f);
    assert.ok(!/[–—]/.test(src), `tiret dans ${f}`);
    if (/\.(tsx|css)$/.test(f)) assert.ok(!/#[0-9a-fA-F]{3}(?:[0-9a-fA-F]{3})?(?:[0-9a-fA-F]{2})?\b/.test(src), `hexadecimal dans ${f}`);
    assert.ok(!/\b(truncate|text-ellipsis|whitespace-nowrap)\b/.test(src), `texte coupe dans ${f}`);
  }
  const css = lire("app/admin/contacts/_components/contacts.css");
  for (const regle of css.split("}").map((r) => r.trim()).filter((r) => r && !r.startsWith("@media") && !r.startsWith("/*"))) {
    const selecteur = regle.split("{")[0].replace(/\/\*[\s\S]*?\*\//g, "").trim();
    if (!selecteur || selecteur.startsWith("@")) continue;
    assert.ok(selecteur.split(",").every((s) => s.trim().startsWith("body[data-admin]")), `regle hors admin : ${selecteur}`);
  }
});

await test("traductions : chaque t(\"...\") des ecrans existe en fr, en et de (admin_contacts)", () => {
  const msgs = Object.fromEntries(["fr", "en", "de"].map((l) => [l, JSON.parse(lire(`messages/${l}.json`)) as Record<string, Record<string, unknown>>]));
  const get = (o: unknown, cle: string) => cle.split(".").reduce<unknown>((x, k) => (x && typeof x === "object" ? (x as Record<string, unknown>)[k] : undefined), o);
  const cles = new Set<string>();
  /** Cles d'un autre espace de textes, lues avec leur espace (28 dec. 2026). */
  const ailleurs = new Set<string>();
  /** Espace de textes de chaque t(...) : la derniere declaration avant l'appel, sinon admin_contacts. */
  const espaces = (src: string) => {
    const decl = [...src.matchAll(/\bconst (\w+) = (?:await )?(?:useTranslations|getTranslations)\(\s*(?:\{[^}]*?namespace:\s*)?"([\w.]+)"/g)].map((m) => ({ nom: m[1], espace: m[2], i: m.index! }));
    return { noms: new Set(["t", ...decl.map((d) => d.nom)]), de: (nom: string, i: number) => decl.filter((d) => d.nom === nom && d.i < i).at(-1)?.espace ?? "admin_contacts" };
  };
  // L'ecran d'import (app/admin/contacts/importer) utilise l'espace admin_import,
  // verifie par scripts/test-import-apimo.mts ; la fiche KYC en 4 etapes
  // (kyc/, KycView.tsx) l'espace admin_kyc, verifie par scripts/test-fiche-kyc4.mts.
  const autreEspace = (x: string) => x.startsWith("app/admin/contacts/importer/") || x.startsWith("app/admin/contacts/[ref]/kyc/") || x.endsWith("/KycView.tsx");
  for (const f of ECRANS.filter((x) => /\.(tsx?|mts)$/.test(x) && !x.startsWith("lib/") && !autreEspace(x))) {
    const src = lire(f);
    const e = espaces(src);
    for (const m of src.matchAll(/(?<![\w.])(\w+)\("([a-z][a-z_.0-9]*)"/g)) {
      if (!e.noms.has(m[1])) continue;
      const espace = e.de(m[1], m.index!);
      if (espace === "admin_contacts") cles.add(m[2]);
      else ailleurs.add(`${espace}.${m[2]}`);
    }
  }
  assert.ok(ailleurs.size > 30, `cles des autres espaces : ${ailleurs.size}`);
  for (const f of ["filtre.tous", "filtre.acheteur", "filtre.vendeur", "filtre.locataire", "filtre.bailleur", "filtre.retard", "filtre.nouveaux", "filtre.doublons"]) cles.add(f);
  for (const c of C.CHAMPS_FUSION) cles.add(`fusion_champ.${c}`);
  for (const k of ["verifie", "en_cours", "refuse", "aucun"]) cles.add(`kyc.${k}`);
  for (const k of ["session", "code_absent", "code_ancien", "passkey_absente", "journal"]) cles.add(`refus.${k}`);
  for (const k of ["interdit", "code", "aucun_code", "echec"]) cles.add(`code.${k}`);
  // Codes d'erreur renvoyes par lib/crm/contacts.ts et les actions.
  // Dans lib/conformite/donnees.ts, seules validerContact et creerContact servent aux contacts.
  const donnees = lire("lib/conformite/donnees.ts");
  const partieContacts = donnees.slice(donnees.indexOf("export function validerContact"), donnees.indexOf("export async function creerAffaire"));
  for (const src of [lire("lib/crm/contacts.ts"), lire("app/admin/contacts/actions.ts"), partieContacts]) for (const m of src.matchAll(/erreur: "([a-z_0-9]+)"/g)) cles.add(`erreurs.${m[1]}`);
  assert.ok(cles.size > 150, String(cles.size));
  for (const l of ["fr", "en", "de"]) {
    const ns = msgs[l].admin_contacts;
    const manque = [...cles].filter((k) => typeof get(ns, k) !== "string");
    assert.deepEqual(manque, [], l);
    assert.deepEqual([...ailleurs].filter((k) => typeof get(msgs[l], k) !== "string"), [], `${l}, autres espaces`);
    assert.ok(!/[–—]/.test(JSON.stringify(ns)), `tiret dans ${l}`);
    const sj = msgs[l].admin_security_journal as Record<string, string>;
    assert.ok(sj.detail_contacts_excel && sj.target_contacts, `journal de securite ${l}`);
  }
});

await test("traductions des listes fermees utilisees par les ecrans (admin_listes, fusionne par un autre agent)", () => {
  const fr = JSON.parse(lire("messages/fr.json")) as Record<string, Record<string, Record<string, string>>>;
  assert.ok(fr.admin_listes, "admin_listes present (l'essai n'est plus jamais saute)");
  const L = C.LISTES_CONTACT;
  const attendu: [string, readonly { code: string }[]][] = [
    ["types_contact", L.TYPES_CONTACT], ["langues", L.LANGUES], ["sources_contact", L.SOURCES_CONTACT], ["roles_contact", L.ROLES_CONTACT],
    ["projets", L.PROJETS], ["types_bien_recherche", L.TYPES_BIEN_RECHERCHE], ["options_bien", L.OPTIONS_BIEN], ["types_echange", C.TYPES_ECHANGE_SAISIS],
  ];
  for (const l of ["fr", "en", "de"]) {
    const ns = (JSON.parse(lire(`messages/${l}.json`)) as Record<string, Record<string, Record<string, string>>>).admin_listes;
    const manque = attendu.flatMap(([liste, codes]) => codes.filter((c) => !ns?.[liste]?.[c.code]).map((c) => `${liste}.${c.code}`));
    for (const m of ["meme_telephone", "meme_email", "nom_proche"]) if (!ns?.motifs_doublon?.[m]) manque.push(`motifs_doublon.${m}`);
    for (const o of ["leads", "estimations", "mandats"]) if (!ns?.origines_reprise?.[o]) manque.push(`origines_reprise.${o}`);
    assert.deepEqual(manque, [], l);
  }
});

await test("aucun appel reseau", () => {
  assert.deepEqual(db.blocked, []);
});

console.log(`${reussis} reussi(s), ${echecs} echec(s)`);
process.exit(echecs ? 1 : 0);
