// Biens qui correspondent a une recherche (13 dec. 2026) : lieu d'abord,
// 8 km au plus, localite rattachee a sa commune, bien non situe exclu et
// compte, case « autre pays » cochee par defaut. Sans reseau ni base :
// biens inventes.
// Lancement : node --import tsx scripts/test-biens-proximite.mts
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import "./test-helpers/fake-next";

const root = join(import.meta.dirname, "..");
const read = (p: string) => readFileSync(join(root, p), "utf8");
let pass = 0;
let fail = 0;
const test = async (name: string, fn: () => void | Promise<void>) => {
  try {
    await fn();
    pass++;
    console.log(`PASS ${name}`);
  } catch (e) {
    fail++;
    console.log(`FAIL ${name}\n  ${e instanceof Error ? e.message : e}`);
  }
};

const P = await import("../lib/crm/biens-proximite");
const C = await import("../lib/crm/contacts");
const O = await import("../lib/crm/contacts-outils");
type Bien = import("../lib/crm/contacts-outils").BienCandidat;

let n = 0;
const bien = (o: Partial<Bien>): Bien => {
  n++;
  return { id: `b${n}`, reference: `B-2026-${String(900 + n).padStart(4, "0")}`, titre: `Bien exemple ${n}`, commune: null, ville: null, prix: 900000, chambres: 3, type_slug: "maison-individuelle", transaction: "sale", pays: "LU", ...o };
};
const contact = (communes: string[]) =>
  ({ projet: "achat", types_bien: ["maison"], communes, chambres_min: 3, budget_min: 800000, budget_max: 1000000 }) as unknown as import("../lib/crm/contacts").ContactLu;

const HAGEN = bien({ ville: "Hagen", commune: "Steinfort" });
const KLEIN = bien({ ville: "Kleinbettingen", commune: null });
const GRASS = bien({ ville: "Grass", commune: null });
const DUBAI = bien({ ville: "Dubaï", commune: null, pays: "AE" });
const MAMER = bien({ ville: "Mamer", commune: "Mamer" });
const ESCH = bien({ ville: "Esch-sur-Alzette", commune: "Esch-sur-Alzette" });
const INCONNU = bien({ ville: "Lieu Inexistant", commune: null, pays: null });
const ARLON = bien({ ville: "Arlon", commune: null, pays: "BE" });
const TOUS = [HAGEN, KLEIN, GRASS, DUBAI, MAMER, ESCH, INCONNU, ARLON];

const refs = (l: { biens: { reference: string | null }[] }) => l.biens.map((b) => b.reference);
const steinfort = P.lieuCherche("Steinfort");
const { haversineKm } = await import("../lib/geo/luxembourg-communes");
const pm = P.situerBien(MAMER).point!;
const distanceMamer = haversineKm(steinfort.point!.lat, steinfort.point!.lng, pm.lat, pm.lng);

await test("rayon : une seule constante, 8 km", () => {
  assert.equal(P.RAYON_RECHERCHE_KM, 8);
  const src = read("lib/crm/biens-proximite.ts");
  assert.equal((src.match(/\b8\b/g) ?? []).length, 1, "le chiffre 8 n'apparait qu'une fois");
});
await test("recherche Steinfort : Hagen, Kleinbettingen et Grass proposes (localites de la commune)", () => {
  const r = C.biensCorrespondants(contact(["Steinfort"]), TOUS, { memePays: true, max: 20 });
  for (const b of [HAGEN, KLEIN, GRASS]) assert.ok(refs(r).includes(b.reference), `${b.ville} absent`);
  const hagen = r.biens.find((b) => b.reference === HAGEN.reference)!;
  assert.ok(hagen.distance_km !== null && hagen.distance_km < 8, String(hagen.distance_km));
  console.log(`     distance Steinfort -> Hagen : ${hagen.distance_km} km`);
});
await test("recherche Steinfort : bien a Dubai exclu (et pas seulement moins bien note)", () => {
  for (const memePays of [true, false]) {
    const r = C.biensCorrespondants(contact(["Steinfort"]), TOUS, { memePays, max: 20 });
    assert.ok(!refs(r).includes(DUBAI.reference), `memePays=${memePays}`);
  }
});
await test(`recherche Steinfort : bien a Mamer selon la distance calculee`, () => {
  console.log(`     distance Steinfort -> Mamer : ${distanceMamer.toFixed(1)} km`);
  const r = C.biensCorrespondants(contact(["Steinfort"]), TOUS, { memePays: true, max: 20 });
  assert.ok(distanceMamer > 8 && distanceMamer < 12, `Steinfort -> Mamer : ${distanceMamer.toFixed(1)} km`);
  assert.ok(!refs(r).includes(MAMER.reference), "Mamer, a plus de 8 km, est exclue");
  assert.ok(!refs(r).includes(ESCH.reference), "Esch-sur-Alzette est trop loin");
  // De part et d'autre de la limite : points inventes a 7,5 et 8,5 km au nord (1 degre = 111,2 km).
  const s = steinfort.point!;
  const a = (km: number) => P.verdictLieu([steinfort], { pays: "LU", commune: null, point: { lat: s.lat + km / 111.2, lng: s.lng } }, { memePays: true }).retenu;
  assert.deepEqual([a(7.5), a(8.5)], [true, false]);
});
await test("bien sans coordonnees : exclu et compte dans « biens non situes »", () => {
  const r = C.biensCorrespondants(contact(["Steinfort"]), TOUS, { memePays: false, max: 20 });
  assert.ok(!refs(r).includes(INCONNU.reference));
  assert.ok(r.non_situes >= 1, String(r.non_situes));
});
await test("case pays cochee : autre pays exclu ; decochee : il revient, toujours a 8 km au plus s'il est situe", () => {
  const coche = C.biensCorrespondants(contact([]), TOUS, { memePays: true, max: 20 });
  assert.ok(!refs(coche).includes(DUBAI.reference) && !refs(coche).includes(ARLON.reference));
  const decoche = C.biensCorrespondants(contact([]), TOUS, { memePays: false, max: 20 });
  assert.ok(refs(decoche).includes(DUBAI.reference), "sans lieu cherche : Dubai revient");
  // Recherche Steinfort, case decochee : Dubai situe (ville connue) mais a 5 000 km : exclu.
  assert.ok(P.situerBien(DUBAI).point, "Dubai situe");
  const loin = C.biensCorrespondants(contact(["Steinfort"]), TOUS, { memePays: false, max: 20 });
  assert.ok(!refs(loin).includes(DUBAI.reference));
  // Bien d'un autre pays tout pres (point invente a 3 km de Steinfort) : revient case decochee seulement.
  const s = steinfort.point!;
  const pres = { pays: "BE", commune: null, point: { lat: s.lat + 0.027, lng: s.lng } };
  assert.equal(P.verdictLieu([steinfort], pres, { memePays: true }).retenu, false);
  const v = P.verdictLieu([steinfort], pres, { memePays: false });
  assert.ok(v.retenu && v.distance_km !== null && v.distance_km <= 8, JSON.stringify(v));
});
await test("fiche : deux listes calculees (case cochee par defaut et decochee)", () => {
  const r = C.biensProposes(contact(["Steinfort"]), TOUS);
  assert.ok(Array.isArray(r.memePays.biens) && Array.isArray(r.tousPays.biens));
  const ui = read("app/admin/contacts/_components/ChoixPays.tsx");
  assert.ok(/useState\(true\)/.test(ui), "cochee par defaut");
});
await test("score sur 100 : type, budget, chambres seulement (le lieu filtre avant)", () => {
  const crit = { projet: "achat" as const, types_bien: ["maison"], communes: ["Steinfort"], chambres_min: 3, budget_min: 800000, budget_max: 1000000 };
  assert.equal(O.scoreBien(crit, { ...ESCH })?.score, 100, "Esch n'est plus penalise dans le score : il est exclu par le lieu");
  assert.equal(O.scoreBien({ ...crit, types_bien: [], chambres_min: null, budget_min: null, budget_max: null }, ESCH)?.score, 100);
});

console.log(`\n${pass} PASS, ${fail} FAIL`);
if (fail) process.exit(1);
