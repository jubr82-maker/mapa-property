// Chantier 2B (dec. 2026) : rendu statique des ecrans du back-office pour
// les captures. La vraie connexion admin (double authentification) est
// impossible sans reseau : chaque ecran est rendu ici avec des donnees de
// demonstration fictives, dans le meme cadre que le gabarit de l'admin
// (menu, fond, en-tete), avec le CSS reel du site (Tailwind compile sans
// reseau + app/admin/*.css) et les polices locales de public/fonts.
//
// Lancement : node --import tsx scripts/captures-2b/construire.tsx
// Sortie : docs/chantier2b/captures/html/<ecran>.html, puis
//          node scripts/captures-2b/capturer.mjs (navigateur invisible).
import { mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import Module from "node:module";
import path from "node:path";
import { pathToFileURL } from "node:url";
import postcss from "postcss";
import tailwind from "@tailwindcss/postcss";
import { renderToStaticMarkup } from "react-dom/server";
import { NextIntlClientProvider } from "next-intl";
import { PathnameContext, SearchParamsContext } from "next/dist/shared/lib/hooks-client-context.shared-runtime";
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime";
import type { ReactElement } from "react";
import { AdminNavProvider } from "@/components/admin/AdminNavProvider";
import { AdminSidebar } from "@/components/admin/AdminSidebar";
import type { Fond } from "@/lib/admin/fonds";

// public : carte ou bloc du site public (pas de cadre admin), dans la
// langue `langue` (fr par defaut), avec tous les messages de cette langue.
export type Ecran = { nom: string; chemin?: string; fond?: Fond; responsable?: boolean; public?: boolean; langue?: "fr" | "en" | "de"; rendu: () => ReactElement };

// Les listes admin importent des actions serveur (jamais appelees ici) qui
// chargent « server-only ». Ce garde-fou n'a de sens que dans Next.js : pour
// ce rendu statique hors ligne, il est remplace par un module vide. Aucune
// action n'est executee et aucune connexion n'est ouverte.
const chargerOrigine = (Module as unknown as { _load: (r: string, ...x: unknown[]) => unknown })._load;
(Module as unknown as { _load: (r: string, ...x: unknown[]) => unknown })._load = function (requete: string, ...reste: unknown[]) {
  if (requete === "server-only") return {};
  return chargerOrigine.call(this, requete, ...reste);
};

const RACINE = process.cwd();
// CAPTURES_DOSSIER : autre dossier de sortie (21 dec. 2026), pour ne pas toucher
// aux captures deja faites.
const SORTIE = path.join(process.env.CAPTURES_DOSSIER ?? path.join(RACINE, "docs/chantier2b/captures"), "html");
const filtre = process.argv[2] ?? "";

function walk(dir: string, re: RegExp): string[] {
  try {
    return readdirSync(dir).flatMap((e) => {
      const p = path.join(dir, e);
      return statSync(p).isDirectory() ? walk(p, re) : re.test(e) ? [p] : [];
    });
  } catch {
    return [];
  }
}

async function css(): Promise<string> {
  const globals = readFileSync(path.join(RACINE, "app/globals.css"), "utf8");
  const tw = await postcss([tailwind({ base: RACINE }) as postcss.AcceptedPlugin]).process(globals, { from: path.join(RACINE, "app/globals.css") });
  // CSS propres a l'admin : theme, telephone, puis ceux des ecrans 2B.
  const admin = ["app/admin/admin-theme.css", "app/admin/admin-mobile.css", ...walk(path.join(RACINE, "app/admin"), /\.css$/).map((p) => path.relative(RACINE, p)).filter((p) => !["app/admin/admin-theme.css", "app/admin/admin-mobile.css"].includes(p)).sort()];
  const polices = (f: string) => pathToFileURL(path.join(RACINE, "public/fonts", f)).href;
  const faces = `
@font-face { font-family: "Big Shoulders"; src: url("${polices("BigShouldersDisplay-Bold.ttf")}"); font-weight: 500 900; }
@font-face { font-family: "Archivo"; src: url("${polices("Archivo-Regular.ttf")}"); font-weight: 300 500; }
@font-face { font-family: "Archivo"; src: url("${polices("Archivo-SemiBold.ttf")}"); font-weight: 600 900; }
@font-face { font-family: "JetBrains Mono"; src: url("${polices("JetBrainsMono-Regular.ttf")}"); font-weight: 400; }
@font-face { font-family: "JetBrains Mono"; src: url("${polices("JetBrainsMono-Bold.ttf")}"); font-weight: 500 800; }
:root { --font-display: "Big Shoulders"; --font-sans: "Archivo"; --font-mono: "JetBrains Mono"; }
`;
  return [faces, tw.css, ...admin.map((p) => `/* ${p} */\n${readFileSync(path.join(RACINE, p), "utf8")}`)].join("\n");
}

function messagesAdmin(): Record<string, unknown> {
  const all = JSON.parse(readFileSync(path.join(RACINE, "messages/fr.json"), "utf8")) as Record<string, unknown>;
  return Object.fromEntries(Object.entries(all).filter(([ns]) => ns.startsWith("admin_") || ns === "status_banner" || ns === "property_types" || ns === "common"));
}

function messagesLangue(langue: string): Record<string, unknown> {
  return JSON.parse(readFileSync(path.join(RACINE, `messages/${langue}.json`), "utf8")) as Record<string, unknown>;
}

const AUCUN_PARAMETRE = new URLSearchParams();

function CadrePublic({ e, children }: { e: Ecran; children: ReactElement }) {
  return (
    <AppRouterContext.Provider value={ROUTEUR_INERTE}>
    <PathnameContext.Provider value={e.chemin ?? `/${e.langue ?? "fr"}`}>
    <SearchParamsContext.Provider value={AUCUN_PARAMETRE}>
      <main className="mx-auto min-h-dvh max-w-[1400px] bg-bg px-4 py-8 text-ink md:px-8">{children}</main>
    </SearchParamsContext.Provider>
    </PathnameContext.Provider>
    </AppRouterContext.Provider>
  );
}

const COMPTES_DEMO = { properties: 2, contacts: 5, affaires: 1, leads: 3, kyc_files: 2, internal_alerts: 1 };
// Voyant de securite du menu (27/12) : donnees fictives.
const SECURITE_DEMO = { etat: "ok" as const, alertes: 0, precedente: { appareil: "Safari, macOS", le: "2026-12-27T08:15:00Z" } };

// Routeur sans effet : les formulaires clients appellent useRouter().
const rien = () => {};
const ROUTEUR_INERTE = { back: rien, forward: rien, refresh: rien, push: rien, replace: rien, prefetch: rien, hmrRefresh: rien } as never;

function Cadre({ e, children }: { e: Ecran; children: ReactElement }) {
  const fond = e.fond ?? "gris";
  return (
    <AppRouterContext.Provider value={ROUTEUR_INERTE}>
    <PathnameContext.Provider value={e.chemin ?? "/admin"}>
    <SearchParamsContext.Provider value={AUCUN_PARAMETRE}>
      <AdminNavProvider initialDisposition={null} disponible initialCounts={e.responsable === false ? { ...COMPTES_DEMO, internal_alerts: 0 } : COMPTES_DEMO} initialSecurite={SECURITE_DEMO} compte="Compte Exemple" masquees={e.responsable === false ? ["conf.alertes"] : []} initialFond={fond}>
        <div data-admin-shell data-fond={fond} className="min-h-dvh bg-bg md:grid md:grid-cols-[260px_1fr]">
          <div className="hidden md:block">
            <AdminSidebar />
          </div>
          <div className="flex min-h-dvh min-w-0 flex-col">
            <header className="hidden items-center justify-between border-b border-gold bg-ink px-8 py-4 text-bg md:flex">
              <span className="font-display text-xl font-bold uppercase tracking-[0.15em]">MAPA · Administration</span>
              <span className="font-mono text-xs uppercase tracking-[0.2em] text-bg/70">exemple90@domaine-test.lu</span>
            </header>
            <main data-admin-main className="min-w-0 flex-1 px-4 pb-24 pt-5 md:px-8 md:py-10">
              {children}
            </main>
          </div>
        </div>
      </AdminNavProvider>
    </SearchParamsContext.Provider>
    </PathnameContext.Provider>
    </AppRouterContext.Provider>
  );
}

async function main() {
  mkdirSync(SORTIE, { recursive: true });
  const feuille = await css();
  const messages = messagesAdmin();
  const modules = walk(path.join(RACINE, "scripts/captures-2b"), /^ecrans-.*\.tsx$/).sort();
  let n = 0;
  const erreurs: string[] = [];
  for (const m of modules) {
    let ecrans: Ecran[] = [];
    try {
      ecrans = ((await import(pathToFileURL(m).href)) as { ecrans: Ecran[] }).ecrans;
    } catch (err) {
      erreurs.push(`${path.basename(m)} : chargement impossible : ${err instanceof Error ? err.message : String(err)}`);
      continue;
    }
    for (const e of ecrans) {
      if (filtre && !e.nom.includes(filtre)) continue;
      try {
        const langue = e.public ? (e.langue ?? "fr") : "fr";
        const corps = renderToStaticMarkup(
          <NextIntlClientProvider locale={langue} messages={(e.public ? messagesLangue(langue) : messages) as never} timeZone="Europe/Luxembourg" now={new Date("2026-12-10T09:00:00Z")}>
            {e.public ? <CadrePublic e={e}>{e.rendu()}</CadrePublic> : <Cadre e={e}>{e.rendu()}</Cadre>}
          </NextIntlClientProvider>,
        );
        // Site public : mode jour (pas de classe dark), sans data-admin.
        const html = `<!doctype html><html lang="${langue}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${e.nom}</title><style>${feuille}</style></head><body${e.public ? "" : " data-admin"} class="min-h-dvh bg-bg text-ink antialiased">${corps}</body></html>`;
        writeFileSync(path.join(SORTIE, `${e.nom}.html`), html);
        n++;
      } catch (err) {
        erreurs.push(`${e.nom} : ${err instanceof Error ? err.message : String(err)}`);
      }
    }
  }
  console.log(`${n} ecran(s) rendu(s) dans ${path.relative(RACINE, SORTIE)}`);
  for (const x of erreurs) console.log(`ERREUR ${x}`);
  if (erreurs.length) process.exitCode = 1;
}

main().catch((err) => { console.error(err); process.exitCode = 1; });
