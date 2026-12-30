// Corrections du 30 decembre 2026 apres la mise en ligne : textes, pages
// juridiques, dates, admin, police des titres. Sans reseau ni base.
// Lancement : pnpm test:corrections-1230
import { strict as assert } from "node:assert";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createRequire } from "node:module";
import { createTranslator } from "next-intl";
import { TroisMontants } from "../components/admin/TroisMontants";
import { LegalLayout } from "../components/legal/LegalLayout";
import { FILE_ENTRIES } from "../lib/elena/qa";
import { cgu } from "../lib/legal/cgu";
import { cgv } from "../lib/legal/cgv";
import { dateEnLettres, miseAJour, type PageJuridique } from "../lib/legal/date-mise-a-jour";
import { datesLegales, SOURCES } from "../lib/legal/dates-git";
import { honoraires } from "../lib/legal/honoraires";
import { intelligenceArtificielle } from "../lib/legal/intelligence-artificielle";
import { mentions } from "../lib/legal/mentions";
import { rgpd } from "../lib/legal/rgpd";
import { compteur } from "./test-helpers/compteur";
import { sql90, sql90Entier, textes90 } from "./test-helpers/sql90";

// Meme exemplaire de next-intl que celui des composants (charges par require).
const { NextIntlClientProvider } = createRequire(import.meta.url)("next-intl") as typeof import("next-intl");
const root = join(import.meta.dirname, "..");
const lire = (p: string) => readFileSync(join(root, p), "utf8");
const plat = (s: string) => s.replace(/[\u00a0\u202f]/g, " ");
const { test, fin } = compteur();
const LANGUES = ["fr", "en", "de"] as const;
type L = (typeof LANGUES)[number];
const JURIDIQUES = { cgu, cgv, honoraires, intelligenceArtificielle, mentions, rgpd };

const aPlat = (o: unknown, cle = ""): [string, string][] =>
  typeof o === "string" ? [[cle, plat(o)]] : Object.entries(o ?? {}).flatMap(([k, v]) => aPlat(v, cle ? `${cle}.${k}` : k));
const fichiers = (dossier: string, re: RegExp) => (readdirSync(join(root, dossier), { recursive: true }) as string[]).filter((f) => re.test(f)).map((f) => `${dossier}/${f}`).filter((f) => statSync(join(root, f)).isFile());
const MESSAGES = fichiers("messages", /\.json$/);
const messages = (l: L): [string, string][] => MESSAGES.filter((f) => f.endsWith(`${l}.json`)).flatMap((f) => aPlat(JSON.parse(lire(f)), f === `messages/${l}.json` ? "" : f));
const legal = (l: L): [string, string][] => Object.entries(JURIDIQUES).flatMap(([nom, doc]) => aPlat((doc as Record<L, unknown>)[l], nom));
const elena = (l: L): [string, string][] => FILE_ENTRIES.flatMap((e): [string, string][] => [[`${e.id} question`, plat(e.question[l])], [e.id, plat(e.answer[l])]]);
const LLMS: [string, string][] = [["llms.txt", plat(lire("public/llms.txt"))]];
const tout = (l: L) => [...messages(l), ...legal(l), ...elena(l), ...LLMS];
const fautes = (textes: [string, string][], re: RegExp) => textes.filter(([, v]) => re.test(v)).map(([k, v]) => `${k} : ${v.slice(Math.max(0, v.search(re) - 50), v.search(re) + 70)}`);

await test("phase 2 : plus aucun mot de preavis ni de reconduction, ni dans les textes, ni dans le code", () => {
  const mots = /pr[ée]avis|notice period|Kündigungsfrist|tacite reconduction|reconductible|reconduction tacite|renews tacitly|stillschweigend/i;
  for (const l of LANGUES) assert.deepEqual(fautes(tout(l), mots), [], l);
  const code = ["app", "components", "lib", "messages", "public"].flatMap((d) => fichiers(d, /\.(tsx?|mts|mjs|json|txt|css|html|xml)$/));
  assert.ok(code.length > 500, String(code.length));
  assert.deepEqual(code.filter((f) => mots.test(lire(f))), []);
});

await test("phase 2 : la duree d'un mandat est le texte autorise, mot pour mot", () => {
  const phrase: Record<L, string> = {
    fr: "À partir de deux mois. La durée et les conditions de fin sont écrites dans le mandat que vous signez.",
    en: "From two months. The duration and the conditions for ending it are written in the mandate you sign.",
    de: "Ab zwei Monaten. Die Dauer und die Bedingungen für das Ende stehen im Mandat, das Sie unterzeichnen.",
  };
  for (const l of LANGUES) {
    const m = JSON.parse(lire(`messages/${l}.json`)).mandate_common;
    for (const k of ["duration_value", "duration_recherche"]) assert.ok(plat(m[k]).startsWith(phrase[l]), `${l} ${k} : ${m[k]}`);
    assert.ok(legal(l).some(([k, v]) => k.startsWith("honoraires") && v.startsWith(phrase[l])), `${l} honoraires`);
  }
  // Les delais qui ne sont pas des preavis restent.
  assert.ok(legal("fr").some(([, v]) => /14 jours du droit de rétractation/.test(v)) && legal("fr").some(([, v]) => /15 jours après une mise en demeure/.test(v)));
});

await test("phase 3 : aucun lien ni bouton vers un PDF juridique ; bouton d'impression sur les six pages", () => {
  for (const l of LANGUES) {
    assert.deepEqual(fautes([...messages(l), ...legal(l)], /télécharger le PDF officiel|download the official PDF|offizielles? PDF/i), [], l);
    const m = JSON.parse(lire(`messages/${l}.json`));
    assert.equal(plat(m.gabarit.imprimer), { fr: "Imprimer ou enregistrer en PDF", en: "Print or save as PDF", de: "Drucken oder als PDF speichern" }[l]);
    const html = renderToStaticMarkup(createElement(LegalLayout, { ...mentions[l], sommaire: "S", imprimer: m.gabarit.imprimer }));
    assert.ok(html.includes(m.gabarit.imprimer) && !/\.pdf|href="https?:/i.test(html), l);
  }
  const code = ["app", "components", "lib", "messages"].flatMap((d) => fichiers(d, /\.(tsx?|json)$/));
  assert.deepEqual(code.filter((f) => /MAPA_(Honoraires|Mentions_Legales|CGU|CGV|RGPD)\.pdf/i.test(lire(f))), []);
  assert.deepEqual(fichiers("public", /\.pdf$/i), []);
  for (const p of ["cgu", "cgv", "honoraires", "intelligence-artificielle", "mentions-legales", "rgpd"]) assert.match(lire(`app/[locale]/legal/${p}/page.tsx`), /imprimer/, p);
  assert.match(lire("components/legal/BoutonImprimer.tsx"), /window\.print\(\)/);
  assert.match(lire("app/globals.css"), /@media print/);
});

await test("phase 4 : adresse e-mail des mentions legales, deux fois par langue ; aucun compte bancaire public", () => {
  const suite: Record<L, string> = { fr: "Email : admin@mapagroup.org ou par le formulaire de contact.", en: "Email: admin@mapagroup.org or via the contact form.", de: "E-Mail: admin@mapagroup.org oder über das Kontaktformular." };
  for (const l of LANGUES) {
    assert.equal(aPlat(mentions[l]).filter(([, v]) => v === suite[l]).length, 2, l);
    assert.deepEqual(fautes([...messages(l).filter(([k]) => !k.startsWith("admin")), ...legal(l), ...elena(l), ...LLMS], /\bIBAN\b|\bBIC\b|\bLU\d{2} ?\d{4}/), [], l);
  }
});

await test("soir, phase 3 : etape 4 d'Estimer mot pour mot ; l'estimation est gratuite, seule l'evaluation a un motif precis est payante, et deduite", () => {
  const etape4: Record<L, [string, string]> = {
    fr: ["Évaluation à un motif précis", "Succession, séparation, dossier bancaire, sans projet de vente : une mission spécifique avec un rapport écrit détaillé, à partir de {tarif}, entièrement déduite de nos honoraires si vous vendez ensuite avec MAPA Property."],
    en: ["Valuation for a specific purpose", "Inheritance, separation, bank file, with no plan to sell: a specific assignment with a detailed written report, from {tarif}, fully deducted from our fees if you then sell with MAPA Property."],
    de: ["Bewertung für einen bestimmten Zweck", "Erbschaft, Trennung, Bankunterlagen, ohne Verkaufsabsicht: ein besonderer Auftrag mit ausführlichem schriftlichem Bericht, ab {tarif}, vollständig von unserem Honorar abgezogen, wenn Sie danach mit MAPA Property verkaufen."],
  };
  const aide = fichiers("lib/admin/aide", /\.ts$/).map((f): [string, string] => [f, plat(lire(f))]);
  const lb = aPlat(JSON.parse(lire("messages/estimation/lb.json")));
  const curiosite = /simple curiosit|ou (une )?curiosité|einfache Neugier|einfach Virwëtz/i;
  const payante = /\{tarif\}|payant|there is a charge|charged|kostenpflichtig|kascht eppes|kaschten/i;
  const emails = aPlat(JSON.parse(lire("lib/email/modeles-emails.json")));
  const sansVente = /succession|inheritance|Erbschaft|Ierfschaft|sans projet de vente|motif précis|no plan to sell|specific purpose|ohne Verkaufsabsicht|bestimmten Zweck|bestëmmten Zweck/i;
  for (const l of LANGUES) {
    const e = JSON.parse(lire(`messages/${l}.json`)).estimate_page;
    assert.deepEqual([plat(e.step_4_label), plat(e.step_4)], etape4[l], l);
    assert.deepEqual(fautes([...tout(l), ...aide, ...lb], curiosite), [], `${l} : curiosite`);
    // Mandats simple et autonome : le Pack Video est annonce comme une option, page Honoraires et pages des mandats.
    const option = { fr: ["Mandat Simple", "Mandat Autonome", "Pack Vidéo en option."], en: ["Simple", "Autonomous", "Video Pack optional."], de: ["Einfach", "Autonom", "Videopaket optional."] }[l as "fr" | "en" | "de"];
    for (const nom of option.slice(0, 2)) assert.ok(lire("lib/legal/honoraires.ts").split("\n").some((x) => x.trim().startsWith(`"${nom}`) && x.includes(option[2])), `${l} : ${nom}`);
    const pages = JSON.parse(lire(`messages/${l}.json`));
    assert.match(pages.mandate_simple.excluded_1, /déductible|deductible|anrechenbar/, l);
    assert.match(pages.mandate_autonome.excluded_1, /option payante|paid option|kostenpflichtige Option/, l);
    // Immeuble, sur devis : le motif et la deduction sont dits aussi, sur la page et dans l'e-mail.
    for (const v of [JSON.parse(lire(`messages/${l}.json`)).estimate_building.offer_convenance, JSON.parse(lire(`messages/estimation/${l}.json`)).email_immeuble.convenance]) assert.ok(/motif précis|specific purpose|bestimmten Zweck/.test(v) && /dédui|deduct|abgezogen/.test(v), `${l} : ${v}`);
    // Chaque texte public qui annonce un prix sans projet de vente dit aussi qu'il est deduit.
    const annonces = [...messages(l).filter(([k]) => !k.startsWith("admin")), ...elena(l), ...LLMS, ...lb, ...emails].filter(([, v]) => sansVente.test(v) && payante.test(v));
    assert.ok(annonces.length >= 8, `${l} : ${annonces.length}`);
    assert.deepEqual(annonces.filter(([, v]) => !/dédui|deduct|abgezogen|ofgezunn/i.test(v)).map(([k, v]) => `${k} : ${v}`), [], l);
  }
});

await test("soir, phase 4 : adresse e-mail ou formulaire dans les pages RGPD (deux fois) et CGV (une fois), plus aucun renvoi au seul bouton", () => {
  const suite: Record<L, string> = { fr: "admin@mapagroup.org ou par le formulaire de contact", en: "admin@mapagroup.org or via the contact form", de: "admin@mapagroup.org oder über das Kontaktformular" };
  const fois = (doc: unknown, x: string) => aPlat(doc).reduce((n, [, v]) => n + v.split(x).length - 1, 0);
  for (const l of LANGUES) {
    assert.deepEqual([fois(rgpd[l], suite[l]), fois(cgv[l], suite[l])], [2, 1], l);
    // Chaque adresse ecrite est suivie du formulaire : aucune adresse seule.
    assert.deepEqual([fois(rgpd[l], "@"), fois(cgv[l], "@")], [2, 1], l);
    assert.deepEqual(fautes([...aPlat(rgpd[l]), ...aPlat(cgv[l])], /Nous contacter|Contact us|Kontaktieren Sie uns|Kontakt aufnehmen/i), [], l);
  }
});

await test("phase 4 : dates en toutes lettres, date de git si elle existe, sinon date fixe", () => {
  assert.deepEqual(LANGUES.map((l) => dateEnLettres("2026-12-30", l)), ["30 décembre 2026", "30 December 2026", "30. Dezember 2026"]);
  assert.equal(dateEnLettres("2027-01-01", "fr"), "1er janvier 2027");
  const avant = process.env.LEGAL_DATES;
  try {
    process.env.LEGAL_DATES = JSON.stringify({ cgu: "2026-11-05" });
    assert.equal(plat(miseAJour("cgu", "fr", "2026-12-30")), "Mise à jour : 5 novembre 2026");
    assert.equal(plat(miseAJour("cgv", "de", "2026-12-30")), "Aktualisiert: 30. Dezember 2026", "page absente de git");
    for (const casse of ["", "{", '{"cgu":"hier"}']) {
      process.env.LEGAL_DATES = casse;
      assert.equal(plat(miseAJour("cgu", "en", "2026-12-30")), "Updated: 30 December 2026", casse);
    }
  } finally {
    if (avant === undefined) delete process.env.LEGAL_DATES;
    else process.env.LEGAL_DATES = avant;
  }
  for (const [nom, doc] of Object.entries(JURIDIQUES)) for (const l of LANGUES) assert.match(plat((doc as Record<L, { updatedAt: string }>)[l].updatedAt), /: \d{1,2}(er|\.)? \p{L}+ \d{4}$/u, `${nom} ${l}`);
  assert.match(lire("app/[locale]/mentions-acquisition/page.tsx"), /miseAJour\("mentions-acquisition"/);
  assert.match(lire("next.config.ts"), /LEGAL_DATES/);
});

await test("phase 4 : la date fixe n'est jamais plus ancienne que la derniere modification connue de git", () => {
  const git = datesLegales(root);
  assert.ok(Object.keys(git).length >= 6, JSON.stringify(git));
  const fixes: Partial<Record<PageJuridique, string>> = { "mentions-acquisition": JSON.parse(lire("messages/fr.json")).mentions_acquisition.modifie_le };
  for (const [page, sources] of Object.entries(SOURCES)) fixes[page as PageJuridique] = /MODIFIE_LE = "(\d{4}-\d{2}-\d{2})"/.exec(lire(sources[0]))?.[1];
  for (const [page, d] of Object.entries(git)) assert.ok(fixes[page as PageJuridique]! >= d!, `${page} : date fixe ${fixes[page as PageJuridique]}, git ${d}. Changer la date fixe, ou ecrire [texte inchangé] dans le message.`);
});

await test("phase 5 : delais en toutes lettres, avec le week-end, en trois langues", () => {
  for (const l of LANGUES) assert.deepEqual(fautes(tout(l), /\b(24|48) ?(h|hrs?|Std)\b/i), [], l);
  const seul: Record<L, RegExp> = {
    fr: /sous 24 heures(?! \(48 heures le week-end\))/i,
    en: /within 24 hours(?! \(48 hours at weekends\))/i,
    de: /(innerhalb von|binnen) 24 Stunden(?! \(48 Stunden am Wochenende\))/i,
  };
  assert.deepEqual(fautes(messages("de"), /bei Ihnen, innerhalb[^.]*bei Ihnen|(24|48) ?\(|48 ?@/), [], "allemand");
  for (const l of LANGUES) assert.deepEqual(fautes([...messages(l).filter(([k]) => !/^admin|_admin/.test(k)), ...legal(l), ...elena(l)], seul[l]), [], l);
});

await test("phase 5 : les 7 % sont les droits d'enregistrement et de transcription, jamais des frais de notaire", () => {
  const faux = /(frais de notaire|notary (fees|costs)|Notar(kosten|gebühren))[^.;]{0,12}\b7 ?%/i;
  for (const l of LANGUES) assert.deepEqual(fautes(tout(l), faux), [], l);
  const attendu: Record<L, string> = { fr: "Droits d'enregistrement et de transcription : 7 %", en: "Registration and transcription duties: 7%", de: "Registrierungs- und Umschreibungsgebühren: 7 %" };
  for (const l of LANGUES) assert.ok(messages(l).some(([, v]) => v.includes(attendu[l])), l);
});

await test("phase 5 : aucun « 24 h » ni « 48 h » dans les e-mails clients ni dans les textes du code", () => {
  const abrege = /(?<![\w-])(24|48)(?: |\\u00a0|&nbsp;)?h(?![\w-])/i;
  for (const oui of ["sous 24 h", "24h", "48\\u00a0h.", "48&nbsp;h"]) assert.match(oui, abrege);
  assert.deepEqual(fautes(aPlat(JSON.parse(lire("lib/email/modeles-emails.json"))), abrege), []);
  const code = ["app", "components", "lib"].flatMap((d) => fichiers(d, /\.tsx?$/));
  const sansCommentaires = (s: string) => s.replace(/(^|\s|\{)\/\*[\s\S]*?\*\//g, "$1").replace(/(^|\s)\/\/.*$/gm, "");
  assert.deepEqual(code.flatMap((f) => plat(sansCommentaires(lire(f))).split("\n").filter((x) => abrege.test(x)).map((x) => `${f} : ${x.trim().slice(0, 120)}`)), []);
});

await test("ponctuation : ni double point, ni virgule ou point-virgule colle au mot suivant, dans tous les textes", () => {
  for (const l of LANGUES) assert.deepEqual(fautes([...tout(l), ...aPlat(JSON.parse(lire("lib/email/modeles-emails.json")))], /(?<!\.)\.\.(?!\.)|\p{L}[,;]\p{L}{2}/u), [], l);
});

const POURCENTS = /\b3 ?%? (à|to|bis|et|and|und) [58] ?%/i;
await test("phase 5 : gestion a 5 % dans le simulateur, 250 km inclus, aucun pourcentage de recherche hors de la page Honoraires", () => {
  assert.match(lire("components/simulators/SimulatorTabs.tsx"), /\[\w*(?:mgmt|management|gestion)\w*, set\w+\] = useState\(5\)/i);
  for (const l of LANGUES) {
    assert.deepEqual(fautes(tout(l), /(moins de|less than|under|within|weniger als|unter) 250 ?km/i), [], l);
    // Les frais de notaire en Suisse (3 a 5 %) sont un autre sujet.
    const sansPage = [...messages(l), ...elena(l), ...LLMS].filter(([, v]) => !/Suisse|Switzerland|Schweiz/.test(v));
    assert.deepEqual(fautes(sansPage, POURCENTS), [], l);
  }
  for (const t of ["3 % à 5 %", "de 3 à 8 %", "entre 3 % et 5 %", "between 3% and 5%", "3% to 8%", "zwischen 3 % und 8 %", "3 bis 5 %"]) assert.match(t, POURCENTS);
  const inclus: Record<L, RegExp> = { fr: /jusqu'à 250 km inclus/, en: /up to and including 250 km/, de: /bis einschließlich 250 km/ };
  for (const l of LANGUES) assert.ok(legal(l).some(([k, v]) => k.startsWith("honoraires") && inclus[l].test(v)) && elena(l).some(([, v]) => inclus[l].test(v)), l);
});

await test("SQL 90 execute : cinq lignes, une transaction, sauvegarde avant, rejouable, un seul tableau de controles, sans point d'exclamation", () => {
  assert.equal(textes90.length, 5);
  assert.ok(!sql90Entier.includes("!") && !/[\u2013\u2014]/.test(sql90Entier));
  assert.equal((sql90.match(/^BEGIN;/gm) ?? []).length, 1);
  assert.equal((sql90.match(/^COMMIT;/gm) ?? []).length, 1);
  assert.equal((sql90.match(/INSERT INTO public\.sauvegarde_textes_20261227/g) ?? []).length, 3);
  assert.ok(sql90.lastIndexOf("INSERT INTO public.sauvegarde_textes_20261227") < sql90.indexOf("UPDATE public.faqs"));
  assert.ok(!/\b(DELETE|TRUNCATE|ALTER|GRANT|REVOKE|POLICY)\b|DROP TABLE (?!IF EXISTS pg_temp\.(textes|nouveaux)_90;)/.test(sql90));
  const controles = sql90.slice(sql90.indexOf("COMMIT;"));
  assert.equal((controles.match(/^SELECT /gm) ?? []).length, (controles.match(/^UNION ALL$/gm) ?? []).length + 1);
});

await test("phase 6 : chaque montant de l'admin sur trois lignes, le mot TTC a disparu", () => {
  for (const l of LANGUES) assert.deepEqual(fautes(messages(l), /\bTTC\b|incl\. VAT|inkl\. MwSt/i), [], l);
  const m = JSON.parse(lire("messages/fr.json"));
  const html = plat(renderToStaticMarkup(createElement(NextIntlClientProvider, { locale: "fr", messages: m, timeZone: "Europe/Luxembourg", children: createElement(TroisMontants, { ht: 1000, tva: 170, total: 1170, taux: 17 }) })).replace(/<[^>]+>/g, "|"));
  assert.match(html, /Prix HT[|\s]+1 000,00 €[\s\S]*TVA 17 %[|\s]+170,00 €[\s\S]*Total[|\s]+1 170,00 €/, html);
  for (const f of ["page.tsx", "VentesTableau.tsx", "SaleForm.tsx"]) {
    const src = lire(`app/admin/ventes-realisees/${f}`);
    assert.ok(src.includes("<TroisMontants") && !/TTC|\.ttc\b/i.test(src), f);
  }
});

await test("phase 6 : bouton « Rafraichir le site » aux deux endroits, garde admin, origine, journal", () => {
  for (const f of ["app/admin/faq/page.tsx", "components/admin/cms/ContenuTabs.tsx"]) assert.ok(lire(f).includes("<RafraichirSite"), f);
  const fr = JSON.parse(lire("messages/fr.json"));
  assert.deepEqual([plat(fr.admin_cms.refresh), plat(fr.admin_cms.refresh_ok)], ["Rafraîchir le site", "Le site est à jour."]);
  const route = lire("app/api/admin/cms/revalidate/route.ts");
  assert.ok(route.includes('revalidatePath("/", "layout")') && route.includes("site_refreshed") && route.includes("403"));
});

await test("phase 6 : aide sous la reponse d'une question, fleches grisees sans encadre", () => {
  const fr = JSON.parse(lire("messages/fr.json"));
  const t = createTranslator({ locale: "fr", messages: { a: fr.admin_faq } as never, namespace: "a" as never }) as unknown as (k: string) => string;
  assert.equal(plat(t("answer_hint")), "Une ligne vide sépare deux paragraphes. Pour mettre en gras, entourez le texte de deux étoiles : **comme ceci**. Pour afficher le tarif de l'avis de valeur réglé dans l'admin, écrivez {tarif}.");
  const fleches = lire("components/admin/faq/FaqMoveButtons.tsx");
  assert.ok(!fleches.includes("<BoutonFerme") && /title=\{raison \?\? nom\}/.test(fleches) && /aria-disabled=\{ferme\}/.test(fleches) && /className="sr-only"/.test(fleches));
});

await test("phase 8 : police de secours etroite, declaree partout ou la police des titres est chargee", () => {
  const charges = fichiers("app", /\.tsx$/).filter((f) => /Big_Shoulders\(/.test(lire(f)));
  assert.equal(charges.length, 3, charges.join());
  for (const f of charges) assert.match(lire(f), /Big_Shoulders\(\{[^}]*fallback: \["Arial Narrow"[^\]]*"sans-serif"\][^}]*adjustFontFallback: false/, f);
});

await fin();
