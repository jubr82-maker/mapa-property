// Le logo selon le fond (28 dec. 2026).
//   node --import ./scripts/test-helpers/no-network.mjs --import tsx scripts/test-logo.mts
// Sans reseau. Regle : fond sapin, logo cuivre ; fond creme, blanc chaud ou
// cuivre, logo sapin ; sur une photo, logo cuivre sur un bandeau sapin.
// Echoue si un fichier de logo est cite ailleurs que dans lib/brand/logo.ts
// (sauf exceptions motivees), si un <Logo> ne dit pas son fond, ou si les
// dimensions ecrites ne sont pas celles des fichiers.
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { LOGO_CUIVRE, LOGO_SAPIN, logoPourFond } from "../lib/brand/logo";

const RACINE = join(import.meta.dirname, "..");
let ok = 0;
let ko = 0;
const check = (nom: string, manques: string[]) => {
  if (manques.length) ko++;
  else ok++;
  console.log(`${manques.length ? "ECHEC" : "OK  "} ${nom}`);
  for (const m of manques) console.log(`      - ${m}`);
};
const fichiers = (d: string): string[] => readdirSync(d).flatMap((n) => { const p = join(d, n); return statSync(p).isDirectory() ? fichiers(p) : [p]; });
const sources = ["app", "components", "lib"].flatMap((d) => fichiers(join(RACINE, d))).filter((f) => /\.(tsx?|mts|css)$/.test(f));

/** Fichiers qui citent un logo sans passer par lib/brand/logo.ts, et pourquoi. */
const EXCEPTIONS: Record<string, string> = {
  "lib/reseaux/image.tsx": "images des reseaux et des quiz : chemins ecrits en entier pour que le build les embarque (controles plus bas)",
  "lib/admin/exports/pdf.ts": "fiches PDF internes : logo or sur bandeau sapin, conforme a la regle",
  "lib/og.ts": "logo carre des donnees structurees pour Google, jamais affiche sur une page",
  "lib/email/layout.ts": "e-mails : hors du perimetre du 28 dec. 2026 (question au bilan)",
  "lib/estimation/value-opinion-pdf.ts": "PDF envoye au client : hors du perimetre du 28 dec. 2026 (question au bilan)",
  "lib/conformite/documents/docx.ts": "documents KYC : fichier impose par test-logo-documents",
  "lib/conformite/documents/pdf.ts": "documents KYC : fichier impose par test-logo-documents",
};

const cites: string[] = [];
const poses: string[] = [];
for (const f of sources) {
  const nom = relative(RACINE, f);
  readFileSync(f, "utf8").split("\n").forEach((l, i) => {
    if (/^\s*(\/\/|\*|\/\*)/.test(l)) return;
    if (/[\w-]*logo[\w-]*\.(png|svg|webp|jpg)/i.test(l) && nom !== "lib/brand/logo.ts" && !(nom in EXCEPTIONS)) cites.push(`${nom}:${i + 1} ${l.trim().slice(0, 140)}`);
    if (/<Logo\b/.test(l) && !/\bfond=/.test(l)) poses.push(`${nom}:${i + 1} ${l.trim().slice(0, 140)}`);
  });
}
check("aucun fichier de logo cite hors de lib/brand/logo.ts", cites);
check("chaque <Logo> dit sur quel fond il est pose", poses);

check("les exceptions existent toujours", Object.keys(EXCEPTIONS).filter((f) => !existsSync(join(RACINE, f))));

check("un logo par fond : cuivre sur sapin et sur une photo, sapin sur creme, blanc et cuivre", [
  ...(["sapin", "photo"] as const).filter((f) => logoPourFond(f) !== LOGO_CUIVRE),
  ...(["creme", "blanc", "cuivre"] as const).filter((f) => logoPourFond(f) !== LOGO_SAPIN),
]);
check("dimensions ecrites = celles des fichiers, memes proportions a 1 % pres", [LOGO_CUIVRE, LOGO_SAPIN].flatMap((l) => {
  const p = join(RACINE, "public", l.src);
  if (!existsSync(p)) return [`${l.src} absent`];
  const b = readFileSync(p);
  const vrai = `${b.readUInt32BE(16)}x${b.readUInt32BE(20)}`;
  const proportions = Math.abs(l.largeur / l.hauteur / (LOGO_CUIVRE.largeur / LOGO_CUIVRE.hauteur) - 1) < 0.01;
  return vrai === `${l.largeur}x${l.hauteur}` && proportions ? [] : [`${l.src} : ${vrai}, ecrit ${l.largeur}x${l.hauteur}`];
}));
const lire = (p: string) => readFileSync(join(RACINE, p), "utf8");
check("sur une photo : bandeau sapin derriere le logo", /if \(fond === "photo"\) return <span className="[^"]*\bbg-bg-contrast\b/.test(lire("components/brand/Logo.tsx")) ? [] : ["components/brand/Logo.tsx"]);
check("en-tete et pied de page : le logo suit le mode jour ou nuit", ["components/layout/Header.tsx", "components/layout/Footer.tsx"].filter((f) => !/<Logo [^>]*fond="auto"/.test(lire(f))));
check("mode jour : logo sapin montre, logo cuivre cache ; mode nuit : l'inverse", /logoPourFond\("creme"\), "dark:hidden"/.test(lire("components/brand/Logo.tsx")) && /logoPourFond\("sapin"\), "hidden dark:block"/.test(lire("components/brand/Logo.tsx")) ? [] : ["components/brand/Logo.tsx"]);
const reseaux = lire("lib/reseaux/image.tsx");
check("images des reseaux et des quiz : sapin sur creme, cuivre sur sapin", [
  ...(/LOGO_JOUR = [^\n]*"mapa-logo-sapin\.png"/.test(reseaux) && /LOGO_NUIT = [^\n]*"logo_mapa_nuit\.png"/.test(reseaux) ? [] : ["fichiers de lib/reseaux/image.tsx"]),
  ...["lib/reseaux/image.tsx", "lib/quiz/image.tsx"].filter((f) => !/src=\{clair \? LOGO_JOUR : LOGO_NUIT\}/.test(lire(f))),
]);

console.log(`\n${ok} reussis, ${ko} echec(s).`);
if (ko) process.exitCode = 1;
