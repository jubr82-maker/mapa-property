// Chantier 2A (dec. 2026) : petit lecteur XML en continu, sans dependance
// (aucun paquet ne peut etre ajoute). Suffisant pour les fichiers officiels
// des listes de sanctions (Union europeenne et Nations unies) : balises,
// attributs, texte, sections CDATA, commentaires, entites usuelles et
// numeriques. Pas de DTD ni d'entites externes (aucune lecture de fichier ni
// de reseau : pas de faille XXE possible).
// Les prefixes d'espace de noms sont retires des noms de balise.

export type Attributs = Record<string, string>;
export type Evenements = {
  ouverture?: (nom: string, attributs: Attributs, autoFermee: boolean) => void;
  fermeture?: (nom: string) => void;
  texte?: (texte: string) => void;
};

const ENTITES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };

/** Remplace les entites (&amp; &#233; &#xE9;) ; une entite inconnue reste telle quelle. */
export function decoderEntites(s: string): string {
  if (!s.includes("&")) return s;
  return s.replace(/&(#x[0-9a-fA-F]+|#\d+|[a-zA-Z]+);/g, (m, e: string) => {
    if (e[0] === "#") {
      const n = e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(n) && n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : m;
    }
    return ENTITES[e] ?? m;
  });
}

function sansPrefixe(nom: string): string {
  const i = nom.indexOf(":");
  return i >= 0 ? nom.slice(i + 1) : nom;
}

const ATTR_RE = /([^\s=/>]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;

function lireAttributs(s: string): Attributs {
  const out: Attributs = {};
  for (const m of s.matchAll(ATTR_RE)) {
    const nom = m[1];
    if (nom === "xmlns" || nom.startsWith("xmlns:")) continue;
    out[sansPrefixe(nom)] = decoderEntites(m[2] ?? m[3] ?? "");
  }
  return out;
}

export class XmlInvalide extends Error {
  constructor(raison: string) {
    super(`xml_invalide:${raison}`);
    this.name = "XmlInvalide";
  }
}

/** Parcourt le document et appelle les gestionnaires dans l'ordre. */
export function parcourirXml(xml: string, ev: Evenements): void {
  let i = 0;
  const n = xml.length;
  const pile: string[] = [];
  while (i < n) {
    const lt = xml.indexOf("<", i);
    if (lt < 0) {
      const reste = xml.slice(i);
      if (reste.trim() && ev.texte) ev.texte(decoderEntites(reste));
      break;
    }
    if (lt > i && ev.texte) {
      const t = xml.slice(i, lt);
      if (t.trim()) ev.texte(decoderEntites(t));
    }
    if (xml.startsWith("<!--", lt)) {
      const fin = xml.indexOf("-->", lt + 4);
      if (fin < 0) throw new XmlInvalide("commentaire");
      i = fin + 3;
      continue;
    }
    if (xml.startsWith("<![CDATA[", lt)) {
      const fin = xml.indexOf("]]>", lt + 9);
      if (fin < 0) throw new XmlInvalide("cdata");
      if (ev.texte) ev.texte(xml.slice(lt + 9, fin));
      i = fin + 3;
      continue;
    }
    if (xml.startsWith("<?", lt)) {
      const fin = xml.indexOf("?>", lt + 2);
      if (fin < 0) throw new XmlInvalide("declaration");
      i = fin + 2;
      continue;
    }
    if (xml.startsWith("<!", lt)) {
      // DOCTYPE : ignore, sans jamais lire d'entite declaree.
      const fin = xml.indexOf(">", lt + 2);
      if (fin < 0) throw new XmlInvalide("doctype");
      i = fin + 1;
      continue;
    }
    // Fin de balise : '>' hors guillemets.
    let j = lt + 1;
    let guillemet = "";
    while (j < n) {
      const c = xml[j];
      if (guillemet) {
        if (c === guillemet) guillemet = "";
      } else if (c === '"' || c === "'") guillemet = c;
      else if (c === ">") break;
      j++;
    }
    if (j >= n) throw new XmlInvalide("balise");
    const corps = xml.slice(lt + 1, j);
    i = j + 1;
    if (corps[0] === "/") {
      const nom = sansPrefixe(corps.slice(1).trim());
      const attendu = pile.pop();
      if (attendu !== nom) throw new XmlInvalide(`fermeture:${nom}`);
      ev.fermeture?.(nom);
      continue;
    }
    const autoFermee = corps.endsWith("/");
    const contenu = autoFermee ? corps.slice(0, -1) : corps;
    const m = /^([^\s/>]+)/.exec(contenu);
    if (!m) throw new XmlInvalide("nom");
    const nom = sansPrefixe(m[1]);
    ev.ouverture?.(nom, lireAttributs(contenu.slice(m[1].length)), autoFermee);
    if (autoFermee) ev.fermeture?.(nom);
    else pile.push(nom);
  }
  if (pile.length) throw new XmlInvalide(`non_ferme:${pile[pile.length - 1]}`);
}
