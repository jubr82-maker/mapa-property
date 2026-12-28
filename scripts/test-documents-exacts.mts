// Documents exacts (11 dec. 2026) : adresse complete du bien, lignes du
// compromis et de l'acte, libelle du prix selon l'affaire, questionnaire
// selon le role (5 roles, personne et societe, PDF et Word, FR EN DE),
// champs manquants avant un document, echeance de l'acte, chiffrement de
// l'adresse. Sans reseau ni base, donnees inventees.
// Lancement : node --import tsx scripts/test-documents-exacts.mts
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { PDFDocument, PDFTextField } from "pdf-lib";
import type { AffaireComplete } from "../lib/conformite/donnees";
import { genererDocumentsClient, prerempliDepuis, TEXTES } from "../lib/conformite/documents/generer";
import type { Bloc, Document } from "../lib/conformite/documents/modele";
import { rendreDocx } from "../lib/conformite/documents/docx";
import { questionnairePersonne, questionnaireSociete, type Prerempli } from "../lib/conformite/documents/questionnaires";
import { CHAMPS_CHIFFRES } from "../lib/conformite/chiffrement";
import { alertesActes, echeanceActes } from "../lib/conformite/actes";
import { corpsMail, signaturePourMail } from "../lib/conformite/mail";
import { adresseCompleteBien, champsManquants, DETAILS_VIDES, ligneActe, ligneCompromis, type DetailsAffaire } from "../lib/crm/affaire-details";
import { ROLE_DOCUMENT } from "../lib/crm/pack-choix";
import { poserHebergementFictif, remettreHebergementReel } from "./test-helpers/hebergement-fictif";

// Audit A44 (28 dec. 2026) : la vraie notice est refusee tant que sa phrase
// d'hebergement est a valider. Phrase inventee ici ; le refus est controle plus bas.
poserHebergementFictif();

let ok = 0;
let ko = 0;
const test = async (name: string, fn: () => Promise<void> | void) => {
  try {
    await fn();
    ok++;
    console.log(`OK   ${name}`);
  } catch (e) {
    ko++;
    console.log(`FAIL ${name}\n     ${e instanceof Error ? e.message : String(e)}`);
  }
};

const MAINTENANT = new Date("2026-12-11T10:00:00Z");
const ADRESSE = { rue: "12 rue de l'Exemple", code_postal: "1234", ville: "Mamer", pays: "LU" };
const details = (o: Partial<DetailsAffaire> = {}): DetailsAffaire => ({
  sql55: true,
  adresse: ADRESSE,
  compromisEtat: "signe",
  acteDate: "2027-01-29",
  actePrecision: "au_plus_tard",
  inconnus: [],
  ...o,
});
const contact = (o: Partial<AffaireComplete["parties"][number]["contact"]> = {}) => ({
  id: "c1", reference: "C-2026-0001", type_contact: "personne_physique" as const, nom: "Exemple", prenom: "Client",
  telephone: "+352 600 000 000", email: "exemple125@domaine-test.lu", adresse: "1 rue Fictive, L-0000 Exempleville",
  date_naissance: "1980-05-04", lieu_naissance: "Exempleville", nationalite: "Luxembourgeoise", langue: "fr" as const, ...o,
});
const affaire = (o: { type?: "vente" | "location_10000_plus" | "location_inferieure"; details?: DetailsAffaire; notaire?: string | null; prix?: number | null } = {}): AffaireComplete => ({
  affaire: { id: "a1", reference: "A-2026-0001", type_affaire: o.type ?? "vente", prix: o.prix === undefined ? 1250000 : o.prix, date_compromis_prevue: "2026-12-09", notaire: o.notaire === undefined ? "Maître Fictif" : o.notaire, statut: "en_cours" },
  details: o.details ?? details(),
  bien: { id: "b1", reference: "B-2026-0003", titre: "Maison", commune: "Hagen" },
  parties: [
    { id: "p1", role: o.type && o.type !== "vente" ? "locataire" : "acquereur", avec_pret: true, contact: contact(), societe: null, dossier: null, pieces: [], filtrages: [] },
    { id: "p2", role: o.type && o.type !== "vente" ? "bailleur" : "vendeur", avec_pret: null, contact: contact({ id: "c2", reference: "C-2026-0002", nom: "Exemple 2" }), societe: null, dossier: null, pieces: [], filtrages: [] },
  ],
});

const champsDe = (d: Document) => d.blocs.flatMap((b) => (b.t === "champs" ? b.champs : []));
const valeur = (d: Document, id: string) => champsDe(d).find((c) => c.id === id)?.valeur ?? null;
const libelle = (d: Document, id: string) => champsDe(d).find((c) => c.id === id)?.libelle ?? null;
const sections = (d: Document) => d.blocs.filter((b): b is Extract<Bloc, { t: "section" }> => b.t === "section").map((b) => b.texte);
const ids = (d: Document) => new Set(d.blocs.flatMap((b) => (b.t === "choix" || b.t === "tableau" ? [b.id] : b.t === "champs" ? b.champs.map((c) => c.id) : [])));
const pre = (role: Prerempli["role"], o: Partial<Prerempli["bien"]> = {}, langue: "fr" | "en" | "de" = "fr"): Prerempli => ({ langue, referenceAffaire: "A-2026-0001", role, identite: {}, bien: { typeAffaire: role === "bailleur" || role === "locataire" ? "location_10000_plus" : "vente", ...o } });

await test("adresse complete du bien : « 12 rue de l'Exemple, L-1234 Mamer, Luxembourg »", () => {
  assert.equal(adresseCompleteBien(ADRESSE, "fr"), "12 rue de l'Exemple, L-1234 Mamer, Luxembourg");
  assert.equal(adresseCompleteBien({ rue: null, code_postal: null, ville: "Mamer", pays: "LU" }), null, "jamais la commune seule");
  const q = prerempliDepuis(affaire(), "p1", "fr")!;
  assert.equal(q.bien.adresse, "12 rue de l'Exemple, L-1234 Mamer, Luxembourg");
});

await test("la commune seule n'est plus jamais utilisee comme adresse", () => {
  const p = prerempliDepuis(affaire({ details: details({ adresse: DETAILS_VIDES.adresse }) }), "p1", "fr")!;
  assert.equal(p.bien.adresse, null);
  const src = readFileSync("lib/conformite/documents/generer.ts", "utf8");
  assert.ok(!/adresse:\s*commune/.test(src) && !/bien\?\.commune/.test(src));
});

await test("PDF : adresse complete et deux lignes « Compromis : signe le » et « Acte notarie : au plus tard le »", async () => {
  const r = await genererDocumentsClient(affaire(), "p1", { reglages: null, maintenant: MAINTENANT });
  assert.ok(r.ok, JSON.stringify(r));
  const pdf = r.fichiers.find((f) => f.nom.endsWith(".pdf") && f.nom.includes("Questionnaire"))!;
  const form = (await PDFDocument.load(pdf.contenu)).getForm();
  assert.equal((form.getField("bien_adresse") as PDFTextField).getText(), "12 rue de l'Exemple, L-1234 Mamer, Luxembourg");
  assert.equal((form.getField("bien_compromis") as PDFTextField).getText(), "signé le 09/12/2026");
  assert.equal((form.getField("bien_acte") as PDFTextField).getText(), "au plus tard le 29/01/2027");
  assert.throws(() => form.getField("bien_date"), "plus de « Date prevue »");
  const q = questionnairePersonne(TEXTES.fr, prerempliDepuis(affaire(), "p1", "fr")!);
  assert.equal(libelle(q, "bien_compromis"), "Compromis");
  assert.equal(libelle(q, "bien_acte"), "Acte notarié");
});

await test("lignes traduites en anglais et en allemand ; « le » et « prevu le »", () => {
  assert.equal(ligneCompromis(TEXTES.en.operation, "signe", "2026-12-09", false), "signed on 09/12/2026");
  assert.equal(ligneActe(TEXTES.en.operation, "au_plus_tard", "2027-01-29", false), "no later than 29/01/2027");
  assert.equal(ligneCompromis(TEXTES.de.operation, "prevu", "2026-12-09", false), "geplant am 09/12/2026");
  assert.equal(ligneActe(TEXTES.de.operation, "le", "2027-01-29", false), "am 29/01/2027");
  assert.equal(ligneCompromis(TEXTES.fr.operation, "prevu", "2026-12-09", false), "prévu le 09/12/2026");
  // Relecture : etat jamais choisi et date passee : « a preciser », jamais « prevu le » une date passee.
  assert.equal(ligneCompromis(TEXTES.fr.operation, null, "2026-12-09", false, "2026-12-11"), TEXTES.fr.operation.aPreciser);
  assert.equal(ligneCompromis(TEXTES.fr.operation, null, "2027-01-20", false, "2026-12-11"), "prévu le 20/01/2027");
  assert.equal(ligneActe(TEXTES.fr.operation, "le", "2027-01-29", false), "le 29/01/2027");
  assert.equal(ligneActe(TEXTES.fr.operation, null, null, true), "à préciser");
  assert.equal(ligneActe(TEXTES.fr.operation, null, null, false), null);
});

await test("location : lignes du bail et de l'entree dans les lieux, pas de notaire", () => {
  const p = prerempliDepuis(affaire({ type: "location_10000_plus", prix: 12000 }), "p1", "fr")!;
  const q = questionnairePersonne(TEXTES.fr, p);
  assert.equal(libelle(q, "bien_compromis"), "Bail");
  assert.equal(libelle(q, "bien_acte"), "Entrée dans les lieux");
  assert.equal(valeur(q, "bien_compromis"), "signé le 09/12/2026");
  assert.ok(!ids(q).has("bien_notaire"));
});

await test("libelle du prix selon l'affaire (FR, EN, DE)", () => {
  const attendu = { fr: ["Prix de vente (€)", "Loyer mensuel (€)"], en: ["Sale price (€)", "Monthly rent (€)"], de: ["Verkaufspreis (€)", "Monatsmiete (€)"] } as const;
  for (const l of ["fr", "en", "de"] as const) {
    const t = TEXTES[l];
    assert.equal(libelle(questionnairePersonne(t, prerempliDepuis(affaire(), "p1", l)!), "bien_prix"), attendu[l][0]);
    assert.equal(libelle(questionnairePersonne(t, prerempliDepuis(affaire({ type: "location_inferieure", prix: 2500 }), "p1", l)!), "bien_prix"), attendu[l][1]);
    assert.equal(libelle(questionnaireSociete(t, prerempliDepuis(affaire(), "p2", l)!), "bien_prix"), attendu[l][0]);
  }
});

await test("questionnaire selon le role : 5 roles (vendeur, acquereur, investisseur, bailleur, locataire)", () => {
  const t = TEXTES.fr;
  // Investisseur : il achete (lib/crm/pack-choix.ts).
  assert.equal(ROLE_DOCUMENT.investisseur, "acquereur");
  const vendeur = questionnairePersonne(t, pre("vendeur"));
  const acq = questionnairePersonne(t, pre("acquereur"));
  const bailleur = questionnairePersonne(t, pre("bailleur"));
  const locHaut = questionnairePersonne(t, pre("locataire", { typeAffaire: "location_10000_plus" }));
  const locBas = questionnairePersonne(t, pre("locataire", { typeAffaire: "location_inferieure" }));
  const s = (d: Document) => sections(d).join(" | ");
  // Vendeur : jamais financement, paiement, usage prevu.
  assert.ok(!/financement|paiement|achetez/i.test(s(vendeur)), s(vendeur));
  for (const id of ["usage", "sources", "titulaire", "especes", "patrimoine"]) assert.ok(!ids(vendeur).has(id), `vendeur : ${id}`);
  assert.ok(sections(vendeur).some((x) => x.endsWith("Le bien que vous vendez")));
  for (const id of ["proprietaire_depuis", "acquisition", "coproprietaires", "titre_joint", "pret_en_cours", "compte_vendeur", "occupation"]) assert.ok(ids(vendeur).has(id), `vendeur : ${id}`);
  // Acquereur : usage, financement, paiement ; jamais la section vendeur.
  assert.ok(!/vendez|vend\b/i.test(s(acq)), s(acq));
  for (const id of ["proprietaire_depuis", "acquisition", "compte_vendeur", "titre_joint", "occupation"]) assert.ok(!ids(acq).has(id), `acquereur : ${id}`);
  for (const id of ["usage", "sources", "titulaire", "tiers", "especes", "patrimoine"]) assert.ok(ids(acq).has(id), `acquereur : ${id}`);
  // Bailleur : proprietaire depuis, titre joint, libre ou occupe.
  for (const id of ["proprietaire_depuis", "titre_joint", "occupation"]) assert.ok(ids(bailleur).has(id), `bailleur : ${id}`);
  for (const id of ["usage", "sources", "acquisition", "compte_vendeur", "revenus_mensuels"]) assert.ok(!ids(bailleur).has(id), `bailleur : ${id}`);
  // Locataire : revenus mensuels, garant ; origine des fonds seulement a 10 000 € ou plus.
  for (const id of ["revenus_mensuels", "garant", "employeur"]) assert.ok(ids(locHaut).has(id), `locataire : ${id}`);
  assert.ok(ids(locHaut).has("sources") && !ids(locBas).has("sources"));
  for (const d of [locHaut, locBas]) for (const id of ["usage", "acquisition", "compte_vendeur", "titre_joint"]) assert.ok(!ids(d).has(id), `locataire : ${id}`);
});

await test("societe : memes regles selon le role", () => {
  const t = TEXTES.fr;
  const v = questionnaireSociete(t, pre("vendeur"));
  const a = questionnaireSociete(t, pre("acquereur"));
  assert.ok(!ids(v).has("sources") && !ids(v).has("banque") && ids(v).has("compte_societe") && ids(v).has("titre_joint"));
  assert.ok(ids(a).has("sources") && ids(a).has("titulaire") && !ids(a).has("compte_societe") && !ids(a).has("titre_joint"));
});

await test("societe locataire (15 dec. 2026) : garantie proposee et justificatifs financiers, listes fermees, FR EN DE, PDF et Word", async () => {
  const choixDe = (d: Document, id: string) => d.blocs.find((b): b is Extract<Bloc, { t: "choix" }> => b.t === "choix" && b.id === id);
  for (const l of ["fr", "en", "de"] as const) {
    const q = questionnaireSociete(TEXTES[l], pre("locataire", {}, l));
    const g = choixDe(q, "garantie");
    const j = choixDe(q, "justificatifs_financiers");
    assert.deepEqual(g?.options.map((o) => o.code), ["aucune", "garantie_bancaire", "caution_societe_mere", "caution_dirigeant", "depot_seulement"], l);
    assert.deepEqual(j?.options.map((o) => o.code), ["comptes_annuels", "attestation_bancaire", "autre"], l);
    assert.equal(j?.precision?.id, "justificatif_autre", "« autre » se precise dans un champ");
    assert.ok(sections(q).some((x) => x.endsWith(TEXTES[l].selonRole.garantieSoc)), l);
    for (const o of [...g!.options, ...j!.options]) assert.ok(o.libelle && !/[–—]/.test(o.libelle), `${l} ${o.code}`);
  }
  const fr = TEXTES.fr.selonRole;
  assert.deepEqual(Object.values(fr.garanties), ["Aucune", "Garantie bancaire", "Caution de la société mère", "Caution personnelle d'un dirigeant", "Dépôt de garantie seulement"]);
  assert.deepEqual(Object.values(fr.justificatifsListe), ["Derniers comptes annuels déposés", "Attestation bancaire", "Autre (préciser)"]);
  // Seulement la societe locataire : ni la personne locataire, ni les autres roles de societe.
  assert.ok(!ids(questionnairePersonne(TEXTES.fr, pre("locataire"))).has("garantie"));
  for (const r of ["vendeur", "acquereur", "bailleur", null] as const) assert.ok(!ids(questionnaireSociete(TEXTES.fr, pre(r))).has("garantie"), String(r));
  // PDF : une case par option ; Word : les libelles.
  const q = questionnaireSociete(TEXTES.fr, pre("locataire"));
  const { rendrePdf } = await import("../lib/conformite/documents/pdf");
  const form = (await PDFDocument.load(await rendrePdf(q, { date: MAINTENANT }))).getForm();
  const noms = new Set(form.getFields().map((f) => f.getName()));
  for (const c of ["aucune", "garantie_bancaire", "caution_societe_mere", "caution_dirigeant", "depot_seulement"]) assert.ok([...noms].some((n) => n.includes("garantie") && n.includes(c)), c);
  assert.ok(noms.has("justificatif_autre"));
  const { default: JSZip } = await import("jszip");
  const xml = await (await JSZip.loadAsync(await rendreDocx(q))).file("word/document.xml")!.async("string");
  for (const x of ["Garantie proposée", "Caution de la société mère", "Derniers comptes annuels déposés", "Attestation bancaire"]) assert.ok(xml.includes(x), `docx : ${x}`);
});

await test("sections numerotees sans trou, retirees (jamais barrees), meme logique en FR, EN, DE", () => {
  for (const role of ["vendeur", "acquereur", "bailleur", "locataire", null] as const) {
    for (const f of [questionnairePersonne, questionnaireSociete]) {
      const parLangue = (["fr", "en", "de"] as const).map((l) => f(TEXTES[l], pre(role, {}, l)));
      for (const d of parLangue) {
        const n = sections(d).map((x) => Number(/^(\d+)\. /.exec(x)?.[1]));
        assert.deepEqual(n, n.map((_, i) => i + 1), `${role} ${d.langue} : ${sections(d).join(" | ")}`);
        assert.ok(!JSON.stringify(d).match(/barr|line-through|strike/i));
      }
      assert.equal(new Set(parLangue.map((d) => sections(d).length)).size, 1, `${role} : meme nombre de sections`);
      assert.equal(new Set(parLangue.map((d) => [...ids(d)].sort().join())).size, 1, `${role} : memes champs`);
    }
  }
});

await test("Word : memes sections que le PDF (vendeur)", async () => {
  const { default: JSZip } = await import("jszip");
  const q = questionnairePersonne(TEXTES.fr, prerempliDepuis(affaire(), "p2", "fr")!);
  const xml = await (await JSZip.loadAsync(await rendreDocx(q))).file("word/document.xml")!.async("string");
  for (const s of sections(q)) assert.ok(xml.includes(s.replace(/'/g, "&apos;")) || xml.includes(s), `docx : ${s}`);
  assert.ok(!/financement/i.test(xml));
  assert.ok(xml.includes("12 rue de l") && xml.includes("L-1234 Mamer, Luxembourg"));
});

await test("champs manquants : adresse, compromis, acte, prix ; notaire si l'acte est dans moins de 60 jours", () => {
  const a = affaire().affaire;
  assert.deepEqual(champsManquants(a, details(), MAINTENANT), []);
  assert.deepEqual(champsManquants({ ...a, notaire: null }, details(), MAINTENANT), ["notaire"], "acte le 29/01/2027 : 49 jours");
  assert.deepEqual(champsManquants({ ...a, notaire: null }, details({ acteDate: "2027-03-30" }), MAINTENANT), [], "acte dans plus de 60 jours");
  assert.deepEqual(champsManquants({ ...a, prix: null, date_compromis_prevue: null }, details({ adresse: DETAILS_VIDES.adresse, acteDate: null }), MAINTENANT), ["adresse", "date_compromis", "date_acte", "prix"]);
  assert.deepEqual(champsManquants({ ...a, notaire: null, type_affaire: "location_inferieure" }, details(), MAINTENANT), [], "pas de notaire en location");
  assert.deepEqual(champsManquants({ ...a, prix: null }, details({ inconnus: ["prix"] }), MAINTENANT), [], "inconnu pour l'instant");
});

await test("document refuse tant qu'un champ manque ; « inconnu pour l'instant » ecrit « a preciser »", async () => {
  const manque = await genererDocumentsClient(affaire({ details: details({ adresse: DETAILS_VIDES.adresse }) }), "p1", { reglages: null, maintenant: MAINTENANT });
  assert.deepEqual(manque, { ok: false, erreur: "champs_manquants" });
  const inc = affaire({ details: details({ adresse: DETAILS_VIDES.adresse, inconnus: ["adresse"] }) });
  const r = await genererDocumentsClient(inc, "p1", { reglages: null, maintenant: MAINTENANT });
  assert.ok(r.ok);
  assert.equal(prerempliDepuis(inc, "p1", "fr")!.bien.adresse, "à préciser");
  // SQL 55 pas encore lance : aucun controle possible, comportement d'avant.
  const sans = await genererDocumentsClient(affaire({ details: DETAILS_VIDES }), "p1", { reglages: null, maintenant: MAINTENANT });
  assert.ok(sans.ok);
  remettreHebergementReel();
  const refus = await genererDocumentsClient(affaire(), "p1", { reglages: null, maintenant: MAINTENANT });
  poserHebergementFictif();
  assert.ok(!refus.ok && refus.erreur === "texte_provisoire", "vrai texte a valider : refuse meme si tous les champs sont remplis");
});

await test("ecrans : fenetre des champs manquants sur chaque bouton qui cree un document", () => {
  const fiche = readFileSync("app/admin/affaires/_components/FicheView.tsx", "utf8");
  assert.ok(!/<a href=\{lienDoc/.test(fiche), "plus de lien direct vers un document");
  assert.equal((fiche.match(/<GardeDocument/g) ?? []).length, 2);
  const envoi = readFileSync("app/admin/affaires/_components/EnvoiView.tsx", "utf8");
  assert.ok(envoi.includes("ManquantsAvantEnvoi"));
  const fen = readFileSync("app/admin/_k/Fenetre.tsx", "utf8");
  assert.ok(fen.includes("onCancel") && fen.includes("fenetre.fermer") && fen.includes("window.confirm"));
});

await test("echeance de l'acte : alerte 15 jours avant si un client n'est pas valide", () => {
  const actes = [
    { affaire: "A-2026-0001", date: "2026-12-20", precision: "au_plus_tard" as const, location: false, nonValides: ["C-2026-0003"] },
    { affaire: "A-2026-0002", date: "2026-12-22", precision: "le" as const, location: false, nonValides: [] },
    { affaire: "A-2026-0004", date: "2027-02-01", precision: "le" as const, location: false, nonValides: ["C-2026-0009"] },
  ];
  assert.deepEqual(alertesActes(actes, MAINTENANT).map((a) => a.affaire), ["A-2026-0001"]);
  const e = echeanceActes(actes, MAINTENANT);
  assert.equal(e.etat, "todo");
  assert.equal(e.affaire, "A-2026-0001");
  const calme = echeanceActes(actes.slice(1), MAINTENANT);
  assert.equal(calme.statut, "prochain");
  assert.equal(calme.date, "2026-12-22");
  assert.equal(echeanceActes([], MAINTENANT).statut, "aucun");
});

await test("aucune adresse en clair en base ni dans les journaux", () => {
  for (const c of ["bien_rue", "bien_code_postal", "bien_localite", "bien_pays"]) assert.ok((CHAMPS_CHIFFRES.crm_affaires as readonly string[]).includes(c), c);
  const sql = readFileSync("supabase/sql/55_documents_exacts.sql", "utf8");
  for (const c of ["bien_rue", "bien_code_postal", "bien_localite", "bien_pays"]) assert.ok(new RegExp(`${c} IS NULL OR ${c} LIKE 'f1:%'`).test(sql), `CHECK f1: ${c}`);
  assert.ok(!/ALTER TABLE public\.properties/i.test(sql), "rien dans properties");
  const actions = readFileSync("app/admin/affaires/actions.ts", "utf8");
  const i = actions.indexOf("export async function enregistrerDetailsAffaireAction");
  const corps = actions.slice(i, actions.indexOf("\n}\n", i));
  assert.ok(corps.includes("sceller(\"crm_affaires\"") && corps.includes("detail: `details : ${noms.join(\", \")}`"));
  assert.ok(!/console\.(log|error|warn)/.test(corps));
});

await test("aucun tiret long ni moyen dans les nouveaux textes et ecrans", () => {
  for (const l of ["fr", "en", "de"] as const) assert.ok(!/[–—]/.test(JSON.stringify([TEXTES[l].operation, TEXTES[l].selonRole])));
  for (const f of ["lib/crm/affaire-details.ts", "lib/conformite/actes.ts", "app/admin/_k/Fenetre.tsx", "app/admin/affaires/_components/BienForm.tsx", "app/admin/affaires/_components/BienSection.tsx", "supabase/sql/55_documents_exacts.sql"]) {
    assert.ok(!/[–—]/.test(readFileSync(f, "utf8")), f);
  }
  for (const l of ["fr", "en", "de"]) {
    const m = JSON.parse(readFileSync(`messages/${l}.json`, "utf8"));
    assert.ok(!/[–—]/.test(JSON.stringify([m.admin_affaires.bien, m.admin_kit, m.admin_conformite.actes])), l);
  }
});

await test("e-mail client : compromis signe, la date de retour suit l'acte ; date passee, aucune date", () => {
  const aff = (details: Partial<NonNullable<AffaireComplete["details"]>> | undefined, date: string | null) =>
    ({ affaire: { type_affaire: "vente", date_compromis_prevue: date }, details }) as unknown as AffaireComplete;
  const lui = new Date("2026-12-11T10:00:00Z");
  assert.deepEqual(signaturePourMail(aff({ compromisEtat: "prevu" }, "2027-01-20"), lui), { dateSignature: "2027-01-20", etape: "compromis" });
  assert.deepEqual(signaturePourMail(aff({ compromisEtat: "signe", acteDate: "2027-03-15" }, "2026-12-01"), lui), { dateSignature: "2027-03-15", etape: "acte" });
  assert.deepEqual(signaturePourMail(aff({ compromisEtat: "signe", acteDate: null }, "2026-12-01"), lui), { dateSignature: null, etape: "acte" });
  assert.deepEqual(signaturePourMail(aff(undefined, "2026-12-01"), lui), { dateSignature: null, etape: "compromis" });
  const c = corpsMail({ typeAffaire: "vente", role: "acquereur", dateSignature: "2027-03-15", etape: "acte", fichiers: [] });
  assert.ok(c.includes("deux jours avant la signature de l'acte notarié") && !c.includes("du compromis"));
  assert.ok(corpsMail({ typeAffaire: "location_10000_plus", role: "locataire", dateSignature: null, etape: "acte", fichiers: [] }).includes("avant l'entrée dans les lieux"));
});

console.log(`\n${ok} OK, ${ko} echec(s)`);
process.exit(ko ? 1 : 0);
