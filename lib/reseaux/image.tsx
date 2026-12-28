// Images des publications (25 dec. 2026) : une seule direction, un message par
// image, une ligne de cuivre qui court d'une image a la suivante. Generees par
// next/og, sans paquet. Serveur seulement. Couleurs de la charte ecrites ici :
// next/og ne lit pas les variables CSS du site.
import { readFileSync } from "node:fs";
import path from "node:path";
import { ImageResponse } from "next/og";
import { LOGO_CUIVRE } from "@/lib/brand/logo";
import { serieDe,TAILLES, type Contenu, type Format, type Modele } from "@/lib/reseaux/catalogue";

const FONTS = path.join(process.cwd(), "public", "fonts");
const TITRE = readFileSync(path.join(FONTS, "BigShouldersDisplay-Bold.ttf"));
const TEXTE = readFileSync(path.join(FONTS, "Archivo-Regular.ttf"));
const PUBLIC = path.join(process.cwd(), "public");
const uri = (b: Buffer) => `data:image/png;base64,${b.toString("base64")}`;
// Regle du logo selon le fond : lib/brand/logo.ts. Chemins ecrits en entier
// ici, pour que le build embarque les deux fichiers avec les images.
export const LOGO_NUIT = uri(readFileSync(path.join(PUBLIC, "logo_mapa_nuit.png")));
export const LOGO_JOUR = uri(readFileSync(path.join(PUBLIC, "logos", "mapa-logo-sapin.png")));
/** Polices du projet pour next/og (aussi pour les quiz, lib/quiz/image.tsx). */
export const POLICES = () => [
  { name: "Big Shoulders", data: TITRE, weight: 700 as const, style: "normal" as const },
  { name: "Archivo", data: TEXTE, weight: 400 as const, style: "normal" as const },
];

const SAPIN = "#1F221A";
const CREME = "#F0E6CC";
const CUIVRE = "#E0AF6E";

/** Hauteur de la ligne au bord de chaque image, entre le logo (0) et le texte (1) : la sortie de l'une est l'entree de la suivante. */
const HAUTEURS = [0.4, 0.75, 0.3, 0.7, 0.35, 0.65];

const tailleTitre = (n: number, prix: boolean) => (prix ? 172 : n <= 16 ? 216 : n <= 30 ? 178 : n <= 46 ? 150 : 128);

export function imagePublication(a: { modele: Modele; contenu: Contenu; format: Format; n: number; valide: boolean }): ImageResponse {
  const { width, height } = TAILLES[a.format];
  const s = a.contenu.slides[a.n];
  const clair = serieDe(a.modele) === "acquereurs";
  const fond = clair ? CREME : SAPIN;
  const encre = clair ? SAPIN : CREME;
  // Ligne en cuivre partout ; petits textes en sapin sur fond creme.
  const accent = clair ? SAPIN : CUIVRE;
  const story = a.format === "story";
  // Story : haut et bas laisses libres, l'application y pose ses boutons.
  const haut = story ? 270 : 92;
  const bas = story ? 350 : 84;
  // Bande libre commune a toutes les images d'une publication : la ligne ne passe jamais sous le texte.
  const y = (n: number) => Math.round((story ? 480 : 270) + 170 * HAUTEURS[n % HAUTEURS.length]);
  const y0 = y(a.n);
  const y1 = y(a.n + 1);
  // Memes proportions et memes marges pour les deux logos.
  const largeurLogo = 525;
  return new ImageResponse(
    (
      <div style={{ width, height, display: "flex", flexDirection: "column", justifyContent: "space-between", background: fond, color: encre, padding: `${haut}px 92px ${bas}px`, fontFamily: "Archivo", position: "relative" }}>
        <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} style={{ position: "absolute", left: 0, top: 0 }}>
          <path d={`M-10 ${y0} C ${width * 0.34} ${y0 - 90}, ${width * 0.6} ${y1 + 90}, ${width + 10} ${y1}`} fill="none" stroke={CUIVRE} strokeWidth={5} />
        </svg>
        {/* eslint-disable-next-line @next/next/no-img-element, jsx-a11y/alt-text -- rendu next/og, pas une page */}
        <img src={clair ? LOGO_JOUR : LOGO_NUIT} width={largeurLogo} height={Math.round((largeurLogo * LOGO_CUIVRE.hauteur) / LOGO_CUIVRE.largeur)} style={{ marginLeft: -9 }} />
        <div style={{ display: "flex", flexDirection: "column" }}>
          <div style={{ display: "flex", flexWrap: "wrap", fontFamily: "Big Shoulders", fontSize: tailleTitre(s.titre.length, Boolean(s.note)), lineHeight: 1.04, letterSpacing: -1 }}>{s.titre}</div>
          {s.sous ? <div style={{ display: "flex", marginTop: 38, fontSize: 44, lineHeight: 1.3 }}>{s.sous}</div> : null}
          {s.note ? <div style={{ display: "flex", marginTop: 30, fontSize: 30, lineHeight: 1.4 }}>{s.note}</div> : null}
          <div style={{ display: "flex", marginTop: 70, fontSize: 26, color: accent }}>{a.contenu.mention}</div>
        </div>
        {!a.valide ? (
          <div style={{ position: "absolute", left: 0, top: haut + 170, width, display: "flex", justifyContent: "center", fontFamily: "Big Shoulders", fontSize: 110, color: accent, opacity: 0.75, transform: "rotate(-6deg)" }}>{a.contenu.apercu}</div>
        ) : null}
      </div>
    ),
    {
      width,
      height,
      fonts: POLICES(),
      headers: { "cache-control": "private, no-store", "x-robots-tag": "noindex" },
    },
  );
}
