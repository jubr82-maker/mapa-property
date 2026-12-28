// Audit du 28 dec. 2026, lot 8, fichiers des biens : E12 (bien supprime, photos
// et video restees en ligne), E13 (photo retiree dont le fichier reste sans que
// personne le sache), C16 (seulement le dossier du bien), E30 (photo hebergee
// ailleurs), E33 (video remplacee notee au journal).
// Actions executees pour de vrai, fausse base et faux stockage, biens inventes.
// Lancement :
//   node --import ./scripts/test-helpers/no-network.mjs --import tsx scripts/test-audit-8-medias.mts
import { as } from "./test-helpers/fake-next";
import { strict as assert } from "node:assert";
import { installFakeSupabase, FAKE_SUPABASE_URL } from "./test-helpers/fake-supabase";
import { installerListeStockage } from "./test-helpers/liste-stockage";
import { rendre, texteDe } from "./test-helpers/mini-rendu";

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
type Ligne = Record<string, unknown>;
// Stockage des videos : reglages inventes, le client est remplace plus bas.
for (const n of ["R2_ACCOUNT_ID", "R2_ACCESS_KEY_ID", "R2_SECRET_ACCESS_KEY", "R2_BUCKET_NAME"]) process.env[n] = "exemple";
process.env.R2_PUBLIC_URL = "https://videos.exemple.test";
const db = installFakeSupabase({});
const liste = installerListeStockage(db);
const R2 = await import("../lib/r2");
let videos: string[] = [];
let videoPanne = false;
(R2.r2Client as unknown as { send: (c: { input: { Key: string } }) => Promise<unknown> }).send = async (c) => {
  if (videoPanne) throw new Error("panne simulee");
  videos.push(c.input.Key);
  return {};
};
const P = await import("../app/admin/properties/actions");
const S = await import("../lib/admin/property-photos-save");
const Photos = await import("../app/admin/properties/[id]/photos/actions");
const { PhotoManager } = await import("../components/admin/PhotoManager");
Object.assign(globalThis, { window: { addEventListener() {}, removeEventListener() {}, dispatchEvent: () => true, matchMedia: () => ({ matches: false }) }, confirm: () => true });
as("admin");

const BIEN = "00000000-0000-4000-8000-000000000e12";
const AUTRE = "00000000-0000-4000-8000-000000000e13";
const photo = (n: string, id = BIEN) => `${FAKE_SUPABASE_URL}/storage/v1/object/public/property-images/${id}/${n}`;
const VIDEO = "https://videos.exemple.test/visite.mp4";
let journal: Ligne[] = [];
const semer = (fichiers: string[], l: Ligne = {}, urls: string[] = fichiers.map((f) => photo(f))) => {
  for (const k of Object.keys(db.tables)) delete db.tables[k];
  for (const k of Object.keys(db.storage)) delete db.storage[k];
  db.storagePanne = false;
  liste.panne = liste.muet = videoPanne = false;
  videos = [];
  journal = [];
  db.rpc.security_journal_add = (a) => { journal.push(a); return null; };
  db.tables.properties = [{ id: BIEN, slug: "bien-exemple", title_fr: "Maison exemple", transaction: "sale", property_type: "maison", country: "LU", city: "Mamer", status: "draft", is_published: false, archived_at: "2026-12-20T00:00:00.000Z", video_url: null, ...l }];
  db.tables.property_images = urls.map((url, sort) => ({ id: String(sort), property_id: BIEN, url, sort }));
  for (const f of fichiers) db.storage[`property-images/${BIEN}/${f}`] = Buffer.from("x");
};
const resteDuBien = () => Object.keys(db.storage).filter((k) => k.startsWith(`property-images/${BIEN}/`));

await test("E12 : un bien dont des fichiers sont encore en ligne n'est pas supprime ; le message le dit", async () => {
  semer(["a.webp"]);
  const r = await P.deleteProperty(BIEN, "bien-exemple");
  assert.deepEqual(r, { ok: false, error: "media_remaining" });
  assert.deepEqual([db.tables.properties.length, db.tables.property_images.length], [1, 1]);
  // Fichier sans ligne (original d'une photo amelioree, photo retiree) : pareil.
  semer(["vieux.webp"], {}, []);
  assert.equal((await P.deleteProperty(BIEN, "bien-exemple")).ok, false);
  semer([], { video_url: VIDEO });
  assert.equal((await P.deleteProperty(BIEN, "bien-exemple")).ok, false);
});
await test("E12 : fichiers effaces d'abord, puis le bien se supprime", async () => {
  semer(["a.webp", "a.enh.webp", "sans-ligne.webp"], { video_url: VIDEO }, [photo("a.enh.webp")]);
  const p = await P.purgePropertyMedia(BIEN);
  assert.deepEqual(p, { ok: true, purged: 4 });
  assert.deepEqual([resteDuBien(), videos, db.tables.properties[0].video_url, db.tables.property_images.length], [[], ["visite.mp4"], null, 0]);
  assert.equal((await P.deleteProperty(BIEN, "bien-exemple")).ok, true);
  assert.equal(db.tables.properties.length, 0);
});
await test("E12 : dossier illisible : ni suppression du bien, ni « 0 fichier »", async () => {
  semer(["a.webp"]);
  liste.panne = true;
  assert.equal((await P.deleteProperty(BIEN, "bien-exemple")).ok, false);
  assert.equal((await P.purgePropertyMedia(BIEN)).ok, false);
  assert.equal(db.tables.properties.length, 1);
});
await test("E12 : effacement refuse sans erreur par le stockage : l'echec est dit, les lignes restent", async () => {
  semer(["a.webp"]);
  liste.muet = true;
  const r = await P.purgePropertyMedia(BIEN);
  assert.equal(r.ok, false);
  assert.equal(db.tables.property_images.length, 1);
});
await test("E12 : video impossible a effacer : l'echec est dit, l'adresse reste sur le bien", async () => {
  semer(["a.webp"], { video_url: VIDEO });
  videoPanne = true;
  const r = await P.purgePropertyMedia(BIEN);
  assert.equal(r.ok, false);
  assert.ok(!r.ok && r.error.length > 20 && !/panne simulee/.test(r.error));
  assert.equal(db.tables.properties[0].video_url, VIDEO);
});
await test("E12 : video partagee avec un autre bien : elle n'est pas effacee", async () => {
  semer([], { video_url: VIDEO });
  db.tables.properties.push({ id: AUTRE, slug: "autre", video_url: VIDEO });
  assert.equal((await P.purgePropertyMedia(BIEN)).ok, true);
  assert.deepEqual(videos, []);
  assert.deepEqual(db.tables.properties.map((x) => x.video_url), [null, VIDEO]);
});
await test("C16 : une ligne qui pointe vers le dossier d'un autre bien n'efface pas son fichier", async () => {
  semer(["a.webp"], {}, [photo("a.webp"), photo("b.webp", AUTRE)]);
  db.storage[`property-images/${AUTRE}/b.webp`] = Buffer.from("x");
  assert.equal((await P.purgePropertyMedia(BIEN)).ok, true);
  assert.deepEqual(Object.keys(db.storage), [`property-images/${AUTRE}/b.webp`]);
});

const retirer = () => S.persistPropertyPhotos(db0, BIEN, [photo("b.webp")], [photo("a.enh.webp")]) as Promise<{ ok: boolean; avertissement?: string }>;
const { createSupabaseServerClient } = await import("../lib/supabase-ssr-server");
const db0 = await createSupabaseServerClient();
await test("E13 : photo retiree : l'enregistrement efface lui-meme ses deux fichiers, avec une ligne au journal", async () => {
  semer(["a.webp", "a.enh.webp", "b.webp"], {}, [photo("a.enh.webp"), photo("b.webp")]);
  const r = await retirer();
  assert.equal(r.ok, true);
  assert.equal(r.avertissement, undefined);
  assert.deepEqual(resteDuBien(), [`property-images/${BIEN}/b.webp`]);
  assert.ok(journal.some((j) => JSON.stringify(j).includes("property_photo")));
});
await test("E13 : fichier impossible a effacer : la photo quitte la fiche, et l'echec est dit", async () => {
  for (const panne of ["storage", "muet"]) {
    semer(["a.webp", "a.enh.webp", "b.webp"], {}, [photo("a.enh.webp"), photo("b.webp")]);
    if (panne === "storage") db.storagePanne = true;
    else liste.muet = true;
    const r = await retirer();
    assert.equal(r.ok, true);
    assert.ok((r.avertissement ?? "").length > 30, panne);
    assert.deepEqual(db.tables.property_images.map((x) => x.url), [photo("b.webp")]);
  }
});
await test("E13 : l'ecran montre l'avertissement rendu par l'enregistrement", async () => {
  const p = (n: string, order: number) => ({ url: photo(n), path: `${BIEN}/${n}`, isCover: order === 0, order });
  const r = rendre(PhotoManager, {
    initialPhotos: [p("a.webp", 0), p("b.webp", 1)],
    onUpload: async () => ({ ok: false, error: "x" }),
    onSave: async () => ({ ok: true, photos: [{ url: photo("b.webp"), path: `${BIEN}/b.webp` }], avertissement: "Fichier encore en ligne." }),
  });
  r.agir(r.tous((n) => n.type === "button" && n.props["aria-label"] === "Supprimer la photo")[0], "onClick");
  await r.attendre();
  assert.match(texteDe(r.un((n) => n.props.role === "alert", "alerte")), /Fichier encore en ligne\./);
});
await test("E30 : une photo d'un autre site n'est jamais ajoutee, meme si son chemin ressemble", async () => {
  semer(["b.webp"]);
  const r = await Photos.savePropertyPhotos(BIEN, [{ url: `https://ailleurs.exemple.test/storage/v1/object/public/property-images/${BIEN}/x.webp`, path: "", isCover: true, order: 0 }]);
  assert.equal(r.ok, false);
  assert.equal(db.tables.property_images.length, 1);
});
await test("E30 : ajouter, reordonner et retirer par l'ecran des photos ; rien n'entre depuis un autre site, meme par morceaux", async () => {
  const urls = () => [...db.tables.property_images].sort((a, b) => Number(a.sort) - Number(b.sort)).map((x) => x.url);
  const enregistrer = (l: string[], retirees: string[] = []) => S.persistPropertyPhotos(db0, BIEN, l, retirees);
  // Premiere photo d'un bien vide, puis ajout en tete, ordre, retrait.
  semer(["c.webp"], {}, []);
  assert.equal((await enregistrer([photo("c.webp")])).ok, true);
  assert.equal((await enregistrer([photo("d.webp"), photo("c.webp")])).ok, true);
  assert.equal((await enregistrer([photo("c.webp"), photo("d.webp")])).ok, true);
  assert.deepEqual(urls(), [photo("c.webp"), photo("d.webp")]);
  assert.equal((await enregistrer([photo("d.webp")], [photo("c.webp")])).ok, true);
  assert.deepEqual(urls(), [photo("d.webp")]);
  // Ancienne adresse du stockage, deja sur ce bien : un ajout y reste possible.
  const ancien = (n: string, id = BIEN) => photo(n, id).replace(FAKE_SUPABASE_URL, "https://ancien-stockage.exemple.test");
  semer([], {}, [ancien("a.webp"), photo("b.webp")]);
  assert.equal((await enregistrer([ancien("n.webp"), ancien("a.webp"), photo("b.webp")])).ok, true);
  // Refuses : autre bien, remontee de dossier, autre site, nom qui commence pareil, et une image Apimo n'ouvre rien.
  const apimo = "https://media.apimo.pro/cache/1.jpg";
  const encodees = ["%2e%2e/", "%2E%2e/", ".%2e/", "%2e./", "..\\", "%2e%2e%5c"].flatMap((r) => [photo(`${r}${AUTRE}/x.webp`), ancien(`${r}${AUTRE}/x.webp`)]);
  for (const mauvaise of [...encodees, ancien("x.webp", AUTRE),ancien(`../${AUTRE}/x.webp`), ancien("x.webp").replace("ancien-stockage", "ailleurs"), ancien("x.webp").replace("exemple.test", "exemple.test.ailleurs.test"), "https://media.apimo.pro/cache/2.jpg"]) {
    semer([], {}, [ancien("a.webp"), photo("b.webp"), apimo]);
    const r = await enregistrer([mauvaise, ancien("a.webp"), photo("b.webp")]);
    assert.equal(r.ok, false, mauvaise);
    assert.equal(db.tables.property_images.length, 3, mauvaise);
  }
  // Retrait d'une photo de l'ancienne adresse : son fichier ne peut pas etre efface d'ici, l'ecran le dit.
  semer(["b.webp"], {}, [ancien("a.webp"), photo("b.webp")]);
  const retrait = (await enregistrer([photo("b.webp")], [ancien("a.webp")])) as { ok: boolean; avertissement?: string };
  assert.equal(retrait.ok, true);
  assert.ok((retrait.avertissement ?? "").length > 30);
  assert.deepEqual(urls(), [photo("b.webp")]);
  // Une ligne d'un AUTRE bien sur un autre site n'autorise rien ici ; un lot mixte est refuse en entier.
  semer([], {}, [photo("b.webp"), ancien("x.webp", AUTRE)]);
  assert.equal((await enregistrer([photo("z.webp"), ancien("y.webp"), photo("b.webp")])).ok, false);
  assert.equal(db.tables.property_images.length, 2);
});
await test("E33, C13 : video changee : une ligne au journal, l'ancienne adresse y est gardee", async () => {
  semer([], { video_url: VIDEO, archived_at: null });
  assert.equal((await P.updatePropertyVideoUrl(BIEN, "https://videos.exemple.test/nouvelle.mp4")).ok, true);
  const l = (db.tables.bo_audit_log ?? []).find((x) => x.action === "property_video_changed");
  assert.ok(l, "aucune ligne");
  assert.match(JSON.stringify(l), /visite\.mp4/);
});

console.log(`\n${ok} PASS, ${ko} FAIL`);
process.exit(ko ? 1 : 0);
