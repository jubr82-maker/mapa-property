// Etape 1C (dec. 2026) : pastilles « en attente » du menu. Sans reseau.
// Lancement : node --import tsx scripts/test-etape1c-menu.mts
// 27 dec. 2026 : l'ancien menu rangeable (framer-motion, lib/admin/nav-order.ts,
// colonne nav_order) est remplace par le menu en six espaces ; ses controles
// sont retires d'ici et ceux du nouveau menu sont dans test:security, partie R
// (scripts/security/menu-admin-checks.ts). Restent les pastilles, toujours
// utilisees par le nouveau menu.
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { join } from "node:path";

process.env.NEXT_PUBLIC_SUPABASE_URL = "http://127.0.0.1:9";
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "test";
delete process.env.SUPABASE_SERVICE_ROLE_KEY;

const fmt = await import("../lib/admin/pending-format");
const pending = await import("../lib/admin/pending-counts");

const root = join(import.meta.dirname, "..");
const read = (p: string) => readFileSync(join(root, p), "utf8");
let ok = 0;
let ko = 0;
const test = async (name: string, fn: () => void | Promise<void>) => {
  try {
    await fn();
    ok++;
    console.log(`OK ${name}`);
  } catch (e) {
    ko++;
    console.log(`FAIL ${name}\n  ${e instanceof Error ? e.message : e}`);
  }
};

await test("actions du menu : chacune commence par la garde administrateur", () => {
  const act = read("app/admin/nav-actions.ts");
  const fns = act.split("export async function").slice(1);
  assert.equal(fns.length, 2, "pastilles et voyant, theme de couleurs");
  for (const f of fns) {
    const garde = f.indexOf("requireAdmin()");
    assert.ok(garde > 0, f.slice(0, 40));
    for (const call of ["loadPendingCounts()", "saveFond(", "chargerReglagesAcces(", "chargerEtatSecurite("]) if (f.includes(call)) assert.ok(garde < f.indexOf(call), call);
  }
});
await test("pastilles : definitions exactes (tables, colonnes, valeurs), comptes seulement", async () => {
  const seen: string[] = [];
  const svc = {
    from: (t: string) => {
      const parts: string[] = [t];
      const q: Record<string, unknown> = {};
      const chain = (name: string) => (...a: unknown[]) => (parts.push(`${name}(${a.map((x) => JSON.stringify(x)).join(",")})`), q);
      for (const m of ["select", "eq", "or", "is", "like", "in", "order", "limit", "lt", "lte", "range"]) q[m] = chain(m);
      q.then = (res: (v: unknown) => unknown) => {
        seen.push(parts.join("."));
        if (t === "controle_runs") return Promise.resolve({ data: [{ id: parts.some((p) => p.includes('"site"')) ? 7 : 8 }], error: null }).then(res);
        if (t === "controle_results" && parts.some((p) => p.includes('"head":true'))) return Promise.resolve({ count: 2, error: null }).then(res);
        if (t === "controle_results")
          return Promise.resolve({
            data: [
              { url: "https://mapaproperty.lu/fr/x", check_key: "title_missing", gc: null },
              { url: "https://mapaproperty.lu/en/biens?transaction=sale", check_key: "g_canonical_other", gc: "https://mapaproperty.lu/en/biens" },
            ],
            error: null,
          }).then(res);
        return Promise.resolve({ count: t === "leads" ? 120 : 2, error: null }).then(res);
      };
      return q;
    },
  } as never;
  const c = await pending.loadPendingCounts(svc);
  // Etape 1D : biens a completer, liste d'attente, ARCOVA et avis ajoutes
  // (definitions verifiees par scripts/test-etape1d-pastilles.mts ; ici le faux
  // client renvoie 120 pour toute lecture de la table leads).
  // Chantier 2B : contacts (action en retard), dossiers KYC (decision a prendre), alertes internes ouvertes,
  // affaires en cours dont la date prevue du compromis ou du bail est passee ou dans les 7 jours.
  assert.deepEqual(c, { properties: 0, leads: 120, estimations: 2, offmarket: 2, mandats: 2, waitlist: 120, arcova: 2, reviews: 2, elena_questions: 2, google_control: 1, connections: 0, security_journal: 2, contacts: 2, kyc_files: 2, internal_alerts: 2, affaires: 2 });
  const has = (s: string) => assert.ok(seen.includes(s), `${s}\n  vu : ${seen.join("\n        ")}`);
  const head = 'select("*",{"count":"exact","head":true})';
  has(`leads.${head}.or("workflow_status.is.null,workflow_status.eq.new")`);
  has(`estimation_requests.${head}.eq("status","new")`);
  has(`offmarket_requests.${head}.eq("status","pending")`);
  has(`mandats.${head}.or("workflow_status.is.null,workflow_status.eq.new")`);
  has(`elena_unanswered.${head}.is("handled_at",null)`);
  has(`admin_alerts.${head}.like("key","consultation:%").is("acknowledged_at",null)`);
  has(`controle_results.${head}.in("run_id",[7,8]).eq("category","a_corriger")`);
  has('controle_results.select("url,check_key,gc:details->>googleCanonical").in("run_id",[7,8]).eq("category","a_corriger").eq("check_key","g_canonical_other").order("id").range(0,999)');
  // Aucune lecture hors des tables des pastilles (Sante et Tableau de bord : pas de pastille).
  const allowed = new Set(["properties", "leads", "estimation_requests", "offmarket_requests", "mandats", "arcova_waitlist", "reviews", "elena_unanswered", "admin_alerts", "controle_runs", "controle_results", "crm_contacts", "kyc_dossiers", "kyc_alertes", "crm_affaires"]);
  const tables = seen.map((s) => s.split(".")[0]);
  assert.deepEqual(tables.filter((t) => !allowed.has(t)), [], "table lue hors des pastilles");
  // Biens a completer : liste lue page par page (audit du 28 dec. 2026), une seule page ici.
  assert.ok(seen.some((x) => x.startsWith("properties.select(") && x.endsWith('.order("id").range(0,999)')), `biens lus page par page\n  vu : ${seen.find((x) => x.startsWith("properties"))}`);
  has(`kyc_dossiers.${head}.is("decision",null)`);
  has(`kyc_alertes.${head}.eq("statut","ouverte")`);
  assert.ok(seen.some((x) => x.startsWith(`crm_contacts.${head}.lt("prochaine_action_le",`) && x.endsWith('.is("fusionne_dans",null)')), "contacts : action en retard, hors fiches fusionnees");
  has(`crm_affaires.${head}.eq("statut","en_cours").lte("date_compromis_prevue","${pending.jourLuxDans(7)}")`);
  assert.equal(pending.jourLuxDans(7, new Date("2026-12-31T23:30:00Z")), "2027-01-08", "jour de Luxembourg, puis 7 jours");
  assert.ok(!(pending.PENDING_KEYS as readonly string[]).includes("compliance_space"), "espace conformite : pas de pastille (calcul trop lourd)");
  assert.equal(seen.length, 18, `exactement les lectures attendues (14 comptes, 2 derniers controles, 2 lectures de leurs resultats)\n  vu : ${seen.join("\n        ")}`);
});
await test("pastilles : table absente ou erreur = 0, aucun plantage", async () => {
  const svc = {
    from: () => {
      const q: Record<string, unknown> = {};
      for (const m of ["select", "eq", "or", "is", "like", "in", "order", "limit", "lt", "lte", "range"]) q[m] = () => q;
      q.then = (res: (v: unknown) => unknown) => Promise.resolve({ count: null, data: null, error: { code: "PGRST205" } }).then(res);
      return q;
    },
  } as never;
  const c = await pending.loadPendingCounts(svc);
  assert.ok(Object.values(c).every((n) => n === 0));
});
await test("pastille : rien a 0, « 99+ » au-dela de 99 ; titre de l'onglet « (5) ... » ; cuivre et sapin", () => {
  assert.equal(fmt.badgeText(0), null);
  assert.equal(fmt.badgeText(undefined), null);
  assert.equal(fmt.badgeText(7), "7");
  assert.equal(fmt.badgeText(99), "99");
  assert.equal(fmt.badgeText(100), "99+");
  assert.equal(fmt.titleWithCount("MAPA · Administration", 5), "(5) MAPA · Administration");
  assert.equal(fmt.titleWithCount("(5) MAPA · Administration", 0), "MAPA · Administration");
  assert.equal(fmt.titleWithCount("(5) MAPA · Administration", 140), "(140) MAPA · Administration");
  assert.equal(fmt.pendingTotal({ a: 2, b: 0, c: 3 }), 5);
  const badge = read("components/admin/NavBadge.tsx");
  // 27 dec. 2026 : couleurs de la palette du menu (classe km-pastille), plus de rouge ni de blanc.
  assert.ok(/km-pastille/.test(badge) && /rounded-full/.test(badge) && /shrink-0/.test(badge) && /whitespace-nowrap/.test(badge) && !/truncate|ellipsis|overflow-hidden/.test(badge));
  assert.ok(!/bg-red-|text-white/.test(badge), "plus de rouge ni de blanc");
});

console.log(`\n${ok} reussis, ${ko} echoues`);
process.exit(ko ? 1 : 0);
