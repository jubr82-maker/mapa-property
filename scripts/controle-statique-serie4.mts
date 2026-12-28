// Serie 4 (26 dec. 2026) : controles STATIQUES de test:security et test:seo
// qui portent sur les fichiers changes par la serie 4, recopies a
// l'identique depuis scripts/security/test-security.ts (numeros de ligne
// en commentaire). Ce script ne lit aucun fichier de cles, ne lance aucun
// serveur et n'appelle aucun reseau. Il ne remplace pas test:security ni
// test:seo : Julien les lance sur son Mac.
// Lancement : node --import tsx scripts/controle-statique-serie4.mts
import "./test-helpers/fake-next";
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { createElement, type FunctionComponent } from "react";
import { renderToString } from "react-dom/server";
import { clientNamespaces, publicEntries } from "./seo/client-namespaces.mjs";

// Meme exemplaire de next-intl que le composant (.tsx, charge par require).
const { NextIntlClientProvider } = createRequire(import.meta.url)("next-intl") as typeof import("next-intl");
const { CookieConsentBanner } = await import("../components/consent/CookieConsentBanner");
const { CONSENT_DECIDED_SCRIPT } = await import("../lib/consent/decided-script");

const ROOT = path.resolve(import.meta.dirname, "..");
const read = (p: string) => fs.readFileSync(path.join(ROOT, p), "utf8");
function walk(dir: string, filter: (p: string) => boolean, out: string[] = []): string[] {
  const abs = path.join(ROOT, dir);
  if (!fs.existsSync(abs)) return out;
  for (const e of fs.readdirSync(abs, { withFileTypes: true })) {
    if (["node_modules", ".git"].includes(e.name)) continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, filter, out);
    else if (filter(p)) out.push(p);
  }
  return out;
}
let ok = 0;
let ko = 0;
function check(nom: string, cond: boolean, detail = "") {
  if (cond) { ok++; console.log(`OK    ${nom}`); } else { ko++; console.log(`ECHEC ${nom}${detail ? `\n      ${detail}` : ""}`); }
}

const { RETENTION_RULES } = await import("../lib/pilotage/config");
const { SERVER_ONLY_NAMESPACES } = await import("../lib/i18n-client-messages").catch(() => ({ SERVER_ONLY_NAMESPACES: null as Set<string> | null }));

// test-security.ts:580-582
const props = read("app/admin/properties/actions.ts");
check("prix modifie : ancienne et nouvelle valeur journalisees", /action: "property_price_changed"[\s\S]{0,400}before:[\s\S]{0,200}after:/.test(props));
check("bien supprime : journal et alerte e-mail", /action: "property_deleted"/.test(props) && /sendAdminAlert\("property_deleted"/.test(props));

// test-security.ts:690-701
check("purge lancee par la tache quotidienne", /step\("retention", \(\) => purgeExpiredRows\(now\)\)/.test(read("lib/pilotage/daily-task.ts")));
const f04 = read("supabase/manual/execution/04_bloc_F.sql");
const sqlRules = [...f04.matchAll(/\(\d, '(\w+)', '(\w+)', '(\d+) months'\)/g)].map((m) => `${m[1]}.${m[2]}.${m[3]}`).sort().join(",");
const HORS_BLOC_F = /^(controle_|seo_positions_daily|securite_alertes$)/;
const codeRules = RETENTION_RULES.filter((r) => !HORS_BLOC_F.test(r.table)).map((r) => `${r.table}.${r.column}.${r.months}`).sort().join(",");
check("durees de conservation identiques au bloc F", sqlRules === codeRules && codeRules === "admin_auth_log.created_at.12,chatbot_logs.created_at.6,property_views.viewed_at.13,tracking_events.created_at.13", `${codeRules} / ${sqlRules}`);
const alertesRules = RETENTION_RULES.filter((r) => r.table === "securite_alertes").map((r) => `${r.table}.${r.column}.${r.days ?? `${r.months}m`}`).join(",");
check("alertes de securite : 12 mois, dans la limite de 13 mois de la politique (logs techniques)", alertesRules === "securite_alertes.ouverte_le.12m" && /logs techniques\s:\s13\smois maximum/.test(read("lib/legal/rgpd.ts")), alertesRules);

// test-security.ts:747-750
for (const f of ["lib/admin/property-photos-save.ts", "app/admin/properties/actions.ts"]) {
  const src = read(f);
  check(`cache : ${f} regenere seulement les pages du bien`, /await revalidatePropertyChange\(/.test(src) && !/revalidatePath\(`\/fr\/biens\/\$\{/.test(src) && !/revalidatePath\("\/\[locale\]/.test(src));
}

// test-security.ts:838
check("cartes : transition de hauteur symetrique", /\.flip-card \{[\s\S]*?transition: height 500ms/.test(read("app/globals.css")));

// test-security.ts:956-978 (coque de l'admin, feuille mobile, fiche d'un bien)
const layout = read("app/admin/layout.tsx");
check("coque : barre laterale masquee sous 768 px, grille seulement en md", /<div className="hidden md:block">\s*<AdminSidebar \/>/.test(layout) && /md:grid md:grid-cols-\[260px_1fr\]/.test(layout));
check("coque : en-tete compact, barre au pouce, cartes de tableaux", /<AdminMobileHeader \/>/.test(layout) && /<AdminMobileNav \/>/.test(layout) && /<AdminTableCards \/>/.test(layout));
const css = read("app/admin/admin-mobile.css");
check("feuille mobile : chargee seulement par l'admin", /import "\.\/admin-mobile\.css";/.test(layout) && ![...walk("app/[locale]", (x) => /\.(tsx|ts|css)$/.test(x)), ...walk("components", (x) => /\.(tsx|ts)$/.test(x) && !x.startsWith("components/admin/"))].some((f) => /admin-mobile\.css/.test(read(f))));
const pef = read("components/admin/PropertyEditForm.tsx");
check("fiche d'un bien : sections repliables, enregistrement toujours accessible", /<details open data-admin-section/.test(pef) && /data-admin-sticky-save/.test(pef) && /\[data-admin-sticky-save\] \{\s*position: sticky;/.test(css));
// Meme regle, etendue a la nouvelle feuille Tailwind de l'admin (serie 4).
check("feuille Tailwind de l'admin : chargee seulement par l'admin", /import "\.\/admin-tailwind\.css";/.test(layout) && ![...walk("app/[locale]", (x) => /\.(tsx|ts|css)$/.test(x)), ...walk("components", (x) => /\.(tsx|ts)$/.test(x) && !x.startsWith("components/admin/"))].some((f) => /admin-tailwind\.css/.test(read(f))));

// test-security.ts:1190-1195
const serverActionFiles = [...walk("app/admin", (x) => /\.ts$/.test(x)), ...walk("lib/admin", (x) => /\.ts$/.test(x))].filter((f) => /^\s*["']use server["']/.test(read(f).slice(0, 80)));
const rawThrows = serverActionFiles.filter((f) => /throw new Error\(/.test(read(f)));
check("actions de l'admin : plus aucune exception brute (texte masque par Next.js en production)", rawThrows.length === 0, rawThrows.join(", "));
const resultFiles = ["app/admin/leads/actions.ts", "app/admin/mandats/actions.ts", "app/admin/liste-attente/actions.ts", "app/admin/arcova/actions.ts", "app/admin/offmarket/actions.ts", "app/admin/documents/actions.ts", "app/admin/properties/actions.ts"];
const voidActions = resultFiles.flatMap((f) => [...read(f).matchAll(/export async function (\w+)\([^)]*\)\s*(?::\s*Promise<([^>]+)>)?\s*\{/g)].filter((m) => !m[2] || m[2] === "void").map((m) => `${f} ${m[1]}`));
check("actions de l'admin : chaque action exportee renvoie un resultat { ok, error }", voidActions.length === 0, voidActions.join(", "));

// test-security.ts:1385-1395 (jetons de couleur lus dans globals.css)
{
  const g = read("app/globals.css");
  const tok = (name: string) => g.match(new RegExp(`:root \\{[\\s\\S]*?--${name}:\\s*(#[0-9A-Fa-f]{6})`))?.[1] ?? "";
  const lum = (hex: string) => {
    const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  };
  const ratio = (a: string, b: string) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
  const ink = tok("ink");
  const bg = tok("bg");
  const rc = read("components/home/ReviewsCarousel.tsx");
  const contrast = ink && bg ? ratio(ink, bg) : 0;
  check(`avis clients : texte en encre foncee sur fond clair (contraste ${contrast.toFixed(2)}:1 >= 4,5:1), or seulement en mode sombre`, contrast >= 4.5 && /data-review-text/.test(rc) && /text-ink[^"]*dark:text-gold/.test(rc) && !/style=\{\{ color: "#e0af6e" \}\}/.test(rc));
}

// test-security.ts:1449-1451
if (SERVER_ONLY_NAMESPACES) {
  const misuse = publicEntries().flatMap((e: string) => clientNamespaces(e).filter((ns: string) => SERVER_ONLY_NAMESPACES.has(ns)).map((ns: string) => `${e} : ${ns}`));
  check("messages : aucun namespace serveur lu par un composant client", misuse.length === 0, misuse.join(", "));
} else {
  console.log("NON VERIFIE messages : aucun namespace serveur lu par un composant client (liste des namespaces serveur introuvable ici)");
}

// test-security.ts:1455-1461 (layout public)
const pl = read("app/[locale]/layout.tsx");
check("layout public : messages filtres", /pickMessages\(\(await getMessages\(\)\) as Record<string, unknown>, LAYOUT_CLIENT_NAMESPACES\)/.test(pl));
// 28 dec. 2026 : la banniere est vraiment rendue comme le fait le serveur
// (aucun navigateur, aucun effet) : elle doit etre dans le HTML servi, avec
// ses trois boutons. Le nom d'une variable du composant ne prouvait rien.
{
  const html = renderToString(
    createElement(
      NextIntlClientProvider as unknown as FunctionComponent<Record<string, unknown>>,
      { locale: "fr", messages: JSON.parse(read("messages/fr.json")), timeZone: "Europe/Luxembourg" },
      createElement(CookieConsentBanner),
    ),
  );
  const boutons = [...html.matchAll(/<button\b/g)].length;
  check("banniere cookies : rendue dans le HTML servi, avec ses trois boutons", /<div data-consent-banner=/.test(html) && /role="dialog"/.test(html) && boutons === 3, `${boutons} boutons, ${html.length} caracteres`);
  check("banniere cookies : masquee avant l'affichage si un choix existe", /<script dangerouslySetInnerHTML=\{\{ __html: CONSENT_DECIDED_SCRIPT \}\} \/>/.test(pl) && /html\.consent-decided \[data-consent-banner\]\s*\{[^}]*display:\s*none/.test(read("app/globals.css")) && /classList\.add\(["']consent-decided["']\)/.test(CONSENT_DECIDED_SCRIPT));
}

// Messages des trois langues : memes cles (parite), aucun tiret long ou moyen dans les textes ajoutes.
{
  const m = Object.fromEntries(["fr", "en", "de"].map((l) => [l, JSON.parse(read(`messages/${l}.json`))]));
  const cles = (o: unknown, p = ""): string[] => (o && typeof o === "object" && !Array.isArray(o) ? Object.entries(o as Record<string, unknown>).flatMap(([k, v]) => cles(v, p ? `${p}.${k}` : k)) : [p]);
  const fr = new Set(cles(m.fr));
  for (const l of ["en", "de"]) {
    const x = new Set(cles(m[l]));
    const manque = [...fr].filter((k) => !x.has(k));
    const trop = [...x].filter((k) => !fr.has(k));
    check(`messages : ${l} a les memes cles que fr`, manque.length === 0 && trop.length === 0, `${manque.slice(0, 5).join(", ")} / ${trop.slice(0, 5).join(", ")}`);
  }
  const nouvelles = ["admin_ia_apercu.refus_barriere_formule", "admin_ia_apercu.refus_barriere_contact", "admin_ia_apercu.refus_barriere_donnee", "admin_ia_apercu.refus_contacts_illisibles", "admin_ia_apercu.passage_en_cause", "admin_ia_apercu.masquer_blocage", "admin_ia_apercu.offmarket_bloquee_formule", "admin_ia_apercu.offmarket_bloquee_contact", "admin_ia_apercu.offmarket_bloquee_donnee", "admin_properties.err_mandate_links_confirm", "admin_properties.err_mandate_links_unreadable", "admin_properties.mandate_change_cancelled", "estimate_questionnaire.done_title", "estimate_questionnaire.done_1", "estimate_questionnaire.done_2", "estimate_questionnaire.done_spam", "estimate_questionnaire.send_request", "estimate_questionnaire.consent_error", "admin_espace_vendeur.erreur_affaire_terminee", "admin_espace_vendeur.erreur_pas_partie"];
  const get = (o: unknown, k: string) => k.split(".").reduce((a: unknown, x) => (a as Record<string, unknown> | undefined)?.[x], o);
  const tirets = ["fr", "en", "de"].flatMap((l) => nouvelles.filter((k) => /[\u2013\u2014]/.test(String(get(m[l], k) ?? ""))).map((k) => `${l} ${k}`));
  const absents = ["fr", "en", "de"].flatMap((l) => nouvelles.filter((k) => typeof get(m[l], k) !== "string").map((k) => `${l} ${k}`));
  check("textes ajoutes : presents en fr, en, de, sans tiret long ni moyen", tirets.length === 0 && absents.length === 0, [...tirets, ...absents].join(", "));
  // 27 dec. 2026 : l'estimation ne montre plus de fourchette en ligne. Les
  // textes de cet ancien ecran ne doivent revenir dans aucune langue.
  const retires = ["see_range", "contact_note_optional", "contact_note_detail", "detail_needs_contact", "cta_detail"].map((k) => `estimate_questionnaire.${k}`);
  const revenus = ["fr", "en", "de"].flatMap((l) => retires.filter((k) => get(m[l], k) !== undefined).map((k) => `${l} ${k}`));
  check("estimation : textes de l'ancienne fourchette en ligne retires des trois langues", revenus.length === 0, revenus.join(", "));
}

// test:seo (redirects.spec.ts:81, partie statique) : la page introuvable du site existe pour chaque segment.
for (const s of ["", "[...rest]/", "biens/[slug]/", "blog/[slug]/", "off-market/[id]/", "villes/[ville]/", "recherches/[reference]/", "mandats/[type]/"]) {
  const f = `app/[locale]/${s}not-found.tsx`;
  check(`page introuvable du site : ${f}`, fs.existsSync(path.join(ROOT, f)) && /PageIntrouvable/.test(read(f)));
}
console.log("NON VERIFIE ici : statut 404, h1, recherche et contact servis (redirects.spec.ts:81) et poids reel (budget.spec.ts:23) : ils demandent le build et le serveur (commande pour Julien).");

console.log(`\n${ok} OK, ${ko} ECHEC`);
process.exit(ko ? 1 : 0);
