// Nouvel admin 2027 : menu, rangement, epingles et recherche. Composants
// rendus sans navigateur, fausse base, aucun reseau, donnees fictives.
// Lancement : pnpm test:admin-2027
import { strict as assert } from "node:assert";
import { readdirSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { as, session } from "./test-helpers/fake-next";
import { COOKIE_REPLI, COOKIE_THEME } from "../lib/admin2027/themes";
import { installFakeSupabase } from "./test-helpers/fake-supabase";
import { compteur } from "./test-helpers/compteur";

const { test, fin } = compteur();
const root = join(import.meta.dirname, "..");
const lire = (p: string) => readFileSync(join(root, p), "utf8");
const LANGUES = ["fr", "en", "de"] as const;
type Langue = (typeof LANGUES)[number];
const messages = Object.fromEntries(LANGUES.map((l) => [l, JSON.parse(lire(`messages/${l}.json`))])) as Record<Langue, Record<string, Record<string, string>>>;

const BIEN = { id: "00000000-0000-4000-8000-000000000101", reference: "TEST-101", title_fr: "Maison Exemple", city: "Commune Exemple", status: "published", is_published: true, transaction: "sale", property_type: "house" };
const db = installFakeSupabase({ properties: [BIEN] });
const { MENU_TOUTES, MENU_RESPONSABLES } = await import("../components/admin/admin-menu");
const { LIENS_FIXES } = await import("../components/admin/admin-rubriques");
const m = await import("../lib/admin2027/menu");
const { NextIntlClientProvider } = createRequire(import.meta.url)("next-intl") as typeof import("next-intl");
const { AdminNavProvider } = await import("../components/admin/AdminNavProvider");
const { CoqueA27 } = await import("../components/admin/a27/CoqueA27");
const { Recherche } = await import("../components/admin/a27/Recherche");
const { Epingler } = await import("../components/admin/a27/Epingler");

const NOMBRES = { leads: 3, properties: 2, mandats: 4 };
const rendre = (l: Langue, n: ReactNode, masquees: readonly string[] = []) => {
  const manquants: string[] = [];
  const fournisseur = { locale: l, messages: messages[l], timeZone: "Europe/Luxembourg", onError: (e: Error) => void manquants.push(e.message) };
  const html = renderToStaticMarkup(
    createElement(
      NextIntlClientProvider,
      fournisseur as never,
      createElement(AdminNavProvider, { initialDisposition: null, disponible: true, initialCounts: NOMBRES, initialSecurite: { etat: "ok", alertes: 0 } as never, compte: "Compte Exemple", masquees, children: n }),
    ),
  );
  assert.deepEqual(manquants, [], `${l} : textes absents`);
  return html;
};
const coque = (n: ReactNode) => createElement(CoqueA27, { theme: "sapin", repliee: false, children: n });

await test("textes : memes cles et memes variables en francais, anglais et allemand, sans tiret long ni moyen", () => {
  const variables = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((x) => x[1]).sort();
  const fr = messages.fr.admin_2027;
  for (const l of LANGUES) {
    const t = messages[l].admin_2027;
    assert.deepEqual(Object.keys(t), Object.keys(fr), l);
    for (const [k, v] of Object.entries(t)) {
      assert.ok(v.trim() && !/[\u2013\u2014]/.test(v), `${l} ${k}`);
      assert.deepEqual(variables(v), variables(fr[k]), `${l} ${k}`);
    }
  }
});

await test("textes : chaque entree, chaque action et chaque texte ecrit dans un composant existe", () => {
  const fr = messages.fr.admin_2027;
  for (const x of m.ENTREES) assert.ok(fr[`entree_${x.id}`], x.id);
  for (const a of m.ACTIONS) assert.ok(fr[`action_${a.id}`], a.id);
  for (const g of m.GROUPES) if (g !== "bas") assert.ok(fr[`groupe_${g}`], g);
  let n = 0;
  for (const f of readdirSync(join(root, "components/admin/a27")).filter((x) => x.endsWith(".tsx"))) {
    for (const x of lire(`components/admin/a27/${f}`).matchAll(/\bt\("(\w+)"/g)) {
      n++;
      assert.ok(fr[x[1]] ?? messages.fr.admin_menu[x[1]], `${f} : ${x[1]}`);
    }
  }
  assert.ok(n > 10, `${n} textes trouves, controle sans valeur`);
});

await test("menu : aucune page de l'ancien menu n'est perdue, aucune n'est en double", () => {
  const reste = m.pagesDuReste();
  const adresses = [...m.ENTREES.map((x) => x.href), ...reste.flatMap((g) => g.pages.map((p) => p.href))];
  for (const p of MENU_TOUTES) assert.equal(adresses.filter((h) => h === p.href).length, 1, p.href);
  const liens = reste.flatMap((g) => g.liens.map((x) => x.href));
  for (const x of LIENS_FIXES) assert.ok(liens.includes(x.href), x.href);
  const vus = m.pagesDuReste(MENU_RESPONSABLES).flatMap((g) => g.pages.map((p) => p.id));
  assert.ok(MENU_RESPONSABLES.length > 0);
  for (const id of MENU_RESPONSABLES) assert.ok(!vus.includes(id), `${id} montre a un compte sans ce role`);
});

await test("menu : chaque entree, page du reste, lien et action mene a une page qui existe et qui est gardee", () => {
  const reste = m.pagesDuReste();
  const adresses = [...m.ENTREES, ...m.ACTIONS, ...reste.flatMap((g) => [...g.pages, ...g.liens])].map((x) => x.href.split(/[?#]/)[0]);
  assert.ok(adresses.length > 50, `${adresses.length} adresses`);
  for (const a of [...new Set([...adresses, "/admin/apercu-2027"])]) {
    const dossier = `app${a.startsWith("/admin/rubrique/") ? "/admin/rubrique/[nom]" : a}`;
    assert.ok(readdirSync(join(root, dossier)).includes("page.tsx"), a);
  }
  // Nouvelles adresses et page d'accueil : la garde avant toute lecture.
  for (const p of ["app/admin/page.tsx", "app/admin/apercu-2027/page.tsx", "app/admin/settings/page.tsx", "app/admin/agenda/page.tsx", "app/admin/properties/page.tsx", "app/admin/properties/[id]/suivi/page.tsx"]) {
    const corps = lire(p).split("export default async function")[1];
    const garde = corps.indexOf("await requireAdminPage()");
    assert.ok(garde >= 0 && garde < corps.search(/etatA27\(|chargerBriefing\(|supabaseService\(/), p);
  }
});

await test("rangement : deplacer, relire, valeur abimee, entree inconnue, en double ou absente", () => {
  const o = m.rangementOrigine();
  const toutes = (r: typeof o) => m.GROUPES.flatMap((g) => r[g]).sort();
  const attendu = m.ENTREES.map((x) => x.id).sort();
  assert.deepEqual(toutes(o), attendu);
  const d = m.deplacerEntree(o, "messages", "biens");
  assert.deepEqual(d.affaires.slice(0, 2), ["messages", "biens"]);
  assert.ok(!d.maintenant.includes("messages") && o.maintenant.includes("messages"), "l'origine ne change pas");
  assert.ok(!m.estRangementOrigine(d) && m.estRangementOrigine(o));
  assert.deepEqual(m.lireRangement(JSON.stringify(d)), d);
  for (const brut of [null, "", "{", "[]", "3", "null"]) assert.deepEqual(m.lireRangement(brut), o, String(brut));
  const sale = m.lireRangement(JSON.stringify({ maintenant: ["messages", "messages", "inconnue", 4], affaires: "faux", image: ["messages"] }));
  assert.deepEqual(toutes(sale), attendu);
  assert.deepEqual(m.deplacerEntree(o, "inconnue", "biens"), o);
});

await test("pastilles : somme, urgence, et aucune pastille a zero", () => {
  assert.equal(m.pastilleDe(["leads"], { leads: 0 }), null);
  assert.equal(m.pastilleDe([], { leads: 3 }), null);
  assert.deepEqual(m.pastilleDe(["leads"], NOMBRES), { nombre: 3, urgent: true });
  assert.deepEqual(m.pastilleDe(["properties", "mandats"], NOMBRES), { nombre: 6, urgent: false });
});

await test("page active : briefing, agenda, fiche, et page du reste", () => {
  assert.deepEqual(m.actives("/admin", false), { entree: "briefing", page: null });
  assert.deepEqual(m.actives("/admin", true), { entree: null, page: "auj.journee" });
  assert.deepEqual(m.actives("/admin/agenda", false), { entree: "agenda", page: null });
  assert.ok(m.pagesDuReste().some((g) => g.liens.some((l) => l.href === m.ADRESSE_JOURNEE)), "Ma journee reste dans le menu");
  assert.equal(m.actives("/admin/properties/101", false).entree, "biens");
  assert.deepEqual(m.actives("/admin/mandats", false), { entree: null, page: "biens.mandats" });
});

await test("epingles : adresse et reference seulement, jamais un nom ni une autre adresse", () => {
  const e = { href: "/admin/contacts/TEST-1", reference: "TEST-1" };
  const l = m.basculerEpingle([], e);
  assert.deepEqual(l, [e]);
  assert.deepEqual(m.basculerEpingle(l, e), []);
  for (const faux of ["https://exemple.test/admin/contacts/1", "//exemple.test", "/admin/settings", "javascript:alert(1)", "/admin/contacts/../settings"]) assert.deepEqual(m.basculerEpingle([], { href: faux, reference: "TEST-1" }), [], faux);
  assert.deepEqual(m.lireEpingles(JSON.stringify([{ ...e, nom: "Client Exemple 1" }, e, { href: 3 }])), [e]);
  assert.deepEqual(m.lireEpingles("{"), []);
  const trop = Array.from({ length: 20 }, (_, i) => ({ href: `/admin/contacts/TEST-${i}`, reference: `TEST-${i}` }));
  assert.equal(m.lireEpingles(JSON.stringify(trop)).length, m.EPINGLES_MAX);
});

await test("ecran : toutes les pages, pastille, entree active, barre du telephone, dans les trois langues", () => {
  for (const l of LANGUES) {
    const t = messages[l].admin_2027;
    const html = rendre(l, coque(createElement("p", null, "contenu de la page")));
    assert.ok(html.includes("contenu de la page"), l);
    for (const p of MENU_TOUTES) assert.ok(html.includes(`href="${p.href}"`), `${l} ${p.href}`);
    for (const x of m.ENTREES) assert.ok(html.includes(`<span class="a27-entree-nom">${t[`entree_${x.id}`].replace(/'/g, "&#x27;")}</span>`), `${l} ${x.id}`);
    assert.ok(html.includes(`aria-label="${t.pastille_urgente.replace("{nom}", t.entree_messages).replace("{n}", "3")}"`), l);
    assert.match(html, /<a(?=[^>]*aria-current="page")(?=[^>]*href="\/admin")[^>]*>/);
    const pouce = html.slice(html.indexOf("data-admin-bottom-nav"));
    for (const k of ["entree_briefing", "entree_agenda", "entree_messages", "tout"]) assert.ok(pouce.includes(`<span>${t[k]}</span>`), `${l} ${k}`);
  }
});

await test("ecran : la page reservee au responsable n'est pas montree aux autres", () => {
  const html = rendre("fr", coque(null), MENU_RESPONSABLES);
  for (const id of MENU_RESPONSABLES) assert.ok(!html.includes(`href="${MENU_TOUTES.find((p) => p.id === id)!.href}"`), id);
});

await test("bouton Epingler : present dans le nouvel admin, absent de l'ancien", () => {
  const bouton = createElement(Epingler, { href: "/admin/contacts/TEST-1", reference: "TEST-1" });
  assert.equal(rendre("fr", bouton), "");
  assert.ok(rendre("fr", coque(bouton)).includes(messages.fr.admin_2027.epingler));
});

await test("fenetre de recherche : champ nomme, actions proposees, dans les trois langues", () => {
  for (const l of LANGUES) {
    const html = rendre(l, createElement(Recherche, { surFermeture: () => undefined }));
    assert.match(html, /role="combobox"/);
    for (const a of m.ACTIONS) assert.ok(html.includes(`href="${a.href.replace(/&/g, "&amp;")}"`) && html.includes(messages[l].admin_2027[`action_${a.id}`].replace(/'/g, "&#x27;")), `${l} ${a.id}`);
  }
});

await test("theme et repli : gardes par le serveur, seulement avec une session complete et une valeur connue", async () => {
  const { retenirThemeAction, retenirRepliAction } = await import("../app/admin/apparence-actions");
  session.cookies.clear();
  for (const qui of ["anonymous", "no_second_factor", "stranger"] as const) {
    as(qui);
    assert.deepEqual(await retenirThemeAction("chaux"), { ok: false, erreur: "session" }, qui);
    assert.deepEqual(await retenirRepliAction(true), { ok: false, erreur: "session" }, qui);
  }
  as("admin");
  assert.deepEqual(await retenirThemeAction("rouge"), { ok: false, erreur: "valeur" });
  assert.deepEqual(await retenirRepliAction("1" as never), { ok: false, erreur: "valeur" });
  assert.ok(!session.cookies.has(COOKIE_THEME) && !session.cookies.has(COOKIE_REPLI));
  assert.deepEqual([await retenirThemeAction("chaux"), await retenirRepliAction(true)], [{ ok: true }, { ok: true }]);
  assert.deepEqual([session.cookies.get(COOKIE_THEME)?.value, session.cookies.get(COOKIE_REPLI)?.value], ["chaux", "1"]);
});

await test("recherche de fiches : refusee sans session complete, sans lire la base", async () => {
  const { chercherFichesAction } = await import("../app/admin/recherche-actions");
  for (const qui of ["anonymous", "no_second_factor", "stranger"] as const) {
    as(qui);
    db.calls.length = 0;
    assert.deepEqual(await chercherFichesAction("TEST-101"), { ok: false, erreur: "session" }, qui);
    assert.ok(!db.calls.some((c) => /^(properties|crm_contacts):/.test(c)), `${qui} : ${db.calls.join()}`);
  }
});

await test("recherche de fiches : reference, titre sans accent ni majuscule, requete trop courte ou invalide", async () => {
  const { chercherFichesAction } = await import("../app/admin/recherche-actions");
  as("admin");
  const attendue = { genre: "bien", href: `/admin/properties/${BIEN.id}`, reference: BIEN.reference, nom: BIEN.title_fr };
  for (const q of ["TEST-101", "  maïson exemple ", "commune maison"]) {
    const r = await chercherFichesAction(q);
    assert.ok(r.ok && r.fiches.some((f) => JSON.stringify(f) === JSON.stringify(attendue)), `${q} : ${JSON.stringify(r)}`);
  }
  for (const q of ["", "a", 12 as never, null as never]) assert.deepEqual(await chercherFichesAction(q), { ok: true, fiches: [], incomplet: false });
});

await test("recherche de fiches : une lecture en panne est dite, jamais montree comme un resultat vide", async () => {
  const { chercherFichesAction } = await import("../app/admin/recherche-actions");
  as("admin");
  db.missing.add("properties");
  const r = await chercherFichesAction("TEST-101");
  db.missing.delete("properties");
  assert.ok(r.ok && r.incomplet, JSON.stringify(r));
});

await fin();
