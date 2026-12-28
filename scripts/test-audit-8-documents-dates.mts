// Audit du 28 dec. 2026, lot 8 : I207 (jour de Luxembourg sur les documents et
// leurs noms), I208 (long texte d'une fiche PDF, jamais sur le pied de page ni
// sur une page sans bandeau), I209 (moteur « saisie a la main » traduit).
//   node --import ./scripts/test-helpers/no-network.mjs --import tsx scripts/test-audit-8-documents-dates.mts
// Aucun reseau, aucun fichier de cles, texte invente.
process.env.TZ = "UTC";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { mock } from "node:test";
import pdfkitModule from "pdfkit";

type Ligne = { page: unknown; y: number; hauteur: number; texte: string };
const lignes: Ligne[] = [];
type Prototype = { _fragment: (this: { page: { height: number } }, texte: string, x: number, y: number, o: unknown) => unknown };
const vus = new Set<Prototype>();
for (const classe of [pdfkitModule, createRequire(import.meta.url)("pdfkit")] as unknown as { prototype: Prototype }[]) {
  if (vus.has(classe.prototype)) continue;
  vus.add(classe.prototype);
  const origine = classe.prototype._fragment;
  classe.prototype._fragment = function (texte, x, y, o) {
    lignes.push({ page: this.page, y, hauteur: this.page.height, texte: String(texte) });
    return origine.call(this, texte, x, y, o);
  };
}

const { buildFichePdf } = await import("@/lib/admin/exports/pdf");
const { exportListFilename, exportFicheFilename } = await import("@/lib/admin/exports/http");
const { engineLabel } = await import("@/lib/admin/exports/labels");
const { luxembourgToday } = await import("@/lib/admin/sales-summary");
const { jourLuxDans } = await import("@/lib/admin/pending-counts");

let ok = 0;
let ko = 0;
async function test(nom: string, fn: () => Promise<void> | void) {
  try {
    await fn();
    ok++;
    console.log(`PASS ${nom}`);
  } catch (e) {
    ko++;
    console.log(`FAIL ${nom}\n     ${(e as Error).message.split("\n").slice(0, 4).join("\n     ")}`);
  }
}

const fiche = (texte: string) => buildFichePdf({ documentTitle: "Fiche d'essai", reference: "ESSAI-1", kpis: [], sections: [{ kind: "freetext", heading: "Message", text: texte }] });

// 31 decembre 2026, 23 h 30 en temps universel : 1er janvier 2027 a Luxembourg.
mock.timers.enable({ apis: ["Date"], now: Date.UTC(2026, 11, 31, 23, 30) });
await test("I207 : la fiche PDF porte le jour de Luxembourg", async () => {
  lignes.length = 0;
  await fiche("Bonjour");
  const tout = lignes.map((l) => l.texte).join(" ");
  assert.ok(tout.includes("01/01/2027"), "jour de Luxembourg absent");
  assert.ok(!tout.includes("31/12/2026"), "jour du serveur imprime");
});
await test("I207 : les noms de fichiers portent le jour de Luxembourg", () => {
  assert.equal(exportListFilename("essai"), "mapa-essai-2027-01-01.xlsx");
  assert.equal(exportFicheFilename("essai", "abcdefgh-1"), "mapa-essai-abcdefgh-2027-01-01.pdf");
});
await test("I207 : ventes et pastilles gardent le jour de Luxembourg", () => {
  assert.equal(luxembourgToday(), "2027-01-01");
  assert.equal(jourLuxDans(7), "2027-01-08");
});
mock.timers.reset();

const mots = Array.from({ length: 2600 }, (_, i) => `mot${i}`);
const verifier = async (texte: string, attendus: string[]) => {
  lignes.length = 0;
  await fiche(texte);
  const corps = lignes.filter((l) => attendus.some((m) => l.texte.includes(m)));
  const pages = [...new Set(lignes.map((l) => l.page))];
  assert.ok(new Set(corps.map((l) => l.page)).size >= 2, "l'essai doit tenir sur plusieurs pages");
  const basses = corps.filter((l) => l.y + 9.5 > l.hauteur - 66);
  assert.equal(basses.length, 0, `${basses.length} ligne(s) sur le pied de page`);
  const sansBandeau = pages.slice(1).filter((p) => !lignes.some((l) => l.page === p && l.texte.includes("(suite)")));
  assert.equal(sansBandeau.length, 0, `${sansBandeau.length} page(s) sans bandeau`);
  return corps.map((l) => l.texte).join(" ");
};
await test("I208 : un long texte passe d'une page a l'autre sans toucher le pied de page, aucun mot perdu", async () => {
  const lu = (await verifier(mots.join(" "), ["mot"])).split(/\s+/).filter(Boolean);
  assert.deepEqual(lu, mots);
});
await test("I208 : meme chose avec beaucoup de lignes courtes", async () => {
  const courtes = mots.slice(0, 200);
  const lu = (await verifier(courtes.join("\n"), ["mot"])).split(/\s+/).filter(Boolean);
  assert.deepEqual(lu, courtes);
});
await test("I208 : un mot sans espace, plus long qu'une page, ne bloque pas la fiche", async () => {
  const lu = (await verifier("x".repeat(9000), ["xxx"])).replace(/[^x]/g, "");
  assert.equal(lu.length, 9000);
});
await test("I209 : « manual_admin » a un libelle", () => {
  assert.equal(engineLabel("manual_admin"), "Saisie à la main");
});

console.log(`\n${ok} reussi(s), ${ko} echec(s)`);
process.exit(ko ? 1 : 0);
