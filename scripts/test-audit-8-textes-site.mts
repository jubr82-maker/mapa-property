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

// IA39 : polices, couleurs, changement d'onglet.
const { ContenuTabs } = await import("../components/admin/cms/ContenuTabs");
const jeton = (category: string, token_key: string, token_value: string) => ({ id: `${category}-${token_key}`, category, token_key, token_value, description: null, updated_at: "2026-12-01T10:00:00.000Z" });
const contenu = () => rendre(ContenuTabs, { initialContent: [ligne(1)], initialTokens: [jeton("font", "display", "Inter"), jeton("color", "gold", "#e0af6e")] });
const voisin = (n: Noeud, type: string): Noeud => {
  for (let x: Noeud | null = n; x; x = x.parent) {
    const pile = [...x.enfants];
    while (pile.length) {
      const e = pile.shift()!;
      if (typeof e === "string") continue;
      if (e.type === type && (type !== "button" || texteDe(e) === "Enregistrer")) return e;
      pile.push(...e.enfants);
    }
  }
  throw new Error(`${type} introuvable`);
};
await test("IA39 : police enregistree : le bouton se ferme et la valeur reste apres un aller-retour d'onglet", async () => {
  const r = contenu();
  r.agir(r.bouton("Polices"), "onClick");
  const liste = () => r.un((n) => n.type === "select" && n.props.value !== "" && n.enfants.length === 10, "liste des polices");
  r.taper(liste(), "Lora");
  r.agir(voisin(liste(), "button"), "onClick");
  await r.attendre();
  assert.equal(liste().props.value, "Lora");
  assert.equal(voisin(liste(), "button").props.disabled, true, "bouton encore actif");
  r.taper(zones(r)[0], "Brouillon");
  r.agir(r.bouton("Couleurs"), "onClick");
  r.agir(r.bouton("Polices"), "onClick");
  assert.equal(liste().props.value, "Lora");
  assert.equal(zones(r)[0].props.value, "Brouillon", "saisie d'un autre onglet perdue");
});
await test("IA39 : couleur mal ecrite : dite a l'ecran, rien ne part", async () => {
  const r = contenu();
  r.agir(r.bouton("Couleurs"), "onClick");
  const champ = () => r.un((n) => n.type === "input" && n.props.type === "text", "champ couleur");
  envois.length = 0;
  r.taper(champ(), "or clair");
  r.agir(voisin(champ(), "button"), "onClick");
  await r.attendre();
  assert.equal(envois.length, 0);
  assert.equal(r.tous((n) => n.props.role === "alert").length, 1);
  r.taper(champ(), "#112233");
  r.agir(voisin(champ(), "button"), "onClick");
  await r.attendre();
  assert.equal(envois[0]?.token_value, "#112233");
});

console.log(`\n${ok} PASS, ${ko} FAIL`);
process.exit(ko ? 1 : 0);
