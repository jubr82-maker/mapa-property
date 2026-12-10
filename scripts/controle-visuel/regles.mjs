// Confort visuel (dec. 2026) : regles de detection executees DANS la page
// (navigateur invisible). Une seule fonction, sans dependance, injectee par
// controler.mjs avec page.evaluate. Elle rend la liste des problemes vus a
// la largeur courante.
//
// Problemes signales :
//  - depasse     : un element deborde de son cadre alors qu'aucun cadre de
//                  defilement voulu (marque, voir CADRE_VOULU) ne le contient ;
//  - coupe       : texte cache par ellipsis, line-clamp ou overflow hidden ;
//  - nombre      : montant, prix au m2, surface, pourcentage ou date sur
//                  plus d'une ligne (l'unite se retrouve seule) ;
//  - titre       : titre de colonne (th) sur plus d'une ligne ;
//  - mot coupe   : nom compose (Mondorf-les-Bains) coupe entre deux lignes ;
//  - page large  : la page entiere defile en largeur ;
//  - menu        : menu du haut incomplet ou logo decentre (voir plus bas).
//
// Une zone peut etre exclue volontairement avec l'attribut
// data-controle-visuel="ignorer" (par exemple un apercu de document).
//
// Finitions (dec. 2026) :
//  - un element cache (lui-meme OU un parent en display:none,
//    visibility:hidden ou opacity 0, comme les sous-menus du haut avant le
//    survol) n'est jamais controle, et un enfant cache ne compte pas dans
//    le debordement de son parent ;
//  - data-defilement="voulu" marque un cadre qui defile ou coupe EXPRES en
//    largeur (carrousels, bande des coups de coeur). Seul est excuse le
//    debordement fait d'elements entiers (cartes) qui tiennent chacun dans
//    le cadre (lancement, dec. 2026) : texte qui sort de sa boite, element
//    en ligne trop large, textes coupes en hauteur, ellipsis, nombres et
//    noms coupes restent signales. data-defilement="decor" (ruban d'etat
//    d'une photo) : seul le decor depasse, chaque lettre doit rester dans
//    le cadre. Chaque usage est justifie par un commentaire dans le code.
//
// Lancement (10 dec. 2026) :
//  - mot coupe : un mot compose plus large que son cadre (long mot allemand
//    venu de la base, sur un telephone) peut se couper, mais seulement a un
//    trait d'union existant. La coupure n'est excusee que si la largeur du
//    mot entier depasse vraiment la largeur utile de son cadre ET que
//    chaque ligne coupee finit par un trait d'union
//    (coupureMotComposeExcusee, testee dans scripts/test-regles-controle.mts) ;
//  - menu : en tete du site (data-entete-site), menu complet visible a
//    partir de 1366 px et logo centre a 2 px pres.

/**
 * Coupure d'un mot compose permise ? lignes : morceaux du mot ligne par
 * ligne ; largeurMot : largeur du mot entier (somme des morceaux) ;
 * largeurCadre : largeur utile du cadre (bloc parent, sans les marges
 * interieures). Excusee seulement si le mot ne tient pas sur une ligne et
 * que chaque coupure suit un trait d'union deja present dans le mot.
 */
export function coupureMotComposeExcusee(lignes, largeurMot, largeurCadre) {
  // Appelee seulement apres une coupure vue : si le regroupement par lettre
  // ne trouve qu'une ligne, on ne sait pas l'expliquer, donc on signale.
  if (lignes.length < 2) return false;
  if (!(largeurMot > largeurCadre)) return false;
  return lignes.every((l) => l.length > 0) && lignes.slice(0, -1).every((l) => l.endsWith("-"));
}

// excuse : coupureMotComposeExcusee, passee par controler.mjs (la fonction
// est envoyee seule dans la page, sans le reste du module).
export function detecterProblemes(excuse) {
  const problemes = [];
  const vus = new Set();
  const ignorer = (el) => !!el.closest('[data-controle-visuel="ignorer"], script, style, noscript, template, svg, [aria-hidden="true"], .sr-only');
  // Cache par lui-meme ou par un parent. opacity ne s'herite pas dans le
  // style calcule : il faut remonter les parents (memorise par element).
  const memoCache = new Map();
  const cache = (el) => {
    if (!el || el === document.documentElement) return false;
    if (memoCache.has(el)) return memoCache.get(el);
    const s = getComputedStyle(el);
    const r = s.display === "none" || s.visibility === "hidden" || Number(s.opacity) === 0 || cache(el.parentElement);
    memoCache.set(el, r);
    return r;
  };
  const visible = (el) => {
    if (cache(el)) return false;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  };
  const VOULU = '[data-defilement="voulu"]';
  const DECOR = '[data-defilement="decor"]';
  const MARQUE = `${VOULU}, ${DECOR}`;
  // Element masque pour les seuls lecteurs d'ecran (clip 1px) : pas un probleme.
  const masqueAccessible = (el) => {
    const s = getComputedStyle(el);
    const r = el.getBoundingClientRect();
    return (r.width <= 1 || r.height <= 1) && (s.position === "absolute" || s.position === "fixed");
  };
  // Derniers defauts (11 dec. 2026) : tout le contenu d'un element masque
  // pour les lecteurs d'ecran l'est aussi (h1 de l'admin sur telephone,
  // admin-mobile.css). Avant, un mot de ce titre etait signale « 142px dans
  // 1px ».
  const memoMasque = new Map();
  const dansMasqueAccessible = (el) => {
    if (!el || el === document.body || el === document.documentElement) return false;
    if (memoMasque.has(el)) return memoMasque.get(el);
    const r = masqueAccessible(el) || dansMasqueAccessible(el.parentElement);
    memoMasque.set(el, r);
    return r;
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
  // Un ancetre qui defile VOLONTAIREMENT en largeur absorbe le debordement.
  // Le style calcule ne suffit pas : un panneau qui defile seulement en
  // hauteur (overflow-y auto) a aussi overflow-x « auto » une fois calcule.
  // Seuls comptent les cadres marques : modele de tableau (k-tab-cadre),
  // k-scroll, classes Tailwind overflow-x-auto / overflow-x-scroll /
  // overflow-auto ; et, quel que soit son overflow, un cadre marque
  // data-defilement="voulu" (voir l'en-tete).
  const CADRE_VOULU = ".k-tab-cadre, .k-scroll, .overflow-x-auto, .overflow-x-scroll, .overflow-auto, .overflow-scroll";
  const dansDefilement = (el) => {
    for (let e = el.parentElement; e && e !== document.body; e = e.parentElement) {
      if (e.matches(CADRE_VOULU) && /(auto|scroll)/.test(getComputedStyle(e).overflowX)) return true;
    }
    return false;
  };
  // Lancement (dec. 2026) : cadre marque data-defilement (le cadre lui-meme
  // ou un ancetre). Il n'excuse plus tout ce qu'il contient : seul compte
  // comme voulu le debordement fait d'elements entiers (cartes, avis) qui
  // tiennent chacun dans la largeur du cadre ; un texte qui sort de sa
  // propre boite, un element en ligne ou plus large que le cadre restent
  // signales.
  const cadreMarque = (el) => (el.matches(MARQUE) ? el : el.parentElement && el.parentElement.closest(MARQUE));
  const debordementDeCartes = (el, cadre, aDuTexte) => {
    if (aDuTexte && texteDirectDepasse(el)) return false;
    const droite = el.getBoundingClientRect().right;
    const largeur = cadre.getBoundingClientRect().width;
    return Array.from(el.children)
      .filter((c) => !cache(c) && c.getBoundingClientRect().right > droite + 1)
      .every((c) => !getComputedStyle(c).display.startsWith("inline") && c.getBoundingClientRect().width <= largeur + 1);
  };
  // data-defilement="decor" : seul un decor depasse (ruban d'etat en
  // diagonale) ; chaque lettre de chaque texte du cadre doit rester dedans.
  const lettreHorsCadre = (cadre) => {
    const b = cadre.getBoundingClientRect();
    const w = document.createTreeWalker(cadre, NodeFilter.SHOW_TEXT);
    for (let n = w.nextNode(); n; n = w.nextNode()) {
      for (let i = 0; i < n.textContent.length; i++) {
        if (!n.textContent[i].trim()) continue;
        const r = document.createRange();
        r.setStart(n, i);
        r.setEnd(n, i + 1);
        const q = r.getBoundingClientRect();
        if (q.width < 0.5 || q.height < 0.5) continue;
        if (q.left < b.left - 1 || q.right > b.right + 1 || q.top < b.top - 1 || q.bottom > b.bottom + 1) return n.textContent.trim().slice(0, 40);
      }
    }
    return null;
  };
  // Texte direct de el (pas celui de ses enfants) qui sort de sa boite en largeur.
  const texteDirectDepasse = (el) => {
    const b = el.getBoundingClientRect();
    for (const n of el.childNodes) {
      if (n.nodeType !== 3 || !n.textContent.trim()) continue;
      const r = document.createRange();
      r.selectNodeContents(n);
      for (const q of r.getClientRects()) if (q.width >= 0.5 && (q.right > b.right + 1 || q.left < b.left - 1)) return true;
    }
    return false;
  };
  // Nombre de lignes : rectangles regroupes par chevauchement vertical (un
  // chiffre en grand corps suivi d'une unite plus petite reste une ligne).
  const compterLignes = (rects) => {
    const rs = Array.from(rects).filter((q) => q.width > 0.5 && q.height > 0.5).sort((a, b) => a.top - b.top);
    const lignesVues = [];
    for (const q of rs) {
      const l = lignesVues.find((x) => Math.min(x.bottom, q.bottom) - Math.max(x.top, q.top) > Math.min(x.bottom - x.top, q.bottom - q.top) / 2);
      if (l) { l.top = Math.min(l.top, q.top); l.bottom = Math.max(l.bottom, q.bottom); } else lignesVues.push({ top: q.top, bottom: q.bottom });
    }
    return lignesVues.length;
  };
  // Lignes occupees par un bout de texte (Range sur les noeuds texte).
  const lignes = (noeud) => {
    const r = document.createRange();
    r.selectNodeContents(noeud);
    return compterLignes(r.getClientRects());
  };
  // Bout de texte qui peut s'etendre sur plusieurs noeuds (React ecrit
  // « {n} m² » en deux noeuds) : morceaux = [{ noeud, debut }] dans l'ordre.
  const position = (morceaux, i) => {
    let k = morceaux.length - 1;
    while (k > 0 && morceaux[k].debut > i) k--;
    return [morceaux[k].noeud, i - morceaux[k].debut];
  };
  const lignesSousChaine = (morceaux, debut, fin) => {
    const r = document.createRange();
    const [n1, o1] = position(morceaux, debut);
    const [n2, o2] = position(morceaux, fin);
    r.setStart(n1, Math.min(o1, n1.textContent.length));
    r.setEnd(n2, Math.min(o2, n2.textContent.length));
    return compterLignes(r.getClientRects());
  };

  // Un texte sous el sort-il de sa boite ? (un debordement d'image ou de
  // decor dans un cadre arrondi n'est pas un texte coupe).
  const texteDepasse = (el, axe) => {
    const b = el.getBoundingClientRect();
    const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    for (let n = w.nextNode(); n; n = w.nextNode()) {
      if (!n.textContent.trim() || !n.parentElement || cache(n.parentElement)) continue;
      const r = document.createRange();
      r.selectNodeContents(n);
      for (const q of r.getClientRects()) {
        if (q.width < 0.5 || q.height < 0.5) continue;
        if (axe === "x" ? q.right > b.right + 1 || q.left < b.left - 1 : q.bottom > b.bottom + 1 || q.top < b.top - 1) return true;
      }
    }
    return false;
  };

  // 0. Page entiere plus large que l'ecran.
  const largeurPage = document.documentElement.scrollWidth;
  if (largeurPage > window.innerWidth + 1) problemes.push({ type: "page large", element: "html", texte: "", detail: `${largeurPage}px pour ${window.innerWidth}px` });

  const tous = Array.from(document.body.querySelectorAll("*"));
  for (const el of tous) {
    if (ignorer(el) || !visible(el) || dansMasqueAccessible(el)) continue;
    const s = getComputedStyle(el);

    // 1. Texte coupe : ellipsis, line-clamp, overflow cache avec contenu plus
    //    grand. aDuTexte : texte direct ; contientTexte : texte n'importe ou
    //    dessous (un overflow-hidden sur un parent de <span> coupe aussi).
    const aDuTexte = Array.from(el.childNodes).some((n) => n.nodeType === 3 && n.textContent.trim());
    const plusLarge = el.scrollWidth > el.clientWidth + 1;
    const plusHaut = el.scrollHeight > el.clientHeight + 1;
    // innerText (couteux) seulement si quelque chose depasse.
    const contientTexte = (plusLarge || plusHaut) && (aDuTexte || (el.textContent || "").trim().length > 0);
    if (contientTexte && s.textOverflow === "ellipsis" && plusLarge) ajouter("coupe", el, "ellipsis");
    else if (contientTexte && s.webkitLineClamp && s.webkitLineClamp !== "none" && plusHaut) ajouter("coupe", el, `line-clamp ${s.webkitLineClamp}`);
    else if (contientTexte && /(hidden|clip)/.test(s.overflowX) && plusLarge && !el.matches(MARQUE) && texteDepasse(el, "x")) ajouter("coupe", el, `overflow ${s.overflowX}`);
    else if (contientTexte && /(hidden|clip)/.test(s.overflowY) && plusHaut && texteDepasse(el, "y")) ajouter("coupe", el, `overflow vertical ${s.overflowY}`);

    // 1 bis. Cadre « decor » : aucune lettre hors du cadre.
    if (el.matches(DECOR)) {
      const hors = lettreHorsCadre(el);
      if (hors) ajouter("coupe", el, `texte hors du cadre : « ${hors} »`);
    }

    // 2. Depasse son cadre (hors cadre de defilement voulu).
    const cadreVoulu = el.matches(CADRE_VOULU) && /(auto|scroll)/.test(s.overflowX);
    const marque = cadreMarque(el);
    // Cadre « decor » : le controle lettre par lettre (1 bis) suffit ; la
    // boite tournee du ruban est plus large que la photo par construction.
    // Bande qui defile (overflow auto) : son contenu est controle element
    // par element, pas la bande elle-meme.
    if (plusLarge && marque && !marque.matches(DECOR) && !cadreVoulu && !/(hidden|clip)/.test(s.overflowX) && !dansDefilement(el) && !debordementDeCartes(el, marque, aDuTexte)) {
      ajouter("depasse", el, `${el.scrollWidth}px dans ${el.clientWidth}px (dans un cadre data-defilement)`);
    } else if (plusLarge && !marque && !cadreVoulu && !/(hidden|clip)/.test(s.overflowX) && !dansDefilement(el) && el !== document.body && el !== document.documentElement) {
      // Seuls comptent un enfant visible trop large ou le texte direct qui
      // sort : un sous-menu cache (opacity 0) ne fait pas deborder son parent.
      const droite = el.getBoundingClientRect().right;
      const enfantTropLarge = Array.from(el.children).some((c) => !cache(c) && c.getBoundingClientRect().right > droite + 1);
      if (enfantTropLarge || (aDuTexte && texteDirectDepasse(el))) ajouter("depasse", el, `${el.scrollWidth}px dans ${el.clientWidth}px`);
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
  // Texte regroupe par bloc (ancetre non « inline » le plus proche) : un
  // montant ecrit en plusieurs noeuds ou balises inline est lu d'un seul
  // tenant, et une unite seule sur sa ligne est vue.
  const blocDe = (el) => {
    let e = el;
    // Seul « inline » pur continue la remontee : inline-block, inline-flex,
    // inline-grid et inline-table forment leur propre bloc.
    while (e && e !== document.body && getComputedStyle(e).display === "inline") e = e.parentElement;
    return e || document.body;
  };
  const blocs = new Map();
  const marcheur = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n = marcheur.nextNode(); n; n = marcheur.nextNode()) {
    const parent = n.parentElement;
    if (!parent || ignorer(parent) || !visible(parent) || dansMasqueAccessible(parent)) continue;
    if (!n.textContent) continue;
    const b = blocDe(parent);
    if (!blocs.has(b)) blocs.set(b, { texte: "", morceaux: [] });
    const g = blocs.get(b);
    g.morceaux.push({ noeud: n, debut: g.texte.length });
    g.texte += n.textContent;
  }
  for (const [bloc, { texte: t, morceaux }] of blocs) {
    if (!t.trim()) continue;
    for (const re of [NOMBRE, DATE]) {
      re.lastIndex = 0;
      for (let m = re.exec(t); m; m = re.exec(t)) {
        const debut = m.index + (m[0].length - m[0].trimStart().length);
        const fin = m.index + m[0].trimEnd().length;
        if (fin > debut && lignesSousChaine(morceaux, debut, fin) > 1) ajouter("nombre", bloc, `« ${m[0].trim()} » sur plusieurs lignes`);
      }
    }
    COMPOSE.lastIndex = 0;
    for (let m = COMPOSE.exec(t); m; m = COMPOSE.exec(t)) {
      if (lignesSousChaine(morceaux, m.index, m.index + m[0].length) <= 1) continue;
      // Derniers defauts (11 dec. 2026) : le mot mesure va d'une espace a
      // l'autre, ponctuation et extension comprises (« (MAPA-Notice-
      // donnees-personnelles.pdf) »). Avant, seule la partie a traits
      // d'union etait mesuree : un nom de fichier plus large que son cadre
      // passait pour un mot qui tenait.
      let debutJeton = m.index;
      while (debutJeton > 0 && !/[^\S\u00a0\u202f]/.test(t[debutJeton - 1])) debutJeton--;
      let finJeton = m.index + m[0].length;
      while (finJeton < t.length && !/[^\S\u00a0\u202f]/.test(t[finJeton])) finJeton++;
      // Morceaux du mot ligne par ligne (un rectangle par lettre).
      const lignesMot = [];
      for (let i = debutJeton; i < finJeton; i++) {
        const r = document.createRange();
        const [n1, o1] = position(morceaux, i);
        const [n2, o2] = position(morceaux, i + 1);
        r.setStart(n1, Math.min(o1, n1.textContent.length));
        r.setEnd(n2, Math.min(o2, n2.textContent.length));
        const q = Array.from(r.getClientRects()).find((x) => x.width > 0) || r.getBoundingClientRect();
        const ligne = lignesMot.find((x) => Math.min(x.bottom, q.bottom) - Math.max(x.top, q.top) > (q.bottom - q.top) / 2);
        if (ligne) { ligne.texte += t[i]; ligne.gauche = Math.min(ligne.gauche, q.left); ligne.droite = Math.max(ligne.droite, q.right); }
        else lignesMot.push({ texte: t[i], top: q.top, bottom: q.bottom, gauche: q.left, droite: q.right });
      }
      const largeurMot = lignesMot.reduce((a, x) => a + (x.droite - x.gauche), 0);
      // Cadre : premier ancetre qui n'est pas en ligne (un mot entier en
      // inline-block a pour cadre son bloc parent) ; une boite
      // display: contents n'a pas de largeur, on remonte aussi.
      let cadre = bloc;
      while (cadre && cadre !== document.body && /^(inline|contents)/.test(getComputedStyle(cadre).display)) cadre = cadre.parentElement;
      const sc = getComputedStyle(cadre);
      const largeurCadre = cadre.clientWidth - parseFloat(sc.paddingLeft) - parseFloat(sc.paddingRight);
      if (typeof excuse === "function" && excuse(lignesMot.map((x) => x.texte), largeurMot, largeurCadre)) continue;
      ajouter("mot coupe", bloc, `« ${m[0]} » coupe`);
    }
  }

  // 5. Menu du haut (site public) : complet a partir de 1366 px, logo centre.
  const entete = document.querySelector("[data-entete-site]");
  if (entete) {
    const menu = entete.querySelector("[data-menu-complet]");
    const largeurEcran = window.innerWidth;
    if (largeurEcran >= 1366 && menu && getComputedStyle(menu).display === "none") ajouter("menu", entete, `burger au lieu du menu complet a ${largeurEcran} px`);
    const visibleLogo = Array.from(entete.querySelectorAll("[data-logo-centre] img")).find((i) => visible(i));
    const cadreEntete = entete.firstElementChild;
    if (visibleLogo && cadreEntete) {
      const r = visibleLogo.getBoundingClientRect();
      const c = cadreEntete.getBoundingClientRect();
      const ecart = (r.left + r.right) / 2 - (c.left + c.right) / 2;
      if (Math.abs(ecart) > 2) ajouter("menu", entete, `logo decale de ${Math.round(ecart)} px`);
    }
  }
  return problemes;
}
