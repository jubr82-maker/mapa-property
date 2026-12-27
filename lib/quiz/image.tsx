// Images d'un quiz (D2, 27 dec. 2026) : story, story de fin, carrousel et
// scenes du Reel. Generees par next/og, sans IA et sans paquet ajoute.
// Serveur seulement. Palette stricte ecrite ici, next/og ne lit pas les
// variables CSS : sapin, creme, cuivre, blanc chaud. Contrastes : creme sur
// sapin 12,98 ; cuivre sur sapin 8,09 ; sapin sur cuivre 8,09.
import { createElement } from "react";
import { ImageResponse } from "next/og";
import { LETTRES, taillePiece, textesQuiz, type LangueQuiz, type Piece, type Quiz } from "@/lib/quiz/quiz";
import { LOGO_JOUR, LOGO_NUIT, POLICES } from "@/lib/reseaux/image";

const SAPIN = "#1F221A";
const CREME = "#F0E6CC";
const CUIVRE = "#E0AF6E";
const BLANC = "#FAF5E9";

/** Taille du titre selon sa longueur : le texte le plus long permis tient en entier. */
const taille = (n: number, grand: number) => Math.round(grand * (n <= 40 ? 1 : n <= 70 ? 0.84 : n <= 100 ? 0.72 : 0.64));

/** Le mot le plus long tient dans la largeur utile (912 px, au plus 0,43 par lettre) : jamais coupe. */
const plafond = (texte: string) => Math.floor(912 / (0.43 * Math.max(...texte.split(/\s+/).map((m) => m.length), 1)));

function Titre({ texte, grand }: { texte: string; grand: number }) {
  return <div style={{ display: "flex", flexWrap: "wrap", fontFamily: "Big Shoulders", fontSize: Math.min(taille(texte.length, grand), plafond(texte)), lineHeight: 1.06 }}>{texte}</div>;
}

/** Reponse dessinee comme un bouton ; `bonne` : fond cuivre et coche. */
function Bouton({ lettre, texte, bonne = false, clair = false }: { lettre: string; texte: string; bonne?: boolean; clair?: boolean }) {
  const encre = bonne || clair ? SAPIN : CREME;
  return (
    <div style={{ display: "flex", alignItems: "center", width: "100%", minHeight: 128, marginTop: 26, padding: "22px 40px", borderRadius: 64, border: `4px solid ${bonne ? CUIVRE : encre}`, background: bonne ? CUIVRE : "transparent", color: encre, fontSize: texte.length > 28 ? 42 : 50 }}>
      <div style={{ display: "flex", width: 76, flexShrink: 0, fontFamily: "Big Shoulders", fontSize: 58 }}>{lettre}</div>
      <div style={{ display: "flex", flexWrap: "wrap", flex: 1, lineHeight: 1.15 }}>{texte}</div>
      {bonne ? (
        <svg width={56} height={56} viewBox="0 0 24 24" style={{ flexShrink: 0 }}>
          <path d="M4 12.5l5.2 5.2L20 7" fill="none" stroke={SAPIN} strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      ) : null}
    </div>
  );
}

const Cta = ({ texte }: { texte: string }) => (
  <div style={{ display: "flex", alignSelf: "flex-start", padding: "26px 46px", borderRadius: 64, background: CUIVRE, color: SAPIN, fontSize: 46 }}>{texte}</div>
);

function corps(q: Quiz, l: LangueQuiz, piece: Piece) {
  const t = textesQuiz(l);
  const c = q.contenu[l];
  const haut = piece.startsWith("c") ? 104 : 124;
  const boutons = (bonne: boolean) => c.reponses.map((r, i) => <Bouton key={i} lettre={LETTRES[i]} texte={r} bonne={bonne && i === q.bonne} />);
  // Enfants poses un a un : next/og met un fragment (<>) sur une seule ligne.
  const colonne = (...enfants: React.ReactNode[]) => createElement("div", { style: { display: "flex", flexDirection: "column", width: "100%" } }, ...enfants);
  // Emplacement du sticker : espace vide, borde d'un filet, que le sticker recouvre.
  const sticker = (height: number) => <div style={{ display: "flex", width: "100%", height, marginTop: 44, border: `3px dashed ${CUIVRE}`, borderRadius: 32 }} />;
  const question = (grand: number) => [<Titre key="q" texte={c.question} grand={grand} />, <div key="r" style={{ display: "flex", flexDirection: "column", width: "100%", marginTop: 20 }}>{boutons(false)}</div>];
  // Quatre reponses et une longue question : cadre du sticker un peu moins haut.
  if (piece === "story") return colonne(...question(110), sticker(c.reponses.length > 3 ? 220 : 300));
  if (piece === "fin") return colonne(<Titre texte={t.estimer} grand={190} />, <div style={{ display: "flex", marginTop: 44, fontSize: 46, lineHeight: 1.35 }}>{t.fin_story}</div>, sticker(240));
  if (piece === "c1" || piece === "r1") return colonne(...question(haut));
  if (piece === "r2" || piece === "r3" || piece === "r4") {
    return (
      <div style={{ display: "flex", flexDirection: "column", alignItems: "center", width: "100%" }}>
        <div style={{ display: "flex", fontFamily: "Big Shoulders", fontSize: 620, lineHeight: 1, color: CUIVRE }}>{{ r2: "3", r3: "2", r4: "1" }[piece]}</div>
        <div style={{ display: "flex", marginTop: 30, fontFamily: "Big Shoulders", fontSize: 96 }}>{t.vote}</div>
      </div>
    );
  }
  if (piece === "c2" || piece === "r5") {
    return colonne(
      <div style={{ display: "flex", fontFamily: "Big Shoulders", fontSize: 76, color: CUIVRE }}>{t.la_reponse}</div>,
      <Bouton lettre={LETTRES[q.bonne]} texte={c.reponses[q.bonne]} bonne />,
      <div style={{ display: "flex", flexWrap: "wrap", marginTop: 48, fontSize: c.explication.length > 200 ? 44 : 50, lineHeight: 1.35 }}>{c.explication}</div>,
      q.source ? <div style={{ display: "flex", flexWrap: "wrap", marginTop: 36, fontSize: 30, lineHeight: 1.35 }}>{t.source.replace("{source}", q.source)}</div> : null,
    );
  }
  if (piece === "c3") return colonne(<Titre texte={t.fin_carrousel} grand={118} />, <div style={{ display: "flex", marginTop: 56 }}><Cta texte={t.lien_bio} /></div>);
  return colonne(<Titre texte={t.commentez} grand={210} />, <div style={{ display: "flex", marginTop: 40, fontSize: 52, lineHeight: 1.35 }}>{t.commentez_suite}</div>);
}

export function imageQuiz(q: Quiz, l: LangueQuiz, piece: Piece): ImageResponse {
  const { width, height } = taillePiece(piece);
  const story = height === 1920;
  const clair = piece === "c3" || piece === "fin" || piece === "r6";
  const marque = q.exemple ? textesQuiz(l).exemple : q.statut === "brouillon" ? textesQuiz(l).a_valider : null;
  return new ImageResponse(
    (
      <div style={{ width, height, display: "flex", flexDirection: "column", justifyContent: "space-between", background: clair ? CREME : SAPIN, color: clair ? SAPIN : CREME, padding: story ? "250px 84px 330px" : "80px 84px 72px", fontFamily: "Archivo" }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", width: "100%" }}>
          {/* eslint-disable-next-line @next/next/no-img-element, jsx-a11y/alt-text -- rendu next/og, pas une page */}
          <img src={clair ? LOGO_JOUR : LOGO_NUIT} width={330} height={clair ? 69 : 76} />
          {marque ? <div style={{ display: "flex", padding: "12px 26px", borderRadius: 40, background: BLANC, color: SAPIN, fontSize: 28 }}>{marque}</div> : <div style={{ display: "flex", fontSize: 30 }}>{textesQuiz(l).eyebrow}</div>}
        </div>
        {corps(q, l, piece)}
        <div style={{ display: "flex", fontSize: 30 }}>mapaproperty.lu</div>
      </div>
    ),
    { width, height, fonts: POLICES(), headers: { "cache-control": "private, no-store", "x-robots-tag": "noindex" } },
  );
}
