// Espace conformite utilisable (11 dec. 2026). Sans reseau, sans base :
// actions chargees avec des remplacants (garde admin, client de service).
//  - « Telecharger les listes maintenant » refuse sans admin (aucun appel
//    a la base, aucun reseau), anti double clic du serveur ;
//  - depot d'un document signe refuse sans admin, fichier chiffre, date
//    reportee dans les reglages ;
//  - aucun nom de client dans les journaux (journal des acces, journal des
//    taches, console) ;
//  - tache du matin : listes UE puis ONU isolees et dans un budget de temps ;
//  - modeles 07 et 08 : copie a jour, preremplissage, rendu PDF et Word ;
//  - chaque point AED non pret a une action ; filtres des dossiers ;
//  - SQL 52 : relancable, regles reservees a is_mapa_admin(), aucune
//    donnee existante modifiee.
// Lancement : node --import tsx scripts/test-espace-conformite.mts
import { strict as assert } from "node:assert";
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import Module, { createRequire } from "node:module";
import { join } from "node:path";

process.env.FIELD_ENCRYPTION_KEY = randomBytes(32).toString("base64");
const racine = join(import.meta.dirname, "..");
const lire = (f: string) => readFileSync(join(racine, f), "utf8");
const require = createRequire(import.meta.url);

let ok = 0;
let ko = 0;
const test = async (name: string, fn: () => Promise<void> | void) => {
  try {
    await fn();
    ok++;
    console.log(`OK   ${name}`);
  } catch (e) {
    ko++;
    console.log(`FAIL ${name}\n     ${e instanceof Error ? e.message || e.stack : String(e)}`);
  }
};

// ---------------------------------------------------------------------------
// Remplacants : garde admin et client de service (aucune vraie base)
// ---------------------------------------------------------------------------

type Etat = { admin: boolean; appelsService: number; ecrits: { table: string; op: string; valeurs: unknown }[]; fichiers: { chemin: string; octets: number; contenu: Buffer }[]; journalRecents: number; concurrent: boolean; panne: string | null };
const etat: Etat = { admin: false, appelsService: 0, ecrits: [], fichiers: [], journalRecents: 0, concurrent: false, panne: null };
/** Lignes des journaux ecrites pendant TOUS les essais (reinit ne les efface pas). */
const journaux: string[] = [];

type LigneJournal = { id: string; le: string; detail: string };
const ilYA = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();
/**
 * Contenu du journal au moment de la lecture. Toujours presentes, et que la
 * demande doit ecarter elle-meme : une demande de plus de 6 minutes et une
 * ligne recente d'une autre nature.
 */
function lignesDuJournal(): LigneJournal[] {
  const nos = etat.ecrits.filter((e) => e.table === "journal_acces_conformite" && e.op === "insert").map((e, i) => ({ id: `n${i}`, le: new Date().toISOString(), detail: (e.valeurs as { detail: string }).detail }));
  return [
    ...nos,
    // Ecrite juste avant la notre, visible seulement apres notre ecriture.
    ...(etat.concurrent && nos.length ? [{ id: "c", le: ilYA(0.01), detail: "listes_sanctions:demande:concurrente" }] : []),
    ...(etat.journalRecents ? [{ id: "a", le: ilYA(5.5), detail: "listes_sanctions:demande:autre" }] : []),
    { id: "v", le: ilYA(6.5), detail: "listes_sanctions:demande:ancienne" },
    { id: "b", le: ilYA(1), detail: "listes_sanctions:ue=a_jour,onu=a_jour" },
  ];
}

function fauxService() {
  etat.appelsService++;
  const from = (table: string) => {
    const q: Record<string, unknown> = {};
    let op = "select";
    // Les filtres du journal sont vraiment appliques (audit H20).
    const filtres: ((l: Record<string, string>) => boolean)[] = [];
    const tri: { col: string; sens: number }[] = [];
    let max = Infinity;
    const fin = () => {
      if (op !== "select" && etat.panne === table) return { data: null, error: { code: "42501", message: "refus pour Gérant Test, Dupont-Jean-signe.pdf" } };
      if (table === "journal_acces_conformite" && op === "select") {
        const lues = (lignesDuJournal() as unknown as Record<string, string>[]).filter((l) => filtres.every((f) => f(l)));
        lues.sort((a, b) => tri.map(({ col, sens }) => (a[col] < b[col] ? -sens : a[col] > b[col] ? sens : 0)).find(Boolean) ?? 0);
        return { data: lues.slice(0, max), error: null };
      }
      if (table === "sanctions_listes" && op === "select") return { data: null, error: null };
      return { data: op === "insert" ? { id: "nouvelle" } : [], error: null };
    };
    Object.assign(q, {
      select: () => q,
      eq: (c: string, v: string) => (filtres.push((l) => l[c] === String(v)), q),
      gte: (c: string, v: string) => (filtres.push((l) => l[c] >= v), q),
      like: (c: string, v: string) => (filtres.push((l) => new RegExp(`^${v.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/%/g, ".*").replace(/_/g, ".")}$`).test(l[c])), q),
      in: (c: string, v: string[]) => (filtres.push((l) => v.includes(l[c])), q),
      order: (col: string, o?: { ascending?: boolean }) => (tri.push({ col, sens: o?.ascending === false ? -1 : 1 }), q),
      limit: (n: number) => ((max = n), q),
      range: () => q,
      insert: (v: unknown) => {
        op = "insert";
        etat.ecrits.push({ table, op, valeurs: v });
        if (/journal/.test(table)) journaux.push(JSON.stringify(v));
        return q;
      },
      update: (v: unknown) => ((op = "update"), etat.ecrits.push({ table, op, valeurs: v }), q),
      delete: () => ((op = "delete"), etat.ecrits.push({ table, op, valeurs: null }), q),
      maybeSingle: async () => fin(),
      single: async () => fin(),
      then: (res: (v: unknown) => void) => res(fin()),
    });
    return q;
  };
  return {
    from,
    storage: {
      from: () => ({
        upload: async (chemin: string, contenu: Buffer) => (etat.fichiers.push({ chemin, octets: contenu.length, contenu }), { error: null }),
        remove: async () => (etat.ecrits.push({ table: "storage", op: "remove", valeurs: null }), { error: null }),
      }),
    },
  };
}

const M = Module as unknown as { _load: (r: string, ...x: unknown[]) => unknown };
const charger = M._load;
M._load = function (requete: string, ...reste: unknown[]) {
  if (requete === "server-only") return {};
  if (requete === "@/lib/admin/require-admin") {
    return {
      requireAdmin: async () => (etat.admin ? { ok: true, user: { email: "Exemple157@Domaine-Test.lu" } } : { ok: false }),
      requireAdminRoute: async () => ({ ok: false, response: new Response(null, { status: 403 }) }),
      requireAdminPage: async () => { throw new Error("page"); },
    };
  }
  if (requete === "@/lib/supabase-service") return { supabaseService: fauxService };
  return charger.call(this, requete, ...reste);
};

// Reseau : toute sortie est une erreur (en plus de no-network.mjs).
const fetchOrigine = globalThis.fetch;
let appelsReseau = 0;
globalThis.fetch = (async () => {
  appelsReseau++;
  throw new Error("reseau interdit");
}) as typeof fetch;

// Console : tout ce qui est ecrit est garde pour chercher un nom.
const consoleEcrit: string[] = [];
for (const k of ["log", "error", "warn", "info"] as const) {
  const orig = console[k].bind(console);
  console[k] = (...a: unknown[]) => {
    if (k !== "log") consoleEcrit.push(a.map((x) => (typeof x === "string" ? x : JSON.stringify(x))).join(" "));
    else orig(...a);
  };
}

const listesActions = require("../app/admin/conformite/listes-actions.ts") as typeof import("../app/admin/conformite/listes-actions");
const documentsActions = require("../app/admin/conformite/documents-actions.ts") as typeof import("../app/admin/conformite/documents-actions");
const { dechiffrerFichier } = require("../lib/conformite/fichiers.ts") as typeof import("../lib/conformite/fichiers");

const reinit = (admin: boolean) => {
  etat.admin = admin;
  etat.appelsService = 0;
  etat.ecrits = [];
  etat.fichiers = [];
  etat.journalRecents = 0;
  etat.concurrent = false;
  etat.panne = null;
  appelsReseau = 0;
};
const PDF = Buffer.from("%PDF-1.7\n1 0 obj << >> endobj\ntrailer\n%%EOF\n");
const formulaire = (champs: Record<string, string>, fichier: Buffer | null = PDF) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(champs)) f.set(k, v);
  if (fichier) f.set("fichier", new Blob([new Uint8Array(fichier)], { type: "application/pdf" }), "Dupont-Jean-signe.pdf");
  return f;
};

// ---------------------------------------------------------------------------
// 1. Refus sans administrateur
// ---------------------------------------------------------------------------

await test("bouton « Telecharger les listes maintenant » : refuse sans admin, ni base ni reseau", async () => {
  reinit(false);
  const r = await listesActions.telechargerListesAction();
  assert.deepEqual(r, { ok: false, raison: "interdit" });
  assert.equal(etat.appelsService, 0, "client de service cree sans admin");
  assert.equal(appelsReseau, 0, "reseau sans admin");
  assert.deepEqual(etat.ecrits, []);
});

await test("depot d'un document signe : refuse sans admin, rien ecrit, rien range", async () => {
  reinit(false);
  const r = await documentsActions.deposerDocumentSigneAction(formulaire({ document: "nomination", signe_le: "2026-12-10", signataire: "Gérant Test" }));
  assert.deepEqual(r, { ok: false, raison: "interdit" });
  assert.equal(etat.appelsService, 0);
  assert.deepEqual(etat.ecrits, []);
  assert.deepEqual(etat.fichiers, []);
});

await test("garde administrateur EN PREMIER dans chaque action et route nouvelle (lecture du code)", () => {
  const fichiers = [
    ["app/admin/conformite/listes-actions.ts", "requireAdmin()"],
    ["app/admin/conformite/documents-actions.ts", "requireAdmin()"],
    ["app/api/admin/conformite/modeles/[cle]/route.ts", "requireAdminRoute()"],
    ["app/api/admin/conformite/documents-signes/[id]/route.ts", "requireAdminRoute()"],
  ] as const;
  for (const [f, garde] of fichiers) {
    const src = lire(f);
    for (const m of src.matchAll(/export async function (\w+)\s*\(/g)) {
      const corps = src.slice(m.index!);
      const g = corps.indexOf(garde);
      assert.ok(g > 0, `${f} ${m[1]} : pas de garde`);
      for (const op of ["supabaseService()", ".from(", "journaliser(", "fetch(", "mettreAJour", "storage", "rendrePdf("]) {
        const i = corps.indexOf(op);
        assert.ok(i < 0 || g < i, `${f} ${m[1]} : ${op} avant la garde`);
      }
    }
  }
});

// ---------------------------------------------------------------------------
// 2. Telechargement des listes avec admin : anti double clic, journal
// ---------------------------------------------------------------------------

await test("anti double clic du serveur : une demande de moins de 6 minutes au journal -> refus, rien telecharge", async () => {
  reinit(true);
  etat.journalRecents = 1;
  const r = await listesActions.telechargerListesAction();
  assert.deepEqual(r, { ok: false, raison: "en_cours" });
  assert.equal(appelsReseau, 0);
  assert.ok(!etat.ecrits.some((e) => e.table === "journal_acces_conformite"));
  assert.match(lire("app/admin/conformite/listes-actions.ts"), /const ANTI_DOUBLE_MIN = 6;/, "verrou plus long qu'une mise a jour (300 s)");
});

await test("deux demandes au meme instant : seule la plus ancienne telecharge, l'autre est refusee", async () => {
  reinit(true);
  etat.concurrent = true;
  const r = await listesActions.telechargerListesAction();
  assert.deepEqual(r, { ok: false, raison: "en_cours" });
  assert.equal(appelsReseau, 0);
  assert.equal(etat.ecrits.length, 1, "seule la demande est tracee");
});

await test("telechargement admin : journal AVANT, bilan apres, raison de l'echec en clair, aucun nom au journal", async () => {
  reinit(true);
  const r = await listesActions.telechargerListesAction();
  assert.ok(r.ok);
  if (!r.ok) return;
  assert.deepEqual(r.listes.map((l) => l.liste), ["ue", "onu"]);
  assert.ok(r.listes.every((l) => !l.ok && l.raison === "reseau"), JSON.stringify(r.listes));
  const journal = etat.ecrits.filter((e) => e.table === "journal_acces_conformite").map((e) => e.valeurs as Record<string, unknown>);
  assert.equal(journal.length, 2);
  assert.match(String(journal[0].detail), /^listes_sanctions:demande:[0-9a-f-]{36}$/);
  assert.equal(journal[1].detail, "listes_sanctions:ue=erreur,onu=erreur");
  assert.ok(journal.every((j) => j.objet === "registre" && j.action === "telechargement" && j.qui === "exemple157@domaine-test.lu"));
});

// ---------------------------------------------------------------------------
// 3. Depot d'un document signe avec admin
// ---------------------------------------------------------------------------

await test("depot admin : fichier chiffre (dechiffrable avec son chemin), ligne, date reportee, journal sans nom", async () => {
  reinit(true);
  const r = await documentsActions.deposerDocumentSigneAction(formulaire({ document: "politique", signe_le: "2026-12-10", signataire: "  Gérant   Test ", version: "1.0" }));
  assert.deepEqual(r, { ok: true, signeLe: "2026-12-10", signataire: "Gérant Test" });
  assert.equal(etat.fichiers.length, 1);
  const f = etat.fichiers[0];
  assert.match(f.chemin, /^organisation\/politique\/[0-9a-f-]{36}\.enc$/);
  assert.ok(!f.contenu.includes(PDF.subarray(0, 8)), "contenu en clair");
  assert.deepEqual(dechiffrerFichier(f.contenu, f.chemin), PDF);
  const ordre = etat.ecrits.map((e) => `${e.table}:${e.op}`);
  assert.deepEqual(ordre, ["journal_acces_conformite:insert", "conformite_documents_signes:insert", "conformite_reglages:update"]);
  const ligne = etat.ecrits[1].valeurs as Record<string, unknown>;
  assert.equal(ligne.fichier_chemin, f.chemin);
  assert.equal(ligne.fichier_type, "application/pdf");
  assert.deepEqual(etat.ecrits[2].valeurs, { politique_approuvee_le: "2026-12-10", politique_version: "1.0" });
  const journal = etat.ecrits[0].valeurs as Record<string, unknown>;
  assert.equal(journal.detail, "document_signe:politique");
  assert.ok(!JSON.stringify(journal).includes("Gérant") && !JSON.stringify(journal).includes("Dupont"));
});

await test("depot admin : date future, fichier qui n'est ni PDF ni image, fichier trop gros -> refus, rien range", async () => {
  reinit(true);
  assert.deepEqual(await documentsActions.deposerDocumentSigneAction(formulaire({ document: "nomination", signe_le: "2999-01-01", signataire: "Gérant Test" })), { ok: false, raison: "date_future" });
  assert.deepEqual(await documentsActions.deposerDocumentSigneAction(formulaire({ document: "nomination", signe_le: "2026-12-10", signataire: "Gérant Test" }, Buffer.from("<html>"))), { ok: false, raison: "fichier" });
  assert.deepEqual(await documentsActions.deposerDocumentSigneAction(formulaire({ document: "autre", signe_le: "2026-12-10", signataire: "Gérant Test" })), { ok: false, raison: "document" });
  assert.deepEqual(await documentsActions.deposerDocumentSigneAction(formulaire({ document: "nomination", signe_le: "2026-12-10", signataire: "x" })), { ok: false, raison: "signataire" });
  const gros = Buffer.concat([PDF, Buffer.alloc(4 * 1024 * 1024)]);
  assert.deepEqual(await documentsActions.deposerDocumentSigneAction(formulaire({ document: "nomination", signe_le: "2026-12-10", signataire: "Gérant Test" }, gros)), { ok: false, raison: "fichier_trop_gros" });
  assert.deepEqual(etat.fichiers, []);
  assert.deepEqual(etat.ecrits, []);
});

// ---------------------------------------------------------------------------
// 4. Aucun nom de client dans les journaux
// ---------------------------------------------------------------------------

const { detailTache, mettreAJourDansLeBudget, delaiTelechargementMs, tempsRestantS, resultatEcran, BUDGET_S, TEMPS_MIN_LISTE_S } = require("../lib/conformite/sanctions/planification.ts") as typeof import("../lib/conformite/sanctions/planification");

await test("aucun nom de client dans les journaux : console, journal des acces, journal des taches", async () => {
  // Une liste qui contient un nom : le journal des taches ne garde que l'etat.
  assert.deepEqual(detailTache({ liste: "ue", etat: "mise_a_jour", version: "2026-12-10T05:00:00", entrees: 5832 }), { ok: true, detail: "mise_a_jour:5832:2026-12-10T05:00:00" });
  assert.deepEqual(detailTache({ liste: "onu", etat: "reportee" }), { ok: false, detail: "reportee_faute_de_temps" });
  // Depot refuse par la base, dont le message cite les noms : la console n'en dit rien.
  for (const [panne, raison] of [["conformite_documents_signes", "sql"], ["conformite_reglages", "reglages"], ["journal_acces_conformite", "journal"]]) {
    reinit(true);
    etat.panne = panne;
    const avant = consoleEcrit.length;
    const r = await documentsActions.deposerDocumentSigneAction(formulaire({ document: "nomination", signe_le: "2026-12-10", signataire: "Gérant Test", version: "Dupont 1.0" }));
    assert.ok(!r.ok && (r.raison === raison || (raison === "sql" && r.raison === "echec")), `${panne} : ${JSON.stringify(r)}`);
    assert.ok(consoleEcrit.length > avant, `${panne} : la panne est notee`);
  }
  // Tous les journaux de tous les essais ci-dessus, et toute la console ; les
  // noms cherches sont ceux qui ont vraiment ete saisis.
  assert.ok(journaux.length >= 6 && journaux.some((j) => j.includes("document_signe:politique")) && journaux.some((j) => j.includes("listes_sanctions:ue=")), `${journaux.length} lignes de journal`);
  const tout = [...consoleEcrit, ...journaux].join("\n");
  for (const nom of ["Dupont", "Jean", "signe.pdf", "Gérant", "Gerant"]) assert.ok(!tout.includes(nom), nom);
  // Dans le code nouveau : console.* n'ecrit que des codes, jamais une variable de saisie.
  for (const f of ["app/admin/conformite/listes-actions.ts", "app/admin/conformite/documents-actions.ts", "lib/conformite/sanctions/planification.ts", "lib/pilotage/daily-task.ts", "app/api/admin/conformite/modeles/[cle]/route.ts", "app/api/admin/conformite/documents-signes/[id]/route.ts"]) {
    for (const m of lire(f).matchAll(/console\.\w+\(([^\n]*)\)/g)) assert.ok(/^"\[[^"]+\] [^"]+"(, \{ code: \w+\.code \})?$/.test(m[1].trim()), `${f} : ${m[1]}`);
    const detail = [...lire(f).matchAll(/detail: `([^`]*)`/g)].map((m) => m[1]).join(" ");
    assert.ok(!/signataire|nom\b|contact|prenom/.test(detail), `${f} : ${detail}`);
  }
});

// ---------------------------------------------------------------------------
// 5. Tache du matin : listes isolees, budget de temps
// ---------------------------------------------------------------------------

await test("tache du matin : sanctions UE puis ONU, chacune dans sa propre etape, en parallele du reste", () => {
  const src = lire("lib/pilotage/daily-task.ts");
  assert.match(src, /step\(`sanctions_\$\{liste\}`/);
  assert.match(src, /const sanctions = sanctionsSteps\(debutMs\)\.catch\(/);
  assert.ok(src.indexOf("const sanctions = sanctionsSteps") < src.indexOf('step("backup_report"'), "lancees avant le reste");
  assert.ok(src.indexOf("await sanctions") > src.indexOf('step("retention"'), "attendues a la fin");
  const route = lire("app/api/cron/daily/route.ts");
  assert.match(route, /export const maxDuration = 300;/);
  assert.ok(route.indexOf("isAuthorizedCron(req)") < route.indexOf("runDailyTask("));
  const vercel = JSON.parse(lire("vercel.json")) as { crons: { path: string }[] };
  assert.deepEqual(vercel.crons.map((c) => c.path).sort(), ["/api/cron/backup", "/api/cron/daily"], "aucune nouvelle tache planifiee");
  assert.ok(lire("app/admin/conformite/page.tsx").includes("export const maxDuration = 300;"));
});

await test("budget : une liste n'est lancee que s'il reste assez de temps ; delai de telechargement borne", async () => {
  assert.equal(tempsRestantS(0, 30_000), BUDGET_S - 30);
  assert.equal(delaiTelechargementMs(200), 160_000);
  assert.equal(delaiTelechargementMs(10), 5_000);
  let appels = 0;
  const svc = { from: () => { appels++; throw new Error("base"); } } as never;
  const r = await mettreAJourDansLeBudget(svc, "onu", 0, { horloge: () => (BUDGET_S - TEMPS_MIN_LISTE_S + 1) * 1000, fetcher: async () => { appels++; return new Response("x"); } });
  assert.deepEqual(r, { liste: "onu", etat: "reportee" });
  assert.equal(appels, 0);
  // Exception inattendue : bilan « erreur », jamais d'exception qui bloquerait la tache.
  const e = await mettreAJourDansLeBudget(svc, "ue", 0, { horloge: () => 0, fetcher: async () => new Response("<export></export>") });
  assert.equal(e.etat, "erreur");
  assert.deepEqual(resultatEcran({ liste: "ue", etat: "erreur", erreur: "http_503" }), { liste: "ue", ok: false, raison: "http", detail: "503" });
  assert.deepEqual(resultatEcran({ liste: "onu", etat: "a_jour", version: "2026-12-08T09:00:02.123Z", entrees: 1004 }), { liste: "onu", ok: true, nouvelle: false, entrees: 1004, versionJour: "2026-12-08" });
});

// ---------------------------------------------------------------------------
// 6. Ecrans : actions, alertes, filtres
// ---------------------------------------------------------------------------

const espace = require("../lib/conformite/ecrans/espace.ts") as typeof import("../lib/conformite/ecrans/espace");
const sig = require("../lib/conformite/ecrans/signatures.ts") as typeof import("../lib/conformite/ecrans/signatures");
const dossier = require("../lib/conformite/ecrans/dossier.ts") as typeof import("../lib/conformite/ecrans/dossier");

await test("chaque point AED non pret a une action (qui la fait, ou cliquer) ; signer et approuver vont au gerant", () => {
  const pts = espace.calculerPointsAED({ reglages: null, dossiers: [{ id: "d", affaire_statut: "en_cours", etats: ["a_faire"] }], filtrages: [], societes: ["s"], beneficiaires: [], derniereFormation: null, dernierControle: null, listes: [], maintenant: new Date("2026-12-11T10:00:00Z") });
  assert.equal(pts.filter((p) => p.etat !== "pret").length, 9);
  for (const p of pts) assert.ok(sig.actionDuPoint(p), p.cle);
  assert.deepEqual(sig.actionDuPoint(pts.find((p) => p.cle === "nomination")!), { acteur: "gerant", libelle: "nomination", action: { type: "signer", document: "nomination" } });
  assert.deepEqual(sig.actionDuPoint(pts.find((p) => p.cle === "politique")!)?.action, { type: "signer", document: "politique" });
  assert.deepEqual(sig.actionDuPoint(pts.find((p) => p.cle === "goaml")!)?.action, { type: "date", champ: "goaml_acces_le" });
  assert.deepEqual(sig.actionDuPoint(pts.find((p) => p.cle === "registres")!)?.action, { type: "ajouter", slug: "formations" });
  assert.deepEqual(sig.actionDuPoint(pts.find((p) => p.cle === "filtrage")!)?.action, { type: "lien", href: "/admin/conformite/dossiers?filtre=sans_filtrage" });
  assert.deepEqual(sig.actionDuPoint(pts.find((p) => p.cle === "listes")!)?.action, { type: "listes" });
});

await test("depot : la date est reportee dans les reglages, le compteur AED passe au vert", () => {
  const v = sig.validerDepot({ document: "nomination", signe_le: "2026-12-10", signataire: "Gérant Test" }, new Date("2026-12-11T10:00:00Z"));
  assert.ok(v.ok);
  if (!v.ok) return;
  const maj = sig.majReglagesDepot(v.valeur);
  assert.deepEqual(maj, { nomination_signee_le: "2026-12-10" });
  const r = { nomination_signee_le: maj.nomination_signee_le } as never;
  const p = espace.calculerPointsAED({ reglages: r, dossiers: [], filtrages: [], societes: [], beneficiaires: [], derniereFormation: null, dernierControle: null, listes: [], maintenant: new Date("2026-12-11T10:00:00Z") });
  assert.equal(p.find((x) => x.cle === "nomination")?.etat, "pret");
  // Le depot le plus recent l'emporte (la table refuse toute modification).
  const d = sig.dernieresSignatures([
    { id: "a", document: "politique", signe_le: "2026-12-11", signataire: "A", version: null, depose_le: "2026-12-11T08:00:00Z" },
    { id: "b", document: "politique", signe_le: "2026-12-01", signataire: "B", version: null, depose_le: "2026-12-11T09:00:00Z" },
  ]);
  assert.equal(d.politique?.id, "b");
});

await test("listes : jamais telechargees, puis plus de 48 h -> alerte ; moins de 48 h -> rien", () => {
  const m = new Date("2026-12-11T10:00:00Z");
  assert.deepEqual(espace.fraicheurListes([], m), { jamais: ["ue", "onu"], anciennes: [] });
  const l = (liste: "ue" | "onu", h: number) => ({ liste, version: "v", telecharge_le: new Date(m.getTime() - h * 3600_000).toISOString(), nb_entrees: 1, active: true });
  assert.deepEqual(espace.fraicheurListes([l("ue", 49), l("onu", 2)], m), { jamais: [], anciennes: ["ue"] });
  assert.deepEqual(espace.fraicheurListes([l("ue", 47), l("onu", 2)], m), { jamais: [], anciennes: [] });
  const vue = lire("app/admin/conformite/_components/VerifierNom.tsx");
  assert.match(vue, /verifier_action\.pas_telechargees/);
  assert.match(lire("app/admin/page.tsx"), /<AlerteListesTableau /);
  assert.match(lire("app/admin/conformite/_components/EspaceView.tsx"), /role="alert" data-alerte-listes/);
});

await test("dossiers : filtres des controles a cocher (PPE, presse, beneficiaires, filtrage UE et ONU)", () => {
  const base = { reference: "KYC-2026-0001", contact_reference: "C-2026-0001", contact_nom: "", affaire_reference: null, role: "vendeur", avancement: 8, niveau_risque: null, decision: null, prochaine_revue: null, piece_expiration: null, date_acte: null, filtrages: [], ppe_controle_fait: false, beneficiaires_a_faire: true } as never as import("../lib/conformite/ecrans/dossier").LigneDossier;
  for (const f of ["sans_ppe", "sans_presse", "sans_beneficiaires", "sans_filtrage"] as const) assert.ok(dossier.correspond(base, f, "2026-12-11"), f);
  const complet = { ...base, ppe_controle_fait: true, beneficiaires_a_faire: false, filtrages: (["sanctions_ue", "sanctions_onu", "presse_defavorable"] as const).map((source) => ({ source, fait_le: "2026-12-01", resultat: "aucune_correspondance" as const })) };
  for (const f of ["sans_ppe", "sans_presse", "sans_beneficiaires", "sans_filtrage"] as const) assert.ok(!dossier.correspond(complet, f, "2026-12-11"), f);
  for (const [, href] of Object.entries(sig.LIEN_CONTROLE_MANQUANT)) assert.ok((dossier.FILTRES_LISTE as readonly string[]).includes(new URL(href, "https://x").searchParams.get("filtre")!), href);
});

await test("traductions nouvelles en fr, en et de ; aucun tiret long ou moyen ; aucun « clic »", () => {
  const msgs = Object.fromEntries(["fr", "en", "de"].map((l) => [l, JSON.parse(lire(`messages/${l}.json`)).admin_conformite]));
  const cles = (o: unknown, p = ""): string[] => (o && typeof o === "object" ? Object.entries(o).flatMap(([k, v]) => cles(v, p ? `${p}.${k}` : k)) : [p]);
  for (const ns of ["actions", "listes_action", "verifier_action", "kpi_raisons", "sql52"]) {
    const fr = cles(msgs.fr[ns]).sort();
    assert.deepEqual(cles(msgs.en[ns]).sort(), fr, `en ${ns}`);
    assert.deepEqual(cles(msgs.de[ns]).sort(), fr, `de ${ns}`);
  }
  for (const l of ["fr", "en", "de"]) {
    const s = JSON.stringify(msgs[l]);
    assert.ok(!/[–—]/.test(s), l);
    assert.ok(!/\b(cliqu|click|klick)/i.test(s), l);
  }
  for (const f of ["app/admin/conformite/_components/EspaceView.tsx", "app/admin/conformite/_components/BoutonListes.tsx", "app/admin/conformite/_components/ActionSigner.tsx", "app/admin/conformite/_components/DateEnLigne.tsx", "app/admin/conformite/_components/AlerteListesTableau.tsx", "app/admin/conformite/_components/espace.css", "supabase/sql/52_espace_conformite.sql"]) {
    assert.ok(!/[–—]/.test(lire(f)), f);
    assert.ok(!/#[0-9a-fA-F]{3}(?:[0-9a-fA-F]{3})?\b/.test(lire(f)), `${f} : hexadecimal`);
  }
});

// ---------------------------------------------------------------------------
// 7. Modeles 07 et 08 : copie a jour, preremplissage, PDF et Word
// ---------------------------------------------------------------------------

await test("modeles : copie a jour de docs/conformite/modeles (07 et 08), RCS seulement dans lib/legal", () => {
  const { MODELES_TEXTE } = require("../lib/conformite/documents/modeles-sources.ts") as typeof import("../lib/conformite/documents/modeles-sources");
  const attendu = (f: string) => lire(`docs/conformite/modeles/${f}`).replace(/\r\n/g, "\n").replace(/B241974/g, "{{RCS}}").replace(/(\d) (€|m²)/g, "$1 $2");
  assert.equal(MODELES_TEXTE["07"], attendu("07-politique-anti-blanchiment.txt"), "relancer node scripts/conformite/generer-modeles.mjs");
  assert.equal(MODELES_TEXTE["08"], attendu("08-evaluation-des-risques.txt"), "relancer node scripts/conformite/generer-modeles.mjs");
  assert.ok(!/B241974/.test(lire("lib/conformite/documents/modeles-sources.ts")));
});

await test("modeles preremplis : equipe, dates, chiffres de l'annee ; rendu PDF et Word", async () => {
  const { documentOrganisation } = require("../lib/conformite/documents/organisation.ts") as typeof import("../lib/conformite/documents/organisation");
  const { rendrePdf } = require("../lib/conformite/documents/pdf.ts") as typeof import("../lib/conformite/documents/pdf");
  const { rendreDocx } = require("../lib/conformite/documents/docx.ts") as typeof import("../lib/conformite/documents/docx");
  const d = { responsable: "Gérant Test", suppleant: "Suppléant Test", goamlLe: "01/12/2026", politiqueVersion: "1.0", aujourdhui: "11/12/2026", chiffres: { ventes: "14", locations: "6, dont 0", societes: "11 %", nonResidents: "Non calculé", distance: "4 %", pays: "Non calculé", prixMax: "2,2 M€" } };
  const champs = (doc: import("../lib/conformite/documents/modele").Document) => doc.blocs.flatMap((b) => (b.t === "champs" ? b.champs.map((c) => [c.libelle, c.valeur ?? null] as const) : []));
  const nom = documentOrganisation("nomination", d);
  assert.equal(nom.interne, true);
  assert.ok(champs(nom).some(([l, v]) => l === "Accès goAML actif depuis le" && v === "01/12/2026"));
  const tableauNom = nom.blocs.find((b) => b.t === "tableau");
  assert.ok(tableauNom && tableauNom.t === "tableau" && tableauNom.lignes.some((r) => r[0] === "Gérant" && r[2] === "Gérant Test"));
  const pol = documentOrganisation("politique", d);
  assert.ok(champs(pol).some(([l, v]) => l === "Version" && v === "1.0"));
  assert.ok(champs(pol).some(([l, v]) => l === "Approuvée par" && v === "Gérant Test"));
  const eva = documentOrganisation("evaluation", d);
  const chiffres = eva.blocs.find((b) => b.t === "tableau" && b.colonnes[0].libelle.startsWith("Chiffres"));
  assert.ok(chiffres && chiffres.t === "tableau");
  if (chiffres.t !== "tableau") return;
  assert.deepEqual(chiffres.lignes.map((r) => r[1]), ["14", "6, dont 0", "11 %", "Non calculé", "4 %", "Non calculé", "2,2 M€"]);
  assert.ok(champs(eva).some(([l, v]) => l === "RCS" && v === "B241974"));
  for (const doc of [nom, pol, eva]) {
    const pdf = Buffer.from(await rendrePdf(doc, { date: new Date("2026-12-11T10:00:00Z") }));
    assert.equal(pdf.subarray(0, 5).toString("latin1"), "%PDF-");
    const docx = await rendreDocx(doc);
    assert.equal(docx.subarray(0, 2).toString("latin1"), "PK");
  }
});

// ---------------------------------------------------------------------------
// 8. SQL 52
// ---------------------------------------------------------------------------

await test("SQL 52 : relancable, une transaction, regles reservees a is_mapa_admin(), rien de modifie ni supprime", () => {
  const sql = lire("supabase/sql/52_espace_conformite.sql");
  const code = sql.replace(/--[^\n]*/g, "");
  assert.match(code, /BEGIN;[\s\S]*COMMIT;/);
  assert.match(code, /CREATE TABLE IF NOT EXISTS public\.conformite_documents_signes/);
  assert.match(code, /ADD COLUMN IF NOT EXISTS questionnaire_societe_relu_le DATE/);
  assert.match(code, /ADD COLUMN IF NOT EXISTS notice_relue_le DATE/);
  assert.ok(!/\b(UPDATE|DELETE FROM|TRUNCATE|DROP TABLE|DROP COLUMN|INSERT INTO)\b/i.test(code.replace(/BEFORE UPDATE OR DELETE|BEFORE TRUNCATE|REVOKE UPDATE, DELETE, TRUNCATE|'(UPDATE|DELETE|INSERT)'/g, "")), "ecriture de donnees");
  const regles = [...code.matchAll(/CREATE POLICY (\w+) ON public\.conformite_documents_signes FOR (\w+) TO (\w+) (USING|WITH CHECK) \(\(SELECT public\.is_mapa_admin\(\)\)\)/g)];
  assert.equal(regles.length, 2);
  assert.ok(regles.every((r) => r[3] === "authenticated"));
  assert.match(code, /REVOKE ALL ON public\.conformite_documents_signes FROM PUBLIC, anon;/);
  assert.match(code, /CASE WHEN ok THEN 'OK' ELSE 'ERREUR' END/);
  // Le code ecrit exactement les colonnes de la table.
  const cols = ["document", "signe_le", "signataire", "version", "fichier_chemin", "fichier_type", "fichier_octets", "depose_par"];
  const action = lire("app/admin/conformite/documents-actions.ts");
  for (const c of cols) {
    assert.ok(new RegExp(`\\n  ${c} [A-Z]`).test(sql), `colonne ${c} absente du SQL`);
    assert.ok(new RegExp(`\\b${c}:`).test(action), `colonne ${c} non ecrite`);
  }
  // Chemin produit par le code accepte par la contrainte du SQL.
  const { cheminDocumentSigne } = require("../lib/conformite/fichiers.ts") as typeof import("../lib/conformite/fichiers");
  assert.match(cheminDocumentSigne("evaluation"), /^organisation\/(nomination|politique|evaluation)\/[0-9a-f-]{36}\.enc$/);
  assert.throws(() => cheminDocumentSigne("../x"));
});

globalThis.fetch = fetchOrigine;
console.log(`\n${ok} reussi(s), ${ko} echec(s)`);
process.exit(ko ? 1 : 0);
