// Audit du 28 decembre 2026, lot 6 : une restauration qui marche (E3), sans
// ouvrir de fichier de cles au simple import (D36).
// Sans reseau, sans base, sans fichier de cles, personnes inventees.
//
// Le SQL produit par restoreSql est execute instruction par instruction sur
// une fausse base en memoire. Elle refuse ce qu'une vraie base refuse : type,
// fonction, table, colonne ou compte absent, table deja la, colonne calculee
// remplie a la main, regle ou declencheur sur une fonction absente, ligne qui
// ne respecte pas une cle etrangere, modification d'un journal verrouille.
// Une instruction inconnue de la fausse base est une erreur, jamais ignoree.
//
// CE QUE CE CONTROLE NE PROUVE PAS : la fonction mapa_backup_catalog elle-meme
// (SQL 80b), le contenu exact de la vraie base et les droits reels de Supabase.
// Seul l'essai de Julien dans un projet Supabase vide le prouvera
// (docs/sauvegarde.md, « Restaurer une sauvegarde »).
// Lancement :
//   node --import ./scripts/test-helpers/no-network.mjs --import tsx scripts/test-audit-6-restauration.mts
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const root = join(import.meta.dirname, "..");
const read = (p: string) => readFileSync(join(root, p), "utf8");
let reussis = 0;
let echecs = 0;
const test = async (nom: string, fn: () => void | Promise<void>) => {
  try {
    await fn();
    reussis++;
    console.log(`OK   ${nom}`);
  } catch (e) {
    echecs++;
    console.log(`FAIL ${nom}\n     ${(e instanceof Error ? e.message : String(e)).slice(0, 400)}`);
  }
};

// ---------------------------------------------------------------------------
// D36 : avant tout import, lecture du code (importer ouvrirait le fichier).
// ---------------------------------------------------------------------------
const source = read("scripts/restore-backup.mjs");
const importsSurs = !/^import .*["']dotenv/m.test(source) && !/^(?:const .*= )?await import\(/m.test(source) && !/^config\(/m.test(source);
await test("D36 : importer le script de restauration n'ouvre aucun fichier de cles", () => {
  assert.ok(importsSurs, "dotenv ou un module du projet est charge des l'import");
  // Un seul module du projet est admis, et il est soumis a la meme regle.
  const outils = "./restauration/outils-pg.mjs";
  for (const m of source.matchAll(/^import .* from "([^"]+)";/gm)) assert.ok(m[1].startsWith("node:") || m[1] === outils, m[1]);
  const code = read("scripts/restauration/outils-pg.mjs");
  for (const m of code.matchAll(/^import .*["']([^"']+)["'];/gm)) assert.ok(m[1].startsWith("node:"), m[1]);
  assert.doesNotMatch(code, /import\(|dotenv|loadEnvFile|createRequire/);
});
if (!importsSurs) {
  // Ancien code : on s'arrete la, plutot que d'ouvrir le fichier de cles.
  console.log(`${reussis} reussis, ${echecs} echoues`);
  process.exit(1);
}
const { restoreSql } = (await import("./restore-backup.mjs")) as unknown as { restoreSql: (p: unknown, o?: Record<string, unknown>) => string };

// ---------------------------------------------------------------------------
// Fausse base
// ---------------------------------------------------------------------------
type Ligne = Record<string, unknown>;
type Contrainte = { type: string; def: string; validee: boolean };
type Table = { colonnes: { nom: string; type: string; calculee: boolean; nonNul: boolean }[]; lignes: Ligne[]; contraintes: Map<string, Contrainte>; declencheurs: Map<string, { fonction: string; actif: boolean }>; rls: boolean; regles: Set<string> };
class Base {
  tables = new Map<string, Table>();
  types = new Set<string>();
  fonctions = new Set<string>();
  vues = new Set<string>();
  sequences = new Map<string, number>();
  droits = new Map<string, Set<string>>();
  regles = new Map<string, string>();
  stockage = new Map<string, string>();
  comptes = new Map<string, string>();
  avertissements: string[] = [];
  index = new Set<string>();
}
const TYPES_CONNUS = /^(uuid|text|bigint|integer|boolean|jsonb|numeric|date|timestamp with time zone|text\[\])$/;
const FONCTIONS_CONNUES = new Set(["now", "gen_random_uuid", "nextval", "length", "coalesce", "max", "count", "lower", "auth.uid", "check", "key", "unique", "foreign", "using", "and", "or", "in", "any", "users", "exists", "references", "select", "default", "as"]);
const DROITS_DEFAUT = ["anon", "authenticated", "service_role"];

/** Coupe le SQL aux points-virgules, hors apostrophes et citations $x$. */
function instructions(sql: string): string[] {
  const out: string[] = [];
  let debut = 0;
  for (let i = 0; i < sql.length; i++) {
    if (sql[i] === "'") {
      for (i++; sql[i] !== "'" || sql[i + 1] === "'"; i++) if (sql[i] === "'") i++;
    } else if (sql.startsWith("--", i) || (sql[i] === "\\" && (i === 0 || sql[i - 1] === "\n"))) {
      const fin = sql.indexOf("\n", i);
      if (sql.slice(debut, i).trim() === "") debut = fin + 1;
      i = fin;
    } else if (sql[i] === "$") {
      const m = /^\$\w*\$/.exec(sql.slice(i, i + 80));
      if (m) i = sql.indexOf(m[0], i + m[0].length) + m[0].length - 1;
    } else if (sql[i] === ";") {
      out.push(sql.slice(debut, i).trim());
      debut = i + 1;
    }
  }
  assert.equal(sql.slice(debut).trim(), "", "instruction non terminee");
  return out;
}

class Moteur {
  constructor(readonly b: Base) {}
  table(nom: string): Table {
    const t = this.b.tables.get(nom);
    assert.ok(t, `relation "${nom}" does not exist`);
    return t;
  }
  type(nom: string): void {
    assert.ok(TYPES_CONNUS.test(nom) || this.b.types.has(nom), `type "${nom}" does not exist`);
  }
  appels(texte: string): void {
    for (const m of texte.replace(/'(?:[^']|'')*'/g, "''").matchAll(/((?:\w+\.)?\w+)\s*\(/g)) {
      const f = m[1].replace(/^public\./, "").toLowerCase();
      if (/^(date|jsonb)$/.test(f)) continue;
      assert.ok(FONCTIONS_CONNUES.has(f) || this.b.fonctions.has(f), `function ${f}() does not exist`);
    }
  }
  ouvrir(nom: string): void {
    this.b.droits.set(nom, new Set(DROITS_DEFAUT.map((r) => `${r}:ALL`)));
  }
  modifier(nom: string, operation: "UPDATE" | "TRUNCATE"): void {
    for (const [d, v] of this.table(nom).declencheurs) if (v.actif && v.fonction === "journal_verrou") throw new Error(`${d} : ${operation} refuse, journal verrouille`);
  }
  cible(def: string): { colonne: string; valeurs: Set<unknown> } {
    const m = /^FOREIGN KEY \("?(\w+)"?\) REFERENCES ([\w.]+)\((\w+)\)/.exec(def)!;
    assert.ok(m, `cle etrangere non comprise : ${def}`);
    if (m[2] === "auth.users") return { colonne: m[1], valeurs: new Set(this.b.comptes.values()) };
    const t = m[2].replace("public.", "");
    return { colonne: m[1], valeurs: new Set(this.table(t).lignes.map((l) => l[m[3]])) };
  }
  verifier(nom: string, def: string): void {
    const { colonne, valeurs } = this.cible(def);
    for (const l of this.table(nom).lignes) if (l[colonne] != null) assert.ok(valeurs.has(l[colonne]), `${nom} : foreign key violation (${colonne})`);
  }
  exec(q: string): void {
    const b = this.b;
    let m: RegExpExecArray | null;
    const est = (r: RegExp) => (m = r.exec(q)) !== null;
    if (/^(BEGIN|COMMIT|SET LOCAL [\w ,=']+|NOTIFY pgrst, '[\w ]+')$/.test(q)) return;
    if (est(/^CREATE TYPE public\."(\w+)" AS ENUM \('.*\)$/)) return void b.types.add(m![1]);
    if (est(/^CREATE DOMAIN public\."(\w+)" AS (\w+)([\s\S]*)$/)) {
      this.type(m![2]);
      this.appels(m![3]);
      return void b.types.add(m![1]);
    }
    if (est(/^CREATE SEQUENCE (IF NOT EXISTS )?public\."(\w+)"$/)) {
      assert.ok(m![1] || !b.sequences.has(m![2]), `sequence ${m![2]} already exists`);
      return void b.sequences.set(m![2], 0);
    }
    if (est(/^CREATE OR REPLACE FUNCTION public\.(\w+)\(([^)]*)\)\s+RETURNS (SETOF )?([\w ]+?)\s+LANGUAGE/)) {
      if (m![3]) assert.ok(b.tables.has(m![4]) || b.vues.has(m![4]), `type "${m![4]}" does not exist`);
      else if (!/^(boolean|trigger|jsonb|text|integer|void)$/.test(m![4])) this.type(m![4]);
      b.fonctions.add(m![1]);
      return void b.droits.set(`${m![1]}(${m![2]})`, new Set(["PUBLIC:EXECUTE", ...DROITS_DEFAUT.map((r) => `${r}:ALL`)]));
    }
    if (est(/^CREATE TABLE public\."(\w+)" \(\n([\s\S]*)\n\)$/)) {
      const nom = m![1];
      assert.ok(!b.tables.has(nom), `relation "${nom}" already exists`);
      const noms: string[] = [];
      const colonnes = m![2].split(",\n").map((l) => {
        const c = /^ {2}"(\w+)" (.+?)( GENERATED ALWAYS AS IDENTITY| GENERATED BY DEFAULT AS IDENTITY| GENERATED ALWAYS AS \(.*\) STORED| DEFAULT .*?)?( NOT NULL)?$/.exec(l);
        assert.ok(c, `colonne non comprise : ${l}`);
        this.type(c[2]);
        noms.push(c[1]);
        if (c[3]?.endsWith("IDENTITY")) b.sequences.set(`${nom}_${c[1]}_seq`, 0);
        return { nom: c[1], type: c[2], calculee: / STORED$/.test(c[3] ?? ""), nonNul: !!c[4], reste: c[3] ?? "" };
      });
      for (const c of colonnes) {
        if (!/^ DEFAULT|STORED$/.test(c.reste)) continue;
        this.appels(c.reste);
        const s = /nextval\('(\w+)'/.exec(c.reste);
        if (s) assert.ok(b.sequences.has(s[1]), `sequence ${s[1]} does not exist`);
        if (c.reste.startsWith(" DEFAULT")) for (const n of noms) assert.ok(!new RegExp(`(?<!::)\\b${n}\\b(?!\\()`).test(c.reste.replace(/'[^']*'/g, "")), "cannot use column reference in DEFAULT expression");
      }
      b.tables.set(nom, { colonnes, lignes: [], contraintes: new Map(), declencheurs: new Map(), rls: false, regles: new Set() });
      return this.ouvrir(nom);
    }
    if (est(/^INSERT INTO public\."(\w+)"(?: \(([^)]*)\))?( OVERRIDING SYSTEM VALUE)? SELECT ([^(]*) FROM jsonb_populate_recordset\(NULL::public\."(\w+)", (\$\w+\$)([\s\S]*)\6::jsonb\)$/)) {
      const t = this.table(m![1]);
      assert.equal(m![2] ?? "*", m![4]);
      assert.equal(m![1], m![5]);
      const cols = (m![2] ?? t.colonnes.map((c) => c.nom).join(", ")).split(", ").map((c) => c.replaceAll('"', ""));
      for (const c of cols) {
        const k = t.colonnes.find((x) => x.nom === c);
        assert.ok(k, `column "${c}" does not exist`);
        assert.ok(!k.calculee, `cannot insert into generated column "${c}"`);
      }
      for (const [n, c] of t.contraintes) if (c.type === "f") throw new Error(`insertion alors que la cle etrangere ${n} est active`);
      for (const [, c] of t.contraintes) if (!c.validee) throw new Error("insertion alors qu'une verification non validee est active");
      for (const [n, d] of t.declencheurs) if (d.actif) throw new Error(`le declencheur ${n} se lancerait pendant la remise des lignes`);
      for (const l of JSON.parse(m![7]) as Ligne[]) {
        const ligne = Object.fromEntries(cols.map((c) => [c, l[c] ?? null]));
        for (const k of t.colonnes) if (k.nonNul && cols.includes(k.nom)) assert.ok(ligne[k.nom] !== null, `null value in column "${k.nom}"`);
        t.lignes.push(ligne);
      }
      return;
    }
    if (est(/^TRUNCATE (.*)$/)) {
      const noms = [...m![1].matchAll(/public\."(\w+)"/g)].map((x) => x[1]);
      for (const n of noms) this.modifier(n, "TRUNCATE");
      for (const n of noms) this.table(n).lignes = [];
      return;
    }
    if (est(/^ALTER TABLE public\."(\w+)" ([\s\S]*)$/)) {
      const t = this.table(m![1]);
      const nom = m![1];
      const a = m![2];
      if (a === "ENABLE ROW LEVEL SECURITY") return void (t.rls = true);
      if (a === "FORCE ROW LEVEL SECURITY") return;
      if (a === "DISABLE TRIGGER USER" || a === "ENABLE TRIGGER USER") return t.declencheurs.forEach((d) => (d.actif = a.startsWith("ENABLE")));
      if ((m = /^(DISABLE|ENABLE ALWAYS|ENABLE REPLICA) TRIGGER "(\w+)"$/.exec(a))) {
        assert.ok(t.declencheurs.has(m[2]), `trigger ${m[2]} does not exist`);
        return void (t.declencheurs.get(m[2])!.actif = m[1] !== "DISABLE");
      }
      if ((m = /^DROP CONSTRAINT IF EXISTS "(\w+)"$/.exec(a))) return void t.contraintes.delete(m[1]);
      if ((m = /^VALIDATE CONSTRAINT "(\w+)"$/.exec(a))) {
        const c = t.contraintes.get(m[1])!;
        this.verifier(nom, c.def);
        return void (c.validee = true);
      }
      if ((m = /^ADD CONSTRAINT "(\w+)" ([\s\S]*)$/.exec(a))) {
        assert.ok(!t.contraintes.has(m[1]), `constraint ${m[1]} already exists`);
        const def = m[2];
        const type = /^PRIMARY/.test(def) ? "p" : /^UNIQUE/.test(def) ? "u" : /^CHECK/.test(def) ? "c" : /^FOREIGN/.test(def) ? "f" : "?";
        assert.notEqual(type, "?", `contrainte non comprise : ${def}`);
        const nonValide = / NOT VALID$/.test(def);
        if (type === "f") {
          this.cible(def);
          if (!nonValide) this.verifier(nom, def);
        } else if (type === "c") this.appels(def);
        else {
          const cols = /\(([^)]*)\)/.exec(def)![1].split(",").map((c) => c.trim());
          const vus = new Set(t.lignes.map((l) => JSON.stringify(cols.map((c) => l[c]))));
          assert.equal(vus.size, t.lignes.length, `duplicate key value violates ${m[1]}`);
        }
        return void t.contraintes.set(m[1], { type, def, validee: !nonValide });
      }
    }
    if (est(/^CREATE (?:UNIQUE )?INDEX (\w+) ON public\.(\w+) /)) {
      this.table(m![2]);
      return void b.index.add(m![1]);
    }
    if (est(/^ALTER SEQUENCE public\."(\w+)" OWNED BY public\."(\w+)"\."(\w+)"$/)) {
      assert.ok(b.sequences.has(m![1]));
      return void this.table(m![2]);
    }
    if (est(/^SELECT setval\('public\."(\w+)"', (?:GREATEST\()?(\d+)(?:, COALESCE\(\(SELECT max\("(\w+)"\) FROM public\."(\w+)"\), 1\)\))?\)$/)) {
      assert.ok(b.sequences.has(m![1]), `sequence ${m![1]} does not exist`);
      const max = m![4] ? Math.max(0, ...this.table(m![4]).lignes.map((l) => Number(l[m![3]]))) : 0;
      return void b.sequences.set(m![1], Math.max(Number(m![2]), max));
    }
    if (est(/^SELECT setval\(pg_get_serial_sequence\('public\."(\w+)"', '(\w+)'\), COALESCE\(\(SELECT max\("\w+"\) FROM public\."\w+"\), 0\) \+ 1, false\)$/)) {
      const max = Math.max(0, ...this.table(m![1]).lignes.map((l) => Number(l[m![2]])));
      return void b.sequences.set(`${m![1]}_${m![2]}_seq`, max);
    }
    if (est(/^CREATE VIEW public\."(\w+)"(?: WITH \(([^)]*)\))? AS\s+([\s\S]*)$/)) {
      for (const r of m![3].matchAll(/\b(?:FROM|JOIN) (?:public\.)?(\w+)/g)) assert.ok(b.tables.has(r[1]) || b.vues.has(r[1]), `relation "${r[1]}" does not exist`);
      this.appels(m![3]);
      b.vues.add(m![1]);
      return this.ouvrir(m![1]);
    }
    if (est(/^CREATE TRIGGER (\w+) .* ON public\.(\w+) .*EXECUTE FUNCTION (?:public\.)?(\w+)\(\)$/)) {
      assert.ok(b.fonctions.has(m![3]), `function ${m![3]}() does not exist`);
      return void this.table(m![2]).declencheurs.set(m![1], { fonction: m![3], actif: true });
    }
    if (est(/^CREATE POLICY "([^"]+)" ON (public\."(\w+)"|storage\.objects) AS PERMISSIVE FOR \w+ TO (.*?)((?: USING| WITH CHECK) .*)?$/)) {
      this.appels((m![5] ?? "").replace("WITH CHECK", ""));
      if (m![3]) {
        this.table(m![3]).regles.add(m![1]);
        return void b.regles.set(`${m![3]}.${m![1]}`, m![5] ?? "");
      }
      return void b.stockage.set(m![1], m![5] ?? "");
    }
    if (est(/^REVOKE ALL ON (?:TABLE|SEQUENCE|ROUTINE) (?:public\.)?"?(\w+)"?(\([^)]*\))? FROM (.*)$/)) {
      const nom = m![1] + (m![2] ?? "");
      if (q.includes("ON SEQUENCE") && !b.droits.has(nom)) b.droits.set(nom, new Set(DROITS_DEFAUT.map((r) => `${r}:ALL`)));
      const d = b.droits.get(nom);
      assert.ok(d, `objet ${nom} absent`);
      const roles = m![3].split(", ");
      for (const x of [...d]) if (roles.includes(x.split(":")[0])) d.delete(x);
      return;
    }
    if (est(/^GRANT ([A-Z, ]+?)(?: \("(\w+)"\))? ON (?:TABLE|SEQUENCE|ROUTINE) (?:public\.)?"?(\w+)"?(\([^)]*\))? TO (\w+)$/)) {
      const d = b.droits.get(m![3] + (m![4] ?? ""));
      assert.ok(d, `objet ${m![3]} absent`);
      for (const p of m![1].split(", ")) d.add(`${m![5]}:${p}${m![2] ? `(${m![2]})` : ""}`);
      return;
    }
    if (est(/^CREATE TEMP TABLE mapa_comptes \(.*\) ON COMMIT DROP$/)) return void (this.correspondance = new Map());
    if (est(/^INSERT INTO pg_temp\.mapa_comptes SELECT .* FROM \(VALUES (.*)\) AS v\(ancien, courriel\) JOIN auth\.users .*$/)) {
      for (const v of m![1].matchAll(/\('([^']*)', '([^']*)'\)/g)) if (b.comptes.has(v[2])) this.correspondance!.set(v[1], b.comptes.get(v[2])!);
      return;
    }
    if (est(/^INSERT INTO pg_temp\.mapa_comptes VALUES \('([^']*)', '([^']*)'\) ON CONFLICT .*$/)) return void this.correspondance!.set(m![1], m![2]);
    if (est(/^UPDATE public\."(\w+)" AS t SET "(\w+)" = m\.nouveau FROM pg_temp\.mapa_comptes AS m WHERE t\."\2" = m\.ancien$/)) {
      this.modifier(m![1], "UPDATE");
      for (const l of this.table(m![1]).lignes) l[m![2]] = this.correspondance!.get(l[m![2]] as string) ?? l[m![2]];
      return;
    }
    if (q.startsWith("DO $")) return this.bloc(q);
    throw new Error(`instruction inconnue : ${q.slice(0, 160)}`);
  }
  correspondance: Map<string, string> | null = null;
  /** Les seuls blocs que la restauration a le droit de produire. */
  bloc(q: string): void {
    let m: RegExpExecArray | null;
    if ((m = /EXECUTE '((?:[^']|'')*)'; EXCEPTION WHEN OTHERS THEN RAISE WARNING '([^']*(?:''[^']*)*)'/.exec(q))) {
      const interne = m[1].replaceAll("''", "'");
      if (interne.startsWith("CREATE EXTENSION")) return;
      try {
        this.exec(interne);
      } catch (e) {
        this.b.avertissements.push(`${m[2]} ${(e as Error).message}`);
      }
      return;
    }
    if ((m = /IF \(SELECT count\(\*\) FROM public\."(\w+)"\) <> (\d+) THEN RAISE EXCEPTION/.exec(q))) return assert.equal(this.table(m[1]).lignes.length, Number(m[2]), `${m[1]} : nombre de lignes`);
    if ((m = /IF EXISTS \(SELECT 1 FROM public\."(\w+)"\) THEN RAISE EXCEPTION/.exec(q))) return assert.equal(this.table(m[1]).lignes.length, 0, `${m[1]} contient deja des lignes`);
    if ((m = /UPDATE public\."(\w+)" AS t SET "(\w+)" = NULL WHERE/.exec(q))) {
      const connus = new Set(this.b.comptes.values());
      for (const l of this.table(m[1]).lignes) if (l[m[2]] != null && !connus.has(l[m[2]] as string)) {
        this.modifier(m[1], "UPDATE");
        l[m[2]] = null;
        this.b.avertissements.push(`${m[1]}.${m[2]} : compte absent`);
      }
      return;
    }
    if ((m = /IF EXISTS \(SELECT 1 FROM public\."(\w+)" AS t WHERE t\."(\w+)" IS NOT NULL AND NOT EXISTS .* THEN RAISE EXCEPTION '([^']*(?:''[^']*)*)'/.exec(q))) {
      const connus = new Set(this.b.comptes.values());
      if (this.table(m[1]).lignes.some((l) => !connus.has(l[m![2]] as string))) throw new Error(m[3]);
      return;
    }
    if ((m = /BEGIN (ALTER TABLE public\."\w+" VALIDATE CONSTRAINT "\w+"); EXCEPTION WHEN foreign_key_violation THEN RAISE WARNING/.exec(q))) {
      try {
        this.exec(m[1]);
      } catch (e) {
        this.b.avertissements.push((e as Error).message);
      }
      return;
    }
    if ((m = /^DO \$bloc\$ BEGIN RAISE WARNING '((?:[^']|'')*)'; END \$bloc\$$/.exec(q))) return void this.b.avertissements.push(m[1]);
    throw new Error(`bloc inconnu : ${q.slice(0, 200)}`);
  }
}

/** Execute tout le SQL ; une erreur avant COMMIT laisse la base comme avant. */
function executer(base: Base, sql: string): Base {
  assert.ok(sql.includes("\\set ON_ERROR_STOP on"));
  const essai = structuredClone(base);
  Object.setPrototypeOf(essai, Base.prototype);
  const moteur = new Moteur(essai);
  for (const q of instructions(sql)) {
    try {
      moteur.exec(q);
    } catch (e) {
      throw new Error(`${(e as Error).message}\n     instruction : ${q.slice(0, 140)}`);
    }
  }
  return essai;
}

// ---------------------------------------------------------------------------
// Une sauvegarde qui contient tous les cas difficiles
// ---------------------------------------------------------------------------
const ANCIEN = "11111111-1111-4111-8111-111111111111";
const PARTI = "22222222-2222-4222-8222-222222222222";
const NOUVEAU = "33333333-3333-4333-8333-333333333333";
const col = (name: string, type: string, o: Record<string, unknown> = {}) => ({ name, type, not_null: false, default: null, identity: null, generated: false, ...o });
const regle = (name: string, using: string, o: Record<string, unknown> = {}) => ({ name, permissive: "PERMISSIVE", cmd: "SELECT", roles: ["authenticated"], using, check: null, ...o });
const lignesJournal = [{ id: 7, action: "view" }, { id: 9, action: "export" }];
const sauvegarde = () => ({
  format: "mapa-backup-v1",
  created_at: "2026-12-28T01:00:00.000Z",
  catalog: {
    version: 2,
    generated_at: "2026-12-28T01:00:00Z",
    extensions: [{ name: "pgcrypto", schema: "extensions" }],
    types: [
      { name: "etat_bien", kind: "e", labels: ["a_vendre", "l'autre"], base: null, not_null: false, default: null, checks: [] },
      { name: "courriel", kind: "d", labels: [], base: "text", not_null: false, default: null, checks: ["CHECK ((length(VALUE) > 3))"] },
    ],
    sequences: [{ name: "biens_id_seq", last_value: 1, identity: false, owner_table: "biens", owner_column: "id" }, { name: "journal_id_seq", last_value: 9, identity: true, owner_table: "journal", owner_column: "id" }],
    functions: [
      { name: "biens_visibles", signature: 'public."biens_visibles"()', def: "CREATE OR REPLACE FUNCTION public.biens_visibles()\n RETURNS SETOF biens\n LANGUAGE sql\nAS $function$ SELECT * FROM public.biens; $function$\n", relations: ["biens"] },
      { name: "is_mapa_admin", signature: 'public."is_mapa_admin"()', def: "CREATE OR REPLACE FUNCTION public.is_mapa_admin()\n RETURNS boolean\n LANGUAGE sql\nAS $function$ SELECT auth.uid() IS NOT NULL; $function$\n", relations: [] },
      { name: "forme_ok", signature: 'public."forme_ok"(p text)', def: "CREATE OR REPLACE FUNCTION public.forme_ok(p text)\n RETURNS boolean\n LANGUAGE sql\nAS $function$ SELECT p <> ''; $function$\n", relations: [] },
      { name: "journal_verrou", signature: 'public."journal_verrou"()', def: "CREATE OR REPLACE FUNCTION public.journal_verrou()\n RETURNS trigger\n LANGUAGE plpgsql\nAS $function$ BEGIN RAISE EXCEPTION 'non'; END; $function$\n", relations: [] },
    ],
    views: [
      { name: "a_resume", def: " SELECT total FROM z_biens_publics;", options: [], relations: ["z_biens_publics"] },
      { name: "z_biens_publics", def: " SELECT id, total FROM biens;", options: ["security_invoker=true"], relations: [] },
    ],
    triggers: [{ table: "journal", name: "journal_sans_changement", def: "CREATE TRIGGER journal_sans_changement BEFORE UPDATE OR DELETE ON public.journal FOR EACH ROW EXECUTE FUNCTION journal_verrou()", enabled: "O" }],
    grants: [
      { kind: "TABLE", name: 'public."biens"', column: null, role: "service_role", privileges: ["SELECT", "INSERT", "MAINTAIN"] },
      { kind: "TABLE", name: 'public."biens"', column: "prix", role: "anon", privileges: ["SELECT"] },
      { kind: "TABLE", name: 'public."journal"', column: null, role: "service_role", privileges: ["SELECT"] },
      { kind: "ROUTINE", name: 'public."is_mapa_admin"()', column: null, role: "authenticated", privileges: ["EXECUTE"] },
    ],
    storage_buckets: [{ id: "documents", public: false }, { id: "photos", public: true }],
    storage_policies: [
      regle("photos_lecture", "(bucket_id = 'photos'::text)", { roles: ["public"] }),
      regle("documents_lecture_ouverte", "(bucket_id = 'documents'::text)", { roles: ["public"] }),
      regle("documents_admin", "((bucket_id = 'documents'::text) AND is_mapa_admin())", { cmd: "ALL" }),
    ],
    auth_users: [{ id: ANCIEN, email: "agent@domaine-test.lu" }, { id: PARTI, email: "parti@domaine-test.lu" }],
    not_covered: [],
    tables: [
      {
        name: "biens", rls: true, force_rls: false, primary_key: ["id"],
        columns: [col("id", "bigint", { not_null: true, default: "nextval('biens_id_seq'::regclass)" }), col("etat", "etat_bien", { default: "'a_vendre'::etat_bien" }), col("prix", "numeric"), col("frais", "numeric"), col("total", "numeric", { generated: true, default: "(prix + frais)" }), col("cree_par", "uuid")],
        constraints: [{ name: "biens_auteur", type: "f", def: "FOREIGN KEY (cree_par) REFERENCES auth.users(id) ON DELETE SET NULL" }, { name: "biens_pkey", type: "p", def: "PRIMARY KEY (id)" }],
        indexes: ["CREATE INDEX biens_prix ON public.biens USING btree (prix)"],
        policies: [regle("biens_admin", "( SELECT is_mapa_admin() AS is_mapa_admin)", { cmd: "ALL", check: "is_mapa_admin()" }), regle("biens_public", "true", { roles: ["public"] })],
      },
      {
        name: "contacts", rls: true, force_rls: false, primary_key: ["id"],
        columns: [col("id", "uuid", { not_null: true, default: "gen_random_uuid()" }), col("email", "courriel"), col("bien", "bigint"), col("lien", "text")],
        constraints: [{ name: "contacts_pkey", type: "p", def: "PRIMARY KEY (id)" }, { name: "contacts_bien", type: "f", def: "FOREIGN KEY (bien) REFERENCES biens(id)" }, { name: "contacts_forme", type: "c", def: "CHECK (forme_ok((email)::text)) NOT VALID" }],
        indexes: [], policies: [],
      },
      { name: "journal", rls: true, force_rls: false, primary_key: ["id"], columns: [col("id", "bigint", { not_null: true, identity: "a" }), col("action", "text", { not_null: true })], constraints: [{ name: "journal_pkey", type: "p", def: "PRIMARY KEY (id)" }], indexes: [], policies: [] },
      { name: "menus", rls: true, force_rls: false, primary_key: ["user_id"], columns: [col("user_id", "uuid", { not_null: true }), col("layout", "jsonb", { not_null: true })], constraints: [{ name: "menus_pkey", type: "p", def: "PRIMARY KEY (user_id)" }, { name: "menus_user", type: "f", def: "FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE" }], indexes: [], policies: [] },
    ],
  },
  data: {
    biens: [{ id: 1, etat: "l'autre", prix: 10, frais: 2, total: 12, cree_par: ANCIEN }, { id: 5, etat: null, prix: 1, frais: 1, total: 2, cree_par: PARTI }],
    contacts: [{ id: "c1", email: "personne@domaine-test.lu", bien: 1, lien: "https://dutfkblygfvhhwpzxmfz.supabase.co/x; fin" }],
    journal: lignesJournal,
    menus: [{ user_id: ANCIEN, layout: { a: "$mapa_json$" } }],
  } as Record<string, Ligne[]>,
});
const baseVide = () => {
  const b = new Base();
  b.comptes.set("agent@domaine-test.lu", NOUVEAU);
  return b;
};

await test("base vide : tout revient, structure, lignes, calculs, droits et regles", () => {
  const b = executer(baseVide(), restoreSql(sauvegarde()));
  assert.deepEqual([...b.tables].map(([n, t]) => [n, t.lignes.length]), [["biens", 2], ["contacts", 1], ["journal", 2], ["menus", 1]]);
  assert.deepEqual([...b.vues], ["z_biens_publics", "a_resume"]);
  assert.ok(b.fonctions.has("biens_visibles") && b.index.has("biens_prix"));
  assert.ok([...b.tables.values()].every((t) => t.rls));
  assert.equal(b.tables.get("biens")!.regles.size, 2);
  assert.ok(b.tables.get("journal")!.declencheurs.get("journal_sans_changement")!.actif, "le journal reste verrouille");
});

await test("comptes de connexion : relies par e-mail, un compte parti est vide avec un avertissement", () => {
  const b = executer(baseVide(), restoreSql(sauvegarde()));
  assert.equal(b.tables.get("menus")!.lignes[0].user_id, NOUVEAU);
  assert.deepEqual(b.tables.get("biens")!.lignes.map((l) => l.cree_par), [NOUVEAU, null]);
  assert.ok(b.avertissements.some((a) => a.includes("biens.cree_par")));
  assert.throws(() => executer(new Base(), restoreSql(sauvegarde())), /compte/i, "sans compte admin : arret avec une explication");
  const force = executer(Object.assign(new Base(), { comptes: new Map([["autre@domaine-test.lu", NOUVEAU]]) }), restoreSql(sauvegarde(), { comptes: [[ANCIEN, NOUVEAU]] }));
  assert.equal(force.tables.get("menus")!.lignes[0].user_id, NOUVEAU, "--compte ancien=nouveau");
});

await test("droits : ceux de la sauvegarde seulement, le visiteur anonyme ne gagne rien", () => {
  const b = executer(baseVide(), restoreSql(sauvegarde()));
  assert.deepEqual([...b.droits.get("biens")!].sort(), ["anon:SELECT(prix)", "service_role:INSERT", "service_role:SELECT"]);
  assert.deepEqual([...b.droits.get("contacts")!], []);
  assert.deepEqual([...b.droits.get("journal")!], ["service_role:SELECT"]);
  assert.deepEqual([...b.droits.get("z_biens_publics")!], []);
  assert.deepEqual([...b.droits.get("is_mapa_admin()")!], ["authenticated:EXECUTE"]);
  assert.deepEqual([...b.droits.get("journal_verrou()")!], []);
});

await test("stockage : aucune lecture ouverte sur un espace prive n'est remise", () => {
  const b = executer(baseVide(), restoreSql(sauvegarde()));
  assert.deepEqual([...b.stockage.keys()].sort(), ["documents_admin", "photos_lecture"]);
});

await test("compteurs : le prochain numero ne retombe pas sur une ligne restauree", () => {
  const b = executer(baseVide(), restoreSql(sauvegarde()));
  assert.equal(b.sequences.get("biens_id_seq"), 5, "ligne ajoutee pendant la sauvegarde : 5, pas 1");
  assert.equal(b.sequences.get("journal_id_seq"), 9);
});

await test("lien casse par une ligne arrivee pendant la sauvegarde : avertissement, pas d'arret", () => {
  const s = sauvegarde();
  s.data.contacts.push({ id: "c2", email: "autre@domaine-test.lu", bien: 99, lien: null });
  const b = executer(baseVide(), restoreSql(s));
  assert.equal(b.tables.get("contacts")!.lignes.length, 2);
  assert.ok(b.avertissements.some((a) => /contacts/.test(a)));
});

await test("ligne lue deux fois pendant la sauvegarde : gardee une fois", () => {
  const s = sauvegarde();
  s.data.journal = [...lignesJournal, lignesJournal[0]];
  assert.equal(executer(baseVide(), restoreSql(s)).tables.get("journal")!.lignes.length, 2);
});

await test("une regle d'acces impossible arrete tout : jamais une base ouverte ou a moitie fermee", () => {
  const s = sauvegarde();
  s.catalog.functions = s.catalog.functions.filter((f) => f.name !== "is_mapa_admin");
  s.catalog.grants = s.catalog.grants.filter((g) => g.kind !== "ROUTINE");
  assert.throws(() => executer(baseVide(), restoreSql(s)), /is_mapa_admin/);
});

await test("base deja preparee : seulement les lignes, declencheurs et liens remis, aucun doublon", () => {
  const s = sauvegarde();
  const prete = executer(baseVide(), restoreSql({ ...s, data: {} }));
  prete.avertissements = [];
  const sql = restoreSql(s, { donneesSeulement: true });
  assert.ok(!/CREATE (TABLE|TYPE|VIEW|POLICY|SEQUENCE|OR REPLACE)/.test(sql));
  const b = executer(prete, sql);
  assert.deepEqual([...b.tables.values()].map((t) => t.lignes.length), [2, 1, 2, 1]);
  assert.ok(b.tables.get("journal")!.declencheurs.get("journal_sans_changement")!.actif);
  for (const [nom, t] of prete.tables) assert.deepEqual([...b.tables.get(nom)!.contraintes.keys()].sort(), [...t.contraintes.keys()].sort(), nom);
  assert.equal(b.tables.get("menus")!.lignes[0].user_id, NOUVEAU);
  assert.throws(() => executer(b, sql), /contient deja des lignes/, "relance : refus, pas de doublon");
  assert.deepEqual([...executer(b, restoreSql(s, { donneesSeulement: true, viderAvant: true })).tables.values()].map((t) => t.lignes.length), [2, 1, 2, 1]);
});

await test("base non vide sans l'option : refus des la premiere table", () => {
  const b = executer(baseVide(), restoreSql(sauvegarde()));
  assert.throws(() => executer(b, restoreSql(sauvegarde())), /already exists/);
});

await test("nouvelle adresse Supabase : liens des fichiers changes dans les lignes", () => {
  const b = executer(baseVide(), restoreSql(sauvegarde(), { nouvelleAdresse: "https://nouveau.supabase.co" }));
  assert.equal(b.tables.get("contacts")!.lignes[0].lien, "https://nouveau.supabase.co/x; fin");
  assert.throws(() => restoreSql(sauvegarde(), { nouvelleAdresse: "nouveau" }), /adresse/);
});

/** La meme sauvegarde, telle qu'elle est faite tant que le SQL 80b n'est pas lance. */
const ancienne = () => {
  const s = sauvegarde();
  const { tables, generated_at } = s.catalog;
  return {
    ...s,
    catalog: {
      generated_at,
      sequences: s.catalog.sequences.map(({ name, last_value }) => ({ name, last_value })),
      tables: tables.map((t) => ({
        name: t.name, rls: t.rls, primary_key: t.primary_key, indexes: t.indexes, policies: t.policies,
        columns: t.columns.map((c) => ({ name: c.name, type: c.type === "courriel" || c.type === "etat_bien" ? "text" : c.type, not_null: c.not_null, default: c.name === "etat" ? null : c.default, identity: c.identity })),
        constraints: t.constraints.filter((c) => c.type !== "c"),
      })),
    },
  };
};

await test("ancienne sauvegarde : lignes remises, public ferme, regles manquantes signalees", () => {
  const b = executer(baseVide(), restoreSql(ancienne(), { comptes: [[ANCIEN, NOUVEAU]] }));
  assert.deepEqual([...b.tables.values()].map((t) => t.lignes.length), [2, 1, 2, 1]);
  assert.ok(b.tables.get("biens")!.colonnes.find((c) => c.nom === "total")!.calculee, "colonne calculee reconnue");
  assert.ok(b.avertissements.some((a) => a.includes("biens_admin")));
  for (const [nom, d] of b.droits) assert.ok(![...d].some((x) => /^(anon|PUBLIC):/.test(x)), `${nom} ouvert au public`);
  assert.throws(() => executer(baseVide(), restoreSql(ancienne())), /--compte/, "ancien compte inconnu : arret avec la marche a suivre");
});

await test("SQL 80b : lecture seule, serveur seulement, essaye avant d'etre valide", () => {
  const sql = read("supabase/manual/80b_catalogue_de_sauvegarde_complet.sql");
  const corps = sql.replace(/^--.*$/gm, "");
  assert.ok(!/\b(DROP|TRUNCATE|DELETE FROM|INSERT INTO|UPDATE \w|ALTER TABLE)\b/.test(corps), "ce SQL ne modifie rien");
  assert.match(corps, /SECURITY DEFINER\s+SET search_path = pg_catalog, public/);
  assert.match(corps, /REVOKE ALL ON FUNCTION public\.mapa_backup_catalog\(\) FROM PUBLIC, anon, authenticated;/);
  const essai = corps.indexOf("PERFORM public.mapa_backup_catalog()");
  assert.ok(essai > 0 && essai < corps.indexOf("COMMIT;"), "appel d'essai avant le COMMIT");
  for (const cle of ["version", "extensions", "types", "functions", "views", "triggers", "grants", "storage_policies", "storage_buckets", "auth_users", "not_covered", "force_rls", "generated", "relations", "tables", "sequences", "generated_at"]) assert.ok(corps.includes(`'${cle}'`), cle);
});

await test("journal de la nuit : dit si la structure est complete ou partielle", async () => {
  const { structureDe } = (await import("../lib/backup/export")) as unknown as { structureDe: (c: unknown) => string };
  assert.equal(structureDe(sauvegarde().catalog), "complete");
  assert.equal(structureDe(ancienne().catalog), "partielle");
  assert.equal(structureDe({ ...sauvegarde().catalog, not_covered: ["vue_materialisee x"] }), "partielle");
  assert.ok(read("lib/backup/nightly.ts").includes("structure=${structureDe("));
});

await test("lancement : production et effacement proteges, avertissements montres, mode d'emploi present", () => {
  assert.ok(source.includes("if (target.includes(PRODUCTION_REF))") && source.includes("--vider-avant est interdit sur la base de production"));
  assert.ok(/if \(viderAvant && !target\)/.test(source) && source.includes("VIDER PUIS RESTAURER"));
  assert.ok(source.includes("VERBOSITY terse") && /WARNING/.test(source));
  const doc = read("docs/sauvegarde.md");
  for (const mot of ["--donnees-seulement", "--restaurer", "MAPA_CIBLE_CLE_SERVICE", "--compte", "80b"]) assert.ok(doc.includes(mot), mot);
  assert.ok(!read("docs/securite/plan-de-reprise.md").includes("ils ne sont pas dans la sauvegarde de nuit"));
});

console.log(`${reussis} reussis, ${echecs} echoues`);
process.exit(echecs ? 1 : 0);
