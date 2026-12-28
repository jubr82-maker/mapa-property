// Audit du 28 dec. 2026, lot 3, annonces et import : IA72 (textes des photos
// perdus sans le dire), I133 (modeles illisibles pris pour les modeles
// d'origine), I124, I131, I134, E31 (zip qui remplit la memoire) et E32
// (adresse publique qui mene a une machine interne).
// Vraies actions, fausse base, aucun reseau, biens inventes. Lancement :
//   node --import ./scripts/test-helpers/no-network.mjs --import tsx scripts/test-audit-3-annonces.mts
import { as } from "./test-helpers/fake-next";
import { strict as assert } from "node:assert";
import { deflateRawSync } from "node:zlib";
import { installFakeSupabase, FAKE_SUPABASE_URL } from "./test-helpers/fake-supabase";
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

const db = installFakeSupabase({});
const panne = installerPanneLecture();
as("admin");
const { savePhotoAlts } = await import("../app/admin/properties/alt-actions");
const { loadListingModels } = await import("../lib/listing/model-server");
const { htmlToText } = await import("../lib/listing/template-engine");
const { parseFloor } = await import("../lib/listing/generate");
const { checkWriting } = await import("../lib/listing/writing-check");
const { autoFixText } = await import("../lib/listing/writing-autofix");
const { readZipImages } = await import("../lib/import-listing/zip");
const F = (await import("../lib/import-listing/fetch-image")) as unknown as {
  fetchPastedImage: (u: string) => Promise<{ ok: boolean; code?: string }>;
  adresseInterne?: (ip: string) => boolean;
  telechargerSansInterne?: (u: string, init: RequestInit) => Promise<Response>;
};
const { MAX_PHOTO_BYTES } = await import("../lib/images/limits");

const BIEN = "00000000-0000-4000-8000-000000000372";
const PHOTO = (n: string) => `${FAKE_SUPABASE_URL}/storage/v1/object/public/property-images/${BIEN}/${n}`;
const texte = (n: string, alt_fr: string) => ({ url: PHOTO(n), room_id: null, alt_fr, alt_en: "", alt_de: "" });
const semer = () => {
  db.tables.properties = [{ id: BIEN, slug: "bien-exemple", city: "Mamer", is_published: true }];
  db.tables.property_images = [{ property_id: BIEN, url: PHOTO("a.enh.webp"), sort: 0 }, { property_id: BIEN, url: PHOTO("b.webp"), sort: 1 }];
};
const alts = () => db.tables.property_images.map((x) => x.alt_fr ?? null);

await test("IA72 : photo retiree entre-temps, l'ecran le dit et les autres textes sont enregistres", async () => {
  semer();
  const r = (await savePhotoAlts(BIEN, [texte("partie.webp", "Cuisine"), texte("b.webp", "Salon")])) as { ok: boolean; error?: string };
  assert.deepEqual(alts(), [null, "Salon"]);
  assert.equal(r.ok, false, "enregistrement annonce comme reussi");
  assert.match(r.error ?? "", /photo n'est plus sur ce bien/);
});
await test("IA72 : photo amelioree entre-temps, le texte va sur l'autre version, sans avertissement", async () => {
  semer();
  assert.equal((await savePhotoAlts(BIEN, [texte("a.webp", "Jardin")])).ok, true);
  assert.deepEqual(alts(), ["Jardin", null]);
});

await test("I133 : modeles illisibles signales ; table absente ou lue : non", async () => {
  type M = { illisible?: boolean };
  db.tables.listing_templates = [];
  assert.ok(!((await loadListingModels()).fr as M).illisible);
  panne.tables.add("listing_templates");
  assert.equal(((await loadListingModels()).fr as M).illisible, true);
  panne.tables.clear();
  delete db.tables.listing_templates;
  db.missing.add("listing_templates");
  assert.ok(!((await loadListingModels()).fr as M).illisible);
  db.missing.clear();
});

await test("I124 : un code HTML ecrit comme du texte n'est decode qu'une fois", () => {
  assert.equal(htmlToText("<p>A &amp;lt; B &amp;amp; C &amp;nbsp; D</p>"), "A &lt; B &amp; C &nbsp; D");
  assert.equal(htmlToText("<p>A &lt; B &amp; C&nbsp;D</p>"), "A < B & C\u00A0D".replace("\u00A0", htmlToText("x&nbsp;y")[1]));
});
await test("I131 : « 03 » est le 3e etage, « 0 » et « 00 » le rez-de-chaussee", () => {
  assert.deepEqual(["03", "3e", "12", "0", "00", "0 (RDC)", "RDC", "Rez-de-chaussée", "EG", ""].map(parseFloor), [3, 3, 12, 0, 0, 0, 0, 0, 0, null]);
});
await test("I134 : tout signe refuse par le controle est retire par la correction", () => {
  const reste: string[] = [];
  let refuses = 0;
  for (let c = 0xa0; c < 0x3000; c++) {
    const t = `Maison ${String.fromCharCode(c)} calme`;
    const vus = (s: string) => checkWriting(s, "fr").some((i) => ["dash", "bullet", "symbol", "emoji"].includes(i.code));
    if (!vus(t)) continue;
    refuses++;
    if (vus(autoFixText(t, "fr").text)) reste.push(c.toString(16));
  }
  assert.ok(refuses > 500, String(refuses));
  assert.deepEqual(reste, []);
});

/** Zip minimal en memoire. */
function zip(files: { name: string; data: Buffer }[]): ArrayBuffer {
  const locaux: Buffer[] = [];
  const centraux: Buffer[] = [];
  let position = 0;
  for (const f of files) {
    const nom = Buffer.from(f.name);
    const c = deflateRawSync(f.data);
    const l = Buffer.alloc(30);
    l.writeUInt32LE(0x04034b50, 0);
    l.writeUInt16LE(8, 8);
    l.writeUInt16LE(nom.length, 26);
    const d = Buffer.alloc(46);
    d.writeUInt32LE(0x02014b50, 0);
    d.writeUInt16LE(8, 10);
    d.writeUInt32LE(c.length, 20);
    d.writeUInt16LE(nom.length, 28);
    d.writeUInt32LE(position, 42);
    locaux.push(l, nom, c);
    centraux.push(d, nom);
    position += 30 + nom.length + c.length;
  }
  const rep = Buffer.concat(centraux);
  const fin = Buffer.alloc(22);
  fin.writeUInt32LE(0x06054b50, 0);
  fin.writeUInt16LE(files.length, 10);
  fin.writeUInt32LE(position, 16);
  const tout = Buffer.concat([...locaux, rep, fin]);
  return tout.buffer.slice(tout.byteOffset, tout.byteOffset + tout.length) as ArrayBuffer;
}
await test("E31 : une photo qui gonfle est coupee juste au-dela de la limite, l'ecran la refuse", async () => {
  const [a, b] = await readZipImages(zip([{ name: "1.jpg", data: Buffer.from("petite") }, { name: "2.jpg", data: Buffer.alloc(60 * 1024 * 1024) }]));
  assert.equal(Buffer.from(a.data).toString(), "petite");
  assert.equal(b.data.length, MAX_PHOTO_BYTES + 1);
});
await test("E31 : un zip dont le contenu total explose est refuse", async () => {
  const gros = Buffer.alloc(19 * 1024 * 1024);
  await assert.rejects(readZipImages(zip(Array.from({ length: 12 }, (_, i) => ({ name: `${i}.jpg`, data: gros })))), /corrupt/);
});
await test("E31 : au-dela du nombre de photos, les suivantes ne sont pas decompressees", async () => {
  const z = zip([{ name: "2.jpg", data: Buffer.from("deux") }, { name: "1.jpg", data: Buffer.from("une") }]);
  // Donnees de « 2.jpg » abimees : elles ne doivent pas etre lues.
  new Uint8Array(z).fill(0xff, 35, 37);
  assert.deepEqual((await readZipImages(z, 1)).map((x) => x.name), ["1.jpg"]);
});

await test("E32 : toutes les adresses internes sont reconnues, les publiques passent", () => {
  assert.ok(F.adresseInterne, "aucun controle de l'adresse trouvee");
  for (const ip of ["127.0.0.1", "10.1.2.3", "172.31.0.1", "192.168.0.9", "169.254.169.254", "100.64.0.1", "0.0.0.0", "224.0.0.1", "255.255.255.255", "::1", "::", "fd00::1", "fe80::1", "ff02::1", "::ffff:10.0.0.1", "::ffff:7f00:1", "64:ff9b::a00:1", "pas une adresse"]) assert.equal(F.adresseInterne(ip), true, ip);
  for (const ip of ["93.184.215.14", "172.32.0.1", "2606:2800:21f:cb07:6820:80da:af6b:8b2c", "::ffff:93.184.215.14"]) assert.equal(F.adresseInterne(ip), false, ip);
});
await test("E32 : un nom qui mene a cette machine est refuse avant toute connexion", async () => {
  assert.ok(F.telechargerSansInterne, "aucun controle de l'adresse trouvee");
  await assert.rejects(F.telechargerSansInterne("https://localhost/photo.jpg", {}), /adresse_interne/);
});

console.log(`\n${ok} PASS, ${ko} FAIL`);
process.exit(ko ? 1 : 0);
