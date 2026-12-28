// Audit du 28 dec. 2026, lot 2 : registres et formulaires de la conformite.
//   - IA23 : une ligne de registre peut etre terminee (date), avec sa trace ;
//   - IA26, H34 : le meme champ de date partout ;
//   - I31 : useRouter appele normalement, sans derogation ;
//   - IA104 : pas de formulaire sans usage ni de fonction en double.
// Fausse base en memoire, donnees inventees, aucun reseau.
// Lancement :
//   node --import ./scripts/test-helpers/no-network.mjs --import tsx scripts/test-audit-2-registres.mts
import { as } from "./test-helpers/fake-next";
import { strict as assert } from "node:assert";
import { randomBytes } from "node:crypto";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { installFakeSupabase } from "./test-helpers/fake-supabase";
import { installerPanneLecture } from "./test-helpers/panne-lecture";

let ok = 0;
let ko = 0;
const test = async (nom: string, fn: () => void | Promise<void>) => {
  panne.tables.clear();
  db.missing.clear();
  as("admin");
  try {
    await fn();
    ok++;
    console.log(`PASS ${nom}`);
  } catch (e) {
    ko++;
    console.log(`FAIL ${nom}\n  ${e instanceof Error ? e.message.slice(0, 400) : e}`);
  }
};
const RACINE = join(import.meta.dirname, "..");
const lire = (p: string) => readFileSync(join(RACINE, p), "utf8");
const fichiers = (d: string): string[] =>
  readdirSync(join(RACINE, d)).flatMap((n) => {
    const p = `${d}/${n}`;
    return statSync(join(RACINE, p)).isDirectory() ? fichiers(p) : /\.tsx?$/.test(n) ? [p] : [];
  });

process.env.FIELD_ENCRYPTION_KEY = randomBytes(32).toString("base64");
const db = installFakeSupabase({});
const panne = installerPanneLecture();
type Terminer = (registre: string, id: string, date: string) => Promise<{ ok: boolean; raison?: string }>;
const { terminerLigneRegistreAction: terminer } = (await import("../app/admin/conformite/espace-actions")) as unknown as { terminerLigneRegistreAction: Terminer };
const { jourLux, ajouterJours } = await import("../lib/conformite/ecrans/espace");
const AUJOURDHUI = jourLux(new Date());
const U = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;

const semer = () => {
  for (const t of Object.keys(db.tables)) db.tables[t] = [];
  Object.assign(db.tables, {
    journal_acces_conformite: [],
    registre_reprise_dossiers: [
      { id: U(1), annee: 2024, etat: "a_reprendre", repris_le: null },
      { id: U(2), annee: 2024, etat: "impossible", motif_impossible: "Client injoignable", repris_le: null },
    ],
    registre_veille: [{ id: U(3), faite_le: null }, { id: U(4), faite_le: "2026-01-02" }],
    registre_controles_internes: [{ id: U(5), resultat: "corrections_demandees", corrige_le: null }],
    registre_demandes_autorites: [{ id: U(6), repondue_le: null }],
    registre_formations: [{ id: U(7), date_formation: "2026-01-01" }],
  });
};

await test("IA23 : chaque registre a suivre se termine avec sa date ; la reprise passe a « complet »", async () => {
  semer();
  for (const [slug, table, id, colonne] of [
    ["reprise-dossiers", "registre_reprise_dossiers", U(1), "repris_le"],
    ["veille", "registre_veille", U(3), "faite_le"],
    ["controles-internes", "registre_controles_internes", U(5), "corrige_le"],
    ["demandes-autorites", "registre_demandes_autorites", U(6), "repondue_le"],
  ]) {
    assert.deepEqual(await terminer(slug, id, AUJOURDHUI), { ok: true }, slug);
    assert.equal(db.tables[table].find((l) => l.id === id)![colonne], AUJOURDHUI, slug);
  }
  assert.equal(db.tables.registre_reprise_dossiers[0].etat, "complet");
  // Trace : le registre, la colonne et l'ancien etat, sans texte libre.
  const j = db.tables.journal_acces_conformite;
  assert.equal(j.length, 4);
  assert.deepEqual([j[0].objet, j[0].action, j[0].cible_id, j[0].detail], ["registre", "modification", U(1), `registre_reprise_dossiers:repris_le=${AUJOURDHUI};etat:a_reprendre>complet`]);
});
await test("IA23 : une date deja mise n'est jamais remplacee, une reprise impossible n'est jamais « complete »", async () => {
  semer();
  assert.equal((await terminer("veille", U(4), AUJOURDHUI)).raison, "introuvable");
  assert.equal(db.tables.registre_veille[1].faite_le, "2026-01-02");
  assert.equal((await terminer("reprise-dossiers", U(2), AUJOURDHUI)).raison, "introuvable");
  assert.equal(db.tables.registre_reprise_dossiers[1].etat, "impossible");
  assert.equal((await terminer("veille", U(9), AUJOURDHUI)).raison, "introuvable");
  assert.equal(db.tables.journal_acces_conformite.length, 0);
});
await test("IA23 : refus sans administrateur, date fausse ou future, registre sans suivi, journal ou lecture en panne", async () => {
  semer();
  const avant = JSON.stringify(db.tables);
  assert.equal((await terminer("veille", U(3), "2026-02-30")).raison, "date");
  assert.equal((await terminer("veille", U(3), ajouterJours(AUJOURDHUI, 1))).raison, "date_future");
  for (const r of ["formations", "incidents-donnees", "inconnu"]) assert.equal((await terminer(r, U(7), AUJOURDHUI)).raison, "registre", r);
  assert.equal((await terminer("veille", "pas-un-numero", AUJOURDHUI)).raison, "introuvable");
  panne.tables.add("registre_veille");
  assert.equal((await terminer("veille", U(3), AUJOURDHUI)).raison, "lecture");
  panne.tables.clear();
  db.missing.add("journal_acces_conformite");
  assert.equal((await terminer("veille", U(3), AUJOURDHUI)).raison, "journal");
  db.missing.clear();
  as("anonymous");
  assert.equal((await terminer("veille", U(3), AUJOURDHUI)).raison, "interdit");
  assert.equal(JSON.stringify(db.tables), avant);
});
await test("IA23 : le bouton est a l'ecran, avec ses textes dans les 3 langues", () => {
  assert.match(lire("app/admin/conformite/_components/RegistreView.tsx"), /<TerminerLigne /);
  for (const l of ["fr", "en", "de"]) {
    const r = JSON.parse(lire(`messages/${l}.json`)).admin_conformite.registres;
    for (const c of ["terminer", "termine"]) assert.ok(r[c]?.length > 3, `${l}.${c}`);
    for (const c of ["date", "date_future", "introuvable", "lecture", "journal", "registre", "interdit", "sql", "echec"]) assert.ok(r.erreurs[c], `${l}.erreurs.${c}`);
  }
});
await test("IA26, H34 : aucun champ de date natif dans la conformite", () => {
  for (const f of fichiers("app/admin/conformite")) assert.ok(!/type="date"/.test(lire(f)), f);
});
await test("I31 : aucune derogation a la regle des hooks dans la conformite", () => {
  for (const f of fichiers("app/admin/conformite")) assert.ok(!/eslint-disable[^\n]*rules-of-hooks/.test(lire(f)), f);
});
await test("IA104 : formulaire d'organisation sans usage retire, cleRegistre ecrite une seule fois", () => {
  assert.ok(!existsSync(join(RACINE, "app/admin/conformite/_components/OrganisationForm.tsx")));
  const f = [...fichiers("app/admin/conformite"), ...fichiers("lib/conformite")].filter((x) => /const cleRegistre\b/.test(lire(x)));
  assert.deepEqual(f, ["lib/conformite/ecrans/espace.ts"]);
});

console.log(`\n${ok} PASS, ${ko} FAIL`);
process.exit(ko ? 1 : 0);
