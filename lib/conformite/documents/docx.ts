// Chantier 2A (dec. 2026) : rendu Word (.docx) des questionnaires, avec la
// bibliotheque docx deja installee. Meme contenu que le PDF : logo centre en
// haut, filet cuivre, pied de page avec la marque et la ligne legale, cases a
// cocher Word (cliquables) pour les listes fermees, valeurs connues deja
// remplies.
import { readFileSync } from "node:fs";
import path from "node:path";
import {
  AlignmentType, BorderStyle, CheckBox, Document as DocxDocument, Footer, Header, ImageRun, Packer, PageNumber, Paragraph,
  ShadingType, Table, TableCell, TableRow, TextRun, WidthType, type ParagraphChild,
} from "docx";
import { LIGNE_LEGALE_DOCUMENTS, MARQUE_DOCUMENTS } from "@/lib/legal/ligne-legale";
import { CUIVRE_HEX, ENCRE_HEX, FOND_TETE_HEX, GRIS_HEX, hexDocx, LOGO_RATIO } from "@/lib/conformite/documents/theme";
import type { Bloc, Champ, Document } from "@/lib/conformite/documents/modele";
import { exigerTexteDefinitif } from "@/lib/documents/texte-provisoire";

const POLICE = "Arial";
const CUIVRE = hexDocx(CUIVRE_HEX);
const ENCRE = hexDocx(ENCRE_HEX);
const GRIS = hexDocx(GRIS_HEX);
const FOND = hexDocx(FOND_TETE_HEX);
const BORD = { style: BorderStyle.SINGLE, size: 4, color: GRIS };
const BORDS = { top: BORD, bottom: BORD, left: BORD, right: BORD };

const run = (text: string, o: { gras?: boolean; taille?: number; couleur?: string } = {}) =>
  new TextRun({ text, bold: o.gras, size: Math.round((o.taille ?? 10) * 2), color: o.couleur ?? ENCRE, font: POLICE });

function para(enfants: ParagraphChild[], o: { centre?: boolean; apres?: number; avant?: number } = {}) {
  return new Paragraph({ children: enfants, alignment: o.centre ? AlignmentType.CENTER : AlignmentType.LEFT, spacing: { after: o.apres ?? 80, before: o.avant ?? 0 } });
}

function caseWord(coche: boolean) {
  return new CheckBox({ checked: coche, checkedState: { value: "2612", font: "MS Gothic" }, uncheckedState: { value: "2610", font: "MS Gothic" } });
}

function cellule(enfants: Paragraph[], o: { largeur: number; fond?: boolean }) {
  return new TableCell({
    children: enfants,
    width: { size: o.largeur, type: WidthType.PERCENTAGE },
    borders: BORDS,
    margins: { top: 60, bottom: 60, left: 80, right: 80 },
    ...(o.fond ? { shading: { type: ShadingType.CLEAR, color: "auto", fill: FOND } } : {}),
  });
}

function tableChamps(champs: Champ[], colonnes: 1 | 2): Table {
  const rangees: TableRow[] = [];
  for (let i = 0; i < champs.length; i += colonnes) {
    const cells: TableCell[] = [];
    for (const ch of champs.slice(i, i + colonnes)) {
      const lw = colonnes === 2 ? 18 : 30;
      cells.push(cellule([para([run(ch.libelle, { taille: 8.5, couleur: GRIS })], { apres: 0 })], { largeur: lw, fond: true }));
      const valeur = (ch.valeur ?? "").split("\n");
      const vides = Math.max(0, (ch.lignes ?? 1) - valeur.length);
      cells.push(cellule([...valeur.map((v) => para([run(v, { taille: 10 })], { apres: 0 })), ...Array.from({ length: vides }, () => para([run("")], { apres: 0 }))], { largeur: (colonnes === 2 ? 50 : 100) - lw }));
    }
    if (cells.length < colonnes * 2) cells.push(cellule([para([run("")])], { largeur: 18 }), cellule([para([run("")])], { largeur: 32 }));
    rangees.push(new TableRow({ children: cells }));
  }
  return new Table({ rows: rangees, width: { size: 100, type: WidthType.PERCENTAGE } });
}

function blocs(b: Bloc): (Paragraph | Table)[] {
  switch (b.t) {
    case "titre":
      return [para([run(b.texte, { gras: true, taille: 17 })], { centre: true, apres: 40 })];
    case "sous_titre":
      return [para([run(b.texte, { taille: 10, couleur: GRIS })], { centre: true, apres: 200 })];
    case "section":
      return [para([run(b.texte, { gras: true, taille: 12, couleur: CUIVRE })], { avant: 240, apres: 100 })];
    case "paragraphe":
      return b.texte.split("\n").map((l) => para([run(l, { gras: b.gras, taille: b.petit ? 8 : 10, couleur: b.petit ? GRIS : ENCRE })]));
    case "champs":
      return [tableChamps(b.champs, b.colonnes ?? 2), para([run("")], { apres: 60 })];
    case "choix": {
      const coches = new Set(b.coches ?? []);
      const out: (Paragraph | Table)[] = [];
      if (b.question) out.push(para([run(b.question)]));
      const enfants: ParagraphChild[] = [];
      for (const o of b.options) enfants.push(caseWord(coches.has(o.code)), run(` ${o.libelle}     `));
      out.push(para(enfants, { apres: 120 }));
      if (b.precision) out.push(tableChamps([b.precision], 1), para([run("")], { apres: 60 }));
      return out;
    }
    case "tableau": {
      const total = b.colonnes.reduce((s, col) => s + col.largeur, 0);
      const pct = b.colonnes.map((col) => Math.round((col.largeur / total) * 100));
      const entete = new TableRow({ tableHeader: true, children: b.colonnes.map((col, k) => cellule([para([run(col.libelle, { gras: true, taille: 8.5 })], { apres: 0 })], { largeur: pct[k], fond: true })) });
      const lignes = b.lignes.map(
        (ligne) =>
          new TableRow({
            children: b.colonnes.map((col, k) => {
              const v = ligne[k];
              if (col.type === "case") return cellule([para([caseWord(v === "x")], { centre: true, apres: 0 })], { largeur: pct[k] });
              return cellule(String(v ?? "").split("\n").map((l) => para([run(l, { taille: 9 })], { apres: 0 })), { largeur: pct[k] });
            }),
          }),
      );
      return [new Table({ rows: [entete, ...lignes], width: { size: 100, type: WidthType.PERCENTAGE } }), para([run("")], { apres: 60 })];
    }
    case "liste":
      return b.items.map((it, i) => para([run(`${b.numerotee ? `${i + 1}.` : "-"} ${it}`)], { apres: 60 }));
    case "encadre":
      return [
        new Table({
          rows: [new TableRow({ children: [new TableCell({ children: [para([run(b.texte, { taille: 9 })], { apres: 0 })], borders: { top: { style: BorderStyle.SINGLE, size: 8, color: CUIVRE }, bottom: { style: BorderStyle.SINGLE, size: 8, color: CUIVRE }, left: { style: BorderStyle.SINGLE, size: 8, color: CUIVRE }, right: { style: BorderStyle.SINGLE, size: 8, color: CUIVRE } }, margins: { top: 100, bottom: 100, left: 120, right: 120 } })] })],
          width: { size: 100, type: WidthType.PERCENTAGE },
        }),
        para([run("")], { apres: 60 }),
      ];
  }
}

function entete(): Header {
  const enfants: Paragraph[] = [];
  try {
    const data = readFileSync(path.join(process.cwd(), "public", "logo-mapa-property.png"));
    enfants.push(new Paragraph({ alignment: AlignmentType.CENTER, children: [new ImageRun({ type: "png", data, transformation: { width: 170, height: Math.round(170 * LOGO_RATIO) } })] }));
  } catch {
    // Logo absent : en-tete sans image.
  }
  enfants.push(new Paragraph({ children: [], border: { bottom: { style: BorderStyle.SINGLE, size: 10, color: CUIVRE, space: 4 } } }));
  return new Header({ children: enfants });
}

function pied(langue: Document["langue"]): Footer {
  return new Footer({
    children: [
      new Paragraph({ children: [], border: { top: { style: BorderStyle.SINGLE, size: 8, color: CUIVRE, space: 4 } } }),
      new Paragraph({ alignment: AlignmentType.CENTER, children: [run(MARQUE_DOCUMENTS[langue], { gras: true, taille: 7.5 })] }),
      new Paragraph({ alignment: AlignmentType.CENTER, children: [run(LIGNE_LEGALE_DOCUMENTS[langue], { taille: 6.5, couleur: GRIS })] }),
      new Paragraph({ alignment: AlignmentType.RIGHT, children: [new TextRun({ children: [PageNumber.CURRENT, " / ", PageNumber.TOTAL_PAGES], size: 14, color: GRIS, font: POLICE })] }),
    ],
  });
}

export async function rendreDocx(doc: Document): Promise<Buffer> {
  exigerTexteDefinitif(doc, MARQUE_DOCUMENTS[doc.langue], LIGNE_LEGALE_DOCUMENTS[doc.langue]);
  const d = new DocxDocument({
    title: doc.titre,
    creator: "MAPA Property",
    lastModifiedBy: "MAPA Property",
    styles: { default: { document: { run: { font: POLICE, size: 20 } } } },
    sections: [
      {
        properties: { page: { size: { width: 11906, height: 16838 }, margin: { top: 1500, bottom: 1300, left: 1000, right: 1000, header: 400, footer: 300 } } },
        headers: { default: entete() },
        footers: { default: pied(doc.langue) },
        children: doc.blocs.flatMap(blocs),
      },
    ],
  });
  return Packer.toBuffer(d);
}
