// Logo des documents (15 dec. 2026) : le chemin du logo est ecrit de facon
// statique, limitee a son dossier (path.join(process.cwd(), "public",
// "logo-mapa-property.png")), pour que le build n'embarque plus tout le
// projet dans le code serveur. Ce test genere un document de test (Word et
// PDF) et verifie que l'image du logo y est bien presente.
// Donnees inventees, sans reseau ni base.
// Lancement : node --import tsx scripts/test-logo-documents.mts
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { PDFDict, PDFDocument, PDFName, PDFNumber, PDFRawStream } from "pdf-lib";
import JSZip from "jszip";
import { rendreDocx } from "../lib/conformite/documents/docx";
import { rendrePdf } from "../lib/conformite/documents/pdf";
import type { Document } from "../lib/conformite/documents/modele";

const root = join(import.meta.dirname, "..");
const lire = (p: string) => readFileSync(join(root, p), "utf8");
let ok = 0;
let ko = 0;
const test = async (nom: string, fn: () => Promise<void> | void) => {
  try {
    await fn();
    ok++;
    console.log(`OK   ${nom}`);
  } catch (e) {
    ko++;
    console.log(`FAIL ${nom}\n     ${e instanceof Error ? e.message : String(e)}`);
  }
};

const LOGO = readFileSync(join(root, "public", "logo-mapa-property.png"));
// Largeur et hauteur du PNG (en-tete IHDR).
const LARGEUR = LOGO.readUInt32BE(16);
const HAUTEUR = LOGO.readUInt32BE(20);

const DOC: Document = {
  titre: "Document de test",
  langue: "fr",
  blocs: [
    { t: "section", texte: "1. Exemple" },
    { t: "paragraphe", texte: "Client Exemple 1, 1, rue de l'Exemple, L-0000 Ville-Test." },
  ],
};

await test("chemin du logo statique et limite a public/ (pdf.ts et docx.ts), plus de LOGO_FICHIER", () => {
  for (const f of ["lib/conformite/documents/pdf.ts", "lib/conformite/documents/docx.ts"]) {
    const s = lire(f);
    assert.ok(s.includes('path.join(process.cwd(), "public", "logo-mapa-property.png")'), f);
    assert.ok(!/LOGO_FICHIER/.test(s), f);
    // Aucun process.cwd() combine a une variable (ce qui faisait tout embarquer).
    for (const m of s.matchAll(/path\.join\(process\.cwd\(\),([^)]*)\)/g)) assert.ok(/^(\s*"[^"]+"\s*,?)+$/.test(m[1]), `${f} : ${m[0]}`);
  }
  assert.ok(!/LOGO_FICHIER/.test(lire("lib/conformite/documents/theme.ts")));
});

await test("Word : le document de test contient l'image du logo (meme fichier, en-tete)", async () => {
  const zip = await JSZip.loadAsync(await rendreDocx(DOC));
  const medias = Object.keys(zip.files).filter((n) => n.startsWith("word/media/") && !zip.files[n].dir);
  assert.ok(medias.length >= 1, "aucune image dans word/media");
  const contenus = await Promise.all(medias.map((n) => zip.file(n)!.async("nodebuffer")));
  assert.ok(contenus.some((b) => b.equals(LOGO)), "le logo n'est pas l'image embarquee");
  const entetes = Object.keys(zip.files).filter((n) => /^word\/header\d*\.xml$/.test(n));
  const xml = (await Promise.all(entetes.map((n) => zip.file(n)!.async("string")))).join("");
  assert.ok(/<pic:pic\b|<a:blip\b/.test(xml), "image absente de l'en-tete");
});

await test("PDF : le document de test contient l'image du logo (dimensions du PNG)", async () => {
  const pdf = await PDFDocument.load(await rendrePdf(DOC, { date: new Date("2026-12-15T10:00:00Z") }));
  const images = pdf.context
    .enumerateIndirectObjects()
    .map(([, o]) => o)
    .filter((o): o is PDFRawStream => o instanceof PDFRawStream && o.dict.get(PDFName.of("Subtype")) === PDFName.of("Image"))
    .map((o) => o.dict as PDFDict);
  const dims = images.map((d) => [(d.get(PDFName.of("Width")) as PDFNumber).asNumber(), (d.get(PDFName.of("Height")) as PDFNumber).asNumber()]);
  assert.ok(dims.some(([w, h]) => w === LARGEUR && h === HAUTEUR), `images : ${JSON.stringify(dims)}, logo ${LARGEUR}x${HAUTEUR}`);
});

console.log(`\n${ok} OK, ${ko} echec(s)`);
process.exit(ko ? 1 : 0);
