// Reprise de l'audit (28 dec. 2026), liste des contacts : IA N3 (une demande
// recue apres minuit est rangee au jour de Luxembourg, comme elle s'affiche)
// et IA N4 (« Effacer » vide aussi les listes de choix et la recherche).
// Fonctions pures et lecture du code, aucun reseau.
//   node --import ./scripts/test-helpers/no-network.mjs --import tsx scripts/test-audit-r1-liste.mts
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { FILTRES_DEFAUT, passeFiltres, type FiltresListe, type LigneListe } from "../lib/crm/liste-filtres";

let ko = 0;
const test = (nom: string, fn: () => void) => {
  try {
    fn();
    console.log(`PASS ${nom}`);
  } catch (e) {
    ko++;
    console.log(`FAIL ${nom}\n  ${e instanceof Error ? e.message.slice(0, 400) : e}`);
  }
};
const ligne = (le: string | null) => ({ demande: le ? { le, origine: null, bien: null } : null, recherche: { communes: [] }, vend: {}, compatibles: [] }) as unknown as LigneListe;
const passe = (le: string | null, f: Partial<FiltresListe>) => passeFiltres(ligne(le), { ...FILTRES_DEFAUT, ...f });

test("IA N3 : 23 h 30 en temps universel est deja le lendemain a Luxembourg, hiver et ete", () => {
  for (const [le, veille, jour] of [["2026-12-10T23:30:00Z", "2026-12-10", "2026-12-11"], ["2026-07-10T22:30:00+00:00", "2026-07-10", "2026-07-11"]]) {
    assert.deepEqual([passe(le, { du: jour, au: jour }), passe(le, { du: veille, au: veille }), passe(le, { au: veille })], [true, false, false], le);
  }
  assert.equal(passe("2026-12-10T10:00:00Z", { du: "2026-12-10", au: "2026-12-10" }), true);
  // Date seule, date absente ou illisible.
  assert.equal(passe("2026-12-10", { du: "2026-12-10", au: "2026-12-10" }), true);
  for (const le of [null, "illisible"]) assert.deepEqual([passe(le, { du: "2026-12-10" }), passe(le, { au: "2026-12-10" }), passe(le, {})], [false, false, true], String(le));
});
test("IA N4 : le formulaire des filtres se refait quand les filtres de l'adresse changent", () => {
  const vue = readFileSync(join(import.meta.dirname, "..", "app/admin/contacts/_components/ListeContactsView.tsx"), "utf8");
  assert.match(vue, /<form key=\{versQuery\(filtresSansVue\(filtres\)\)\}[^>]*className="kl-filtres"/);
});

process.exit(ko ? 1 : 0);
