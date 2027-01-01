// Controles des actions de l'avis de valeur, des reglages des prix, de
// l'import officiel et des brouillons Outlook (nuit du 27 dec. 2026).
// En memoire : fausse session, fausse base, faux SMTP, faux client IMAP.
// Aucun reseau, aucun .env.local, donnees fictives seulement.
// Lancement : node --import tsx scripts/test-avis-actions.mts
import { strict as assert } from "node:assert";
import { randomBytes } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { as, session } from "./test-helpers/fake-next";
import { installFakeSupabase } from "./test-helpers/fake-supabase";

const root = join(import.meta.dirname, "..");
const lire = (p: string) => readFileSync(join(root, p), "utf8");
let ok = 0;
let ko = 0;
const vraiLog = console.log;
const sorties: string[] = [];
const note = (...x: unknown[]) => void sorties.push(x.map((y) => (typeof y === "string" ? y : JSON.stringify(y))).join(" "));
Object.assign(console, { error: note, warn: note, info: note });
const test = async (nom: string, fn: () => void | Promise<void>) => {
  try {
    await fn();
    ok++;
    vraiLog(`PASS ${nom}`);
  } catch (e) {
    ko++;
    vraiLog(`FAIL ${nom}\n  ${e instanceof Error ? e.message : e}`);
  }
};
for (const k of ["OUTLOOK_BROUILLONS_ACTIF", "IONOS_IMAP_HOST", "IONOS_IMAP_USER", "IONOS_IMAP_PASSWORD", "NEXT_PUBLIC_SITE_URL", "VERCEL_ENV"]) delete process.env[k];
process.env.FIELD_ENCRYPTION_KEY = randomBytes(32).toString("base64");
Object.assign(process.env, { SMTP_HOST: "smtp.fictif.invalid", SMTP_PORT: "465", SMTP_USER: "fictif", SMTP_PASSWORD: "fictif" });
const ID = "00000000-0000-4000-8000-0000000000e1";
const db = installFakeSupabase({ estimation_requests: [], estimation_avis: [], estimation_envois: [], email_log: [], email_preferences: [], crm_contacts: [], crm_historique: [], reglages_prix: [], reglages_prix_historique: [], prix_officiels_imports: [], prix_officiels_lignes: [], email_modeles_textes: [], properties: [] });
db.unique.estimation_avis = "estimation_id"; // cle primaire du SQL 70
const nodemailer =createRequire(import.meta.url)("nodemailer") as { createTransport: () => unknown };
type Envoi = { to: unknown; subject?: string; html?: string; attachments?: { filename: string }[] };
const envois: Envoi[] = [];
let panne = false;
nodemailer.createTransport = () => ({
  sendMail: async (m: Envoi) => {
    // Refus net du serveur d'e-mail : rien n'est parti (la reponse perdue : test-corrections-2.mts).
    if (panne) throw Object.assign(new Error("panne fictive"), { code: "EAUTH" });
    envois.push(m);
  },
});

const S = await import("../app/admin/estimations/avis-actions");
const P = await import("../app/admin/reglages-prix/actions");
const M = await import("../app/admin/emails/outlook-actions");
const O = await import("../lib/email/outlook");
const A = await import("../lib/estimation/avis");
const I = await import("../lib/estimation/avis-import");
const L = await import("../lib/email/layout");
const { MODELES_EMAIL, LANGUES_EMAIL, texteValide } = await import("../lib/email/modeles-clients");
const { modelePourOutlook, lireSaisie } = await import("../lib/email/modele-outlook");

const bien = { type: "appartement", commune: "Steinfort", livingSurface: 85, condition: "good", lift: true, replyLang: "fr", delaiVente: "3_mois" };
const avis = A.preparerAvis(bien, A.REGLAGES_VIDES, { annee: 2026 })!;
const change = (x: Record<string, unknown> = {}) => ({ prix: avis.prix, ajustement: 2, surface: 85, fourchettePct: 5, pcts: avis.lignes.map(() => 1), montants: avis.montants.map((m) => ({ montant: m.montant })), langue: "fr", ...x });
const depart = () => {
  as("admin");
  envois.length = 0;
  db.missing.clear();
  db.tables.estimation_avis = [];
  db.tables.estimation_envois = [];
  db.tables.estimation_requests = [{ id: ID, created_at: "2027-01-06T10:00:00Z", contact_name: "Client Exemple 1", contact_email: "exemple1@domaine-test.lu", consent: true, locale: "fr", inputs: bien, client_output: {}, internal_output: null, status: "new" }];
};

await test("sans session admin complete : toutes les actions refusees, rien d'ecrit", async () => {
  depart();
  for (const qui of ["anonymous", "no_second_factor", "stranger"] as const) {
    as(qui);
    const r: { ok: boolean; erreur?: string }[] = [
      await S.enregistrerAvisAction(ID, change()),
      await S.envoyerAvisAction(ID, change()),
      await S.brouillonAvisAction(ID, change()),
      await S.emailAvisAction(ID, change()),
      await S.marquerEnvoyeAction(ID, change()),
      await P.changerReglagesAction([{ genre: "commune", cle: "Steinfort", valeur: 1 }], ""),
      await P.repondrePropositionAction("ascenseur", "oui", 3, true, ""),
      await P.importerPrixOfficielsAction(new FormData()),
      await M.copierModeleAction("suivi-demande", "fr", "general", {}),
      await M.deposerModeleAction("suivi-demande", "fr", "general", {}),
    ];
    for (const x of r) assert.deepEqual([x.ok, x.erreur], [false, "session"], qui);
  }
  assert.equal(db.tables.estimation_avis.length + db.tables.reglages_prix.length + envois.length, 0);
});
await test("enregistrer : changements gardes, bornes refusees, SQL 70 absent dit clairement", async () => {
  depart();
  assert.deepEqual(await S.enregistrerAvisAction(ID, change()), { ok: true });
  const l = db.tables.estimation_avis[0] as { avis: typeof avis; statut: string };
  assert.deepEqual([l.avis.ajustement, l.statut], [2, "a_faire"]);
  assert.deepEqual(await S.enregistrerAvisAction(ID, change({ prix: -1 })), { ok: false, erreur: "valeurs" });
  assert.deepEqual(await S.enregistrerAvisAction("../x", change()), { ok: false, erreur: "introuvable" });
  db.missing.add("estimation_avis");
  assert.deepEqual(await S.enregistrerAvisAction(ID, change()), { ok: false, erreur: "sql70" });
});
await test("valider et envoyer : un e-mail avec le PDF, avis note envoye, jamais deux fois ni modifie ensuite", async () => {
  depart();
  const debut = Date.now();
  assert.deepEqual(await S.envoyerAvisAction(ID, change()), { ok: true });
  // Date et heure de l'envoi, a Luxembourg : l'avant et l'apres encadrent la vraie (audit H25).
  const morceau = (ms: number, o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("fr-FR", { timeZone: "Europe/Luxembourg", ...o }).format(ms);
  const attendus = [debut, Date.now()].map((ms) => ({ jour: morceau(ms, { day: "numeric" }), annee: morceau(ms, { year: "numeric" }), heure: morceau(ms, { hour: "2-digit", minute: "2-digit" }) }));
  assert.equal(envois.length, 1);
  assert.ok(JSON.stringify(envois[0].to).includes("exemple1@domaine-test.lu"));
  assert.equal(envois[0].attachments?.length, 1);
  assert.ok(envois[0].html!.includes("Real Estate Director &amp; Exclusive Sourcing Specialist"), "signature unique");
  const l = db.tables.estimation_avis[0] as { statut: string; valide_le: string | null };
  assert.equal(l.statut, "envoye");
  assert.ok(l.valide_le);
  assert.equal(db.tables.estimation_requests[0].status, "avis_sent");
  for (const f of [S.envoyerAvisAction, S.enregistrerAvisAction, S.brouillonAvisAction, S.marquerEnvoyeAction]) {
    const x = await f(ID, change({ prix: 9000 }));
    assert.ok(!x.ok && x.erreur === "deja_envoye", JSON.stringify(x));
    const nombres = (s: string) => s.match(/\d+/g)?.map(Number) ?? [];
    assert.ok(attendus.some((a) => nombres(x.quand!.date).includes(Number(a.jour)) && nombres(x.quand!.date).includes(Number(a.annee)) && nombres(x.quand!.heure).join() === nombres(a.heure).join()), `${JSON.stringify(x.quand)}, attendu ${JSON.stringify(attendus)}`);
  }
  assert.equal(envois.length, 1);
});
await test("deux onglets en meme temps : un seul e-mail ; envoi refuse : l'avis reste a envoyer", async () => {
  depart();
  await S.enregistrerAvisAction(ID, change());
  const r = await Promise.all([S.envoyerAvisAction(ID, change()), S.envoyerAvisAction(ID, change())]);
  assert.equal(r.filter((x) => x.ok).length, 1, JSON.stringify(r));
  assert.equal(envois.length, 1);
  depart();
  panne = true;
  const e = await S.envoyerAvisAction(ID, change());
  panne = false;
  assert.deepEqual(e, { ok: false, erreur: "envoi" });
  assert.deepEqual([db.tables.estimation_avis[0].statut, db.tables.estimation_avis[0].valide_le ?? null], ["a_faire", null]);
  assert.deepEqual(await S.envoyerAvisAction(ID, change()), { ok: true }, "un nouvel essai reste possible");
});
await test("sans adresse ou sans accord : aucun envoi", async () => {
  depart();
  db.tables.estimation_requests[0].contact_email = null;
  assert.deepEqual(await S.envoyerAvisAction(ID, change()), { ok: false, erreur: "sans_email" });
  depart();
  db.tables.estimation_requests[0].consent = false;
  assert.deepEqual(await S.envoyerAvisAction(ID, change()), { ok: false, erreur: "sans_accord" });
  assert.equal(envois.length, 0);
});

await test("reglages : pas de 1 %, bornes, cles fermees, historique avec motif", async () => {
  depart();
  const mauvais = [{ genre: "commune", cle: "Steinfort", valeur: 1.5 }, { genre: "commune", cle: "Nulle Part", valeur: 1 }, { genre: "commune", cle: "Steinfort", valeur: 60 }, { genre: "ponderation", cle: "etat.inconnu", valeur: 1 }, { genre: "divers", cle: "fourchette", valeur: 40 }, { genre: "divers", cle: "toString", valeur: 5 }, { genre: "refus", cle: "etat.good", valeur: 1 }];
  for (const m of mauvais) assert.deepEqual(await P.changerReglagesAction([m as never], ""), { ok: false, erreur: "valeurs" }, JSON.stringify(m));
  assert.equal(db.tables.reglages_prix.length, 0);
  assert.deepEqual(await P.changerReglagesAction([{ genre: "commune", cle: "Steinfort", valeur: -3 }, { genre: "commune", cle: "Mamer", valeur: 0 }], " Motif  fictif "), { ok: true, n: 1 });
  const h = db.tables.reglages_prix_historique[0];
  assert.deepEqual([h.cle, h.ancienne, h.nouvelle, h.motif], ["Steinfort", 0, -3, "Motif fictif"]);
});
await test("apprentissage : rien sans clic, proposition recalculee, refus garde", async () => {
  depart();
  db.tables.reglages_prix = [];
  db.tables.estimation_avis = [2, 4, 3].map((pct, i) => ({ estimation_id: `x${i}`, statut: "envoye", valide_le: `2027-01-0${i + 1}T10:00:00Z`, avis: { ...avis, lignes: [{ critere: "ascenseur", option: "oui", pct, defaut: 0 }] } }));
  assert.equal(db.tables.reglages_prix.length, 0, "aucun reglage change seul");
  assert.deepEqual(await P.repondrePropositionAction("ascenseur", "oui", 50, true, ""), { ok: false, erreur: "proposition" }, "valeur inventee refusee");
  assert.deepEqual(await P.repondrePropositionAction("ascenseur", "oui", 3, false, ""), { ok: true, n: 1 });
  assert.equal(db.tables.reglages_prix[0].genre, "refus");
  assert.deepEqual(await P.repondrePropositionAction("ascenseur", "oui", 3, true, ""), { ok: false, erreur: "proposition" }, "deja refusee");
  db.tables.reglages_prix = [];
  assert.deepEqual(await P.repondrePropositionAction("ascenseur", "oui", 3, true, ""), { ok: true, n: 1 });
  assert.deepEqual([db.tables.reglages_prix[0].genre, db.tables.reglages_prix[0].cle, db.tables.reglages_prix[0].valeur], ["ponderation", "ascenseur.oui", 3]);
});

const CSV = "Titre fictif;;\nCommune;Prix au m2 des appartements existants;Prix au m2 des appartements en construction (VEFA)\nSteinfort;7 777 €;9 999 €\nMamer;*;10 100 €\nVille Inventee;5 000;6 000\n";
const fichier = (contenu: string | Uint8Array, plus: Record<string, string> = {}) => {
  const f = new FormData();
  f.set("fichier", new File([contenu as BlobPart], "prix-fictifs.csv"));
  for (const [k, v] of Object.entries({ genre: "appartement", periode: "3e trimestre 2026", source: "Fichier fictif", ...plus })) f.set(k, v);
  return f;
};
await test("import officiel : apercu sans ecriture, puis enregistrement avec periode et source", async () => {
  depart();
  const a = await P.importerPrixOfficielsAction(fichier(CSV));
  assert.ok(a.ok && !a.enregistre, JSON.stringify(a));
  assert.deepEqual(a.lecture.lignes, [{ commune: "Steinfort", prix: 7777 }]);
  assert.deepEqual([a.lecture.sansPrix, a.lecture.inconnues], [1, ["Ville Inventee"]]);
  assert.equal(db.tables.prix_officiels_imports.length, 0, "rien avant validation");
  const b = await P.importerPrixOfficielsAction(fichier(CSV, { genre: "vefa", enregistrer: "oui" }));
  assert.ok(b.ok && b.enregistre);
  assert.deepEqual([db.tables.prix_officiels_imports[0].periode, db.tables.prix_officiels_imports[0].source, db.tables.prix_officiels_lignes.length], ["3e trimestre 2026", "Fichier fictif", 2]);
  assert.equal(I.lirePrixOfficiels([["Commune", "Prix a l'are"], ["Kehlen", "95 000"]], "terrain").ok, true);
  assert.equal(I.lirePrixOfficiels([["Commune", "Prix a l'are"], ["Kehlen", "95 000"]], "maison").ok, false, "prix a l'are jamais pris pour un prix au m2");
});
await test("import officiel : ancien XLS, colonnes absentes et periode vide refuses clairement", async () => {
  const e = async (f: FormData) => {
    const r = await P.importerPrixOfficielsAction(f);
    return r.ok ? "ok" : r.erreur;
  };
  assert.equal(await e(fichier(new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0, 0]))), "xls");
  assert.equal(await e(fichier("A;B\n1;2\n")), "colonnes");
  assert.equal(await e(fichier(CSV, { periode: "" })), "valeurs");
});

// ---------------------------------------------------------------------------
// Outlook
// ---------------------------------------------------------------------------
const SECRET = "mot-de-passe-fictif-9271";
const env = { OUTLOOK_BROUILLONS_ACTIF: "1", IONOS_IMAP_HOST: "imap.fictif.invalid", IONOS_IMAP_USER: "boite@domaine-test.lu", IONOS_IMAP_PASSWORD: SECRET };
type Dossier = { path: string; name: string; specialUse?: string };
const faux = (dossiers: Dossier[], options: { panne?: boolean } = {}) => {
  const vu = { connexions: 0, depots: [] as { path: string; contenu: string; flags?: string[] }[], fermee: 0 };
  const creerClient = () => ({
    connect: async () => {
      vu.connexions++;
      if (options.panne) throw Object.assign(new Error(`echec pour boite@domaine-test.lu ${SECRET}`), { code: "EAUTH" });
    },
    list: async () => dossiers,
    append: async (path: string, c: Buffer, flags?: string[]) => {
      vu.depots.push({ path, contenu: c.toString("utf8"), flags });
      return { uid: 1 };
    },
    logout: async () => void vu.fermee++,
    close: () => void vu.fermee++,
  });
  return { vu, creerClient };
};
const pret = { to: "exemple1@domaine-test.lu", objet: "Objet fictif accentué", ...L.emailClient({ lang: "fr", corps: "Texte fictif." }), pieces: [{ filename: "avis-fictif.pdf", content: Buffer.from("%PDF-fictif"), contentType: "application/pdf" }] };

await test("interrupteur eteint (absent, vide, autre valeur) : aucune connexion", async () => {
  for (const v of [undefined, "", "0", "true", "oui"]) {
    const f = faux([]);
    assert.deepEqual(await O.deposerBrouillon(pret, { env: { ...env, OUTLOOK_BROUILLONS_ACTIF: v }, creerClient: f.creerClient }), { ok: false, raison: "eteint" });
    assert.equal(f.vu.connexions, 0);
  }
  assert.ok(/^OUTLOOK_BROUILLONS_ACTIF=$/m.test(lire(".env.example")) && lire(".env.example").split("\n").includes(["IONOS_IMAP_PASSWORD", ""].join("=")), "noms seulement");
});
await test("message complet : destinataire, objet, HTML, signature, piece jointe, marque brouillon", async () => {
  const f = faux([{ path: "INBOX", name: "INBOX" }, { path: "Entw&APw-rfe", name: "Autre", specialUse: "\\Drafts" }, { path: "Drafts", name: "Drafts" }]);
  assert.deepEqual(await O.deposerBrouillon(pret, { env, creerClient: f.creerClient }), { ok: true });
  const d = f.vu.depots[0];
  assert.equal(d.path, "Entw&APw-rfe", "le marqueur du serveur passe avant le nom");
  assert.deepEqual(d.flags, ["\\Draft", "\\Seen"]);
  assert.ok(/^To: exemple1@domaine-test\.lu$/m.test(d.contenu) && /^Subject: =\?UTF-8\?/m.test(d.contenu) && /^From: Julien Brebion/m.test(d.contenu));
  assert.ok(/Content-Type: text\/html/.test(d.contenu) && /Content-Type: text\/plain/.test(d.contenu) && /filename=avis-fictif\.pdf/.test(d.contenu));
  assert.ok(!/^Bcc:/m.test(d.contenu));
  assert.equal(f.vu.fermee, 1);
  for (const [nom, attendu] of [["Brouillons", "B"], ["Drafts", "B"], ["Entwürfe", "B"], ["Divers", null]] as const) assert.equal(O.dossierBrouillons([{ path: "B", name: nom }]), attendu);
});
await test("echec : message clair, mot de passe jamais dans une sortie", async () => {
  const f = faux([], { panne: true });
  sorties.length = 0;
  const r = await O.deposerBrouillon(pret, { env, creerClient: f.creerClient });
  assert.deepEqual(r, { ok: false, raison: "depot" });
  assert.ok(sorties.length > 0 && !sorties.join("\n").includes(SECRET) && !sorties.join("\n").includes("boite@"), sorties.join("\n"));
  assert.deepEqual(await O.deposerBrouillon({ ...pret, to: "exemple1@domaine-test.lu\nBcc: exemple2@domaine-test.lu" }, { env, creerClient: f.creerClient }), { ok: false, raison: "destinataire" });
  assert.equal(JSON.parse(lire("messages/fr.json")).admin_outlook.erreur_depot, "Le brouillon n'a pas pu être déposé.");
  // Le module des secrets n'est importe par aucun composant du navigateur.
  for (const c of ["components/admin/BrouillonOutlook.tsx", "app/admin/emails/_components/ModeleOutlook.tsx", "app/admin/estimations/[id]/AvisDeValeur.tsx"]) assert.ok(!/lib\/email\/outlook|IONOS_|process\.env/.test(lire(c)), c);
});
await test("cette voie n'envoie jamais d'e-mail", () => {
  for (const f of ["lib/email/outlook.ts", "app/admin/emails/outlook-actions.ts", "lib/email/modele-outlook.ts"]) assert.ok(!/sendMail|createTransport/.test(lire(f)), f);
});
await test("chaque modele, dans chaque langue, devient un e-mail complet avec la signature unique", () => {
  const s = lireSaisie({ email: "exemple1@domaine-test.lu", civilite: "Mme", nom: "Exemple", prenom: "Client", type: "maison", commune: "Steinfort", role: "vendeur" })!;
  for (const id of MODELES_EMAIL) for (const l of LANGUES_EMAIL) {
    const r = modelePourOutlook(id, l, texteValide(id, l)!, s, [{ titre: "Maison exemple", prix: "1 €", lien: "https://mapaproperty.lu/fr/biens", photo: null }], "document exemple");
    assert.ok(r.ok, `${id} ${l}`);
    assert.ok(r.email.html.includes(L.signatureHtml(l)) && r.email.html.includes(L.piedLegalHtml(l)), `${id} ${l} : signature`);
    assert.ok(r.email.html.includes("mailto:j.brebion@mapagroup.org?subject=") && !/garder-contact/.test(r.email.html), `${id} ${l} : pas de lien sans fiche`);
    assert.ok(!/\[[^\]]+\]/.test(r.email.text), `${id} ${l} : crochet non rempli`);
  }
  assert.equal(lireSaisie({ email: "pas une adresse" }), null);
});
await test("actions des modeles : copie prete ; depot eteint par defaut", async () => {
  depart();
  const c = await M.copierModeleAction("avis-de-valeur", "fr", "general", { email: "exemple1@domaine-test.lu", commune: "Steinfort" });
  assert.ok(c.ok && c.html.includes("Julien Brebion"), JSON.stringify(c).slice(0, 200));
  assert.deepEqual(await M.deposerModeleAction("avis-de-valeur", "fr", "general", {}), { ok: false, erreur: "eteint" });
  assert.deepEqual(await S.brouillonAvisAction(ID, change()), { ok: false, erreur: "eteint" });
});
await test("signature : tableaux, sans tiret long, gris a 4,5 pour 1 au moins, images en https", () => {
  const lum = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0);
  const contraste = (h: string) => 1.05 / (lum(h) + 0.05);
  for (const c of [L.EMAIL_CLIENT_COLORS.gris, L.EMAIL_CLIENT_COLORS.question, L.EMAIL_CLIENT_COLORS.titre]) assert.ok(contraste(c) >= 4.5, `${c} ${contraste(c)}`);
  assert.ok(contraste("#CDA77B") < 4.5 && contraste("#B8865A") < 4.5, "anciennes couleurs : le calcul les refuse bien");
  for (const l of LANGUES_EMAIL) {
    // Toute couleur de texte de la signature et du pied : 4,5 pour 1 au moins sur blanc.
    const textes = [...(L.signatureHtml(l) + L.piedLegalHtml(l)).matchAll(/(?<![-\w])color:(#[0-9A-Fa-f]{6})/g)].map((m) => m[1]!);
    assert.ok(textes.length > 10);
    for (const c of textes) assert.ok(contraste(c) >= 4.5, `${l} ${c} ${contraste(c).toFixed(2)}`);
    const s = L.signatureHtml(l);
    assert.equal([...s.matchAll(/font-weight:bold;color:#1F221A">[TEW]<\/td>/g)].length, 4, `${l} : T, E, W, W en sapin`);
    assert.ok(/<span style="color:#1F221A;border-bottom:1px solid #E0AF6E">/.test(s), `${l} : lien d'avis sapin souligne en cuivre`);
    const h = L.signatureHtml(l) + L.piedLegalHtml(l);
    assert.ok(!/[\u2013\u2014]|display:\s*(flex|grid|inline-block)|data:image/.test(h), l);
    for (const m of h.matchAll(/<img [^>]*>/g)) assert.ok(/src="https:\/\/mapaproperty\.lu\//.test(m[0]) && /alt="/.test(m[0]), m[0]);
  }
});

await test("textes : cles completes, memes cles en trois langues, aucun tiret long", () => {
  const langues = ["fr", "en", "de"].map((l) => JSON.parse(lire(`messages/${l}.json`)));
  for (const ns of ["admin_outlook", "admin_avis", "admin_prix", "admin_signature"]) {
    const ref = Object.keys(langues[0][ns]).sort();
    for (const m of langues) {
      assert.deepEqual(Object.keys(m[ns]).sort(), ref, ns);
      assert.ok(!/[\u2013\u2014]/.test(JSON.stringify(m[ns])), ns);
    }
  }
  // Chaque cle ecrite dans un composant existe.
  const fichiers: [string, string][] = [
    ["admin_outlook", "components/admin/BrouillonOutlook.tsx"],
    ["admin_outlook", "app/admin/emails/_components/ModeleOutlook.tsx"],
    ["admin_avis", "app/admin/estimations/[id]/AvisDeValeur.tsx"],
    ...["page.tsx", ...readdirSync(join(root, "app/admin/reglages-prix/_components")).map((f) => `_components/${f}`)].map((f): [string, string] => ["admin_prix", `app/admin/reglages-prix/${f}`]),
  ];
  for (const [ns, f] of fichiers) for (const m of lire(f).matchAll(/\bt\("([a-z0-9_]+)"/gi)) assert.ok(m[1] in langues[0][ns], `${f} : ${ns}.${m[1]}`);
  // Codes d'erreur des actions : tous traduits.
  const codes = (f: string) => [...lire(f).matchAll(/erreur: "([a-z0-9_]+)"/g)].map((m) => m[1]);
  for (const c of codes("app/admin/reglages-prix/actions.ts")) assert.ok(`erreur_${c}` in langues[0].admin_prix, c);
  for (const c of codes("app/admin/estimations/avis-actions.ts")) assert.ok(`erreur_${c}` in langues[0].admin_avis, c);
  for (const c of [...codes("app/admin/emails/outlook-actions.ts"), "eteint", "configuration", "destinataire", "depot"]) assert.ok(`erreur_${c}` in langues[0].admin_outlook, c);
});
await test("aucun appel exterieur pendant ces controles", () => {
  assert.deepEqual(db.blocked, []);
  assert.ok(session.revalidated.length > 0);
});

vraiLog(`\n${ok} OK, ${ko} ECHEC`);
if (ko) process.exit(1);
