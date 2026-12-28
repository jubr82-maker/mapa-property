// Etape 10 du chantier (11 dec. 2026) : bouton UNIQUE « Retour a ... » des
// pages de detail de l'admin (app/admin/_k/Retour.tsx). Sans reseau ni base :
// le test lit les fichiers.
//   1) chaque page de detail contient `<Retour parent=` (dans la page ou, pour
//      contacts et conformite, dans les fichiers de _components importes) ;
//   2) le bouton est avant le premier <h1 ou PageHeader du meme fichier ;
//   3) lib/admin/retour.ts : cibleRetour et choisirRetour ;
//   4) chaque cle de CleRetour est traduite dans admin_kit.retour (fr, en, de),
//      sans tiret long ni moyen ;
//   5) app/admin/_k/Fenetre.tsx : bouton Fermer et touche Echap (onCancel).
// Lancement : node --import tsx scripts/test-retour-admin.mts
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { MENU_TOUTES } from "../components/admin/admin-menu";
import { choisirRetour, cibleRetour } from "../lib/admin/retour";

const root = join(import.meta.dirname, "..");
const lire = (p: string) => readFileSync(join(root, p), "utf8");

let ok = 0;
let ko = 0;
const check = (nom: string, cond: boolean, detail = "") => {
  if (cond) {
    ok++;
    // La liste complete des reussites : ajouter --tout.
    if (process.argv.includes("--tout")) console.log(`  OK      ${nom}`);
  } else {
    ko++;
    console.log(`  ECHEC   ${nom}${detail ? `\n          ${detail}` : ""}`);
  }
};

const BOUTON = "<Retour parent=";

// Pages de detail traitees a l'etape 10 (et affaires, deja faites).
const PAGES = [
  "app/admin/arcova/[id]/page.tsx",
  "app/admin/blog/[id]/edit/page.tsx",
  "app/admin/blog/new/page.tsx",
  "app/admin/blog/fin-standard/page.tsx",
  "app/admin/estimations/[id]/page.tsx",
  "app/admin/estimations/new/page.tsx",
  "app/admin/faq/[id]/page.tsx",
  "app/admin/faq/new/page.tsx",
  "app/admin/leads/[id]/page.tsx",
  "app/admin/liste-attente/[id]/page.tsx",
  "app/admin/mandats/[id]/page.tsx",
  "app/admin/pages-villes/[slug]/page.tsx",
  "app/admin/properties/[id]/page.tsx",
  "app/admin/properties/new/page.tsx",
  "app/admin/recherches/[id]/page.tsx",
  "app/admin/recherches/new/page.tsx",
  "app/admin/remuneration/reglages/page.tsx",
  "app/admin/reviews/[id]/edit/page.tsx",
  "app/admin/reviews/new/page.tsx",
  "app/admin/settings/modeles/page.tsx",
  "app/admin/ventes-realisees/[id]/edit/page.tsx",
  "app/admin/affaires/_components/FicheView.tsx",
  "app/admin/affaires/_components/EnvoiView.tsx",
  "app/admin/affaires/_components/PartieView.tsx",
  "app/admin/affaires/_components/NouvelleView.tsx",
  // Finitions du 15 dec. 2026 : pages Off-Market de l'admin.
  "app/admin/offmarket/new/page.tsx",
  "app/admin/offmarket/[id]/edit/page.tsx",
  "app/admin/offmarket/[id]/requests/page.tsx",
  "app/admin/offmarket/requests/page.tsx",
  "app/admin/offmarket/requests/[id]/page.tsx",
];

// Pages dont le bouton peut etre dans un fichier de _components importe.
// Chemins sous app/admin, sans « /page.tsx ».
const AUTRES = [
  "contacts/[ref]",
  "contacts/[ref]/modifier",
  "contacts/nouveau",
  "contacts/doublons",
  "contacts/reprise",
  "conformite/dossiers/[ref]",
  "conformite/alertes/[ref]",
  "conformite/alertes/nouvelle",
  "conformite/journal",
  "conformite/registres/[registre]",
  "conformite/reglages",
];

/** Position du bouton avant le premier titre (<h1 ou PageHeader) du fichier. */
function avantTitre(src: string): { ok: boolean; detail: string } {
  const b = src.indexOf(BOUTON);
  const titres = [src.indexOf("<h1"), src.indexOf("<PageHeader")].filter((i) => i >= 0);
  if (b < 0) return { ok: false, detail: "bouton absent" };
  if (titres.length === 0) return { ok: true, detail: "" };
  const t = Math.min(...titres);
  return { ok: b < t, detail: `bouton au caractere ${b}, titre au caractere ${t}` };
}

console.log("\n1-2) Bouton « Retour » sur les pages de detail");
for (const p of PAGES) {
  if (!existsSync(join(root, p))) {
    check(`${p} : fichier present`, false);
    continue;
  }
  const src = lire(p);
  check(`${p} : contient ${BOUTON}`, src.includes(BOUTON));
  check(`${p} : importe le composant partage`, /import \{ Retour \} from "(@\/app\/admin\/_k\/Retour|(\.\.\/)+_k\/Retour)"/.test(src));
  const a = avantTitre(src);
  check(`${p} : bouton avant le premier titre`, a.ok, a.detail);
  check(`${p} : plus de fleche « ← » ecrite a la main`, !/←/.test(src));
}

/** Fichiers de _components importes par un fichier (suivi recursif). */
function composantsImportes(fichier: string, vus = new Set<string>()): string[] {
  const src = lire(fichier);
  const out: string[] = [];
  for (const m of src.matchAll(/from\s+"([^"]+)"/g)) {
    const spec = m[1];
    if (!spec.includes("_components")) continue;
    const base = spec.startsWith("@/") ? join(root, spec.slice(2)) : resolve(dirname(join(root, fichier)), spec);
    const cand = [".tsx", ".ts", "/index.tsx", "/index.ts"].map((e) => base + e).find((c) => existsSync(c));
    if (!cand) continue;
    const rel = relative(root, cand);
    if (vus.has(rel)) continue;
    vus.add(rel);
    out.push(rel, ...composantsImportes(rel, vus));
  }
  return out;
}

console.log("\n1-2 bis) Pages d'autres chantiers (dossier KYC, contacts, conformite)");
for (const a of AUTRES) {
  const p = `app/admin/${a}/page.tsx`;
  if (!existsSync(join(root, p))) {
    check(`${p} : fichier present`, false);
    continue;
  }
  const fichiers = [p, ...composantsImportes(p)];
  const avec = fichiers.filter((f) => lire(f).includes(BOUTON) || /<EnteteAlertes[^>]*\sretour="\/admin/.test(lire(f)));
  check(`${p} : contient ${BOUTON} (page ou _components importes)`, avec.length > 0, `cherche dans : ${fichiers.join(", ")}`);
  for (const f of avec) {
    // En-tete des alertes : le bouton est rendu par EnteteAlertes (Entete.tsx), avant le titre.
    const src = lire(f).includes(BOUTON) ? lire(f) : lire("app/admin/conformite/alertes/_components/Entete.tsx");
    const r = avantTitre(src);
    check(`${f} : bouton avant le premier titre`, r.ok, r.detail);
  }
}

// Audit H21 : aucune liste a tenir. Toute page rangee sous une autre page de
// l'admin (son dossier parent a aussi une page) mene quelque part : bouton
// « Retour » dans la page ou dans un composant de l'admin qu'elle importe.
console.log("\n1-2 ter) Toutes les pages de detail, trouvees dans le code");
const pagesAdmin = (function marcher(d: string): string[] {
  return readdirSync(join(root, d), { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? marcher(`${d}/${e.name}`) : e.name === "page.tsx" ? [`${d}/page.tsx`] : []));
})("app/admin");
const dossiersAvecPage = new Set(pagesAdmin.map((p) => dirname(p)));
const details = pagesAdmin.filter((p) => {
  for (let d = dirname(dirname(p)); d !== "app/admin" && d.startsWith("app/admin"); d = dirname(d)) if (dossiersAvecPage.has(d)) return true;
  return false;
});
check("pages de detail trouvees (au moins 45)", details.length >= 45, `${details.length}`);
const importesAdmin = (fichier: string, vus = new Set<string>([fichier])): string[] => {
  for (const m of lire(fichier).matchAll(/from\s+"([^"]+)"/g)) {
    if (!/^(\.|@\/app\/admin|@\/components\/admin)/.test(m[1])) continue;
    const base = m[1].startsWith("@/") ? join(root, m[1].slice(2)) : resolve(dirname(join(root, fichier)), m[1]);
    const cand = [".tsx", "/index.tsx"].map((e) => base + e).find((c) => existsSync(c));
    if (!cand || vus.has(relative(root, cand))) continue;
    vus.add(relative(root, cand));
    importesAdmin(relative(root, cand), vus);
  }
  return [...vus];
};
// Trois autres facons, chacune lue dans le code : une entree du menu mene a la
// page elle-meme ; la page ne fait que renvoyer ailleurs (aucun ecran) ; un
// vrai lien vers une page parente (« ${...} » vaut un morceau d'adresse « [..] »).
const duMenu = new Set(MENU_TOUTES.map((m) => `app${m.href}`));
const forme = (d: string) => d.replace(/\$\{[^}]*\}|\[[^\]]*\]/g, "*");
const lienParent = (p: string): boolean => {
  const parents = new Set([...dossiersAvecPage].filter((d) => d !== "app/admin" && dirname(p).startsWith(`${d}/`)).map(forme));
  return importesAdmin(p).some((f) => [...lire(f).matchAll(/<(?:a|Link)\b[^<]*?\shref=(?:"([^"]+)"|\{`([^`]+)`\}|\{[^}?]+\? `([^`]+)` : "([^"]+)"\})/g)].some((m) => m.slice(1).some((h) => h && parents.has(`app${forme(h)}`))));
};
for (const p of details) {
  const src = lire(p);
  const avec = importesAdmin(p).filter((f) => f !== "app/admin/_k/Retour.tsx" && /<Retour\s[^>]*parent=/.test(lire(f)));
  const renvoi = !/<[A-Za-z>]/.test(src.slice(src.indexOf("export default")).replace(/\/\/.*$/gm, "")) && src.includes("redirect(");
  check(`${p} : bouton « Retour », lien vers la page parente, entree du menu ou simple renvoi`, avec.length > 0 || /<EnteteAlertes[^>]*\sretour="\/admin/.test(src) || duMenu.has(dirname(p)) || renvoi || lienParent(p));
}

console.log("\n3) lib/admin/retour.ts");
const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

// Off-Market (15 dec. 2026) : chaque page mene a sa page parente exacte.
const PARENTS_OFFMARKET: [string, string][] = [
  ["app/admin/offmarket/new/page.tsx", '<Retour parent="/admin/offmarket" />'],
  ["app/admin/offmarket/[id]/edit/page.tsx", '<Retour parent="/admin/offmarket" />'],
  ["app/admin/offmarket/[id]/requests/page.tsx", "<Retour parent={`/admin/offmarket/${property.id}/edit`} />"],
  ["app/admin/offmarket/requests/page.tsx", '<Retour parent="/admin/offmarket" />'],
  ["app/admin/offmarket/requests/[id]/page.tsx", '<Retour parent="/admin/offmarket/requests" />'],
];
for (const [f, b] of PARENTS_OFFMARKET) {
  const src = lire(f);
  check(`${f} : page parente exacte (${b})`, src.includes(b) && src.split(BOUTON).length === 2);
}
check("Off-Market : libelles des pages parentes",
  eq(cibleRetour("/admin/offmarket"), { cle: "offmarket" }) &&
  eq(cibleRetour("/admin/offmarket/0b0e0000-0000-4000-8000-000000000001/edit"), { cle: "offmarket_bien" }) &&
  eq(cibleRetour("/admin/offmarket/requests"), { cle: "offmarket_demandes" }) &&
  eq(cibleRetour("/admin/offmarket/requests/0b0e0000-0000-4000-8000-000000000002"), { cle: "offmarket_demande" }) &&
  eq(cibleRetour("/admin/offmarket/new"), { cle: "offmarket" }));
check('cibleRetour("/admin/contacts/C-2026-0003") = contact C-2026-0003', eq(cibleRetour("/admin/contacts/C-2026-0003"), { cle: "contact", ref: "C-2026-0003" }), JSON.stringify(cibleRetour("/admin/contacts/C-2026-0003")));
check('cibleRetour("/admin/affaires/A-2026-0001") = affaire A-2026-0001', eq(cibleRetour("/admin/affaires/A-2026-0001"), { cle: "affaire", ref: "A-2026-0001" }), JSON.stringify(cibleRetour("/admin/affaires/A-2026-0001")));
check('cibleRetour("/admin/contacts") = contacts', eq(cibleRetour("/admin/contacts"), { cle: "contacts" }), JSON.stringify(cibleRetour("/admin/contacts")));
check('cibleRetour("/admin/contacts?q=dupont") = contacts', cibleRetour("/admin/contacts?q=dupont").cle === "contacts");
check('cibleRetour("/admin/mandats?section=vente") = mandats', cibleRetour("/admin/mandats?section=vente").cle === "mandats");

const filtres = choisirRetour("/admin/contacts", "/admin/contacts/C-2026-0003", "/admin/contacts?q=dupont&role=vendeur");
check("choisirRetour : page parente avec ses filtres et sa recherche", filtres.href === "/admin/contacts?q=dupont&role=vendeur" && filtres.cible.cle === "contacts" && filtres.retourHistorique, JSON.stringify(filtres));

const ailleurs = choisirRetour("/admin/conformite/dossiers", "/admin/conformite/dossiers/D-2026-0002", "/admin/conformite/alertes/AL-2026-0004");
check("choisirRetour : venu d'une alerte, retour a l'alerte", ailleurs.href === "/admin/conformite/alertes/AL-2026-0004" && ailleurs.cible.cle === "alerte" && ailleurs.retourHistorique, JSON.stringify(ailleurs));

const sans = choisirRetour("/admin/contacts", "/admin/contacts/C-2026-0003", null);
check("choisirRetour : sans historique, la page parente", sans.href === "/admin/contacts" && sans.cible.cle === "contacts" && !sans.retourHistorique, JSON.stringify(sans));

const externe = choisirRetour("/admin/leads", "/admin/leads/123", "/fr/biens/x");
check("choisirRetour : venu du site public, la page parente", externe.href === "/admin/leads" && !externe.retourHistorique, JSON.stringify(externe));

const enfant = choisirRetour("/admin/contacts", "/admin/contacts/C-2026-0003", "/admin/contacts/C-2026-0003/modifier");
check("choisirRetour : venu d'une sous-page, la page parente", enfant.href === "/admin/contacts" && !enfant.retourHistorique, JSON.stringify(enfant));

const connexion = choisirRetour("/admin/leads", "/admin/leads/123", "/admin/login");
check("choisirRetour : venu de la connexion, la page parente", connexion.href === "/admin/leads", JSON.stringify(connexion));

const section = choisirRetour("/admin/mandats?section=vente", "/admin/mandats/abc", null);
check("choisirRetour : parent avec parametre garde tel quel sans historique", section.href === "/admin/mandats?section=vente" && section.cible.cle === "mandats", JSON.stringify(section));

console.log("\n4) Traductions admin_kit.retour");
const srcRetour = lire("lib/admin/retour.ts");
const union = srcRetour.match(/export type CleRetour =([^;]+);/);
const cles = union ? [...union[1].matchAll(/"([a-z_]+)"/g)].map((m) => m[1]) : [];
check("CleRetour lue dans lib/admin/retour.ts", cles.length > 10, `cles : ${cles.length}`);
for (const lang of ["fr", "en", "de"]) {
  const msgs = JSON.parse(lire(`messages/${lang}.json`)) as { admin_kit?: { retour?: Record<string, string>; fenetre?: Record<string, string> } };
  const r = msgs.admin_kit?.retour ?? {};
  const manquantes = cles.filter((c) => typeof r[c] !== "string" || r[c].trim() === "");
  check(`${lang} : toutes les cles traduites`, manquantes.length === 0, `manquantes : ${manquantes.join(", ")}`);
  const tirets = Object.entries(r).filter(([, v]) => /[\u2014\u2013]/.test(v)).map(([k]) => k);
  check(`${lang} : aucun tiret long ni moyen`, tirets.length === 0, tirets.join(", "));
  for (const c of ["contact", "affaire", "dossier", "alerte"]) {
    if (typeof r[c] === "string") check(`${lang} : ${c} nomme la reference ({ref})`, r[c].includes("{ref}"), r[c]);
  }
  check(`${lang} : admin_kit.fenetre.fermer traduit`, typeof msgs.admin_kit?.fenetre?.fermer === "string" && msgs.admin_kit.fenetre.fermer.trim() !== "");
}

console.log("\n5) Fenetre partagee");
const fen = lire("app/admin/_k/Fenetre.tsx");
check("Fenetre.tsx : bouton Fermer", /<button[^>]*onClick=\{fermer\}[^>]*>\s*\{t\("fenetre\.fermer"\)\}/.test(fen));
check("Fenetre.tsx : Echap gere (onCancel)", /onCancel=\{/.test(fen) && /fermer\(\)/.test(fen.slice(fen.indexOf("onCancel"))));

console.log("\n6) Composant partage");
const comp = lire("app/admin/_k/Retour.tsx");
check("Retour.tsx : classe k-retour", comp.includes('className="k-retour"'));
const css = lire("app/admin/admin-theme.css");
const regle = css.match(/body\[data-admin\] \.k-retour \{([^}]*)\}/);
check("admin-theme.css : .k-retour sous body[data-admin], hauteur 48 px", !!regle && /min-height:\s*48px/.test(regle[1]));
check("admin-theme.css : .k-retour jamais coupe (max-width 100 %)", !!regle && /max-width:\s*100%/.test(regle[1]));

console.log(`\n${ok} OK, ${ko} ECHEC`);
process.exit(ko ? 1 : 0);
