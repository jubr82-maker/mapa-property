// Chantier 2A (dec. 2026) : documents client (questionnaires PDF a remplir et
// Word, liste des pieces, notice) et dossier interne. Sans reseau, donnees
// fictives. Lancement : node --import tsx scripts/test-chantier2a-documents.mts
import { strict as assert } from "node:assert";
import { PDFCheckBox, PDFDocument, PDFTextField } from "pdf-lib";
import type { AffaireComplete } from "../lib/conformite/donnees";
import { dossierConformite } from "../lib/conformite/documents/dossier";
import { genererDocumentsClient, langueAutorisee, montant, nomsFichiers, TEXTES } from "../lib/conformite/documents/generer";
import { rendreDocx } from "../lib/conformite/documents/docx";
import { rendrePdf } from "../lib/conformite/documents/pdf";
import { piecesPour } from "../lib/conformite/documents/pieces";
import { questionnairePersonne, questionnaireSociete } from "../lib/conformite/documents/questionnaires";
import { FR } from "../lib/conformite/documents/textes-fr";
import { OBJETS_OPERATION, TYPES_CONTROLE, TYPES_PIECE, codes as codesListe } from "../lib/conformite/listes";
import { HEBERGEMENT_REEL, poserHebergementFictif, remettreHebergementReel } from "./test-helpers/hebergement-fictif";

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

const contact = (o: Partial<AffaireComplete["parties"][number]["contact"]> = {}) => ({
  id: "c1", reference: "C-2026-0001", type_contact: "personne_physique" as const, nom: "Exemple", prenom: "Client",
  telephone: "+352 600 000 000", email: "exemple125@domaine-test.lu", adresse: "1 rue Fictive, L-0000 Exempleville",
  date_naissance: "1980-05-04", lieu_naissance: "Exempleville", nationalite: "Luxembourgeoise", langue: "fr" as const, ...o,
});
const affaire = (o: { type?: "vente" | "location_10000_plus" | "location_inferieure"; parties?: AffaireComplete["parties"] } = {}): AffaireComplete => ({
  affaire: { id: "a1", reference: "A-2026-0007", type_affaire: o.type ?? "vente", prix: 1250000, date_compromis_prevue: "2027-01-20", notaire: "Maître Fictif", statut: "en_cours" },
  bien: { id: "b1", reference: "B-2026-0003", titre: "Maison", commune: "Dudelange" },
  parties: o.parties ?? [
    { id: "p1", role: "acquereur", avec_pret: true, contact: contact(), societe: null, dossier: null, pieces: [], filtrages: [] },
    { id: "p2", role: "vendeur", avec_pret: null, contact: contact({ id: "c2", reference: "C-2026-0002", nom: "Exemple 2" }), societe: null, dossier: null, pieces: [], filtrages: [] },
  ],
});

const tousTextes = (v: unknown, out: string[] = []): string[] => {
  if (typeof v === "string") out.push(v);
  else if (Array.isArray(v)) v.forEach((x) => tousTextes(x, out));
  else if (v && typeof v === "object") Object.values(v).forEach((x) => tousTextes(x, out));
  return out;
};
const forme = (v: unknown): unknown =>
  Array.isArray(v) ? v.map(forme) : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, forme(x)])) : typeof v;

await test("les trois langues ont exactement la meme forme de textes", () => {
  assert.deepEqual(forme(TEXTES.en), forme(FR));
  assert.deepEqual(forme(TEXTES.de), forme(FR));
});

await test("aucun tiret long ni moyen, aucun bandeau a remplir, jamais .com", () => {
  for (const l of ["fr", "en", "de"] as const) {
    for (const s of tousTextes(TEXTES[l])) {
      assert.ok(!/[–—]/.test(s), `tiret dans ${l}: ${s.slice(0, 60)}`);
      assert.ok(!/à remplir|a remplir|to be completed|auszufüllen/i.test(s), `bandeau dans ${l}: ${s.slice(0, 60)}`);
      assert.ok(!/mapaproperty\.com|mapagroup\.com/.test(s));
    }
  }
});

await test("aucun numero RCS ou TVA dans les textes (seulement lib/legal)", () => {
  for (const s of tousTextes(TEXTES)) assert.ok(!/B241974|31988923|10108681/.test(s));
});

await test("questionnaire personne physique : PDF a remplir, pre-rempli, cases cochees", async () => {
  const a = affaire();
  const r = await genererDocumentsClient(a, "p1", { reglages: null, maintenant: new Date("2026-12-09T10:00:00Z") });
  assert.ok(r.ok);
  const pdf = r.fichiers.find((f) => f.nom === "MAPA-Questionnaire-client-A-2026-0007.pdf");
  assert.ok(pdf);
  const doc = await PDFDocument.load(pdf.contenu);
  const form = doc.getForm();
  const nom = form.getField("nom_naissance");
  assert.ok(nom instanceof PDFTextField);
  assert.equal(nom.getText(), "Exemple");
  assert.equal((form.getField("bien_prix") as PDFTextField).getText(), "1 250 000");
  assert.equal((form.getField("bien_notaire") as PDFTextField).getText(), "Maître Fictif");
  // Documents exacts (dec. 2026) : « Compromis : prevu le » au lieu de « Date prevue » ;
  // le role connu est ecrit (plus de cases des autres roles).
  assert.equal((form.getField("bien_compromis") as PDFTextField).getText(), "prévu le 20/01/2027");
  assert.throws(() => form.getField("role_vendeur"));
  assert.ok(form.getField("ppe_oui") instanceof PDFCheckBox);
  assert.ok(form.getField("usage_residence") instanceof PDFCheckBox);
  assert.equal(doc.getTitle(), "Questionnaire client");
  assert.equal(doc.getAuthor(), "MAPA Property");
});

await test("les quatre fichiers et leurs noms imposes", async () => {
  const r = await genererDocumentsClient(affaire(), "p1", { reglages: null });
  assert.ok(r.ok);
  assert.deepEqual(r.fichiers.map((f) => f.nom), [
    "MAPA-Questionnaire-client-A-2026-0007.pdf",
    "MAPA-Questionnaire-client-A-2026-0007.docx",
    "MAPA-Pieces-a-fournir-Acquereur.pdf",
    "MAPA-Notice-donnees-personnelles.pdf",
  ]);
  for (const f of r.fichiers.filter((x) => x.nom.endsWith(".pdf"))) assert.equal(Buffer.from(f.contenu.slice(0, 5)).toString(), "%PDF-");
  assert.deepEqual(nomsFichiers("A-2026-0001", "vendeur").pieces, "MAPA-Pieces-a-fournir-Vendeur.pdf");
});

await test("Word : fichier docx valide, cases Word, logo, valeurs pre-remplies", async () => {
  const { default: JSZip } = await import("jszip");
  const q = questionnairePersonne(FR, { langue: "fr", referenceAffaire: "A-2026-0007", role: "vendeur", identite: { nom: "Exemple" }, bien: { prix: "500 000" } });
  const buf = await rendreDocx(q);
  assert.equal(buf.subarray(0, 2).toString(), "PK");
  const zip = await JSZip.loadAsync(buf);
  const xml = await zip.file("word/document.xml")!.async("string");
  assert.ok(xml.includes("w14:checkbox"), "cases Word");
  assert.ok(xml.includes("Exemple") && xml.includes("500 000"));
  assert.ok(Object.keys(zip.files).some((n) => n.startsWith("word/media/")), "logo");
  const pieds = await Promise.all(Object.keys(zip.files).filter((n) => /word\/footer\d*\.xml/.test(n)).map((n) => zip.file(n)!.async("string")));
  assert.ok(pieds.some((p) => p.includes("MAPA PROPERTY") && p.includes("Dudelange")), "pied de page");
});

await test("questionnaire societe : tableaux dirigeants (pouvoir de signature) et beneficiaires effectifs", async () => {
  const q = questionnaireSociete(FR, { langue: "fr", referenceAffaire: "A-2026-0007", role: "acquereur", identite: {}, bien: {}, societe: { denomination: "Société Exemple 3" } });
  const doc = await PDFDocument.load(await rendrePdf(q));
  const form = doc.getForm();
  assert.equal((form.getField("denomination") as PDFTextField).getText(), "Société Exemple 3");
  assert.ok(form.getField("dirigeants_0_0") instanceof PDFTextField);
  assert.ok(form.getField("dirigeants_0_2") instanceof PDFCheckBox);
  assert.ok(form.getField("beneficiaires_3_3") instanceof PDFTextField);
  assert.ok(form.getField("beneficiaires_0_4") instanceof PDFCheckBox);
  const s = tousTextes(q.blocs).join(" ");
  assert.ok(s.includes("Pouvoir de signature") && s.includes("Type de contrôle") && s.includes("Pourcentage"));
});

await test("partie societe : le questionnaire societe est choisi", async () => {
  const soc = contact({ id: "s1", reference: "C-2026-0009", type_contact: "societe", nom: "Société Exemple 3", prenom: null });
  const a = affaire({ parties: [{ id: "p1", role: "acquereur", avec_pret: false, contact: contact(), societe: soc, dossier: null, pieces: [], filtrages: [] }] });
  const r = await genererDocumentsClient(a, "p1", { reglages: null });
  assert.ok(r.ok);
  const form = (await PDFDocument.load(r.fichiers[0].contenu)).getForm();
  assert.equal((form.getField("denomination") as PDFTextField).getText(), "Société Exemple 3");
});

await test("pieces : selon role, type de client, pret et mandataire", () => {
  const codes = (s: Parameters<typeof piecesPour>[0]) => piecesPour(s).flatMap((x) => x.lignes.map((l) => `${l.code}:${l.quand}`));
  const base = { langue: "fr" as const, typeClient: "personne_physique" as const, avecPret: null, mandataire: false, typeAffaire: "vente" as const };
  const vendeur = codes({ ...base, role: "vendeur" });
  assert.ok(vendeur.includes("titre_propriete:toujours") && vendeur.includes("certificat_energetique:toujours"));
  assert.ok(!vendeur.some((c) => c.startsWith("preuve_fonds_propres") || c.startsWith("procuration_mandataire") || c.startsWith("extrait_rcs")));
  assert.ok(codes({ ...base, role: "acquereur", avecPret: true }).includes("accord_pret:toujours"));
  assert.ok(!codes({ ...base, role: "acquereur", avecPret: false }).some((c) => c.startsWith("accord_pret")));
  assert.ok(codes({ ...base, role: "acquereur", avecPret: null }).includes("accord_pret:selon"));
  assert.ok(codes({ ...base, role: "vendeur", mandataire: true }).includes("procuration_mandataire:toujours"));
  const soc = codes({ ...base, role: "acquereur", typeClient: "societe" });
  assert.ok(soc.includes("extrait_rbe:toujours") && soc.includes("comptes_annuels:selon"));
  assert.ok(!codes({ ...base, role: "vendeur", typeClient: "societe" }).includes("accord_conjoint:selon"));
  assert.ok(!codes({ ...base, role: "locataire", typeAffaire: "location_inferieure" }).some((c) => c.startsWith("questionnaire_client")));
  assert.ok(codes({ ...base, role: "locataire", typeAffaire: "location_10000_plus" }).includes("questionnaire_client:toujours"));
  assert.ok(codes({ ...base, role: "bailleur", typeAffaire: "location_inferieure" }).includes("compte_reception_loyers:toujours"));
  assert.deepEqual(piecesPour({ ...base, role: "mandataire" }).map((s) => s.cle), ["s1"]);
});

await test("notice : nom du client, date de remise, phrase d'hebergement a valider", async () => {
  const r = await genererDocumentsClient(affaire(), "p1", { reglages: null, maintenant: new Date("2026-12-09T10:00:00Z") });
  assert.ok(r.ok);
  const notice = r.fichiers.find((f) => f.nom === "MAPA-Notice-donnees-personnelles.pdf")!;
  const form = (await PDFDocument.load(notice.contenu)).getForm();
  assert.equal((form.getField("nom_client") as PDFTextField).getText(), "Client Exemple");
  assert.equal((form.getField("date_remise") as PDFTextField).getText(), "09/12/2026");
  assert.ok(HEBERGEMENT_REEL.fr === "[PHRASE SUR L'HÉBERGEMENT À VALIDER APRÈS LE CHOIX DE L'HÉBERGEUR]");
  remettreHebergementReel();
  const refus = await genererDocumentsClient(affaire(), "p1", { reglages: null });
  poserHebergementFictif();
  assert.deepEqual(refus, { ok: false, erreur: "texte_provisoire", texte: HEBERGEMENT_REEL.fr }, "vrai texte a valider : aucun document");
  assert.ok(!tousTextes(FR.notice).some((s) => /Espace économique européen|EEE/.test(s) && !s.startsWith("[")), "phrase EEE remplacee");
});

await test("anglais et allemand bloques tant que la traduction n'est pas validee", async () => {
  assert.equal(langueAutorisee("fr", null), true);
  assert.equal(langueAutorisee("en", null), false);
  assert.equal(langueAutorisee("de", { traduction_en_validee: true, traduction_de_validee: false }), false);
  assert.equal(langueAutorisee("en", { traduction_en_validee: true, traduction_de_validee: false }), true);
  const r = await genererDocumentsClient(affaire(), "p1", { langue: "en", reglages: { traduction_en_validee: false, traduction_de_validee: false } });
  assert.deepEqual(r, { ok: false, erreur: "traduction_non_validee" });
  const c = affaire();
  c.parties[0].contact.langue = "de";
  assert.deepEqual(await genererDocumentsClient(c, "p1", { reglages: null }), { ok: false, erreur: "traduction_non_validee" });
  const v = await genererDocumentsClient(affaire(), "p1", { langue: "de", reglages: { traduction_en_validee: false, traduction_de_validee: true } });
  assert.ok(v.ok && v.langue === "de");
});

await test("mandataire : pas de questionnaire, pieces et notice seulement", async () => {
  const a = affaire();
  a.parties.push({ id: "p3", role: "mandataire", avec_pret: null, contact: contact({ id: "c3" }), societe: null, dossier: null, pieces: [], filtrages: [] });
  const r = await genererDocumentsClient(a, "p3", { reglages: null });
  assert.ok(r.ok);
  assert.deepEqual(r.fichiers.map((f) => f.nom), ["MAPA-Pieces-a-fournir-Mandataire.pdf", "MAPA-Notice-donnees-personnelles.pdf"]);
  const acq = await genererDocumentsClient(a, "p1", { reglages: null });
  assert.ok(acq.ok);
});

await test("dossier interne (modele 04) : numero de piece et date d'expiration, cases d'apres le dossier", async () => {
  const d = dossierConformite({
    dossier: { reference: "KYC-2026-0001", cree_le: "2026-12-01T09:00:00Z", piece_type: "passeport", piece_numero: "XX0000000", piece_expiration: "2031-03-15", signal_ppe: true, signal_prix_anormal: false, niveau_risque: "eleve", justification_risque: "Fonction publique declaree.", decision: "sous_conditions", vr_accord_gerant: true, vr_accord_gerant_le: "2026-12-02" },
    referenceAffaire: "A-2026-0007",
    role: "acquereur",
    typeClient: "personne_physique",
    nomOuDenomination: "C-2026-0001",
    bien: "B-2026-0003",
    prix: montant(1250000),
    filtrages: [{ source: "sanctions_ue", fait_le: "2026-12-01T10:00:00Z", resultat: "aucune_correspondance" }],
  });
  assert.equal(d.interne, true);
  const form = (await PDFDocument.load(await rendrePdf(d))).getForm();
  assert.equal((form.getField("piece_numero") as PDFTextField).getText(), "XX0000000");
  assert.equal((form.getField("piece_expiration") as PDFTextField).getText(), "15/03/2031");
  assert.ok((form.getField("piece_type_passeport") as PDFCheckBox).isChecked());
  assert.ok((form.getField("risque_eleve") as PDFCheckBox).isChecked());
  assert.ok((form.getField("decision_sous_conditions") as PDFCheckBox).isChecked());
  assert.ok((form.getField("signaux_0_1") as PDFCheckBox).isChecked());
  assert.ok((form.getField("signaux_6_2") as PDFCheckBox).isChecked());
  assert.ok(!tousTextes(d.blocs).some((s) => /alerte interne ouverte/i.test(s)), "pas de lien vers une alerte");
});

await test("listes fermees : codes des pieces, usage du bien et type de controle identiques a la base", async () => {
  const pieces = new Set(codesListe(TYPES_PIECE));
  for (const role of ["vendeur", "acquereur", "bailleur", "locataire", "mandataire"] as const)
    for (const typeClient of ["personne_physique", "societe"] as const)
      for (const typeAffaire of ["vente", "location_10000_plus", "location_inferieure"] as const)
        for (const s of piecesPour({ langue: "fr", role, typeClient, avecPret: true, mandataire: true, typeAffaire }))
          for (const l of s.lignes) assert.ok(pieces.has(l.code), l.code);
  for (const l of ["fr", "en", "de"] as const) assert.deepEqual(Object.keys(TEXTES[l].pp.usages).sort(), codesListe(OBJETS_OPERATION).sort());
  const form = (await PDFDocument.load(await rendrePdf(questionnairePersonne(FR, { langue: "fr", referenceAffaire: null, role: null, identite: {}, bien: {} })))).getForm();
  for (const c of codesListe(OBJETS_OPERATION)) assert.ok(form.getField(`usage_${c}`) instanceof PDFCheckBox, c);
  const q = questionnaireSociete(FR, { langue: "fr", referenceAffaire: null, role: null, identite: {}, bien: {} });
  const t = q.blocs.find((b) => b.t === "tableau" && b.id === "beneficiaires");
  assert.ok(t && t.t === "tableau");
  assert.deepEqual(t.colonnes.filter((c) => c.type === "case").length, 3);
  assert.ok(t.colonnes.every((c) => c.type !== "texte" || !/contr/i.test(c.libelle)), "type de controle jamais en texte libre");
  for (const c of ["capital", "droits_vote", "autre_controle"]) assert.ok(codesListe(TYPES_CONTROLE).includes(c as never));
  const sf = (await PDFDocument.load(await rendrePdf(q))).getForm();
  assert.ok(sf.getField("beneficiaires_0_4") instanceof PDFCheckBox && sf.getField("beneficiaires_3_6") instanceof PDFCheckBox);
});

await test("notice : plus aucun renvoi a un espace non defini", () => {
  for (const l of ["fr", "en", "de"] as const) assert.ok(!/cet espace|this area|dieses Raums/.test(TEXTES[l].notice.s4Suite), l);
});

console.log(`\n${ok} OK, ${ko} echec(s)`);
process.exit(ko ? 1 : 0);
