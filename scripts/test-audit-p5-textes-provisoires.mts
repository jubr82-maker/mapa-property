// Audit du 28 dec. 2026, priorite 5, defaut A44 : la notice « Vos donnees
// personnelles » partait au client avec « [PHRASE SUR L'HEBERGEMENT A VALIDER
// ...] ». Aucun document qui contient un texte a valider ne peut plus etre
// cree : ni PDF, ni Word, ni envoi, ni pack, ni telechargement, ni avis de
// valeur, dans aucune langue. Fausse base en memoire, faux serveur d'e-mail,
// personnes inventees, aucun reseau.
// Lancement :
//   node --import ./scripts/test-helpers/no-network.mjs --import tsx scripts/test-audit-p5-textes-provisoires.mts
import { as } from "./test-helpers/fake-next";
import { strict as assert } from "node:assert";
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { NextRequest } from "next/server";
import { installFakeSupabase } from "./test-helpers/fake-supabase";
import type { Bloc, Document } from "../lib/conformite/documents/modele";
import type { Avis } from "../lib/estimation/avis";

let ok = 0;
let ko = 0;
const test = async (nom: string, fn: () => void | Promise<void>) => {
  try {
    await fn();
    ok++;
    console.log(`PASS ${nom}`);
  } catch (e) {
    ko++;
    console.log(`FAIL ${nom}\n  ${e instanceof Error ? e.message.slice(0, 500) : e}`);
  }
};
const lire = (p: string) => readFileSync(join(import.meta.dirname, "..", p), "utf8");

process.env.FIELD_ENCRYPTION_KEY = randomBytes(32).toString("base64");
for (const k of ["OUTLOOK_BROUILLONS_ACTIF", "NEXT_PUBLIC_SITE_URL", "VERCEL_ENV"]) delete process.env[k];
Object.assign(process.env, { SMTP_HOST: "smtp.fictif.invalid", SMTP_PORT: "465", SMTP_USER: "fictif", SMTP_PASSWORD: "fictif" });
const db = installFakeSupabase({});
db.unique.estimation_avis = "estimation_id";
type Mail = { to: unknown; attachments?: { filename: string }[] };
const mails: Mail[] = [];
const nodemailer = createRequire(import.meta.url)("nodemailer") as { createTransport: () => unknown };
nodemailer.createTransport = () => ({ sendMail: async (m: Mail) => void mails.push(m) });

const G = await import("../lib/conformite/documents/generer");
const { poserHebergementFictif, remettreHebergementReel, HEBERGEMENT_REEL } = await import("./test-helpers/hebergement-fictif");
const { rendrePdf } = await import("../lib/conformite/documents/pdf");
const { rendreDocx } = await import("../lib/conformite/documents/docx");
const { questionnairePersonne, questionnaireSociete } = await import("../lib/conformite/documents/questionnaires");
const { listePieces } = await import("../lib/conformite/documents/pieces");
const { noticeDonnees } = await import("../lib/conformite/documents/notice");
const { dossierConformite } = await import("../lib/conformite/documents/dossier");
const { documentOrganisation } = await import("../lib/conformite/documents/organisation");
const { sceller } = await import("../lib/conformite/chiffrement");
const VO = await import("../lib/estimation/value-opinion-pdf");
const { generateValueOpinionPdf, loadValueOpinionMessages } = await import("../lib/estimation/value-opinion-generate");
const { genererRepere } = await import("../lib/estimation/repere-pdf");
const A = await import("../lib/estimation/avis");
const envoiTout = (await import("../app/admin/conformite/actions")).envoyerDocumentsClientAction;
const envoiChoix = (await import("../app/admin/affaires/actions")).envoyerDocumentsChoisisAction;
const { creerPackAction } = await import("../app/admin/contacts/controles-actions");
const AV = await import("../app/admin/estimations/avis-actions");
const routeDocument = (await import("../app/api/admin/affaires/documents/route")).GET;
const routeModele = (await import("../app/api/admin/conformite/modeles/[cle]/route")).GET;
const routeAvis = await import("../app/api/admin/exports/estimations/[id]/avis-de-valeur/route");
const routeAvisLignes = (await import("../app/api/admin/exports/estimations/[id]/avis-indicatif/route")).GET;
// Avant la correction, ce fichier n'existe pas : le controle echoue, il ne s'arrete pas.
const chemin = "../lib/documents/texte-provisoire";
const TP = (await import(chemin).catch(() => null)) as null | { textesProvisoires: (...x: unknown[]) => string[] };
as("admin");

const LANGUES = ["fr", "en", "de"] as const;
const FICTIFS = { fr: "[TEXTE FICTIF À VALIDER]", en: "Fictional sentence, to be validated", de: "Fiktiver Satz, noch zu ergänzen", lb: "[TEXTE FICTIF À VALIDER]" };
/** Refuse a cause du texte provisoire, et le texte est cite. */
const refuse = async (f: () => Promise<unknown>, cite: string, ou: string) => {
  const e = await f().then(() => null, (x: unknown) => x as Error & { textes?: string[] });
  assert.ok(e, `${ou} : document cree`);
  assert.equal(e.name, "TexteProvisoire", `${ou} : ${e.message}`);
  assert.ok(e.textes?.some((t) => t.includes(cite)), `${ou} : texte non cite`);
};

const DOCS_ORG = { responsable: "Personne Exemple", suppleant: "Agent Exemple", goamlLe: "01/01/2026", politiqueVersion: "1", aujourdhui: "28/12/2026", chiffres: null };
const pre = (l: (typeof LANGUES)[number]) => ({ langue: l, referenceAffaire: "A-2026-0601", role: "acquereur" as const, identite: { nom: "Exemple" }, bien: {} });
/** Tous les documents que le site sait creer a partir du modele commun. */
const documents = (): [string, Document][] => [
  ...LANGUES.flatMap((l): [string, Document][] => [
    [`questionnaire personne ${l}`, questionnairePersonne(G.TEXTES[l], pre(l))],
    [`questionnaire societe ${l}`, questionnaireSociete(G.TEXTES[l], { ...pre(l), societe: { denomination: "Société Exemple" } })],
    ...(["vendeur", "acquereur", "bailleur", "locataire", "mandataire"] as const).map((role): [string, Document] => [
      `pieces ${role} ${l}`,
      listePieces(G.TEXTES[l], { langue: l, role, typeClient: "personne_physique", avecPret: null, mandataire: false, typeAffaire: "vente", referenceAffaire: "A-2026-0601" }),
    ]),
    [`notice ${l}`, noticeDonnees(G.TEXTES[l], { langue: l, nomClient: "Client Exemple", dateRemise: "28/12/2026" })],
  ]),
  ["dossier interne", dossierConformite({ dossier: { reference: "KYC-2026-0601" }, referenceAffaire: "A-2026-0601", role: "acquereur", typeClient: "personne_physique", nomOuDenomination: "C-2026-0601", bien: null, prix: null, filtrages: [] })],
  ...(["nomination", "politique", "evaluation"] as const).map((c): [string, Document] => [c, documentOrganisation(c, DOCS_ORG)]),
];
const rendus = [["pdf", rendrePdf], ["docx", rendreDocx]] as const;

await test("texte actuel : la notice est refusee en PDF et en Word, dans les trois langues ; tous les autres documents se creent", async () => {
  for (const [nom, d] of documents()) for (const [f, rendre] of rendus) {
    if (nom.startsWith("notice")) await refuse(() => rendre(d), HEBERGEMENT_REEL[d.langue], `${nom} ${f}`);
    else assert.ok((await rendre(d)).length > 1000, `${nom} ${f}`);
  }
});
await test("notice complete (phrase fictive) : acceptee en PDF et en Word, dans les trois langues", async () => {
  poserHebergementFictif();
  try {
    for (const [nom, d] of documents().filter(([n]) => n.startsWith("notice"))) for (const [f, rendre] of rendus) assert.ok((await rendre(d)).length > 1000, `${nom} ${f}`);
  } finally {
    remettreHebergementReel();
  }
});
await test("texte provisoire glisse dans chaque document : refuse, en PDF et en Word", async () => {
  poserHebergementFictif();
  try {
    for (const [nom, d] of documents()) for (const [f, rendre] of rendus) {
      await refuse(() => rendre({ ...d, blocs: [...d.blocs, { t: "paragraphe", texte: FICTIFS[d.langue] }] }), FICTIFS[d.langue], `${nom} ${f}`);
    }
  } finally {
    remettreHebergementReel();
  }
});
await test("quel que soit l'endroit du document (titre, champ, valeur, case, tableau, liste, encadre) : refuse", async () => {
  const x = FICTIFS.fr;
  const endroits: Bloc[] = [
    { t: "titre", texte: x }, { t: "sous_titre", texte: x }, { t: "section", texte: x }, { t: "encadre", texte: x },
    { t: "champs", champs: [{ id: "a", libelle: x }] }, { t: "champs", champs: [{ id: "a", libelle: "Nom", valeur: x }] },
    { t: "choix", id: "c", question: x, options: [{ code: "oui", libelle: "Oui" }] }, { t: "choix", id: "c", options: [{ code: "oui", libelle: x }] },
    { t: "choix", id: "c", options: [{ code: "oui", libelle: "Oui" }], precision: { id: "p", libelle: x } },
    { t: "tableau", id: "t", colonnes: [{ libelle: x, largeur: 100, type: "fixe" }], lignes: [["a"]] }, { t: "tableau", id: "t", colonnes: [{ libelle: "a", largeur: 100, type: "fixe" }], lignes: [["b"], [x]] },
    { t: "liste", items: ["a", x] },
  ];
  for (const b of endroits) for (const [f, rendre] of rendus) await refuse(() => rendre({ titre: "Document fictif", langue: "fr", blocs: [b] }), x, `${b.t} ${f}`);
  for (const [f, rendre] of rendus) await refuse(() => rendre({ titre: x, langue: "fr", blocs: [] }), x, `titre du fichier ${f}`);
});
await test("reconnaissance : les marques provisoires sont vues, les phrases normales passent", () => {
  assert.ok(TP, "lib/documents/texte-provisoire absent");
  for (const x of [
    HEBERGEMENT_REEL.fr, "[phrase à écrire]", "Texte à valider", "À VALIDER par Julien", "a valider", "à\u00a0valider", "À compléter", "Durée : à compléter", "Ces CGV constituent une base de travail", "Texte provisoire", "TODO", "À valider".normalize("NFD"),
    "These Terms are a working draft", "To be validated", "To be completed", "Placeholder", "Draft text", "Provisional wording",
    "erstellte Arbeitsvorlage", "zu validieren", "noch zu ergänzen", "Textentwurf", "Vorläufiger Text", "Platzhalter", "ze validéieren",
  ]) assert.equal(TP.textesProvisoires(x).length, 1, x);
  for (const x of [
    "", "[ ]", "[x]", "à préciser", "to be confirmed", "noch offen", "Pièce en cours de validité", "les documents à compléter", "Vos documents à compléter", "Your documents to complete", "Ihre auszufüllenden Unterlagen",
    "Document interne. À signer par le gérant", "Non calculé : à compter dans les dossiers", "Autre (préciser)", "12 rue de l'Exemple, L-1234 Mamer", "todos os santos", "validé par", null, undefined, 12,
  ]) assert.deepEqual(TP.textesProvisoires(x), [], String(x));
});

// ---------------------------------------------------------------------------
// Affaire : generation, envois, telechargements
// ---------------------------------------------------------------------------
const AFF = "00000000-0000-4000-8000-000000000601";
const PARTIE = "00000000-0000-4000-8000-000000000602";
const REF = "C-2026-0601";
const semer = (langue = "fr") => {
  mails.length = 0;
  const contact = {
    id: "00000000-0000-4000-8000-000000000603", reference: REF, cree_le: "2026-12-01T08:00:00Z", type_contact: "personne_physique", langue, roles: ["acheteur"], types_bien: [], communes: [], options_bien: [], vend_types_bien: [], fusionne_dans: null, anonymise_le: null,
    ...sceller("crm_contacts", { nom: "Exemple 601", prenom: "Client", telephone: "+352 000 000 601", email: "exemple601@domaine-test.lu" }),
  };
  Object.assign(db.tables, {
    crm_contacts: [contact], crm_historique: [], envois_documents_client: [], journal_acces_conformite: [],
    crm_affaires: [{ id: AFF, reference: "A-2026-0601", type_affaire: "vente", prix: 500000, statut: "en_cours", ...sceller("crm_affaires", { date_compromis_prevue: null, notaire: null }), champs_inconnus: ["adresse", "date_compromis", "date_acte", "prix", "notaire"] }],
    crm_parties: [{ id: PARTIE, affaire_id: AFF, contact_id: contact.id, role: "acquereur", avec_pret: null, contact, societe: null, kyc_dossiers: null }],
    conformite_reglages: [{ id: 1, traduction_en_validee: true, traduction_de_validee: true }],
  });
};
const provisoire = (r: unknown, l: (typeof LANGUES)[number], cle: "erreur" | "raison" | "error") => {
  const x = r as Record<string, unknown>;
  assert.equal(x[cle], "texte_provisoire", JSON.stringify(r));
  assert.ok(String(x.texte).includes(HEBERGEMENT_REEL[l]), JSON.stringify(r));
};
await test("generation pour une partie : refusee avec la notice, le questionnaire et la liste seuls passent, tout passe une fois la phrase ecrite", async () => {
  const { chargerAffaire } = await import("../lib/conformite/donnees");
  const { supabaseService } = await import("../lib/supabase-service");
  semer();
  const a = await chargerAffaire(supabaseService(), AFF);
  assert.ok(a.ok, JSON.stringify(a));
  const noms = G.nomsFichiers("A-2026-0601", "acquereur");
  const reglages = { traduction_en_validee: true, traduction_de_validee: true };
  const generer = (langue: (typeof LANGUES)[number], seulement?: string[]) => G.genererDocumentsClient(a.valeur, PARTIE, { langue, reglages, ...(seulement ? { seulement } : {}) } as never);
  for (const l of LANGUES) {
    provisoire(await generer(l), l, "erreur");
    provisoire(await generer(l, [noms.notice]), l, "erreur");
    const sans = await generer(l, [noms.questionnairePdf, noms.pieces]);
    assert.ok(sans.ok && sans.fichiers.length === 2, `${l} : questionnaire et pieces`);
    poserHebergementFictif();
    const tout = await generer(l);
    remettreHebergementReel();
    assert.ok(tout.ok && tout.fichiers.length === 4, `${l} : complet`);
  }
});
await test("envoi des documents d'une affaire : rien ne part, le texte est cite ; sans la notice, l'envoi part", async () => {
  for (const l of LANGUES) {
    semer(l);
    provisoire(await envoiTout({ affaireId: AFF, partieId: PARTIE, langue: l }), l, "raison");
    provisoire(await envoiChoix({ affaireId: AFF, partieId: PARTIE, langue: l, documents: ["pieces", "notice"] }), l, "raison");
    assert.equal(mails.length, 0, `${l} : e-mail parti`);
    assert.equal(db.tables.envois_documents_client.length, 0, `${l} : envoi inscrit`);
    const r = await envoiChoix({ affaireId: AFF, partieId: PARTIE, langue: l, documents: ["questionnaire", "pieces"] });
    assert.ok(r.ok, JSON.stringify(r));
    assert.equal(mails.length, 1);
    assert.ok(!mails[0].attachments!.some((f) => /Notice/.test(f.filename)));
  }
});
await test("pack d'un contact : refuse, rien ne part, rien dans l'historique ; accepte une fois la phrase ecrite", async () => {
  for (const l of LANGUES) {
    semer(l);
    provisoire(await creerPackAction({ reference: REF }), l, "erreur");
    assert.equal(mails.length, 0, `${l} : e-mail parti`);
    assert.equal(db.tables.crm_historique.length, 0);
    poserHebergementFictif();
    const r = await creerPackAction({ reference: REF });
    remettreHebergementReel();
    assert.ok(r.ok, JSON.stringify(r));
    assert.equal(mails.length, 1);
  }
});
await test("journal : aucun envoi note quand le document est refuse ; un envoi note, avant de partir ; journal en panne, rien ne part", async () => {
  const notes = () => db.tables.journal_acces_conformite.filter((l) => l.action === "envoi").length;
  for (const [nom, f, cle] of [["affaire", () => envoiTout({ affaireId: AFF, partieId: PARTIE, langue: "fr" }), "raison"], ["documents choisis", () => envoiChoix({ affaireId: AFF, partieId: PARTIE, langue: "fr", documents: ["pieces", "notice"] }), "raison"], ["pack",() => creerPackAction({ reference: REF }), "erreur"]] as const) {
    semer();
    provisoire(await f(), "fr", cle);
    assert.deepEqual([notes(), mails.length], [0, 0], `${nom} : envoi note au journal`);
    poserHebergementFictif();
    try {
      const r = await f();
      assert.ok(r.ok, JSON.stringify(r));
      assert.deepEqual([notes(), mails.length], [1, 1], nom);
      semer();
      db.missing.add("journal_acces_conformite");
      assert.equal(((await f()) as unknown as Record<string, unknown>)[cle], "journal", nom);
      assert.equal(mails.length, 0, `${nom} : parti sans journal`);
    } finally {
      db.missing.clear();
      remettreHebergementReel();
    }
  }
});
await test("telechargement de la notice (affaire et modele) : refuse avec un message lisible ; les autres documents se telechargent", async () => {
  const document = (doc: string) => routeDocument(new NextRequest(`http://local.test/api/admin/affaires/documents?affaire=${AFF}&partie=${PARTIE}&doc=${doc}`));
  const lisible = async (r: Response, l: (typeof LANGUES)[number], ou: string) => {
    assert.equal(r.status, 409, ou);
    assert.match(r.headers.get("content-type") ?? "", /text\/plain/, ou);
    assert.equal(r.headers.get("content-disposition"), null, ou);
    const texte = await r.text();
    assert.ok(texte.includes(HEBERGEMENT_REEL[l]) && /valider/.test(texte) && texte.length > HEBERGEMENT_REEL[l].length + 40, `${ou} : ${texte}`);
  };
  for (const l of LANGUES) {
    semer(l);
    await lisible(await document("notice"), l, `notice ${l}`);
    for (const doc of ["questionnaire_pdf", "questionnaire_docx", "pieces"]) assert.equal((await document(doc)).status, 200, `${doc} ${l}`);
  }
  const modele = (cle: string, format: string) => routeModele(new Request(`http://local.test/m?format=${format}`), { params: Promise.resolve({ cle }) });
  for (const format of ["pdf", "docx"]) {
    await lisible(await modele("notice", format), "fr", `modele notice ${format}`);
    assert.equal((await modele("questionnaire_personne", format)).status, 200, format);
  }
});

// ---------------------------------------------------------------------------
// Estimation : avis de valeur (deux formes) et repere de la commune
// ---------------------------------------------------------------------------
const EST = "00000000-0000-4000-8000-0000000006e1";
const bien = { type: "appartement", commune: "Steinfort", livingSurface: 85, condition: "good", lift: true, replyLang: "fr", delaiVente: "3_mois" };
const avis: Avis = A.preparerAvis(bien, A.REGLAGES_VIDES, { annee: 2026 })!;
const ligne = (nom: string) => ({ id: EST, created_at: "2026-12-28T10:00:00Z", contact_name: nom, inputs: bien, client_output: null, internal_output: null });
await test("avis de valeur, deux formes, chaque langue : complet accepte, texte provisoire refuse", async () => {
  for (const l of ["fr", "en", "de"] as const) {
    assert.ok((await generateValueOpinionPdf(ligne("Client Exemple"), l)).length > 1000, l);
    await refuse(() => generateValueOpinionPdf(ligne(FICTIFS[l]), l), FICTIFS[l], `avis ${l}`);
    const m = structuredClone(await loadValueOpinionMessages(l)) as { value_opinion: Record<string, string> };
    m.value_opinion.a3 = FICTIFS[l];
    await refuse(() => VO.buildValueOpinionPdf(ligne("Client Exemple"), l, m), FICTIFS[l], `avis, texte ${l}`);
  }
  for (const l of ["fr", "en", "de", "lb"] as const) {
    assert.ok((await generateValueOpinionPdf(ligne("Client Exemple"), l, { avis })).length > 1000, l);
    await refuse(() => generateValueOpinionPdf(ligne(FICTIFS[l]), l, { avis }), FICTIFS[l], `avis ligne par ligne ${l}`);
  }
});
await test("repere de la commune, quatre langues : complet accepte, texte provisoire refuse", async () => {
  for (const l of ["fr", "en", "de", "lb"] as const) {
    assert.ok((await genererRepere({ type: "appartement", commune: "Steinfort", langue: l })).length > 1000, l);
    const imports = [{ commune: "Steinfort", genre: "appartement" as const, prix: 7777, periode: "2026 T3", source: FICTIFS[l] }];
    await refuse(() => genererRepere({ type: "appartement", commune: "Steinfort", langue: l, imports }), FICTIFS[l], `repere ${l}`);
  }
  assert.throws(() => VO.creerDocument({ titre: FICTIFS.fr, sujet: "Exemple" }), /TEXTE FICTIF/);
});
await test("avis de valeur : envoi, brouillon et telechargements refuses, rien ne part, l'avis reste a envoyer", async () => {
  mails.length = 0;
  Object.assign(db.tables, {
    estimation_avis: [], estimation_envois: [], email_log: [], email_preferences: [], reglages_prix: [], prix_officiels_imports: [],
    estimation_requests: [{ ...ligne(FICTIFS.fr), contact_email: "exemple602@domaine-test.lu", consent: true, locale: "fr", client_output: {}, status: "new" }],
  });
  const change = { prix: avis.prix, ajustement: 0, surface: 85, fourchettePct: 5, pcts: avis.lignes.map(() => 0), montants: avis.montants.map((m) => ({ montant: m.montant })), langue: "fr" };
  for (const f of [AV.envoyerAvisAction, AV.brouillonAvisAction]) {
    const r = (await f(EST, change)) as { ok: boolean; erreur?: string; texte?: string };
    assert.deepEqual([r.ok, r.erreur], [false, "texte_provisoire"]);
    assert.ok(r.texte?.includes(FICTIFS.fr));
  }
  assert.equal(mails.length, 0);
  assert.deepEqual([db.tables.estimation_envois.length, db.tables.estimation_avis.length, db.tables.estimation_requests[0].status], [0, 0, "new"]);
  const params = () => ({ params: Promise.resolve({ id: EST }) });
  const b = await routeAvisLignes(new Request("http://local.test/a"), params());
  assert.equal(b.status, 409);
  assert.ok((await b.text()).includes(FICTIFS.fr));
  const c = await routeAvis.POST(new Request("http://local.test/a", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ lang: "fr", annexes: {} }) }), params());
  assert.equal(c.status, 409);
  const corps = (await c.json()) as { error?: string; texte?: string };
  assert.equal(corps.error, "texte_provisoire");
  assert.ok(corps.texte?.includes(FICTIFS.fr));
});

// ---------------------------------------------------------------------------
// Messages et liste des textes
// ---------------------------------------------------------------------------
await test("messages : le refus est ecrit dans les trois langues, avec le texte qui manque", () => {
  for (const l of LANGUES) {
    const m = JSON.parse(lire(`messages/${l}.json`));
    for (const x of [m.admin_affaires.erreurs.texte_provisoire, m.admin_contact_complet.erreurs.texte_provisoire, m.admin_avis.erreur_texte_provisoire, m.admin_outlook.erreur_texte_provisoire, m.admin_protection.provisional_text]) {
      assert.ok(typeof x === "string" && x.includes("{texte}") && !/[\u2013\u2014]/.test(x), `${l} : ${x}`);
    }
  }
});
await test("liste pour Julien : chaque texte provisoire du code y est, avec son fichier et sa ligne exacte", () => {
  assert.ok(TP, "lib/documents/texte-provisoire absent");
  const md = lire("docs/audit-20261228/textes-provisoires.md");
  let vus = 0;
  for (const f of ["lib/conformite/documents/textes-fr.ts", "lib/conformite/documents/textes-en.ts", "lib/conformite/documents/textes-de.ts", ...["cgv", "cgu", "rgpd", "honoraires", "mentions", "broker-position", "intelligence-artificielle"].map((x) => `lib/legal/${x}.ts`)]) {
    lire(f).split("\n").forEach((l, i) => {
      if (/^\s*(\/\/|\*|\/\*)/.test(l)) return;
      const chaines = [...l.matchAll(/"((?:[^"\\]|\\.)*)"/g)].map((m) => m[1]);
      for (const c of chaines.filter((x) => TP!.textesProvisoires(x).length)) {
        vus++;
        assert.ok(md.includes(`${f}:${i + 1}`) && md.includes(c), `absent de la liste : ${f}:${i + 1}`);
      }
    });
  }
  assert.equal(vus, 6, "trois phrases de la notice et trois avertissements des CGV");
});
await test("aucun appel exterieur", () => assert.deepEqual(db.blocked, []));

console.log(`\n${ok} PASS, ${ko} FAIL`);
process.exit(ko ? 1 : 0);
