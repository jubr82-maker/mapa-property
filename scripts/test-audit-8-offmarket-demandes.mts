// Audit du 28 dec. 2026, lot 8, off-market et listes : C11 et E36 (suppression
// d'une fiche), A49 (copie retiree), D34, I206 et IA48 (panne de lecture), IA47
// et IA78 (listes coupees), IA62 (relance en retard), IA46, IA55, IA95, IA96.
// Pages et actions executees pour de vrai, fausse base, donnees inventees.
// Lancement :
//   node --import ./scripts/test-helpers/no-network.mjs --import tsx scripts/test-audit-8-offmarket-demandes.mts
import { as } from "./test-helpers/fake-next";
import { strict as assert } from "node:assert";
import * as React from "react";
import { FAKE_SUPABASE_URL, installFakeSupabase } from "./test-helpers/fake-supabase";
import { installerPanneLecture } from "./test-helpers/panne-lecture";
import { installerListeStockage } from "./test-helpers/liste-stockage";
import { rendre, texteDe } from "./test-helpers/mini-rendu";

let ok = 0;
let ko = 0;
type Ligne = Record<string, unknown>;
const db = installFakeSupabase({});
const stockage = installerListeStockage(db);
const panne = installerPanneLecture();
const journal: Ligne[] = [];
db.rpc.security_journal_add = (a) => {
  journal.push(a);
  return null;
};
const { resetJournalMemory } = await import("../lib/security/journal");
const vider = () => {
  panne.tables.clear();
  db.missing.clear();
  db.storagePanne = false;
  stockage.panne = false;
  stockage.muet = false;
  for (const k of Object.keys(db.tables)) delete db.tables[k];
  for (const k of Object.keys(db.storage)) delete db.storage[k];
  journal.length = 0;
  resetJournalMemory();
  as("admin");
};
const test = async (nom: string, fn: () => void | Promise<void>) => {
  vider();
  try {
    await fn();
    ok++;
    console.log(`PASS ${nom}`);
  } catch (e) {
    ko++;
    console.log(`FAIL ${nom}\n  ${e instanceof Error ? e.message.slice(0, 300) : e}`);
  }
};

const O = (await import("../app/admin/offmarket/actions")) as Record<string, unknown> & typeof import("../app/admin/offmarket/actions");
const Liste = (await import("../app/admin/offmarket/page")).default;
const Fiche = (await import("../app/admin/offmarket/[id]/edit/page")).default;
const DemandesDuBien = (await import("../app/admin/offmarket/[id]/requests/page")).default;
const Demandes = (await import("../app/admin/offmarket/requests/page")).default;
const Demande = (await import("../app/admin/offmarket/requests/[id]/page")).default;
const Biens = (await import("../app/admin/properties/page")).default;
const { LectureImpossible } = await import("../components/admin/LectureImpossible");
const { ListeVide } = await import("../components/admin/aide/ListeVide");
const { ListeCoupee } = await import("../components/admin/ListeCoupee");
const { PropertiesTable } = await import("../components/admin/PropertiesTable");
const { OffmarketListFilters } = await import("../components/admin/OffmarketListFilters");
const { LeadsTable } = await import("../components/admin/LeadsTable");
const { RequestRow } = await import("../components/admin/RequestRow");
const { WaitlistTable } = await import("../components/admin/WaitlistTable");
const { WorkflowSelect } = await import("../components/admin/WorkflowSelect");
Object.assign(globalThis, { window: { addEventListener() {}, removeEventListener() {}, confirm: () => true, matchMedia: () => ({ matches: false }) } });

type Element = { props: Record<string, unknown> };
const tous = (v: unknown, type: unknown, vus = new Set<unknown>()): Element[] => {
  if (!v || typeof v !== "object" || vus.has(v)) return [];
  vus.add(v);
  const ici = (v as { type?: unknown }).type === type ? [v as Element] : [];
  return [...ici, ...(Array.isArray(v) ? v : Object.values((v as { props?: object }).props ?? {})).flatMap((x) => tous(x, type, vus))];
};
const id = (n: number) => `00000000-0000-4000-8000-${String(880000 + n).padStart(12, "0")}`;
const p = (x: Record<string, string>, q: Record<string, string> = {}) => ({ params: Promise.resolve(x), searchParams: Promise.resolve(q) }) as never;
const PHOTO = (n: string) => `${FAKE_SUPABASE_URL}/storage/v1/object/public/offmarket-photos/${n}`;
const bien = (n: number, l: Ligne = {}): Ligne => ({ id: id(n), reference: `OM-EX${n}`, title: "Bien exemple", status: "draft", property_type: "maison", cover_image_url: null, gallery_urls: null, photo_urls: null, created_at: "2026-12-01T10:00:00Z", ...l });
const demande = (n: number, l: Ligne = {}): Ligne => ({ id: id(1000 + n), created_at: "2026-12-01T10:00:00Z", property_id: id(1), prenom: "Client", nom: `Exemple ${n}`, email: null, telephone: null, status: "pending", workflow_status: "new", next_follow_up: null, properties_offmarket: { id: id(1), reference: "OM-EX1", title: null }, ...l });
const supprime = (r: unknown) => r;

// ------------------------------------------------------- C11, E36, A49, D34
await test("C11 : supprimer une fiche deja absente est un echec, sans ligne au journal", async () => {
  const r = await O.deleteOffmarket(id(9));
  assert.equal(r.ok, false);
  assert.equal(journal.length, 0);
});
await test("C11 : enregistrer une fiche effacee entre-temps est un echec", async () => {
  db.tables.properties_offmarket = [bien(1)];
  panne.apresLecture = (t) => { if (t === "properties_offmarket") db.tables.properties_offmarket = []; };
  const f = new FormData();
  f.set("property_type", "maison");
  try {
    assert.equal((await O.updateOffmarket(id(1), f)).ok, false);
  } finally {
    panne.apresLecture = undefined;
  }
});
await test("fiche illisible a l'enregistrement : la panne est dite, pas « introuvable »", async () => {
  const f = new FormData();
  f.set("property_type", "maison");
  const absent = await O.updateOffmarket(id(1), f);
  panne.tables.add("properties_offmarket");
  const r = await O.updateOffmarket(id(1), f);
  assert.ok(!r.ok && !absent.ok && r.error !== absent.error, JSON.stringify(r));
});
await test("E36 : les photos partent avec la fiche, sauf celle citee par une autre", async () => {
  db.tables.properties_offmarket = [
    bien(1, { cover_image_url: PHOTO("a/1.jpg"), gallery_urls: [PHOTO("a/2.jpg"), PHOTO("commun.jpg")], photo_urls: ["https://ailleurs.example/x.jpg"] }),
    bien(2, { gallery_urls: [PHOTO("commun.jpg")] }),
  ];
  for (const n of ["a/1.jpg", "a/2.jpg", "commun.jpg", "autre.jpg"]) db.storage[`offmarket-photos/${n}`] = Buffer.from("x");
  await Promise.resolve(O.deleteOffmarket(id(1))).then(supprime, (e: Error) => assert.match(e.message, /NEXT_REDIRECT/));
  assert.deepEqual(db.tables.properties_offmarket.map((r) => r.id), [id(2)]);
  assert.deepEqual(Object.keys(db.storage).sort(), ["offmarket-photos/autre.jpg", "offmarket-photos/commun.jpg"]);
});
for (const [nom, casser] of [
  ["effacement en panne", () => { db.storagePanne = true; }],
  ["effacement sans effet", () => { stockage.muet = true; }],
] as const) {
  await test(`E36 : ${nom}, la fiche reste et l'echec est dit`, async () => {
    db.tables.properties_offmarket = [bien(1, { cover_image_url: PHOTO("a/1.jpg") })];
    db.storage["offmarket-photos/a/1.jpg"] = Buffer.from("x");
    casser();
    const r = await O.deleteOffmarket(id(1));
    assert.equal(r.ok, false);
    assert.equal(db.tables.properties_offmarket.length, 1);
    assert.equal(journal.length, 0);
  });
}
await test("A49, E36 : la copie d'une fiche, sans bouton, n'existe plus", () => {
  assert.equal("duplicateOffmarket" in O, false);
});

// ---------------------------------------------------------------- I206, IA48
await test("I206 : liste off-market en panne, dite, jamais « aucun bien »", async () => {
  panne.tables.add("properties_offmarket");
  const v = await Liste(p({}));
  assert.equal(tous(v, LectureImpossible).length, 1);
  assert.equal(tous(v, ListeVide).length, 0);
});
await test("I206 : fiche et demandes d'un bien, panne dite et absence en 404", async () => {
  await assert.rejects(Fiche(p({ id: id(1) })), /404/);
  await assert.rejects(DemandesDuBien(p({ id: id(1) })), /404/);
  panne.tables.add("properties_offmarket");
  assert.equal(tous(await Fiche(p({ id: id(1) })), LectureImpossible).length, 1);
  assert.equal(tous(await DemandesDuBien(p({ id: id(1) })), LectureImpossible).length, 1);
});
await test("IA48 : une demande, panne dite et absence en 404", async () => {
  await assert.rejects(Demande(p({ id: id(1001) })), /404/);
  panne.tables.add("offmarket_requests");
  assert.equal(tous(await Demande(p({ id: id(1001) })), LectureImpossible).length, 1);
});

// ---------------------------------------------------------- IA47, IA62, IA78
await test("IA47 : plus de 1000 demandes, toutes comptees et la coupure est dite", async () => {
  db.tables.offmarket_requests = Array.from({ length: 1203 }, (_, i) => demande(i));
  const c = tous(await Demandes(p({})), ListeCoupee)[0];
  assert.deepEqual([c?.props.total, c?.props.affichees], [1203, 100]);
});
await test("IA78 : plus de 1000 biens, tous comptes et la coupure est dite", async () => {
  db.tables.properties = Array.from({ length: 1203 }, (_, i) => ({ id: id(i), slug: `bien-${i}`, title_fr: "Maison", transaction: "sale", is_published: true, archived_at: null, property_images: [], created_at: "2026-12-01T10:00:00Z" }));
  const v = await Biens(p({}));
  assert.equal(tous(v, ListeCoupee)[0]?.props.total, 1203);
  assert.equal((tous(v, PropertiesTable)[0].props.rows as unknown[]).length, 500);
});
await test("IA62 : relance du 10 janvier, en retard des le 11 a Luxembourg", async () => {
  process.env.TZ = "UTC"; // Fuseau de l'hebergeur.
  const Vraie = globalThis.Date;
  const fige = Vraie.parse("2027-01-10T23:30:00Z");
  db.tables.offmarket_requests = [demande(1, { next_follow_up: "2027-01-10" })];
  globalThis.Date = class extends Vraie {
    constructor(...a: unknown[]) {
      super(...((a.length ? a : [fige]) as [number]));
    }
    static now() { return fige; }
  } as DateConstructor;
  try {
    const v = await Demandes(p({}));
    assert.equal(tous(v, "span").filter((s) => /bg-red-100/.test(String(s.props.className))).length, 1);
  } finally {
    globalThis.Date = Vraie;
  }
});

// ------------------------------------------------------ IA46, IA55, IA95, IA96
const sansNom = (r: ReturnType<typeof rendre>) =>
  r.tous((n) => ["input", "select", "textarea"].includes(n.type) && n.props.type !== "hidden" && !n.props["aria-label"] && !r.tous((l) => l.type === "label" && l.props.htmlFor !== undefined && l.props.htmlFor === n.props.id).length)
    .filter((n) => { for (let x = n.parent; x; x = x.parent) if (x.type === "label") return false; return true; });
await test("IA55 : filtres off-market, biens et leads, chaque champ a un nom", () => {
  assert.equal(sansNom(rendre(OffmarketListFilters)).length, 0, "off-market");
  assert.equal(sansNom(rendre(PropertiesTable, { rows: [], labels: {} })).length, 0, "biens");
  assert.equal(sansNom(rendre(LeadsTable, { leads: [], createdColumnLabel: "Reçu" })).length, 0, "leads");
});
await test("IA55, IA46 : demande, volet annonce ouvert ou ferme, notes enregistrees dites", async () => {
  db.tables.offmarket_requests = [demande(1)];
  const r = rendre(RequestRow, { request: demande(1) });
  const b = () => r.tous((n) => n.type === "button")[0];
  assert.equal(b().props["aria-expanded"], false);
  r.agir(b(), "onClick");
  assert.equal(b().props["aria-expanded"], true);
  r.agir(r.bouton(/Enregistrer/), "onClick");
  await r.attendre();
  assert.match(r.tous((n) => n.props.role === "status").map(texteDe).join(" "), /enregistr/i);
});
await test("IA95 : trois lettres tapees vite, une seule recherche", async () => {
  const { useRechercheDifferee } = await import("../components/admin/useRechercheDifferee");
  const envois: string[] = [];
  function Champ() {
    const taper = useRechercheDifferee((v) => void envois.push(v), 20);
    return React.createElement("input", { name: "q", onChange: (e: { target: { value: string } }) => taper(e.target.value) });
  }
  const r = rendre(Champ);
  for (const v of ["m", "ma", "mam"]) r.taper(r.champ("q"), v);
  assert.deepEqual(envois, []);
  await new Promise((s) => setTimeout(s, 60));
  assert.deepEqual(envois, ["mam"]);
  // Ecran quitte avant le delai : aucune navigation en retard.
  r.taper(r.champ("q"), "x");
  r.demonter();
  await new Promise((s) => setTimeout(s, 60));
  assert.deepEqual(envois, ["mam"]);
});
await test("IA96 : leads et liste d'attente ouvrables au clavier, motif relie a son nom", () => {
  const lead = { id: id(5), created_at: "2026-12-01T10:00:00Z", first_name: "Client", last_name: "Exemple", email: "exemple88@domaine-test.lu", phone: null, type: null, source: null, country: null, city: null, message: null, status: null, property_ref: null };
  const l = rendre(LeadsTable, { leads: [lead], createdColumnLabel: "Reçu" });
  const b = () => l.un((n) => n.type === "button" && "aria-expanded" in n.props && n.parent?.type === "td", "bouton de la ligne");
  assert.equal(b().props["aria-expanded"], false);
  l.agir(b(), "onClick");
  assert.equal(b().props["aria-expanded"], true);
  const w = rendre(WaitlistTable, { items: [lead] });
  assert.equal(w.tous((n) => n.type === "button")[0].props["aria-expanded"], false);
  assert.equal(sansNom(rendre(WorkflowSelect, { leadId: id(5), initialStatus: "new" })).length, 0);
});

console.log(`\n${ok} PASS, ${ko} FAIL`);
process.exit(ko ? 1 : 0);
