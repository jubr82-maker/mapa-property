// Audit du 28 decembre 2026, lot 6 : fichiers envoyes par l'admin.
// Documents chiffres et ouverts par une route avec journal (E6, E7, E26, E28,
// E29), reprise des anciens fichiers, position GPS des videos (E14), journal et
// taille des videos (C13, E33), limite des photos HEIC (E31).
// Vraies actions, vraies routes, fausse base et faux stockage, fichiers
// inventes. Sans reseau, sans fichier de cles. Lancement :
//   node --import ./scripts/test-helpers/no-network.mjs --import tsx scripts/test-audit-6-fichiers.mts
import { as, session } from "./test-helpers/fake-next";
import { strict as assert } from "node:assert";
import { randomBytes } from "node:crypto";
import { existsSync } from "node:fs";
import { join } from "node:path";
import sharp from "sharp";
import { FAKE_SUPABASE_URL, installFakeSupabase } from "./test-helpers/fake-supabase";
import { installerListeEspace } from "./test-helpers/liste-espace";

let reussis = 0;
let echecs = 0;
const test = async (nom: string, fn: () => void | Promise<void>) => {
  try {
    await fn();
    reussis++;
    console.log(`OK   ${nom}`);
  } catch (e) {
    echecs++;
    console.log(`FAIL ${nom}\n     ${(e instanceof Error ? e.message : String(e)).slice(0, 400)}`);
  }
};
process.env.FIELD_ENCRYPTION_KEY = randomBytes(32).toString("base64");
const db = installFakeSupabase({});
installerListeEspace(db);
const journal: Record<string, unknown>[] = [];
let journalPanne = false;
const vider = () => {
  for (const k of Object.keys(db.tables)) delete db.tables[k];
  for (const k of Object.keys(db.storage)) delete db.storage[k];
  db.missing.clear();
  db.storagePanne = false;
  journal.length = 0;
  journalPanne = false;
  db.rpc.security_journal_add = (a) => {
    if (journalPanne) throw Object.assign(new Error("panne"), { code: "XX000" });
    journal.push(a);
    return null;
  };
  session.cookies.clear();
};
vider();
as("admin");

const racine = join(import.meta.dirname, "..");
const { uploadDocument, deleteDocument } = await import("../app/admin/documents/actions");
const { default: PageDocuments } = await import("../app/admin/documents/page");
const { resetJournalMemory } = await import("../lib/security/journal");
const PDF = Buffer.from("%PDF-1.4\nMandat de Personne Inventee, rue Exemple 12\n%%EOF");
const TITRE = "Mandat Personne Inventee";
const envoyer = async (contenu: Buffer, nom: string, category = "mandat") => {
  const f = new FormData();
  f.set("file", new File([new Uint8Array(contenu)], nom));
  f.set("title", TITRE);
  f.set("category", category);
  const r = await uploadDocument(f);
  // La fausse base numerote ses lignes ; la vraie donne un UUID.
  for (const d of db.tables.documents ?? []) d.id = ID;
  return r;
};
const fichiers = () => Object.entries(db.storage).filter(([k]) => k.startsWith("documents/"));
type Route = { GET: (r: Request, c: { params: Promise<{ id: string }> }) => Promise<Response> };
const route = async (): Promise<Route> => {
  assert.ok(existsSync(join(racine, "app/api/admin/documents/[id]/route.ts")), "aucune route protegee pour ouvrir un document");
  return (await import("../app/api/admin/documents/[id]/route")) as Route;
};
const ouvrir = async (id: string) => (await route()).GET(new Request(`https://exemple.test/api/admin/documents/${id}`), { params: Promise.resolve({ id }) });
const ID = "00000000-0000-4000-8000-00000000d0c1";

await test("E6 : un mandat depose est chiffre dans le stockage", async () => {
  vider();
  assert.deepEqual(await envoyer(PDF, "mandat.pdf"), { ok: true });
  assert.equal(fichiers().length, 1);
  const [chemin, contenu] = fichiers()[0];
  assert.ok(!contenu.includes("Inventee"), "contenu lisible");
  assert.equal(contenu.subarray(0, 6).toString(), "MAPAF1");
  assert.doesNotMatch(chemin, /mandat|inventee/i);
});
await test("E6 : cle de chiffrement absente, rien n'est depose", async () => {
  vider();
  const cle = process.env.FIELD_ENCRYPTION_KEY;
  delete process.env.FIELD_ENCRYPTION_KEY;
  const r = await envoyer(PDF, "mandat.pdf");
  process.env.FIELD_ENCRYPTION_KEY = cle;
  assert.equal(r.ok, false);
  assert.equal(fichiers().length, 0);
});
await test("E7 : la liste ne cree aucun lien vers le stockage, seulement l'adresse de la route", async () => {
  vider();
  await envoyer(PDF, "mandat.pdf");
  db.calls.length = 0;
  const texte = JSON.stringify(await PageDocuments(), (k, v) => (k === "_owner" || k === "_store" ? undefined : v));
  assert.ok(!/object\/sign|token=/.test(texte));
  assert.equal(db.calls.filter((c) => c.startsWith("storage:")).length, 0, "aucun appel au stockage pour afficher la liste");
  assert.ok(texte.includes(`/api/admin/documents/${ID}`));
});
await test("E7 : ouvrir rend le fichier dechiffre, une ligne au journal, jamais en cache", async () => {
  vider();
  resetJournalMemory();
  await envoyer(PDF, "mandat.pdf");
  journal.length = 0;
  const r = await ouvrir(ID);
  assert.equal(r.status, 200);
  assert.deepEqual(Buffer.from(await r.arrayBuffer()), PDF);
  assert.equal(r.headers.get("content-type"), "application/pdf");
  assert.match(r.headers.get("cache-control") ?? "", /no-store/);
  assert.match(r.headers.get("content-disposition") ?? "", /^attachment/);
  assert.equal(r.headers.get("x-content-type-options"), "nosniff");
  assert.deepEqual(journal.map((j) => [j.p_action, j.p_target_type, j.p_target_id]), [["view", "documents", ID]]);
  assert.ok(!JSON.stringify(journal).includes("Inventee"));
});
await test("E7 : journal en panne, mauvais compte, identifiant faux ou fichier absent : rien ne sort", async () => {
  vider();
  resetJournalMemory();
  await envoyer(PDF, "mandat.pdf");
  journalPanne = true;
  assert.equal((await ouvrir(ID)).status, 503);
  journalPanne = false;
  for (const qui of ["anonymous", "no_second_factor", "stranger"] as const) {
    as(qui);
    assert.ok([401, 403].includes((await ouvrir(ID)).status), qui);
  }
  as("admin");
  assert.equal((await ouvrir("pas-un-id")).status, 404);
  assert.equal((await ouvrir("00000000-0000-4000-8000-00000000dead")).status, 404);
  for (const k of Object.keys(db.storage)) delete db.storage[k];
  assert.equal((await ouvrir(ID)).status, 502);
});
await test("E7 : un ancien document, pas encore chiffre, s'ouvre par la meme route", async () => {
  vider();
  db.storage["documents/ancien.pdf"] = PDF;
  db.tables.documents = [{ id: ID, title: TITRE, category: "kyc", file_url: `${FAKE_SUPABASE_URL}/storage/v1/object/public/documents/ancien.pdf` }];
  const r = await ouvrir(ID);
  assert.deepEqual(Buffer.from(await r.arrayBuffer()), PDF);
});
await test("E26 : la ligne ne s'ecrit pas, le fichier est retire", async () => {
  vider();
  db.missing.add("documents");
  const suite = globalThis.fetch;
  // La table repond aux lectures (verification avant effacement), pas aux ajouts.
  globalThis.fetch = (async (i: RequestInfo | URL, init?: RequestInit) => {
    if (String(i).includes("/rest/v1/documents")) {
      if ((init?.method ?? "GET") === "POST") return new Response(JSON.stringify({ code: "23514", message: "refus" }), { status: 400, headers: { "content-type": "application/json" } });
      return new Response("[]", { status: 200, headers: { "content-type": "application/json" } });
    }
    return suite(i, init);
  }) as typeof fetch;
  const r = await envoyer(PDF, "mandat.pdf");
  globalThis.fetch = suite;
  assert.equal(r.ok, false);
  assert.ok(db.calls.includes("storage:POST"));
  assert.equal(fichiers().length, 0, "fichier oublie dans le stockage");
});
await test("E28 : ni le titre dans le journal, ni la position GPS dans une photo", async () => {
  vider();
  const photo = await sharp({ create: { width: 40, height: 30, channels: 3, background: "#888888" } }).jpeg().withExif({ IFD0: { Copyright: "MARQUE-EXIF" }, IFD3: { GPSLatitudeRef: "N", GPSLatitude: "49/1 28/1 0/1" } }).toBuffer();
  assert.ok((await sharp(photo).metadata()).exif, "photo d'essai sans EXIF");
  assert.deepEqual(await envoyer(photo, "photo.jpg", "autre"), { ok: true });
  assert.ok(!JSON.stringify([db.tables.bo_audit_log, journal]).includes("Inventee"), "titre dans un journal");
  const r = await ouvrir(ID);
  const rendue = Buffer.from(await r.arrayBuffer());
  const meta = await sharp(rendue).metadata();
  assert.equal(meta.exif, undefined);
  assert.equal(meta.width, 40);
  await deleteDocument(ID);
  assert.ok(!JSON.stringify([db.tables.bo_audit_log, journal]).includes("Inventee"), "titre dans un journal apres suppression");
  assert.equal(fichiers().length, 0);
});

/** Fichier ZIP minimal, sans compression, avec les noms donnes. */
function zip(noms: string[]): Buffer {
  const locaux: Buffer[] = [];
  const centre: Buffer[] = [];
  let pos = 0;
  for (const n of noms) {
    const nom = Buffer.from(n);
    const l = Buffer.alloc(30);
    l.writeUInt32LE(0x04034b50, 0);
    l.writeUInt16LE(nom.length, 26);
    const c = Buffer.alloc(46);
    c.writeUInt32LE(0x02014b50, 0);
    c.writeUInt16LE(nom.length, 28);
    c.writeUInt32LE(pos, 42);
    locaux.push(l, nom);
    centre.push(c, nom);
    pos += 30 + nom.length;
  }
  const cd = Buffer.concat(centre);
  const fin = Buffer.alloc(22);
  fin.writeUInt32LE(0x06054b50, 0);
  fin.writeUInt16LE(noms.length, 8);
  fin.writeUInt16LE(noms.length, 10);
  fin.writeUInt32LE(cd.length, 12);
  fin.writeUInt32LE(pos, 16);
  return Buffer.concat([...locaux, cd, fin]);
}
await test("E29 : Word et Excel reconnus par leur contenu, un ZIP quelconque renomme est refuse", async () => {
  const { detectFileType } = await import("../lib/security/file-type");
  const word = zip(["[Content_Types].xml", "word/document.xml"]);
  const excel = zip(["[Content_Types].xml", "xl/workbook.xml"]);
  assert.equal(detectFileType(word, "tableau.xlsx")?.ext, "docx");
  assert.equal(detectFileType(excel, "lettre.docx")?.ext, "xlsx");
  assert.equal(detectFileType(zip(["virus.exe"]), "lettre.docx"), null);
  const ole = (flux: string) => Buffer.concat([Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]), Buffer.alloc(600), Buffer.from(flux, "utf16le"), Buffer.alloc(100)]);
  assert.equal(detectFileType(ole("Workbook"), "lettre.doc")?.ext, "xls");
  assert.equal(detectFileType(ole("WordDocument"), "x.xls")?.ext, "doc");
  assert.equal(detectFileType(ole("AutreChose"), "x.doc"), null);
  vider();
  assert.equal((await envoyer(zip(["virus.exe"]), "lettre.docx", "autre")).ok, false);
  assert.equal(fichiers().length, 0);
});

await test("E6 : reprise des anciens documents, essai sans effet, puis chiffrement, relancable", async () => {
  assert.ok(existsSync(join(racine, "scripts/chiffrer-documents.mts")), "script absent");
  const { principal } = (await import(join(racine, "scripts/chiffrer-documents.mts"))) as { principal: (a: string[], e: Record<string, string | undefined>, s: { info: (l: string) => void; erreur: (l: string) => void }) => Promise<number> };
  vider();
  const adresse = (p: string) => `${FAKE_SUPABASE_URL}/storage/v1/object/public/documents/${p}`;
  db.storage["documents/a.pdf"] = PDF;
  db.tables.documents = [
    { id: ID, title: TITRE, category: "mandat", file_url: adresse("a.pdf") },
    { id: "00000000-0000-4000-8000-00000000d0c2", title: "x", category: "kyc", file_url: adresse("perdu.pdf") },
  ];
  // Valeur deja chiffree par le site : sans elle, la reprise s'arrete (controle neutre N1).
  const { sceller } = await import("../lib/conformite/chiffrement");
  db.tables.crm_historique = [{ id: "h1", ...sceller("crm_historique", { texte: "Echange invente" }) }];
  const lignes: string[] = [];
  const s = { info: (l: string) => void lignes.push(l), erreur: (l: string) => void lignes.push(l) };
  assert.equal(await principal([], process.env, s), 1, "un fichier introuvable est un echec");
  assert.ok(db.storage["documents/a.pdf"], "essai : rien ne change");
  await principal(["--appliquer"], process.env, s);
  assert.equal(db.storage["documents/a.pdf"], undefined, "ancien fichier lisible encore la");
  assert.equal(fichiers().length, 1);
  assert.ok(!fichiers()[0][1].includes("Inventee"));
  resetJournalMemory();
  assert.deepEqual(Buffer.from(await (await ouvrir(ID)).arrayBuffer()), PDF);
  db.tables.documents.pop();
  const avant = fichiers()[0][0];
  assert.equal(await principal(["--appliquer"], process.env, s), 0);
  assert.equal(fichiers()[0][0], avant, "relancer ne change rien");
  assert.ok(!lignes.join("\n").includes("Inventee"));
});

// --------------------------------------------------------------- videos
const boite = (type: string, ...contenu: Buffer[]) => {
  const c = Buffer.concat(contenu);
  const t = Buffer.alloc(8);
  t.writeUInt32BE(c.length + 8, 0);
  t.write(type, 4, "latin1");
  return Buffer.concat([t, c]);
};
const FTYP = boite("ftyp", Buffer.from("isom\0\0\0\0isom"));
const POSITION = "+49.4801+006.0875/";
const mdat = boite("mdat", Buffer.from("images de la video"));
const piste = (gestion: string, ...plus: Buffer[]) => boite("trak", boite("mdia", boite("hdlr", Buffer.alloc(8), Buffer.from(gestion), Buffer.alloc(12))), ...plus);
await test("E14 : la position est retiree d'une video, sans deplacer un seul octet des images", async () => {
  const { sansPosition } = (await import("../lib/images/video-position")) as { sansPosition: (b: Buffer, ext: string) => Buffer | null };
  const iphone = Buffer.concat([FTYP, mdat, boite("moov", boite("mvhd", Buffer.alloc(100)), piste("vide", boite("udta", Buffer.from("nom"))), boite("udta", boite("\u00a9xyz", Buffer.from(POSITION))), boite("meta", Buffer.from(`com.apple.quicktime.location.ISO6709${POSITION}`)))]);
  const r = sansPosition(iphone, "mov");
  assert.ok(r);
  assert.equal(r.length, iphone.length);
  assert.ok(!r.includes("49.48") && !r.includes("ISO6709"), "position encore la");
  assert.ok(r.subarray(0, FTYP.length + mdat.length).equals(iphone.subarray(0, FTYP.length + mdat.length)), "images deplacees");
  assert.ok(r.includes("mvhd") && r.includes("vide"));
  // Piste de position au fil du temps (camera d'action, drone) : refus.
  for (const marque of ["gpmd", "camm", "com.apple.quicktime.location.ISO6709"]) assert.equal(sansPosition(Buffer.concat([FTYP, boite("moov", piste("meta", boite("stsd", Buffer.from(marque)))), mdat]), "mp4"), null, marque);
  assert.equal(sansPosition(Buffer.concat([Buffer.from([0x1a, 0x45, 0xdf, 0xa3]), Buffer.from("LOCATION"), Buffer.from(POSITION)]), "webm"), null);
  // Fichier abime : refus, jamais une publication sans verification.
  assert.equal(sansPosition(Buffer.concat([FTYP, Buffer.from([0, 0, 0, 200]), Buffer.from("moovtropcourt")]), "mp4"), null);
  assert.equal(sansPosition(Buffer.concat([FTYP, mdat]), "mp4"), null, "sans description de la video");
});
await test("E14, C13, E33 : la route refuse une position, une video trop lourde pour l'hebergeur, et note l'envoi", async () => {
  vider();
  for (const k of ["R2_ENDPOINT", "R2_ACCESS_KEY_ID", "R2_SECRET_ACCESS_KEY", "R2_BUCKET_NAME", "R2_PUBLIC_URL", "R2_ACCOUNT_ID"]) process.env[k] = `https://r2-invente.test/${k.length}`;
  const { POST } = await import("../app/api/admin/upload-video/route");
  const poster = (b: Buffer) => {
    const f = new FormData();
    f.set("file", new File([new Uint8Array(b)], "salon.mp4", { type: "video/mp4" }));
    return POST(new Request("https://exemple.test/api/admin/upload-video", { method: "POST", body: f }));
  };
  const refus = await poster(Buffer.concat([FTYP, boite("moov", piste("meta", boite("stsd", Buffer.from("gpmd")))), mdat]));
  assert.equal(refus.status, 422);
  assert.equal(((await refus.json()) as { error: string }).error, "video_position");
  const lourde = await poster(Buffer.concat([FTYP, boite("moov", boite("mvhd", Buffer.alloc(100))), boite("mdat", Buffer.alloc(5 * 1024 * 1024))]));
  assert.equal(lourde.status, 413);
  assert.equal(((await lourde.json()) as { max_mb: number }).max_mb, 4);
  journal.length = 0;
  const { deposerVideo } = (await import("../lib/images/deposer-video")) as { deposerVideo: (b: Buffer, ext: string, mime: string, acteur: string, envoi: (b: Buffer, nom: string, mime: string) => Promise<{ filename: string; publicUrl: string; size: number }>) => Promise<Response> };
  const bonne = Buffer.concat([FTYP, boite("moov", boite("mvhd", Buffer.alloc(100)), boite("udta", Buffer.from(POSITION))), mdat]);
  let depose: Buffer = Buffer.alloc(0);
  const r = await deposerVideo(bonne, "mp4", "video/mp4", "admin@mapagroup.org", async (b, filename) => {
    depose = b;
    return { filename, publicUrl: `https://videos.test/${filename}`, size: b.length };
  });
  assert.equal(r.status, 200);
  assert.ok(!depose.includes("49.48") && depose.length === bonne.length);
  assert.deepEqual(journal.map((j) => [j.p_action, j.p_detail, j.p_target_type]), [["property", "video_uploaded", "videos"]]);
});

await test("E31 : une photo HEIC annoncee demesuree est refusee avant d'etre depliee", async () => {
  const { processUploadedImage } = await import("../lib/images/process-upload");
  const taille = (l: number, h: number) => {
    const b = Buffer.alloc(12);
    b.writeUInt32BE(l, 4);
    b.writeUInt32BE(h, 8);
    return boite("ispe", b);
  };
  const heic = (l: number, h: number) => Buffer.concat([boite("ftyp", Buffer.from("heic\0\0\0\0mif1heic")), boite("meta", Buffer.alloc(4), taille(512, 512), taille(l, h))]);
  await assert.rejects(processUploadedImage(heic(60_000, 60_000)), /image_too_large/);
  await assert.rejects(processUploadedImage(Buffer.concat([boite("ftyp", Buffer.from("heic\0\0\0\0mif1heic")), Buffer.alloc(40)])), /not_a_photo/);
});

console.log(`\n${reussis} reussis, ${echecs} echoues`);
process.exit(echecs ? 1 : 0);
