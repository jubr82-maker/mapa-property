// Contraste de CHAQUE element de l'admin 2027 (2 janv. 2027, regle de Julien :
// jamais de texte fonce ou gris sur fond sombre, jamais de texte clair sur
// fond clair). Les vraies pages sont rendues avec des donnees inventees, les
// vraies feuilles de style sont appliquees (Tailwind compile compris), puis
// chaque couple texte et fond est calcule : trois themes, ordinateur, petit
// ordinateur et telephone, et chaque etat (normal, souris posee, touche
// enfoncee, curseur, desactive, choisi, ouvert...). Seuil : 4,5 pour 1, et 3
// pour 1 a partir de 24 px. Une couleur impossible a calculer est un echec.
// Moteur : test-helpers/cascade.ts ; controle : test-helpers/controle-contraste.ts.
// Lancement : pnpm test:contraste-admin-2027
//   --liste=fichier : ecrit tous les couples ; --avant=fichier : compare avec
//   une ancienne liste, et ecrit le tableau dans --tableau=fichier.
import { strict as assert } from "node:assert";
import { spawn } from "node:child_process";
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { availableParallelism, tmpdir } from "node:os";
import { join } from "node:path";
import postcss from "postcss";
import tailwind from "@tailwindcss/postcss";
import { compteur } from "./test-helpers/compteur";
import "./test-helpers/fake-next";
import { rendreHtml } from "./test-helpers/rendu-navigateur";
import { etatsDuNavigateur } from "./test-helpers/etats-admin-2027";
import { Moteur, classes, elements, lireFeuilles, lireHtml, peindre, rapport, versHtml, type El } from "./test-helpers/cascade";
import { ECRANS, type Couple, type Entree, type Sortie } from "./test-helpers/controle-contraste";
import { THEMES } from "../lib/admin2027/themes";

const { test, fin } = compteur();
const racine = join(import.meta.dirname, "..");
const lire = (f: string) => readFileSync(join(racine, f), "utf8");
const option = (nom: string) => process.argv.find((a) => a.startsWith(`--${nom}=`))?.slice(nom.length + 3);
const dossier = mkdtempSync(join(tmpdir(), "contraste-2027-"));
process.on("exit", () => rmSync(dossier, { recursive: true, force: true }));
const SANS_RESEAU = ["--import", "./scripts/test-helpers/no-network.mjs", "--import", "tsx"];
const lancer = (args: string[]) => new Promise<void>((ok, ko) => {
  const p = spawn(process.execPath, args, { cwd: racine, env: process.env });
  let dit = "";
  for (const s of [p.stdout, p.stderr]) s.on("data", (d) => { dit = (dit + d).slice(-4000); });
  p.on("close", (code) => (code === 0 ? ok() : ko(new Error(dit))));
});

/* ---------- Les feuilles, dans l'ordre de app/admin/layout.tsx ---------- */
const compiler = async (f: string) => ({ nom: f, texte: (await postcss([tailwind({ base: racine, optimize: false }) as postcss.AcceptedPlugin]).process(lire(f), { from: join(racine, f) })).css });
const ordre = [...lire("app/admin/layout.tsx").matchAll(/^import "(\.\.?\/[\w-]+\.css)";/gm)].map((m) => join("app/admin", m[1]));
/** Feuilles propres a une rubrique (contacts, affaires, conformite...), chargees par ses pages. */
const feuillesDesRubriques = (d: string): string[] => readdirSync(join(racine, d), { withFileTypes: true }).flatMap((x) => (x.isDirectory() ? feuillesDesRubriques(`${d}/${x.name}`) : x.name.endsWith(".css") ? [`${d}/${x.name}`] : []));
const entree: Entree = { css: [], pages: [] };
await test("les feuilles de l'admin sont compilees, dans l'ordre du site", async () => {
  entree.css = [
    ...(await Promise.all(ordre.slice(0, 2).map(compiler))),
    ...[...ordre.slice(2), ...feuillesDesRubriques("app/admin").filter((f) => !ordre.includes(f)).sort()].map((f) => ({ nom: f, texte: lire(f) })),
  ];
  assert.equal(ordre.at(-1), "app/admin/admin-2027.css");
});

/* ---------- Les pages : nouvel admin, et anciens ecrans ouverts dedans ---------- */
const PAGES_MIN = 240;
const poserDansLaCoque = (coque: string, enfants: (El | string)[], sansScene = false): string => {
  const arbre = lireHtml(coque);
  const tous = elements(arbre);
  const ici = sansScene ? tous.find((x) => x.attrs["data-admin-2027"] !== undefined)! : tous.find((x) => classes(x).has("a27-scene"))!;
  if (sansScene) ici.enfants.push(...enfants); else ici.enfants = enfants;
  return versHtml(arbre);
};
await test("pages : toutes rendues, menu et fond compris, plus les etats qui n'existent qu'apres un clic", async () => {
  const f = join(dossier, "flux.json");
  await lancer(["--conditions=react-server", ...SANS_RESEAU, "scripts/test-helpers/pages-admin-2027.mts", f]);
  const cas = JSON.parse(readFileSync(f, "utf8")).cas as { nom: string; langue: "fr"; coque: boolean; public?: boolean; flux: string; modules: string[] }[];
  // Page du proprietaire : elle est sur le site public, avec une autre feuille.
  const utiles = cas.filter((c) => c.langue === "fr" && !c.public).sort((a, b) => Number(b.coque) - Number(a.coque));
  let coque = "";
  for (const c of utiles) {
    const { html, erreurs } = await rendreHtml(c, "fr");
    assert.deepEqual(erreurs, [], c.nom);
    if (c.nom === "Briefing") coque = html;
    entree.pages.push({ nom: c.nom, html: c.coque ? html : poserDansLaCoque(coque, lireHtml(html).enfants) });
  }
  const etats = await etatsDuNavigateur().catch((e: Error) => { throw new Error(e.stack?.split("\n").filter((l) => !l.includes("node:")).slice(0, 8).join("\n")); });
  for (const e of etats) entree.pages.push({ nom: e.nom, html: e.entiere ? versHtml({ tag: "#page", attrs: {}, parent: null, enfants: e.enfants }) : poserDansLaCoque(coque, e.enfants, e.seule) });
  assert.ok(entree.pages.length > PAGES_MIN, `${entree.pages.length} pages`);
});
// Sans toutes les pages, le reste ne prouverait rien.
if (entree.pages.length <= PAGES_MIN) {
  await fin();
  process.exit();
}

const rendu = Math.round(performance.now() / 1000);

/* ---------- Le controle, plusieurs themes et ecrans en meme temps ---------- */
/** Un meme couple dans plusieurs etats et ecrans : une seule ligne. */
const grouper = (l: Couple[], valeur: (c: Couple) => string) => {
  const g = new Map<string, { theme: string; quoi: string; valeur: string; etats: Set<string>; ecrans: Set<string>; page: string }>();
  for (const c of l) {
    const [theme, ecran, quoi, etat] = c.cle.split(" | ");
    const k = [theme, quoi, valeur(c)].join("|");
    const x = g.get(k) ?? { theme, quoi, valeur: valeur(c), etats: new Set(), ecrans: new Set(), page: c.page };
    x.etats.add(etat);
    x.ecrans.add(ecran);
    g.set(k, x);
  }
  return [...g.values()];
};
const mesure = (c: Couple) => c.souci ?? `${c.texte} sur ${c.fond} = ${c.rapport.toFixed(2)}`;
const mauvais = (c: Couple) => Boolean(c.souci) || c.rapport < c.seuil;
const couples = new Map<string, Couple>();
const vues = new Set<string>();
let calculs = 0;
const f = join(dossier, "entree.json");
writeFileSync(f, JSON.stringify(entree));
// Neuf controles (trois themes, trois ecrans), sans prendre toute la machine.
const places = Math.max(2, Math.min(6, availableParallelism() - 2));
const file = THEMES.flatMap((theme) => ECRANS.map((e, i) => ({ theme, ecran: e.nom, s: join(dossier, `${theme}-${i}.json`) })));
const aFaire = [...file];
const faits = new Map<string, Sortie | Error>();
await Promise.all(Array.from({ length: places }, async () => {
  for (let x = aFaire.shift(); x; x = aFaire.shift()) {
    const { theme, ecran, s } = x;
    await lancer([...SANS_RESEAU, "scripts/test-helpers/controle-contraste.ts", theme, f, s, ecran])
      .then(() => faits.set(s, JSON.parse(readFileSync(s, "utf8")) as Sortie), (e: Error) => faits.set(s, e));
  }
}));
for (const theme of THEMES) {
  await test(`theme ${theme} : chaque texte se lit, dans chaque etat et sur chaque ecran`, () => {
    const lus: Couple[] = [];
    for (const x of file.filter((y) => y.theme === theme)) {
      const r = faits.get(x.s);
      if (!r || r instanceof Error) throw r ?? new Error(`${theme}, ${x.ecran} : pas de resultat`);
      lus.push(...r.couples);
      for (const v of r.vues) vues.add(v);
      calculs += r.calculs;
      assert.ok(r.couples.some((c) => c.cle.startsWith(`${theme} | ${x.ecran} |`)), x.ecran);
    }
    for (const c of lus) couples.set(c.cle, c);
    const l = lus.filter(mauvais);
    const g = grouper(l, mesure);
    assert.equal(l.length, 0, `${l.length} couples a corriger\n${g.slice(0, 60).map((x) => `${x.quoi} : ${x.valeur} (${[...x.etats].slice(0, 4).join(", ")}${x.etats.size > 4 ? "..." : ""}) [${x.page}]`).join("\n")}${g.length > 60 ? `\net ${g.length - 60} autres` : ""}`);
  });
}

await test("aucun element oublie : chaque classe du nouvel admin a ete vue, affichee, au moins une fois", () => {
  const tsx = (d: string): string[] => readdirSync(join(racine, d), { withFileTypes: true }).flatMap((x) => (x.isDirectory() ? tsx(`${d}/${x.name}`) : /\.tsx?$/.test(x.name) ? [`${d}/${x.name}`] : []));
  const sources = [...tsx("components"), ...tsx("app")].map(lire).join("\n").replace(/\/\/.*$/gm, "");
  const style = entree.css.find((x) => x.nom === "app/admin/admin-2027.css")!.texte.replace(/\/\*[\s\S]*?\*\//g, "");
  const voulues = new Set([...style.matchAll(/\.(a27-[\w-]+)/g), ...[...sources.matchAll(/className=(?:"([^"]*)"|\{[^}]*\})/g)].flatMap((m) => [...m[0].matchAll(/["'` ](a27-[\w-]+)(?=["'` ])/g)])].map((m) => m[1]));
  assert.ok(voulues.size > 100, `${voulues.size} classes`);
  assert.deepEqual([...voulues].filter((c) => !vues.has(c)), []);
  assert.ok(calculs > 3000, `${calculs} calculs`);
});

await test("le calcul voit les defauts : texte gris sur fond sombre, et couleur impossible a calculer", () => {
  const essai = (texte: string) => {
    const m = new Moteur(lireFeuilles([{ nom: "essai", texte }], ECRANS[0]), ECRANS[0]);
    const p = elements(lireHtml('<html><body><p class="x">texte</p></body></html>')).find((x) => x.tag === "p")!;
    const s = m.chaine(p, {}).map((x) => x.s);
    return Math.min(...peindre(s, [[255, 255, 255, 1]], s.at(-1)!.remplissage).map((x) => rapport(x.texte, x.fond)));
  };
  assert.ok(Math.abs(essai(".x { color: #000; background: #fff }") - 21) < 0.01);
  assert.ok(essai("body { background: #1F221A } .x { color: #111111; background-color: rgba(240, 230, 204, 0.1) }") < 2);
  assert.ok(essai("body { background: #1F221A } .x { color: #F6EFDD; opacity: .3 }") < 4.5);
  // La regle la plus precise gagne, meme ecrite avant ; :where ne pese rien.
  assert.ok(essai("body .x { color: #000 } .x { color: #fff }") > 20);
  assert.ok(essai(":where(body) .x { color: #fff } .x { color: #000 }") > 20);
  assert.throws(() => essai(".x { color: couleur-inconnue(3) }"), /impossible a calculer/);
  assert.throws(() => essai(".x { background-image: url(photo.jpg) }"), /image de fond inconnue/);
  assert.throws(() => essai(".x:etat-inconnu { color: red }"), /etat inconnu/);
});

const liste = option("liste"), avant = option("avant");
if (liste) writeFileSync(liste, JSON.stringify([...couples.values()]));
if (avant) {
  const corriges = (JSON.parse(readFileSync(avant, "utf8")) as Couple[]).filter(mauvais);
  const lignes = grouper(corriges, (c) => { const n = couples.get(c.cle); return `${mesure(c)} | ${n ? mesure(n) : "n'est plus affiché ainsi"}`; })
    .map((x) => `| ${x.theme} | \`${x.quoi}\` | ${[...x.etats].join(", ")} | ${[...x.ecrans].join(", ")} | ${x.valeur} |`);
  writeFileSync(option("tableau") ?? `${avant}.md`, `# Couples de contraste corrigés, avant et après\n\n${corriges.length} couples étaient en défaut. Une ligne réunit le même élément dans plusieurs états et sur plusieurs écrans.\n\n| Thème | Élément | États | Écrans | Avant | Après |\n|---|---|---|---|---|---|\n${lignes.join("\n")}\n`);
}
console.log(`${entree.pages.length} pages, ${couples.size} couples differents, ${calculs} calculs, ${Math.round(performance.now() / 1000)} s (dont ${rendu} s pour rendre les pages, ${places} controles a la fois)`);
await fin();
