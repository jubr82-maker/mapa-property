// Audit du 28 dec. 2026, priorite 4, defaut IA64 : enregistrer la fiche d'un
// bien depublie le remettait en ligne. Depublier et archiver ne changeaient que
// is_published ; la fiche renvoyait toujours l'ancien statut « published ».
// Regle verifiee ici : seule une action volontaire de publication met un bien
// en ligne (fiche, liste, restauration, synchronisation Apimo, off-market).
// Fausse base en memoire, biens inventes, aucun reseau.
// Lancement :
//   node --import ./scripts/test-helpers/no-network.mjs --import tsx scripts/test-audit-p4-republication.mts
import { as } from "./test-helpers/fake-next";
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { installFakeSupabase } from "./test-helpers/fake-supabase";
import { installerPanneLecture } from "./test-helpers/panne-lecture";

let ok = 0;
let ko = 0;
const test = async (nom: string, fn: () => void | Promise<void>) => {
  try {
    await fn();
    ok++;
    console.log(`PASS ${nom}`);
  } catch (e) {
    ko++;
    console.log(`FAIL ${nom}\n  ${e instanceof Error ? e.message.slice(0, 400) : e}`);
  }
};
const lire = (p: string) => readFileSync(join(import.meta.dirname, "..", p), "utf8");

type Ligne = Record<string, unknown>;
type Retour = { ok: boolean; error?: string; status?: string; note?: string };
process.env.CRON_SECRET = "secret-de-test-sans-valeur";
const db = installFakeSupabase({});
const panne = installerPanneLecture();
const P = await import("../app/admin/properties/actions");
const O = await import("../app/admin/offmarket/actions");
const { toFormState } = await import("../components/admin/property-form-state");
as("admin");

const BIEN = "00000000-0000-4000-8000-000000000641";
const semer = (l: Ligne = {}) => {
  panne.tables.clear();
  panne.apresLecture = undefined;
  db.external = undefined;
  for (const k of Object.keys(db.tables)) delete db.tables[k];
  db.tables.properties = [{ id: BIEN, slug: "bien-exemple", title_fr: "Maison exemple", transaction: "sale", status: "published", is_published: true, archived_at: null, ...l }];
};
const bien = () => db.tables.properties[0];
const etat = () => [bien().is_published, bien().status];
const fiche = (d: Ligne) => P.updateProperty(BIEN, { title_fr: "Maison exemple corrigée", ...d } as never) as Promise<Retour>;
const enLigne = (msg: string) => assert.deepEqual(etat(), [true, "published"], msg);
const horsLigne = (msg: string) => assert.equal(bien().is_published, false, msg);

await test("depublier dans la liste, puis enregistrer la fiche comme avant : le bien reste masque, le titre est enregistre", async () => {
  semer();
  assert.equal((await P.setPropertyPublished(BIEN, false)).ok, true);
  const r = await fiche({ status: "published" });
  assert.equal(r.ok, true, r.error);
  horsLigne("remis en ligne");
  assert.equal(bien().title_fr, "Maison exemple corrigée");
});
await test("fiche ouverte quand le bien etait publie, depublie ailleurs entre-temps : reste masque, et l'ecran le dit", async () => {
  semer();
  await P.setPropertyPublished(BIEN, false);
  const r = await fiche({ status: "published", status_from: "published" });
  assert.equal(r.ok, true, r.error);
  horsLigne("remis en ligne");
  assert.equal(r.status, "draft");
  assert.ok((r.note ?? "").length > 20, "aucun message");
});
await test("fiche ouverte en brouillon, bien publie entre-temps : l'enregistrement ne le retire pas non plus", async () => {
  semer();
  const r = await fiche({ status: "draft", status_from: "draft" });
  assert.equal(r.ok, true, r.error);
  enLigne("retire du site sans le vouloir");
  assert.equal(r.status, "published");
});
await test("archiver, puis enregistrer la fiche : reste masque, meme avec un choix volontaire de publier", async () => {
  semer();
  assert.equal((await P.archiveProperty(BIEN)).ok, true);
  await fiche({ status: "published" });
  horsLigne("fiche simple");
  const r = await fiche({ status: "published", status_from: "draft" });
  assert.equal(r.ok, false, "bien archive publie");
  horsLigne("choix volontaire");
});
await test("bien archive : la liste et « Publier quand meme » refusent aussi", async () => {
  semer({ is_published: false, status: "draft", archived_at: "2026-12-20T00:00:00.000Z" });
  assert.equal((await P.setPropertyPublished(BIEN, true)).ok, false);
  horsLigne("liste");
  assert.equal((await P.publierQuandMeme(BIEN, "PUBLIER")).ok, false);
  horsLigne("quand meme");
});
await test("restaurer un bien archive : il revient en brouillon, jamais en ligne tout seul", async () => {
  semer({ is_published: false, status: "published", archived_at: "2026-12-20T00:00:00.000Z" });
  assert.equal((await P.restoreProperty(BIEN)).ok, true);
  assert.deepEqual([...etat(), bien().archived_at], [false, "draft", null]);
});
await test("statut et visibilite changent toujours ensemble (publier, depublier, archiver)", async () => {
  semer();
  await P.setPropertyPublished(BIEN, false);
  assert.deepEqual(etat(), [false, "draft"], "depublier");
  assert.equal((await P.setPropertyPublished(BIEN, true)).ok, true);
  assert.deepEqual(etat(), [true, "published"], "publier");
  await P.archiveProperty(BIEN);
  assert.deepEqual(etat(), [false, "draft"], "archiver");
});
await test("choix volontaire dans la fiche : publier et retirer marchent toujours", async () => {
  semer({ is_published: false, status: "draft" });
  const r = await fiche({ status: "published", status_from: "draft" });
  assert.equal(r.ok, true, r.error);
  enLigne("publier depuis la fiche");
  assert.equal((await fiche({ status: "draft", status_from: "published" })).ok, true);
  assert.deepEqual(etat(), [false, "draft"]);
});
await test("lecture en panne au moment de publier : refuse, rien n'est mis en ligne", async () => {
  for (const f of [() => fiche({ status: "published", status_from: "draft" }), () => P.setPropertyPublished(BIEN, true)]) {
    semer({ is_published: false, status: "draft" });
    panne.tables.add("properties");
    assert.equal((await f()).ok, false);
    horsLigne("publie sans avoir pu verifier");
  }
});
await test("ecran de la fiche : le statut montre l'etat reel du bien, meme si l'ancien statut dit autre chose", () => {
  const init = (x: Ligne) => toFormState({ property_type: "maison", status_banner: null, has_laundry: false, has_dressing: false, has_pool: false, price_on_demand: false, ...x } as never);
  assert.equal(init({ status: "published", is_published: false }).status, "draft");
  assert.equal(init({ status: "draft", is_published: true }).status, "published");
  const vendu = init({ status: "sold", is_published: false });
  assert.deepEqual([vendu.status, vendu.status_banner], ["draft", "sold"], "ancien « Vendu » masque : reste masque, bandeau propose");
  const page = lire("app/admin/properties/[id]/page.tsx");
  assert.match(page, /is_published: data\.is_published === true,/);
  assert.doesNotMatch(page, /data\.status \?\? "published"/);
  assert.match(lire("components/admin/PropertyEditForm.tsx"), /status_from: baseline\.status,/);
});

await test("synchronisation Apimo : bien depublie ou archive, jamais remis en ligne ; bien neuf en brouillon ; retrait coherent", async () => {
  process.env.APIMO_PROVIDER_ID = "0";
  process.env.APIMO_TOKEN = "jeton-faux";
  process.env.APIMO_AGENCY_ID = "0";
  const route = await import("../app/api/cron/apimo-sync/route");
  const sync = async (biens: { id: number; actif: boolean }[]) => {
    let page = 0;
    db.external = (async (url: URL) => {
      if (!url.hostname.includes("apimo")) return undefined;
      page++;
      return new Response(JSON.stringify({ response: page === 1 ? biens.map((b) => ({ id: b.id, step: { id: 1 }, status: { active: b.actif }, city: { name: "Mamer" }, price: { value: 1 }, comments: [{ language: "fr", title: "Maison exemple", comment: "Texte" }], pictures: [] })) : [] }), { status: 200, headers: { "content-type": "application/json" } });
    }) as never;
    const r = await route.GET(new Request("http://test/api/cron/apimo-sync", { headers: { authorization: "Bearer secret-de-test-sans-valeur" } }));
    return ((await r.json()) as { synced: number }).synced;
  };
  try {
    semer({ apimo_id: 1, is_published: false, status: "draft" });
    assert.equal(await sync([{ id: 1, actif: true }]), 1);
    assert.deepEqual(etat(), [false, "draft"], "depublie");
    semer({ apimo_id: 1, is_published: false, status: "draft", archived_at: "2026-12-20T00:00:00.000Z" });
    assert.equal(await sync([{ id: 1, actif: true }]), 1);
    horsLigne("archive");
    // Depublie par Julien juste apres la lecture de la synchronisation.
    semer({ apimo_id: 1 });
    let lectures = 0;
    panne.apresLecture = (t) => {
      if (t === "properties" && ++lectures === 3) Object.assign(bien(), { is_published: false, status: "draft" });
    };
    assert.equal(await sync([{ id: 1, actif: true }]), 1);
    assert.ok(lectures >= 3);
    horsLigne("depublie pendant la synchronisation");
    semer({ apimo_id: 1 });
    assert.equal(await sync([{ id: 1, actif: false }, { id: 2, actif: true }]), 2);
    assert.deepEqual(etat(), [false, "draft"], "retire dans Apimo : les deux colonnes suivent");
    const neuf = db.tables.properties.find((x) => x.apimo_id === 2)!;
    assert.deepEqual([neuf.is_published, neuf.status], [false, "draft"], "bien neuf");
  } finally {
    for (const k of ["APIMO_PROVIDER_ID", "APIMO_TOKEN", "APIMO_AGENCY_ID"]) delete process.env[k];
  }
});

await test("off-market : fiche ouverte avant le retrait, puis enregistree : le statut retire est garde ; un vrai choix passe", async () => {
  const semerOm = (status: string) => {
    semer();
    db.tables.properties_offmarket = [{ id: BIEN, reference: "OM-EXEMPLE-1", title: "Bien exemple", country: "LU", property_type: "maison", price_mode: "on_request", status, is_published: status === "published" }];
  };
  const envoyer = async (x: Record<string, string>) => {
    const f = new FormData();
    for (const [k, v] of Object.entries({ property_type: "maison", reference: "OM-EXEMPLE-1", ...x })) f.set(k, v);
    // Traduction bloquee faute d'accord : l'action enregistre, puis renvoie vers la page.
    return O.updateOffmarket(BIEN, f).catch((e: Error) => {
      if (/^NEXT_REDIRECT;.*traduction=/.test(e.message)) return { ok: true };
      throw e;
    });
  };
  const om = () => [db.tables.properties_offmarket[0].is_published, db.tables.properties_offmarket[0].status];
  for (const s of ["withdrawn", "sold", "draft"]) {
    semerOm(s);
    assert.equal((await envoyer({ status: "published", status_from: "published" })).ok, true);
    assert.deepEqual(om(), [false, s]);
  }
  semerOm("draft");
  assert.equal((await envoyer({ status: "published", status_from: "draft" })).ok, true);
  assert.deepEqual(om(), [true, "published"]);
  assert.match(lire("components/admin/OffmarketForm.tsx"), /name="status_from" value=\{row\?\.status \?\? "draft"\}/);
});
await test("messages : ecrits dans les trois langues", () => {
  for (const l of ["fr", "en", "de"]) {
    const m = (JSON.parse(lire(`messages/${l}.json`)) as Record<string, Record<string, string>>).admin_protection;
    for (const k of ["publish_archived", "publish_unreadable", "status_kept_draft", "status_kept_published"]) assert.ok(m[k]?.length > 20, `${l} ${k}`);
  }
});

console.log(`\n${ok} PASS, ${ko} FAIL`);
process.exit(ko ? 1 : 0);
