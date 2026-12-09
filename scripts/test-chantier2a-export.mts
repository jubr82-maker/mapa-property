// Chantier 2A (dec. 2026) : export AED (un onglet par registre, identifiant
// cache dans les proprietes, alertes pour les deux responsables seulement,
// triple verification et journal dans la route). Sans reseau.
// Lancement : node --import tsx scripts/test-chantier2a-export.mts
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import JSZip from "jszip";
import { evaluerTripleAcces } from "../lib/conformite/acces";
import { construireClasseur, FEUILLES, nomFichierExport } from "../lib/conformite/export-aed";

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

const ID = "0f1e2d3c-4b5a-4968-8776-655443322110";
const donnees = {
  beneficiaires: [{ pourcentage: 60, type_controle: "capital", identite_verifiee: true, conforme_rbe: true, rbe_extrait_depose: true, rbe_date: "2026-11-02", societe: { reference: "C-2026-0009" }, personne: { reference: "C-2026-0010" } }],
  vigilance: [{ reference: "KYC-2026-0001", niveau_risque: "eleve", vr_origine_patrimoine: true, vr_accord_gerant: true, vr_accord_gerant_le: "2026-12-02", crm_parties: { crm_affaires: { reference: "A-2026-0007" } } }],
  dossiers: [{ reference: "KYC-2026-0001", fin_relation: "2026-12-20", fin_conservation: "2031-12-20", cree_le: "2026-12-01T09:00:00Z", niveau_risque: "eleve", justification_risque: "Fonction publique declaree", decision: "sous_conditions", valide_par: "responsable", valide_le: "2026-12-02T09:00:00Z", prochaine_revue: "2027-06-02", crm_parties: { role: "acquereur", crm_affaires: { reference: "A-2026-0007" }, crm_contacts: { reference: "C-2026-0001" } } }],
  filtrages: [{ fait_le: "2026-12-01T10:00:00Z", source: "sanctions_ue", version_liste: "2026-11-30T12:00:00", resultat: "aucune_correspondance", meilleur_score: 0.41, preuve_chemin: null, kyc_dossiers: { reference: "KYC-2026-0001" }, crm_contacts: { reference: "C-2026-0001" } }],
  alertes: [{ reference: "AL-2026-001" }],
  formations: [{ date_formation: "2026-10-01", personne: "Equipe", type_formation: "initiale", theme: "Obligations de vigilance", duree_heures: 3, formateur: null, attestation_chemin: "x" }],
  veille: [{ date_veille: "2026-11-15", source: "Journal officiel", texte_reference: "Texte fictif", resume: "f1:secret", faite_le: null }],
};

const ouvrir = async (b: Buffer) => {
  const zip = await JSZip.loadAsync(b);
  const wbXml = await zip.file("xl/workbook.xml")!.async("string");
  const noms = [...wbXml.matchAll(/<sheet [^>]*name="([^"]+)"/g)].map((m) => m[1].replace(/&apos;/g, "'"));
  const core = await zip.file("docProps/core.xml")!.async("string");
  const partages = (await zip.file("xl/sharedStrings.xml")?.async("string")) ?? "";
  const feuilles = await Promise.all(Object.keys(zip.files).filter((n) => /^xl\/worksheets\/sheet\d+\.xml$/.test(n)).map((n) => zip.file(n)!.async("string")));
  return { noms, core, partages, feuilles: feuilles.join("\n") };
};

await test("les dix onglets du fichier 09, dans l'ordre, sans registre des alertes", async () => {
  const f = await ouvrir(await construireClasseur({ donnees, exportId: ID, date: new Date("2026-12-09T10:00:00Z") }));
  assert.deepEqual(f.noms, ["Dossiers", "Bénéficiaires effectifs", "Filtrage", "Vigilance renforcée", "Demandes des autorités", "Formations", "Contrôles internes", "Incidents données", "Reprise depuis 2024", "Veille réglementaire"]);
  assert.deepEqual(f.noms, FEUILLES.map((x) => x.nom));
  assert.ok(!f.partages.includes("AL-2026-001"));
  for (const s of ["C-2026-0010", "Plus de 25 % du capital", "Origine du patrimoine établie", "Fin de conservation (fin de relation + 5 ans)"]) assert.ok(f.partages.includes(s), s);
});

await test("identifiant unique dans les proprietes du fichier, jamais visible dans les onglets", async () => {
  const f = await ouvrir(await construireClasseur({ donnees, exportId: ID, date: new Date() }));
  assert.ok(f.core.includes(`export-${ID}`));
  assert.ok(!f.partages.includes(ID) && !f.feuilles.includes(ID));
  assert.ok(!/headerFooter|<oddHeader|<oddFooter/.test(f.feuilles), "aucun filigrane ni en-tete visible");
});

await test("references seulement, libelles des listes fermees, aucune valeur chiffree", async () => {
  const f = await ouvrir(await construireClasseur({ donnees, exportId: ID, date: new Date() }));
  for (const s of ["KYC-2026-0001", "A-2026-0007", "C-2026-0001", "Élevé", "Accepter sous conditions", "Aucune correspondance", "Sanctions de l'Union européenne", "2026-11-30T12:00:00", "Responsable du contrôle"]) {
    assert.ok(f.partages.includes(s.replace(/'/g, "&apos;")) || f.partages.includes(s), s);
  }
  assert.ok(!f.partages.includes("f1:"));
});

await test("nom du fichier date", () => {
  assert.equal(nomFichierExport(new Date("2026-12-09T10:00:00Z")), "MAPA-Registres-AED-2026-12-09.xlsx");
});

await test("triple verification : session, code recent, Passkey", () => {
  const t = 1_800_000_000;
  const maintenantMs = t * 1000;
  assert.deepEqual(evaluerTripleAcces({ adminAal2: false, amr: [], maintenantMs }), { ok: false, refus: "session" });
  assert.deepEqual(evaluerTripleAcces({ adminAal2: true, amr: [{ method: "passkey", timestamp: t }], maintenantMs }), { ok: false, refus: "code_absent" });
  assert.deepEqual(evaluerTripleAcces({ adminAal2: true, amr: [{ method: "totp", timestamp: t - 11 * 60 }, { method: "passkey", timestamp: t }], maintenantMs }), { ok: false, refus: "code_ancien" });
  assert.deepEqual(evaluerTripleAcces({ adminAal2: true, amr: [{ method: "totp", timestamp: t - 60 }, { method: "password", timestamp: t }], maintenantMs }), { ok: false, refus: "passkey_absente" });
  assert.deepEqual(evaluerTripleAcces({ adminAal2: true, amr: [{ method: "totp", timestamp: t - 60 }, { method: "passkey", timestamp: t - 3600 }], maintenantMs }), { ok: true });
});

await test("route : admin d'abord, puis triple verification, journal avant le fichier, POST seulement", () => {
  const src = readFileSync("app/api/admin/conformite/export-aed/route.ts", "utf8");
  assert.ok(!/export async function GET/.test(src));
  const corps = src.slice(src.indexOf("export async function POST"));
  const i = (s: string) => corps.indexOf(s);
  assert.ok(i("requireAdminRoute()") > 0 && i("requireAdminRoute()") < i("supabaseService()"));
  assert.ok(i("evaluerTripleAcces(") < i("chargerDonneesExport("));
  assert.ok(i('action: "refus"') > 0);
  assert.ok(i('action: "export"') < i("construireClasseur("));
  assert.ok(i("export_id: exportId") > 0);
  assert.ok(/if \(!trace\) return/.test(corps), "pas d'export sans trace");
});

await test("action de nouvelle saisie du code : admin verifie en premier", () => {
  const src = readFileSync("app/admin/conformite/actions.ts", "utf8");
  const corps = src.slice(src.indexOf("export async function reverifierCodeAction"));
  assert.ok(corps.indexOf("requireAdmin()") > 0 && corps.indexOf("requireAdmin()") < corps.indexOf("mfa."));
});

console.log(`\n${ok} OK, ${ko} echec(s)`);
process.exit(ko ? 1 : 0);
