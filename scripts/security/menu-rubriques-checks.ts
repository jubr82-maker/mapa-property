// Controles de securite du menu en dix rubriques (28 dec. 2026), appeles par
// menu-admin-checks.ts, avec la meme exigence qu'en six espaces, page par page.
// Les six espaces restent controles aussi : ce format est encore lu en base.
// La table ATTENDU est ecrite a la main, jamais deduite du code : une page
// retiree, ajoutee ou rangee ailleurs fait echouer le controle.
// Sans reseau, sans base reelle : fonctions pures, fausses sessions, lecture
// des fichiers du depot.
import { MENU_COMPTE, MENU_PAGES, MENU_RESPONSABLES, MENU_TOUTES, pageCourante, type MenuPage } from "../../components/admin/admin-menu";
import { adresseRubrique, LIENS_FIXES, RUBRIQUE_PAR_ID, RUBRIQUES, rubriqueDuChemin } from "../../components/admin/admin-rubriques";
import { entreesRecherche } from "../../lib/admin/aide/recherche";
import {
  annulerGlisser,
  completer,
  decisionLacher,
  deplacerPage,
  dispositionOrigine,
  espaceDans,
  lacherVise,
  lireDisposition,
  nouveauGroupe,
  pourEnregistrer,
  renommerPage,
  resoudre,
  rubriquesOrigine,
  sansMasquees,
  supprimerGroupe,
  validerDisposition,
  versRubriques,
  type Disposition,
} from "../../lib/admin/menu-disposition";
import { chargerMenu, enregistrerMenu } from "../../lib/admin/menu-prefs";

type Check = (name: string, ok: boolean, detail?: string) => void;
/** Rubrique, page, adresse, pastille : ce que chaque administrateur doit trouver, dans l'ordre. */
type Ligne = [id: string, href: string, pastille?: string];

const ATTENDU: Record<string, { libelle: string; accueil: string; pages: Ligne[]; fixes?: Ligne[] }> = {
  "rub.jour": { libelle: "Aujourd'hui", accueil: "/admin/rubrique/aujourdhui", pages: [["auj.journee", "/admin"], ["auj.rapport", "/admin/rapport-du-jour"]] },
  "rub.biens": {
    libelle: "Biens",
    accueil: "/admin/rubrique/biens",
    pages: [["biens.liste", "/admin/properties", "properties"], ["biens.offmarket", "/admin/offmarket", "offmarket"], ["biens.ventes", "/admin/ventes-realisees"], ["biens.documents", "/admin/documents"]],
  },
  "rub.clients": {
    libelle: "Clients",
    accueil: "/admin/rubrique/clients",
    pages: [
      ["clients.contacts", "/admin/contacts", "contacts"],
      ["clients.leads", "/admin/leads", "leads"],
      ["biens.vendeurs", "/admin/vendeurs"],
      ["clients.recherches", "/admin/recherches"],
      ["clients.attente", "/admin/liste-attente", "waitlist"],
      ["pilot.arcova", "/admin/arcova", "arcova"],
    ],
  },
  "rub.estimations": { libelle: "Estimations et mandats", accueil: "/admin/rubrique/estimations-et-mandats", pages: [["clients.estimations", "/admin/estimations", "estimations"], ["biens.mandats", "/admin/mandats", "mandats"]] },
  "rub.affaires": { libelle: "Affaires", accueil: "/admin/rubrique/affaires", pages: [["clients.affaires", "/admin/affaires", "affaires"], ["pilot.remuneration", "/admin/remuneration"]] },
  "rub.reseaux": { libelle: "Réseaux sociaux", accueil: "/admin/rubrique/reseaux-sociaux", pages: [["comm.reseaux", "/admin/reseaux"], ["pilot.reseaux_leads", "/admin/reseaux-leads"]] },
  "rub.site": {
    libelle: "Site web",
    accueil: "/admin/rubrique/site-web",
    pages: [["comm.contenu", "/admin/contenu"], ["comm.journal", "/admin/blog"], ["comm.villes", "/admin/pages-villes"], ["comm.faq", "/admin/faq"], ["comm.avis", "/admin/reviews", "reviews"], ["comm.elena", "/admin/elena-questions", "elena_questions"]],
  },
  "rub.emails": { libelle: "E-mails", accueil: "/admin/rubrique/e-mails", pages: [["clients.emails", "/admin/emails"]] },
  "rub.conformite": {
    libelle: "Conformité",
    accueil: "/admin/rubrique/conformite",
    pages: [["conf.espace", "/admin/conformite"], ["conf.kyc", "/admin/conformite/dossiers", "kyc_files"], ["conf.noms", "/admin/conformite/protection-des-noms"], ["conf.alertes", "/admin/conformite/alertes", "internal_alerts"]],
  },
  "rub.reglages": {
    libelle: "Statistiques et réglages",
    accueil: "/admin/rubrique/statistiques-et-reglages",
    pages: [["pilot.trafic", "/admin/trafic"], ["pilot.google", "/admin/controle-google", "google_control"], ["pilot.sante", "/admin/sante"], ["pilot.activite", "/admin/activite"], ["pilot.prix", "/admin/reglages-prix"]],
    fixes: [
      ["compte.journal", "/admin/journal"],
      ["compte.alertes", "/admin/alertes-securite"],
      ["compte.journal_securite", "/admin/journal-securite", "security_journal"],
      ["compte.connexions", "/admin/connexions", "connections"],
      ["compte.securite", "/admin/securite"],
      ["compte.parametres", "/admin/settings"],
      ["compte.couleurs", "/admin/couleurs"],
    ],
  },
};
const RESERVEE = "conf.alertes";

const texte = (v: unknown) => JSON.stringify(v);
const copie = (d: Disposition): Disposition => JSON.parse(texte(d));
const ids = (d: Disposition) => d.espaces.flatMap((e) => e.pages);

export async function controlesMenuRubriques(check: Check, read: (p: string) => string): Promise<void> {
  /** Une ligne de resultat, avec les pages fautives. */
  const pour = (nom: string, fautes: readonly string[]) => check(nom, fautes.length === 0, fautes.slice(0, 8).join(", "));
  const base = rubriquesOrigine();
  const attendues = Object.entries(ATTENDU).flatMap(([rub, a]) => a.pages.map((l) => ({ rub, l })));
  const fixes = Object.entries(ATTENDU).flatMap(([rub, a]) => (a.fixes ?? []).map((l) => ({ rub, l })));
  const toutes = [...attendues, ...fixes];
  const page = (id: string): MenuPage | undefined => MENU_TOUTES.find((p) => p.id === id);

  // ------------------------------------------------------------ adresses
  check("rubriques : les dix, dans l'ordre demande, avec leur nom et leur accueil", texte(RUBRIQUES.map((r) => [r.id, r.nom, adresseRubrique(r.slug)])) === texte(Object.entries(ATTENDU).map(([id, a]) => [id, a.libelle, a.accueil])));
  pour(
    `rubriques : chacune des ${toutes.length} pages dans sa rubrique, une seule fois, a sa place, avec son adresse et sa pastille`,
    toutes
      .filter(({ rub, l: [id, href, pastille] }) => {
        const p = page(id);
        const places = RUBRIQUES.flatMap((r) => [...r.pages, ...(r.fixes ?? [])].filter((x) => x === id).map(() => r.id as string));
        return !p || p.href !== href || p.pastille !== pastille || places.length !== 1 || places[0] !== rub;
      })
      .map((x) => x.l[0]),
  );
  check("rubriques : aucune autre page, ordre exact", texte(RUBRIQUES.map((r) => [r.pages, r.fixes ?? []])) === texte(Object.values(ATTENDU).map((a) => [a.pages.map((l) => l[0]), (a.fixes ?? []).map((l) => l[0])])) && toutes.length === MENU_TOUTES.length && new Set(toutes.map((x) => x.l[1])).size === toutes.length);
  pour("rubriques : chaque adresse mene a une vraie page, gardee par la session administrateur", toutes.filter(({ l: [, href] }) => {
    try {
      const src = read(`app${href}/page.tsx`);
      // requireSalesAdminPage (lib/admin/sales-auth.ts) : meme exigence, liste de comptes plus courte.
      return !/\b(await requireAdminPage\(|await requireAdmin\(|await requireResponsable|await requireSalesAdminPage\()/.test(src);
    } catch {
      return true;
    }
  }).map((x) => x.l[1]));
  pour("rubriques : page en cours reconnue, et sa rubrique ouverte, pour chaque page et ses sous-pages", toutes.filter(({ rub, l: [id, href] }) => {
    const vue = pageCourante(href)?.id === id && (href === "/admin" || pageCourante(`${href}/exemple`)?.id === id);
    const ouverte = resoudre(base).find((e) => e.pages.some((p) => p.page.id === id))?.id ?? RUBRIQUES.find((r) => r.fixes?.includes(id))?.id;
    return !vue || ouverte !== rub;
  }).map((x) => x.l[0]));
  check("rubriques : accueils et pages rattachees reconnus, sans capter une autre adresse", RUBRIQUES.every((r) => rubriqueDuChemin(adresseRubrique(r.slug))?.id === r.id) && rubriqueDuChemin("/admin/rendez-vous-vendeur")?.id === "rub.estimations" && rubriqueDuChemin("/admin/rubrique/inconnue") === null && rubriqueDuChemin("/admin/leads") === null);
  const accueil = read("app/admin/rubrique/[nom]/page.tsx");
  check("rubriques : page d'accueil gardee, rubrique inconnue introuvable, page reservee selon le role", /const \{ supabase, user \} = await requireAdminPage\(\);/.test(accueil) && /if \(!rubrique\) notFound\(\);/.test(accueil) && /estResponsableConformite\(user\.email, await chargerReglagesAcces\(supabase\)\.catch\(\(\) => null\)\)/.test(accueil) && /pagesOuvrables\(responsable\)/.test(accueil));
  check("rubriques : deux liens fixes, Premiers pas et Lexique, pages gardees", LIENS_FIXES.map((l) => l.href).join() === "/admin/premiers-pas,/admin/lexique" && LIENS_FIXES.every((l) => /await requireAdminPage\(\)/.test(read(`app${l.href}/page.tsx`))));

  // ------------------------------------------------------- page reservee
  const reservee = page(RESERVEE)!;
  check("rubriques : Alertes internes seule page reservee, en dernier dans Conformite", MENU_RESPONSABLES.join() === RESERVEE && reservee.responsable === true && ATTENDU["rub.conformite"].pages.at(-1)![0] === RESERVEE);
  check("rubriques : Alertes internes masquee sans le role, montree avec lui", !resoudre(base, MENU_RESPONSABLES).some((e) => e.pages.some((p) => p.page.id === RESERVEE)) && resoudre(base).some((e) => e.pages.some((p) => p.page.id === RESERVEE)));
  pour("rubriques : Alertes internes masquee aussi quand elle a ete rangee ailleurs", RUBRIQUES.map((r) => r.id as string).filter((r) => resoudre(deplacerPage(base, RESERVEE, r, 0), MENU_RESPONSABLES).some((e) => e.pages.some((p) => p.page.id === RESERVEE))));
  check("rubriques : recherche sans la page reservee pour les autres administrateurs", !entreesRecherche(false).some((e) => e.href.startsWith(reservee.href)));
  const provider = read("components/admin/AdminNavProvider.tsx");
  const layout = read("app/admin/layout.tsx");
  check("rubriques : le menu affiche retire toujours les pages reservees, et le serveur decide du role", /resoudre\(versRubriques\(disposition\), masquees\)/.test(provider) && /masquees=\{responsable \? \[\] : MENU_RESPONSABLES\}/.test(layout) && /recherche=\{entreesRecherche\(responsable\)\}/.test(layout) && /const responsable = estResponsableConformite\(user\.email, reglages\);/.test(layout));

  // ---------------------------------------------------------- validation
  const refuse = (nom: string, d: unknown, erreur: string) => {
    const v = validerDisposition(d);
    check(`rubriques, validation : refuse ${nom}`, !v.ok && v.erreur === erreur, v.ok ? "acceptee" : v.erreur);
  };
  const avec = (f: (d: Disposition) => void) => {
    const d = copie(base);
    f(d);
    return d;
  };
  check("rubriques, validation : accepte le rangement d'origine et un nom de 40 caracteres", validerDisposition(base).ok && validerDisposition(avec((d) => void (d.noms["clients.leads"] = "x".repeat(40)))).ok);
  refuse("un id de page inconnu", avec((d) => void d.espaces[0].pages.push("pages.inventee")), "id_inconnu");
  refuse("une rubrique inconnue", { ...copie(base), espaces: [...copie(base).espaces, { id: "rub.pirate", pages: [] }] }, "id_inconnu");
  refuse("un espace de l'ancien menu", { ...copie(base), espaces: [...copie(base).espaces, { id: "auj", pages: [] }] }, "id_inconnu");
  refuse("une rubrique dans l'ancien format", { ...copie(base), v: 1 }, "id_inconnu");
  refuse("un format inconnu", { ...copie(base), v: 3 }, "format");
  refuse("une rubrique en double", { ...copie(base), espaces: [...copie(base).espaces, { id: "rub.jour", pages: [] }] }, "espace_double");
  refuse("un nom vide", avec((d) => void (d.noms["clients.leads"] = "   ")), "nom_invalide");
  refuse("un nom de plus de 40 caracteres", avec((d) => void (d.noms["clients.leads"] = "x".repeat(41))), "nom_invalide");
  refuse("un nom contenant du HTML", avec((d) => void (d.noms["clients.leads"] = "<b>Leads</b>")), "nom_invalide");
  refuse("un nom de rubrique contenant du HTML", avec((d) => void (d.espaces[0].nom = "<img src=x onerror=alert(1)>")), "nom_invalide");
  refuse("un groupe cree sans nom", { ...copie(base), espaces: [...copie(base).espaces, { id: "perso-abcd1234", pages: [] }] }, "nom_invalide");
  refuse("une cle inattendue", { ...copie(base), href: "/ailleurs" }, "format");
  refuse("une adresse glissee dans une page", { ...copie(base), espaces: [{ id: "rub.jour", pages: [{ id: "auj.journee", href: "https://exemple.invalid" }] }] }, "format");
  const erreurDe = (d: unknown) => {
    const v = validerDisposition(d);
    return v.ok ? null : v.erreur;
  };
  pour("rubriques, validation : chaque page en double refusee", attendues.filter(({ rub, l: [id] }) => erreurDe(avec((d) => void d.espaces.find((e) => e.id !== rub)!.pages.push(id))) !== "page_double").map((x) => x.l[0]));
  pour("rubriques, validation : chaque page du compte refusee, rangee ou renommee", MENU_COMPTE.filter((p) => base.espaces.some((_, i) => erreurDe(avec((d) => void d.espaces[i].pages.push(p.id))) !== "compte") || erreurDe(avec((d) => void (d.noms[p.id] = "Autre"))) !== "compte").map((p) => p.id));

  // ----------------------------------------------------- pages manquantes
  pour("rubriques : chaque page retiree revient a sa place d'origine", attendues.filter(({ rub, l: [id] }) => {
    const v = validerDisposition(avec((d) => { const e = d.espaces.find((x) => x.id === rub)!; e.pages = e.pages.filter((p) => p !== id); }));
    return !v.ok || texte(v.disposition) !== texte(base);
  }).map((x) => x.l[0]));
  const partielle = lireDisposition({ v: 2, espaces: [{ id: "rub.biens", pages: ["biens.liste"] }], noms: {} });
  check("rubriques : disposition partielle, toutes les pages et les dix rubriques revenues", !!partielle && ids(partielle).length === MENU_PAGES.length && new Set(ids(partielle)).size === MENU_PAGES.length && partielle.espaces.length === 10);
  pour("rubriques : chaque page rangee dans un groupe cree revient chez elle quand le groupe est supprime", attendues.filter(({ rub, l: [id] }) => {
    const g = deplacerPage(nouveauGroupe(base, "perso-abcd1234", "Mes favoris"), id, "perso-abcd1234", 0);
    const s = supprimerGroupe(g, "perso-abcd1234");
    return espaceDans(g, id)?.id !== "perso-abcd1234" || s.espaces.some((e) => e.id === "perso-abcd1234") || espaceDans(s, id)?.id !== rub || ids(s).length !== MENU_PAGES.length;
  }).map((x) => x.l[0]));
  pour("rubriques : chaque page renommee ou deplacee garde son adresse, une seule fois", attendues.filter(({ l: [id, href] }) => RUBRIQUES.some((r) => {
    const d = renommerPage(deplacerPage(base, id, r.id, 0), id, "Nom choisi");
    const vues = resoudre(completer(d)).flatMap((e) => e.pages.filter((p) => p.page.id === id).map((p) => ({ e: e.id, p })));
    return !validerDisposition(d).ok || vues.length !== 1 || vues[0].e !== r.id || vues[0].p.page.href !== href || vues[0].p.nom !== "Nom choisi";
  })).map((x) => x.l[0]));
  // Preference deja enregistree dans l'ancien menu : rien ne se perd au passage.
  pour("rubriques : ancienne disposition reprise, chaque page presente une fois meme deplacee et renommee", attendues.filter(({ l: [id, href] }) => dispositionOrigine().espaces.some((e) => {
    const d = versRubriques(lireDisposition(renommerPage(deplacerPage(dispositionOrigine(), id, e.id, 0), id, "Nom choisi")));
    const vues = resoudre(d).flatMap((x) => x.pages).filter((p) => p.page.id === id);
    return d.v !== 2 || ids(d).length !== MENU_PAGES.length || vues.length !== 1 || vues[0].page.href !== href || vues[0].nom !== "Nom choisi";
  })).map((x) => x.l[0]));

  // ------------------------------------------------- pages du compte, fixes
  const am = read("components/admin/menu/AdminMenu.tsx");
  const perso = read("components/admin/menu/MenuPersonnalisation.tsx");
  check("rubriques : pages du compte jamais dans la disposition, toujours ajoutees a l'affichage", !ids(base).some((p) => p.startsWith("compte.")) && fixes.length === 7 && RUBRIQUE_PAR_ID.get("rub.reglages")!.fixes!.length === 7 && /const fixes = pagesFixes\(rubrique\);/.test(am) && /\{fixes\.map\(\(p\) => \(\s*<LienPage key=\{p\.id\} page=\{p\} nom=\{nomOrigine\(p\.id\)\}/.test(am));
  check("rubriques : pastille d'une rubrique, somme de ses pages et de ses pages fixes", /somme\(counts, \[\.\.\.e\.pages\.map\(\(p\) => p\.page\), \.\.\.fixes\]\)/.test(am));
  check("rubriques : personnalisation et retour a l'origine en dix rubriques, pages reservees hors de la vue", /sansMasquees\(versRubriques\(disposition\), masquees\)/.test(perso) && /remplacer\(rubriquesOrigine\(\)\)/.test(perso) && !/dispositionOrigine/.test(perso) && !ids(sansMasquees(base, MENU_RESPONSABLES)).includes(RESERVEE));

  // ------------------------------------------------------- enregistrement
  let appels = 0;
  let ligne: Record<string, unknown> | null = null;
  const faux = { from: (t: string) => ({ upsert: async (row: Record<string, unknown>, o: unknown) => { appels++; ligne = { t, ...row, o }; return { error: null }; } }) } as never;
  const moi = { id: "11111111-1111-1111-1111-111111111111" } as never;
  const sansSession = await enregistrerMenu({ ok: false }, base);
  const invalide = await enregistrerMenu({ ok: true, supabase: faux, user: moi }, avec((d) => void d.espaces[0].pages.push(MENU_COMPTE[0].id)));
  check("rubriques, enregistrement : rien d'ecrit sans session ni pour une disposition invalide", !sansSession.ok && sansSession.raison === "session" && !invalide.ok && invalide.raison === "invalide" && appels === 0);
  // L'administrateur sans le role n'a pas vu la page reservee : elle est remise en base, jamais perdue.
  const vue = sansMasquees(renommerPage(base, "clients.leads", "Mes prospects"), MENU_RESPONSABLES);
  const fait = await enregistrerMenu({ ok: true, supabase: faux, user: moi }, vue);
  const l = ligne as Record<string, unknown> | null;
  const garde = l?.layout as Disposition | undefined;
  check("rubriques, enregistrement : seule la ligne de l'utilisateur connecte, disposition complete en dix rubriques", fait.ok && appels === 1 && l?.t === "admin_menu_preferences" && l.user_id === "11111111-1111-1111-1111-111111111111" && texte(l.o) === texte({ onConflict: "user_id" }) && garde?.v === 2 && ids(garde).includes(RESERVEE) && ids(garde).length === MENU_PAGES.length);
  check("rubriques : menu d'origine enregistre comme tel", texte(pourEnregistrer(rubriquesOrigine())) === texte({ v: 2, origine: true }) && lireDisposition({ v: 2, origine: true }) === null);
  const lu = (layout: unknown) => chargerMenu({ from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { layout }, error: null }) }) }) }) } as never, "11111111-1111-1111-1111-111111111111");
  check("rubriques, lecture : ligne abimee en base, menu d'origine complet", (await lu({ v: 2, espaces: [{ id: "rub.pirate", pages: [] }], noms: {} })).disposition === null && texte((await lu(garde)).disposition) === texte(garde));

  // ------------------------------------------------------ glisser-deposer
  const rect = { left: 0, top: 0, right: 260, bottom: 800 };
  const dedans = { x: 120, y: 300 };
  const dehors = { x: 700, y: 300 };
  pour("rubriques, lacher : chaque page posee dans une autre rubrique une seule fois ; hors du menu ou sans cible, rien ne change", attendues.filter(({ rub, l: [id] }) => {
    const vers = base.espaces.find((e) => e.id !== rub)!.id;
    const vise = lacherVise(base, `p:${id}`, `c:${vers}`);
    const pose = decisionLacher(base, base, dedans, rect, vise);
    const clavier = decisionLacher(base, base, null, rect, vise);
    return vise === null || espaceDans(pose, id)?.id !== vers || !validerDisposition(pose).ok || ids(pose).length !== MENU_PAGES.length || texte(clavier) !== texte(pose) || texte(decisionLacher(base, pose, dehors, rect, vise)) !== texte(base) || texte(decisionLacher(base, pose, dedans, rect, null)) !== texte(base) || texte(annulerGlisser(base, pose)) !== texte(base);
  }).map((x) => x.l[0]));

  // --------------------------------------------------------------- textes
  const fichiers = ["components/admin/admin-rubriques.ts", "components/admin/CoqueAdmin.tsx", "app/admin/rubrique/[nom]/page.tsx", "app/admin/aide.css"];
  pour("rubriques : aucun tiret long ni moyen, aucun texte coupe", fichiers.filter((f) => /[\u2013\u2014]|text-overflow|line-clamp|\btruncate\b/.test(read(f))));
}
