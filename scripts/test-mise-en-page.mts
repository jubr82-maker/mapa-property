// Mise en page publique, typographie, estimation et immeuble de rapport
// (27 dec. 2026). En memoire : fausse base, faux SMTP, aucun reseau, aucun
// .env.local, donnees fictives seulement.
// Lancement : node --import tsx scripts/test-mise-en-page.mts
import { strict as assert } from "node:assert";
import { randomBytes } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import "./test-helpers/fake-next";
import { installFakeSupabase } from "./test-helpers/fake-supabase";
import { installerSql74 } from "./test-helpers/sql74";
import { lignesTarifs, TARIFS } from "./test-helpers/tarifs";

const root = join(import.meta.dirname, "..");
const lire = (p: string) => readFileSync(join(root, p), "utf8");
const LANGUES = ["fr", "en", "de"] as const;
type Langue = (typeof LANGUES)[number];
const msgs = Object.fromEntries(LANGUES.map((l) => [l, JSON.parse(lire(`messages/${l}.json`))])) as Record<Langue, Record<string, Record<string, unknown>>>;
const vrai = { log: console.log, info: console.info, warn: console.warn, error: console.error };
const muet = () => {};
let ok = 0;
let ko = 0;
const test = async (nom: string, fn: () => void | Promise<void>) => {
  Object.assign(console, { log: muet, info: muet, warn: muet, error: muet });
  try {
    await fn();
    ok++;
    vrai.log(`PASS ${nom}`);
  } catch (e) {
    ko++;
    vrai.log(`FAIL ${nom}\n  ${e instanceof Error ? (e.message.trim() || e.stack || e.name).slice(0, 1200) : e}`);
  }
};

for (const k of ["TURNSTILE_SECRET_KEY", "NEXT_PUBLIC_TURNSTILE_SITE_KEY", "OUTLOOK_BROUILLONS_ACTIF", "NEXT_PUBLIC_SITE_URL", "VERCEL_ENV"]) delete process.env[k];
process.env.FIELD_ENCRYPTION_KEY = randomBytes(32).toString("base64");
Object.assign(process.env, { SMTP_HOST: "smtp.fictif.invalid", SMTP_PORT: "465", SMTP_USER: "fictif", SMTP_PASSWORD: "fictif" });
const db = installFakeSupabase({
  estimation_requests: [], estimation_avis: [], estimation_visite_journal: [], email_log: [], email_preferences: [], reglages_prix: lignesTarifs(), reglages_prix_historique: [],
  prix_officiels_imports: [], prix_officiels_lignes: [], admin_taches: [], admin_taches_cochees: [], quiz: [], publications_semaine: [], crm_affaires: [], kyc_dossiers: [], leads: [], reseaux_publications: [], properties: [],
});
installerSql74(db);
const envois: unknown[] = [];
(createRequire(import.meta.url)("nodemailer") as { createTransport: () => unknown }).createTransport = () => ({ sendMail: async (m: unknown) => void envois.push(m) });

const { typographie } = await import("../lib/format/typographie");
const { rubriqueActive, ancre } = await import("../lib/ui/sommaire");
const { lignesTarif, TARIFS_EN_TABLEAU } = await import("../lib/legal/tableau-honoraires");
const Q = await import("../components/forms/estimate-questionnaire-logic");
const { EstimateQuestionnaire } = await import("../components/forms/EstimateQuestionnaire");
const { ImmeubleForm } = await import("../components/forms/ImmeubleForm");
const { default: PageEstimer } = await import("../app/[locale]/services/estimer/page");
const { default: PageImmeuble, generateMetadata } = await import("../app/[locale]/services/estimer/immeuble-de-rapport/page");
const { POST } = await import("../app/api/estimate/route");
const T = await import("../lib/estimation/tarifs-visite");
const { chargerJournee } = await import("../lib/pilotage/journee");
const { supabaseService } = await import("../lib/supabase-service");

const { NextIntlClientProvider } = createRequire(import.meta.url)("next-intl") as typeof import("next-intl");
const rendre = (n: ReactNode, l: Langue) => renderToStaticMarkup(createElement(NextIntlClientProvider, { locale: l, messages: msgs[l] as never, timeZone: "Europe/Luxembourg" } as never, n));
const texteDe = (h: string) => h.replace(/<(script|style)[\s\S]*?<\/\1>/g, "").replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/&amp;/g, "&").replace(/\s+/g, " ");
const INSECABLES = "\u00a0\u202f";

// --- 1. Gabarit ------------------------------------------------------------------

await test("1. aucune page publique n'enferme tout son contenu dans une colonne etroite", () => {
  const fichiers = (d: string): string[] => readdirSync(join(root, d), { withFileTypes: true }).flatMap((f) => (f.isDirectory() ? fichiers(`${d}/${f.name}`) : f.name === "page.tsx" ? [`${d}/${f.name}`] : []));
  const pages = fichiers("app/[locale]").filter((p) => !/test-bandeaux|test-scroll/.test(p));
  assert.ok(pages.length > 25, String(pages.length));
  for (const p of pages) {
    // Le portrait de la page auteur est une image, pas une colonne de texte.
    const s = lire(p).replace("mx-auto aspect-[4/5] w-full max-w-[420px]", "");
    const etroits = [...s.matchAll(/mx-auto[^"`]*\bmax-w-(?:xl|[2-7]xl|prose|screen-\w+|\[\d+px\])/g)].map((m) => m[0]);
    assert.deepEqual(etroits, [], p);
  }
  assert.match(lire("app/globals.css"), /--largeur-page:\s*85rem/);
  assert.match(lire("app/globals.css"), /--mesure-lecture:\s*70ch/);
});

await test("1c. sommaire : rubrique active, bas de page, ancres stables ; tarifs en deux colonnes dans trois langues", async () => {
  const h = [{ id: "a", haut: -400 }, { id: "b", haut: 40 }, { id: "c", haut: 900 }];
  assert.equal(rubriqueActive(h, false), "b");
  assert.equal(rubriqueActive(h, true), "c");
  assert.equal(ancre("Honoraires de vente & TVA", 0), "honoraires-de-vente-tva-1");
  assert.equal(ancre("?", 1), "rubrique-2");
  for (const l of LANGUES) {
    const { honoraires } = await import("../lib/legal/honoraires");
    for (const [rang, phrases] of Object.entries(TARIFS_EN_TABLEAU)) {
      const p = honoraires[l].sections[Number(rang)].paragraphs;
      for (const i of phrases) {
        const lignes = lignesTarif(p[i]);
        assert.ok(lignes.length > 0 && lignes.every((x) => x.libelle && x.montant && !/TTC/.test(x.montant)), `${l} ${rang}.${i}`);
      }
    }
  }
  for (const p of ["cgu", "cgv", "honoraires", "intelligence-artificielle", "mentions-legales", "rgpd"]) assert.match(lire(`app/[locale]/legal/${p}/page.tsx`), /sommaire/, p);
});

await test("controle neutre : sans sommaire, une seule colonne ; consigne du choix masquee ensuite ; marges communes a l'accueil", async () => {
  assert.match(lire("components/layout/GabaritTexte.tsx"), /lg:has-\[>\[data-sommaire\]\]:grid-cols-/);
  assert.match(lire("app/[locale]/services/estimer/page.tsx"), /group-has-\[\[data-estimation-ecran\]:not\(\[data-estimation-ecran=type\]\)\]\/estimer:hidden/);
  // Les deux classes existent vraiment dans la feuille compilee.
  const { feuilles } = await import("./captures-nuit/feuille");
  const css = (await feuilles(root)).publique;
  assert.match(css, /:has\(>\s*\[data-sommaire\]\)/);
  assert.match(css, /:has\(\*:is\(\[data-estimation-ecran\]:not\(\[data-estimation-ecran=type\]\)\)\)/);
  assert.match(css, /\.page-marges\s*\{/);
  for (const f of ["app/[locale]/page.tsx", ...readdirSync(join(root, "components/home")).filter((x) => x.endsWith(".tsx")).map((x) => `components/home/${x}`)]) assert.doesNotMatch(lire(f), /<section[^>]*\bpx-6\b/, f);
});

// --- 2. Titre fantome -------------------------------------------------------------

await test("2. menu : la liste se ferme au clic, l'en-tete a un fond plein", () => {
  const h = lire("components/layout/Header.tsx").replace(/\/\/.*$/gm, "");
  assert.ok(!/bg-bg\/(8|9)\d/.test(h) && /setFerme\(true\)/.test(h) && /onMouseLeave/.test(h));
});

// --- 3. Typographie ---------------------------------------------------------------

await test("3. « Autres pays : sur devis », « 350 € HT », « 17 % », guillemets : jamais coupes", () => {
  assert.match(typographie("Autres pays : sur devis"), new RegExp(`pays[${INSECABLES}]: sur devis`));
  assert.match(typographie("350 € HT + TVA 17 %"), new RegExp(`350[${INSECABLES}]€.*17[${INSECABLES}]%`));
  assert.match(typographie("Il dit « oui » ! Vraiment ?"), new RegExp(`«[${INSECABLES}]oui[${INSECABLES}]»[${INSECABLES}]! Vraiment[${INSECABLES}]\\?`));
  assert.match(typographie("85 m² et 3 pièces"), new RegExp(`85[${INSECABLES}]m²`));
});

await test("3. adresses et attributs intacts", () => {
  for (const x of ["https://mapaproperty.lu/fr/faq?a=1:2", "exemple1@domaine-test.lu"]) assert.equal(typographie(x), x);
  const html = '<a href="https://exemple.lu/?q=a : b" title="Prix : 350 €">Prix : 350 €</a>';
  const r = typographie(html);
  assert.ok(r.startsWith('<a href="https://exemple.lu/?q=a : b" title="Prix : 350 €">'), r);
  assert.match(r, new RegExp(`>Prix[${INSECABLES}]: 350[${INSECABLES}]€</a>`));
});

// --- 4. Choix du bien -------------------------------------------------------------

const params = (l: Langue) => ({ params: Promise.resolve({ locale: l }) });
/** Page rendue par le serveur : composants serveur (FAQ, recherches) sans donnee, donc vides. */
const { isValidElement, cloneElement } = await import("react");
async function resoudre(n: ReactNode): Promise<ReactNode> {
  if (Array.isArray(n)) return Promise.all(n.map(resoudre)) as Promise<ReactNode>;
  if (!isValidElement(n)) return n;
  const e = n as React.ReactElement<Record<string, unknown>>;
  if (typeof e.type === "function" && e.type.constructor.name === "AsyncFunction") return resoudre(await (e.type as unknown as (p: unknown) => Promise<ReactNode>)(e.props));
  const c = e.props.children as ReactNode;
  return c === undefined ? e : cloneElement(e, {}, ...(Array.isArray(c) ? ((await resoudre(c)) as ReactNode[]) : [await resoudre(c)]));
}
const pageRendue = async (P: unknown, l: Langue) => rendre(await resoudre(createElement(P as () => ReactNode, params(l) as never) as unknown as ReactNode), l);

const estimer = {} as Record<Langue, string>;
for (const l of LANGUES) estimer[l] = await pageRendue(PageEstimer, l);

await test("4. le choix du bien est le premier element interactif, sans texte d'etapes avant lui", () => {
  for (const l of LANGUES) {
    const h = estimer[l];
    const premier = /<(?:a|button|input|select|textarea|summary)\b[^>]*>/.exec(h);
    assert.ok(premier && /role="radio"/.test(premier[0]), `${l} : ${premier?.[0]}`);
    const avant = texteDe(h.slice(0, h.indexOf('role="radiogroup"')));
    for (const k of ["step_1", "step_2", "step_3", "how_end", "how_title"]) assert.ok(!avant.includes(String(msgs[l].estimate_page[k])), `${l} ${k}`);
    assert.ok(avant.includes(String(msgs[l].estimate_page.title)) && avant.length < 260, `${l} : ${avant.length}`);
  }
});

await test("4. quatre cartes sur une rangee (deux par ligne en dessous), l'immeuble sur une ligne a part vers sa page", () => {
  assert.deepEqual([...Q.TYPES_QUESTIONNAIRE], ["appartement", "maison", "terrain", "commerce"]);
  const h = estimer.fr;
  const groupe = h.slice(h.indexOf('role="radiogroup"'), h.indexOf("data-ligne-immeuble"));
  assert.equal((groupe.match(/role="radio"/g) ?? []).length, 4);
  assert.match(groupe, /grid-cols-2[^"]*lg:grid-cols-4/);
  assert.ok(!texteDe(groupe).includes("Immeuble de rapport"));
  const ligne = /<a[^>]*data-ligne-immeuble[^>]*>[\s\S]*?<\/a>/.exec(h)?.[0] ?? "";
  assert.match(ligne, /href="[^"]*\/services\/estimer\/immeuble-de-rapport"/);
  assert.match(texteDe(ligne), /Immeuble de rapport .*Estimation sur dossier/);
  // Ordre : cartes, ligne immeuble, « Continuer », « Comment ça se passe ».
  const ordre = ["data-ligne-immeuble", "Continuer", "data-estimation-transparence"].map((x) => h.indexOf(x));
  assert.ok(ordre.every((x) => x > 0) && ordre[0] < ordre[1] && ordre[1] < ordre[2], ordre.join());
  assert.ok(!/TTC/.test(texteDe(h)));
});

// --- 5. Deux colonnes -------------------------------------------------------------

const react = createRequire(import.meta.url)("react") as { useState: (x: unknown) => unknown };
const etatDeReact = react.useState;
const E = { titre: "TITRE-REPERES", question: "QUESTION-REPERES", etapes: [{ label: "L", texte: "X" }], bref: ["b1", "b2", "b3", "b4"], fin: "FIN" };
/** Le composant tel quel, ouvert sur une question avec des reponses fictives (meme methode que les captures). */
const question = (etape: string, etat: Record<string, unknown>) => {
  let rang = -1;
  react.useState = (x) => {
    rang = x === Q.INITIAL_STATE ? 0 : rang < 0 || rang > 4 ? -1 : rang + 1;
    return etatDeReact(rang === 0 ? { ...Q.INITIAL_STATE, ...etat } : rang === 1 ? etape : x);
  };
  try {
    return rendre(createElement(EstimateQuestionnaire, { places: [], tarifs: TARIFS, mention: "MENTION", explications: E }), "fr");
  } finally {
    react.useState = etatDeReact;
  }
};

await test("5. questions : colonne droite collante, quatre lignes, reponses avec crayon ; volet « Vos réponses (n) » sous 1024 px", () => {
  const h = question("surface", { type: "appartement", locality: "Steinfort", commune: "Steinfort" });
  assert.match(h, /lg:grid-cols-\[minmax\(0,2fr\)_minmax\(0,1fr\)\]/);
  const droite = h.slice(h.indexOf("data-colonne-reperes"), h.indexOf("</aside>"));
  assert.match(droite, /sticky/);
  for (const x of ["TITRE-REPERES", "b1", "b4", "Vos réponses", "Appartement"]) assert.ok(droite.includes(x), x);
  assert.equal((droite.match(/aria-label="Modifier/g) ?? []).length, 2);
  assert.match(h, /<details[^>]*lg:hidden[^>]*>[\s\S]*?Vos réponses \(2\)/);
  assert.ok(h.includes("MENTION"));
  assert.ok(!question("type", {}).includes("data-colonne-reperes"));
});

// --- 6. Immeuble de rapport ---------------------------------------------------------

await test("6. page : textes, huit documents, aucun envoi de fichier, trois langues, aucun TTC", async () => {
  for (const l of LANGUES) {
    const h = await pageRendue(PageImmeuble, l);
    const m = msgs[l].estimate_building as Record<string, string>;
    const x = texteDe(h).replace(/[\u00a0\u202f]/g, " ");
    for (const k of ["title", "intro", "docs_title", "doc_1", "doc_8", "after"]) assert.ok(x.includes(m[k].replace(/[\u00a0\u202f]/g, " ")), `${l} ${k}`);
    const documents = h.slice(h.indexOf("data-documents"));
    assert.equal((documents.slice(0, documents.indexOf("</ul>")).match(/<li/g) ?? []).length, 8);
    assert.ok(!/type="file"|multipart/.test(h) && !/TTC/.test(x));
    assert.equal((h.match(/<h1/g) ?? []).length, 1);
    assert.equal((h.slice(h.indexOf("data-immeuble-form")).match(/role="radio"/g) ?? []).length, 8);
    assert.deepEqual(Object.keys(m).sort(), Object.keys(msgs.fr.estimate_building).sort(), l);
  }
  assert.ok(!/type="file"|FormData|\/upload/.test(lire("components/forms/ImmeubleForm.tsx")));
});

await test("6. metadonnees, fil d'Ariane, plan du site, adresses connues", async () => {
  for (const l of LANGUES) {
    const m = await generateMetadata(params(l));
    const s = JSON.stringify(m);
    assert.ok(s.includes(`/${l}/services/estimer/immeuble-de-rapport`), `${l} canonique : ${s.slice(0, 300)}`);
    for (const x of LANGUES) assert.ok(s.includes(`/${x}/services/estimer/immeuble-de-rapport`), `${l} hreflang ${x}`);
    const seo = (msgs[l].seo_pages as Record<string, { title: string; description: string }>).estimate_building;
    assert.ok(seo.title.length <= 60 && seo.description.length <= 155);
    assert.equal(typeof msgs[l].breadcrumb.estimate_building, "string");
  }
  for (const f of ["lib/sitemaps.ts", "lib/breadcrumbs.ts", "lib/page-introuvable.ts", "proxy.ts"]) assert.ok(lire(f).includes("services/estimer/immeuble-de-rapport"), f);
});

await test("6. ancien lien : ?etape=immeuble et ?etape=loyers menent a la page, la source de la visite reste", () => {
  const s = lire("components/forms/EstimateQuestionnaire.tsx");
  assert.match(s, /voulu === "immeuble" \|\| voulu === "loyers"/);
  assert.match(s, /window\.location\.replace\(`\/\$\{locale\}\$\{PAGE_IMMEUBLE\}/);
});

let visiteur = 1;
const corps = { type: "immeuble", dossier: true, unitsCount: 6, country: "LU", commune: "Steinfort", locality: "Steinfort", visiteDemandee: true, contactFirstName: "Client", contactLastName: "Exemple Un", contactEmail: "exemple1@domaine-test.lu", rgpdConsent: true, locale: "fr", replyLang: "fr", delaiVente: "succession" };
const poster = async (c: Record<string, unknown>) => {
  for (const t of ["estimation_requests", "estimation_avis"]) db.tables[t] = [];
  envois.length = 0;
  const r = await POST(new Request("http://local.test/api/estimate", { method: "POST", headers: { "content-type": "application/json", "x-forwarded-for": `198.51.100.${visiteur++}` }, body: JSON.stringify({ ...corps, ...c }) }));
  return { status: r.status, json: await r.json(), inputs: (db.tables.estimation_requests[0]?.inputs ?? null) as Record<string, unknown> | null };
};

await test("6. demande : enregistree en type immeuble avec sa raison, dans les deux parcours ; « devis » si Convenance", async () => {
  const vente = await poster({ delaiVente: "3_mois" });
  assert.equal(vente.status, 200, JSON.stringify(vente.json));
  assert.deepEqual([vente.inputs?.type, vente.inputs?.unitsCount, vente.inputs?.delaiVente], ["immeuble", 6, "3_mois"]);
  const v = T.lireVisite(vente.inputs);
  assert.deepEqual([v.parcours, v.demandee, v.surDevis, v.tarif], ["vente", true, false, null]);
  assert.ok(envois.length > 0, "e-mails existants partis (faux SMTP)");
  for (const raison of ["succession", "separation", "banque", "valeur_seule"]) {
    const r = await poster({ delaiVente: raison });
    assert.equal(r.status, 200, raison);
    const c = T.lireVisite(r.inputs);
    assert.deepEqual([c.parcours, c.demandee, c.surDevis, c.tarif], ["convenance", true, true, null], raison);
  }
  // Tache « devis a envoyer » de la page Aujourd'hui.
  Object.assign(db.tables.estimation_requests[0], { created_at: new Date().toISOString(), status: "new" });
  const j = JSON.stringify(await chargerJournee(supabaseService()!, new Date()));
  assert.ok(j.includes('"genre":"devis"') && j.includes('"type":"immeuble"'), j.slice(0, 400));
});

await test("6. refus : nombre de lots absent ou faux, accord manquant ; les autres biens exigent toujours l'adresse", async () => {
  for (const unitsCount of [undefined, 0, -1, 2.5, 1001, "abc"]) assert.equal((await poster({ unitsCount })).status, 400, String(unitsCount));
  assert.equal((await poster({ rgpdConsent: false })).status, 400);
  assert.equal((await poster({ delaiVente: "autre" })).status, 400);
  assert.equal((await poster({ dossier: undefined })).status, 400, "immeuble sans dossier");
  assert.equal((await poster({ type: "maison", livingSurface: 120, state: "good" })).status, 400, "maison : adresse obligatoire");
});

await test("6. les deux phrases d'offre suivent la raison choisie", () => {
  const textes = { lots: "", lotsAide: "", erreurRaison: "", erreurLieu: "", erreurLots: "", vente: "OFFRE-VENTE", convenance: "OFFRE-DEVIS", apres: "", recu: "", retour: "" };
  const avec = (raison: string) => {
    let n = 0;
    react.useState = (x) => etatDeReact(n++ === 0 ? raison : x);
    try {
      return rendre(createElement(ImmeubleForm, { places: [], textes }), "fr");
    } finally {
      react.useState = etatDeReact;
    }
  };
  assert.ok(avec("3_mois").includes("OFFRE-VENTE") && !avec("3_mois").includes("OFFRE-DEVIS"));
  assert.ok(avec("banque").includes("OFFRE-DEVIS") && !avec("banque").includes("OFFRE-VENTE"));
  assert.ok(!/OFFRE/.test(avec("")));
});

vrai.log(`\n${ok} PASS, ${ko} FAIL`);
process.exit(ko ? 1 : 0);
