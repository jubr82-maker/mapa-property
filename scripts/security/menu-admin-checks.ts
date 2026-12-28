// Controles du menu de l'admin (six espaces, format encore lu en base ; dix
// rubriques affichees, menu-rubriques-checks.ts) et de la page « Tester la
// protection des noms » (27 dec. 2026), appeles par test-security.ts
// (section R) et par scripts/test-menu-securite.mts. Sans reseau, sans base reelle, sans IA : fonctions pures,
// fausses sessions et lecture des fichiers du depot.
import { ADMIN_NAV_GROUPS } from "../../components/admin/admin-nav";
import { MENU_COMPTE, MENU_ESPACES, MENU_PAGES, MENU_RESPONSABLES, MENU_TOUTES, pageCourante } from "../../components/admin/admin-menu";
import {
  annulerGlisser,
  completer,
  decisionLacher,
  deplacerPage,
  dispositionOrigine,
  espaceDans,
  lacherVise,
  lireDisposition,
  pointeurDansMenu,
  pourEnregistrer,
  resoudre,
  supprimerGroupe,
  validerDisposition,
  type Disposition,
} from "../../lib/admin/menu-disposition";
import { enregistrerMenu } from "../../lib/admin/menu-prefs";
import { connexionPrecedente, debutDeSession, etatSecurite, nomDuCompte } from "../../lib/admin/menu-securite";
import { testerProtection, texteVuParIA } from "../../lib/ia/test-protection";
import { indexerContacts } from "../../lib/ia/barrieres";
import { vocabulaireDuSite } from "../../lib/ia/vocabulaire";
import { controlesMenuRubriques } from "./menu-rubriques-checks";

type Check = (name: string, ok: boolean, detail?: string) => void;

const NOUVELLE_PAGE = "/admin/conformite/protection-des-noms";
const PAGES_NUIT = ["/admin/reglages-prix", "/admin/reseaux-leads"];
const copie = (d: Disposition): Disposition => JSON.parse(JSON.stringify(d));

export async function controlesMenuAdmin(check: Check, read: (p: string) => string): Promise<void> {
  // ------------------------------------------------------------ adresses
  const origine = ADMIN_NAV_GROUPS.flatMap((g) => g.items.map((i) => i.href));
  const menu = MENU_TOUTES.map((p) => p.href);
  const compte = (h: string) => menu.filter((x) => x === h).length;
  const manquantes = origine.filter((h) => compte(h) !== 1);
  check(
    `menu : les ${origine.length} adresses d'origine (37 visibles et Alertes internes du responsable) presentes une fois chacune`,
    origine.length === 38 && manquantes.length === 0,
    manquantes.join(", "),
  );
  check("menu : nouvelle page Protection des noms presente une fois", compte(NOUVELLE_PAGE) === 1);
  // Nuit du 27/12 : Reglages des prix, Reseaux et leads.
  check("menu : pages de la nuit du 27/12 presentes une fois", PAGES_NUIT.every((h) => compte(h) === 1));
  check("menu : aucune autre adresse, aucun doublon", menu.length === origine.length + 1 + PAGES_NUIT.length &&new Set(menu).size === menu.length, `${menu.length} entrees`);
  check("menu : ids uniques", new Set(MENU_TOUTES.map((p) => p.id)).size === MENU_TOUTES.length);
  check("menu : six espaces dans l'ordre demande", MENU_ESPACES.map((e) => e.id).join(",") === "auj,biens,clients,comm,conf,pilot");
  check("menu : sept pages dans Compte et securite", MENU_COMPTE.length === 7 && MENU_COMPTE.map((p) => p.href).join(",") === "/admin/journal,/admin/alertes-securite,/admin/journal-securite,/admin/connexions,/admin/securite,/admin/settings,/admin/couleurs");
  check("menu : Alertes internes toujours reservee au responsable", MENU_RESPONSABLES.join(",") === "conf.alertes");
  // Correction 4 (27/12) : Alertes internes en derniere position de Conformite.
  check(
    "menu : Conformite dans l'ordre espace, dossiers KYC, protection des noms, puis Alertes internes en dernier",
    MENU_ESPACES.find((e) => e.id === "conf")!.pages.map((p) => p.id).join(",") === "conf.espace,conf.kyc,conf.noms,conf.alertes" &&
      resoudre(null, MENU_RESPONSABLES).find((e) => e.id === "conf")!.pages.map((p) => p.page.id).join(",") === "conf.espace,conf.kyc,conf.noms",
  );
  const pastillesOrigine = ["properties", "offmarket", "mandats", "leads", "estimations", "affaires", "contacts", "waitlist", "reviews", "elena_questions", "kyc_files", "internal_alerts", "google_control", "arcova", "security_journal", "connections"];
  const pastilles = MENU_TOUTES.map((p) => p.pastille).filter(Boolean);
  check("menu : les 16 pastilles reprises, une fois chacune (Affaires et Dossiers KYC comprises)", pastillesOrigine.every((k) => pastilles.filter((x) => x === k).length === 1) && pastilles.length === 16);
  check(
    "menu : page en cours la plus precise",
    pageCourante("/admin/conformite/dossiers/12")?.id === "conf.kyc" && pageCourante("/admin/conformite/registres")?.id === "conf.espace" && pageCourante("/admin")?.id === "auj.journee" && pageCourante("/admin/leads/3")?.id === "clients.leads" && pageCourante(NOUVELLE_PAGE)?.id === "conf.noms",
  );

  // ---------------------------------------------------------- validation
  const base = dispositionOrigine();
  const refuse = (nom: string, d: unknown, erreur: string) => {
    const v = validerDisposition(d);
    check(`validation : refuse ${nom}`, !v.ok && v.erreur === erreur, v.ok ? "acceptee" : v.erreur);
  };
  const inconnu = copie(base);
  inconnu.espaces[0].pages.push("pages.inventee");
  refuse("un id de page inconnu", inconnu, "id_inconnu");
  refuse("un espace inconnu", { ...copie(base), espaces: [...copie(base).espaces, { id: "espace-pirate", pages: [] }] }, "id_inconnu");
  const double = copie(base);
  double.espaces[0].pages.push("clients.leads");
  refuse("une page en double", double, "page_double");
  const vide = copie(base);
  vide.noms["clients.leads"] = "   ";
  refuse("un nom vide", vide, "nom_invalide");
  const long = copie(base);
  long.noms["clients.leads"] = "x".repeat(41);
  refuse("un nom de plus de 40 caracteres", long, "nom_invalide");
  const html = copie(base);
  html.noms["clients.leads"] = "<b>Leads</b>";
  refuse("un nom contenant du HTML", html, "nom_invalide");
  const htmlEspace = copie(base);
  htmlEspace.espaces[0].nom = "<img src=x onerror=alert(1)>";
  refuse("un nom d'espace contenant du HTML", htmlEspace, "nom_invalide");
  refuse("un groupe cree sans nom", { ...copie(base), espaces: [...copie(base).espaces, { id: "perso-abcd1234", pages: [] }] }, "nom_invalide");
  refuse("une cle inattendue", { ...copie(base), href: "/ailleurs" }, "format");
  refuse("une adresse glissee dans une page", { ...copie(base), espaces: [{ id: "auj", pages: [{ id: "auj.journee", href: "https://exemple.invalid" }] }] }, "format");
  const quarante = copie(base);
  quarante.noms["clients.leads"] = "x".repeat(40);
  check("validation : accepte un nom de 40 caracteres", validerDisposition(quarante).ok);
  check("validation : accepte la disposition d'origine", validerDisposition(base).ok);

  // ----------------------------------------------------- page manquante
  const sans = copie(base);
  sans.espaces[2].pages = sans.espaces[2].pages.filter((p) => p !== "clients.affaires");
  sans.espaces[1].pages.reverse();
  const v = validerDisposition(sans);
  const clients = v.ok ? v.disposition.espaces.find((e) => e.id === "clients")!.pages : [];
  check("page manquante remise a sa place d'origine (Affaires, 3e de Clients)", v.ok && clients[2] === "clients.affaires" && clients.length === 7);
  const vieux = { v: 1, espaces: [{ id: "biens", pages: ["biens.liste"] }], noms: {} };
  const relu = lireDisposition(vieux);
  const toutes = relu ? relu.espaces.flatMap((e) => e.pages) : [];
  check("disposition ancienne ou partielle : toutes les pages et les six espaces revenus", !!relu && toutes.length === MENU_PAGES.length && new Set(toutes).size === MENU_PAGES.length && relu.espaces.length === 6);
  const groupe = completer({ v: 1, espaces: [...copie(base).espaces, { id: "perso-abcd1234", nom: "Mes favoris", pages: [] }], noms: {} });
  groupe.espaces[0].pages = groupe.espaces[0].pages.filter((p) => p !== "auj.rapport");
  groupe.espaces[6].pages.push("auj.rapport");
  const apres = supprimerGroupe(groupe, "perso-abcd1234");
  check("groupe supprime : ses pages retournent dans leur espace d'origine", !apres.espaces.some((e) => e.id === "perso-abcd1234") && apres.espaces.find((e) => e.id === "auj")!.pages.includes("auj.rapport"));
  check("menu d'origine enregistre comme tel (suit les evolutions du code)", JSON.stringify(pourEnregistrer(dispositionOrigine())) === JSON.stringify({ v: 1, origine: true }) && lireDisposition({ v: 1, origine: true }) === null);
  const renomme = copie(base);
  renomme.noms["clients.leads"] = "Mes prospects";
  const r = resoudre(validerDisposition(renomme).ok ? renomme : null);
  const leads = r.flatMap((e) => e.pages).find((p) => p.page.id === "clients.leads");
  check("renommer ne change jamais l'adresse", leads?.nom === "Mes prospects" && leads.page.href === "/admin/leads");
  check("pages reservees masquees a l'affichage", !resoudre(null, MENU_RESPONSABLES).flatMap((e) => e.pages).some((p) => p.page.id === "conf.alertes") && resoudre(null).flatMap((e) => e.pages).some((p) => p.page.id === "conf.alertes"));

  // ------------------------------------------------- bloc fixe intouchable
  const nomCompte = copie(base);
  (nomCompte.noms as Record<string, string>)["compte.journal"] = "Autre";
  const vc = validerDisposition(nomCompte);
  check("bloc fixe : ses pages ne peuvent ni etre rangees ni renommees", MENU_COMPTE.every((p) => { const d = copie(base); d.espaces[0].pages.push(p.id); const x = validerDisposition(d); return !x.ok && x.erreur === "compte"; }) && !vc.ok && vc.erreur === "compte");
  check("bloc fixe : jamais dans le menu range", !resoudre(lireDisposition(base)).flatMap((e) => e.pages).some((p) => p.page.id.startsWith("compte.")));
  const am = read("components/admin/menu/AdminMenu.tsx");
  const perso = read("components/admin/menu/MenuPersonnalisation.tsx");
  check(
    "bloc fixe : toujours affiche, hors personnalisation, lien vers les alertes de securite",
    /<BlocFixe courante=\{courante\} \/>/.test(am) && !/personnalisation \? [^:]*BlocFixe/.test(am) && !/MENU_COMPTE|compte\./.test(perso) && /href=\{PAGE_ALERTES_SECURITE\}/.test(am),
  );
  // Correction 7 (27/12) : toutes les alertes non resolues, connexion precedente du meme compte, nom du compte connecte.
  const ms = read("lib/admin/menu-securite.ts");
  const msCode = ms.replace(/\/\/.*$/gm, "");
  const compter = msCode.slice(msCode.indexOf("export async function compterAlertesNonResolues"), msCode.indexOf("async function lireConnexionsDuCompte"));
  check(
    "voyant : memes tables que les pages Alertes securite et Connexions, alertes comptees sans limite",
    /from\("securite_alertes"\)\.select\("id", \{ count: "exact", head: true \}\)\.is\("resolu_le", null\)/.test(compter) && !/\.limit\(/.test(compter) &&
      /from\("securite_alertes"\)/.test(read("lib/security/alertes-suivi.ts")) && /listerAlertes\(/.test(read("app/admin/alertes-securite/page.tsx")) &&
      /from\("admin_connections"\)/.test(msCode) && /loadConnections\(/.test(read("app/admin/connexions/page.tsx")),
  );
  const s = etatSecurite({ disponible: true, nonResolues: 75 }, null);
  check("voyant : alerte avec le nombre de toutes les alertes non resolues (75, au dela des 60 de la page)", s.etat === "alerte" && s.alertes === 75);
  check("voyant : normal sans alerte, inconnu si la table manque", etatSecurite({ disponible: true, nonResolues: 0 }, null).etat === "ok" && etatSecurite({ disponible: false, nonResolues: 3 }, null).etat === "inconnu");
  const debut = debutDeSession([{ method: "password", timestamp: 1_798_369_200 }, { method: "totp", timestamp: 1_798_369_260 }]);
  check("connexion precedente : debut de session = premier moyen de connexion de la session", debut === 1_798_369_200_000 && debutDeSession(["password"]) === null && debutDeSession(undefined) === null);
  const lignes = [
    { result: "ok" as const, account: "autre@domaine-test.lu", browser: "Firefox", system: "Linux", created_at: "2026-12-27T08:30:00Z" },
    { result: "ok" as const, account: "exemple@domaine-test.lu", browser: "Safari", system: "iOS", created_at: "2026-12-27T08:20:01Z" },
    { result: "refused" as const, account: "exemple@domaine-test.lu", browser: "Chrome", system: "Windows", created_at: "2026-12-27T07:00:00Z" },
    { result: "ok" as const, account: "exemple@domaine-test.lu", browser: "Safari", system: "macOS", created_at: "2026-12-26T18:00:00Z" },
  ];
  const debutSession = Date.parse("2026-12-27T08:20:00Z");
  const prec = connexionPrecedente(lignes, " Exemple@Domaine-Test.lu ", debutSession);
  check(
    "connexion precedente : meme compte, reussie, avant la session en cours (ni la session, ni un autre compte, ni un refus)",
    prec?.appareil === "Safari, macOS" && prec.le === "2026-12-26T18:00:00Z" && JSON.stringify(Object.keys(prec)) === JSON.stringify(["appareil", "le"]),
  );
  check(
    "connexion precedente : debut inconnu, la plus recente est la session en cours ; aucune, « Aucune connexion precedente »",
    connexionPrecedente(lignes, "exemple@domaine-test.lu", null)?.le === "2026-12-26T18:00:00Z" && connexionPrecedente(lignes.slice(0, 2), "exemple@domaine-test.lu", debutSession) === null &&
      JSON.parse(read("messages/fr.json")).admin_menu.precedente_aucune === "Aucune connexion précédente",
  );
  check(
    "connexion precedente : appareil et heure seulement, jamais d'adresse IP ni d'empreinte reseau",
    /select\("created_at,result,account,browser,system"\)/.test(msCode) && !/\bip\b|network_hash|device_hash|country/i.test(msCode) && /\.eq\("account", email\)/.test(msCode),
  );
  check(
    "bouton du compte : nom de l'administrateur connecte (profil, sinon adresse), aucun nom ecrit en dur",
    nomDuCompte({ email: "exemple@domaine-test.lu", user_metadata: { full_name: "Nom Exemple" } }) === "Nom Exemple" && nomDuCompte({ email: "exemple@domaine-test.lu", user_metadata: {} }) === "exemple@domaine-test.lu" &&
      ["fr", "en", "de"].every((l) => { const m = JSON.parse(read(`messages/${l}.json`)).admin_menu; return m.compte_bouton.includes("{nom}") && !/Julien|Brebion/.test(JSON.stringify(m)); }) &&
      /t\("compte_bouton", \{ nom: compte \}\)/.test(am) && /compte=\{nomDuCompte\(user\)\}/.test(read("app/admin/layout.tsx")),
  );
  check(
    "voyant : le compte connecte et le debut de sa session sont passes au chargement et au rafraichissement",
    /chargerEtatSecurite\(\{ email: user\.email, debutMs: debutDeSession\(aal\?\.currentAuthenticationMethods\) \}\)/.test(read("app/admin/layout.tsx")) &&
      /chargerEtatSecurite\(\{ email: admin\.user\.email, debutMs \}\)/.test(read("app/admin/nav-actions.ts")),
  );

  // ------------------------------------------------------- enregistrement
  let appels = 0;
  const espion = { from: () => { appels++; return { upsert: async () => ({ error: null }) }; } } as never;
  const sansSession = await enregistrerMenu({ ok: false }, base);
  check("enregistrement : refuse sans session admin, rien n'est ecrit", !sansSession.ok && sansSession.raison === "session" && appels === 0);
  let ligne: Record<string, unknown> | null = null;
  const espion2 = { from: (t: string) => ({ upsert: async (row: Record<string, unknown>, o: unknown) => { ligne = { t, ...row, o }; return { error: null }; } }) } as never;
  const avecSession = await enregistrerMenu({ ok: true, supabase: espion2, user: { id: "11111111-1111-1111-1111-111111111111" } as never }, renomme);
  const l = ligne as Record<string, unknown> | null;
  check("enregistrement : seule la ligne de l'utilisateur connecte, table admin_menu_preferences", avecSession.ok && l?.t === "admin_menu_preferences" && l.user_id === "11111111-1111-1111-1111-111111111111" && JSON.stringify(l.o) === JSON.stringify({ onConflict: "user_id" }));
  const invalide = await enregistrerMenu({ ok: true, supabase: espion, user: { id: "1" } as never }, html);
  check("enregistrement : disposition invalide refusee avant toute ecriture", !invalide.ok && invalide.raison === "invalide" && appels === 0);
  const manque = await enregistrerMenu({ ok: true, supabase: { from: () => ({ upsert: async () => ({ error: { code: "42P01" } }) }) } as never, user: { id: "1" } as never }, base);
  check("enregistrement : table absente (SQL 69 pas lance) sans erreur, « indisponible »", !manque.ok && manque.raison === "indisponible");
  const action = read("app/admin/menu-actions.ts");
  check("action d'enregistrement : requireAdmin en tete, puis enregistrerMenu", /export async function enregistrerMenuAction\(disposition: unknown\)[^{]*\{\s*const admin = await requireAdmin\(\);\s*return enregistrerMenu\(admin, disposition\);\s*\}/.test(action));
  check("lecture et ecriture avec la session de l'administrateur, jamais la cle de service", !/supabaseService|service/.test(read("lib/admin/menu-prefs.ts").replace(/\/\/.*$/gm, "")) && /chargerMenu\(supabase, user\.id\)/.test(read("app/admin/layout.tsx")));
  check("ancien rangement retire (plus d'action d'ordre du menu)", !/saveNavOrderAction/.test(read("app/admin/nav-actions.ts")) && !/Ranger le menu/.test(JSON.stringify(JSON.parse(read("messages/fr.json")).admin_menu)));
  check("personnalisation : dnd-kit souris, doigt avec delai, clavier", /MouseSensor/.test(perso) && /TouchSensor, \{ activationConstraint: \{ delay: \d+/.test(perso) && /useSensor\(KeyboardSensor, \{\s*coordinateGetter: sortableKeyboardCoordinates,/.test(perso));
  check(
    "personnalisation : collision utilisee (espaces entre eux par closestCenter ; pages sous le pointeur, sinon closestCorners) et zone de chaque espace pour y poser une page",
    /collisionDetection=\{collision\}/.test(perso) &&
      /if \(sorte\(args\.active\.id\) === "e:"\) return closestCenter\(/.test(perso) && /const sous = pointerWithin\(\{ \.\.\.args, droppableContainers: cibles \}\);/.test(perso) &&
      /return closestCorners\(\{ \.\.\.args, droppableContainers: cibles \}\);/.test(perso) &&
      /const \{ setNodeRef: setZone \} = useDroppable\(\{ id: `c:\$\{espace\.id\}` \}\);/.test(perso) && /<ul ref=\{setZone\} className="km-perso-pages">/.test(perso),
  );
  check("personnalisation : texte « Enregistrement pas encore disponible » sans la table", JSON.parse(read("messages/fr.json")).admin_menu.indisponible === "Enregistrement pas encore disponible" && /!disponible \?/.test(perso));

  // ------------------------------- glisser-deposer : decisionLacher (1C, 27/12)
  // Seule regle du lacher, utilisee par le composant : ces controles echouent
  // si le rectangle du menu ou l'absence de cible etaient de nouveau ignores.
  const rect = { left: 0, top: 0, right: 260, bottom: 800 };
  const dedans = { x: 120, y: 300 };
  const dehors = { x: 700, y: 300 };
  const memeTexte = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
  const placeLeads = base.espaces.find((e) => e.id === "clients")!.pages.indexOf("clients.leads");
  // a) Pointeur hors du rectangle, avec une cible : la copie de depart revient.
  const visee = lacherVise(base, "p:clients.leads", "p:biens.mandats");
  check(
    "lacher : pointeur hors du rectangle du menu, meme avec une cible, donne la copie de depart",
    visee !== null && memeTexte(decisionLacher(base, base, dehors, rect, visee), base),
  );
  // b) Pointeur dans le rectangle, avec une cible : le deplacement est applique.
  const posee = decisionLacher(base, base, dedans, rect, visee);
  check(
    "lacher : pointeur dans le menu avec une cible donne la nouvelle disposition",
    !memeTexte(posee, base) && espaceDans(posee, "clients.leads")?.id === "biens" && validerDisposition(posee).ok,
  );
  // c) Pas de cible : la copie de depart revient, pointeur dedans ou dehors.
  const survol = deplacerPage(copie(base), "clients.leads", "biens", 1);
  check(
    "lacher : sans cible, la copie de depart revient",
    lacherVise(survol, "p:clients.leads", null) === null && memeTexte(decisionLacher(base, survol, dedans, rect, lacherVise(survol, "p:clients.leads", null)), base),
  );
  // d) Page passee par un autre espace pendant le survol, puis lachee dehors.
  const viseeSurvol = lacherVise(survol, "p:clients.leads", "c:biens");
  const revenue = decisionLacher(base, survol, dehors, rect, viseeSurvol);
  check(
    "lacher : page passee par un autre espace puis lachee hors du menu, revenue a sa place d'origine",
    survol.espaces.find((e) => e.id === "biens")!.pages[1] === "clients.leads" && viseeSurvol !== null && memeTexte(revenue, base) &&
      revenue.espaces.find((e) => e.id === "clients")!.pages.indexOf("clients.leads") === placeLeads,
  );
  check("lacher : bord du rectangle compte comme dans le menu", pointeurDansMenu({ x: 260, y: 0 }, rect) && !pointeurDansMenu({ x: 261, y: 0 }, rect) && !pointeurDansMenu(dedans, null));
  // Dernier survol : la cible finale est lue dans la disposition la plus recente.
  check(
    "lacher : la cible finale est calculee sur la disposition la plus recente (page deja passee dans l'autre espace)",
    memeTexte(lacherVise(survol, "p:clients.leads", "p:clients.leads"), { sorte: "page", page: "clients.leads", espace: "biens", index: 1 }),
  );
  // Deplacement au clavier d'une page vers un autre espace : la fleche fait
  // passer la page dans l'espace suivant (survol), Espace ou Entree la pose.
  // Au clavier, pas de pointeur : seule la cible compte.
  const avantClavier = copie(base);
  const pendant = deplacerPage(avantClavier, "biens.mandats", "clients", 0);
  const pose = decisionLacher(avantClavier, pendant, null, rect, lacherVise(pendant, "p:biens.mandats", "p:biens.mandats"));
  const vPose = validerDisposition(pose);
  const mandats = resoudre(vPose.ok ? vPose.disposition : null).flatMap((e) => e.pages.map((p) => ({ espace: e.id, p }))).find((x) => x.p.page.id === "biens.mandats");
  check(
    "clavier : une page passe d'un espace a un autre, une seule fois, a la place visee, adresse inchangee",
    vPose.ok && mandats?.espace === "clients" && pose.espaces.find((e) => e.id === "clients")!.pages[0] === "biens.mandats" && !pose.espaces.find((e) => e.id === "biens")!.pages.includes("biens.mandats") &&
      mandats.p.page.href === "/admin/mandats" && pose.espaces.flatMap((e) => e.pages).length === base.espaces.flatMap((e) => e.pages).length,
  );
  // Echap : la vraie fonction d'annulation du composant (annulerGlisser).
  check("clavier : Echap pendant le deplacement rend la disposition d'avant (annulerGlisser)", memeTexte(annulerGlisser(avantClavier, pendant), base) && memeTexte(annulerGlisser(null, pendant), pendant));
  check(
    "composant : decisionLacher decide seule au lacher (cible de l'evenement, disposition la plus recente, pointeur, rectangle de la liste) ; Echap passe par annulerGlisser",
    /remplacer\(decisionLacher\(copie, courante, p, rect, lacherVise\(courante, active\.id, over\?\.id \?\? null\)\)\);/.test(perso) &&
      /const rect = liste\.current\?\.getBoundingClientRect\(\) \?\? null;/.test(perso) && /<ul ref=\{liste\} className="km-perso-liste">/.test(perso) &&
      /const courante = pendantGlisser\.current \?\? brouillon;/.test(perso) && /pendantGlisser\.current = suivante;/.test(perso) &&
      /onDragEnd=\{aLaFin\}/.test(perso) && /onDragCancel=\{aLAnnulation\}/.test(perso) && /remplacer\(annulerGlisser\(copie, brouillon\)\);/.test(perso) &&
      /addEventListener\("mousemove", suivre/.test(perso) && /addEventListener\("touchmove", suivre/.test(perso) && !/finGlisserPage/.test(perso),
  );
  check(
    "clavier : seuls Echap (annule) et Espace ou Entree (pose) terminent le glisser ; Tab bloque pendant le glisser",
    /keyboardCodes: \{ start: \[KeyboardCode\.Space, KeyboardCode\.Enter\], cancel: \[KeyboardCode\.Esc\], end: \[KeyboardCode\.Space, KeyboardCode\.Enter\] \}/.test(perso) &&
      /if \(e\.key !== "Tab"\) return;\s*e\.preventDefault\(\);\s*e\.stopPropagation\(\);/.test(perso) && /addEventListener\("keydown", bloquerTab, \{ capture: true \}\)/.test(perso),
  );
  // Correction 2 et 3 : tiroir du telephone.
  const mob = read("components/admin/AdminMobileNav.tsx");
  const prov = read("components/admin/AdminNavProvider.tsx");
  check(
    "tiroir : Echap deja utilise par un glisser ne ferme pas le tiroir ; personnalisation gardee a la fermeture",
    /if \(!e\.defaultPrevented && !glisse\)/.test(mob) && /useState<Disposition \| null>\(null\)/.test(prov) && /brouillon: enCours, setBrouillon \} = useAdminNav\(\)/.test(perso) && !/useState<Disposition>\(/.test(perso),
  );
  check(
    "tiroir : Tab reste dans le tiroir (boucle), le curseur revient sur le bouton Menu a la fermeture",
    /if \(e\.key !== "Tab"\) return;/.test(mob) && /dernier\.focus\(\)/.test(mob) && /premier\.focus\(\)/.test(mob) && /ref=\{menuRef\}/.test(mob) && /setOpen\(false\);\s*menuRef\.current\?\.focus\(\);/.test(mob),
  );
  check(
    "tiroir ferme par un changement de page : le curseur va sur le titre de la nouvelle page, pas sur le bouton Menu",
    /if \(open\) setVersTitre\(\(n\) => n \+ 1\);\s*setOpen\(false\);/.test(mob) && /querySelector<HTMLElement>\("\[data-admin-mobile-title\]"\)\?\.focus\(/.test(mob) && /data-admin-mobile-title tabIndex=\{-1\}/.test(mob),
  );

  // ---------------------------------------------- SQL 69 (fichier seulement)
  const sql = read("supabase/manual/69_menu_admin.sql");
  const corps = sql.slice(0, sql.indexOf("COMMIT;"));
  check(
    "SQL 69 : table, RLS, select insert update sur sa ligne, aucune suppression, rien pour anon",
    /^BEGIN;/m.test(sql) && /user_id uuid PRIMARY KEY REFERENCES auth\.users\(id\) ON DELETE CASCADE/.test(corps) && /layout jsonb NOT NULL/.test(corps) && /ENABLE ROW LEVEL SECURITY/.test(corps) &&
      (corps.match(/user_id = \(SELECT auth\.uid\(\)\)/g) ?? []).length === 4 && !/FOR (DELETE|ALL)/.test(corps) && /REVOKE ALL ON TABLE public\.admin_menu_preferences FROM anon;/.test(corps) &&
      /GRANT SELECT, INSERT, UPDATE ON TABLE public\.admin_menu_preferences TO authenticated;/.test(corps) && !/GRANT[^;]*\banon\b/.test(corps) && /'present' ELSE 'absent'/.test(sql.slice(sql.indexOf("COMMIT;"))),
  );

  // ------------------------------------------------ protection des noms
  const fr = JSON.parse(read("messages/fr.json")).admin_protection_noms as Record<string, string>;
  const SECRETS: Record<number, string[]> = {
    1: ["Client", "Exemple"],
    2: ["000 000 001"],
    3: ["exemple1@domaine-test.lu"],
    4: ["LU00", "0000 0000 0000 0000"],
    5: ["1 rue de l'Exemple", "rue de l'Exemple"],
    6: ["01/01/1900"],
    7: ["Exemple"],
    8: ["Testmuller"],
  };
  const ordinaire = (s: string) => s.replace(/[\u00a0\u202f]/g, " ");
  const ex = Object.fromEntries(Object.entries(fr).map(([k, v]) => [k, ordinaire(v)]));
  let vocabulaire: ReadonlyMap<string, string> | undefined;
  try {
    vocabulaire = await vocabulaireDuSite();
  } catch {
    vocabulaire = undefined;
  }
  const consoleAvant = { log: console.log, error: console.error, warn: console.warn, info: console.info };
  let ecrits = 0;
  console.log = console.error = console.warn = console.info = () => { ecrits++; };
  const fuites: string[] = [];
  let tousBloques = true;
  try {
    for (let n = 1; n <= 8; n++) {
      // Telle qu'affichee (espaces insecables), puis telle qu'on la tape.
      for (const phrase of [fr[`exemple_${n}`], ordinaire(fr[`exemple_${n}`])]) {
        const res = testerProtection(phrase, indexerContacts([]), vocabulaire);
        const vu = ordinaire(texteVuParIA(res, (x) => x));
        if (!res.bloque) tousBloques = false;
        for (const s of SECRETS[n]) if (vu.includes(s)) fuites.push(`phrase ${n}`);
      }
    }
    // Nom d'un contact de la base (index fictif, en memoire) : masque meme sans formule.
    const contact = texteVuParIA(testerProtection("Le dossier de Contactfictif est pret.", indexerContacts([{ prenom: "Exemple", nom: "Contactfictif" }]), vocabulaire), (x) => x);
    if (contact.includes("Contactfictif")) fuites.push("contact de la base");
  } finally {
    Object.assign(console, consoleAvant);
  }
  check("protection des noms : sur les 8 phrases d'essai, aucune donnee fictive en clair, chacune bloquee", fuites.length === 0 && tousBloques, fuites.join(", "));
  check("protection des noms : les phrases d'essai sont celles de la mission (donnees visiblement fausses)",
    ex.exemple_1.includes("Client Exemple 1") && ex.exemple_2.includes("+352 000 000 001") && ex.exemple_3.includes("exemple1@domaine-test.lu") && ex.exemple_4.includes("LU00 0000 0000 0000 0000") && ex.exemple_5.includes("1 rue de l'Exemple") && ex.exemple_5.includes("L-0000 Exempleville") && /naissance/.test(ex.exemple_6) && ex.exemple_7.includes("Je vous présente Monsieur Exemple"));
  const neutre = testerProtection("Je cherche une maison avec jardin à Dudelange.", indexerContacts([]), vocabulaire);
  check("protection des noms : un texte sans donnee n'est pas masque", !neutre.bloque && texteVuParIA(neutre, (x) => x) === "Je cherche une maison avec jardin à Dudelange.");
  check("protection des noms : aucun journal pendant le test", ecrits === 0, `${ecrits} ecriture(s) dans la console`);
  const fichiers = ["app/admin/conformite/protection-des-noms/actions.ts", "app/admin/conformite/protection-des-noms/page.tsx", "app/admin/conformite/protection-des-noms/_components/TestProtection.tsx", "lib/ia/test-protection.ts", "lib/ia/test-protection-types.ts"];
  const code = fichiers.map((f) => read(f).replace(/\/\/.*$/gm, "").replace(/\/\*[\s\S]*?\*\//g, "")).join("\n");
  check(
    "protection des noms : n'ecrit rien (aucun insert, update, upsert, journal, stockage local, envoi)",
    !/\.(insert|update|upsert|delete|rpc)\(|\.from\(|console\.|localStorage|sessionStorage|fetch\(|sendMail|recordClaude|journal/i.test(code),
  );
  const act = read("app/admin/conformite/protection-des-noms/actions.ts");
  check(
    "protection des noms : aucune IA appelee (ni passerelle, ni client Claude, ni Mistral), garde admin en tete",
    !/passerelle|lib\/claude|mistral|anthropic|preparerEnvoi|appelerIA/i.test(code) &&
      /export async function testerProtectionAction\(texte: unknown\)[^{]*\{\s*const admin = await requireAdmin\(\);\s*if \(!admin\.ok\) return/.test(act) &&
      /await requireAdminPage\(\)/.test(read("app/admin/conformite/protection-des-noms/page.tsx")),
  );
  check("protection des noms : le navigateur ne charge pas le code des barrieres", !/lib\/ia\/(barrieres|nettoyage|contacts-base|test-protection)"/.test(read("app/admin/conformite/protection-des-noms/_components/TestProtection.tsx")));

  // ---------------------------------------------------- textes ajoutes
  const textes = ["fr", "en", "de"].flatMap((l) => {
    const m = JSON.parse(read(`messages/${l}.json`));
    return [...Object.values(m.admin_menu as Record<string, string>), ...Object.values(m.admin_protection_noms as Record<string, string>)];
  });
  const nouveaux = [
    "components/admin/admin-menu.ts", "components/admin/menu/AdminMenu.tsx", "components/admin/menu/MenuPersonnalisation.tsx", "components/admin/menu/noms.ts",
    "components/admin/AdminSidebar.tsx", "components/admin/AdminMobileNav.tsx", "lib/admin/menu-disposition.ts", "lib/admin/menu-prefs.ts", "lib/admin/menu-securite.ts",
    "app/admin/admin-menu.css", "supabase/manual/69_menu_admin.sql", "scripts/test-fuites.mjs", "docs/menu-admin/inventaire.md", ...fichiers,
  ];
  const tirets = [...textes.filter((x) => /[\u2013\u2014]/.test(x)), ...nouveaux.filter((f) => /[\u2013\u2014]/.test(read(f)))];
  check("textes ajoutes : aucun tiret long ni tiret moyen", tirets.length === 0, tirets.slice(0, 5).join(" ; "));
  const css = read("app/admin/admin-menu.css") + read("app/admin/conformite/protection-des-noms/protection.css");
  check("styles du menu et de la page : jamais de texte coupe (ni points de suspension, ni une seule ligne forcee)", !/text-overflow|line-clamp|-webkit-line-clamp/.test(css) && !/truncate|line-clamp/.test(am + perso + read("components/admin/AdminMobileNav.tsx")));
  // Correction 5 (27/12) : palette stricte, aucune autre couleur (ni vert, ni rouge), commentaires exclus.
  const cssCode = css.replace(/\/\*[\s\S]*?\*\//g, "");
  const couleurs = [...new Set((cssCode.match(/#[0-9A-Fa-f]{3,8}\b/g) ?? []).map((c) => c.toUpperCase()))];
  const permises = ["#1F221A", "#F0E6CC", "#E0AF6E", "#FAF5E9"];
  const autres = cssCode.match(/\b(rgba?|hsla?|hwb|lab|lch|oklab|oklch)\(|(?<![\w-])(red|green|white|black|blue|orange|yellow|gray|grey|crimson|tomato)(?![\w-])/gi) ?? [];
  check(
    "styles du menu et de la page de test : seulement sapin, creme, cuivre, blanc chaud (et leurs melanges)",
    couleurs.every((c) => permises.includes(c)) && autres.length === 0 && !/--km-(vert|rouge)/.test(cssCode),
    [...couleurs.filter((c) => !permises.includes(c)), ...autres].join(", "),
  );
  const badge = read("components/admin/NavBadge.tsx");
  const regle = (sel: string) => (cssCode.match(new RegExp(`${sel.replace(/[[\]().="-]/g, "\\$&")} \\{([^}]*)\\}`)) ?? [])[1] ?? "";
  check(
    "pastilles : fond cuivre, chiffre sapin, plus de rouge ni de blanc",
    /km-pastille/.test(badge) && !/bg-red-|text-white|ring-bg/.test(badge + mob) && /background: var\(--km-cuivre\)/.test(regle("body[data-admin] .km-pastille")) && /color: var\(--km-sapin\)/.test(regle("body[data-admin] .km-pastille")),
  );
  check(
    "voyant : normal point sapin a anneau creme ; alerte fond cuivre, texte sapin, mot Alerte et nombre ecrits ; inconnu point creux a bord sapin",
    /background: var\(--km-sapin\); box-shadow: 0 0 0 3px var\(--km-creme\)/.test(regle('body[data-admin] .km-point[data-etat="ok"]')) &&
      /background: var\(--km-cuivre\); color: var\(--km-sapin\)/.test(regle('body[data-admin] .km-voyant[data-etat="alerte"]')) &&
      /border: 2px solid var\(--km-sapin\); background: transparent/.test(regle('body[data-admin] .km-point[data-etat="inconnu"]')) &&
      JSON.parse(read("messages/fr.json")).admin_menu.securite_alerte.startsWith("Alerte") && /securite\.etat === "alerte" \? <span className="km-voyant-detail">\{t\("securite_alertes", \{ count: securite\.alertes \}\)\}/.test(am),
  );
  check(
    "filet de droite du menu identique dans tous les themes ; bouton Tester desactive visible",
    !/\[data-admin-sidebar\][^{]*\{[^}]*border-right/.test(read("app/admin/admin-theme.css")) && /border-right: 1px solid var\(--km-filet\)/.test(cssCode) &&
      /\.kp-bouton:disabled \{ opacity: 0\.7; cursor: not-allowed; \}/.test(cssCode),
  );
  // 1C (27/12) : titre, introduction et fond de la page de test dans la palette, quel que soit le theme.
  const pcss = read("app/admin/conformite/protection-des-noms/protection.css");
  check(
    "page de test : titre et introduction en sapin exact, fond blanc chaud, imposes sur le theme ; commentaire de contraste juste (5,22)",
    /\.kp-page \.k-h1 \{ color: #1F221A !important; \}/.test(pcss) && /\.kp-page \.k-sub \{ color: #1F221A !important; \}/.test(pcss) &&
      /main\[data-admin-main\]:has\(> \.kp-page\) \{ background: #FAF5E9 !important; \}/.test(pcss) && /5,22 sur\s+blanc chaud/.test(pcss) && !/5,26/.test(pcss) &&
      /className="k-page kp-page"/.test(read("app/admin/conformite/protection-des-noms/page.tsx")),
  );
  // Correction 9 : textes du raccourci et des crochets passes par les traductions ; accessibilite.
  const tp = read("app/admin/conformite/protection-des-noms/_components/TestProtection.tsx");
  check(
    "textes : raccourci et crochets passes par les traductions (fr, en, de), kbd sans aria-label, bloc fixe dans un repere de navigation",
    !/"⌘K"|"Ctrl\+K"/.test(am) && /t\("raccourci_mac"\)/.test(am) && !/<kbd[^>]*aria-label/.test(am) && /<nav className="km-fixe" aria-label=\{t\("navigation_compte"\)\}/.test(am) &&
      !/>\s*\[\s*</.test(tp) && /t\("masque", \{ raison: raison\(m\.raison\) \}\)/.test(tp) &&
      ["fr", "en", "de"].every((l) => { const m = JSON.parse(read(`messages/${l}.json`)); return !!m.admin_menu.raccourci_mac && !!m.admin_menu.raccourci_autre && !!m.admin_menu.navigation_compte && m.admin_protection_noms.masque === "[{raison}]"; }),
  );
  check("styles : zones de toucher de 44 px", (read("app/admin/admin-menu.css").match(/min-height: 44px|height: 44px/g) ?? []).length >= 8);

  // Menu affiche depuis le 28 dec. 2026 : dix rubriques, memes exigences.
  await controlesMenuRubriques(check, read);
}
