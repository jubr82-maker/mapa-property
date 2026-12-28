// Audit du 28 dec. 2026, lot 2, I166 et I191 : l'export des registres pour
// l'AED est complet ou il est refuse ; son nom porte le jour de Luxembourg.
// Fausse base en memoire, donnees inventees, aucun reseau.
// Lancement :
//   node --import ./scripts/test-helpers/no-network.mjs --import tsx scripts/test-audit-2-export.mts
import "./test-helpers/fake-next";
import { strict as assert } from "node:assert";
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { installFakeSupabase } from "./test-helpers/fake-supabase";
import { installerPanneLecture } from "./test-helpers/panne-lecture";

let ok = 0;
let ko = 0;
const test = async (nom: string, fn: () => void | Promise<void>) => {
  panne.tables.clear();
  try {
    await fn();
    ok++;
    console.log(`PASS ${nom}`);
  } catch (e) {
    ko++;
    console.log(`FAIL ${nom}\n  ${e instanceof Error ? e.message.slice(0, 500) : e}`);
  }
};

process.env.FIELD_ENCRYPTION_KEY = randomBytes(32).toString("base64");
const db = installFakeSupabase({});
const panne = installerPanneLecture();
// Comme la vraie base : 1 000 lignes au plus par lecture.
const suite = globalThis.fetch;
globalThis.fetch = ((i: RequestInfo | URL, o?: RequestInit) => {
  const u = new URL(String(i instanceof Request ? i.url : i));
  if ((o?.method ?? "GET") === "GET" && (!u.searchParams.has("limit") || Number(u.searchParams.get("limit")) > 1000)) u.searchParams.set("limit", "1000");
  return suite(u, o);
}) as typeof fetch;

const { chargerDonneesExport, nomFichierExport, FEUILLES } = await import("../lib/conformite/export-aed");
const { dateCourte } = await import("../lib/conformite/documents/generer");
const { supabaseService } = await import("../lib/supabase-service");
const svc = supabaseService();

const TABLES = ["kyc_dossiers", "kyc_filtrages", "kyc_beneficiaires", "registre_formations", "registre_controles_internes", "registre_demandes_autorites", "registre_incidents_donnees", "registre_veille", "registre_reprise_dossiers"];
const semer = () => {
  for (const t of TABLES) db.tables[t] = [{ id: `${t}-1`, reference: "KYC-2026-0001", niveau_risque: "faible" }];
};

await test("I166 : plus de 1 000 filtrages, tous dans le fichier, chacun une seule fois", async () => {
  semer();
  // Meme horodatage pour toutes : sans second tri, une page peut repeter ou sauter des lignes.
  db.tables.kyc_filtrages = Array.from({ length: 2503 }, (_, i) => ({ id: `f${String(i).padStart(5, "0")}`, fait_le: "2026-12-01T10:00:00Z", source: "sanctions_ue", meilleur_score: i }));
  const d = await chargerDonneesExport(svc);
  assert.equal(d?.filtrages.length, 2503);
  assert.equal(new Set(d?.filtrages.map((x) => x.meilleur_score)).size, 2503);
});

await test("I166 : une lecture en panne, aucun fichier (jamais un onglet vide)", async () => {
  for (const t of TABLES) {
    semer();
    panne.tables.clear();
    panne.tables.add(t);
    assert.equal(await chargerDonneesExport(svc), null, t);
  }
  panne.tables.clear();
  semer();
  assert.deepEqual(Object.keys((await chargerDonneesExport(svc)) ?? {}).sort(), FEUILLES.map((f) => f.cle).sort());
});

await test("I166 : la route repond 503 sans fichier et note le refus, l'ecran a un message", () => {
  const src = readFileSync("app/api/admin/conformite/export-aed/route.ts", "utf8");
  assert.ok(/if \(!donnees\) \{[\s\S]*?action: "refus"[\s\S]*?refus: "lecture"[\s\S]*?status: 503/.test(src));
  assert.ok(src.indexOf("if (!donnees)") > 0 && src.indexOf("if (!donnees)") < src.indexOf("construireClasseur({"));
  assert.ok(/REFUS_CONNUS = \[[^\]]*"lecture"/.test(readFileSync("app/admin/conformite/_components/ExportAed.tsx", "utf8")));
  for (const l of ["fr", "en", "de"]) {
    const m = JSON.parse(readFileSync(`messages/${l}.json`, "utf8")) as { admin_conformite: { export: { refus: Record<string, string> } } };
    assert.ok(m.admin_conformite.export.refus.lecture?.length > 10, l);
  }
});

await test("I191, I207 : jour de Luxembourg, pas celui de Londres", () => {
  const minuitPasse = new Date("2026-12-28T23:30:00Z");
  assert.equal(nomFichierExport(minuitPasse), "MAPA-Registres-AED-2026-12-29.xlsx");
  assert.equal(dateCourte(minuitPasse), "29/12/2026");
  assert.equal(dateCourte("2026-12-09"), "09/12/2026");
});

console.log(`\n${ok} PASS, ${ko} FAIL`);
process.exit(ko ? 1 : 0);
