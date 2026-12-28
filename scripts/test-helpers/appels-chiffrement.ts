// Appels reels aux fonctions qui chiffrent ou dechiffrent un champ sensible
// (28 dec. 2026), lus dans la structure du code et non dans le texte : une
// declaration, un import, un commentaire ou une chaine ne compte pas. Un nom
// change a l'import (« sceller as s ») est suivi. Utilise par
// scripts/test-etape0-securite.mts.
import { join } from "node:path";
import ts from "typescript";

const MODULES = new Set(["lib/security/field-crypto", "lib/security/formulaires-crypto", "lib/security/lead-crypto", "lib/conformite/chiffrement", "lib/conformite/fichiers", "lib/lead-insert"]);
const CHIFFRE = new Set(["encryptField", "sceller", "preparerContact", "scellerFormulaire", "sealLead", "insertScelle", "insertLeadWithConsent", "chiffrerFichier", "createCipheriv"]);
const DECHIFFRE = new Set(["decryptField", "ouvrir", "ouvrirFormulaire", "ouvrirFormulaires", "openLead", "openLeads", "dechiffrerFichier", "createDecipheriv"]);

export type Appels = { chiffre: number[]; dechiffre: number[]; relais: boolean };

export function appelsChiffrement(fichier: string, texte: string): Appels {
  const out: Appels = { chiffre: [], dechiffre: [], relais: false };
  if (!/field-crypto|formulaires-crypto|lead-crypto|chiffrement|fichiers|lead-insert/.test(texte) && !MODULES.has(fichier.replace(/\.ts$/, ""))) return out;
  const src = ts.createSourceFile(fichier, texte, ts.ScriptTarget.Latest, true, /\.[jt]sx$/.test(fichier) ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const deModule = (n: ts.Node | undefined): boolean => {
    if (!n || !ts.isStringLiteralLike(n)) return false;
    const base = n.text.startsWith("@/") ? n.text.slice(2) : n.text.startsWith(".") ? join(fichier, "..", n.text) : "";
    return MODULES.has(base.replace(/\.(ts|js)$/, ""));
  };
  const chezLui = MODULES.has(fichier.replace(/\.ts$/, ""));
  /** Nom employe dans ce fichier -> nom d'origine. */
  const noms = new Map<string, string>();
  let entier = false;
  const suivi = (n: string) => CHIFFRE.has(n) || DECHIFFRE.has(n);
  const importe = (n: ts.Node): void => {
    if (ts.isImportDeclaration(n) && !n.importClause?.isTypeOnly && (deModule(n.moduleSpecifier) || (chezLui && ts.isStringLiteral(n.moduleSpecifier) && n.moduleSpecifier.text === "node:crypto"))) {
      const b = n.importClause?.namedBindings;
      if (b && ts.isNamespaceImport(b)) entier = true;
      if (b && ts.isNamedImports(b)) for (const e of b.elements) noms.set(e.name.text, (e.propertyName ?? e.name).text);
    }
    if (ts.isExportDeclaration(n) && !n.isTypeOnly && deModule(n.moduleSpecifier)) out.relais = true;
    if (ts.isCallExpression(n) && deModule(n.arguments[0]) && (n.expression.kind === ts.SyntaxKind.ImportKeyword || n.expression.getText(src) === "require")) {
      entier = true;
      let p: ts.Node = n;
      while (p.parent && (ts.isAwaitExpression(p.parent) || ts.isParenthesizedExpression(p.parent) || ts.isAsExpression(p.parent))) p = p.parent;
      if (ts.isVariableDeclaration(p.parent) && ts.isObjectBindingPattern(p.parent.name)) for (const e of p.parent.name.elements) if (ts.isIdentifier(e.name)) noms.set(e.name.text, (e.propertyName ?? e.name).getText(src));
    }
    if (chezLui && ts.isFunctionDeclaration(n) && n.name && suivi(n.name.text)) noms.set(n.name.text, n.name.text);
    n.forEachChild(importe);
  };
  importe(src);
  const compte = (n: ts.Node): void => {
    if (ts.isImportDeclaration(n) || ts.isBindingElement(n)) return void (ts.isBindingElement(n) && n.initializer && compte(n.initializer));
    if (ts.isIdentifier(n)) {
      const p = n.parent;
      const declaration = ts.isFunctionDeclaration(p) && p.name === n;
      const cle = ts.isPropertyAssignment(p) && p.name === n;
      const membre = ts.isPropertyAccessExpression(p) && p.name === n;
      const nom = membre ? (entier ? n.text : "") : (noms.get(n.text) ?? "");
      if (!declaration && !cle && suivi(nom)) (CHIFFRE.has(nom) ? out.chiffre : out.dechiffre).push(src.getLineAndCharacterOfPosition(n.getStart(src)).line + 1);
    }
    n.forEachChild(compte);
  };
  compte(src);
  return out;
}
