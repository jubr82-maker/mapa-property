// Audit du 28 dec. 2026, lot 7 : fourchette publiee d'une recherche (I115) et
// petites pannes jamais avalees (J47, I92, I105, I108, I123, I125, I126).
// Fausse base en memoire, aucun reseau, aucun fichier de cles.
// Lancement : node --import ./scripts/test-helpers/no-network.mjs --import tsx scripts/test-audit-7-robustesse.mts
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import "./test-helpers/fake-next";
import { installFakeSupabase } from "./test-helpers/fake-supabase";
import { installerPanneLecture } from "./test-helpers/panne-lecture";

const lire = (p: string) => readFileSync(join(import.meta.dirname, "..", p), "utf8");
let ok = 0;
let ko = 0;
const test = async (nom: string, fn: () => void | Promise<void>) => {
  try {
    await fn();
    ok++;
    console.log(`PASS ${nom}`);
  } catch (e) {
    ko++;
    console.log(`FAIL ${nom}\n  ${e instanceof Error ? e.message.slice(0, 500) : e}`);
  }
};
installFakeSupabase({ properties: [{ id: "bien-archive", slug: "maison-archivee", apimo_id: null, archived_at: "2026-12-01" }] });
const panne = installerPanneLecture();
const ecouter = async <T,>(fn: () => Promise<T>): Promise<[T, number]> => {
  const avant = console.error;
  let n = 0;
  console.error = () => void n++;
  try {
    return [await fn(), n];
  } finally {
    console.error = avant;
  }
};

const { publicBudgetRange } = await import("../lib/searches/search");
await test("I115 : la fourchette publiee ne laisse pas deviner le budget (10 % d'ecart au moins)", () => {
  for (const [tx, debut, fin, pas] of [["sale", 100_000, 10_000_000, 1_000], ["rent", 500, 20_000, 10]] as const) {
    const budgets = new Map<string, [number, number]>();
    for (let b = debut; b <= fin; b += pas) {
      const r = publicBudgetRange(b, tx)!;
      assert.ok(r.min > 0 && r.min < b && b < r.max, `${tx} ${b} : ${r.min} a ${r.max}`);
      const cle = `${r.min}-${r.max}`;
      const v = budgets.get(cle);
      budgets.set(cle, v ? [v[0], b] : [b, b]);
    }
    // Premiere et derniere fourchettes coupees par les limites de l'essai.
    const liste = [...budgets.entries()].slice(1, -1);
    assert.ok(liste.length > 5);
    for (const [cle, [a, b]] of liste) assert.ok((b + pas - a) / a >= 0.1, `${tx} ${cle} : budget entre ${a} et ${b}`);
  }
  assert.equal(publicBudgetRange(null, "sale"), null);
  assert.equal(publicBudgetRange(0, "rent"), null);
});
await test("I115 : la fourchette reste utile (large d'un tiers du budget au plus)", () => {
  for (const b of [250_000, 449_000, 550_000, 1_000_000, 1_850_000, 4_200_000]) {
    const r = publicBudgetRange(b, "sale")!;
    assert.ok((r.max - r.min) / b <= 0.34, `${b} : ${r.min} a ${r.max}`);
  }
});
await test("J47 : base en panne, la page de desinscription ne dit pas « lien invalide »", () => {
  const s = lire("app/[locale]/preferences-email/[token]/page.tsx");
  assert.match(s, /if \(error\) return "panne"/);
  assert.match(s, /catch[^{]*\{\s*return "panne"/);
  assert.match(s, /prefs === "panne"/);
});
await test("I92 : panne passagere, l'echec n'est pas garde et laisse une trace", async () => {
  const { getArchivedPropertyKeys, invalidateArchivedPropertyKeys } = await import("../lib/archived-properties");
  invalidateArchivedPropertyKeys();
  panne.tables = new Set(["properties"]);
  const [vide, traces] = await ecouter(getArchivedPropertyKeys);
  panne.tables = new Set();
  assert.equal(vide.size, 0);
  assert.ok(traces > 0, "aucune trace");
  assert.ok((await getArchivedPropertyKeys()).has("maison-archivee"), "echec garde en memoire");
});
await test("I105 : articles illisibles dans la liste des pages de la FAQ, une trace", async () => {
  const { faqPageOptions } = await import("../lib/faq/admin-options");
  const { supabaseService } = await import("../lib/supabase-service");
  panne.tables = new Set(["blog_posts"]);
  const [options, traces] = await ecouter(() => faqPageOptions(supabaseService() as never));
  panne.tables = new Set();
  assert.ok(options.length > 5 && traces > 0, `${options.length} options, ${traces} trace`);
});
await test("I108 : nombre saisi avec des espaces", async () => {
  const { parseDecimalInput } = await import("../lib/format/numbers");
  for (const s of ["1 234,5", "1\u00a0234,5", "1\u202f234.5", " 1234,5 "]) assert.equal(parseDecimalInput(s), 1234.5, s);
  for (const s of ["", "  ", "abc", "1,2,3"]) assert.equal(parseDecimalInput(s), null, s);
});
await test("I97 : chaque commune officielle a sa carte, jamais tout le pays", async () => {
  const { resolveGeo } = await import("../lib/communes-lu-centroids");
  const { LU_COMMUNES } = await import("../lib/geo/lu-localities");
  assert.ok(LU_COMMUNES.length >= 100, `${LU_COMMUNES.length} communes`);
  const sans = LU_COMMUNES.filter((c) => resolveGeo(c.name, "LU")?.level !== "commune").map((c) => c.name);
  assert.deepEqual(sans, []);
  // Une ville etrangere ne devient jamais un lieu du Luxembourg.
  assert.equal(resolveGeo("Metz", "FR")?.level, "country");
  assert.equal(resolveGeo("Lieu inconnu", "LU")?.level, "country");
});
await test("I188 : espace vendeur, base en panne : la page ne dit jamais « lien invalide »", () => {
  const s = lire("app/[locale]/espace-vendeur/[jeton]/page.tsx");
  assert.ok(!/catch\(\(\) => \(\{ etat: "invalide"/.test(s), "erreur prise pour un lien invalide");
  assert.match(s, /panne: "lecture_indisponible"/);
  for (const l of ["fr", "en", "de"]) assert.ok(JSON.parse(lire(`messages/${l}.json`)).espace_vendeur.lecture_indisponible, l);
});
await test("B14 : un e-mail ou un numero tape dans le champ Ville n'entre jamais dans l'adresse", async () => {
  const { mettreVille } = await import("../lib/ui/ville-adresse");
  const adresse = (saisie: string) => {
    const sp = new URLSearchParams();
    const garde = mettreVille(sp, saisie);
    return [sp.toString(), garde];
  };
  for (const s of ["client.exemple@domaine-test.lu", "000 000 001", "Client Exemple 00.00.00", "+352 000 000"]) assert.deepEqual(adresse(s), ["q=%3F", undefined], s);
  for (const s of ["Esch-sur-Alzette", "Belair, Merl", "L-3450 Dudelange", "Paris 16"]) assert.deepEqual(adresse(` ${s} `), [new URLSearchParams({ city: s }).toString(), s]);
  assert.deepEqual(adresse("  "), ["", undefined]);
  for (const f of ["components/home/SearchBar.tsx", "components/property/FilterBar.tsx"]) {
    assert.match(lire(f), /mettreVille\(/, f);
    assert.ok(!/set\("city"/.test(lire(f)), f);
  }
});
await test("I129 : une traduction vide laisse la place au francais", async () => {
  const { pickLang } = await import("../lib/types");
  const r = { title_fr: "Maison", title_en: "", title_de: "  ", note_fr: null, note_en: null, note_de: null };
  assert.equal(pickLang(r, "title", "en"), "Maison");
  assert.equal(pickLang(r, "title", "de"), "Maison");
  assert.equal(pickLang(r, "note", "de"), "");
});
await test("I123 : code de caractere impossible, la page ne tombe pas", async () => {
  const { decodeEntities } = await import("../lib/meta-text");
  assert.equal(decodeEntities("a&#99999999;b&#xFFFFFFF;c"), "a b c");
  assert.equal(decodeEntities("&#233;&#xE9;&eacute;"), "ééé");
});
await test("I125 : favoris, stockage refuse par le navigateur sans erreur", () => {
  assert.match(lire("lib/use-favorites.ts"), /try \{\s*window\.localStorage\.setItem/);
});
await test("I126 : image transparente, fond blanc et jamais noir", async () => {
  const gestes: string[] = [];
  const ctx = { fillStyle: "", fillRect: () => gestes.push(`fond ${ctx.fillStyle}`), drawImage: () => gestes.push("image") };
  Object.assign(globalThis, {
    createImageBitmap: async () => ({ width: 10, height: 10, close: () => {} }),
    document: { createElement: () => ({ getContext: () => ctx, toBlob: (f: (b: Blob) => void) => f(new Blob(["x"])) }) },
  });
  const { compressImageFile } = await import("../lib/image-compress");
  await compressImageFile(new File(["xxxxxxxxxxxx"], "logo.png", { type: "image/png" }));
  Reflect.deleteProperty(globalThis, "document");
  assert.deepEqual(gestes, ["fond white", "image"]);
});

console.log(`\n${ok} PASS, ${ko} FAIL`);
process.exit(ko ? 1 : 0);
