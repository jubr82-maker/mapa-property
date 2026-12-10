// Confort visuel (dec. 2026) : regles de detection executees DANS la page
// (navigateur invisible). Une seule fonction, sans dependance, injectee par
// controler.mjs avec page.evaluate. Elle rend la liste des problemes vus a
// la largeur courante.
//
// Problemes signales :
//  - depasse     : un element deborde de son cadre alors qu'aucun cadre de
//                  defilement voulu (overflow auto ou scroll) ne le contient ;
//  - coupe       : texte cache par ellipsis, line-clamp ou overflow hidden ;
//  - nombre      : montant, prix au m2, surface, pourcentage ou date sur
//                  plus d'une ligne (l'unite se retrouve seule) ;
//  - titre       : titre de colonne (th) sur plus d'une ligne ;
//  - mot coupe   : nom compose (Mondorf-les-Bains) coupe entre deux lignes ;
//  - page large  : la page entiere defile en largeur.
//
// Une zone peut etre exclue volontairement avec l'attribut
// data-controle-visuel="ignorer" (par exemple un apercu de document).
export function detecterProblemes() {
  const problemes = [];
  const vus = new Set();
  const ignorer = (el) => !!el.closest('[data-controle-visuel="ignorer"], script, style, noscript, template, svg, [aria-hidden="true"], .sr-only');
  const visible = (el) => {
    const s = getComputedStyle(el);
    if (s.display === "none" || s.visibility === "hidden" || Number(s.opacity) === 0) return false;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  };
  // Element masque pour les seuls lecteurs d'ecran (clip 1px) : pas un probleme.
  const masqueAccessible = (el) => {
    const s = getComputedStyle(el);
    const r = el.getBoundingClientRect();
    return (r.width <= 1 || r.height <= 1) && (s.position === "absolute" || s.position === "fixed");
  };
  const chemin = (el) => {
    const parts = [];
    let e = el;
    while (e && e.nodeType === 1 && parts.length < 4) {
      let p = e.tagName.toLowerCase();
      if (e.id) p += `#${e.id}`;
      else if (typeof e.className === "string" && e.className.trim()) p += `.${e.className.trim().split(/\s+/).slice(0, 2).join(".")}`;
      parts.unshift(p);
      e = e.parentElement;
    }
    return parts.join(" > ");
  };
  const texte = (el) => (el.innerText || el.textContent || "").replace(/\s+/g, " ").trim().slice(0, 80);
  const ajouter = (type, el, detail) => {
    const cle = `${type}|${chemin(el)}|${texte(el)}`;
    if (vus.has(cle)) return;
    vus.add(cle);
    problemes.push({ type, element: chemin(el), texte: texte(el), detail });
  };
  // Un ancetre qui defile volontairement absorbe le debordement.
  const dansDefilement = (el) => {
    for (let e = el.parentElement; e && e !== document.body; e = e.parentElement) {
      const s = getComputedStyle(e);
      if (/(auto|scroll)/.test(s.overflowX)) return true;
    }
    return false;
  };
  // Lignes occupees par un bout de texte (Range sur les noeuds texte).
  const lignes = (noeud) => {
    const r = document.createRange();
    r.selectNodeContents(noeud);
    const tops = new Set();
    for (const rect of r.getClientRects()) if (rect.width > 0.5 && rect.height > 0.5) tops.add(Math.round(rect.top / 4));
    return tops.size;
  };
  const lignesSousChaine = (noeudTexte, debut, fin) => {
    const r = document.createRange();
    r.setStart(noeudTexte, debut);
    r.setEnd(noeudTexte, fin);
    const tops = new Set();
    for (const rect of r.getClientRects()) if (rect.width > 0.5 && rect.height > 0.5) tops.add(Math.round(rect.top / 4));
    return tops.size;
  };

  // 0. Page entiere plus large que l'ecran.
  const largeurPage = document.documentElement.scrollWidth;
  if (largeurPage > window.innerWidth + 1) problemes.push({ type: "page large", element: "html", texte: "", detail: `${largeurPage}px pour ${window.innerWidth}px` });

  const tous = Array.from(document.body.querySelectorAll("*"));
  for (const el of tous) {
    if (ignorer(el) || !visible(el) || masqueAccessible(el)) continue;
    const s = getComputedStyle(el);

    // 1. Texte coupe : ellipsis, line-clamp, overflow cache avec contenu plus grand.
    const aDuTexte = Array.from(el.childNodes).some((n) => n.nodeType === 3 && n.textContent.trim());
    const plusLarge = el.scrollWidth > el.clientWidth + 1;
    const plusHaut = el.scrollHeight > el.clientHeight + 1;
    if (aDuTexte && s.textOverflow === "ellipsis" && plusLarge) ajouter("coupe", el, "ellipsis");
    else if (aDuTexte && s.webkitLineClamp && s.webkitLineClamp !== "none" && plusHaut) ajouter("coupe", el, `line-clamp ${s.webkitLineClamp}`);
    else if (aDuTexte && /(hidden|clip)/.test(s.overflowX) && plusLarge) ajouter("coupe", el, `overflow ${s.overflowX}`);
    else if (aDuTexte && /(hidden|clip)/.test(s.overflowY) && plusHaut && s.height !== "auto") ajouter("coupe", el, `overflow vertical ${s.overflowY}`);

    // 2. Depasse son cadre (hors cadre de defilement voulu).
    if (plusLarge && !/(auto|scroll|hidden|clip)/.test(s.overflowX) && !dansDefilement(el) && el !== document.body && el !== document.documentElement) {
      const enfantTropLarge = Array.from(el.children).some((c) => c.getBoundingClientRect().right > el.getBoundingClientRect().right + 1);
      if (enfantTropLarge || aDuTexte) ajouter("depasse", el, `${el.scrollWidth}px dans ${el.clientWidth}px`);
    }

    // 3. Titre de colonne sur plus d'une ligne.
    if (el.tagName === "TH") {
      const n = lignes(el);
      if (n > 1) ajouter("titre", el, `${n} lignes`);
    }
  }

  // 4. Nombres, unites et dates sur plusieurs lignes ; noms composes coupes.
  const NOMBRE = /(?:[-+]?\d[\d\s  .,']*\d|\d)\s*(?:€|EUR|m²|m2|%|k€|M€|ha|are?s?)(?![\w])|€\s?\d[\d\s  .,']*\d/g;
  const DATE = /\b\d{1,2}(?:\s| )(?:janv|févr|mars|avr|mai|juin|juil|août|sept|oct|nov|déc|jan|feb|mar|apr|may|jun|jul|aug|sep|okt|dez|märz)\p{L}*\.?(?:\s| )\d{4}\b|\b\d{2}\/\d{2}\/\d{4}\b/giu;
  // Mois en toutes lettres aussi (« 28 février 2027 ») : \p{L}* apres
  // l'abreviation (drapeau u). Noms propres composes (communes, rues) :
  // commencent par une majuscule.
  const COMPOSE = /\p{Lu}\p{L}*(?:-\p{L}+){1,4}/gu;
  const marcheur = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n = marcheur.nextNode(); n; n = marcheur.nextNode()) {
    const parent = n.parentElement;
    if (!parent || ignorer(parent) || !visible(parent) || masqueAccessible(parent)) continue;
    const t = n.textContent;
    if (!t || !t.trim()) continue;
    for (const re of [NOMBRE, DATE]) {
      re.lastIndex = 0;
      for (let m = re.exec(t); m; m = re.exec(t)) {
        const debut = m.index + (m[0].length - m[0].trimStart().length);
        const fin = m.index + m[0].trimEnd().length;
        if (fin > debut && lignesSousChaine(n, debut, fin) > 1) ajouter("nombre", parent, `« ${m[0].trim()} » sur plusieurs lignes`);
      }
    }
    COMPOSE.lastIndex = 0;
    for (let m = COMPOSE.exec(t); m; m = COMPOSE.exec(t)) {
      if (lignesSousChaine(n, m.index, m.index + m[0].length) > 1) ajouter("mot coupe", parent, `« ${m[0]} » coupe`);
    }
  }
  return problemes;
}
