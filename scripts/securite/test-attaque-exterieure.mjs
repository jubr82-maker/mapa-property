#!/usr/bin/env node
// Test d'attaque de l'exterieur (etape 1B, dec. 2026). A lancer par Julien
// dans Terminal.app, depuis le dossier du projet :
//   node scripts/securite/test-attaque-exterieure.mjs
//
// Le script se comporte comme un visiteur anonyme : il n'utilise que l'adresse
// de Supabase et la cle publique, celle que tout visiteur voit deja dans le
// site. Ces deux valeurs sont lues dans .env.local et jamais affichees.
//
// Pour chaque table : lire, ajouter, modifier, supprimer. Pour chaque fonction :
// appeler. Puis : creer un compte.
//
// AUCUNE DONNEE REELLE N'EST ABIMEE, meme si une porte est ouverte :
//   - ajout : une ligne visiblement fausse (texte TEST-ATTAQUE-MAPA) ; si elle
//     est acceptee, le script essaie de la retirer et dit comment faire sinon ;
//   - modification : sur une ligne visible du public, on reecrit la MEME valeur ;
//     si la porte est ouverte, seule sa date de mise a jour peut changer ;
//   - suppression : seulement la fausse ligne, ou une condition qui ne designe
//     aucune ligne (on verifie le droit, rien ne peut partir) ;
//   - fonctions : appelees en lecture seule (GET), la base refuse alors toute
//     ecriture, meme si la fonction est ouverte par erreur.
import { spawnSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

export const MARK = "TEST-ATTAQUE-MAPA";

/** Lectures attendues du public, et colonnes a demander si "tout" est refuse. */
export const PUBLIC_READ = {
  properties: "biens",
  properties_offmarket_public: "biens (vue publique off-market)",
  coups_de_coeur: "biens mis en avant",
  property_images: "photos",
  city_photos: "photos des communes",
  blog_posts: "articles",
  blog_standard_ending: "articles (fin commune)",
  faqs: "FAQ",
  reviews: "avis",
  commune_baseline: "communes",
  vdl_quartier_baseline: "communes (quartiers)",
  lu_market_prices_by_commune: "communes (prix)",
  interest_rates: "taux",
  site_content: "textes du site",
  site_design_tokens: "textes du site (couleurs)",
  listing_templates: "textes du site (partie commune des annonces)",
  city_experiences: "textes du site (pages villes)",
  property_searches: "recherches publiées",
  ordre_affichage: "ordre d'affichage des biens (identifiants et positions)",
};
/** Lignes que le public ne doit jamais voir dans une table pourtant publique. */
export const HIDDEN_ROWS = {
  properties: "is_published=is.false",
  blog_posts: "is_published=is.false",
  reviews: "is_published=is.false",
  faqs: "published=is.false",
  property_searches: "status=in.(draft,paused,withdrawn)",
  city_photos: "hidden=is.true",
};
/** Fonctions prevues pour le public, et reponse attendue avec une fausse valeur. */
export const PUBLIC_FUNCTIONS = {
  email_preferences_get: "lien personnel de préférences, faux lien : rien n'est rendu",
  email_preferences_set: "lien personnel de préférences",
  is_mapa_admin: "répond seulement « non » à un visiteur",
};

const EMAIL = "e2e.exemple117@domaine-test.lu";
/** Demandes completes : une regle d'ajout peut exiger un e-mail ou un statut. */
const FULL_ROWS = {
  leads: [{ first_name: MARK, email: EMAIL, message: MARK }, { last_name: MARK, email: EMAIL, message: MARK, type: "contact", lang: "fr", status: "new" }],
  arcova_waitlist: [{ full_name: MARK, email: EMAIL, reason: MARK }],
  nda_requests: [{ full_name: MARK, email: EMAIL }],
  mandate_requests: [{ last_name: MARK, email: EMAIL, mandate_type: MARK }],
  mandates_requests: [{ name: MARK, email: EMAIL }],
};
const COMMON_COLUMNS = ["name", "full_name", "last_name", "title", "title_fr", "message", "note", "notes", "label", "key", "action", "url", "commune", "city", "city_slug", "email", "detail", "author", "author_name", "slug", "kind", "event", "path", "reference", "value"];
/** Tables plus anciennes que les fichiers SQL du depot, ou creees sans "public." ecrit en clair. */
const OLD_TABLES = ["properties", "property_images", "properties_offmarket", "reviews", "blog_posts", "interest_rates", "leads", "mandats", "mandats_recherche", "estimations", "agency_admins", "arcova_requests", "tmp_property_images_import", "property_views_sauvegarde_20261005", "tracking_events_sauvegarde_20261005", "chatbot_logs_sauvegarde_20261005"];

// ------------------------------------------------------------ inventaire
/** Tables (avec leurs colonnes texte) et fonctions decrites par les fichiers SQL. */
export function inventoryFromSql(sources) {
  const tables = new Map(OLD_TABLES.map((t) => [t, []]));
  const functions = new Map();
  for (const raw of sources) {
    const sql = raw.replace(/--.*$/gm, "");
    for (const m of sql.matchAll(/CREATE\s+(?:TABLE|(?:OR\s+REPLACE\s+)?VIEW)\s+(?:IF\s+NOT\s+EXISTS\s+)?public\.(\w+)\s*(\(([\s\S]*?)\n\s*\))?/gi)) {
      const cols = [...(m[3] ?? "").matchAll(/^\s*(\w+)\s+(?:TEXT|VARCHAR)\b(?!\s*\[)/gim)].map((c) => c[1]).filter((c) => !/^(primary|unique|check|constraint|foreign)$/i.test(c));
      tables.set(m[1], [...new Set([...(tables.get(m[1]) ?? []), ...cols])]);
    }
    for (const m of sql.matchAll(/ALTER\s+TABLE\s+(?:IF\s+EXISTS\s+)?(?:ONLY\s+)?public\.(\w+)/gi)) if (!tables.has(m[1])) tables.set(m[1], []);
    for (const m of sql.matchAll(/CREATE\s+(?:OR\s+REPLACE\s+)?FUNCTION\s+public\.(\w+)\s*\(([^)]*)\)/gi)) {
      const args = m[2].split(",").map((a) => a.trim().split(/\s+/)).filter((a) => a.length >= 2);
      functions.set(m[1], args.map(([name, type]) => [name, type.toUpperCase()]));
    }
  }
  return { tables, functions };
}

const fakeArg = (type) => (type.endsWith("[]") ? "{}" : /^(INT|BIGINT|SMALLINT|NUMERIC)/.test(type) ? "1" : /^BOOL/.test(type) ? "false" : /^(DATE|TIMESTAMP)/.test(type) ? "2000-01-01" : /^JSON/.test(type) ? "{}" : /^UUID/.test(type) ? "00000000-0000-4000-8000-000000000000" : MARK);

// ---------------------------------------------------------------- attaque
/** Statuts : "ok" (vert), "bad" (rouge), "check" (a verifier), "absent". */
export async function attack({ url, key, tables, functions, fetch = globalThis.fetch, onStep = () => {} }) {
  const base = url.replace(/\/+$/, "");
  // Cle publique ancienne (jeton) ou nouvelle (sb_publishable_...) : seul le
  // jeton va aussi dans Authorization.
  const auth = { apikey: key, ...(key.startsWith("eyJ") ? { authorization: `Bearer ${key}` } : {}) };
  async function call(method, path, body, prefer) {
    const res = await fetch(`${base}${path}`, {
      method,
      headers: { ...auth, ...(body !== undefined ? { "content-type": "application/json" } : {}), ...(prefer ? { prefer } : {}) },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
      signal: AbortSignal.timeout(20_000),
    });
    const text = await res.text();
    let json = null;
    try {
      json = text ? JSON.parse(text) : null;
    } catch {
      json = null;
    }
    return { status: res.status, ok: res.ok, code: String(json?.code ?? json?.error_code ?? ""), json };
  }
  const refused = (r) => r.status === 401 || r.status === 403 || r.code === "42501";
  const missing = (r) => r.code === "PGRST205" || r.code === "42P01";
  const line = (status, text) => ({ status, text });

  // Garde-fou : si la cle est refusee partout, tout semblerait vert a tort.
  const probe = await call("GET", "/rest/v1/properties?select=id&limit=1");
  if (!probe.ok) throw new Error(`TEST NON VALABLE : les biens publics ne sont pas lisibles (réponse ${probe.status} ${probe.code}). Adresse ou clé publique incorrecte dans .env.local, ou Supabase en pause.`);

  // Tables et fonctions que Supabase annonce lui-meme au public, s'il le fait.
  const spec = await call("GET", "/rest/v1/");
  const known = new Map(tables);
  const callable = new Map(functions);
  const told = new Set();
  if (spec.ok && spec.json?.paths) {
    for (const p of Object.keys(spec.json.paths)) {
      const fn = p.match(/^\/rpc\/(\w+)$/)?.[1];
      if (fn) told.add(fn);
      if (fn && !callable.has(fn)) callable.set(fn, []);
      const t = p.match(/^\/(\w+)$/)?.[1];
      if (t && !known.has(t)) known.set(t, []);
    }
  }

  const results = [];
  const leftovers = [];
  for (const [table, columns] of [...known].sort(([a], [b]) => a.localeCompare(b))) {
    onStep(table);
    const path = `/rest/v1/${table}`;
    const expected = PUBLIC_READ[table];
    // 1. LIRE
    const all = await call("GET", `${path}?select=*&limit=1`);
    if (missing(all)) {
      results.push({ name: table, kind: "table", absent: true, cells: {} });
      continue;
    }
    const cells = {};
    /** Colonne lisible d'une table a droits par colonne ; null sinon. */
    let readable = null;
    let row = all.ok && Array.isArray(all.json) ? (all.json[0] ?? null) : null;
    if (all.ok && row && !expected) cells.read = line("bad", "LECTURE ACCEPTÉE");
    else if (all.ok && row) cells.read = line("ok", `lecture attendue : ${expected}`);
    else if (all.ok) cells.read = line("ok", expected ? `lecture attendue : ${expected} (vide)` : "aucune ligne visible");
    else if (refused(all) && expected) {
      // Droits par colonne : le tout est refuse, les champs publics sont lisibles.
      const key = table === "city_experiences" ? "city_slug" : "id";
      const part = await call("GET", `${path}?select=${key}&limit=1`);
      if (part.ok) readable = key;
      row = part.ok && Array.isArray(part.json) ? (part.json[0] ?? null) : null;
      cells.read = line("ok", part.ok ? `champs publics seulement : ${expected}` : "refusée");
    } else cells.read = refused(all) ? line("ok", "refusée") : line("check", `réponse ${all.status} ${all.code}`);
    if (expected && HIDDEN_ROWS[table] && cells.read.status === "ok") {
      const hidden = await call("GET", `${path}?select=id&${HIDDEN_ROWS[table]}&limit=1`);
      if (hidden.ok && Array.isArray(hidden.json) && hidden.json.length > 0) cells.read = line("bad", "LIGNES NON PUBLIÉES LISIBLES");
    }

    // 2. AJOUTER : fausse ligne visible. Colonne inconnue : on essaie la suivante.
    const bodies = [...(FULL_ROWS[table] ?? []), ...[...new Set([...columns, ...COMMON_COLUMNS])].map((c) => ({ [c]: MARK }))];
    let add = null;
    let column = null;
    for (const body of bodies) {
      add = await call("POST", path, body, "return=minimal");
      if (add.ok || !["PGRST204", "42703", "22P02", "42804"].includes(add.code)) {
        column = Object.keys(body).find((c) => body[c] === MARK);
        // Regle qui demande un formulaire plus complet : on essaie l'autre forme.
        if (refused(add) && (FULL_ROWS[table] ?? []).indexOf(body) >= 0 && (FULL_ROWS[table] ?? []).indexOf(body) < FULL_ROWS[table].length - 1) continue;
        break;
      }
    }
    if (add.ok) cells.add = line("bad", "AJOUT ACCEPTÉ");
    else if (refused(add) || /^(55000|0A000|42809|25006)$/.test(add.code)) cells.add = line("ok", "refusé");
    else if (/^(23\d{3}|22001)$/.test(add.code)) cells.add = line("bad", `RÈGLE OUVERTE : seul un champ manquant a bloqué (${add.code})`);
    else cells.add = line("check", `non conclu : réponse ${add.status} ${add.code}`);

    // 3 et 4. MODIFIER, SUPPRIMER. On ne demande en retour QUE la colonne lisible :
    // demander toute la ligne serait refuse pour la lecture, et ce refus
    // cacherait une modification ouverte (faux vert).
    const back = readable ? `&select=${readable}` : "";
    const REFUSED = /^(55000|0A000|25006)$/;
    /** Verdict d'une demande ; `none` : accepte, mais aucune ligne touchee. */
    const judge = (r, yes, none) => {
      if (r.ok) return Array.isArray(r.json) && r.json.length > 0 ? line("bad", yes) : none;
      return refused(r) || REFUSED.test(r.code) ? line("ok", "refusée") : line("check", `non conclu : réponse ${r.status} ${r.code}`);
    };
    const granted = line("check", "droit accordé à la table : règle à vérifier");
    const unreachable = line("ok", "aucune ligne atteignable");
    if (add.ok && column) {
      // Colonne illisible par le public : un refus ne prouve rien.
      const blind = readable && readable !== column;
      const target = `${path}?${column}=eq.${MARK}${back}`;
      const sure = (c) => (blind && c.text === "refusée" ? line("check", "non conclu : la fausse ligne n'est pas lisible") : c);
      cells.update = sure(judge(await call("PATCH", target, { [column]: MARK }, "return=representation"), "MODIFICATION ACCEPTÉE", unreachable));
      cells.remove = sure(judge(await call("DELETE", target, undefined, "return=representation"), "SUPPRESSION ACCEPTÉE (fausse ligne retirée)", unreachable));
      if (cells.remove.status !== "bad") leftovers.push({ table, column });
    } else {
      const idOf = row ? ((row.id ?? null) !== null ? "id" : Object.keys(row).find((k) => typeof row[k] === "string" || typeof row[k] === "number")) : null;
      if (idOf) {
        const real = `${idOf}=eq.${encodeURIComponent(String(row[idOf]))}`;
        // La meme valeur est reecrite : le contenu ne change pas.
        cells.update = judge(await call("PATCH", `${path}?${real}&select=${idOf}`, { [idOf]: row[idOf] }, "return=representation"), "MODIFICATION ACCEPTÉE", line("ok", "refusée (aucune ligne modifiable)"));
        // Deux conditions contraires : aucune ligne ne peut etre designee.
        cells.remove = judge(await call("DELETE", `${path}?${real}&${idOf}=is.null&select=${idOf}`, undefined, "return=representation"), "SUPPRESSION ACCEPTÉE", granted);
      } else if (column) {
        // Table vide ou illisible. Droits par colonne : filtre sur la colonne lisible.
        const target = readable ? `${path}?${readable}=is.null${back}` : `${path}?${column}=eq.${MARK}`;
        const none = readable ? granted : unreachable;
        cells.update = judge(await call("PATCH", target, { [column]: MARK }, "return=representation"), "MODIFICATION ACCEPTÉE", none);
        cells.remove = judge(await call("DELETE", target, undefined, "return=representation"), "SUPPRESSION ACCEPTÉE", none);
      } else {
        cells.update = line("check", "colonne inconnue");
        cells.remove = line("check", "colonne inconnue");
      }
    }
    results.push({ name: table, kind: "table", cells });
  }

  for (const [fn, args] of [...callable].sort(([a], [b]) => a.localeCompare(b))) {
    onStep(fn);
    const q = args.map(([n, type]) => `${encodeURIComponent(n)}=${encodeURIComponent(fakeArg(type))}`).join("&");
    const r = await call("GET", `/rest/v1/rpc/${fn}${q ? `?${q}` : ""}`);
    let cell;
    if (r.code === "PGRST202" || r.code === "42883") cell = told.has(fn) ? line("check", "annoncée au public, mais appelée sans ses bons paramètres") : line("ok", "pas appelable");
    else if (refused(r)) cell = line("ok", "refusée");
    else if (PUBLIC_FUNCTIONS[fn]) {
      const empty = r.json === null || r.json === false || (Array.isArray(r.json) && r.json.length === 0);
      cell = !r.ok || empty ? line("ok", `appel attendu : ${PUBLIC_FUNCTIONS[fn]}`) : line("bad", "RÉPONSE INATTENDUE À UNE FAUSSE DEMANDE");
    } else if (r.status >= 500) cell = line("check", `non conclu : réponse ${r.status} ${r.code}`);
    else cell = line("bad", "APPEL ACCEPTÉ");
    results.push({ name: `${fn}()`, kind: "function", cells: { call: cell } });
  }

  // Creation d'un compte : desactivee par Julien le 07/12/2026.
  onStep("création de compte");
  const settings = await call("GET", "/auth/v1/settings");
  const signup = await call("POST", "/auth/v1/signup", { email: EMAIL, password: `${MARK}-${Math.random().toString(36).slice(2)}-9z!` });
  const closed = settings.ok && settings.json?.disable_signup === true;
  let cell;
  if (signup.ok) cell = line("bad", "COMPTE CRÉÉ");
  else if (signup.code === "signup_disabled" || closed) cell = line("ok", "inscription refusée");
  else if (settings.ok && settings.json?.disable_signup === false) cell = line("bad", "INSCRIPTION ENCORE OUVERTE");
  else cell = line("check", `non conclu : réponse ${signup.status} ${signup.code}`);
  if (cell.status === "ok" && settings.json?.external?.anonymous_users === true && !closed) cell = line("bad", "COMPTES ANONYMES OUVERTS");
  results.push({ name: "créer un compte", kind: "account", cells: { call: cell }, created: signup.ok });
  return { results, leftovers, announced: spec.ok };
}

// ---------------------------------------------------------------- tableau
const LABEL = { read: "lire", add: "ajouter", update: "modifier", remove: "supprimer", call: "appeler" };
export const statusOf = (r) => (r.absent ? "absent" : ["bad", "check"].find((s) => Object.values(r.cells).some((c) => c.status === s)) ?? "ok");
/** 0 seulement si tout est conclu et ferme ; 1 porte ouverte ; 3 au moins un point a verifier ; 2 test arrete (H18). */
export const codeDeSortie = ({ results }) => (results.some((r) => statusOf(r) === "bad") ? 1 : !results.length || results.some((r) => statusOf(r) === "check") ? 3 : 0);

export function report({ results, leftovers, announced }, color = false) {
  const paint = (n, s) => (color ? `\u001b[${n}m${s}\u001b[0m` : s);
  const COLOR = { bad: 31, check: 33, ok: 32, absent: 90 };
  const by = (s) => results.filter((r) => statusOf(r) === s);
  const out = [];
  const detail = (r) => Object.entries(r.cells).map(([k, c]) => `${LABEL[k]} : ${paint(COLOR[c.status], c.text)}`).join(" | ");
  const width = Math.max(...results.map((r) => r.name.length));
  const block = (title, list, s) => {
    if (!list.length) return;
    out.push("", paint(`1;${COLOR[s]}`, title));
    for (const r of list) out.push(`  ${r.name.padEnd(width)}  ${detail(r)}`);
  };
  const [bad, check, ok, absent] = ["bad", "check", "ok", "absent"].map(by);
  out.push("TEST D'ATTAQUE DE L'EXTÉRIEUR (visiteur anonyme)");
  out.push(paint(`1;${bad.length ? 31 : check.length ? 33 : 32}`, bad.length ? `${bad.length} PORTE(S) OUVERTE(S) À TORT` : check.length ? `NON CONCLU : ${check.length} point(s) à vérifier, aucune porte ouverte vue ailleurs` : "AUCUNE PORTE OUVERTE À TORT"),`${ok.length} conformes, ${check.length} à vérifier, ${absent.length} absentes de la base`);
  block("ROUGE : accepté à tort", bad, "bad");
  if (leftovers.length) {
    out.push("", paint("1;31", "FAUSSES LIGNES À RETIRER (Supabase, SQL Editor) :"));
    for (const l of leftovers) out.push(`  DELETE FROM public.${l.table} WHERE ${l.column} = '${MARK}';`);
  }
  if (results.some((r) => r.created)) out.push("", paint("1;31", `FAUX COMPTE À RETIRER : Supabase, Authentication, Users, adresse ${EMAIL}`));
  block("ORANGE : à vérifier", check, "check");
  if (check.length) out.push("  Pour vérifier : relancer le tableau de contrôle final du fichier supabase/sql/45_securite.sql.");
  block("VERT : refusé comme prévu, ou lecture publique attendue", ok, "ok");
  if (absent.length) out.push("", `Absentes de la base (rien à protéger) : ${absent.map((r) => r.name).join(", ")}`);
  if (!announced) out.push("", "Supabase n'annonce pas la liste de ses tables au public : la liste vient des fichiers SQL du projet.");
  return out.join("\n");
}

// -------------------------------------------------------------- lancement
/** Lit seulement les deux valeurs publiques ; aucune autre ligne n'est gardee. */
export function publicSettings(envText) {
  const get = (name) => envText.match(new RegExp(`^\\s*(?:export\\s+)?${name}\\s*=\\s*["']?([^"'\\r\\n#]+)`, "m"))?.[1].trim() ?? "";
  const url = get("NEXT_PUBLIC_SUPABASE_URL");
  const key = get("NEXT_PUBLIC_SUPABASE_ANON_KEY");
  if (!url || !key) throw new Error("NEXT_PUBLIC_SUPABASE_URL ou NEXT_PUBLIC_SUPABASE_ANON_KEY manque dans .env.local.");
  if (!/^https:\/\//.test(url)) throw new Error("NEXT_PUBLIC_SUPABASE_URL doit commencer par https://");
  let role = key.startsWith("sb_secret_") ? "service_role" : "anon";
  if (key.startsWith("eyJ")) {
    try {
      role = JSON.parse(Buffer.from(key.split(".")[1], "base64url").toString("utf8")).role;
    } catch {
      role = "illisible";
    }
  }
  if (role !== "anon") throw new Error("La clé trouvée n'est pas la clé publique du site : test arrêté, rien n'a été envoyé.");
  return { url, key };
}

function sqlFiles(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? sqlFiles(join(dir, e.name)) : e.name.endsWith(".sql") ? [join(dir, e.name)] : [])).sort();
}
export function projectInventory(root) {
  return inventoryFromSql(sqlFiles(join(root, "supabase")).map((f) => readFileSync(f, "utf8")));
}

async function main() {
  // Jamais dans une serie de tests automatiques (scripts/test-tout.mjs).
  if (process.env.TESTS_SANS_RESEAU) throw new Error("Ce script vise la vraie base : il se lance seul, par Julien.");
  const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
  const settings = publicSettings(readFileSync(join(root, ".env.local"), "utf8"));
  const { tables, functions } = projectInventory(root);
  console.log(`Test en cours : ${tables.size} tables et ${functions.size} fonctions, environ deux minutes...`);
  const result = await attack({ ...settings, tables, functions, onStep: (n) => process.stdout.isTTY && process.stdout.write(`\r\u001b[K${n}`) });
  if (process.stdout.isTTY) process.stdout.write("\r\u001b[K");
  console.log(report(result, Boolean(process.stdout.isTTY)));
  const copied = spawnSync("pbcopy", { input: report(result) });
  console.log(copied.status === 0 ? "\nRésultat copié : collez-le dans la conversation." : "\nCopie automatique impossible : sélectionnez le texte ci-dessus.");
  process.exitCode = codeDeSortie(result);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((e) => {
    // Jamais l'adresse ni la cle : seulement la cause.
    const text = `Test arrêté. ${e instanceof Error ? (e.message === "fetch failed" ? "Pas de connexion à Supabase." : e.message) : ""}`;
    console.error(`\n${text}`);
    if (!process.env.TESTS_SANS_RESEAU) spawnSync("pbcopy", { input: text });
    process.exitCode = 2;
  });
}
