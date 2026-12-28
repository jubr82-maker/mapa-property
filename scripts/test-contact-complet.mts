// Contact complet (dec. 2026) : tests indispensables du chantier « contact
// complet, controles automatiques, pack en un bouton ». Sans reseau : fausse
// base en memoire (test-helpers/fake-supabase.ts), faux Next (fake-next.ts).
//   - classement automatique des correspondances de sanctions ;
//   - validation impossible tant qu'une ligne est orange ;
//   - contenu du pack pour les roles, personne et societe ;
//   - aucun nom en clair dans les journaux ni dans la base ;
//   - objet de l'e-mail au ministere sans nom.
// Lancement : node --import tsx scripts/test-contact-complet.mts
import { as } from "./test-helpers/fake-next";
import { installFakeSupabase } from "./test-helpers/fake-supabase";
import { strict as assert } from "node:assert";
import { randomBytes, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

process.env.FIELD_ENCRYPTION_KEY = randomBytes(32).toString("base64");

let reussis = 0;
let echecs = 0;
const test = async (nom: string, fn: () => void | Promise<void>) => {
  try {
    await fn();
    reussis++;
    console.log(`OK   ${nom}`);
  } catch (e) {
    echecs++;
    console.log(`FAIL ${nom}\n     ${e instanceof Error ? e.message : String(e)}`);
  }
};
const racine = join(import.meta.dirname, "..");
const lire = (p: string) => readFileSync(join(racine, p), "utf8");
const charger = <T,>(f: string) => import(pathToFileURL(join(racine, f)).href) as Promise<T>;

// Journaux captures : aucun nom de client ne doit y passer.
const sortie: string[] = [];
for (const k of ["log", "error", "warn", "info"] as const) {
  const base = console[k].bind(console);
  console[k] = (...a: unknown[]) => {
    sortie.push(a.map((x) => (typeof x === "string" ? x : JSON.stringify(x))).join(" "));
    if (k === "log") base(...a);
  };
}

type Ligne = Record<string, unknown>;
const db = installFakeSupabase({
  crm_contacts: [],
  crm_historique: [],
  crm_controles: [],
  crm_sanctions_revues: [],
  crm_controles_manuels: [],
  crm_validations: [],
  crm_parties: [],
  kyc_dossiers: [],
  journal_acces_conformite: [],
  sanctions_listes: [
    { id: "l-ue", liste: "ue", version: "2026-12-11", active: true },
    { id: "l-onu", liste: "onu", version: "2026-12-11", active: true },
  ],
  sanctions_entrees: [],
});
let numero = 100;
const fetchBase = globalThis.fetch;
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url);
  const methode = (init?.method ?? "GET").toUpperCase();
  if (methode === "POST" && init?.body && /\/rest\/v1\/(crm_contacts|crm_historique|crm_controles|crm_validations)$/.test(url.pathname)) {
    const table = url.pathname.split("/").pop();
    const ajout = (r: Ligne): Ligne =>
      table === "crm_contacts"
        ? { id: randomUUID(), reference: `C-2026-${String(++numero).padStart(4, "0")}`, cree_le: new Date().toISOString(), roles: [], types_bien: [], communes: [], options_bien: [], vend_types_bien: [], fusionne_dans: null, ...r }
        : { id: randomUUID(), ...r };
    const corps = JSON.parse(String(init.body));
    init = { ...init, body: JSON.stringify(Array.isArray(corps) ? corps.map(ajout) : ajout(corps)) };
  }
  return fetchBase(input, init);
}) as typeof fetch;

const R = await charger<typeof import("../lib/crm/controles-regles")>("lib/crm/controles-regles.ts");
const P = await charger<typeof import("../lib/crm/pack-choix")>("lib/crm/pack-choix.ts");
const C = await charger<typeof import("../lib/crm/contacts")>("lib/crm/contacts.ts");
const K = await charger<typeof import("../lib/crm/controles")>("lib/crm/controles.ts");
const PK = await charger<typeof import("../lib/crm/pack")>("lib/crm/pack.ts");
const A = await charger<typeof import("../app/admin/contacts/controles-actions")>("app/admin/contacts/controles-actions.ts");
const { supabaseService } = await charger<typeof import("../lib/supabase-service")>("lib/supabase-service.ts");
const svc = supabaseService();
const QUI = "exemple154@domaine-test.lu";
// Audit A44 (28 dec. 2026) : la vraie notice est refusee tant que sa phrase
// d'hebergement est a valider. Phrase inventee ici ; le refus est controle plus bas.
const H = await charger<typeof import("./test-helpers/hebergement-fictif")>("scripts/test-helpers/hebergement-fictif.ts");
H.poserHebergementFictif();

// ---------------------------------------------------------------------------
// 1. Sanctions : classement automatique
// ---------------------------------------------------------------------------
await test("sanctions : date de naissance differente -> faux positif automatique", () => {
  const r = R.classerCorrespondance({ date_naissance: "1980-05-12", nationalites: ["LU"] }, { dates_naissance: ["1961-02-03"], nationalites: [] });
  assert.equal(r.decision, "faux_positif");
  assert.equal(r.decision === "faux_positif" && r.motif, "date_naissance_differente");
});

await test("sanctions : nationalite connue absente de l'entree -> faux positif automatique", () => {
  const classer = (dates_naissance: string[]) => R.classerCorrespondance({ date_naissance: "1980-05-12", nationalites: ["LU"] }, { dates_naissance, nationalites: ["Iran (Islamic Republic of)"] });
  const r = classer([]);
  assert.equal(r.decision, "faux_positif");
  assert.equal(r.decision === "faux_positif" && r.motif, "nationalite_differente");
  // Audit I160 : si la date concorde (annee seule comprise), une personne doit regarder.
  assert.equal(classer(["1980"]).decision, "a_examiner");
});

await test("sanctions : date du client inconnue -> « Ajoute la date de naissance »", () => {
  assert.equal(R.classerCorrespondance({ date_naissance: null, nationalites: [] }, { dates_naissance: ["1961-02-03"], nationalites: ["IR"] }).decision, "date_manquante");
});

await test("sanctions : date et nationalite concordantes (ou illisibles) -> a examiner", () => {
  assert.equal(R.classerCorrespondance({ date_naissance: "1961-02-03", nationalites: ["IR"] }, { dates_naissance: ["1961-02-03"], nationalites: ["IR"] }).decision, "a_examiner");
  assert.equal(R.classerCorrespondance({ date_naissance: "1961-02-03", nationalites: ["IR"] }, { dates_naissance: ["vers 1961"], nationalites: ["pays inconnu"] }).decision, "a_examiner");
  const l = R.ligneSanctions("sanctions_ue", { disponible: true, version: "v", correspondances: [{ identifiant: "EU.1", score: 0.93, classement: { decision: "a_examiner" }, revue: null }] });
  assert.equal(l.etat, "a_faire");
  const c = R.ligneSanctions("sanctions_ue", { disponible: true, version: "v", correspondances: [{ identifiant: "EU.1", score: 0.93, classement: { decision: "a_examiner" }, revue: "confirme" }] });
  assert.equal(c.etat, "bloquant");
});

// ---------------------------------------------------------------------------
// 2. Validation impossible tant qu'une ligne est orange
// ---------------------------------------------------------------------------
await test("validation : regle pure, une seule ligne orange ou rouge suffit a bloquer", () => {
  const ok = (code: string) => ({ code, etat: "ok", raison: "x" }) as import("../lib/crm/controles-regles").LigneControle;
  const toutVert = ["sanctions_ue", "sanctions_onu", "sanctions_lu", "pays_risque", "ppe", "piece", "presse", "fiche"].map(ok);
  assert.ok(R.validationPossible(toutVert));
  assert.ok(!R.validationPossible([]));
  assert.ok(!R.validationPossible([...toutVert, { code: "presse", etat: "a_faire", raison: "a_faire" }]));
  assert.ok(!R.validationPossible([...toutVert, { code: "piece", etat: "bloquant", raison: "expiree" }]));
});

const NOM = "Zorglubovicz";
const PRENOM = "Anastasiya";
const NAISSANCE = "Kwiatkowskaya";
const NOTE = "Quixoplanetaire";
const ficheComplete = {
  civilite: "madame", nom_naissance: NAISSANCE, prenoms: [PRENOM, "Maria"], date_naissance: "1984-03-14", ville_naissance: "Esch-sur-Alzette", pays_naissance: "LU",
  nationalites: ["LU"], etat_civil: "celibataire", profession: "Architecte", secteur: "independant", piece_type: "passeport", piece_numero: "PX1234567", piece_pays: "LU",
  piece_expiration: "2031-01-01", origine_fonds: "epargne", banque: "Banque test", banque_pays: "LU", ppe_reponse: "non",
};
let ref = "";

await test("validation : contact incomplet -> « Client valide » refuse, rien au registre", async () => {
  const r = await C.enregistrerContact(svc, QUI, { type_contact: "personne_physique", nom: NOM, prenom: PRENOM, telephone: "+352621000010", email: null, langue: "de", roles: ["acheteur"] });
  assert.ok(r.ok, r.ok ? "" : r.erreur);
  ref = r.ok ? r.valeur.reference : "";
  const v = await K.validerClient(svc, QUI, ref, "julien_brebion");
  assert.deepEqual(v, { ok: false, erreur: "controles_pas_verts" });
  assert.equal((db.tables.crm_validations as Ligne[]).length, 0);
  const lignes = (db.tables.crm_controles as Ligne[]).at(-1)!.lignes as { code: string; etat: string }[];
  assert.ok(lignes.some((l) => l.etat === "a_faire"), JSON.stringify(lignes));
  assert.ok(!(db.tables.crm_contacts as Ligne[]).find((c) => c.reference === ref)!.valide_le);
});

await test("validation : fiche complete mais presse orange -> toujours refuse ; puis tout vert -> valide et inscrit", async () => {
  const lu = await C.lireContactParReference(svc, ref);
  assert.ok(lu);
  const c = lu!.contact;
  const m = await C.enregistrerContact(svc, QUI, {
    type_contact: "personne_physique", nom: c.nom, prenom: c.prenom, telephone: c.telephone, email: c.email, langue: "de", roles: ["acheteur"],
    adresse4: { rue: "1 rue de l'Essai", code_postal: "L-3450", ville: "Dudelange", pays: "LU" }, fiche: ficheComplete,
  }, { reference: ref });
  assert.ok(m.ok, m.ok ? "" : m.erreur);
  assert.deepEqual(await K.validerClient(svc, QUI, ref, "julien_brebion"), { ok: false, erreur: "controles_pas_verts" });
  const dernier = (db.tables.crm_controles as Ligne[]).at(-1)!.lignes as { code: string; etat: string }[];
  assert.deepEqual(dernier.filter((l) => l.etat !== "ok").map((l) => l.code), ["presse"]);
  const p = await K.enregistrerManuel(svc, QUI, ref, { controle: "presse", resultat: "rien_trouve", note: `Recherche ${NOTE} faite` });
  assert.ok(p.ok && p.valeur.etat === "ok", JSON.stringify(p));
  assert.deepEqual(await K.validerClient(svc, QUI, ref, "personne_inconnue"), { ok: false, erreur: "valide_par" });
  const v = await K.validerClient(svc, QUI, ref, "frederic_mannis");
  assert.ok(v.ok, JSON.stringify(v));
  assert.equal((db.tables.crm_validations as Ligne[]).length, 1);
  assert.equal((db.tables.crm_contacts as Ligne[]).find((x) => x.reference === ref)!.valide_par, "frederic_mannis");
});

await test("validation : un champ utile modifie retire la validation (alerte) et relance les controles", async () => {
  const lu = (await C.lireContactParReference(svc, ref))!.contact;
  const m = await C.enregistrerContact(svc, QUI, {
    type_contact: "personne_physique", nom: lu.nom, prenom: lu.prenom, telephone: lu.telephone, email: lu.email, langue: "de", roles: ["acheteur"],
    adresse4: lu.adresse4, fiche: { ...ficheComplete, piece_numero: "PX7654321" },
  }, { reference: ref });
  assert.ok(m.ok);
  const r = await K.apresModification(svc, QUI, ref);
  assert.ok(r.validationRetiree, JSON.stringify(r));
  const row = (db.tables.crm_contacts as Ligne[]).find((x) => x.reference === ref)!;
  assert.equal(row.valide_le, null);
  assert.equal(row.validation_retiree_motif, "modification");
});

await test("actions : garde admin avant toute lecture ; visiteur refuse sans toucher la base", async () => {
  const src = lire("app/admin/contacts/controles-actions.ts");
  for (const m of src.matchAll(/export async function (\w+)\s*\(/g)) {
    const corps = src.slice(m.index!);
    const garde = corps.indexOf("requireAdmin()");
    const premiere = Math.min(...["supabaseService()", ".from(", "lireContactParReference("].map((g) => (corps.indexOf(g) < 0 ? Infinity : corps.indexOf(g))));
    assert.ok(garde > 0 && garde < premiere, m[1]);
  }
  as("anonymous");
  db.calls.length = 0;
  for (const r of await Promise.all([A.lancerControlesAction({ reference: ref }), A.validerClientAction({ reference: ref, par: "julien_brebion" }), A.creerPackAction({ reference: ref })])) {
    assert.deepEqual(r, { ok: false, erreur: "interdit" });
  }
  assert.deepEqual(db.calls.filter((c) => /crm_|journal_/.test(c)), []);
});

// ---------------------------------------------------------------------------
// 3. Pack : contenu selon les roles, personne et societe
// ---------------------------------------------------------------------------
await test("pack : 5 roles et une combinaison, personne physique et societe", () => {
  const cas: [string[], string[], string[]][] = [
    [["acheteur"], ["acquereur"], ["preuve_fonds_propres", "origine_apport"]],
    [["investisseur"], ["acquereur"], ["preuve_fonds_propres", "origine_apport"]],
    [["vendeur"], ["vendeur"], ["titre_propriete"]],
    [["bailleur"], ["bailleur"], ["titre_propriete"]],
    [["locataire"], ["locataire"], ["justificatifs_revenus"]],
    [["acheteur", "vendeur"], ["acquereur", "vendeur"], ["preuve_fonds_propres", "titre_propriete"]],
  ];
  for (const type of ["personne_physique", "societe"] as const) {
    for (const [roles, attendus, pieces] of cas) {
      const p = P.choisirPack({ type_contact: type, roles });
      assert.ok(p, `${type} ${roles}`);
      assert.equal(p!.notice, true);
      assert.equal(p!.questionnaire, type === "societe" ? "02_societe" : "01_personne");
      assert.deepEqual(p!.roles, attendus);
      for (const x of ["piece_identite", ...pieces]) assert.ok(p!.pieces.includes(x), `${type} ${roles} ${x}`);
      const soc = ["extrait_rbe", "statuts_coordonnes"].every((x) => p!.pieces.includes(x));
      assert.equal(soc, type === "societe", `${type} ${roles} RBE et statuts`);
    }
  }
  assert.equal(P.choisirPack({ type_contact: "personne_physique", roles: [] }), null);
});

await test("pack : envoye a J.Brebion@mapagroup.org seulement, dans la langue du contact, objet et texte sans nom, historique ecrit", async () => {
  const envois: { to: string; subject: string; text: string; locale?: string }[] = [];
  const r = await PK.creerEtEnvoyerPack(svc, QUI, ref, { envoyer: async (a) => { envois.push(a as never); return { ok: true } as never; } });
  assert.ok(r.ok, JSON.stringify(r));
  assert.equal(envois.length, 1);
  assert.equal(envois[0].to.toLowerCase(), "j.brebion@mapagroup.org");
  assert.equal(envois[0].locale, "de");
  for (const s of [envois[0].subject, envois[0].text]) for (const n of [NOM, PRENOM, NAISSANCE]) assert.ok(!s.includes(n), s);
  assert.ok(envois[0].subject.includes(ref));
  const h = (db.tables.crm_historique as Ligne[]).filter((x) => x.type_echange === "documents_envoyes");
  assert.equal(h.length, 1);
  assert.ok(String(h[0].texte).startsWith("f1:"));
  const refus = await PK.creerEtEnvoyerPack(svc, QUI, ref, { to: "exemple155@domaine-test.lu", envoyer: async () => ({ ok: true }) as never });
  assert.deepEqual(refus, { ok: false, erreur: "destinataire_refuse" });
  H.remettreHebergementReel();
  const provisoire = await PK.creerEtEnvoyerPack(svc, QUI, ref, { envoyer: async (a) => { envois.push(a as never); return { ok: true } as never; } });
  H.poserHebergementFictif();
  assert.ok(!provisoire.ok && provisoire.erreur === "texte_provisoire", "vrai texte a valider : pack refuse");
  assert.equal(envois.length, 1, "rien de plus n'est parti");
});

// ---------------------------------------------------------------------------
// 4. Aucun nom en clair : journaux et base
// ---------------------------------------------------------------------------
await test("aucun nom en clair dans les journaux ni dans la base ; champs personnels chiffres (f1:)", () => {
  const noms = [NOM, PRENOM, NAISSANCE, NOTE, "PX1234567", "PX7654321", "Architecte"];
  for (const l of sortie) for (const n of noms) assert.ok(!l.includes(n), `journal : ${l.slice(0, 120)}`);
  const tout = JSON.stringify(db.tables);
  for (const n of noms) assert.ok(!tout.includes(n), `base : ${n}`);
  const row = (db.tables.crm_contacts as Ligne[]).find((x) => x.reference === ref)!;
  for (const k of ["nom", "prenom", "telephone", "adresse", "adresse_rue", "adresse_code_postal", "adresse_ville", "adresse_pays", "fiche_complete"]) {
    assert.ok(String(row[k]).startsWith("f1:"), k);
  }
  assert.ok(String(row.empreinte_controle).startsWith("h1:"));
  for (const m of db.tables.crm_controles_manuels as Ligne[]) assert.ok(m.note === null || String(m.note).startsWith("f1:"));
});

// ---------------------------------------------------------------------------
// 5. « C'est lui » : objet de l'e-mail sans nom
// ---------------------------------------------------------------------------
await test("e-mail au ministere : objet avec la reference C- seulement, jamais un nom", () => {
  // Audit G10 : objet neutre, lisible sur un telephone verrouille sans rien apprendre.
  assert.equal(R.objetMailSanctions("C-2026-0101"), "MAPA Property, dossier C-2026-0101");
  assert.equal(R.objetMailSanctions(`${PRENOM} ${NOM}`), "MAPA Property");
  assert.ok(!/sanction|correspondance/i.test(R.objetMailSanctions("C-2026-0101")));
  const m = R.mailtoSanctions("C-2026-0101");
  assert.ok(m.startsWith("mailto:sanctions@fi.etat.lu?subject="));
  assert.ok(!/body=|cc=|bcc=/.test(m));
  assert.equal(decodeURIComponent(m.split("subject=")[1]), "MAPA Property, dossier C-2026-0101");
  const ecran = lire("app/admin/contacts/_components/ControlesPanel.tsx");
  assert.ok(/mailtoSanctions\(p\.reference\)/.test(ecran));
  assert.ok(!/lienPresse/.test(lire("lib/crm/controles.ts")), "la recherche de presse se construit dans le navigateur");
});

// ---------------------------------------------------------------------------
// 5 bis. Presse (13 dec. 2026) : choix ferme, lien d'article verifie
// ---------------------------------------------------------------------------
await test("presse : « Rien de negatif » vert avec la date ; « Article negatif » a examiner", () => {
  const ok = R.lignePresse("rien_trouve", "2026-12-13T09:00:00.000Z");
  assert.deepEqual([ok.etat, ok.raison, ok.date], ["ok", "rien_trouve", "2026-12-13T09:00:00.000Z"]);
  const ex = R.lignePresse("a_signaler", "2026-12-13T09:00:00.000Z");
  assert.deepEqual([ex.etat, ex.raison], ["a_faire", "a_examiner"]);
  assert.ok(!R.validationPossible([ex]));
});
await test("presse : lien de l'article verifie comme une adresse web", () => {
  assert.equal(R.lienArticleValide("https://journal-exemple.test/article-1"), "https://journal-exemple.test/article-1");
  for (const v of ["", "rien", "journal.test/article", "ftp://journal.test/a", "javascript:alert(1)", "https://localhost/a", "https://a b.test/x", "https://user:pw@journal.test/a", `https://journal.test/${"a".repeat(2001)}`]) {
    assert.equal(R.lienArticleValide(v), null, v);
  }
});
await test("presse : anciennes notes libres gardees et lisibles", () => {
  assert.deepEqual(R.notePresse("Ancienne remarque saisie a la main"), { lien: null, ancienne: "Ancienne remarque saisie a la main" });
  const n = R.composerNotePresse("https://journal-exemple.test/a", "Ancienne remarque");
  assert.equal(n, "https://journal-exemple.test/a\nAncienne remarque");
  assert.deepEqual(R.notePresse(n), { lien: "https://journal-exemple.test/a", ancienne: "Ancienne remarque" });
  assert.equal(R.composerNotePresse(null, n), "Ancienne remarque", "Rien de negatif apres un article : l'ancienne note reste");
  assert.equal(R.composerNotePresse(null, null), null);
});
await test("presse (serveur) : lien invalide refuse ; lien valide -> a examiner, lien enregistre chiffre", async () => {
  assert.deepEqual(await K.enregistrerManuel(svc, QUI, ref, { controle: "presse", resultat: "a_signaler", note: "pas une adresse" }), { ok: false, erreur: "lien" });
  const r = await K.enregistrerManuel(svc, QUI, ref, { controle: "presse", resultat: "a_signaler", note: "https://journal-exemple.test/article-2" });
  assert.ok(r.ok, JSON.stringify(r));
  const presse = (r.ok ? r.valeur.lignes : []).find((l) => l.code === "presse");
  assert.deepEqual([presse?.etat, presse?.raison], ["a_faire", "a_examiner"]);
  const brut = JSON.stringify((db.tables.crm_controles_manuels as Ligne[]).find((x) => x.controle === "presse"));
  assert.ok(!brut.includes("journal-exemple"), "lien chiffre en base");
  const lu = (await C.lireContactParReference(svc, ref))!.contact;
  const m = (await K.manuelsPourFiche(svc, lu)).find((x) => x.controle === "presse");
  assert.equal(R.notePresse(m?.note).lien, "https://journal-exemple.test/article-2");
  const v = await K.enregistrerManuel(svc, QUI, ref, { controle: "presse", resultat: "rien_trouve", note: null });
  assert.ok(v.ok && (v.valeur.lignes.find((l) => l.code === "presse")?.etat === "ok"));
});
await test("presse (ecran) : deux boutons, un seul champ « Lien de l'article », plus de texte libre, recherche dans le navigateur", () => {
  const ecran = lire("app/admin/contacts/_components/ControlesPanel.tsx");
  const bloc = ecran.slice(ecran.indexOf('if (l.code === "presse")'), ecran.indexOf('if (l.code === "rbe"'));
  assert.ok(/presse_rien_negatif/.test(bloc) && /presse_article_negatif/.test(bloc) && /presse_lien_article/.test(bloc) && /presse_consigne/.test(bloc));
  assert.ok(!/<textarea/.test(bloc), "plus de champ libre");
  assert.equal((bloc.match(/<input/g) ?? []).length, 1);
  assert.ok(/type="url"/.test(bloc) && /window\.open\(lienPresse\(/.test(bloc));
  const fr = JSON.parse(lire("messages/fr.json")).admin_contact_complet;
  assert.equal(fr.presse_consigne, "Ouvre la recherche, regarde la première page. Rien sur des fraudes, du blanchiment, une condamnation ou des sanctions : choisis « Rien de négatif ».");
});
await test("personnes exposees (15 dec. 2026) : recherche Google construite dans le navigateur, requete fixe, consigne au-dessus", () => {
  const u = new URL(R.lienRecherchePpe(" Client ", "Exemple 1"));
  assert.equal(u.origin + u.pathname, "https://www.google.com/search");
  assert.deepEqual([...u.searchParams.keys()], ["q"]);
  assert.equal(u.searchParams.get("q"), `"Client Exemple 1" ministre OR député OR ambassadeur OR juge OR maire OR "conseil d'administration"`);
  assert.ok(!/lienRecherchePpe/.test(lire("lib/crm/controles.ts")), "jamais construite sur le serveur");
  const ecran = lire("app/admin/contacts/_components/ControlesPanel.tsx");
  const bloc = ecran.slice(ecran.indexOf("const action = (l: LigneControle)"), ecran.indexOf("const actionLigne"));
  assert.ok(/window\.open\(lienRecherchePpe\(p\.presse\.prenom, p\.presse\.nom\)/.test(bloc));
  assert.ok(bloc.indexOf("ppe_consigne") < bloc.indexOf("ppe_ouvrir_recherche"), "consigne au-dessus du bouton");
  assert.ok(/l\.etat !== "ok" \? actionLigne\(l\)/.test(bloc), "actions existantes de la ligne inchangees");
  assert.ok(/l\.code === "presse" \|\| l\.code === "ppe"/.test(ecran), "bouton visible aussi quand la ligne est verte");
  const fr = JSON.parse(lire("messages/fr.json")).admin_contact_complet;
  assert.equal(fr.ppe_ouvrir_recherche, "Ouvrir la recherche");
  assert.equal(fr.ppe_consigne, "Ouvre la recherche et regarde la première page. Le résultat et sa preuve en PDF s'enregistrent dans le dossier de conformité du client, ligne « Personnes exposées ».");
  for (const l of ["fr", "en", "de"]) assert.ok(!/cliqu|klick|click/i.test(JSON.parse(lire(`messages/${l}.json`)).admin_contact_complet.ppe_consigne), l);
});

// ---------------------------------------------------------------------------
// 5 ter. Pack sans affaire (15 dec. 2026) : champs du bien proposes dans la
// fenetre ; documents : la saisie, sinon « a preciser » (jamais vide ni invente)
// ---------------------------------------------------------------------------
const { PDFDocument } = await import("pdf-lib");
const { TEXTES } = await charger<typeof import("../lib/conformite/documents/generer")>("lib/conformite/documents/generer.ts");
const PB = await charger<typeof import("../lib/crm/pack-bien")>("lib/crm/pack-bien.ts");
const champsPdf = async (a: { attachments?: { filename: string; content: Buffer }[] }) => {
  const pdf = a.attachments!.find((f) => /Questionnaire.*\.pdf$/.test(f.filename))!;
  const form = (await PDFDocument.load(pdf.content)).getForm();
  return Object.fromEntries(["bien_adresse", "bien_prix", "bien_compromis", "bien_acte", "bien_notaire"].map((k) => [k, form.getFields().some((f) => f.getName() === k) ? form.getTextField(k).getText() ?? "" : null]));
};
const envoyerPack = async (bien?: unknown) => {
  const envois: { attachments?: { filename: string; content: Buffer }[] }[] = [];
  const r = await PK.creerEtEnvoyerPack(svc, QUI, ref, { bien, maintenant: new Date("2026-12-15T10:00:00Z"), envoyer: async (a) => { envois.push(a as never); return { ok: true } as never; } });
  return { r, envois };
};
await test("pack sans affaire : rien saisi -> chaque champ du bien ecrit « a preciser » (jamais vide)", async () => {
  const { r, envois } = await envoyerPack();
  assert.ok(r.ok, JSON.stringify(r));
  const ap = TEXTES[r.ok ? r.valeur.langueDocuments : "fr"].operation.aPreciser;
  const c = await champsPdf(envois[0]);
  for (const k of ["bien_adresse", "bien_prix", "bien_compromis", "bien_acte"]) assert.equal(c[k], ap, k);
  if (c.bien_notaire !== null) assert.equal(c.bien_notaire, ap, "notaire jamais invente");
});
await test("pack sans affaire : la saisie de la fenetre est reprise telle quelle ; un champ laisse « inconnu » -> « a preciser »", async () => {
  const { r, envois } = await envoyerPack({
    adresse: { rue: "1, rue de l'Exemple", code_postal: "8210", ville: "Mamer", pays: "LU" },
    compromisEtat: "signe", dateCompromis: "2026-12-09", actePrecision: null, dateActe: "2027-03-01", prix: "1 250 000",
  });
  assert.ok(r.ok, JSON.stringify(r));
  const l = r.ok ? r.valeur.langueDocuments : "fr";
  const o = TEXTES[l].operation;
  const c = await champsPdf(envois[0]);
  assert.equal(c.bien_adresse, PB.lignesBienSansAffaire(o, { adresse: { rue: "1, rue de l'Exemple", code_postal: "L-8210", ville: "Mamer", pays: "LU" }, compromisEtat: null, dateCompromis: null, actePrecision: null, dateActe: null, prix: null }, l).adresse);
  assert.ok(/L-8210 Mamer/.test(String(c.bien_adresse)), String(c.bien_adresse));
  assert.equal(c.bien_prix, "1 250 000");
  assert.equal(c.bien_compromis, `${o.signeLe} 09/12/2026`);
  assert.equal(c.bien_acte, `${o.auPlusTard} 01/03/2027`, "precision par defaut « au plus tard », comme pour une affaire");
  const partiel = await envoyerPack({ adresse: { rue: "1, rue de l'Exemple", code_postal: null, ville: null, pays: null }, dateCompromis: null, dateActe: null, prix: null });
  assert.ok(partiel.r.ok);
  const p2 = await champsPdf(partiel.envois[0]);
  assert.equal(p2.bien_adresse, o.aPreciser, "adresse incomplete : jamais une partie seule");
  assert.equal(p2.bien_prix, o.aPreciser);
});
await test("pack sans affaire : saisie controlee par le serveur (date, montant, pays, listes fermees)", async () => {
  for (const [bien, erreur] of [
    [{ dateCompromis: "2026-02-30" }, "date"],
    [{ dateActe: "demain" }, "date"],
    [{ prix: "beaucoup" }, "prix"],
    [{ prix: "-5" }, "prix"],
    [{ adresse: { rue: "1, rue de l'Exemple", code_postal: "L-8210", ville: "Mamer", pays: "XX" } }, "adresse_pays"],
    [{ adresse: { rue: "1, rue de l'Exemple", code_postal: "0000", ville: "Mamer", pays: "LU" } }, "adresse_code_postal"],
    [{ dateCompromis: "2026-12-09", compromisEtat: "peut_etre" }, "saisie"],
    [{ dateActe: "2027-03-01", actePrecision: "vers" }, "saisie"],
    ["texte libre", "saisie"],
  ] as const) {
    const { r, envois } = await envoyerPack(bien);
    assert.deepEqual(r, { ok: false, erreur }, JSON.stringify(bien));
    assert.equal(envois.length, 0, "rien envoye");
  }
});
await test("pack d'un contact partie a une affaire : comportement inchange (pas de lignes du bien ajoutees)", async () => {
  const lu = (await C.lireContactParReference(svc, ref))!.contact;
  (db.tables.crm_parties as Ligne[]).push({ id: randomUUID(), contact_id: lu.id, affaire_id: randomUUID() });
  try {
    assert.equal(await PK.aUneAffaire(svc, lu.id), true);
    const { r, envois } = await envoyerPack({ prix: "1 250 000" });
    assert.ok(r.ok);
    const c = await champsPdf(envois[0]);
    assert.ok(c.bien_prix === null || c.bien_prix === "", String(c.bien_prix));
  } finally {
    db.tables.crm_parties = (db.tables.crm_parties as Ligne[]).filter((x) => x.contact_id !== lu.id);
  }
  assert.equal(await PK.aUneAffaire(svc, lu.id), false);
});
await test("pack sans affaire (ecran) : « Creer le pack » ouvre la fenetre des champs manquants avec les champs du bien", () => {
  const ecran = lire("app/admin/contacts/_components/ControlesPanel.tsx");
  assert.ok(/if \(p\.packSansAffaire\) \{[\s\S]{0,80}setFenetreBien\(true\)/.test(ecran));
  assert.ok(/<Fenetre ouverte=\{fenetreBien\} titre=\{ta\("bien\.manquants_titre"\)\}/.test(ecran));
  assert.ok(/seulement=\{\["adresse", "date_compromis", "date_acte", "prix"\]\}/.test(ecran));
  assert.ok(/<BienForm[\s\S]*surValider=\{async/.test(ecran) && /creerPackAction\(\{ reference: p\.reference, bien \}\)/.test(ecran));
  assert.ok(/packSansAffaire: \(await aUneAffaire\(svc, c\.id\)/.test(lire("app/admin/contacts/[ref]/page.tsx")));
  const form = lire("app/admin/affaires/_components/BienForm.tsx");
  assert.ok(/!surValider && !!seulement && vente/.test(form), "pas de notaire ajoute pour un pack sans affaire");
  for (const l of ["fr", "en", "de"]) {
    const m = JSON.parse(lire(`messages/${l}.json`));
    for (const k of ["creer_pack", "creation_pack"]) assert.equal(typeof m.admin_affaires.bien[k], "string", `${l} ${k}`);
    for (const k of ["date", "prix"]) assert.equal(typeof m.admin_contact_complet.erreurs[k], "string", `${l} ${k}`);
  }
  assert.deepEqual([...PB.CHAMPS_PACK_SANS_AFFAIRE], ["adresse", "date_compromis", "date_acte", "prix"]);
});

// ---------------------------------------------------------------------------
// 6. Textes : chaque cle utilisee par les ecrans existe en fr, en et de
// ---------------------------------------------------------------------------
await test("traductions : chaque tc(\"...\") des ecrans existe en fr, en et de (admin_contact_complet)", () => {
  const ecrans = ["ContactForm.tsx", "ControlesPanel.tsx", "FicheView.tsx", "ListeView.tsx"].map((f) => lire(`app/admin/contacts/_components/${f}`)).join("\n");
  const cles = [...new Set([...ecrans.matchAll(/\btc\("([^"]+)"/g)].map((m) => m[1]))];
  assert.ok(cles.length > 80, String(cles.length));
  for (const loc of ["fr", "en", "de"]) {
    const ns = JSON.parse(lire(`messages/${loc}.json`)).admin_contact_complet as Record<string, unknown>;
    for (const c of cles) {
      const v = c.split(".").reduce<unknown>((o, k) => (o && typeof o === "object" ? (o as Record<string, unknown>)[k] : undefined), ns);
      assert.equal(typeof v, "string", `${loc} ${c}`);
      assert.ok(!/[–—]/.test(String(v)), `${loc} ${c} : tiret long ou moyen`);
    }
  }
});

console.log(`\n${reussis} reussi(s), ${echecs} echec(s)`);
process.exit(echecs ? 1 : 0);
