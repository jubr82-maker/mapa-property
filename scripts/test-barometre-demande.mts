// Barometre de la demande (30 dec. 2026) : correspondances et lecture du
// texte du SQL 87. Sans reseau ni base : le SQL lui-meme n'est PAS lance ici.
// Lancement : pnpm test:barometre
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { SupabaseClient } from "@supabase/supabase-js";
import { LU_COMMUNES } from "../lib/geo/lu-localities";
import { ACCENTS, SANS_ACCENTS, cleBarometre, lieuxVersCommune, lireBarometre, typesVersFamille } from "../lib/pilotage/barometre-demande";
import { PROPERTY_TYPE_SLUGS } from "../lib/taxonomy/property-types";

const brut = readFileSync(join(import.meta.dirname, "../supabase/manual/87_barometre_demande.sql"), "utf8");
const sql = brut.split("\n").filter((l) => !l.trim().startsWith("--")).join("\n");
let ok = 0;
let ko = 0;
const test = async (nom: string, fn: () => void | Promise<void>) => {
  try {
    await fn();
    ok++;
    console.log(`PASS ${nom}`);
  } catch (e) {
    ko++;
    console.log(`FAIL ${nom}\n  ${e instanceof Error ? e.message.slice(0, 900) : e}`);
  }
};

await test("cle de comparaison : meme table d'accents que le SQL", () => {
  assert.equal([...ACCENTS].length, SANS_ACCENTS.length);
  assert.ok(sql.includes(`'${ACCENTS}'`) && sql.includes(`'${SANS_ACCENTS}'`));
  assert.equal(cleBarometre("Esch-sur-Alzette"), "eschsuralzette");
  assert.equal(cleBarometre("PÉTANGE "), "petange");
});

await test("lieux : toutes les communes, localites rattachees, homonymes jamais devines", () => {
  const l = lieuxVersCommune();
  for (const c of LU_COMMUNES) assert.equal(l[cleBarometre(c.name)], c.name);
  assert.equal(l[cleBarometre("Luxembourg-Ville")], "Luxembourg");
  assert.equal(l[cleBarometre("Belair")], "Luxembourg");
  assert.equal(l[cleBarometre("Hostert")], undefined);
  assert.equal(l[cleBarometre("Metz")], undefined);
});

await test("types : chaque type du site a une famille", () => {
  const t = typesVersFamille();
  for (const s of PROPERTY_TYPE_SLUGS) assert.ok(t[cleBarometre(s)], s);
  assert.deepEqual(["studio", "villa", "terrain-a-batir", "garage", "bureau", "moulin"].map((s) => t[cleBarometre(s)]), ["appartement", "maison", "terrain", "parking", "bureau", "maison"]);
});

await test("SQL : lecture seule, ferme au public, aucune ligne sous 5 demandes", () => {
  assert.ok(!/\b(?:INSERT|UPDATE|DELETE|TRUNCATE|CREATE TABLE|ALTER|SECURITY DEFINER)\b/.test(sql));
  assert.equal((sql.match(/SECURITY INVOKER SET search_path = ''/g) ?? []).length, 2);
  assert.equal((sql.match(/REVOKE ALL ON FUNCTION [^;]* FROM PUBLIC, anon;/g) ?? []).length, 2);
  assert.ok(!/GRANT[^;]*\banon\b/.test(sql));
  // Un petit groupe disparait du resultat : filtre dans le comptage, une seule source pour les lignes.
  assert.match(sql, /count\(\*\)::integer AS n\s+FROM decrites q\s+GROUP BY q\.commune, q\.operation, q\.type_bien, q\.rang_prix\s+HAVING count\(\*\) >= 5\s+\)/);
  assert.match(sql, /END,\s+z\.n\s+FROM comptees z\s+ORDER BY/);
  assert.ok(!/pas assez de données|affichage/i.test(brut), "plus aucune ligne ni colonne pour les petits groupes");
  assert.ok(!/ROLLUP|CUBE|GROUPING/.test(sql), "aucun total qui trahirait un petit groupe");
  // Demande du CRM sans bien : jamais melangee aux demandes dont le bien est connu.
  assert.ok(/WHEN b\.id IS NULL THEN 92/.test(sql) && /WHEN 92 THEN 'bien non relié'/.test(sql));
  assert.ok(!/[\u2013\u2014]/.test(brut));
});

await test("SQL : aucune colonne personnelle lue, 12 mois glissants pour les deux sources", () => {
  // Toutes les colonnes lues dans les tables sont ecrites « lettre.colonne » : liste exacte.
  const colonnes = (l: string) => [...new Set([...sql.matchAll(new RegExp(`\\b${l}\\.(\\w+|\\*)`, "g"))].map((m) => m[1]))].sort();
  assert.deepEqual(colonnes("l"), ["created_at", "id", "property_ref", "type"]);
  assert.deepEqual(colonnes("b"), ["city", "id", "listing_data", "price", "price_on_demand", "property_type", "slug", "transaction"]);
  assert.deepEqual(colonnes("d"), ["bien_id", "categorie", "creee_le", "nombre", "recue_le", "type", "ville"]);
  assert.ok(!/\b[a-z]\.\*/.test(sql));
  assert.equal((sql.match(/>= now\(\) - INTERVAL '12 months'/g) ?? []).length, 2);
});

await test("lecture : correspondances transmises, panne rendue vide", async () => {
  let recu: { nom?: string; args?: Record<string, unknown> } = {};
  const faux = (r: unknown) => ({ rpc: async (nom: string, args: Record<string, unknown>) => ((recu = { nom, args }), r) }) as unknown as SupabaseClient;
  assert.deepEqual(await lireBarometre(faux({ data: [], error: null })), []);
  assert.equal(recu.nom, "mapa_barometre_demande");
  assert.deepEqual(Object.keys(recu.args!), ["p_lieux", "p_types"]);
  assert.equal(await lireBarometre(faux({ data: null, error: { code: "PGRST202" } })), null);
});

console.log(`\n${ok} PASS, ${ko} FAIL`);
process.exit(ko ? 1 : 0);
