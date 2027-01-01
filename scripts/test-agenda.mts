// Agenda de rendez-vous (SQL 94) : regles, heure de Luxembourg, textes
// chiffres, gardes, page, Briefing et conformite avant une signature. Vraies
// pages et vraies actions, fausse base, aucun reseau, donnees inventees.
// Lancement : pnpm test:agenda
import { strict as assert } from "node:assert";
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { as, session } from "./test-helpers/fake-next";
import { installFakeSupabase } from "./test-helpers/fake-supabase";
import { installerPanneLecture } from "./test-helpers/panne-lecture";
import { compteur } from "./test-helpers/compteur";

const { test, fin } = compteur();
const root = join(import.meta.dirname, "..");
const lire = (p: string) => readFileSync(join(root, p), "utf8");
const LANGUES = ["fr", "en", "de"] as const;
type Langue = (typeof LANGUES)[number];
const messages = Object.fromEntries(LANGUES.map((l) => [l, JSON.parse(lire(`messages/${l}.json`))])) as Record<Langue, Record<string, Record<string, string>>>;

// Cle d'essai, tiree au hasard a chaque lancement.
process.env.FIELD_ENCRYPTION_KEY = randomBytes(32).toString("base64");
const db = installFakeSupabase({});
const panne = installerPanneLecture();
const journal: Record<string, unknown>[] = [];
db.rpc.security_journal_add = (a) => void journal.push(a);
const R = await import("../lib/crm/rendez-vous");
const D = await import("../lib/crm/rendez-vous-donnees");
const A = await import("../app/admin/agenda/actions");
const { Agenda } = await import("../components/admin/a27/Agenda");
const { BlocRdvFiche } = await import("../components/admin/a27/BlocRdvFiche");
const { Briefing } = await import("../components/admin/a27/Briefing");
const { chargerBriefing } = await import("../lib/admin2027/charger-briefing");
const { signatureAVenir } = await import("../lib/conformite/donnees");
const { COOKIE_ACTIF } = await import("../lib/admin2027/themes");
const { supabaseService } = await import("../lib/supabase-service");
const { luxembourgIsoDate, luxembourgInstant } = await import("../lib/datetime");
const Page = (await import("../app/admin/agenda/page")).default;
const { NextIntlClientProvider } = createRequire(import.meta.url)("next-intl") as typeof import("next-intl");
type Donnees = import("../components/admin/a27/Agenda").DonneesAgenda;

// Mardi 5 janvier 2027, 9 h a Luxembourg.
const NOW = new Date("2027-01-05T08:00:00.000Z");
const J = 86_400_000;
const ilYa = (ms: number) => new Date(NOW.getTime() - ms).toISOString();
const ID = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const saisie = (x: Record<string, unknown> = {}) => ({ type: "visite_acquereur", etat: "prevu", jour: "2027-01-05", heure: "10:30", duree: 60, lieu: "", note: "", ...x }) as Parameters<typeof R.validerRdv>[0];
const SANS = { contact: null, bien: null, affaire: null, estimation: null };
/** Ligne en base, liens joints sous leur nom comme les rend Supabase. */
const ligne = (n: number, x: Record<string, unknown> = {}) => ({ id: ID(n), type: "visite_acquereur", etat: "prevu", debut: "2027-01-05T09:30:00.000Z", fin: "2027-01-05T10:30:00.000Z", lieu: null, note: null, contact_id: null, property_id: null, affaire_id: null, estimation_id: null, contact: null, bien: null, affaire: null, ...x });
const CONTACT = { id: ID(500), reference: "C-2027-0001", nom: "Exemple 1", prenom: "Client", fusionne_dans: null };
const vider = () => {
  for (const k of Object.keys(db.tables)) delete db.tables[k];
  db.missing.clear();
  panne.tables.clear();
  db.calls.length = 0;
  journal.length = 0;
  session.cookies.clear();
  session.revalidated.length = 0;
  as("admin");
};
const rendre = (l: Langue, n: ReactNode) => {
  const manquants: string[] = [];
  const html = renderToStaticMarkup(createElement(NextIntlClientProvider, { locale: l, messages: messages[l], timeZone: "Europe/Luxembourg", onError: (e: Error) => void manquants.push(e.message), children: n } as never));
  assert.deepEqual(manquants, [], `${l} : textes absents`);
  return html;
};
const texteDe = (html: string) => html.replace(/<[^>]+>/g, "").replace(/&#x27;/g, "'").replace(/&amp;/g, "&").replace(/[\u00a0\u202f]/g, " ");
const ouvrirPage = (sp: Record<string, string> = {}) => Page({ searchParams: Promise.resolve(sp) });
const charger = () => chargerBriefing({ sb: supabaseService(), session: supabaseService(), email: "admin@mapagroup.org", prenom: "Julien", maintenant: NOW });

// ------------------------------------------------------------- regles pures
await test("saisie : listes fermees, date et heure qui existent, textes courts", () => {
  const e = (x: Record<string, unknown>) => {
    const r = R.validerRdv(saisie(x));
    return r.ok ? null : r.erreur;
  };
  assert.equal(e({}), null);
  for (const [x, erreur] of [[{ type: "diner" }, "type"], [{ etat: "perdu" }, "etat"], [{ jour: "2027-02-30" }, "jour"], [{ jour: "05/01/2027" }, "jour"], [{ heure: "24:00" }, "heure"], [{ heure: "" }, "heure"], [{ duree: 7 }, "duree"], [{ duree: "60" }, "duree"], [{ lieu: "x".repeat(R.LIEU_MAX + 1) }, "lieu"], [{ note: "x".repeat(R.NOTE_MAX + 1) }, "note"], [{ note: 3 }, "note"]] as const) assert.equal(e(x), erreur, JSON.stringify(x).slice(0, 60));
});
await test("fuseau : 10 h 30 a Luxembourg en hiver et en ete ; l'heure qui n'existe pas est refusee", () => {
  const debut = (jour: string, heure: string) => {
    const r = R.validerRdv(saisie({ jour, heure }));
    return r.ok ? r.valeur.debut : r.erreur;
  };
  assert.equal(debut("2027-01-05", "10:30"), "2027-01-05T09:30:00.000Z");
  assert.equal(debut("2027-07-05", "10:30"), "2027-07-05T08:30:00.000Z");
  assert.equal(debut("2027-01-05", "00:15"), "2027-01-04T23:15:00.000Z");
  // Passage a l'heure d'ete : dimanche 28 mars 2027.
  assert.equal(debut("2027-03-28", "02:30"), "heure");
  const r = R.validerRdv(saisie({ duree: 90 }));
  assert.ok(r.ok && r.valeur.fin === "2027-01-05T11:00:00.000Z");
});
await test("jour : 23 h 30 UTC appartient au lendemain ; annule et reporte sortent du jour ; ordre des heures", () => {
  const l = [
    { etat: "prevu", debut: "2027-01-05T23:30:00Z", n: "demain" }, { etat: "fait", debut: "2027-01-05T15:00:00Z", n: "fait" }, { etat: "prevu", debut: "2027-01-04T23:30:00Z", n: "nuit" },
    { etat: "annule", debut: "2027-01-05T09:00:00Z", n: "annule" }, { etat: "reporte", debut: "2027-01-05T09:00:00Z", n: "reporte" },
  ] as const;
  assert.deepEqual(R.duJour(l, "2027-01-05").map((x) => x.n), ["nuit", "fait"]);
  assert.deepEqual(R.duJour(l, "2027-01-06").map((x) => x.n), ["demain"]);
});
await test("semaine : du lundi au dimanche, aussi un dimanche et au changement d'annee ; bornes a minuit de Luxembourg", () => {
  assert.deepEqual([R.lundiDe("2027-01-03"), R.lundiDe("2027-01-04"), R.semaineDe("2027-01-01")[6]], ["2026-12-28", "2027-01-04", "2027-01-03"]);
  assert.deepEqual(R.bornes("2027-01-05", "2027-01-05"), { de: "2027-01-04T23:00:00.000Z", a: "2027-01-05T23:00:00.000Z" });
  // Jour du passage a l'heure d'ete : 23 heures.
  assert.deepEqual(R.bornes("2027-03-28", "2027-03-28"), { de: "2027-03-27T23:00:00.000Z", a: "2027-03-28T22:00:00.000Z" });
});
await test("dates de signature : la plus proche encore prevue, jamais passee, annulee, faite ou reportee", () => {
  const x = (type: string, etat: string, debut: string) => ({ type, etat, debut }) as Parameters<typeof R.datesDeSignature>[0][number];
  assert.deepEqual(R.datesDeSignature([x("compromis", "prevu", "2027-01-20T09:00:00Z"), x("compromis", "prevu", "2027-01-12T09:00:00Z"), x("acte", "annule", "2027-01-08T09:00:00Z"), x("acte", "reporte", "2027-01-08T09:00:00Z"), x("signature_mandat", "prevu", "2027-01-04T09:00:00Z"), x("appel", "prevu", "2027-01-06T09:00:00Z")], NOW), { compromis: "2027-01-12" });
  assert.deepEqual(R.datesDeSignature([x("signature_mandat", "prevu", "2027-01-05T07:00:00Z")], NOW), { mandat: "2027-01-05" }, "ce matin compte encore aujourd'hui");
});

// --------------------------------------------------------------- SQL 94
await test("SQL 94 : memes listes que le code, RLS, une regle reservee a l'admin, textes en clair refuses, aucun point d'exclamation", () => {
  const sql = lire("supabase/manual/94_rendez_vous.sql");
  const liste = (c: string) => [...sql.match(new RegExp(`CHECK \\(${c} IN \\(([^)]*)\\)`))![1].matchAll(/'(\w+)'/g)].map((m) => m[1]);
  assert.deepEqual(liste("type"), [...R.TYPES_RDV]);
  assert.deepEqual(liste("etat"), [...R.ETATS_RDV]);
  assert.match(sql, /À exécuter par Julien après test local par Claude/);
  assert.doesNotMatch(sql, /!/);
  assert.match(sql, /ENABLE ROW LEVEL SECURITY/);
  assert.match(sql, /USING \(\(SELECT public\.is_mapa_admin\(\)\)\) WITH CHECK \(\(SELECT public\.is_mapa_admin\(\)\)\)/);
  assert.match(sql, /REVOKE ALL ON TABLE public\.rendez_vous FROM PUBLIC, anon, authenticated/);
  assert.equal(sql.match(/LIKE 'f1:%'/g)?.length, 2);
});

// ---------------------------------------------------------------- actions
await test("actions : refusees sans session complete, avant toute lecture", async () => {
  vider();
  for (const qui of ["anonymous", "no_second_factor", "stranger"] as const) {
    as(qui);
    db.calls.length = 0;
    assert.deepEqual(await A.enregistrerRendezVousAction(null, saisie(), SANS), { ok: false, erreur: "session" }, qui);
    assert.deepEqual(await A.changerEtatRendezVousAction(ID(1), "fait"), { ok: false, erreur: "session" }, qui);
    assert.deepEqual(await A.chercherLiensAction("Exemple"), { ok: false, erreur: "session" }, qui);
    assert.ok(!db.calls.some((c) => /^(rendez_vous|crm_|properties)/.test(c)), qui);
  }
});
await test("ajout et modification : lieu et note chiffres en base, liens verifies, pages rafraichies, rien envoye", async () => {
  vider();
  db.tables.crm_contacts = [CONTACT];
  db.tables.crm_affaires = [{ id: ID(600), reference: "A-2027-0001" }];
  db.tables.rendez_vous = [];
  assert.deepEqual(await A.enregistrerRendezVousAction(null, saisie({ lieu: " Rue Exemple 1 ", note: "Note Exemple" }), { ...SANS, contact: "C-2027-0001", affaire: "A-2027-0001" }), { ok: true, jour: "2027-01-05" });
  const l = db.tables.rendez_vous[0];
  assert.ok(String(l.lieu).startsWith("f1:") && String(l.note).startsWith("f1:"));
  assert.doesNotMatch(JSON.stringify(l), /Rue Exemple|Note Exemple/);
  assert.deepEqual([l.contact_id, l.affaire_id, l.property_id, l.debut, l.etat], [ID(500), ID(600), null, "2027-01-05T09:30:00.000Z", "prevu"]);
  assert.ok(session.revalidated.includes("/admin") && session.revalidated.includes("/admin/agenda"));
  db.tables.rendez_vous[0].id = ID(1);
  assert.ok((await A.enregistrerRendezVousAction(ID(1), saisie({ heure: "14:00" }), SANS)).ok);
  assert.deepEqual([db.tables.rendez_vous.length, db.tables.rendez_vous[0].debut, db.tables.rendez_vous[0].contact_id, db.tables.rendez_vous[0].lieu], [1, "2027-01-05T13:00:00.000Z", null, null]);
  for (const faux of [{ contact: "C-2027-9999" }, { contact: "Client Exemple" }, { bien: "pas-un-id" }, { affaire: ID(600) }]) assert.deepEqual(await A.enregistrerRendezVousAction(null, saisie(), { ...SANS, ...faux }), { ok: false, erreur: "lien" }, JSON.stringify(faux));
  assert.equal(db.tables.rendez_vous.length, 1);
  assert.deepEqual(await A.enregistrerRendezVousAction("1", saisie(), SANS), { ok: false, erreur: "introuvable" });
  assert.deepEqual(await A.enregistrerRendezVousAction(ID(99), saisie(), SANS), { ok: false, erreur: "introuvable" });
  assert.equal(db.externalCalls.length, 0);
});
await test("etat : fait, reporte, annule, retour a prevu ; etat ou rendez-vous inconnu refuse", async () => {
  vider();
  db.tables.rendez_vous = [ligne(1)];
  for (const e of ["fait", "reporte", "annule", "prevu"] as const) {
    assert.deepEqual(await A.changerEtatRendezVousAction(ID(1), e), { ok: true });
    assert.equal(db.tables.rendez_vous[0].etat, e);
  }
  assert.deepEqual(await A.changerEtatRendezVousAction(ID(1), "efface" as never), { ok: false, erreur: "etat" });
  assert.deepEqual(await A.changerEtatRendezVousAction(ID(9), "fait"), { ok: false, erreur: "introuvable" });
});
await test("recherche de liens : contact, bien et affaire, par nom ou reference ; une panne est dite", async () => {
  vider();
  db.tables.crm_contacts = [{ ...CONTACT, type_contact: "personne" }];
  db.tables.properties = [{ id: ID(700), reference: "B-2027-001", title_fr: "Maison Exemple", city: "Mamer" }];
  db.tables.crm_affaires = [{ id: ID(600), reference: "A-2027-0001", statut: "en_cours", properties: { reference: "B-2027-001", title_fr: "Maison Exemple", city: "Mamer" } }];
  const r = await A.chercherLiensAction("exemple");
  assert.ok(r.ok);
  assert.deepEqual(r.liens.map((l) => [l.genre, l.valeur]).sort(), [["affaire", "A-2027-0001"], ["bien", ID(700)], ["contact", "C-2027-0001"]]);
  panne.tables.add("crm_affaires");
  const p = await A.chercherLiensAction("exemple");
  assert.ok(p.ok && p.incomplet);
});

// ------------------------------------------------------------------- page
await test("page : refusee sans session ; SQL 94 absent ou panne dits en une phrase, sans formulaire", async () => {
  vider();
  for (const qui of ["anonymous", "no_second_factor", "stranger"] as const) {
    as(qui);
    db.calls.length = 0;
    await assert.rejects(ouvrirPage(), /REDIRECT/, qui);
    assert.ok(!db.calls.some((c) => c.startsWith("rendez_vous")), qui);
  }
  as("admin");
  db.missing.add("rendez_vous");
  const absent = rendre("fr", await ouvrirPage({ nouveau: "1" }));
  assert.ok(texteDe(absent).includes("fichier SQL 94") && !absent.includes("<textarea"));
  db.missing.clear();
  panne.tables.add("rendez_vous");
  const casse = rendre("fr", await ouvrirPage());
  assert.ok(texteDe(casse).includes(messages.fr.admin_2027.agenda_panne));
  assert.doesNotMatch(texteDe(casse), /Aucun rendez-vous/);
});
await test("page : jour et semaine, rendez-vous du jour, a replacer, annules ; ancien admin avec son fond", async () => {
  vider();
  db.tables.rendez_vous = [
    ligne(1, { contact_id: ID(500), contact: CONTACT }), ligne(2, { etat: "annule" }), ligne(3, { etat: "reporte", type: "appel", contact: { ...CONTACT, reference: "C-2027-0002", nom: "Exemple 2" } }),
    ligne(4, { type: "acte", debut: "2027-01-08T13:00:00.000Z", fin: "2027-01-08T14:00:00.000Z", affaire: { reference: "A-2027-0001" } }),
  ];
  const jour = rendre("fr", await ouvrirPage({ date: "2027-01-05" }));
  assert.match(jour, /a27-scene-seule/);
  const corps = (h: string) => h.slice(h.indexOf('data-bloc="agenda"'), h.indexOf('data-bloc="a-replacer"'));
  assert.ok(texteDe(corps(jour)).includes("10:30 à 11:30") && corps(jour).includes("Client Exemple 1"));
  assert.equal(corps(jour).match(/data-rdv=/g)?.length, 1);
  assert.match(jour, /data-bloc="a-replacer"[\s\S]*data-rdv="reporte"/);
  assert.match(jour, /data-bloc="annules"[\s\S]*data-rdv="annule"/);
  const semaine = rendre("fr", await ouvrirPage({ date: "2027-01-05", vue: "semaine" }));
  assert.equal(semaine.match(/data-jour=/g)?.length, 7);
  assert.equal(corps(semaine).match(/data-rdv=/g)?.length, 2);
  assert.doesNotMatch(JSON.stringify(journal), /Exemple/);
  assert.ok(journal.length > 0, "noms montres notes en nombre");
  session.cookies.set(COOKIE_ACTIF, { value: "1" });
  assert.doesNotMatch(rendre("fr", await ouvrirPage({ date: "n'importe" })), /a27-scene-seule/);
});
await test("formulaire : prerempli depuis une fiche ; un reporte redevient prevu ; un texte illisible n'est pas ecrasable", async () => {
  vider();
  db.tables.crm_contacts = [CONTACT];
  db.tables.rendez_vous = [ligne(3, { etat: "reporte" }), ligne(5, { lieu: "f1:illisible" })];
  const neuf = rendre("fr", await ouvrirPage({ nouveau: "1", contact: "C-2027-0001", date: "2027-01-05" }));
  assert.ok(texteDe(neuf).includes("Contact : Client Exemple 1, C-2027-0001"));
  assert.match(neuf, /name="jour"[^>]*value="2027-01-05"|value="2027-01-05"[^>]*name="jour"/);
  assert.doesNotMatch(neuf, /name="etat"/);
  const reporte = rendre("fr", await ouvrirPage({ rdv: ID(3) }));
  assert.match(reporte, /<option value="prevu" selected="">/);
  const illisible = rendre("fr", await ouvrirPage({ rdv: ID(5) }));
  assert.ok(!illisible.includes("<textarea") && texteDe(illisible).includes("pour ne rien perdre"));
  assert.ok(texteDe(rendre("fr", await ouvrirPage({ rdv: ID(99) }))).includes(messages.fr.admin_2027.rdv_introuvable));
});
await test("ecran : les trois langues, un « ? » par bloc, chaque etat et chaque sorte nommes, aucun tiret long", () => {
  const rdv = (n: number, x: object = {}) => ({ id: ID(n), type: "visite_estimation", etat: "prevu", debut: "2027-01-05T09:30:00.000Z", fin: "2027-01-05T11:00:00.000Z", lieu: "Rue Exemple 1", note: "Note Exemple", contact: { reference: "C-2027-0001", nom: "Client Exemple 1" }, bien: null, affaire: "A-2027-0001", estimation: ID(8), illisible: false, ...x }) as Donnees["lignes"][number];
  const donnees: Donnees = { vue: "semaine", date: "2027-01-05", aujourdhui: "2027-01-05", etat: "ok", refus: null, lignes: [...R.TYPES_RDV.map((type, i) => rdv(i + 1, { type })), rdv(20, { etat: "annule" }), rdv(21, { etat: "fait" })], aReplacer: [rdv(22, { etat: "reporte" })], formulaire: { id: ID(1), type: "compromis", etat: "prevu", jour: "2027-01-05", heure: "10:30", duree: 90, lieu: "", note: "", liens: [] } };
  for (const l of LANGUES) {
    const html = rendre(l, createElement(Agenda, { donnees }));
    const txt = texteDe(html);
    const t = messages[l].admin_2027;
    for (const k of [...R.TYPES_RDV.map((x) => `type_${x}`), "etat_fait", "etat_annule", "etat_reporte", "geste_fait", "geste_reporter", "geste_annuler", "geste_prevu", "rdv_sans_affaire", "agenda_journee_lien"]) assert.ok(txt.includes(t[k]), `${l} ${k}`);
    assert.doesNotMatch(txt, /[\u2013\u2014]|\{\w+\}|admin_2027\.|undefined|NaN/, l);
    assert.equal(html.match(/class="a27-aide-bouton"/g)?.length, 3, l);
    assert.ok(rendre(l, createElement(BlocRdvFiche, { etat: "ok", lignes: [rdv(1), rdv(2, { etat: "fait" })], lien: { genre: "contact", valeur: "C-2027-0001" }, maintenant: NOW.toISOString() })).includes("/admin/agenda?nouveau=1&amp;contact=C-2027-0001#agenda-formulaire"), l);
  }
});
await test("fiches : bloc seulement dans le nouvel admin, rien n'est lu dans l'ancien", async () => {
  vider();
  const { blocRendezVous } = await import("../app/admin/agenda/bloc");
  db.tables.rendez_vous = [ligne(1, { property_id: ID(700), contact: CONTACT })];
  assert.equal(await blocRendezVous(supabaseService(), "admin@mapagroup.org", "bien", ID(700), ID(700)), null);
  assert.ok(!db.calls.some((c) => c.startsWith("rendez_vous")));
  session.cookies.set(COOKIE_ACTIF, { value: "1" });
  const html = rendre("fr", await blocRendezVous(supabaseService(), "admin@mapagroup.org", "bien", ID(700), ID(700)));
  assert.ok(html.includes('data-rendez-vous-fiche="ok"') && html.includes("Client Exemple 1"));
  for (const f of ["contacts/[ref]", "properties/[id]", "affaires/[ref]", "estimations/[id]"]) assert.match(lire(`app/admin/${f}/page.tsx`), /blocRendezVous\(/, f);
});
await test("fiches : les rendez-vous suivent un contact reuni deux fois de suite", async () => {
  vider();
  const { lireRendezVous } = await import("../lib/crm/rendez-vous-donnees");
  db.tables.crm_contacts = [{ id: ID(500), fusionne_dans: null }, { id: ID(501), fusionne_dans: ID(500) }, { id: ID(502), fusionne_dans: ID(501) }, { id: ID(503), fusionne_dans: null }];
  db.tables.rendez_vous = [ligne(1, { contact_id: ID(502) }), ligne(2, { contact_id: ID(501) }), ligne(3, { contact_id: ID(503) })];
  const r = await lireRendezVous(supabaseService(), { contact: ID(500) });
  assert.ok(r.ok);
  assert.deepEqual(r.lignes.map((x) => x.id).sort(), [db.tables.rendez_vous[0].id, db.tables.rendez_vous[1].id].sort());
});

// --------------------------------------------------------------- Briefing
await test("Briefing : rendez-vous du jour a son heure ; annule, reporte, fait ou d'un autre jour absents", async () => {
  vider();
  db.tables.rendez_vous = [ligne(1, { contact: CONTACT }), ligne(2, { etat: "annule" }), ligne(3, { etat: "reporte" }), ligne(4, { etat: "fait" }), ligne(5, { debut: "2027-01-05T23:30:00.000Z", fin: "2027-01-06T00:30:00.000Z" })];
  const d = await charger();
  assert.deepEqual(d.journee.map((r) => [r.cle, r.nom, r.href]), [[`rdv-${ID(1)}`, "Client Exemple 1", `/admin/agenda?date=2027-01-05&rdv=${ID(1)}#agenda-formulaire`]]);
  const html = rendre("fr", createElement(Briefing, { donnees: d }));
  assert.match(html, /<span class="a27-heure">10:30<\/span>/);
  assert.ok(texteDe(html).includes("Visite d'un acquéreur : Client Exemple 1"));
  assert.doesNotMatch(JSON.stringify(journal), /Exemple/);
  panne.tables.add("rendez_vous");
  assert.equal((await charger()).incomplet, true);
  panne.tables.clear();
  db.missing.add("rendez_vous");
  assert.equal((await charger()).incomplet, false, "SQL 94 absent : rien a dire au briefing");
});

// ------------------------------------------------------------- conformite
const partie = (role: string, x: Record<string, unknown> = {}) => ({ id: `p-${role}`, role, avec_pret: false, contact: { reference: `CT-TEST-${role}` }, kyc_dossiers: { reference: `KYC-TEST-${role}`, decision: "accepter", valide_le: ilYa(J), niveau_risque: "faible", vr_accord_gerant: null, piece_expiration: "2030-01-01", ppe_controle_fait: true, kyc_pieces: [], kyc_filtrages: ["sanctions_ue", "sanctions_onu"].map((source) => ({ source, fait_le: ilYa(J), resultat: "aucune_correspondance" })), ...x } });
const affaire = (x: Record<string, unknown> = {}) => ({ id: ID(600), property_id: null, reference: "A-2027-0001", type_affaire: "vente", prix: 500000, date_compromis_prevue: null, date_acte_prevue: null, compromis_etat: null, statut: "en_cours", cree_le: ilYa(9 * J), properties: null, crm_parties: [partie("vendeur", { piece_expiration: "2027-01-09" }), partie("acquereur", { piece_expiration: "2027-01-09" })], ...x });
const signature = (type: string, debut: string, x: Record<string, unknown> = {}) => ligne(1, { type, debut, fin: new Date(Date.parse(debut) + 3_600_000).toISOString(), affaire_id: ID(600), affaire: { reference: "A-2027-0001" }, ...x });
const carteDe = async (rdv: Record<string, unknown>, a: Record<string, unknown> = {}) => {
  vider();
  db.tables.crm_affaires = [affaire(a)];
  db.tables.rendez_vous = [rdv];
  const d = await charger();
  const c = d.cartes[0];
  return { d, c: c?.genre === "piece" ? c : null };
};
await test("conformite : prevenu avant un compromis, un acte et un mandat notes dans l'agenda, a la date du rendez-vous", async () => {
  const compromis = await carteDe(signature("compromis", "2027-01-12T09:00:00.000Z"));
  assert.deepEqual([compromis.c?.signature, compromis.c?.date, compromis.c?.dans, compromis.c?.points.map((p) => p.cle)], ["compromis", "2027-01-12", 7, ["piece_identite_expiree", "piece_identite_expiree"]]);
  const acte = await carteDe(signature("acte", "2027-01-12T09:00:00.000Z"), { statut: "compromis_signe" });
  assert.deepEqual([acte.c?.signature, acte.c?.date], ["acte", "2027-01-12"]);
  const mandat = await carteDe(signature("signature_mandat", "2027-01-12T09:00:00.000Z"));
  assert.equal(mandat.c?.signature, "mandat");
  assert.deepEqual(mandat.c?.points.map((p) => ("contact" in p ? p.contact : p.cle)), ["CT-TEST-vendeur"], "mandat : le vendeur seulement");
  const mots = { fr: /le mandat est à signer dans 7 jours[\s\S]*1 point reste à régler pour ton client/, en: /the mandate is to be signed in 7 days/, de: /Der Maklerauftrag wird in 7 Tagen unterzeichnet/ };
  for (const l of LANGUES) assert.match(texteDe(rendre(l, createElement(Briefing, { donnees: mandat.d }))), mots[l]);
});
await test("conformite : rien si annule, reporte, trop loin ou sans affaire ; le rendez-vous passe avant la date notee", async () => {
  for (const [nom, r] of [["annule", signature("compromis", "2027-01-12T09:00:00.000Z", { etat: "annule" })], ["reporte", signature("acte", "2027-01-12T09:00:00.000Z", { etat: "reporte" })], ["trop loin", signature("compromis", "2027-02-12T09:00:00.000Z")], ["sans affaire", signature("compromis", "2027-01-12T09:00:00.000Z", { affaire_id: null, affaire: null })]] as const) assert.equal((await carteDe(r)).c, null, nom);
  // Date notee le 8 (piece encore valable), rendez-vous le 12 (piece expiree).
  assert.equal((await carteDe(signature("appel", "2027-01-12T09:00:00.000Z"), { date_compromis_prevue: "2027-01-08" })).c, null);
  assert.equal((await carteDe(signature("compromis", "2027-01-12T09:00:00.000Z"), { date_compromis_prevue: "2027-01-08" })).c?.date, "2027-01-12");
});
await test("signature aujourd'hui : une seule ligne dans la journee, celle de l'agenda, et le bandeau", async () => {
  const { d } = await carteDe(signature("compromis", "2027-01-05T14:00:00.000Z"), { date_compromis_prevue: "2027-01-05", crm_parties: [partie("vendeur", { piece_expiration: "2026-12-31" }), partie("acquereur")] });
  assert.deepEqual(d.journee.map((r) => r.genre), ["rdv"]);
  assert.deepEqual(d.alertes.map((a) => [a.signature, a.n]), [["compromis", 1]]);
});
await test("meme date pour le dossier, la fiche et la liste : le rendez-vous de l'agenda relie a l'affaire", async () => {
  const jour = (n: number) => luxembourgIsoDate(new Date(Date.now() + n * J));
  vider();
  db.tables.rendez_vous = [signature("acte", luxembourgInstant(jour(9), "10:00").toISOString()), { ...signature("compromis", luxembourgInstant(jour(5), "10:00").toISOString()), id: ID(2) }];
  const lu = await D.datesParAffaire(supabaseService(), new Date());
  assert.ok(lu.ok);
  const rdv = lu.parAffaire.get(ID(600));
  assert.deepEqual(rdv, { compromis: jour(5), acte: jour(9) });
  const a = { affaire: { type_affaire: "vente", statut: "en_cours", date_compromis_prevue: jour(2) }, rdv } as never;
  const s = signatureAVenir(a);
  assert.deepEqual([s.signature, s.date?.toISOString().slice(0, 10)], ["compromis", jour(5)]);
  // Les deux chemins qui chargent une affaire lisent l'agenda ; une panne n'est jamais prise pour « aucun rendez-vous ».
  for (const f of ["lib/conformite/donnees.ts", "lib/crm/affaires.ts"]) assert.match(lire(f), /datesParAffaire\([\s\S]{0,200}?if \(!rdv\.ok\) return \{ ok: false, erreur: "lecture" \}/, f);
  panne.tables.add("rendez_vous");
  assert.equal((await D.datesParAffaire(supabaseService(), new Date())).ok, false);
  panne.tables.clear();
  db.missing.add("rendez_vous");
  const sans = await D.datesParAffaire(supabaseService(), new Date());
  assert.ok(sans.ok && sans.parAffaire.size === 0);
});

await fin();
