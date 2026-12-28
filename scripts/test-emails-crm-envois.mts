// E-mails clients, liste des contacts et croisements (16 dec. 2026).
// Regles B3, liens signes (forme, empreinte, 12 mois), POST obligatoire,
// refus definitif, cadence et reprise d'un envoi, aucun detail client dans
// les journaux techniques, fetes, filtres de la liste, recherche deduite
// d'une demande, texte modifiable. Aucun reseau, aucun SMTP : fausse base
// en memoire, donnees inventees seulement (Client Exemple).
// Lancement : TESTS_SANS_RESEAU=1 node --import tsx scripts/test-emails-crm-envois.mts
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { installFakeSupabase } from "./test-helpers/fake-supabase";

const root = join(import.meta.dirname, "..");
const lire = (p: string) => readFileSync(join(root, p), "utf8");
let ok = 0;
let ko = 0;
const test = async (nom: string, fn: () => void | Promise<void>) => {
  try {
    await fn();
    ok++;
    console.log(`PASS ${nom}`);
  } catch (e) {
    ko++;
    console.log(`FAIL ${nom}\n  ${e instanceof Error ? e.message : e}`);
  }
};

for (const k of ["SMTP_HOST", "SMTP_PORT", "SMTP_USER", "SMTP_PASSWORD", "NEXT_PUBLIC_SITE_URL", "UPSTASH_REDIS_REST_URL"]) delete process.env[k];
process.env.SUPABASE_SERVICE_ROLE_KEY = "fake-service";
const db = installFakeSupabase({});
db.evalOr = true;

// Journaux techniques captures pendant tout le test.
const journaux: string[] = [];
for (const m of ["log", "error", "warn", "info"] as const) {
  const orig = console[m].bind(console);
  console[m] = (...a: unknown[]) => {
    if (m !== "log") journaux.push(a.map((x) => (typeof x === "string" ? x : JSON.stringify(x))).join(" "));
    orig(...a);
  };
}

const R = await import("../lib/email/regles-envoi");
const J = await import("../lib/email/jetons");
const F = await import("../lib/email/fetes");
const L = await import("../lib/crm/liste-filtres");
const C = await import("../lib/email/campagnes");
const { createClient } = await import("@supabase/supabase-js");
const svc = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, "fake-service", { auth: { persistSession: false } });

const MAINTENANT = new Date("2026-12-16T10:00:00Z");
const base: import("../lib/email/regles-envoi").FaitsEnvoi = {
  email: true, consentement: null, client: false, deDemande: true, suiviDemandeEnvoye: false, dernierContactLe: "2026-11-01", anonymise: false,
};

// ---------------------------------------------------------------------------
// Regles B3
// ---------------------------------------------------------------------------
await test("B3 suivi-demande : contact venu d'une demande, sans accord, une seule fois", () => {
  assert.deepEqual(R.peutRecevoir("suivi-demande", base, MAINTENANT), { ok: true });
  assert.deepEqual(R.peutRecevoir("suivi-demande", { ...base, deDemande: false }, MAINTENANT), { ok: false, raison: "sans_demande" });
  assert.deepEqual(R.peutRecevoir("suivi-demande", { ...base, consentement: true }, MAINTENANT), { ok: false, raison: "accord_deja_donne" });
  assert.deepEqual(R.peutRecevoir("suivi-demande", { ...base, suiviDemandeEnvoye: true }, MAINTENANT), { ok: false, raison: "suivi_deja_envoye" });
});

await test("B3 autres modeles : accord donne, ou client avec affaire conclue", () => {
  assert.deepEqual(R.peutRecevoir("voeux", base, MAINTENANT), { ok: false, raison: "sans_accord" });
  assert.deepEqual(R.peutRecevoir("voeux", { ...base, consentement: true }, MAINTENANT), { ok: true });
  assert.deepEqual(R.peutRecevoir("voeux", { ...base, client: true }, MAINTENANT), { ok: true });
});

await test("B3 jamais un contact qui a refuse, meme client, meme suivi-demande", () => {
  for (const m of ["suivi-demande", "voeux", "selection", "acquereurs-secteur"]) {
    assert.deepEqual(R.peutRecevoir(m, { ...base, consentement: false, client: true, acquereursSecteur: 3 }, MAINTENANT), { ok: false, raison: "refus" }, m);
  }
});

await test("B3 plus de 3 ans sans contact venant de lui (pas client) : ecarte et a anonymiser", () => {
  const vieux = { ...base, consentement: true, dernierContactLe: "2023-12-15" };
  assert.deepEqual(R.peutRecevoir("voeux", vieux, MAINTENANT), { ok: false, raison: "plus_de_3_ans" });
  assert.equal(R.aAnonymiser(vieux, MAINTENANT), true);
  assert.equal(R.aAnonymiser({ ...vieux, dernierContactLe: "2023-12-17" }, MAINTENANT), false);
  // Un client n'est jamais propose a l'anonymisation.
  assert.equal(R.aAnonymiser({ ...vieux, client: true }, MAINTENANT), false);
  assert.deepEqual(R.peutRecevoir("voeux", { ...vieux, client: true }, MAINTENANT), { ok: true });
  // Date absente : jamais vu, donc trop ancien.
  assert.equal(R.sansContactDepuis3Ans(null, MAINTENANT), true);
  assert.deepEqual(R.peutRecevoir("voeux", { ...base, consentement: true, anonymise: true }, MAINTENANT), { ok: false, raison: "anonymise" });
  assert.deepEqual(R.peutRecevoir("voeux", { ...base, consentement: true, email: false }, MAINTENANT), { ok: false, raison: "sans_email" });
});

await test("B3 acquereurs-secteur : seulement si des recherches actives correspondent au secteur", () => {
  const f = { ...base, consentement: true };
  assert.deepEqual(R.peutRecevoir("acquereurs-secteur", f, MAINTENANT), { ok: false, raison: "pas_d_acquereurs" });
  assert.deepEqual(R.peutRecevoir("acquereurs-secteur", { ...f, acquereursSecteur: 0 }, MAINTENANT), { ok: false, raison: "pas_d_acquereurs" });
  assert.deepEqual(R.peutRecevoir("acquereurs-secteur", { ...f, acquereursSecteur: 2 }, MAINTENANT), { ok: true });
});

await test("Etat de l'accord : vert, orange, rouge", () => {
  assert.equal(R.etatAccord(true), "oui");
  assert.equal(R.etatAccord(null), "a_demander");
  assert.equal(R.etatAccord(false), "non");
});

// ---------------------------------------------------------------------------
// Liens signes
// ---------------------------------------------------------------------------
await test("Lien signe : 43 caracteres aleatoires, seule l'empreinte est gardee, 12 mois", () => {
  const a = J.nouveauJeton(MAINTENANT);
  const b = J.nouveauJeton(MAINTENANT);
  assert.ok(J.estJeton(a.jeton) && J.estJeton(b.jeton));
  assert.notEqual(a.jeton, b.jeton);
  assert.match(a.empreinte, /^[0-9a-f]{64}$/);
  assert.equal(a.empreinte, J.empreinteJeton(a.jeton));
  assert.ok(!a.empreinte.includes(a.jeton));
  assert.equal(a.expire_le.slice(0, 10), "2027-12-16");
  for (const faux of ["", "abc", "a".repeat(42), "a".repeat(44), "a".repeat(42) + "!", null, 12]) assert.equal(J.estJeton(faux), false, String(faux));
});

await test("Lien signe : page dans la langue du contact (lb ouvre en francais), desinscription en un clic", () => {
  const j = J.nouveauJeton(MAINTENANT).jeton;
  const l = J.liensChoix("https://exemple.test", "de", j);
  assert.equal(l.oui, `https://exemple.test/de/garder-contact/${j}?choix=oui`);
  assert.equal(l.non, `https://exemple.test/de/garder-contact/${j}?choix=non`);
  assert.equal(l.unClic, `https://exemple.test/api/garder-contact/un-clic/${j}`);
  assert.ok(J.liensChoix("https://exemple.test", "lb", j).oui.startsWith("https://exemple.test/fr/"));
});

await test("SQL 60 : jeton expire, inconnu, refus definitif, accord date, journal", () => {
  const s = lire("supabase/sql/60_emails_crm.sql");
  const f = s.slice(s.indexOf("CREATE OR REPLACE FUNCTION public.email_choix_enregistrer"), s.indexOf("REVOKE ALL ON FUNCTION public.email_choix_enregistrer"));
  assert.match(f, /SECURITY DEFINER/);
  assert.match(f, /p_choix NOT IN \('oui', 'non'\)/);
  assert.match(f, /jeton_empreinte = encode\(sha256\(convert_to\(p_jeton, 'UTF8'\)\), 'hex'\)/);
  assert.match(f, /jeton_expire_le < now\(\)[\s\S]*RETURN 'expire'/);
  // Refus definitif : un « oui » sur un contact qui a refuse ne change rien.
  assert.match(f, /IF v_refus AND p_choix = 'oui' THEN[\s\S]*RETURN 'refus';/);
  assert.match(f, /consentement_offres = \(p_choix = 'oui'\), consentement_le = current_date/);
  assert.equal((f.match(/INSERT INTO public\.journal_acces_conformite/g) ?? []).length, 2);
  assert.match(s, /GRANT EXECUTE ON FUNCTION public\.email_choix_enregistrer\(TEXT, TEXT\) TO anon/);
  // Les tables restent fermees au public.
  assert.match(s, /REVOKE ALL ON public\.%I FROM PUBLIC, anon/);
});

await test("POST obligatoire : aucune route GET, la page demande un clic avant d'enregistrer", async () => {
  const r1 = await import("../app/api/garder-contact/route");
  const r2 = await import("../app/api/garder-contact/un-clic/[jeton]/route");
  assert.deepEqual(Object.keys(r1).filter((k) => /^(GET|HEAD|PUT|PATCH|DELETE)$/.test(k)), []);
  assert.deepEqual(Object.keys(r2).filter((k) => /^(GET|HEAD|PUT|PATCH|DELETE)$/.test(k)), []);
  assert.equal(typeof r1.POST, "function");
  const page = lire("app/[locale]/garder-contact/[jeton]/page.tsx");
  assert.ok(!/\.rpc\(/.test(page), "la page ne doit rien enregistrer a l'ouverture");
  const form = lire("components/email/ChoixContactForm.tsx");
  assert.match(form, /onClick|onSubmit/);
  assert.match(form, /method: "POST"/);
  assert.match(lire("lib/robots-rules.ts"), /garder-contact/);
});

await test("Route du choix : jeton refuse avant la base, resultat de la fonction transmis", async () => {
  const { POST } = await import("../app/api/garder-contact/route");
  const { POST: unClic } = await import("../app/api/garder-contact/un-clic/[jeton]/route");
  const appels: unknown[] = [];
  db.rpc.email_choix_enregistrer = (a) => {
    appels.push(a);
    return a.p_choix === "oui" ? "refus" : "non";
  };
  const req = (corps: unknown, ip: string) => new Request("http://local.test/api/garder-contact", { method: "POST", headers: { "content-type": "application/json", "x-forwarded-for": ip }, body: JSON.stringify(corps) });
  let r = await POST(req({ jeton: "court", choix: "oui" }, "10.0.0.1"));
  assert.equal(r.status, 400);
  r = await POST(req({ jeton: "a".repeat(43), choix: "peut-etre" }, "10.0.0.2"));
  assert.equal(r.status, 400);
  assert.equal(appels.length, 0);
  r = await POST(req({ jeton: "a".repeat(43), choix: "oui" }, "10.0.0.3"));
  assert.deepEqual(await r.json(), { resultat: "refus" });
  const r2 = await unClic(new Request("http://local.test/x", { method: "POST", headers: { "x-forwarded-for": "10.0.0.4" } }), { params: Promise.resolve({ jeton: "b".repeat(43) }) });
  assert.equal(r2.status, 200);
  assert.deepEqual(appels.at(-1), { p_jeton: "b".repeat(43), p_choix: "non" });
});

// ---------------------------------------------------------------------------
// Cadence et reprise
// ---------------------------------------------------------------------------
await test("Cadence : 20 par minute par defaut, bornee de 1 a 60", () => {
  assert.equal(C.CADENCE_DEFAUT, 20);
  assert.equal(C.intervalleMs(20), 3000);
  assert.equal(C.intervalleMs(60), 1000);
  assert.equal(C.intervalleMs(1), 60000);
  assert.equal(C.intervalleMs(500), 1000);
  assert.equal(C.estCadence(0), false);
  assert.equal(C.estCadence(61), false);
  assert.equal(C.estCadence(2.5), false);
});

const ENVOI = "11111111-1111-4111-8111-111111111111";
const envoiBase = { id: ENVOI, modele: "voeux", statut: "en_cours", origine: "manuel", fete_cle: null, bien_ids: [], cree_le: "2026-12-16T09:00:00Z", test_le: "2026-12-16T09:10:00Z", lance_le: "2026-12-16T09:20:00Z", termine_le: null, dernier_envoi_le: null };
const dest = (i: number, etat = "a_envoyer") => ({ id: `d${i}`, envoi_id: ENVOI, contact_id: `22222222-2222-4222-8222-00000000000${i}`, langue: "fr", etat, raison: null, jeton_empreinte: null, jeton_expire_le: null });

await test("Cadence : un seul e-mail par creneau, meme avec deux onglets", async () => {
  db.tables.email_envois = [{ ...envoiBase }];
  db.tables.email_reglages = [{ id: 1, cadence_par_minute: 20 }];
  db.tables.email_envoi_destinataires = [dest(1), dest(2), dest(3)];
  db.tables.crm_contacts = [];
  const p1 = await C.envoyerSuivant(svc, ENVOI, MAINTENANT);
  assert.notEqual(p1.etat, "attente");
  const p2 = await C.envoyerSuivant(svc, ENVOI, new Date(MAINTENANT.getTime() + 1000));
  assert.equal(p2.etat, "attente");
  assert.ok(p2.etat === "attente" && p2.attente_ms >= 1500 && p2.attente_ms <= 3000, JSON.stringify(p2));
  const p3 = await C.envoyerSuivant(svc, ENVOI, new Date(MAINTENANT.getTime() + 3000));
  assert.notEqual(p3.etat, "attente");
  // Contact introuvable (fausse base vide) : ecarte, jamais envoye, jeton efface.
  const d1 = db.tables.email_envoi_destinataires.find((d) => d.id === "d1")!;
  assert.equal(d1.etat, "ecarte");
  assert.equal(d1.jeton_empreinte, null);
});

await test("Reprise : apres une interruption on repart des contacts a envoyer ; un pas coupe finit en echec a verifier", async () => {
  db.tables.email_envois = [{ ...envoiBase, dernier_envoi_le: null }];
  db.tables.email_envoi_destinataires = [dest(1, "envoye"), dest(2, "en_cours"), dest(3)];
  let t = MAINTENANT.getTime();
  let p = await C.envoyerSuivant(svc, ENVOI, new Date(t));
  assert.equal(db.tables.email_envoi_destinataires.find((d) => d.id === "d1")!.etat, "envoye", "jamais renvoye");
  assert.notEqual(db.tables.email_envoi_destinataires.find((d) => d.id === "d3")!.etat, "a_envoyer");
  t += 3000;
  p = await C.envoyerSuivant(svc, ENVOI, new Date(t));
  assert.equal(p.etat, "termine");
  const d2 = db.tables.email_envoi_destinataires.find((d) => d.id === "d2")!;
  assert.equal(d2.etat, "echec");
  assert.equal(d2.echec_code, "interrompu");
  assert.equal(db.tables.email_envois[0].statut, "termine");
  // Un envoi termine, annule ou pas lance ne part plus.
  assert.deepEqual(await C.envoyerSuivant(svc, ENVOI, new Date(t + 3000)), { etat: "arrete", code: "termine", restants: 0 });
});

await test("Lancement : test obligatoire avant d'envoyer a N contacts", async () => {
  db.tables.email_envois = [{ ...envoiBase, statut: "brouillon", test_le: null, lance_le: null }];
  db.tables.email_envoi_destinataires = [dest(1)];
  assert.deepEqual(await C.lancerEnvoi(svc, "admin-test", ENVOI, 1, MAINTENANT), { ok: false, erreur: "test_requis" });
  assert.equal(db.tables.email_envois[0].statut, "brouillon");
  db.tables.email_envois = [{ ...envoiBase, statut: "annule" }];
  assert.deepEqual(await C.lancerEnvoi(svc, "admin-test", ENVOI, 1, MAINTENANT), { ok: false, erreur: "statut" });
  // Audit IA30 : la confirmation vaut pour le nombre affiche, pas pour une liste qui a change depuis.
  db.tables.email_envois = [{ ...envoiBase, statut: "brouillon", lance_le: null }];
  assert.deepEqual(await C.lancerEnvoi(svc, "admin-test", ENVOI, 2, MAINTENANT), { ok: false, erreur: "nombre_change" });
  assert.equal(db.tables.email_envois[0].statut, "brouillon");
});

await test("Envoi : limite horaire ou SMTP absent remettent le contact a envoyer, jamais en copie visible", () => {
  const s = lire("lib/email/campagnes.ts");
  // L'essai qui envoie vraiment (compte refuse, serveur absent, limite) est dans test-audit-5-campagnes.mts.
  assert.match(s, /const ARRETS_SERVEUR[^\n]*rate_limit_exceeded: "limite_horaire", smtp_not_configured: "smtp_absent"/);
  assert.match(s, /const rendre = [^\n]*etat: "a_envoyer", \.\.\.SANS_JETON/);
  assert.match(s, /const code = ARRETS_SERVEUR\[res\.error \?\? ""\];\n\s*if \(code\) return rendre\(code\);/);
  assert.ok(!/\b(cc|bcc):/.test(s), "aucune copie");
  assert.match(s, /to: l\.email!/);
  assert.match(s, /listUnsubscribeUnClic: liens\.unClic/);
  // Regles revues au moment d'envoyer.
  assert.match(s, /const v = peutRecevoir\(envoi\.modele/);
});

await test("Corrections de la relecture : 3 ans dans les codes SQL, test refait apres changement", () => {
  const sql = lire("supabase/sql/60_emails_crm.sql");
  assert.match(sql, /raison ~ '\^\[a-z0-9_\]\{2,40\}\$'/);
  assert.match("plus_de_3_ans", /^[a-z0-9_]{2,40}$/);
  const s = lire("lib/email/campagnes.ts");
  assert.equal((s.match(/update\(\{ test_le: null \}\)/g) ?? []).length, 3);
  assert.match(lire("lib/crm/liste-enrichie.ts"), /\?\? c\.cree_le;/);
  assert.match(lire("app/admin/contacts/_components/contacts.css"), /\.kl-nom \{[^}]*min-height: 44px/);
});

// ---------------------------------------------------------------------------
// Fetes
// ---------------------------------------------------------------------------
await test("Fetes : Paques et fenetres de preparation", () => {
  assert.equal(F.paques(2025), "2025-04-20");
  assert.equal(F.paques(2026), "2026-04-05");
  assert.equal(F.paques(2027), "2027-03-28");
  const cles = (j: string) => F.fetesDuJour(j).map((f) => f.modele);
  assert.deepEqual(cles("2026-12-16"), ["fin-annee"]);
  assert.deepEqual(cles("2027-01-02"), ["voeux"]);
  assert.deepEqual(cles("2027-03-20"), ["printemps"]);
  assert.deepEqual(cles("2026-11-15"), []);
  assert.equal(F.fetesDuJour("2026-12-16")[0].cle, "fin-annee-2026");
  assert.equal(F.jourLux(new Date("2026-12-31T23:30:00Z")), "2027-01-01");
});

// ---------------------------------------------------------------------------
// Liste des contacts
// ---------------------------------------------------------------------------
const ligne = (o: Partial<import("../lib/crm/liste-filtres").LigneListe>): import("../lib/crm/liste-filtres").LigneListe => ({
  id: "x", reference: "C-0001", nom: "Client Exemple", prenom: null, type_contact: "particulier", langue: "fr", roles: [], projet: null, projet_deduit: false,
  telephone: "+352 000 000 001", email: "exemple1@domaine-test.lu", recherche: { types: [], communes: [], chambres_min: null, budget_min: null, budget_max: null },
  vend: { types: [], commune: null, prix: null }, demande: null, nb_demandes: 0, etape: "nouveau", accord: "a_demander", kyc: "pas_commence", compatibles: [],
  prochaine_action: null, prochaine_action_le: null, retard: false, client: false, anonymise: false, a_anonymiser: false, de_demande: false, suivi_envoye: false,
  dernier_contact_le: null, cree_le: null, saluer_prenom: false, empreinte_telephone: null, ...o,
});

await test("Liste : vues avec compteurs, filtres fermes, recherche", () => {
  const lignes = [
    ligne({ id: "1", reference: "C-0001", projet: "achat", accord: "oui", compatibles: ["b1"] }),
    ligne({ id: "2", reference: "C-0002", nom: "Client Exemple 2", projet: "location" }),
    ligne({ id: "3", reference: "C-0003", nom: "Client Exemple 3", projet: "vente", accord: "non" }),
    ligne({ id: "4", reference: "C-0004", nom: "Client Exemple 4", a_anonymiser: true }),
    ligne({ id: "5", reference: "C-0005", nom: "Client Exemple 5", anonymise: true }),
  ];
  const n = L.compterVues(lignes, L.FILTRES_DEFAUT);
  assert.equal(n.tous, 4);
  assert.equal(n.acquereurs, 1);
  assert.equal(n.location, 1);
  assert.equal(n.vendeurs, 1);
  assert.equal(n.a_anonymiser, 1);
  assert.equal(n.accord_a_demander, 1);
  const f = L.lireFiltres(new URLSearchParams("vue=inconnue&projet=n-importe&accord=oui&compatibles=oui&tri=pirate"));
  assert.equal(f.vue, "tous");
  assert.equal(f.projet, null);
  assert.equal(f.tri, L.FILTRES_DEFAUT.tri);
  assert.deepEqual(L.appliquer(lignes, f).map((l) => l.id), ["1"]);
  assert.deepEqual(L.appliquer(lignes, { ...L.FILTRES_DEFAUT, q: "c-0003" }).map((l) => l.id), ["3"]);
  assert.equal(L.PAGE_LISTE, 100);
});

await test("Liste : projet deduit des demandes Apimo", () => {
  assert.equal(L.projetDeDemande("Location", null), "location");
  assert.equal(L.projetDeDemande("Achat", "Appartement"), "achat");
  assert.equal(L.projetDeDemande("Estimation", null), "vente");
  const p = L.projetDuContact({ projet: null, roles: [] }, [{ type: "Location", categorie: null }]);
  assert.equal(p.projet, "location");
});

await test("Croisements : une demande Apimo remplit une recherche vide, jamais une recherche saisie", () => {
  const vide = { projet: null, types_bien: [] as string[], communes: [] as string[] };
  const d = { type: "Achat", categorie: null, produit: "Appartement", ville: "Steinfort" };
  const r = L.rechercheDeDemande(vide, d, { commune: (v) => (v === "Steinfort" ? "Steinfort" : null) });
  assert.equal(r.projet, "achat");
  assert.deepEqual(r.communes, ["Steinfort"]);
  assert.ok(r.types_bien?.length === 1);
  assert.deepEqual(L.rechercheDeDemande({ ...vide, communes: ["Dudelange"] }, d), {});
  assert.deepEqual(L.rechercheDeDemande({ ...vide, projet: "location" }, d), {});
  // Une estimation ne fait pas une recherche d'achat.
  assert.equal(L.rechercheDeDemande(vide, { type: "Estimation", categorie: null, produit: null, ville: null }).projet, undefined);
});

await test("Croisements : 8 km et score de 50 % et plus", () => {
  const s = lire("lib/crm/croisements.ts");
  assert.match(s, /export const SCORE_MIN = 50;/);
  assert.match(s, /if \(l\.anonymise \|\| l\.a_anonymiser\) continue;/);
  assert.match(lire("lib/crm/biens-proximite.ts"), /\b8\b/);
});

// ---------------------------------------------------------------------------
// Texte modifiable
// ---------------------------------------------------------------------------
await test("Modeles : texte modifie accepte, passage entre crochets invente refuse", async () => {
  const { texteValide } = await import("../lib/email/modeles-clients");
  const v = texteValide("voeux", "fr")!;
  assert.ok(v);
  assert.equal(C.validerTexte("voeux", "fr", { objet: v.objet, paragraphes: [...v.paragraphes, "Une phrase en plus."] }).ok, true);
  assert.deepEqual(C.validerTexte("voeux", "fr", { objet: v.objet, paragraphes: ["Bonjour [MOT_DE_PASSE]"] }), { ok: false, erreur: "champ_inconnu" });
  assert.deepEqual(C.validerTexte("voeux", "fr", { objet: "a\nb", paragraphes: v.paragraphes }), { ok: false, erreur: "objet" });
  assert.deepEqual(C.validerTexte("voeux", "fr", { objet: v.objet, paragraphes: [] }), { ok: false, erreur: "paragraphes" });
  assert.deepEqual(C.validerTexte("inconnu", "fr", { objet: "x", paragraphes: ["y"] }), { ok: false, erreur: "modele" });
});

// ---------------------------------------------------------------------------
// Garde-fous du chantier
// ---------------------------------------------------------------------------
const FICHIERS = [
  "lib/email/campagnes.ts", "lib/email/regles-envoi.ts", "lib/email/jetons.ts", "lib/email/fetes.ts", "lib/email/apercu-fictif.ts",
  "lib/crm/liste-enrichie.ts", "lib/crm/liste-filtres.ts", "lib/crm/croisements.ts", "lib/crm/anonymiser.ts", "lib/crm/vues-contacts.ts",
  "app/admin/emails/actions.ts", "app/admin/contacts/actions.ts", "app/api/garder-contact/route.ts", "app/api/garder-contact/un-clic/[jeton]/route.ts",
];

await test("Journaux techniques : codes seulement, jamais un nom, un e-mail ou un telephone", () => {
  for (const f of FICHIERS) {
    for (const m of lire(f).matchAll(/console\.(?:log|error|warn|info)\(([^;]*)\);/g)) {
      assert.ok(!/\b(email|nom|prenom|telephone|tel|to|jeton|l\.email|contact)\b(?!_)/.test(m[1].replace(/"[^"]*"/g, "")), `${f} : ${m[0]}`);
    }
  }
  const tout = journaux.join("\n");
  for (const interdit of ["Client Exemple", "exemple1@domaine-test.lu", "+352 000 000 001", "a".repeat(43), "b".repeat(43)]) assert.ok(!tout.includes(interdit), interdit);
});

await test("Aucune donnee client vers une IA", () => {
  for (const f of FICHIERS) {
    const imports = lire(f).split("\n").filter((x) => /^\s*(import|export) .* from |import\(/.test(x)).join("\n");
    assert.ok(!/claude\/client|conformite\/versia|@anthropic-ai|mistral/i.test(imports), f);
  }
});

await test("Actions serveur : garde admin ecrite dans chaque fonction", () => {
  for (const f of ["app/admin/emails/actions.ts", "app/admin/contacts/actions.ts"]) {
    const s = lire(f);
    const fonctions = [...s.matchAll(/export async function (\w+)\([^)]*\)[^{]*\{\n([^\n]*)\n([^\n]*)/g)];
    assert.ok(fonctions.length > 0, f);
    for (const m of fonctions) assert.match(m[2] + m[3], /const admin = await requireAdmin\(\);[\s\S]*if \(!admin\.ok\) return/, `${f} : ${m[1]}`);
  }
});

await test("Textes : ni adresse ni telephone de MAPA, aucun tiret long dans les messages", () => {
  for (const loc of ["fr", "en", "de"]) {
    const m = JSON.parse(lire(`messages/${loc}.json`)) as Record<string, unknown>;
    const s = JSON.stringify({ a: m.admin_emails, b: m.admin_liste, c: m.garder_contact });
    assert.ok(!/@mapa|mapaproperty\.lu|mapagroup|\+352/.test(s), loc);
    assert.ok(!/[–—]/.test(s), loc);
  }
});

console.log(`\n${ok} OK, ${ko} ECHEC`);
process.exit(ko ? 1 : 0);
