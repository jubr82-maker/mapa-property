// Audit du 28 dec. 2026, lot 2 : documents remis au client.
//  I199 : un nom avec c caron, l barre, o double accent, s cedille... ne sort
//         plus jamais avec un « ? » dans le PDF que le client signe ;
//  I200 : la liste des pieces est numerotee sans trou, sans renvoi a une
//         partie qui n'existe pas.
// Sans reseau, personnes inventees.
// Lancement : node --import ./scripts/test-helpers/no-network.mjs --import tsx scripts/test-audit-2-documents.mts
import { strict as assert } from "node:assert";
import { PDFDocument, PDFTextField } from "pdf-lib";
import { TEXTES } from "../lib/conformite/documents/generer";
import type { Document } from "../lib/conformite/documents/modele";
import { rendrePdf } from "../lib/conformite/documents/pdf";
import { listePieces } from "../lib/conformite/documents/pieces";
import { questionnairePersonne } from "../lib/conformite/documents/questionnaires";

let ok = 0;
let ko = 0;
const test = async (name: string, fn: () => Promise<void> | void) => {
  try {
    await fn();
    ok++;
    console.log(`OK   ${name}`);
  } catch (e) {
    ko++;
    console.log(`FAIL ${name}\n     ${e instanceof Error ? e.message : String(e)}`);
  }
};

async function nomDansLePdf(nom: string): Promise<string | undefined> {
  const q = questionnairePersonne(TEXTES.fr, { langue: "fr", referenceAffaire: null, role: "vendeur", identite: { nom }, bien: {} });
  const champ = (await PDFDocument.load(await rendrePdf(q))).getForm().getField("nom_naissance");
  assert.ok(champ instanceof PDFTextField);
  return champ.getText();
}

await test("I199 : lettres d'Europe centrale, de Turquie et des Balkans : la lettre de base, jamais « ? »", async () => {
  const cas: [string, string][] = [
    ["Kovačić", "Kovacic"],
    ["Wałęsowski-Żółć", "Walesowski-Zólc"],
    ["Kőrösi Győző", "Korösi Gyozo"],
    ["Şahinoğlu Işık", "Sahinoglu Isik"],
    ["Đorđević", "Dordevic"],
    ["Țurcanu Ștefănescu", "Turcanu Stefanescu"],
  ];
  for (const [nom, attendu] of cas) assert.equal(await nomDansLePdf(nom), attendu);
});

await test("I199 : lettre et accent envoyes separes (saisie Mac) : le nom reste entier", async () => {
  assert.equal(await nomDansLePdf("Müller Š".normalize("NFD")), "Müller Š");
});

await test("I199 : les lettres deja connues de la police ne changent pas", async () => {
  assert.equal(await nomDansLePdf("Müller-Šimek Ñandú Œuvré Žák Størmer"), "Müller-Šimek Ñandú Œuvré Žák Størmer");
});

const SITUATIONS = (["vendeur", "acquereur", "bailleur", "locataire", "mandataire"] as const).flatMap((role) =>
  (["personne_physique", "societe"] as const).map((typeClient) => ({ role, typeClient, avecPret: null, mandataire: true, typeAffaire: "location_10000_plus" as const })),
);
const sections = (d: Document) => d.blocs.flatMap((b) => (b.t === "section" ? [b.texte] : []));

await test("I200 : numeros 1, 2, 3... sans trou, pour chaque role et chaque langue", () => {
  for (const langue of ["fr", "en", "de"] as const)
    for (const s of SITUATIONS) {
      const titres = sections(listePieces(TEXTES[langue], { ...s, langue }));
      assert.deepEqual(titres.map((t) => /^(\d+)\. \D/.exec(t)?.[1]), titres.map((_, i) => String(i + 1)), `${langue} ${s.role} ${s.typeClient} : ${titres.join(" | ")}`);
    }
});

await test("I200 : un renvoi a une partie designe la bonne partie", () => {
  const MOT = { fr: /partie (\d+)/g, en: /part (\d+)/g, de: /Teil (\d+)/g };
  const CERTIFIE = { fr: /certifions votre pièce/, en: /certify your identity/, de: /Ausweis beglaubigen/ };
  for (const langue of ["fr", "en", "de"] as const)
    for (const s of SITUATIONS) {
      const d = listePieces(TEXTES[langue], { ...s, langue });
      const titres = sections(d);
      const identite = d.blocs.flatMap((b) => (b.t === "tableau" ? b.lignes : []))[0];
      const renvois = [...String(identite[2]).matchAll(MOT[langue])].map((m) => Number(m[1]));
      assert.equal(renvois.length, 1, String(identite[2]));
      assert.ok(CERTIFIE[langue].test(titres[renvois[0] - 1] ?? ""), `${langue} ${s.role} : partie ${renvois[0]} = ${titres[renvois[0] - 1]}`);
      assert.ok(!JSON.stringify(d).includes("{certification}"), "repere non remplace");
    }
});

console.log(`\n${ok} OK, ${ko} echec(s)`);
process.exit(ko ? 1 : 0);
