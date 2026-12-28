// Restauration d'une sauvegarde nocturne chiffree (oct. 2026, refaite le
// 28 dec. 2026 : audit, E3 et D36).
//
// Dechiffre (AES-256-GCM, BACKUP_ENCRYPTION_KEY), decompresse, produit le SQL
// de restauration, puis l'execute avec psql dans la base DESIGNEE. Jamais dans
// la base de production sans une confirmation tapee.
// Mode d'emploi pas a pas : docs/sauvegarde.md.
//
// Usage (depuis la racine du depot, Terminal.app) :
//   node --import tsx scripts/restore-backup.mjs --latest --sql-out ~/restauration.sql
//   read -s "RESTORE_DB_URL?Adresse : " && export RESTORE_DB_URL
//   node --import tsx scripts/restore-backup.mjs --latest
// Quelle sauvegarde : --latest | --key <objet R2> | --file <chemin local>.
// --latest prend la derniere sauvegarde relue la nuit meme (avec son resume).
// Quoi faire :
//   --sql-out <fichier>      ecrit le SQL sans toucher a aucune base. Jamais
//                            dans le dossier d'un projet : refuse.
//   RESTORE_DB_URL           adresse de la base ou executer le SQL avec psql.
//                            La base doit etre VIDE (aucune table dans le schema
//                            public). --target <adresse> marche aussi, mais
//                            seulement sans mot de passe.
//   --donnees-seulement      base DEJA PREPAREE : la structure n'est pas
//                            touchee, seules les lignes sont remises. Refus si
//                            une table contient deja une ligne.
//   --vider-avant            avec le precedent : vide d'abord ces tables
//                            (interdit sur la base de production).
//   --compte ancien=nouveau  relie un ancien compte de connexion (identifiant
//                            uuid) a un nouveau. Peut se repeter. Inutile si le
//                            compte a ete recree avec la meme adresse e-mail.
//   --nouvelle-adresse <https://...supabase.co>  remplace, dans les lignes,
//                            l'adresse de l'ancien projet (liens des photos).
// psql : /opt/homebrew/opt/libpq/bin/psql par defaut (brew install libpq),
// ou PSQL_BIN=/chemin/psql.
//
// Tout se fait en UNE operation : une erreur annule tout, la base reste comme
// avant. Seules les regles du stockage viennent apres, une par une.
// Controle : scripts/test-audit-6-restauration.mts (fausse base en memoire).

import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { readFile, writeFile, mkdtemp, rm, access } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { gunzipSync } from "node:zlib";
import { createInterface } from "node:readline/promises";
import { environnementPg, lireCible, refuserDansUnProjet } from "./restauration/outils-pg.mjs";

const execFileP = promisify(execFile);
const PRODUCTION_REF = "dutfkblygfvhhwpzxmfz";
const PROD_CONFIRMATION = `RESTAURER EN PRODUCTION ${PRODUCTION_REF}`;
const NON_EMPTY_CONFIRMATION = "RESTAURER DANS UNE BASE NON VIDE";
const VIDER_CONFIRMATION = "VIDER PUIS RESTAURER";
const DEFAULT_PSQL = "/opt/homebrew/opt/libpq/bin/psql";
/** Espaces jamais lisibles par le public, quoi que dise la sauvegarde. */
const TOUJOURS_PRIVES = ["documents", "conformite", "offmarket-photos"];
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

function arg(name) {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : undefined;
}
const flag = (name) => process.argv.includes(`--${name}`);
const log = (m) => console.log(`[restauration] ${m}`);
/** Retire le mot de passe de toute adresse de base contenue dans un texte. */
export const mask = (text) => String(text).replace(/(postgres(?:ql)?:\/\/[^:\s@/]+:)\S*@/g, "$1***@");
const ident = (s) => `"${String(s).replace(/"/g, '""')}"`;
const lit = (s) => (s === null || s === undefined ? "NULL" : `'${String(s).replace(/'/g, "''")}'`);
const pub = (nom) => `public.${ident(nom)}`;
/** Texte d'un RAISE : apostrophes doublees, % neutralises. */
const msg = (s) => lit(String(s).replace(/%/g, "%%"));

async function loadEncrypted() {
  const file = arg("file");
  if (file) return readFile(file);
  const { getBackupFromR2, listBackupR2Objects, isBackupR2Configured } = await import("../lib/r2.ts");
  if (!isBackupR2Configured()) throw new Error("R2 non configure (.env.local : R2_ACCOUNT_ID, R2_BACKUP_*).");
  let key = arg("key");
  if (!key && flag("latest")) {
    const { derniereBonne } = await import("../lib/backup/rotation.ts");
    const { cle, ignorees } = derniereBonne(await listBackupR2Objects("backups/nightly/"));
    if (ignorees) log(`ATTENTION : ${ignorees} fichier(s) plus recent(s) sans resume (.counts.json), jamais relu(s) ou abime(s) : non pris. En choisir un : --key.`);
    if (!cle) throw new Error("aucune sauvegarde nocturne verifiee dans R2.");
    key = cle;
  }
  if (!key) throw new Error("indiquer --file, --key ou --latest.");
  log(`lecture de ${key}`);
  return getBackupFromR2(key);
}

function dollarTag(json) {
  let tag = "mapa_json";
  while (json.includes(`$${tag}$`)) tag += "_x";
  return `$${tag}$`;
}

/**
 * Colonne calculee par la base (GENERATED ... STORED). Une sauvegarde faite
 * avant le SQL 80b ne le dit pas : on la reconnait a sa formule, qui cite une
 * autre colonne de la table (interdit pour une simple valeur par defaut).
 */
function estCalculee(table, c) {
  if (typeof c.generated === "boolean") return c.generated;
  if (!c.default || c.identity) return false;
  const mots = new Set(c.default.replace(/'(?:[^']|'')*'/g, "").replace(/::"?\w+"?/g, "").match(/\b[A-Za-z_]\w*\b(?!\s*[(.])/g) ?? []);
  return table.columns.some((x) => x.name !== c.name && mots.has(x.name));
}

/** Une ligne lue deux fois (table modifiee pendant la nuit) n'est gardee qu'une fois. */
function sansDoublon(table, lignes) {
  if (!table.primary_key?.length) return lignes;
  return [...new Map(lignes.map((l) => [JSON.stringify(table.primary_key.map((k) => l[k])), l])).values()];
}

/** Vues dans l'ordre : une vue vient apres celles qu'elle lit. */
function ordonner(vues) {
  const faites = [];
  const visiter = (v, chemin) => {
    if (faites.includes(v) || chemin.includes(v)) return;
    for (const nom of v.relations ?? []) {
      const dont = vues.find((x) => x.name === nom);
      if (dont) visiter(dont, [...chemin, v]);
    }
    faites.push(v);
  };
  for (const v of vues) visiter(v, []);
  return faites;
}

const regleSql = (p, cible) => {
  const roles = (p.roles ?? []).map((r) => (r === "public" ? "public" : ident(r))).join(", ") || "public";
  return `CREATE POLICY ${ident(p.name)} ON ${cible} AS ${p.permissive} FOR ${p.cmd} TO ${roles}${p.using ? ` USING (${p.using})` : ""}${p.check ? ` WITH CHECK (${p.check})` : ""}`;
};
/** Essaie une instruction ; si elle est refusee, un avertissement et on continue. */
const siPossible = (sql, texte) => `DO $bloc$ BEGIN EXECUTE ${lit(sql)}; EXCEPTION WHEN OTHERS THEN RAISE WARNING ${msg(texte).slice(0, -1)} (%)', SQLERRM; END $bloc$;`;

/** Regle du stockage qui ouvrirait un espace prive (meme critere que le SQL 80). */
function ouvreUnEspacePrive(p, espaces) {
  const cond = `${p.using ?? ""} ${p.check ?? ""}`;
  if (p.permissive !== "PERMISSIVE" || /is_mapa_admin/i.test(cond)) return false;
  if (!(p.roles ?? []).some((r) => ["public", "anon", "authenticated"].includes(r))) return false;
  const prives = new Set([...TOUJOURS_PRIVES, ...espaces.filter((e) => !e.public).map((e) => e.id)]);
  const cites = [...new Set([...prives, ...espaces.map((e) => e.id)])].filter((id) => cond.includes(`'${id}'`));
  return !cites.length || cites.some((id) => prives.has(id));
}

/**
 * SQL complet de restauration a partir du contenu dechiffre.
 * options : donneesSeulement, viderAvant, comptes [[ancien, nouveau]],
 * nouvelleAdresse. Une sauvegarde faite avant le SQL 80b (catalogue sans
 * version) reste lisible : ses fonctions, droits et vues n'y sont pas.
 */
export function restoreSql(payload, options = {}) {
  if (payload?.format !== "mapa-backup-v1") throw new Error("format de sauvegarde inconnu.");
  const { donneesSeulement = false, viderAvant = false, comptes = [], nouvelleAdresse } = options;
  if (viderAvant && !donneesSeulement) throw new Error("--vider-avant va avec --donnees-seulement.");
  if (nouvelleAdresse && !/^https:\/\/[a-z0-9.-]+$/.test(nouvelleAdresse)) throw new Error("nouvelle adresse invalide (attendu : https://<projet>.supabase.co, sans barre finale).");
  for (const [a, b] of comptes) if (!UUID.test(a) || !UUID.test(b)) throw new Error("--compte attend ancien=nouveau, deux identifiants uuid.");

  const cat = payload.catalog;
  const complet = cat.version === 2;
  const tables = cat.tables.map((t) => ({ ...t, columns: t.columns.map((c) => ({ ...c, calculee: estCalculee(t, c) })) }));
  const lignesDe = new Map(tables.map((t) => [t.name, sansDoublon(t, payload.data[t.name] ?? [])]));
  // Compteur d'une colonne a numero automatique : cree avec sa table.
  const identites = new Set(tables.flatMap((t) => t.columns.filter((c) => c.identity).map((c) => `${t.name}_${c.name}_seq`)));
  const sequences = (cat.sequences ?? []).filter((s) => !(s.identity ?? identites.has(s.name)));
  const contraintes = tables.flatMap((t) => (t.constraints ?? []).map((c) => ({ ...c, table: t.name, nonValide: / NOT VALID$/.test(c.def) })));
  const liens = contraintes.filter((c) => c.type === "f");

  const out = ["-- Restauration MAPA Property", `-- sauvegarde du ${payload.created_at}`, "\\set ON_ERROR_STOP on"];
  // Messages courts : une erreur ne recopie pas le contenu des lignes.
  out.push("\\set VERBOSITY terse", "BEGIN;", "SET LOCAL statement_timeout = 0;", "SET LOCAL search_path = pg_catalog, public;", "SET LOCAL check_function_bodies = off;");

  // --- 1. Structure (base vide) ou mise en attente des liens (base preparee) ---
  const fonctions = cat.functions ?? [];
  const nomsVues = new Set((cat.views ?? []).map((v) => v.name));
  const etape = (f) => ((f.relations ?? []).some((r) => nomsVues.has(r)) ? 3 : (f.relations ?? []).length ? 2 : 1);
  const creerFonctions = (n) => fonctions.filter((f) => etape(f) === n).forEach((f) => out.push(`${f.def.trimEnd()};`));
  if (donneesSeulement) {
    if (!viderAvant) for (const t of tables) out.push(`DO $bloc$ BEGIN IF EXISTS (SELECT 1 FROM ${pub(t.name)}) THEN RAISE EXCEPTION ${msg(`la table ${t.name} contient deja des lignes : rien n'a ete restaure`)}; END IF; END $bloc$;`);
    for (const t of tables) out.push(`ALTER TABLE ${pub(t.name)} DISABLE TRIGGER USER;`);
    for (const c of contraintes) if (c.type === "f" || (c.type === "c" && c.nonValide)) out.push(`ALTER TABLE ${pub(c.table)} DROP CONSTRAINT IF EXISTS ${ident(c.name)};`);
    if (viderAvant) out.push(`TRUNCATE ${tables.map((t) => pub(t.name)).join(", ")};`);
  } else {
    for (const e of cat.extensions ?? []) {
      if (e.name === "plpgsql") continue;
      if (!["public", "pg_catalog", "extensions"].includes(e.schema)) out.push(siPossible(`CREATE SCHEMA IF NOT EXISTS ${ident(e.schema)}`, `schema ${e.schema} non cree`));
      out.push(siPossible(`CREATE EXTENSION IF NOT EXISTS ${ident(e.name)} WITH SCHEMA ${ident(e.schema)}`, `extension ${e.name} non activee`));
    }
    for (const t of cat.types ?? []) if (t.kind === "e") out.push(`CREATE TYPE ${pub(t.name)} AS ENUM (${t.labels.map(lit).join(", ")});`);
    for (const t of cat.types ?? []) if (t.kind === "d") out.push(`CREATE DOMAIN ${pub(t.name)} AS ${t.base}${t.default ? ` DEFAULT ${t.default}` : ""}${t.not_null ? " NOT NULL" : ""}${t.checks.map((c) => ` ${c}`).join("")};`);
    for (const s of sequences) out.push(`CREATE SEQUENCE ${pub(s.name)};`);
    creerFonctions(1);
    for (const t of tables) {
      const cols = t.columns.map((c) => {
        const parts = [ident(c.name), c.type];
        if (c.identity === "a") parts.push("GENERATED ALWAYS AS IDENTITY");
        else if (c.identity === "d") parts.push("GENERATED BY DEFAULT AS IDENTITY");
        else if (c.calculee) parts.push(`GENERATED ALWAYS AS (${c.default}) STORED`);
        else if (c.default) parts.push(`DEFAULT ${c.default}`);
        if (c.not_null) parts.push("NOT NULL");
        return `  ${parts.join(" ")}`;
      });
      out.push(`CREATE TABLE ${pub(t.name)} (\n${cols.join(",\n")}\n);`);
    }
  }

  // --- 2. Lignes, par paquets de 500, colonnes nommees (sans les calculees) ---
  for (const t of tables) {
    const lignes = lignesDe.get(t.name);
    const colonnes = t.columns.filter((c) => !c.calculee).map((c) => ident(c.name)).join(", ");
    const overriding = t.columns.some((c) => c.identity === "a") ? " OVERRIDING SYSTEM VALUE" : "";
    for (let i = 0; i < lignes.length; i += 500) {
      let json = JSON.stringify(lignes.slice(i, i + 500));
      if (nouvelleAdresse) json = json.replaceAll(`https://${PRODUCTION_REF}.supabase.co`, nouvelleAdresse);
      const tag = dollarTag(json);
      out.push(`INSERT INTO ${pub(t.name)} (${colonnes})${overriding} SELECT ${colonnes} FROM jsonb_populate_recordset(NULL::${pub(t.name)}, ${tag}${json}${tag}::jsonb);`);
    }
  }

  // --- 3. Comptes de connexion : recrees a la main dans la cible, donc avec
  // un autre identifiant. Relies par adresse e-mail, ou par --compte. ---
  const colonnesCompte = liens.flatMap((c) => {
    const m = /^FOREIGN KEY \("?([^",)]+)"?\) REFERENCES auth\.users\(id\)/.exec(c.def);
    return m ? [{ table: c.table, colonne: m[1], obligatoire: tables.find((t) => t.name === c.table).columns.find((x) => x.name === m[1])?.not_null }] : [];
  });
  if (colonnesCompte.length) {
    const utiles = new Set(colonnesCompte.flatMap((c) => lignesDe.get(c.table).map((l) => l[c.colonne])));
    const connus = (cat.auth_users ?? []).filter((u) => utiles.has(u.id) && u.email);
    out.push("CREATE TEMP TABLE mapa_comptes (ancien uuid PRIMARY KEY, nouveau uuid NOT NULL) ON COMMIT DROP;");
    for (const [a, b] of comptes) out.push(`INSERT INTO pg_temp.mapa_comptes VALUES (${lit(a)}, ${lit(b)}) ON CONFLICT DO NOTHING;`);
    if (connus.length) out.push(`INSERT INTO pg_temp.mapa_comptes SELECT v.ancien::uuid, u.id FROM (VALUES ${connus.map((u) => `(${lit(u.id)}, ${lit(u.email)})`).join(", ")}) AS v(ancien, courriel) JOIN auth.users u ON lower(u.email) = lower(v.courriel) ON CONFLICT DO NOTHING;`);
    for (const { table, colonne, obligatoire } of colonnesCompte) {
      const [t, c] = [pub(table), ident(colonne)];
      const perdu = `t.${c} IS NOT NULL AND NOT EXISTS (SELECT 1 FROM auth.users u WHERE u.id = t.${c})`;
      out.push(`UPDATE ${t} AS t SET ${c} = m.nouveau FROM pg_temp.mapa_comptes AS m WHERE t.${c} = m.ancien;`);
      if (obligatoire) out.push(`DO $bloc$ BEGIN IF EXISTS (SELECT 1 FROM ${t} AS t WHERE ${perdu}) THEN RAISE EXCEPTION ${msg(`table ${table} : compte de connexion absent de la base cible. Le creer d'abord dans Authentication avec la meme adresse e-mail, ou ajouter --compte ancien=nouveau. Rien n'a ete restaure.`)}; END IF; END $bloc$;`);
      else out.push(`DO $bloc$ DECLARE n bigint; BEGIN UPDATE ${t} AS t SET ${c} = NULL WHERE ${perdu}; GET DIAGNOSTICS n = ROW_COUNT; IF n > 0 THEN RAISE WARNING ${msg(`${table}.${colonne} : compte absent de la base cible, champ vide sur`).slice(0, -1)} % ligne(s)', n; END IF; END $bloc$;`);
    }
  }

  // --- 4. Compteurs. Le dernier numero est releve au debut de la sauvegarde :
  // une ligne ajoutee entre-temps peut le depasser. ---
  for (const s of sequences) {
    if (s.last_value === null || s.last_value === undefined) continue;
    const seq = lit(pub(s.name));
    out.push(`SELECT setval(${seq}, ${Number(s.last_value)});`);
    for (const t of tables) for (const c of t.columns) {
      if (/^nextval\('(?:public\.)?"?([^"']+)"?'/.exec(c.default ?? "")?.[1] !== s.name) continue;
      out.push(`SELECT setval(${seq}, GREATEST(${Number(s.last_value)}, COALESCE((SELECT max(${ident(c.name)}) FROM ${pub(t.name)}), 1)));`);
    }
  }
  // Colonnes a numero automatique (identity) : le compteur repart apres le
  // plus grand numero restaure, sinon le premier ajout echouerait.
  for (const t of tables) for (const c of t.columns) {
    if (c.identity !== "a" && c.identity !== "d") continue;
    out.push(`SELECT setval(pg_get_serial_sequence(${lit(pub(t.name))}, ${lit(c.name)}), COALESCE((SELECT max(${ident(c.name)}) FROM ${pub(t.name)}), 0) + 1, false);`);
  }

  // --- 5. Contraintes : cles primaires, uniques, verifications, puis liens ---
  const ajouter = (c) => out.push(`ALTER TABLE ${pub(c.table)} ADD CONSTRAINT ${ident(c.name)} ${c.def};`);
  if (donneesSeulement) contraintes.filter((c) => c.type === "c" && c.nonValide).forEach(ajouter);
  else for (const type of ["p", "u", "c", "x"]) contraintes.filter((c) => c.type === type).forEach(ajouter);
  for (const c of liens) {
    // Pose sans verifier, puis verifie : une ligne arrivee pendant la
    // sauvegarde peut citer une ligne absente. Signale, jamais bloquant.
    ajouter({ ...c, def: c.nonValide ? c.def : `${c.def} NOT VALID` });
    if (!c.nonValide) out.push(`DO $bloc$ BEGIN ALTER TABLE ${pub(c.table)} VALIDATE CONSTRAINT ${ident(c.name)}; EXCEPTION WHEN foreign_key_violation THEN RAISE WARNING ${msg(`${c.table} : une ligne cite un element absent (lien ${c.name}), a corriger a la main`)}; END $bloc$;`);
  }

  if (donneesSeulement) {
    for (const t of tables) out.push(`ALTER TABLE ${pub(t.name)} ENABLE TRIGGER USER;`);
  } else {
    for (const t of tables) for (const ix of t.indexes ?? []) out.push(`${ix};`);
    for (const s of sequences) if (s.owner_table) out.push(`ALTER SEQUENCE ${pub(s.name)} OWNED BY ${pub(s.owner_table)}.${ident(s.owner_column)};`);
    creerFonctions(2);
    for (const v of ordonner(cat.views ?? [])) out.push(`CREATE VIEW ${pub(v.name)}${v.options?.length ? ` WITH (${v.options.join(", ")})` : ""} AS ${v.def.trim().replace(/;$/, "")};`);
    creerFonctions(3);
    for (const g of cat.triggers ?? []) out.push(`${g.def};`);

    // --- 6. Acces. Fermer d'abord : Supabase donne tous les droits aux
    // nouvelles tables, puis seuls ceux de la sauvegarde sont rendus. ---
    for (const t of tables) {
      if (t.rls) out.push(`ALTER TABLE ${pub(t.name)} ENABLE ROW LEVEL SECURITY;`);
      if (t.force_rls) out.push(`ALTER TABLE ${pub(t.name)} FORCE ROW LEVEL SECURITY;`);
    }
    if (complet) {
      const tous = "PUBLIC, anon, authenticated, service_role";
      for (const x of [...tables, ...(cat.views ?? [])]) out.push(`REVOKE ALL ON TABLE ${pub(x.name)} FROM ${tous};`);
      for (const s of sequences) out.push(`REVOKE ALL ON SEQUENCE ${pub(s.name)} FROM ${tous};`);
      for (const f of fonctions) out.push(`REVOKE ALL ON ROUTINE ${f.signature} FROM ${tous};`);
      for (const g of cat.grants ?? []) {
        // MAINTAIN n'existe qu'a partir de Postgres 17, et le site n'en a pas besoin.
        const droits = g.privileges.filter((p) => p !== "MAINTAIN").join(", ");
        if (droits) out.push(`GRANT ${droits}${g.column ? ` (${ident(g.column)})` : ""} ON ${g.kind} ${g.name} TO ${g.role};`);
      }
      for (const t of tables) for (const p of t.policies ?? []) out.push(`${regleSql(p, pub(t.name))};`);
    } else {
      // Ancienne sauvegarde : les droits n'y sont pas. Le public reste ferme
      // jusqu'au passage des SQL du projet, qui rouvrent ce qui doit l'etre.
      for (const t of tables) out.push(`REVOKE ALL ON TABLE ${pub(t.name)} FROM PUBLIC, anon${t.rls ? "" : ", authenticated"};`);
      for (const t of tables) for (const p of t.policies ?? []) out.push(siPossible(regleSql(p, pub(t.name)), `regle ${p.name} non recreee, la table ${t.name} reste fermee`));
    }
  }
  for (const g of cat.triggers ?? []) {
    const etat = { D: "DISABLE", A: "ENABLE ALWAYS", R: "ENABLE REPLICA" }[g.enabled];
    if (etat) out.push(`ALTER TABLE ${pub(g.table)} ${etat} TRIGGER ${ident(g.name)};`);
  }

  // --- 7. Rien n'est valide si une table n'a pas toutes ses lignes ---
  for (const t of tables) out.push(`DO $bloc$ BEGIN IF (SELECT count(*) FROM ${pub(t.name)}) <> ${lignesDe.get(t.name).length} THEN RAISE EXCEPTION ${msg(`la table ${t.name} n'a pas toutes ses lignes : rien n'a ete restaure`)}; END IF; END $bloc$;`);
  out.push("COMMIT;");

  // --- 8. Regles du stockage, apres coup : absentes, l'espace reste ferme ---
  if (!donneesSeulement) {
    for (const p of cat.storage_policies ?? []) {
      if (ouvreUnEspacePrive(p, cat.storage_buckets ?? [])) out.push(`DO $bloc$ BEGIN RAISE WARNING ${msg(`stockage : la regle ${p.name} ouvrirait un espace prive, elle n'est pas remise`)}; END $bloc$;`);
      else out.push(siPossible(regleSql(p, "storage.objects"), `stockage : regle ${p.name} non recreee, a faire dans Storage, Policies`));
    }
  }
  out.push("NOTIFY pgrst, 'reload schema';");
  return out.join("\n") + "\n";
}

async function psqlBin() {
  const bin = process.env.PSQL_BIN?.trim() || DEFAULT_PSQL;
  await access(bin).catch(() => {
    throw new Error(`psql introuvable a ${bin} (brew install libpq, ou PSQL_BIN=/chemin/psql).`);
  });
  return bin;
}

async function confirm(expected, question) {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  const answer = await rl.question(`${question}\nTapez exactement : ${expected}\n> `);
  rl.close();
  if (answer.trim() !== expected) throw new Error("confirmation incorrecte, restauration annulee.");
}

async function main() {
  const target = lireCible(arg("target"), process.env.RESTORE_DB_URL);
  const sqlOut = arg("sql-out");
  if (sqlOut) await refuserDansUnProjet(sqlOut);
  const donneesSeulement = flag("donnees-seulement");
  const viderAvant = flag("vider-avant");
  if (viderAvant && !target) throw new Error("--vider-avant demande une base cible (RESTORE_DB_URL) : jamais dans un fichier SQL, qui pourrait etre lance ailleurs.");
  if (viderAvant && target.includes(PRODUCTION_REF)) throw new Error("--vider-avant est interdit sur la base de production.");
  const comptes = process.argv.flatMap((a, i) => (a === "--compte" ? [(process.argv[i + 1] ?? "").split("=")] : []));

  // Fichier de cles et modules du projet charges au lancement seulement,
  // jamais au simple import (tests) : audit du 28 dec. 2026, D36.
  const { config } = await import("dotenv");
  config({ path: join(dirname(fileURLToPath(import.meta.url)), "..", ".env.local"), quiet: true });
  const { decryptBackup, parseBackupKey } = await import("../lib/backup/crypto.ts");
  const key = parseBackupKey(process.env.BACKUP_ENCRYPTION_KEY);
  const text = gunzipSync(decryptBackup(await loadEncrypted(), key)).toString("utf8");
  let sql = text; // sauvegarde manuelle (.sql.gz.enc) : deja du SQL
  if (text.startsWith("{")) {
    const payload = JSON.parse(text);
    const tables = payload.catalog.tables.length;
    const rows = Object.values(payload.data).reduce((n, r) => n + r.length, 0);
    log(`sauvegarde du ${payload.created_at} : ${tables} tables, ${rows} lignes`);
    if (payload.catalog.version !== 2) log("ATTENTION : sauvegarde faite avant le SQL 80b. Fonctions, vues, declencheurs et droits n'y sont pas : suivre « Ancienne sauvegarde » dans docs/sauvegarde.md.");
    for (const x of payload.catalog.not_covered ?? []) log(`ATTENTION : non sauvegarde, a recreer a la main : ${x}`);
    sql = restoreSql(payload, { donneesSeulement, viderAvant, comptes, nouvelleAdresse: arg("nouvelle-adresse") });
  } else {
    log("sauvegarde manuelle (pg_dump)");
    if (donneesSeulement) throw new Error("--donnees-seulement ne marche qu'avec une sauvegarde de nuit.");
  }

  if (sqlOut) {
    await writeFile(sqlOut, sql, { mode: 0o600 });
    log(`SQL ecrit dans ${sqlOut} (aucune base modifiee). Il contient des donnees personnelles : le supprimer apres usage.`);
  }
  if (!target) {
    if (!sqlOut) log("aucune cible : mettre l'adresse dans RESTORE_DB_URL, ou indiquer --sql-out <fichier>.");
    return;
  }
  const bin = await psqlBin();
  if (target.includes(PRODUCTION_REF)) {
    await confirm(PROD_CONFIRMATION, "ATTENTION : la cible est la base de PRODUCTION.");
  }
  const env = environnementPg(target);
  const { stdout } = await execFileP(bin, ["-tAc", "select count(*) from pg_tables where schemaname = 'public'"], { env });
  const presentes = Number(stdout.trim());
  if (presentes > 0) {
    if (!donneesSeulement) throw new Error(`la base cible contient deja ${presentes} tables. Utiliser une base vide, ou --donnees-seulement si sa structure est deja prete.`);
    await confirm(viderAvant ? VIDER_CONFIRMATION : NON_EMPTY_CONFIRMATION, `La base cible contient deja ${presentes} tables dans le schema public.${viderAvant ? " Toutes leurs lignes vont etre EFFACEES, puis remplacees par la sauvegarde." : ""}`);
  } else if (donneesSeulement) throw new Error("la base cible est vide : relancer sans --donnees-seulement.");
  const dir = await mkdtemp(join(tmpdir(), "mapa-restauration-"));
  const file = join(dir, "restauration.sql");
  try {
    await writeFile(file, sql, { mode: 0o600 });
    log(`execution dans ${mask(target)}`);
    const { stderr } = await execFileP(bin, ["-v", "ON_ERROR_STOP=1", "-q", "-f", file], { env, maxBuffer: 1024 * 1024 * 64 });
    const avertissements = stderr.split("\n").filter((l) => l.includes("WARNING")).map((l) => l.replace(/^.*WARNING:\s*/, ""));
    for (const a of avertissements) log(`A VERIFIER : ${mask(a)}`);
    log(`restauration terminee, ${avertissements.length} point(s) a verifier.`);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main().catch((e) => {
    console.error(`[restauration] ECHEC : ${mask(e instanceof Error ? e.message : String(e))}`);
    process.exit(1);
  });
}
