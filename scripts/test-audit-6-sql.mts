// Audit du 28 decembre 2026, lot 6 : vue publique off-market (C24, A46),
// suppression des anciennes copies (A11), fichier de retour arriere dangereux
// (A47) et recherche qui montrait des extraits de clients (A48).
// Sans reseau, sans base : la derniere definition de la vue est lue dans les
// SQL du projet, puis chaque colonne est calculee en memoire sur des fiches
// inventees. Une expression inconnue est une erreur, jamais ignoree.
//
// CE QUE CE CONTROLE NE PROUVE PAS : le contenu de la vraie vue. Le tableau de
// fin du SQL 80c, lance par Julien, le montre.
// Lancement :
//   node --import ./scripts/test-helpers/no-network.mjs --import tsx scripts/test-audit-6-sql.mts
import { strict as assert } from "node:assert";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { PropertyPrice } from "@/components/property/PropertyPrice";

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
    console.log(`FAIL ${nom}\n     ${(e instanceof Error ? e.message : String(e)).slice(0, 500)}`);
  }
};
const sansCommentaires = (sql: string) => sql.replace(/\/\*[\s\S]*?\*\//g, " ").replace(/--[^\n]*/g, " ");

// ---------------------------------------------------------------------------
// Petit calculateur des colonnes d'une vue
// ---------------------------------------------------------------------------
type Ligne = Record<string, unknown>;
/** Coupe une liste sur les virgules, hors parentheses et apostrophes. */
function colonnes(select: string): Map<string, string> {
  const out = new Map<string, string>();
  let prof = 0;
  let cite = false;
  let cur = "";
  for (const c of `${select},`) {
    if (c === "'") cite = !cite;
    if (!cite && c === "(") prof++;
    if (!cite && c === ")") prof--;
    if (c === "," && !prof && !cite) {
      const m = /^([\s\S]*?)(?:\s+AS\s+(\w+))?$/i.exec(cur.trim())!;
      out.set((m[2] ?? m[1]).trim(), m[1].trim());
      cur = "";
    } else cur += c;
  }
  return out;
}
function calculer(expr: string, ligne: Ligne): unknown {
  const mots = expr.match(/'(?:[^']|'')*'|\w+|<>|::|[(),=>]/g) ?? [];
  assert.equal(mots.join("").length, expr.replace(/\s+/g, "").length + (mots.filter((m) => m.startsWith("'")).join("").match(/\s/g)?.length ?? 0), `expression non lue : ${expr}`);
  let i = 0;
  const est = (m: string) => mots[i]?.toUpperCase() === m;
  const prendre = (m: string) => {
    assert.ok(est(m), `« ${m} » attendu dans : ${expr}, lu « ${mots[i]} »`);
    i++;
  };
  const ou = (): unknown => {
    let v = et();
    while (est("OR")) {
      i++;
      const d = et();
      v = v === true || d === true ? true : v === null || d === null ? null : false;
    }
    return v;
  };
  const et = (): unknown => {
    let v = non();
    while (est("AND")) {
      i++;
      const d = non();
      v = v === false || d === false ? false : v === null || d === null ? null : true;
    }
    return v;
  };
  const non = (): unknown => {
    if (!est("NOT")) return compare();
    i++;
    const v = compare();
    return v === null ? null : !v;
  };
  const compare = (): unknown => {
    const g = atome();
    if (est("IS")) {
      i++;
      const inverse = est("NOT");
      if (inverse) i++;
      const mot = mots[i++].toUpperCase();
      const v = mot === "TRUE" ? g === true : mot === "NULL" ? g === null : assert.fail(`IS ${mot}`);
      return inverse ? !v : v;
    }
    if (est("=")) {
      i++;
      const d = atome();
      return g === null || d === null ? null : g === d;
    }
    if (est(">")) {
      i++;
      const d = atome();
      return g === null || d === null ? null : Number(g) > Number(d);
    }
    if (est("IN")) {
      i++;
      const l = args();
      return g === null ? null : l.includes(g);
    }
    return g;
  };
  const args = (): unknown[] => {
    prendre("(");
    const l: unknown[] = [];
    while (!est(")")) {
      l.push(ou());
      if (est(",")) i++;
    }
    i++;
    return l;
  };
  const atome = (): unknown => {
    const v = valeur();
    if (est("::")) {
      i++;
      prendre("TEXT");
      assert.ok(v === null || typeof v === "string", "conversion en texte d'autre chose qu'un texte");
    }
    return v;
  };
  const valeur = (): unknown => {
    const m = mots[i++];
    if (m === undefined) return assert.fail(`fin inattendue : ${expr}`);
    if (m === "(") {
      const v = ou();
      prendre(")");
      return v;
    }
    if (m.startsWith("'")) return m.slice(1, -1).replaceAll("''", "'");
    if (/^\d+$/.test(m)) return Number(m);
    const M = m.toUpperCase();
    if (M === "NULL") return null;
    if (M === "TRUE" || M === "FALSE") return M === "TRUE";
    if (M === "CASE") {
      let v: unknown = null;
      let trouve = false;
      while (est("WHEN")) {
        i++;
        const c = ou();
        prendre("THEN");
        // Une branche non choisie n'est pas calculee par Postgres : erreur ignoree.
        const x = ou();
        if (!trouve && c === true) {
          v = x;
          trouve = true;
        }
      }
      if (est("ELSE")) {
        i++;
        const x = ou();
        if (!trouve) v = x;
      }
      prendre("END");
      return v;
    }
    if (est("(")) {
      const a = args();
      if (M === "COALESCE") return a.find((x) => x !== null) ?? null;
      if (M === "BTRIM") return a[0] === null ? null : String(a[0]).replace(/^ +| +$/g, "");
      if (M === "JSONB_TYPEOF") return a[0] === null ? null : Array.isArray(a[0]) ? "array" : "object";
      if (M === "JSONB_ARRAY_LENGTH") return Array.isArray(a[0]) ? a[0].length : null;
      if (M === "JSONB_BUILD_OBJECT") return { [String(a[0])]: a[1] };
      return assert.fail(`fonction inconnue : ${m}`);
    }
    assert.ok(m in ligne, `colonne inconnue : ${m}`);
    return ligne[m];
  };
  const v = ou();
  assert.equal(i, mots.length, `reste non lu dans : ${expr}`);
  return v;
}

const VUE = /CREATE (?:OR REPLACE )?VIEW public\.properties_offmarket_public\s+AS\s+SELECT([\s\S]*?)\bFROM public\.properties_offmarket\s+WHERE([^;]*);/gi;
const SQL80C = "supabase/manual/80c_vue_publique_off_market.sql";
const AVANT = "supabase/migrations/20260908_offmarket_transaction.sql";
const definition = (f: string) => {
  const m = [...sansCommentaires(read(f)).matchAll(VUE)].at(-1);
  assert.ok(m, `vue absente de ${f}`);
  return { colonnes: colonnes(m[1]), filtre: m[2].replace(/\s+/g, " ").trim() };
};
/** Derniere definition posee par les SQL du projet. */
const derniere = () => definition(existsSync(join(root, SQL80C)) ? SQL80C : AVANT);

const SECRETS = ["1234567", "7654321", "1111111", "2222222", "Boulangerie Exemple", "Bureau du deuxieme", "Appartement 3B"];
const fiche = (p: Ligne): Ligne => ({
  price_mode: "exact", price_on_demand: false, price_label: "1234567 euros", price_display: "7654321", price_custom_text: "environ 1234567",
  price_estimate: 1234567, price_min: 1111111, price_max: 2222222,
  composition_commerces: [{ nom: "Boulangerie Exemple", loyer: 1111111 }], composition_bureaux: [{ nom: "Bureau du deuxieme" }, { nom: "Bureau du deuxieme" }], composition_logements: [{ nom: "Appartement 3B" }],
  ...p,
});
const COLS = ["price_mode", "price_label", "price_display", "price_custom_text", "price_on_demand", "price_estimate", "price_min", "price_max", "composition_commerces", "composition_bureaux", "composition_logements"];
const vueDe = (def: Map<string, string>, l: Ligne): Ligne => Object.fromEntries(COLS.map((c) => [c, calculer(def.get(c) ?? assert.fail(`colonne ${c} absente de la vue`), l)]));
const ecran = (v: Ligne) =>
  (PropertyPrice({ priceOnDemand: v.price_on_demand as boolean, priceMode: v.price_mode as string, priceMin: v.price_min as number, priceMax: v.price_max as number, priceEstimate: v.price_estimate as number, priceDisplay: v.price_display as string, locale: "fr" }) as unknown as { props: { children: string } }).props.children;

await test("C24 : prix sur demande, aucun montant dans la vue publique, sous aucune colonne", () => {
  const { colonnes: def } = derniere();
  for (const p of [{ price_on_demand: true }, { price_mode: "on_demand" }, { price_on_demand: true, price_mode: "range" }]) {
    const v = vueDe(def, fiche(p));
    for (const c of COLS.filter((x) => x.startsWith("price_") && x !== "price_on_demand" && x !== "price_mode")) assert.doesNotMatch(String(v[c] ?? ""), /\d/, `${c} pour ${JSON.stringify(p)}`);
  }
});
await test("C24 : un montant que l'ecran n'affiche pas n'est pas non plus dans la vue", () => {
  const { colonnes: def } = derniere();
  const range = vueDe(def, fiche({ price_mode: "range" }));
  assert.equal(range.price_estimate, null, "prix exact lisible a cote d'une fourchette");
  assert.deepEqual([range.price_min, range.price_max], [1111111, 2222222]);
  const exact = vueDe(def, fiche({}));
  assert.deepEqual([exact.price_estimate, exact.price_min, exact.price_max], [1234567, null, null]);
  for (const mode of ["on_request", "custom", null]) assert.equal(vueDe(def, fiche({ price_mode: mode })).price_estimate, null, String(mode));
});
await test("C24 : fourchette, texte libre, « sur demande » : l'ancien prix exact n'est lisible sous aucune colonne", () => {
  const { colonnes: def } = derniere();
  for (const mode of ["range", "custom", "on_request", "on_demand"])
    for (const demande of [true, false, null])
      for (const bornes of [{}, { price_max: null }, { price_min: null, price_max: null }]) {
        const v = JSON.stringify(vueDe(def, fiche({ price_mode: mode, price_on_demand: demande, ...bornes })));
        for (const ancien of ["7654321", "1234567"]) assert.ok(!v.includes(ancien), `${mode} ${demande} : ${v}`);
        // Fourchette a qui il manque une borne : la page dit « Prix sur demande ».
        if (Object.keys(bornes).length) assert.doesNotMatch(v, /[12]{7}/, `${mode} ${demande} : ${v}`);
      }
  // Prix exact change depuis : seul le prix affiche est lisible.
  assert.equal(vueDe(def, fiche({})).price_display, null, "ancien montant a cote du prix exact");
});
await test("C24 : ecran avant et apres : meme prix partout, sauf l'ancien montant qui ne doit plus se voir", () => {
  const avant = definition(AVANT).colonnes;
  const apres = derniere().colonnes;
  let retires = 0;
  for (const mode of ["exact", "range", "custom", "on_request", "on_demand", null])
    for (const demande of [true, false, null])
      for (const affichage of ["7654321", " 7654321 ", "Prix sur demande", null])
        for (const libre of ["7654321", "environ 1234567", null])
          for (const estime of [1234567, null])
            for (const max of [2222222, null]) {
              const l = fiche({ price_mode: mode, price_on_demand: demande, price_display: affichage, price_custom_text: libre, price_estimate: estime, price_max: max });
              // Ancien montant : la page le prenait dans price_display alors que le mode dit autre chose.
              const ancien = demande !== true && affichage?.trim() === "7654321" && (mode === "on_request" || (mode === "range" && max === null) || (mode === "custom" && libre !== "7654321"));
              if (ancien) retires++;
              assert.equal(ecran(vueDe(apres, l)), ancien ? "Prix sur demande" : ecran(vueDe(avant, l)), JSON.stringify({ mode, demande, affichage, libre, estime, max }));
              if (ancien) assert.match(ecran(vueDe(avant, l)), /7.654.321/, "cas sans ancien montant");
            }
  assert.ok(retires > 0);
  // Texte libre voulu par Julien et affiche aujourd'hui : garde.
  assert.match(ecran(vueDe(apres, fiche({ price_mode: "custom", price_custom_text: "7654321" }))), /7.654.321/);
  // Fiche d'avant les modes de prix : son montant reste affiche.
  assert.match(ecran(vueDe(apres, fiche({ price_mode: null }))), /7.654.321/);
});
await test("A46 : la composition d'un immeuble n'est plus lisible, seulement un nombre", () => {
  const { colonnes: def } = derniere();
  const v = vueDe(def, fiche({}));
  assert.deepEqual([v.composition_commerces, v.composition_bureaux, v.composition_logements], [{ nombre: 1 }, { nombre: 2 }, { nombre: 1 }]);
  const texte = JSON.stringify(vueDe(def, fiche({ price_on_demand: true })));
  for (const s of SECRETS) assert.ok(!texte.includes(s), s);
  const vide = vueDe(def, fiche({ composition_commerces: null, composition_bureaux: [], composition_logements: { a: 1 } }));
  assert.deepEqual([vide.composition_commerces, vide.composition_bureaux, vide.composition_logements], [null, { nombre: 0 }, null]);
});
await test("C24, A46 : memes colonnes, meme ordre, meme filtre, aucune colonne interne", () => {
  const avant = definition(AVANT);
  const apres = derniere();
  assert.deepEqual([...apres.colonnes.keys()], [...avant.colonnes.keys()]);
  assert.equal(apres.filtre, avant.filtre);
  for (const interne of ["city_real", "internal_notes", "signed_mandate_url", "requests_count", "created_by"]) assert.ok(!apres.colonnes.has(interne), interne);
});
await test("C24, A46 : SQL 80c en une transaction, relancable, avec inventaire, verification et mode d'emploi", () => {
  const brut = read(SQL80C);
  const sql = sansCommentaires(brut);
  assert.equal((sql.match(/^BEGIN;$/gm) ?? []).length, 1);
  assert.equal((sql.match(/^COMMIT;$/gm) ?? []).length, 1);
  assert.doesNotMatch(sql, /\b(DELETE|TRUNCATE|DROP|UPDATE|INSERT)\b/i, "aucune donnee ni table touchee");
  assert.match(sql, /to_regclass\('public\.properties_offmarket_public'\) IS NULL/);
  assert.ok(sql.lastIndexOf("SELECT") > sql.indexOf("COMMIT;"));
  for (const t of ["A QUOI IL SERT", "CE QU'IL CHANGE", "CE QU'IL NE CHANGE PAS", "QUAND LE LANCER", "COMMENT VERIFIER", "RETOUR EN ARRIERE"]) assert.ok(brut.includes(t), t);
});
await test("A11 : le SQL 48b supprime toutes les copies d'avant l'audit, dont les deux oubliees", () => {
  const sql = sansCommentaires(read("supabase/sql/48b_suppression_copies_anciennes.sql"));
  const cites = [...sql.matchAll(/\(\d+, '(\w+)'\)/g)].map((m) => m[1]);
  for (const t of ["leads_notifications_backup_20261002", "mapa_historical_sales_sauvegarde_agent_20261006"]) assert.ok(cites.includes(t), t);
  assert.equal(new Set(cites).size, cites.length);
  // Toute copie nominative creee par un SQL lance avant le 48b y est citee.
  const copies = new Set<string>();
  for (const d of ["supabase/manual", "supabase/manual/execution"])
    for (const f of readdirSync(join(root, d)).filter((x) => x.endsWith(".sql")))
      for (const m of sansCommentaires(read(`${d}/${f}`)).matchAll(/CREATE TABLE (?:IF NOT EXISTS )?public\.((?:leads|leads_notifications|estimation_requests|mandats|offmarket_requests|chatbot_logs|property_views|tracking_events|mapa_historical_sales)_(?:backup|sauvegarde)_\w*?2026\d{4})\b/gi)) copies.add(m[1]);
  assert.ok(copies.size >= 5, `trop peu de copies trouvees : ${copies.size}`);
  assert.deepEqual([...copies].filter((c) => !cites.includes(c)), []);
});
await test("A47 : le retour arriere de septembre s'arrete tout de suite et ne contient plus d'ordre actif", () => {
  const sql = sansCommentaires(read("supabase/migrations/20260918_rls_admin_allowlist_ROLLBACK.sql")).trim();
  assert.match(sql, /^DO \$\$\s*BEGIN\s*RAISE EXCEPTION/i);
  assert.doesNotMatch(sql, /alter policy|grant /i);
});
await test("A48 : la recherche dans toute la base ne montre que des nombres", () => {
  const sql = sansCommentaires(read("supabase/manual/execution/14_frederic_lecture.sql"));
  assert.doesNotMatch(sql, /left\(|exemple|min\(/i);
  assert.match(sql, /count\(\*\)/i);
});

const entete = (brut: string, f: string) => {
  for (const t of ["A QUOI IL SERT", "CE QU'IL CHANGE", "CE QU'IL NE CHANGE PAS", "QUAND LE LANCER", "COMMENT VERIFIER", "RETOUR EN ARRIERE"]) assert.ok(brut.includes(t), `${f} : ${t}`);
  const sql = sansCommentaires(brut);
  assert.equal((sql.match(/^BEGIN;$/gm) ?? []).length, 1, f);
  assert.equal((sql.match(/^COMMIT;$/gm) ?? []).length, 1, f);
  return sql;
};
await test("F36 : table des rapports pleine, la ligne la plus rare laisse la place (SQL 80d) ; l'ecran montre les plus frequentes", () => {
  const sql = entete(read("supabase/manual/80d_rapports_de_securite_du_navigateur.sql"), "80d");
  assert.doesNotMatch(sql, />= 500 THEN\s*RETURN/, "un nouveau rapport ne doit plus etre jete");
  assert.match(sql, /count\(\*\) - 499 INTO v_trop[\s\S]*DELETE FROM public\.csp_reports[\s\S]*ORDER BY x\.hits ASC, x\.last_seen ASC\s*LIMIT v_trop[\s\S]*INSERT INTO public\.csp_reports/);
  assert.match(sql, /REVOKE ALL ON FUNCTION public\.csp_report_add\(TEXT, TEXT\) FROM PUBLIC, anon, authenticated/);
  assert.match(sql, /SECURITY DEFINER\s*SET search_path = pg_catalog, public, pg_temp/);
  assert.match(read("lib/security/csp-reports.ts"), /order\("hits", \{ ascending: false \}\)/);
});
await test("E24, E25 : chaque espace du site a sa definition et une limite, sans changer public ou prive (SQL 80e)", () => {
  const brut = read("supabase/manual/80e_limites_des_espaces_de_fichiers.sql");
  const sql = entete(brut, "80e");
  const espaces = [...sql.matchAll(/\('([\w-]+)', '\1', (true|false)\)/g)].map((m) => [m[1], m[2]]);
  assert.deepEqual(Object.fromEntries(espaces), { documents: "false", conformite: "false", "offmarket-photos": "false", "property-images": "true", "blog-covers": "true", Documents: "true" });
  assert.match(sql, /ON CONFLICT \(id\) DO NOTHING/);
  assert.doesNotMatch(sql, /SET public|DELETE|DROP|storage\.objects/i);
  for (const m of sql.matchAll(/UPDATE storage\.buckets SET (\w+) = [^;]*;/g)) assert.match(m[0], new RegExp(`${m[1]} IS NULL;$`), "une limite deja posee ne change pas");
  // Le site ne depose dans « documents » que ce type, sous cette taille.
  assert.match(read("app/admin/documents/actions.ts"), /contentType: "application\/octet-stream"/);
  assert.match(sql, /ARRAY\['application\/octet-stream'\] WHERE id = 'documents'/);
  assert.match(brut, /APRES la mise en ligne/);
});
await test("BC N1 : anciens prix copies puis effaces, jamais un prix encore affiche (SQL 80f)", () => {
  const brut = read("supabase/manual/80f_effacer_anciens_prix_off_market.sql");
  const sql = entete(brut, "80f");
  assert.match(brut, /APRES la mise en ligne du code et APRES le SQL 80c/);
  const copie = sql.indexOf("INSERT INTO public.offmarket_prix_sauvegarde_80f");
  assert.ok(copie > 0 && copie < sql.indexOf("UPDATE public.properties_offmarket"), "copie avant effacement");
  assert.match(sql, /ENABLE ROW LEVEL SECURITY;\s*REVOKE ALL ON TABLE public\.offmarket_prix_sauvegarde_80f FROM PUBLIC, anon, authenticated, service_role;/);
  assert.match(sql, /ON CONFLICT DO NOTHING/);
  assert.doesNotMatch(sql, /\b(DELETE|TRUNCATE|DROP)\b/i);
  const maj = [...sql.matchAll(/\bUPDATE\b[^;]*;/g)].map((m) => m[0]);
  assert.equal(maj.length, 1);
  assert.match(maj[0], /SET price_display = NULL\s+FROM public\.offmarket_prix_sauvegarde_80f s\s+WHERE s\.id = t\.id\s+AND s\.price_display = t\.price_display/, "seulement ce qui est copie, et une seule colonne");
  // La meme regle partout : copie, effacement, verification.
  const regles = [...sql.matchAll(/\((?:t\.)?price_mode IN \([^)]*\)\s+OR \([^;]*?price_custom_text\)\)\)/g)].map((m) => m[0].replace(/\bt\./g, "").replace(/\s+/g, " "));
  assert.equal(regles.length, 3);
  assert.equal(new Set(regles).size, 1);
  assert.equal(regles[0], "(price_mode IN ('range', 'on_request', 'on_demand') OR (price_mode = 'custom' AND btrim(price_display) IS DISTINCT FROM btrim(price_custom_text)))");
  // Rien de ce que la vue montre encore n'est efface.
  const { colonnes: def } = derniere();
  for (const mode of ["exact", "range", "custom", "on_request", "on_demand", null])
    for (const libre of ["7654321", "autre", null]) {
      const efface = ["range", "on_request", "on_demand"].includes(String(mode)) || (mode === "custom" && libre !== "7654321");
      if (efface) assert.equal(vueDe(def, fiche({ price_mode: mode, price_custom_text: libre, price_estimate: null })).price_display, null, `${mode} ${libre}`);
    }
});

console.log(`\n${reussis} reussis, ${echecs} echoues`);
process.exit(echecs ? 1 : 0);
