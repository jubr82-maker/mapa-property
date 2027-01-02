// Rendu COMPLET de chaque page de l'admin 2027 (2 janv. 2027). C'est le test
// qui manquait : l'agenda s'arretait en production a chaque rendez-vous, et
// aucun test ne le voyait, parce que tous chargeaient le serveur et le
// navigateur dans le meme programme. Ici, en deux temps comme Next.js : un
// programme « serveur » (pages-admin-2027.mts) ou les fichiers « use client »
// ne sont que des references, puis le rendu de leurs vrais composants.
// Fausse base, donnees inventees, aucun reseau.
// Lancement : pnpm test:rendu-admin-2027
import { strict as assert } from "node:assert";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { compteur } from "./test-helpers/compteur";
import "./test-helpers/fake-next";
import { rendreHtml } from "./test-helpers/rendu-navigateur";
import type { Langue } from "./test-helpers/rendu-page";

const { test, fin } = compteur();
const racine = join(import.meta.dirname, "..");
type Cas = { nom: string; langue: Langue; attendu: string[]; coque: boolean; public?: boolean; flux: string; modules: string[]; erreurs: string[] };
let resultat: { cas: Cas[]; fautes: string[] } = { cas: [], fautes: [] };

await test("serveur : toutes les pages sont rendues, sans reseau", () => {
  const dossier = mkdtempSync(join(tmpdir(), "rendu-2027-"));
  try {
    const f = join(dossier, "flux.json");
    const r = spawnSync(process.execPath, ["--conditions=react-server", "--import", "./scripts/test-helpers/no-network.mjs", "--import", "tsx", "scripts/test-helpers/pages-admin-2027.mts", f], { cwd: racine, env: process.env, encoding: "utf8", timeout: 5 * 60_000, maxBuffer: 64 * 1024 * 1024 });
    assert.equal(r.status, 0, `${r.stderr}\n${r.stdout}`.slice(-4000));
    resultat = JSON.parse(readFileSync(f, "utf8"));
  } finally {
    rmSync(dossier, { recursive: true, force: true });
  }
  assert.ok(resultat.cas.length > 230, `${resultat.cas.length} pages rendues`);
});

await test("ce test voit la panne de l'agenda : fonction du navigateur appelee, ou confiee, par le serveur", () => {
  assert.match(resultat.fautes[0], /Attempted to call FormulaireRdv\(\) from the server but FormulaireRdv is on the client/);
  assert.match(resultat.fautes[1], /cannot be passed directly to Client Components|Event handlers cannot be passed/);
});

const vues = new Set<string>();
for (const c of resultat.cas) {
  await test(`${c.nom}${c.coque ? ", avec le menu" : ""}`, async () => {
    assert.deepEqual(c.erreurs, [], "erreur du serveur");
    const { html, erreurs } = await rendreHtml(c, c.langue);
    assert.deepEqual(erreurs, [], "erreur d'un composant du navigateur");
    assert.ok(html.length > 200, `page presque vide : ${html.slice(0, 300)}`);
    const lisible = html.replace(/<[^>]+>/g, "").replace(/[\u00a0\u202f]/g, " ");
    for (const x of c.attendu) assert.ok(html.includes(x) || lisible.includes(x), `absent : ${x}`);
    // Page qui ne dirait que « lecture impossible » : rien ne serait prouve.
    if (!/panne|trop lente|illisible/.test(c.nom)) assert.doesNotMatch(html, /data-lecture-impossible|data-erreur=/, "lecture impossible");
    // <template data-dgst> : morceau de page remplace par React apres une erreur.
    assert.doesNotMatch(html, /data-dgst|data-msg=|\$RX\(/);
    const texte = html.replace(/<(script|style)[\s\S]*?<\/\1>/g, "").replace(/<[^>]+>/g, " ");
    // « {tarif} » est cite expres dans une aide : c'est le mot a ecrire. De meme
    // « {commune} » dans le blog, et tous les mots a remplacer dans les modeles d'annonces.
    const mots = (texte.match(/\{\w+\}/g) ?? []).filter((m) => m !== "{tarif}" && !(c.nom.startsWith("/admin/blog") && m === "{commune}") && !c.nom.startsWith("/admin/settings/modeles"));
    assert.deepEqual([...(texte.match(/\bundefined\b|\bNaN\b|\[object Object\]|admin_2027\.\w*/g) ?? []), ...mots], []);
    vues.add(c.nom.split(/[ ,]/)[0]);
  });
}

await test("chaque page demandee est bien dans la liste", () => {
  for (const x of ["Briefing", "Agenda", "Nouveau", "Modifier", "Biens", "Fiche", "Suivi", "Contacts", "Réglages", "Aperçu", "Page"]) assert.ok(vues.has(x), x);
});

await fin();
