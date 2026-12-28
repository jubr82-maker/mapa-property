// Chantier 2A (dec. 2026) : rendu PDF des documents client avec pdf-lib.
// Mise en page MAPA : A4, logo centre en haut de chaque page, filet cuivre,
// pied de page « MAPA PROPERTY, une marque de MAPA Synergy Sarl » et ligne
// legale, numero de page. Champs de formulaire a remplir sur ordinateur ou
// telephone ; cases a cocher pour les listes fermees ; valeurs connues du
// CRM deja remplies. Aucune banniere « a remplir ».
// Polices standard (Helvetica) : une lettre latine hors de leur jeu (c caron,
// l barre...) est ecrite par sa lettre de base (audit I199 : « Kovačić »
// devient « Kovacic ») ; un autre alphabet (cyrillique par exemple) reste
// « ? ». L'orthographe exacte est dans la version Word ; l'avoir aussi dans le
// PDF demande une police complete, donc une nouvelle dependance.
import { readFileSync } from "node:fs";
import path from "node:path";
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFImage, type PDFPage, type PDFForm } from "pdf-lib";
import { LIGNE_LEGALE_DOCUMENTS, MARQUE_DOCUMENTS } from "@/lib/legal/ligne-legale";
import { CUIVRE_HEX, ENCRE_HEX, FOND_TETE_HEX, GRIS_HEX, LOGO_RATIO, rgb01 } from "@/lib/conformite/documents/theme";
import { idCase, type Bloc, type Champ, type Document } from "@/lib/conformite/documents/modele";
import { exigerTexteDefinitif } from "@/lib/documents/texte-provisoire";

const A4: [number, number] = [595.28, 841.89];
const MARGE = 50;
const LARGEUR = A4[0] - 2 * MARGE;
const HAUT_CONTENU = A4[1] - 92;
const BAS_CONTENU = 70;

const c = (hex: string) => rgb(...rgb01(hex));
const CUIVRE = c(CUIVRE_HEX);
const ENCRE = c(ENCRE_HEX);
const GRIS = c(GRIS_HEX);
const FOND = c(FOND_TETE_HEX);

/** Lettres latines sans accent separable, avec leur lettre de base usuelle. */
const SANS_DECOMPOSITION: Record<string, string> = { ł: "l", Ł: "L", đ: "d", Đ: "D", ı: "i", ħ: "h", Ħ: "H", ŧ: "t", Ŧ: "T", ə: "e", Ə: "E", ẞ: "SS" };

let logoCache:Uint8Array | null | undefined;
function logo(): Uint8Array | null {
  if (logoCache !== undefined) return logoCache;
  try {
    logoCache = readFileSync(path.join(process.cwd(), "public", "logo-mapa-property.png"));
  } catch {
    logoCache = null;
  }
  return logoCache;
}

class Rendu {
  page!: PDFPage;
  y = 0;
  pages: PDFPage[] = [];
  private jeu: Set<number>;
  constructor(
    readonly pdf: PDFDocument,
    readonly form: PDFForm,
    readonly f: PDFFont,
    readonly fb: PDFFont,
    readonly img: PDFImage | null,
    readonly doc: Document,
  ) {
    this.jeu = new Set(f.getCharacterSet());
    this.nouvellePage();
  }

  /** Texte compatible avec la police standard. */
  sur(s: string): string {
    let out = "";
    for (const ch of String(s ?? "").normalize("NFC").replace(/[\u00a0\u202f\u2007]/g, " ").replace(/[\u2010\u2011]/g, "-")) {
      const cp = ch.codePointAt(0)!;
      out += cp === 10 || this.jeu.has(cp) ? ch : this.lettreDeBase(ch);
    }
    return out;
  }

  /** « č » donne « c », « ł » donne « l » ; sans lettre de base connue : « ? ». */
  private lettreDeBase(ch: string): string {
    const base = SANS_DECOMPOSITION[ch] ?? ch.normalize("NFD").replace(/\p{M}/gu, "");
    return base && [...base].every((b) => this.jeu.has(b.codePointAt(0)!)) ? base : "?";
  }

  nouvellePage() {
    this.page = this.pdf.addPage(A4);
    this.pages.push(this.page);
    const [w, h] = A4;
    if (this.img) {
      const lw = 150;
      const lh = lw * LOGO_RATIO;
      this.page.drawImage(this.img, { x: (w - lw) / 2, y: h - 30 - lh, width: lw, height: lh });
    }
    this.page.drawLine({ start: { x: MARGE, y: h - 78 }, end: { x: w - MARGE, y: h - 78 }, thickness: 1.2, color: CUIVRE });
    if (this.doc.interne) {
      const t = this.sur(this.doc.langue === "fr" ? "DOCUMENT INTERNE CONFIDENTIEL" : "INTERNAL CONFIDENTIAL DOCUMENT");
      this.page.drawText(t, { x: w - MARGE - this.fb.widthOfTextAtSize(t, 7), y: h - 74, size: 7, font: this.fb, color: CUIVRE });
    }
    this.y = HAUT_CONTENU;
  }

  place(hauteur: number) {
    if (this.y - hauteur < BAS_CONTENU) this.nouvellePage();
  }

  lignes(texte: string, taille: number, largeur: number, police: PDFFont): string[] {
    const out: string[] = [];
    for (const para of this.sur(texte).split("\n")) {
      let ligne = "";
      for (const mot of para.split(/\s+/).filter(Boolean)) {
        const essai = ligne ? `${ligne} ${mot}` : mot;
        if (police.widthOfTextAtSize(essai, taille) <= largeur || !ligne) ligne = essai;
        else {
          out.push(ligne);
          ligne = mot;
        }
      }
      out.push(ligne);
    }
    return out;
  }

  texte(texte: string, o: { taille?: number; gras?: boolean; couleur?: ReturnType<typeof rgb>; x?: number; largeur?: number; centre?: boolean; interligne?: number; apres?: number } = {}) {
    const taille = o.taille ?? 9.5;
    const police = o.gras ? this.fb : this.f;
    const x = o.x ?? MARGE;
    const largeur = o.largeur ?? LARGEUR;
    const pas = taille * (o.interligne ?? 1.3);
    for (const l of this.lignes(texte, taille, largeur, police)) {
      this.place(pas);
      const dx = o.centre ? (largeur - police.widthOfTextAtSize(l, taille)) / 2 : 0;
      this.page.drawText(l, { x: x + dx, y: this.y - taille, size: taille, font: police, color: o.couleur ?? ENCRE });
      this.y -= pas;
    }
    this.y -= o.apres ?? 0;
  }

  champTexte(nom: string, valeur: string | null | undefined, x: number, y: number, w: number, h: number, multiligne = false) {
    const t = this.form.createTextField(nom);
    if (multiligne) t.enableMultiline();
    if (valeur) t.setText(this.sur(valeur));
    t.addToPage(this.page, { x, y, width: w, height: h, font: this.f, borderColor: GRIS, borderWidth: 0.5, backgroundColor: rgb(1, 1, 1), textColor: ENCRE });
    t.setFontSize(multiligne ? 8.5 : 9);
  }

  caseACocher(nom: string, coche: boolean, x: number, y: number, cote = 9) {
    const cb = this.form.createCheckBox(nom);
    cb.addToPage(this.page, { x, y, width: cote, height: cote, borderColor: ENCRE, borderWidth: 0.6, backgroundColor: rgb(1, 1, 1), textColor: ENCRE });
    if (coche) cb.check();
  }

  champs(liste: Champ[], colonnes: 1 | 2) {
    const ecart = 14;
    const w = colonnes === 2 ? (LARGEUR - ecart) / 2 : LARGEUR;
    for (let i = 0; i < liste.length; i += colonnes) {
      const rangee = liste.slice(i, i + colonnes);
      const hChamp = Math.max(...rangee.map((ch) => (ch.lignes ?? 1) * 13 + 5));
      const hLib = Math.max(...rangee.map((ch) => this.lignes(ch.libelle, 7.5, w, this.f).length)) * 9.5;
      this.place(hLib + hChamp + 6);
      rangee.forEach((ch, k) => {
        const x = MARGE + k * (w + ecart);
        let yy = this.y;
        for (const l of this.lignes(ch.libelle, 7.5, w, this.f)) {
          this.page.drawText(l, { x, y: yy - 7.5, size: 7.5, font: this.f, color: GRIS });
          yy -= 9.5;
        }
        this.champTexte(ch.id, ch.valeur, x, this.y - hLib - hChamp, w, hChamp, (ch.lignes ?? 1) > 1);
      });
      this.y -= hLib + hChamp + 6;
    }
    this.y -= 4;
  }

  choix(b: Extract<Bloc, { t: "choix" }>) {
    if (b.question) this.texte(b.question, { taille: 9.5, apres: 2 });
    const coches = new Set(b.coches ?? []);
    let x = MARGE;
    this.place(14);
    for (const o of b.options) {
      const lib = this.sur(o.libelle);
      const w = 13 + this.f.widthOfTextAtSize(lib, 9);
      if (x + w > MARGE + LARGEUR && x > MARGE) {
        this.y -= 14;
        this.place(14);
        x = MARGE;
      }
      this.caseACocher(idCase(b.id, o.code), coches.has(o.code), x, this.y - 10);
      this.page.drawText(lib, { x: x + 13, y: this.y - 9, size: 9, font: this.f, color: ENCRE });
      x += w + 14;
    }
    this.y -= 18;
    if (b.precision) this.champs([b.precision], 1);
  }

  tableau(b: Extract<Bloc, { t: "tableau" }>) {
    const total = b.colonnes.reduce((s, col) => s + col.largeur, 0);
    const largeurs = b.colonnes.map((col) => (col.largeur / total) * LARGEUR);
    const entete = () => {
      const h = Math.max(...b.colonnes.map((col, k) => this.lignes(col.libelle, 7.5, largeurs[k] - 6, this.fb).length)) * 9 + 6;
      this.place(h + 22);
      let x = MARGE;
      b.colonnes.forEach((col, k) => {
        this.page.drawRectangle({ x, y: this.y - h, width: largeurs[k], height: h, color: FOND, borderColor: GRIS, borderWidth: 0.4 });
        let yy = this.y - 3;
        for (const l of this.lignes(col.libelle, 7.5, largeurs[k] - 6, this.fb)) {
          this.page.drawText(l, { x: x + 3, y: yy - 7.5, size: 7.5, font: this.fb, color: ENCRE });
          yy -= 9;
        }
        x += largeurs[k];
      });
      this.y -= h;
    };
    entete();
    b.lignes.forEach((ligne, r) => {
      const hTexte = Math.max(1, ...b.colonnes.map((col, k) => (col.type === "fixe" ? this.lignes(String(ligne[k] ?? ""), 8, largeurs[k] - 6, this.f).length : 1)));
      const h = Math.max(20, hTexte * 10 + 8);
      if (this.y - h < BAS_CONTENU) {
        this.nouvellePage();
        entete();
      }
      let x = MARGE;
      b.colonnes.forEach((col, k) => {
        this.page.drawRectangle({ x, y: this.y - h, width: largeurs[k], height: h, borderColor: GRIS, borderWidth: 0.4 });
        const v = ligne[k];
        if (col.type === "fixe") {
          let yy = this.y - 4;
          for (const l of this.lignes(String(v ?? ""), 8, largeurs[k] - 6, this.f)) {
            this.page.drawText(l, { x: x + 3, y: yy - 8, size: 8, font: this.f, color: ENCRE });
            yy -= 10;
          }
        } else if (col.type === "case") {
          this.caseACocher(`${b.id}_${r}_${k}`, v === "x", x + largeurs[k] / 2 - 4.5, this.y - h / 2 - 4.5);
        } else {
          this.champTexte(`${b.id}_${r}_${k}`, v, x + 2, this.y - h + 2, largeurs[k] - 4, h - 4, h > 24);
        }
        x += largeurs[k];
      });
      this.y -= h;
    });
    this.y -= 10;
  }

  bloc(b: Bloc) {
    switch (b.t) {
      case "titre":
        this.texte(b.texte, { taille: 17, gras: true, centre: true, apres: 2 });
        break;
      case "sous_titre":
        this.texte(b.texte, { taille: 10, centre: true, couleur: GRIS, apres: 8 });
        break;
      case "section":
        this.place(40);
        this.y -= 6;
        this.texte(b.texte, { taille: 11.5, gras: true, couleur: CUIVRE, apres: 3 });
        break;
      case "paragraphe":
        this.texte(b.texte, { taille: b.petit ? 8 : 9.5, gras: b.gras, couleur: b.petit ? GRIS : ENCRE, apres: 5 });
        break;
      case "champs":
        this.champs(b.champs, b.colonnes ?? 2);
        break;
      case "choix":
        this.choix(b);
        break;
      case "tableau":
        this.tableau(b);
        break;
      case "liste":
        b.items.forEach((it, i) => {
          const puce = b.numerotee ? `${i + 1}.` : "-";
          this.place(13);
          this.page.drawText(puce, { x: MARGE + 4, y: this.y - 9.5, size: 9.5, font: this.f, color: ENCRE });
          this.texte(it, { x: MARGE + 20, largeur: LARGEUR - 20, apres: 2 });
        });
        this.y -= 4;
        break;
      case "encadre": {
        const l = this.lignes(b.texte, 8.5, LARGEUR - 16, this.f);
        const h = l.length * 11 + 12;
        this.place(h + 6);
        this.page.drawRectangle({ x: MARGE, y: this.y - h, width: LARGEUR, height: h, borderColor: CUIVRE, borderWidth: 0.8 });
        let yy = this.y - 8;
        for (const s of l) {
          this.page.drawText(s, { x: MARGE + 8, y: yy - 8.5, size: 8.5, font: this.f, color: ENCRE });
          yy -= 11;
        }
        this.y -= h + 10;
        break;
      }
    }
  }

  pieds() {
    const n = this.pages.length;
    const marque = this.sur(MARQUE_DOCUMENTS[this.doc.langue]);
    const legale = this.sur(LIGNE_LEGALE_DOCUMENTS[this.doc.langue]);
    this.pages.forEach((p, i) => {
      const [w] = A4;
      p.drawLine({ start: { x: MARGE, y: 54 }, end: { x: w - MARGE, y: 54 }, thickness: 0.8, color: CUIVRE });
      p.drawText(marque, { x: (w - this.fb.widthOfTextAtSize(marque, 7.5)) / 2, y: 41, size: 7.5, font: this.fb, color: ENCRE });
      const tl = Math.min(6.5, (6.5 * (LARGEUR - 40)) / this.f.widthOfTextAtSize(legale, 6.5));
      p.drawText(legale, { x: (w - this.f.widthOfTextAtSize(legale, tl)) / 2, y: 31, size: tl, font: this.f, color: GRIS });
      const num = `${i + 1}/${n}`;
      p.drawText(num, { x: w - MARGE - this.f.widthOfTextAtSize(num, 7), y: 41, size: 7, font: this.f, color: GRIS });
    });
  }
}

/** Proprietes du fichier : titre, langue, auteur neutre (la marque). */
export async function rendrePdf(doc: Document, opts: { date?: Date } = {}): Promise<Uint8Array> {
  exigerTexteDefinitif(doc, MARQUE_DOCUMENTS[doc.langue], LIGNE_LEGALE_DOCUMENTS[doc.langue]);
  const pdf = await PDFDocument.create();
  const f = await pdf.embedFont(StandardFonts.Helvetica);
  const fb = await pdf.embedFont(StandardFonts.HelveticaBold);
  const brut = logo();
  let img: PDFImage | null = null;
  if (brut) {
    try {
      img = await pdf.embedPng(brut);
    } catch {
      img = null;
    }
  }
  const form = pdf.getForm();
  const r = new Rendu(pdf, form, f, fb, img, doc);
  for (const b of doc.blocs) r.bloc(b);
  r.pieds();
  form.updateFieldAppearances(f);
  const date = opts.date ?? new Date();
  pdf.setTitle(r.sur(doc.titre), { showInWindowTitleBar: true });
  pdf.setAuthor("MAPA Property");
  pdf.setCreator("MAPA Property");
  pdf.setProducer("MAPA Property");
  pdf.setLanguage(doc.langue);
  pdf.setCreationDate(date);
  pdf.setModificationDate(date);
  return pdf.save();
}
