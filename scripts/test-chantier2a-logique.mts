// Chantier 2A (dec. 2026) : logique serveur de la conformite (chiffrement,
// doublons, risque, seuil, blocage, rappel de filtrage, acces). Sans reseau,
// donnees fictives.
// Lancement : node --import tsx scripts/test-chantier2a-logique.mts
import { strict as assert } from "node:assert";
import { randomBytes } from "node:crypto";
import { CHAMPS_CHIFFRES, contexte, empreinteEmail, empreinteTelephone, normaliserTelephone, ouvrir, preparerContact, sceller } from "../lib/conformite/chiffrement";
import { trouverDoublons } from "../lib/conformite/doublons";
import { normaliserNom, ressemblance, variantesNom } from "../lib/conformite/noms";
import { filtragesARefaire, finConservation, niveauPermis, niveauRisquePropose, prochaineRevue, raisonsBlocage, rolesSoumis, type PartieEtat } from "../lib/conformite/regles";
import { chiffrerFichier, cheminFichier, dechiffrerFichier } from "../lib/conformite/fichiers";
import { estResponsableConformite, evaluerTripleAcces } from "../lib/conformite/acces";
import { ligneJournal } from "../lib/conformite/journal";
import { validerContact } from "../lib/conformite/donnees";
import { SIGNAUX } from "../lib/conformite/listes";
import { decryptField } from "../lib/security/field-crypto";

let ok = 0;
let ko = 0;
const test = (name: string, fn: () => void) => {
  try {
    fn();
    ok++;
    console.log(`OK   ${name}`);
  } catch (e) {
    ko++;
    console.log(`FAIL ${name}\n     ${e instanceof Error ? e.message : String(e)}`);
  }
};
const key = randomBytes(32);

// ---------------------------------------------------------------------------
test("chiffrement : chaque champ personnel chiffre avec son propre contexte, relu a l'identique", () => {
  const clair = { nom: "Exemplaire", prenom: "Clientine", telephone: "+352621000011", email: "exemple126@domaine-test.lu", adresse: "12 rue X", date_naissance: "1980-04-12", lieu_naissance: "Esch", nationalite: "LU", prochaine_action: "Rappeler demain", adresse_rue: "12 rue X", adresse_code_postal: "L-3450", adresse_ville: "Dudelange", adresse_pays: "LU", fiche_complete: "{\"date_naissance\":\"1980-04-12\"}", langue: "fr" };
  const s = sceller("crm_contacts", clair, { key });
  for (const c of CHAMPS_CHIFFRES.crm_contacts) assert.ok(String(s[c]).startsWith("f1:"), c);
  assert.equal(s.langue, "fr");
  assert.deepEqual(ouvrir("crm_contacts", s, { key }), clair);
  // Valeur deplacee dans un autre champ : illisible (contexte different).
  assert.throws(() => decryptField(String(s.nom), { key, context: contexte("crm_contacts", "prenom") }));
  const moved = ouvrir("crm_contacts", { ...s, prenom: s.nom }, { key });
  assert.equal(moved.prenom, null);
  assert.deepEqual(moved.illisibles, ["prenom"]);
});

test("chiffrement : sans cle, on refuse d'ecrire (jamais de clair en base)", () => {
  const saved = process.env.FIELD_ENCRYPTION_KEY;
  delete process.env.FIELD_ENCRYPTION_KEY;
  assert.throws(() => sceller("crm_contacts", { nom: "X" }), /cle_absente/);
  if (saved !== undefined) process.env.FIELD_ENCRYPTION_KEY = saved;
});

test("chiffrement : dossier (numero et expiration de piece), alerte, notaire", () => {
  const d = sceller("kyc_dossiers", { piece_numero: "XK7781234", piece_expiration: "2031-01-01", niveau_risque: "faible" }, { key });
  assert.ok(String(d.piece_numero).startsWith("f1:") && String(d.piece_expiration).startsWith("f1:"));
  assert.equal(d.niveau_risque, "faible");
  const a = sceller("kyc_alertes", { faits: "faits", motifs: "motifs" }, { key });
  assert.ok(String(a.faits).startsWith("f1:"));
  assert.ok(String(sceller("crm_affaires", { notaire: "Me X" }, { key }).notaire).startsWith("f1:"));
});

test("empreintes : telephone normalise (formats differents = meme empreinte), e-mail en minuscules", () => {
  assert.equal(normaliserTelephone("621 000 011"), "+352621000011");
  assert.equal(empreinteTelephone("+352 621 000 011", { key }), empreinteTelephone("00352621000011", { key }));
  assert.equal(empreinteTelephone("621000011", { key }), empreinteTelephone("+352 621 00 00 11", { key }));
  assert.equal(empreinteEmail(" Exemple127@Domaine-Test.LU ", { key }), empreinteEmail("exemple127@domaine-test.lu", { key }));
  assert.notEqual(empreinteEmail("exemple128@domaine-test.lu", { key }), empreinteEmail("exemple129@domaine-test.lu", { key }));
  const e = empreinteEmail("exemple127@domaine-test.lu", { key })!;
  assert.ok(e.startsWith("h1:") && !/exemple127|domaine-test/i.test(e) && !e.includes(Buffer.from("exemple127@domaine-test.lu").toString("base64").slice(0, 16)), e);
  // Cle differente : empreinte differente.
  assert.notEqual(e, empreinteEmail("exemple127@domaine-test.lu", { key: randomBytes(32) }));
});

test("noms : accents, majuscules, ordre des mots, traits d'union", () => {
  assert.equal(normaliserNom("Jean-Pierre DUPONT"), normaliserNom("dupont jean pierre"));
  assert.equal(normaliserNom("Müller Straße"), "MULLER STRASSE");
  assert.equal(ressemblance("Clientine Exemplaire", "EXEMPLAIRE Clientine"), 1);
  assert.equal(ressemblance("Van der Berg", "Vanderberg"), 1);
  assert.ok(ressemblance("Mohammed Al Rashid", "Mohamed Al-Rashid") > 0.9);
  assert.ok(ressemblance("Clientine Exemplaire", "Client Fictif") < 0.7);
  assert.ok(variantesNom("Jean P. Dupont").includes("DUPONT JEAN"));
});

test("doublons : meme telephone, meme e-mail (sans dechiffrer), nom proche", () => {
  const connus = [
    { reference: "C-2026-0001", ...preparerContact({ telephone: "+352 621 000 011", email: "exemple130@domaine-test.lu" }, { key }), nom: "Exemplaire", prenom: "Clientine" },
    { reference: "C-2026-0002", ...preparerContact({ telephone: "+352 691 000 000", email: "exemple131@domaine-test.lu" }, { key }), nom: "Fictif", prenom: "Client" },
    { reference: "C-2026-0003", ...preparerContact({ email: "exemple132@domaine-test.lu" }, { key }), nom: "Exemplaires", prenom: "Clientin" },
  ];
  const d = trouverDoublons({ telephone: "621000011", email: "exemple132@domaine-test.lu", nom: "Exemplaire", prenom: "Clientine" }, connus as never, { key });
  assert.deepEqual(d.map((x) => x.reference), ["C-2026-0001", "C-2026-0003"]);
  assert.ok(d[0].motifs.includes("meme_telephone") && d[0].motifs.includes("nom_proche"));
  assert.ok(d[1].motifs.includes("meme_email"));
  assert.equal(trouverDoublons({ nom: "Inconnu", prenom: "Totalement" }, connus as never, { key }).length, 0);
});

test("risque : un seul oui -> eleve (vigilance renforcee), aucun oui -> faible, reponse manquante -> rien", () => {
  const tousNon = Object.fromEntries(SIGNAUX.map((s) => [s.colonne, false]));
  assert.equal(niveauRisquePropose(tousNon).niveau, "faible");
  for (const s of SIGNAUX) {
    const r = niveauRisquePropose({ ...tousNon, [s.colonne]: true });
    assert.equal(r.niveau, "eleve", s.colonne);
    assert.ok("vigilanceRenforcee" in r && r.vigilanceRenforcee);
  }
  assert.equal(niveauRisquePropose({ ...tousNon, signal_ppe: null }).niveau, null);
  assert.equal(niveauRisquePropose({ signal_ppe: true }).niveau, "eleve");
  assert.equal(niveauPermis("moyen", { ...tousNon, signal_prix_anormal: true }), false);
  assert.equal(niveauPermis("moyen", tousNon), true);
});

test("prochaine revue : 2 ans, 1 an, 6 mois ; fin de conservation : +5 ans (comme la base)", () => {
  assert.equal(prochaineRevue("faible", "2026-01-01"), "2028-01-01");
  assert.equal(prochaineRevue("moyen", "2026-01-01"), "2027-01-01");
  assert.equal(prochaineRevue("eleve", "2026-01-01"), "2026-07-01");
  assert.equal(prochaineRevue("eleve", "2026-08-31"), "2027-02-28");
  assert.equal(finConservation("2026-03-15"), "2031-03-15");
  assert.equal(finConservation("2028-02-29"), "2033-02-28");
  assert.equal(finConservation(null), null);
});

test("seuil : vente toujours ; location des 10 000 euros par mois", () => {
  assert.deepEqual(rolesSoumis("vente", 50_000), ["vendeur", "acquereur", "mandataire"]);
  assert.deepEqual(rolesSoumis("location_10000_plus", 12_000), ["bailleur", "locataire", "mandataire"]);
  assert.deepEqual(rolesSoumis("location_inferieure", 9_999), []);
  assert.deepEqual(rolesSoumis("location_inferieure", 10_000), ["bailleur", "locataire", "mandataire"]);
});

// Blocage
const maintenant = new Date("2026-12-09T10:00:00Z");
const valide = (ref: string, extra: Partial<NonNullable<PartieEtat["dossier"]>> = {}) => ({ reference: ref, decision: "accepter" as const, valide_le: "2026-12-01", niveau_risque: "faible" as const, ppe_controle_fait: true, piece_expiration: "2030-01-01", ...extra });
const filtres = (jour: string) => [
  { source: "sanctions_ue" as const, fait_le: `${jour}T09:00:00Z`, resultat: "aucune_correspondance" as const },
  { source: "sanctions_onu" as const, fait_le: `${jour}T09:00:00Z`, resultat: "aucune_correspondance" as const },
];
const partiesOk = (): PartieEtat[] => [
  { role: "vendeur", contact_reference: "C-2026-0001", dossier: valide("KYC-2026-0001"), pieces: [{ type_piece: "titre_propriete", statut: "recue", bloquante: true }], filtrages: filtres("2026-12-01") },
  { role: "acquereur", contact_reference: "C-2026-0002", dossier: valide("KYC-2026-0002"), pieces: [], filtrages: filtres("2026-12-01") },
];
const vente = { reference: "A-2026-0001", type_affaire: "vente" as const, prix: 900_000 };

test("blocage : tout est en ordre -> compromis et acte possibles", () => {
  assert.deepEqual(raisonsBlocage({ affaire: vente, parties: partiesOk(), signature: "compromis", maintenant }), []);
  assert.deepEqual(raisonsBlocage({ affaire: vente, parties: partiesOk(), signature: "acte", maintenant }), []);
});

test("blocage : dossier non valide, piece bloquante manquante, acquereur absent", () => {
  const p = partiesOk();
  p[0].dossier = valide("KYC-2026-0001", { decision: null, valide_le: null });
  p[0].pieces.push({ type_piece: "certificat_energetique", statut: "manque", bloquante: true }, { type_piece: "autorisation_batir", statut: "manque", bloquante: false });
  const r = raisonsBlocage({ affaire: vente, parties: [p[0]], signature: "compromis", maintenant });
  assert.ok(r.some((x) => x.includes("KYC-2026-0001") && x.includes("pas encore validé")));
  assert.ok(r.some((x) => x.includes("certificat de performance énergétique")));
  assert.ok(!r.some((x) => x.includes("autorisation de bâtir")), "piece non bloquante ignoree");
  assert.ok(r.some((x) => x.includes("Aucun acquéreur")));
  for (const x of r) assert.ok(!/[–—]/.test(x), "pas de tiret long ni moyen");
});

test("blocage : dossier absent, suspendu, refuse, risque eleve sans accord du gerant", () => {
  const p = partiesOk();
  p[0].dossier = null;
  p[1].dossier = valide("KYC-2026-0002", { decision: "suspendre", niveau_risque: "eleve" });
  const r = raisonsBlocage({ affaire: vente, parties: p, signature: "compromis", maintenant });
  assert.ok(r.some((x) => x.includes("C-2026-0001") && x.includes("n'est pas ouvert")));
  assert.ok(r.some((x) => x.includes("suspendu")));
  assert.ok(r.some((x) => x.includes("accord écrit du gérant")));
  p[1].dossier = valide("KYC-2026-0002", { decision: "refuser" });
  assert.ok(raisonsBlocage({ affaire: vente, parties: p, signature: "acte", maintenant }).some((x) => x.includes("refusé")));
});

test("blocage : filtrage absent, correspondance a examiner ou confirmee", () => {
  const p = partiesOk();
  p[0].filtrages = [p[0].filtrages[0]];
  p[1].filtrages = [{ source: "sanctions_ue", fait_le: "2026-12-01T09:00:00Z", resultat: "a_examiner" }, { source: "sanctions_onu", fait_le: "2026-12-01T09:00:00Z", resultat: "confirmee" }];
  const r = raisonsBlocage({ affaire: vente, parties: p, signature: "compromis", maintenant });
  assert.ok(r.some((x) => x.includes("Nations unies") && x.includes("pas encore fait")));
  assert.ok(r.some((x) => x.includes("à examiner")));
  assert.ok(r.some((x) => x.includes("confirmée") && x.includes("ne rien exécuter")));
});

test("rappel : filtrage de plus de 30 jours a refaire avant l'acte (pas avant le compromis)", () => {
  const p = partiesOk();
  p[0].filtrages = filtres("2026-10-01");
  const rappels = filtragesARefaire(p, maintenant);
  assert.equal(rappels.length, 2);
  assert.equal(rappels[0].contact_reference, "C-2026-0001");
  assert.ok(rappels[0].jours > 30);
  assert.ok(raisonsBlocage({ affaire: vente, parties: p, signature: "acte", maintenant }).some((x) => x.includes("à refaire avant la signature")));
  assert.ok(!raisonsBlocage({ affaire: vente, parties: p, signature: "compromis", maintenant }).some((x) => x.includes("à refaire")));
  assert.equal(filtragesARefaire(partiesOk(), maintenant).length, 0);
});

test("blocage location : sous le seuil rien n'est exige, au-dessus bailleur et locataire", () => {
  const bas = { reference: "A-2026-0002", type_affaire: "location_inferieure" as const, prix: 2_500 };
  assert.deepEqual(raisonsBlocage({ affaire: bas, parties: [], signature: "bail", maintenant }), []);
  const haut = { reference: "A-2026-0003", type_affaire: "location_10000_plus" as const, prix: 12_000 };
  const r = raisonsBlocage({ affaire: haut, parties: [], signature: "bail", maintenant });
  assert.ok(r.some((x) => x.includes("Aucun bailleur")) && r.some((x) => x.includes("Aucun locataire")));
  assert.ok(raisonsBlocage({ affaire: haut, parties: [], signature: "compromis", maintenant }).some((x) => x.includes("il faut un bail")));
});

test("blocage : piece d'identite expiree, alerte ouverte (sans dire laquelle), aucun nom", () => {
  const p = partiesOk();
  p[1].dossier = valide("KYC-2026-0002", { piece_expiration: "2026-11-30" });
  const r = raisonsBlocage({ affaire: vente, parties: p, signature: "acte", maintenant, alerteOuverte: true });
  assert.ok(r.some((x) => x.includes("expirée")));
  assert.ok(r.some((x) => x.includes("contrôle interne est en cours")));
  assert.ok(!r.join(" ").includes("AL-"));
});

test("fichiers : chiffres, lies a leur chemin, jamais de nom dans le chemin", () => {
  const chemin = cheminFichier("KYC-2026-0001", "piece");
  assert.match(chemin, /^KYC-2026-0001\/piece\/[0-9a-f-]{36}\.enc$/);
  const contenu = Buffer.from("%PDF-1.7 piece d'identite fictive");
  const enc = chiffrerFichier(contenu, chemin, { key });
  assert.ok(!enc.includes(contenu));
  assert.deepEqual(dechiffrerFichier(enc, chemin, { key }), contenu);
  assert.throws(() => dechiffrerFichier(enc, cheminFichier("KYC-2026-0001", "piece"), { key }));
  assert.throws(() => cheminFichier("Exemplaire", "piece"));
});

test("alertes : seulement le responsable et le suppleant", () => {
  const reglages = { responsable_email: "responsable@mapagroup.org", suppleant_email: "j.brebion@mapagroup.org" };
  assert.ok(estResponsableConformite("J.Brebion@mapagroup.org", reglages));
  assert.ok(estResponsableConformite("responsable@mapagroup.org", reglages));
  assert.ok(!estResponsableConformite("admin@mapagroup.org", reglages));
  assert.ok(!estResponsableConformite("admin@mapagroup.org", { responsable_email: null, suppleant_email: "j.brebion@mapagroup.org" }));
  assert.ok(!estResponsableConformite("", { responsable_email: "", suppleant_email: "" }));
  assert.ok(!estResponsableConformite("j.brebion@mapagroup.org", null));
});

test("export : triple verification (session, code recent, Passkey)", () => {
  const t = 1_800_000_000;
  const ms = t * 1000;
  const amr = (code: number, passkey = true) => [{ method: "password", timestamp: t - 3600 }, { method: "totp", timestamp: code }, ...(passkey ? [{ method: "passkey", timestamp: t - 3600 }] : [])];
  assert.deepEqual(evaluerTripleAcces({ adminAal2: true, amr: amr(t - 60), maintenantMs: ms }), { ok: true });
  assert.deepEqual(evaluerTripleAcces({ adminAal2: false, amr: amr(t - 60), maintenantMs: ms }), { ok: false, refus: "session" });
  assert.deepEqual(evaluerTripleAcces({ adminAal2: true, amr: amr(t - 11 * 60), maintenantMs: ms }), { ok: false, refus: "code_ancien" });
  assert.deepEqual(evaluerTripleAcces({ adminAal2: true, amr: amr(t - 60, false), maintenantMs: ms }), { ok: false, refus: "passkey_absente" });
  assert.deepEqual(evaluerTripleAcces({ adminAal2: true, amr: [{ method: "passkey", timestamp: t }], maintenantMs: ms }), { ok: false, refus: "code_absent" });
  assert.deepEqual(evaluerTripleAcces({ adminAal2: true, amr: "n'importe quoi", maintenantMs: ms }), { ok: false, refus: "code_absent" });
});

test("journal : ligne bornee, reference valide seulement, jamais de saut de ligne", () => {
  const l = ligneJournal({ qui: " J.Brebion@mapagroup.org ", objet: "dossier", action: "ouverture", cible_reference: "Exemplaire", detail: "a\nb" });
  assert.equal(l.qui, "j.brebion@mapagroup.org");
  assert.equal(l.cible_reference, null);
  assert.equal(l.detail, "a b");
  assert.equal(ligneJournal({ qui: "x", objet: "alerte", action: "refus", cible_reference: "AL-2026-001" }).cible_reference, "AL-2026-001");
});

test("contacts : listes fermees verifiees avant toute ecriture", () => {
  assert.equal(validerContact({ type_contact: "personne_physique", nom: "X" }).ok, true);
  assert.equal(validerContact({ type_contact: "client" as never, nom: "X" }).ok, false);
  assert.equal(validerContact({ type_contact: "societe", nom: "X", langue: "it" as never }).ok, false);
  assert.equal(validerContact({ type_contact: "societe", nom: "X", source: "facebook" as never }).ok, false);
  assert.equal(validerContact({ type_contact: "societe", nom: "" }).ok, false);
});

console.log(`\n${ok} reussi(s), ${ko} echec(s)`);
process.exit(ko ? 1 : 0);
