// Controles du menu de l'admin en six espaces et de la page « Tester la
// protection des noms » (27 dec. 2026), appeles par test-security.ts
// (section R). Sans reseau, sans base reelle, sans IA : fonctions pures,
// fausses sessions et lecture des fichiers du depot.
import { ADMIN_NAV_GROUPS } from "../../components/admin/admin-nav";
import { MENU_COMPTE, MENU_ESPACES, MENU_PAGES, MENU_RESPONSABLES, MENU_TOUTES, pageCourante } from "../../components/admin/admin-menu";
import {
  completer,
  dispositionOrigine,
  lireDisposition,
  pourEnregistrer,
  resoudre,
  supprimerGroupe,
  validerDisposition,
  type Disposition,
} from "../../lib/admin/menu-disposition";
import { enregistrerMenu } from "../../lib/admin/menu-prefs";
import { etatSecurite } from "../../lib/admin/menu-securite";
import { testerProtection, texteVuParIA } from "../../lib/ia/test-protection";
import { indexerContacts } from "../../lib/ia/barrieres";
import { vocabulaireDuSite } from "../../lib/ia/vocabulaire";

type Check = (name: string, ok: boolean, detail?: string) => void;

const NOUVELLE_PAGE = "/admin/conformite/protection-des-noms";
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
  check("menu : aucune autre adresse, aucun doublon", menu.length === origine.length + 1 && new Set(menu).size === menu.length, `${menu.length} entrees`);
  check("menu : ids uniques", new Set(MENU_TOUTES.map((p) => p.id)).size === MENU_TOUTES.length);
  check("menu : six espaces dans l'ordre demande", MENU_ESPACES.map((e) => e.id).join(",") === "auj,biens,clients,comm,conf,pilot");
  check("menu : sept pages dans Compte et securite", MENU_COMPTE.length === 7 && MENU_COMPTE.map((p) => p.href).join(",") === "/admin/journal,/admin/alertes-securite,/admin/journal-securite,/admin/connexions,/admin/securite,/admin/settings,/admin/couleurs");
  check("menu : Alertes internes toujours reservee au responsable", MENU_RESPONSABLES.join(",") === "conf.alertes");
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
  check(
    "voyant : memes sources que les pages Alertes securite et Connexions",
    /listerAlertes\(\)/.test(read("lib/admin/menu-securite.ts")) && /loadConnections\(/.test(read("lib/admin/menu-securite.ts")) && /listerAlertes\(\)/.test(read("app/admin/alertes-securite/page.tsx")) && /loadConnections\(/.test(read("app/admin/connexions/page.tsx")),
  );
  const s = etatSecurite({ disponible: true, alertes: [{ resolu_le: null }, { resolu_le: null }, { resolu_le: "2026-12-26T10:00:00Z" }] }, { available: true, rows: [{ result: "refused", browser: "X", system: "Y", created_at: "2026-12-27T09:00:00Z" }, { result: "ok", browser: "Safari", system: "macOS", created_at: "2026-12-27T08:00:00Z" }] });
  check("voyant : rouge avec le nombre d'alertes non traitees, derniere connexion reussie", s.etat === "alerte" && s.alertes === 2 && s.derniere?.appareil === "Safari, macOS" && s.derniere.le === "2026-12-27T08:00:00Z");
  check("voyant : vert sans alerte, neutre si la table manque", etatSecurite({ disponible: true, alertes: [] }, { available: true, rows: [] }).etat === "ok" && etatSecurite({ disponible: false, alertes: [] }, { available: false, rows: [] }).etat === "inconnu");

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
  check("personnalisation : dnd-kit souris, doigt avec delai, clavier", /MouseSensor/.test(perso) && /TouchSensor, \{ activationConstraint: \{ delay: \d+/.test(perso) && /KeyboardSensor, \{ coordinateGetter: sortableKeyboardCoordinates \}/.test(perso));
  check("personnalisation : texte « Enregistrement pas encore disponible » sans la table", JSON.parse(read("messages/fr.json")).admin_menu.indisponible === "Enregistrement pas encore disponible" && /!disponible \?/.test(perso));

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
      const phrase = fr[`exemple_${n}`];
      const res = testerProtection(phrase, indexerContacts([]), vocabulaire);
      const vu = texteVuParIA(res, (x) => x);
      if (!res.bloque) tousBloques = false;
      for (const s of SECRETS[n]) if (vu.includes(s)) fuites.push(`phrase ${n}`);
    }
    // Nom d'un contact de la base (index fictif, en memoire) : masque meme sans formule.
    const contact = texteVuParIA(testerProtection("Le dossier de Contactfictif est pret.", indexerContacts([{ prenom: "Exemple", nom: "Contactfictif" }]), vocabulaire), (x) => x);
    if (contact.includes("Contactfictif")) fuites.push("contact de la base");
  } finally {
    Object.assign(console, consoleAvant);
  }
  check("protection des noms : sur les 8 phrases d'essai, aucune donnee fictive en clair, chacune bloquee", fuites.length === 0 && tousBloques, fuites.join(", "));
  check("protection des noms : les phrases d'essai sont celles de la mission (donnees visiblement fausses)",
    fr.exemple_1.includes("Client Exemple 1") && fr.exemple_2.includes("+352 000 000 001") && fr.exemple_3.includes("exemple1@domaine-test.lu") && fr.exemple_4.includes("LU00 0000 0000 0000 0000") && fr.exemple_5.includes("1 rue de l'Exemple") && fr.exemple_5.includes("L-0000 Exempleville") && /naissance/.test(fr.exemple_6) && fr.exemple_7.includes("Je vous présente Monsieur Exemple"));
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
  const couleurs = [...new Set((css.match(/#[0-9A-Fa-f]{6}\b/g) ?? []).map((c) => c.toUpperCase()))];
  const permises = ["#1F221A", "#F0E6CC", "#E0AF6E", "#FAF5E9", "#2E6B34", "#E5484D"];
  check("styles : palette sapin, creme, cuivre, blanc chaud (et les deux voyants)", couleurs.every((c) => permises.includes(c)), couleurs.filter((c) => !permises.includes(c)).join(", "));
  check("styles : zones de toucher de 44 px", (read("app/admin/admin-menu.css").match(/min-height: 44px|height: 44px/g) ?? []).length >= 8);
}
