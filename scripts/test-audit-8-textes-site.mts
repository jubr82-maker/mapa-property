// Audit du 28 dec. 2026, lot 8, defaut IA28 : dans « Contenu », un texte
// modifie n'etait jamais enregistre. Le bouton renvoyait l'ancien texte, sans
// erreur a l'ecran. Le composant est execute pour de vrai (mini-rendu).
// Aucun reseau : l'envoi est une doublure.
// Lancement :
//   node --import ./scripts/test-helpers/no-network.mjs --import tsx scripts/test-audit-8-textes-site.mts
import "./test-helpers/fake-next";
import { strict as assert } from "node:assert";
import { rendre, texteDe, type MiniRendu, type Noeud } from "./test-helpers/mini-rendu";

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

const envois: Record<string, unknown>[] = [];
let statut = 200;
globalThis.fetch = (async (_u: string, init: RequestInit) => {
  envois.push(JSON.parse(String(init.body)));
  return new Response(statut === 200 ? "{}" : JSON.stringify({ error: "Refus de test." }), { status: statut });
}) as unknown as typeof fetch;

const { ContentTab } = await import("../components/admin/cms/ContentTab");
const ligne = (n: number) => ({ id: `ligne-${n}`, key: `home.hero.texte${n}`, locale: "fr", content: `Ancien texte ${n}`, section: "home", updated_at: "2026-12-01T10:00:00.000Z" });
const zones = (r: MiniRendu) => r.tous((n) => n.type === "textarea");
const boutons = (r: MiniRendu): Noeud[] => r.tous((n) => n.type === "button" && texteDe(n) === "Enregistrer");

await test("texte modifie puis enregistre : le nouveau texte part, le bouton se ferme", async () => {
  envois.length = 0;
  const r = rendre(ContentTab, { initial: [ligne(1), ligne(2)] });
  r.taper(zones(r)[1], "Nouveau texte 2");
  r.agir(boutons(r)[1], "onClick");
  await r.attendre();
  assert.equal(envois.length, 1);
  assert.equal(envois[0].content, "Nouveau texte 2");
  assert.equal(envois[0].key, "home.hero.texte2");
  assert.equal(zones(r)[1].props.value, "Nouveau texte 2");
  assert.equal(boutons(r)[1].props.disabled, true, "le bouton reste actif");
});
await test("deux enregistrements de suite : chacun envoie le texte du moment", async () => {
  envois.length = 0;
  const r = rendre(ContentTab, { initial: [ligne(1)] });
  for (const v of ["Version A", "Version B"]) {
    r.taper(zones(r)[0], v);
    r.agir(boutons(r)[0], "onClick");
    await r.attendre();
  }
  assert.deepEqual(envois.map((e) => e.content), ["Version A", "Version B"]);
});
await test("refus du serveur : la saisie reste, le motif est affiche et le bouton reste actif", async () => {
  statut = 400;
  const r = rendre(ContentTab, { initial: [ligne(1)] });
  r.taper(zones(r)[0], "Texte refusé");
  r.agir(boutons(r)[0], "onClick");
  await r.attendre();
  statut = 200;
  assert.equal(zones(r)[0].props.value, "Texte refusé");
  assert.match(texteDe(r.racine), /Refus de test\./);
  assert.equal(boutons(r)[0].props.disabled, false);
});
await test("taper dans un texte ne recree pas la cellule (le curseur reste dans le champ)", () => {
  const r = rendre(ContentTab, { initial: [ligne(1)] });
  r.taper(zones(r)[0], "a");
  r.taper(zones(r)[0], "ab");
  assert.deepEqual(r.recrees, []);
  assert.equal(zones(r)[0].props.value, "ab");
});

console.log(`\n${ok} PASS, ${ko} FAIL`);
process.exit(ko ? 1 : 0);
