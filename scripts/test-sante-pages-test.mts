// /api/health et pages de test (28 dec. 2026) : l'adresse de sante ne dit que
// status, timestamp et db ; les pages /[locale]/test-* sont fermees au public.
// Sans reseau, sans base. Seuls les fichiers de code suivis par git sont lus.
// La vraie reponse de /api/health est essayee par test-audit-6-rapport.mts,
// les sitemaps par seo/test-sitemaps.mts, le proxy par seo/test-host-redirect.mts.
// Lancement :
//   node --import ./scripts/test-helpers/no-network.mjs --import tsx scripts/test-sante-pages-test.mts
import "./test-helpers/fake-next";
import { strict as assert } from "node:assert";
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { compteur } from "./test-helpers/compteur";

const root = join(import.meta.dirname, "..");
const read = (f: string) => readFileSync(join(root, f), "utf8");
const suivis = execFileSync("git", ["ls-files", "-z"], { cwd: root, encoding: "utf8" })
  .split("\0")
  .filter((f) => /\.(tsx?|mts|mjs|js|json|css|sql|txt|xml|ya?ml|webmanifest)$/.test(f) && existsSync(join(root, f)));
const { test, fin } = compteur();
const tf = (await import("./test-fuites.mjs")) as unknown as { SANTE: string; estProtegee: (f: string, src: string) => boolean; reponseSante: (statut: number, corps: string) => string; methodesExportees: (src: string) => string[] };

// ---------------------------------------------------------------- sante
const ROUTE = "app/api/health/route.ts";
await test("sante : classee publique, meme si son code citait une garde ; elle seule sort de la regle", () => {
  assert.equal(tf.SANTE, "/api/health");
  assert.equal(tf.estProtegee(ROUTE, read(ROUTE)), false);
  assert.equal(tf.estProtegee(ROUTE, "await requireAdmin()"), false);
  const routes = suivis.filter((f) => /^app\/api\/.*\/route\.ts$/.test(f));
  assert.ok(routes.length > 50, `${routes.length} routes`);
  // Meme regle qu'avant pour toutes les autres adresses.
  const garde = /requireAdminRoute\(|requireAdmin\(|requireSalesAdmin\(|assertAdminAction\(|isAuthorizedCron\(|isAuthorizedAlertesCron\(/;
  for (const f of routes.filter((x) => x !== ROUTE)) assert.equal(tf.estProtegee(f, read(f)), garde.test(read(f)) || /^app\/api\/(admin|cron)\//.test(f), f);
  // Aucune autre route publique ne cite une garde sans etre fermee par elle.
  assert.deepEqual(routes.filter((f) => !/^app\/api\/(admin|cron)\//.test(f) && tf.estProtegee(f, read(f))), []);
});
await test("sante : seules les trois cles exactes passent, et la raison ne montre jamais le contenu", () => {
  const bon = { status: "ok", timestamp: "2026-12-28T10:00:00.000Z", db: true };
  assert.equal(tf.reponseSante(200, JSON.stringify(bon)), "");
  assert.equal(tf.reponseSante(503, JSON.stringify({ ...bon, status: "error", db: false })), "");
  const mauvaises: [number, string][] = [
    [200, JSON.stringify({ ...bon, version: "abc-secret" })],
    [200, JSON.stringify({ status: "ok", db: true })],
    [200, JSON.stringify({ ...bon, status: "erreur abc-secret" })],
    [200, JSON.stringify({ ...bon, db: { nom: "abc-secret" } })],
    [200, JSON.stringify({ ...bon, timestamp: "abc-secret" })],
    [200, JSON.stringify({ ...bon, timestamp: "9999-99-99T99:99:99.999Z" })],
    [200, JSON.stringify({ ...bon, db: false })],
    [200, JSON.stringify({ ...bon, status: "error", db: false })],
    [503, JSON.stringify(bon)],
    [200, `{"status":"abc-secret",${JSON.stringify(bon).slice(1)}`],
    [200, JSON.stringify([bon])],
    [200, "null"],
    [200, "<p>abc-secret</p>"],
    [500, JSON.stringify(bon)],
    [404, JSON.stringify(bon)],
  ];
  for (const [statut, corps] of mauvaises) {
    const raison = tf.reponseSante(statut, corps);
    assert.ok(raison && !raison.includes("secret"), `${statut} ${corps} : ${raison}`);
  }
  // GET seul : une autre methode ne serait pas essayee par le test des fuites.
  assert.deepEqual([...new Set(tf.methodesExportees(read(ROUTE)))], ["GET"]);
  // Le controle est branche dans le vrai parcours des routes.
  assert.match(read("scripts/test-fuites.mjs"), /if \(url === SANTE\) \{\s*const raison = reponseSante\(r\.status, corps\);\s*controle\([^\n]*, !raison,/);
});

// ------------------------------------------------------- pages de test
const PAGES = ["test-bandeaux", "test-scroll"];
await test("pages de test : pages executees : introuvables en production, affichees en developpement ; reglees pour ne jamais etre fabriquees au build", async () => {
  const env = process.env as Record<string, string | undefined>;
  const avant = env.NODE_ENV;
  const props = { params: Promise.resolve({ locale: "fr" }), searchParams: Promise.resolve({}) };
  assert.deepEqual([...new Set(suivis.map((f) => /^app\/\[locale\]\/(test-[^/]+)\/page\.tsx$/.exec(f)?.[1]).filter(Boolean))].sort(), PAGES);
  try {
    for (const p of PAGES) {
      const mod = (await import(`../app/[locale]/${p}/page`)) as { dynamic?: string; default: (x: unknown) => Promise<unknown> };
      assert.equal(mod.dynamic, "force-dynamic", `${p} : fabriquee a l'avance`);
      env.NODE_ENV = "production";
      // withPageMessages enveloppe la page : le composant a executer est a l'interieur.
      const executer = async (): Promise<string> => {
        try {
          let n: unknown = await mod.default(props);
          for (let i = 0; i < 5 && n; i++) {
            const e = n as { type?: unknown; props?: { children?: unknown } };
            n = typeof e.type === "function" && e.type.constructor.name === "AsyncFunction" ? await (e.type as (x: unknown) => Promise<unknown>)(e.props) : e.props?.children;
          }
          return "page affichee";
        } catch (e) {
          return String((e as { digest?: string }).digest ?? e);
        }
      };
      assert.match(await executer(), /404/, p);
      env.NODE_ENV = "development";
      assert.equal(await executer(), "page affichee", `${p} en developpement`);
      assert.match(read(`app/[locale]/${p}/page.tsx`), /\{\s*if \(process\.env\.NODE_ENV === "production"\) notFound\(\);/, p);
    }
  } finally {
    env.NODE_ENV = avant;
  }
});
await test("pages de test : aucun lien ni import ailleurs ; chaque mention est connue", () => {
  // Commentaires, regles de fermeture (proxy, robots, liste des pages) : jamais un lien.
  const CONNUES = ["components/home/FeaturedCarousel.tsx", "lib/page-introuvable.ts", "lib/robots-rules.ts", "proxy.ts"];
  const mentions = suivis.filter((f) => !/^(scripts|tests|docs)\//.test(f) && !/^app\/\[locale\]\/test-/.test(f) && /test-bandeaux|test-scroll/.test(read(f)));
  assert.deepEqual(mentions.sort(), CONNUES);
  const sansCommentaires = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|\s)\/\/[^\n]*/g, "$1");
  for (const f of ["components/home/FeaturedCarousel.tsx", "proxy.ts"]) assert.ok(!/test-bandeaux|test-scroll/.test(sansCommentaires(read(f))), `${f} : plus qu'un commentaire`);
  assert.deepEqual(suivis.filter((f) => !/^app\/\[locale\]\/test-/.test(f) && !f.startsWith("scripts/") && /FeaturedDesktopTest/.test(read(f))), []);
});

await fin();
