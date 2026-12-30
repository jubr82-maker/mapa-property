// Corrections n° 5 du 27 dec. 2026 : ordre strict de la facturation, brouillon
// abandonne une seule fois, signature dans ses trois apercus, mise en page de
// l'admin dans les captures, mention et compteur du formulaire, contrastes,
// palette sans vert ni rouge, libelles des parametres, « aucune methode ».
// En memoire : fausse session, fausse base. Aucun reseau, aucun fichier de
// cles, donnees fictives seulement ; aucun fichier n'est ecrit.
// Lancement : node --import tsx scripts/test-corrections-5.mts
import { strict as assert } from "node:assert";
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { createElement, type ComponentProps, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime";
import { as } from "./test-helpers/fake-next";
import { installFakeSupabase } from "./test-helpers/fake-supabase";
import { installerSql74 } from "./test-helpers/sql74";
import { lignesTarifs } from "./test-helpers/tarifs";
import { feuilles } from "./captures-nuit/feuille";

const root = join(import.meta.dirname, "..");
const lire = (p: string) => readFileSync(join(root, p), "utf8");
const plat = (s: string) => s.replace(/[\u00a0\u202f]/g, " ").replace(/&#x27;/g, "'");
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
    vrai.log(`FAIL ${nom}\n  ${e instanceof Error ? (e.message || String(e.stack)).slice(0, 1500) : e}`);
  }
};

process.env.FIELD_ENCRYPTION_KEY = randomBytes(32).toString("base64");
const db = installFakeSupabase({ email_log: [], email_preferences: [], reglages_prix_historique: [], prix_officiels_imports: [], prix_officiels_lignes: [] });
db.unique.estimation_avis = "estimation_id";
const sql74 = installerSql74(db);

const V = await import("../app/admin/estimations/visite-actions");
const S = await import("../app/admin/estimations/avis-actions");
const A = await import("../lib/estimation/avis");
const T = await import("../lib/estimation/tarifs-visite");
const Q = await import("../lib/estimation/estimate-questionnaire-logic");
const P = await import("../lib/estimation/parametres");
const X = await import("../lib/estimation/avis-textes");
const { lireSuivi } = await import("../lib/estimation/visite-suivi");
const { formatDecimal, formatPrice, formatRateFraction } = await import("../lib/format/numbers");
const { formatDateTime } = await import("../lib/datetime");
const { supabaseService } = await import("../lib/supabase-service");
const { createTranslator, NextIntlClientProvider } = createRequire(import.meta.url)("next-intl") as typeof import("next-intl");
const sb = supabaseService();
const LANGUES = ["fr", "en", "de"] as const;
const textes = Object.fromEntries(LANGUES.map((l) => [l, JSON.parse(lire(`messages/${l}.json`))]));
const rien = () => {};
const routeur = { back: rien, forward: rien, refresh: rien, push: rien, replace: rien, prefetch: rien } as never;
const rendu = (e: ReactElement, l: string = "fr") =>
  plat(renderToStaticMarkup(createElement(NextIntlClientProvider, { locale: l, messages: textes[l], timeZone: "Europe/Luxembourg" } as never, createElement(AppRouterContext.Provider, { value: routeur }, e))));

const ID = "00000000-0000-4000-8000-0000000000f1";
type Rep = { ok: boolean; erreur?: string };
const bien = { type: "appartement", commune: "Steinfort", livingSurface: 85, condition: "good", replyLang: "fr" };
const depart = (inputs: Record<string, unknown> = {}) => {
  as("admin");
  sql74.journalEnPanne = false;
  for (const t of ["estimation_avis", "estimation_envois", "estimation_envois_journal", "estimation_visite_journal", "estimation_raisons_journal"]) db.tables[t] = [];
  db.tables.reglages_prix = lignesTarifs();
  db.tables.estimation_requests = [{ id: ID, created_at: "2026-05-01T08:00:00.000Z", contact_name: "Client Exemple 1", contact_email: "exemple1@domaine-test.lu", consent: true, locale: "fr", inputs: { ...bien, delaiVente: "succession", visiteDemandee: true, visiteTarif: { ht: 350, tva: 17 }, ...inputs }, client_output: {}, internal_output: null, status: "new" }];
};
const noter = async (etat: string, vu: string, numero?: string | null) => (await V.changerFacturationAction(ID, etat as never, vu as never, numero)) as Rep;
const evenements = () => db.tables.estimation_visite_journal.map((l) => [l.evenement, l.numero_facture ?? null]);

// --- 1. Facturation -----------------------------------------------------------------

await test("1. A facturer vers Payee : refuse par l'action, par la fonction de la base et par le declencheur seul", async () => {
  depart();
  assert.equal((await noter("payee", "a_facturer")).erreur, "facturation_ordre");
  assert.equal(db.rpc.estimation_changer({ p_id: ID, p_quoi: "facturation", p_vu: "a_facturer", p_nouveau: "payee", p_numero: "2026-001" }), "facturation_ordre");
  assert.throws(() => sql74.ajouterAuJournal("estimation_visite_journal", { estimation_id: ID, evenement: "paye" }), /facturation_ordre/);
  assert.deepEqual(evenements(), []);
  assert.equal((await lireSuivi(sb, ID)).facturation, "a_facturer");
});
await test("1. Facturee sans numero, ou avec un numero illisible : refuse partout", async () => {
  depart();
  for (const n of [undefined, null, "", "   ", "sans chiffre", "<b>1</b>", "1".repeat(41)]) assert.equal((await noter("facturee", "a_facturer", n)).erreur, "facture_numero", String(n));
  assert.equal(db.rpc.estimation_changer({ p_id: ID, p_quoi: "facturation", p_vu: "a_facturer", p_nouveau: "facturee", p_numero: null }), "facture_numero");
  assert.throws(() => sql74.ajouterAuJournal("estimation_visite_journal", { estimation_id: ID, evenement: "facturee", numero_facture: null }), /facture_numero/);
  assert.deepEqual(evenements(), []);
});
await test("1. chemin complet, puis retour d'un seul cran a la fois : chaque pas au journal, le numero reste", async () => {
  depart();
  assert.deepEqual(await noter("facturee", "a_facturer", " 2026-001 "), { ok: true });
  assert.equal((await lireSuivi(sb, ID)).numeroFacture, "2026-001");
  assert.deepEqual(await noter("payee", "facturee"), { ok: true });
  assert.equal((await noter("a_facturer", "payee")).erreur, "facturation_ordre", "jamais deux crans");
  assert.deepEqual(await noter("facturee", "payee"), { ok: true });
  assert.equal((await lireSuivi(sb, ID)).numeroFacture, "2026-001");
  assert.deepEqual(await noter("a_facturer", "facturee"), { ok: true });
  assert.deepEqual(evenements(), [["facturee", "2026-001"], ["paye", null], ["facturee", "2026-001"], ["non_paye", null]]);
  assert.equal((await lireSuivi(sb, ID)).numeroFacture, null);
});
await test("1. ecran : seulement les boutons permis a chaque etat ; les refus ont un texte", async () => {
  const { VisiteEtRapport } = await import("../app/admin/estimations/[id]/VisiteEtRapport");
  const props = { id: ID, parcours: "convenance", fiche: [], visite: null, devis: null, donneesFacture: null, envoi: { etat: "pret", quand: null }, journal: [], copieActive: false, confirmerTarif: false, bloque: null, disponible: true, email: "exemple1@domaine-test.lu" } as unknown as ComponentProps<typeof VisiteEtRapport>;
  const vers = (etat: "a_facturer" | "facturee" | "payee") => {
    const h = rendu(createElement(VisiteEtRapport, { ...props, facturation: { etat, note: "", numero: "2026-001", journal: ["ligne fictive"] } }));
    return { h, boutons: [...h.matchAll(/data-vers="(\w+)"/g)].map((m) => m[1]) };
  };
  assert.deepEqual([vers("a_facturer").boutons, vers("facturee").boutons, vers("payee").boutons], [["facturee"], ["payee", "a_facturer"], ["facturee"]]);
  assert.ok(/name="numero"/.test(vers("a_facturer").h) && !/name="numero"/.test(vers("facturee").h) && vers("payee").h.includes("ligne fictive"));
  for (const l of LANGUES) for (const c of ["erreur_facturation_ordre", "erreur_facture_numero", "retour_a_facturer_question", "retour_facturee_question"]) assert.ok(textes[l].admin_visite[c], `${l} ${c}`);
});
await test("1. SQL 74 : l'ordre et le numero sont controles dans la fonction ET dans le declencheur", () => {
  const sql = lire("supabase/manual/74_suivi_des_visites_payantes.sql").split("\n").filter((l) => !/^\s*--/.test(l)).join("\n");
  assert.ok((sql.match(/facturation_ordre/g)?.length ?? 0) >= 2 && (sql.match(/facture_numero/g)?.length ?? 0) >= 2);
  assert.ok(/p_numero text DEFAULT NULL/.test(sql) && /estimation_visite_journal_numero_check/.test(sql));
});

// --- 2, 3, 4. Signature et captures ------------------------------------------------------

const TEXTE_HTML = (h: string) => plat(h.replaceAll("&quot;", '"').replaceAll("&lt;", "<").replaceAll("&gt;", ">").replaceAll("&amp;", "&")).replace(/<style[\s\S]*?<\/style>|<[^>]+>/g, " ");
await test("2. page Signature : nom et site dans les trois apercus, dans les quatre langues", async () => {
  as("admin");
  const { default: Page } = await import("../app/admin/emails/signature/page");
  for (const langue of ["fr", "en", "de", "lb"]) {
    const h = rendu((await Page({ searchParams: Promise.resolve({ langue }) })) as ReactElement);
    const apercus = [...h.matchAll(/<iframe[^>]*srcDoc="([^"]*)"/gi)].map((m) => TEXTE_HTML(m[1]));
    assert.equal(apercus.length, 3, langue);
    for (const a of apercus) assert.ok(a.includes("Julien Brebion") && /mapaproperty\.lu/i.test(a), `${langue} : ${a.slice(0, 200)}`);
  }
});
await test("2. outil de capture : apercus ecrits dans des fichiers, et un apercu vide arrete tout", () => {
  const c = lire("scripts/captures-nuit/construire-1227.tsx");
  assert.ok(/apercus\/\$\{e\.nom\}/.test(c) && /signature-\$\{langue\}/.test(c));
  const p = lire("scripts/captures-2b/capturer.mjs");
  assert.ok(/APERCU VIDE/.test(p) && /process\.exit\(1\)/.test(p));
});
const css = await feuilles(root);
await test("3. captures de l'admin : la grille du menu (260 px a gauche) est dans la feuille ; elle manquait sans la feuille de l'admin", () => {
  const grille = /grid-template-columns:\s*260px 1fr/;
  assert.ok(grille.test(css.admin) && !grille.test(css.publique));
  assert.ok(!/@import "tailwindcss"/.test(css.admin), "tout est compile");
  const cadre = "min-h-dvh bg-bg md:grid md:grid-cols-[260px_1fr]";
  assert.ok(lire("app/admin/layout.tsx").includes(cadre) && lire("scripts/captures-nuit/construire-1227.tsx").includes(cadre));
});
await test("4. captures : animations reduites et terminees avant la photo", () => {
  const p = lire("scripts/captures-2b/capturer.mjs");
  assert.ok(/reducedMotion: "reduce"/.test(p) && /getAnimations\(\)/.test(p) && /animations: "disabled"/.test(p));
  assert.ok(/prefers-reduced-motion: reduce\) \{\s*body\[data-admin\] \.kn-apparait \{ animation: none; \}/.test(lire("app/admin/nuit.css")));
});

// --- 5. Formulaire ------------------------------------------------------------------------

const { EstimateQuestionnaire } = await import("../components/forms/EstimateQuestionnaire");
const react = createRequire(import.meta.url)("react") as { useState: (x: unknown) => unknown };
const etatDeReact = react.useState;
/** Le composant tel quel, ouvert sur une question avec des reponses fictives (meme methode que les captures). */
const formulaire = (etape: string, etat: Record<string, unknown>, l: "fr" | "en" | "de" = "fr") => {
  let rang = -1;
  react.useState = (x) => {
    rang = x === Q.INITIAL_STATE ? 0 : rang < 0 || rang > 4 ? -1 : rang + 1;
    return etatDeReact(rang === 0 ? { ...Q.INITIAL_STATE, ...etat } : rang === 1 ? etape : x);
  };
  try {
    return rendu(createElement(EstimateQuestionnaire, { places: [], tarifs: null, mention: X.textesEstimation(l).formulaire.mention, explications: { titre: "", question: "", etapes: [], bref: [], fin: "" } }), l);
  } finally {
    react.useState = etatDeReact;
  }
};
await test("5a. mention du bas : « sous 24 heures (48 heures le week-end) » en quatre langues, plus « sur demande »", () => {
  const delai = { fr: "vous envoie sous 24 heures (48 heures le week-end) un avis de valeur personnalisé", en: "within 24 hours (48 hours at weekends)", de: "innerhalb von 24 Stunden (48 Stunden am Wochenende)", lb: "24 Stonnen (48 Stonnen um Weekend)" };
  for (const [l, d] of Object.entries(delai)) {
    const m = plat(X.textesEstimation(l as "fr").formulaire.mention);
    assert.ok(m.includes(d) && !/sur demande|on request|auf Anfrage|op Ufro/i.test(m) && !/[\u2013\u2014]/.test(m), `${l} : ${m}`);
  }
  assert.ok(formulaire("type", {}).replace(/<[^>]+>/g, "").includes(delai.fr));
  assert.match(lire("app/[locale]/services/estimer/page.tsx"), /formulaire\.mention/);
});
await test("5b. compteur : aucun total avant le type de bien, puis le meme total sur tout le parcours", () => {
  // 27 dec. 2026 (ergonomie) : le choix du bien passe avant tout ; la barre commence a la question suivante.
  for (const type of ["", ...Q.PROPERTY_TYPES]) assert.ok(!/data-question-count|role="progressbar"/.test(formulaire("type", { type })), type);
  assert.match(formulaire("lieu", { type: "maison" }), /role="progressbar"/);
  for (const type of Q.PROPERTY_TYPES) {
    const totaux = Q.stepsFor(type).filter((e) => e !== "type" && e !== "resultat").map((e) => /data-question-count[^>]*>([^<]+)</.exec(formulaire(e, { type, delaiVente: "succession" }))?.[1].match(/\d+/g)?.[1]);
    assert.deepEqual([...new Set(totaux)], [String(Q.stepsFor(type).length - 1).padStart(2, "0")], `${type} ${totaux}`);
  }
});

// --- 6. Contrastes -------------------------------------------------------------------------

type Rvb = [number, number, number];
const hexa = (h: string): Rvb => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)) as Rvb;
const melange = (dessus: Rvb, part: number, fond: Rvb): Rvb => dessus.map((c, i) => c * part + fond[i] * (1 - part)) as Rvb;
const lum = (c: Rvb) => c.map((v) => v / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0);
const contraste = (a: Rvb, b: Rvb) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
/**
 * Couleurs LUES dans les feuilles du site (audit H23), jamais recopiees ici :
 * dernier reglage de chaque nom pour un selecteur, dans l'ordre du fichier.
 */
const reglages = (fichier: string, selecteur: string) => {
  const src = lire(fichier).replace(/\/\*[\s\S]*?\*\//g, "");
  const out: Record<string, string> = {};
  for (const m of src.matchAll(/(?:^|\n)([^\n{}]+)\{([^{}]*)\}/g)) if (m[1].trim() === selecteur) for (const d of m[2].matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)) out[d[1]] = d[2].trim();
  assert.ok(Object.keys(out).length > 5, `${fichier} ${selecteur} : aucun reglage lu`);
  return out;
};
/** Couleur affichee : hexadecimal, transparence posee sur un fond, melange, ou renvoi a un autre reglage. */
const couleur = (r: Record<string, string>, nom: string, fond?: Rvb): Rvb => {
  const v = nom.startsWith("--") ? r[nom] : nom;
  assert.ok(v, `${nom} : reglage absent`);
  if (/^#[0-9a-f]{6}$/i.test(v)) return hexa(v);
  const renvoi = /^var\((--[\w-]+)\)$/.exec(v);
  if (renvoi) return couleur(r, renvoi[1], fond);
  const voile = /^rgba\((\d+), (\d+), (\d+), ([\d.]+)\)$/.exec(v);
  if (voile && fond) return melange([voile[1], voile[2], voile[3]].map(Number) as Rvb, Number(voile[4]), fond);
  const mixte = /^color-mix\(in srgb, (#[0-9a-f]{6}) (\d+)%, (#[0-9a-f]{6})\)$/i.exec(v);
  assert.ok(mixte, `${nom} : couleur illisible (${v})`);
  return melange(hexa(mixte[1]), Number(mixte[2]) / 100, hexa(mixte[3]));
};
await test("6. contrastes : chaque couple de couleurs des petits textes et des boutons, 4,5 au moins", () => {
  const jour = reglages("app/globals.css", ":root");
  const nuit = { ...jour, ...reglages("app/globals.css", ":root.dark") };
  const menu = reglages("app/admin/admin-menu.css", "body[data-admin]");
  const admin = { ...reglages("app/admin/admin-theme.css", "html:has(> body[data-admin])"), ...reglages("app/admin/admin-theme.css", "body[data-admin]") };
  const [SAPIN, CREME, CUIVRE, BLANC, DOUX, FILET] = ["--km-sapin", "--km-creme", "--km-cuivre", "--km-blanc", "--km-sapin-doux", "--km-filet"].map((n) => couleur(menu, n));
  const [fondJour, fondNuit] = [couleur(jour, "--bg"), couleur(nuit, "--bg")];
  // Exemple grise d'un champ : transparence ecrite dans le formulaire.
  const parts = [...lire("components/forms/EstimateQuestionnaire.tsx").matchAll(/placeholder:text-ink\/(\d+)/g)].map((m) => Number(m[1]) / 100);
  assert.ok(parts.length > 0, "exemple dans un champ : transparence introuvable");
  const part = Math.min(...parts);
  const couples: [string, Rvb, Rvb][] = [
    ["texte adouci du site, jour", couleur(jour, "--ink-soft", fondJour), fondJour], ["texte adouci du site, nuit", couleur(nuit, "--ink-soft", fondNuit), fondNuit],
    ["exemple dans un champ, jour", melange(couleur(jour, "--ink"), part, fondJour), fondJour], ["exemple dans un champ, nuit", melange(couleur(nuit, "--ink"), part, fondNuit), fondNuit],
    ["alerte", SAPIN, BLANC], ["alerte forte", SAPIN, CUIVRE], ["etiquette creme", SAPIN, CREME], ["etiquette sapin", BLANC, SAPIN],
    ["bouton eteint", DOUX, FILET], ["statut clos", DOUX, FILET], ["texte adouci de l'admin sur creme", DOUX, CREME],
    ["libelle de l'admin sur blanc", couleur(admin, "--k-encre-2"), couleur(admin, "--k-blanc")], ["libelle de l'admin sur fond gris", couleur(admin, "--k-encre-3"), couleur(admin, "--k-theme-gris-menu")], ["libelle dore de l'admin", couleur(admin, "--k-lien"), couleur(admin, "--k-theme-gris-menu")],
  ];
  for (const [nom, a, b] of couples) assert.ok(contraste(a, b) >= 4.5, `${nom} : ${contraste(a, b).toFixed(2)}`);
  // Couleurs voulues par Julien : une teinte changee se voit, meme lisible.
  assert.deepEqual([SAPIN, CREME, CUIVRE, BLANC], ["#1F221A", "#F0E6CC", "#E0AF6E", "#FAF5E9"].map(hexa), "palette stricte");
  assert.deepEqual([DOUX, FILET], [melange(SAPIN, 0.72, BLANC), melange(SAPIN, 0.14, BLANC)], "sapin adouci 72 %, filet 14 %");
});
const ECRANS = [
  "app/admin/estimations/[id]/page.tsx", "app/admin/estimations/[id]/EstimationDetailClient.tsx", "app/admin/estimations/[id]/AvisDeValeur.tsx", "app/admin/estimations/[id]/VisiteEtRapport.tsx", "app/admin/estimations/[id]/EnvoiNonConfirme.tsx", "app/admin/estimations/[id]/ChoisirRaison.tsx",
  "app/admin/estimations/page.tsx", "app/admin/estimations/EstimationsTableau.tsx", "app/admin/estimations/new/NewEstimationForm.tsx", "app/admin/page.tsx", "app/admin/_journee/Journee.tsx", "app/admin/_journee/Taches.tsx",
  "app/admin/conformite/_components/AlerteListesTableau.tsx", "app/admin/conformite/_components/AlerteActesTableau.tsx", "components/admin/Etat.tsx", "components/admin/ClaudeAlerts.tsx", "components/admin/ClaudeUsage.tsx", "components/admin/ClaudeSpend.tsx",
  "components/admin/email/EmailOutagePanel.tsx", "components/admin/email/AckOutageButton.tsx", "components/admin/email/TestEmailButton.tsx", "components/admin/security/ConnectionAlerts.tsx", "components/admin/security/AckConnectionButton.tsx", "components/admin/security/MassAccessBanner.tsx", "components/admin/security/AckMassAccessButton.tsx",
  "components/admin/pilotage/ui.tsx", "components/admin/ValueOpinionGenerator.tsx", "components/admin/AdminDateCell.tsx",
];
await test("6 et 7a. ecrans de demande et Aujourd'hui : ni vert, ni rouge, ni texte ou bouton transparent", () => {
  for (const f of ECRANS) {
    const c = lire(f);
    const couleur = /\b(?:text|bg|border|divide|ring)-(?:red|green|emerald|amber|orange|yellow|lime|teal|blue|purple|rose|gray)-\d+/.exec(c);
    assert.ok(!couleur, `${f} : ${couleur?.[0]}`);
    const voile = /opacity-[1-6]\d\b/.exec(c);
    assert.ok(!voile, `${f} : ${voile?.[0]}`);
    // Le fond cuivre au survol etait remplace par un brun fonce : texte sapin illisible (2,4).
    assert.ok(!/hover:bg-\[#e0af6e\]/i.test(c), `${f} : fond change au survol`);
  }
  assert.ok(!/placeholder:text-ink\/[1-6]\d/.test(lire("components/forms/EstimateQuestionnaire.tsx")));
});

// --- 7. Admin -----------------------------------------------------------------------------

const { EstimationDetailClient } = await import("../app/admin/estimations/[id]/EstimationDetailClient");
const fiche = (x: Record<string, unknown> = {}) => createElement(EstimationDetailClient, {
  id: ID, status: "new", notes: null, contactEmail: "exemple1@domaine-test.lu", contactPhone: null, contactName: "Client Exemple 1", consent: true, rgpdConsentAt: "2026-12-27T08:00:00.000Z", refinementSentAt: null, refinementEnvoi: null, refinementJournal: [], copieActive: false, methods: {}, weightsInitial: {}, statusLabels: {}, methodLabels: {}, ...x,
} as unknown as ComponentProps<typeof EstimationDetailClient>);
await test("7a. « Obtenu », « Non obtenu » et « Supprimer » : icone et texte", () => {
  assert.match(rendu(fiche()), /data-consentement[^>]*><svg[^>]*data-icone="ok"[\s\S]*?Obtenu le/);
  assert.match(rendu(fiche({ consent: false, rgpdConsentAt: null })), /data-consentement[^>]*><svg[^>]*data-icone="alerte"[\s\S]*?Non obtenu/);
  assert.match(rendu(fiche()), /<button[^>]*data-supprimer[^>]*><svg[\s\S]*?Supprimer<\/button>/);
});
await test("7a. alerte des listes de sanctions : bandeau de la palette, icone, texte entier", async () => {
  const { AlerteListesTableau } = await import("../app/admin/conformite/_components/AlerteListesTableau");
  const h = rendu(createElement(AlerteListesTableau, { jamais: ["ue"], anciennes: [] } as unknown as ComponentProps<typeof AlerteListesTableau>));
  assert.match(h, /role="alert" class="kn-alerte"[^>]*><svg[^>]*data-icone="alerte"/);
});
await test("7b. fichier : bouton et texte traduits, plus de texte du navigateur", () => {
  for (const l of LANGUES) assert.ok(textes[l].admin_visite.fichier_choisir && textes[l].admin_visite.fichier_aucun, l);
  assert.deepEqual([textes.fr.admin_visite.fichier_choisir, textes.fr.admin_visite.fichier_aucun], ["Choisir le PDF", "Aucun fichier choisi"]);
  assert.match(lire("app/admin/nuit.css"), /\.kn-fichier input \{[^}]*opacity: 0/);
});
const outils = (l: (typeof LANGUES)[number]) => ({
  t: createTranslator({ locale: l, messages: textes[l], namespace: "admin_estimations" as never }) as never,
  te: X.tEstimation(l),
  nombres: { price: (n: number) => formatPrice(n, l), decimal: (n: number, d: number) => formatDecimal(n, l, { maxDecimals: d }), percent: (f: number) => formatRateFraction(f, l), money: (n: number) => formatPrice(n, l, { decimals: 2 }), units: { sqm: "m²", perSqm: "/m²", perSqmMonth: "/m²/mois" } },
  date: (iso: string) => formatDateTime(iso, l),
  pays: (code: string) => new Intl.DisplayNames([l], { type: "region" }).of(code) ?? code,
});
await test("7c. parametres saisis : chaque champ enregistre par le site a son libelle, dans les trois langues", () => {
  const route = lire("app/api/estimate/route.ts");
  const champs = [...route.slice(route.indexOf("const CHAMPS_FICHE"), route.indexOf("] as const;", route.indexOf("const CHAMPS_FICHE"))).matchAll(/"(\w+)"/g)].map((m) => m[1]);
  assert.ok(champs.length > 60, String(champs.length));
  for (const l of LANGUES) {
    const autre = P.libelleParametre("champInconnu", outils(l));
    for (const c of champs.filter((x) => !T.CHAMPS_VISITE.includes(x))) assert.notEqual(P.libelleParametre(c, outils(l)), autre, `${l} ${c}`);
  }
  assert.deepEqual(["locality", "bathrooms", "closedGarages", "replyLang", "terraceArea", "champInconnu"].map((c) => P.libelleParametre(c, outils("fr"))), ["Localité", "Salles de bain", "Garages fermés", "Langue de la réponse", "Terrasse", "Autre information"]);
});
await test("7c. valeurs lisibles : langue, pays, travaux, loyers, pourcentage, dates ; aucun code", () => {
  const inputs = { country: "LU", locality: "Steinfort", replyLang: "lb", houseKind: "jumelee", basementKind: "non_amenage", constructible: "nsp", worksLevel: "moyens", works: [{ category: "cuisine", year: 2019, amount: 12000 }, { category: "toiture", year: 0, amount: 0 }], futureWorks: { categories: ["toiture"], amount: 20000 }, annualRent: 60000, occupancyPct: 95, prixAchat: 380000, anneeAchat: 2012, terraceArea: 12, optSixMoisLe: "2026-12-27T08:00:00.000Z", attribution: { referrerHost: null, utmSource: "reseaux" }, origine: { campagne: "lien-abc2345", lien: "abc2345" }, visiteTarif: { ht: 350, tva: 17 } };
  const v = Object.fromEntries(P.parametresSaisis(inputs, outils("fr")).map((x) => [x.cle, plat(x.valeur)]));
  assert.deepEqual([v.country, v.replyLang, v.houseKind, v.basementKind, v.constructible, v.worksLevel], ["Luxembourg", "Luxembourgeois", "Jumelée", "Non aménagé", "Ne sait pas", "Travaux moyens"]);
  assert.deepEqual([v.works, v.futureWorks], ["Cuisine (2019, 12 000 €) · Toiture", "Toiture · 20 000 €"]);
  assert.deepEqual([v.annualRent, v.occupancyPct, v.prixAchat, v.anneeAchat, v.terraceArea], ["60 000 €", "95 %", "380 000 €", "2012", "12 m²"]);
  assert.ok(/27 décembre 2026/.test(v.optSixMoisLe) && v.attribution === "Source : reseaux" && v.origine === "https://mapaproperty.lu/l/abc2345" && !("visiteTarif" in v), JSON.stringify(v));
});
await test("7d. aucune methode applicable : la phrase demandee, jamais « Nouvelle fourchette » ni « 0 € », rien a enregistrer", () => {
  const non = { applicable: false, price: null, details: {}, warnings: [] };
  for (const methods of [{}, { observatoire: non, hedonic: non }, { observatoire: { ...non, applicable: true, price: 0 } }]) {
    const h = rendu(fiche({ methods }));
    const bloc = h.slice(h.lastIndexOf("<section"));
    assert.ok(bloc.includes("Aucune autre méthode applicable à ce bien") && !/Nouvelle fourchette|(?<![\d ])0 €|Enregistrer la pondération|type="range"/.test(bloc), bloc.slice(0, 600));
    assert.ok(bloc.includes("data-supprimer"));
  }
  const avec = rendu(fiche({ methods: { observatoire: { applicable: true, price: 500000, details: {}, warnings: [] } } }));
  assert.ok(avec.includes("Nouvelle fourchette") && avec.includes("500 000 €") && !avec.includes("Aucune autre méthode"));
  assert.ok(!/Nouvelle fourchette/.test(rendu(fiche({ methods: { observatoire: { applicable: true, price: 500000, details: {}, warnings: [] } }, weightsInitial: { observatoire: 0 } }))), "tous les poids a zero");
});

// --- 8. Restes du bilan n° 4 -----------------------------------------------------------------

const avis = A.preparerAvis(bien, A.REGLAGES_VIDES, { annee: 2026 })!;
await test("8a. « J'ai supprime le brouillon » : rouvre une seule fois, au journal ; meme regle pour un brouillon d'avant le SQL 74", async () => {
  for (const ancien of [false, true]) {
    depart();
    const brouillon = () => {
      db.tables.estimation_avis = [{ estimation_id: ID, avis, langue: "fr", statut: "brouillon_outlook", recu_le: "2026-12-27T08:00:00.000Z", echeance: "2026-12-28T08:00:00.000Z", valide_le: null }];
      const l = db.tables.estimation_envois.find((x) => x.genre === "avis");
      if (l) l.etat = "brouillon";
      else if (!ancien) db.tables.estimation_envois.push({ estimation_id: ID, genre: "avis", etat: "brouillon", le: "2026-12-27T09:00:00.000Z", rouvert_le: null });
    };
    brouillon();
    sql74.journalEnPanne = true;
    assert.equal(((await S.abandonnerBrouillonAction(ID)) as Rep).erreur, "journal");
    assert.equal(db.tables.estimation_avis[0].statut, "brouillon_outlook", "journal en panne : rien ne change");
    sql74.journalEnPanne = false;
    assert.deepEqual(await S.abandonnerBrouillonAction(ID), { ok: true });
    const ligne = db.tables.estimation_envois.find((x) => x.genre === "avis")!;
    assert.ok(ligne.etat === "pret" && ligne.rouvert_le && (db.tables.estimation_avis[0].statut as string) === "a_faire");
    brouillon();
    assert.equal(((await S.abandonnerBrouillonAction(ID)) as Rep).erreur, "deja_rouvert");
    assert.deepEqual(db.tables.estimation_envois_journal.map((l) => l.evenement), ["brouillon_abandonne"], "une seule ligne");
  }
  for (const l of LANGUES) assert.ok(textes[l].admin_envoi.journal_brouillon_abandonne && textes[l].admin_avis.erreur_deja_rouvert, l);
});
await test("8b. accord : « 1 350 € » ne vaut jamais accord pour « 350 € » ; un accord normal reste accepte", () => {
  for (const l of LANGUES) for (const [ht, faux] of [[350, 1350], [500, 2500]] as const) {
    const phrase = (n: number) => (textes[l].estimate_questionnaire.tariff_accept as string).replace("{tarif}", T.prixHt({ ht: n, tva: 17 }, l));
    assert.ok(T.lireAccord({ ht, tva: 17, texte: phrase(ht) }), `${l} ${ht}`);
    assert.equal(T.lireAccord({ ht, tva: 17, texte: phrase(faux) }), null, `${l} ${faux}`);
    assert.equal(T.lireAccord({ ht, tva: 17, texte: phrase(faux).replace(/[\u00a0\u202f]/g, " ") }), null, `${l} ${faux} espace simple`);
  }
});
await test("8b. plus aucun commentaire « TTC » pour les tarifs publics de la visite", () => {
  for (const f of ["app/[locale]/services/estimer/page.tsx", "app/[locale]/legal/honoraires/page.tsx", "components/forms/EstimateQuestionnaire.tsx"]) assert.ok(!/TTC/.test(lire(f)), f);
});
await test("textes : memes cles en trois langues, aucun tiret long ni moyen", () => {
  const cles = (v: unknown, p = ""): string[] => (v && typeof v === "object" ? Object.entries(v).flatMap(([k, x]) => cles(x, `${p}.${k}`)) : [p]);
  for (const ns of ["admin_estimations", "admin_visite", "admin_avis", "admin_envoi"]) for (const l of LANGUES) {
    assert.deepEqual(cles(textes[l][ns]).sort(), cles(textes.fr[ns]).sort(), `${l} ${ns}`);
    if (ns !== "admin_estimations") assert.ok(!/[\u2013\u2014]/.test(JSON.stringify(textes[l][ns])), `${l} ${ns}`);
  }
  for (const l of LANGUES) for (const c of ["inputs", "worksLevel", "language", "weights"]) assert.ok(!/[\u2013\u2014]/.test(JSON.stringify(textes[l].admin_estimations[c])), `${l} ${c}`);
});

vrai.log(`\n${ok} OK, ${ko} ECHEC`);
process.exit(ko ? 1 : 0);
