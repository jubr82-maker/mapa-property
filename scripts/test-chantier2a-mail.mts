// Chantier 2A (dec. 2026) : e-mail des documents client. Destinataire fige
// (Julien seulement), sujet, corps, pieces jointes, trace de l'envoi.
// Sans reseau. Lancement : node --import tsx scripts/test-chantier2a-mail.mts
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { AffaireComplete } from "../lib/conformite/donnees";
import { genererDocumentsClient } from "../lib/conformite/documents/generer";
import { corpsMail, dateRetourIdeale, DESTINATAIRE_DOCUMENTS, destinataireAutorise, envoyerDocumentsAJulien, sujetMail } from "../lib/conformite/mail";
import type { SendMailArgs } from "../lib/email/smtp";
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

const contact = { id: "c1", reference: "C-2026-0001", type_contact: "personne_physique" as const, nom: "Exemple", prenom: "Client", telephone: "+352 600 000 000", email: "exemple133@domaine-test.lu", adresse: "1 rue Fictive", date_naissance: null, lieu_naissance: null, nationalite: null, langue: "fr" as const };
const affaire = (type: AffaireComplete["affaire"]["type_affaire"] = "vente", role: "acquereur" | "locataire" | "vendeur" = "acquereur"): AffaireComplete => ({
  affaire: { id: "a1", reference: "A-2026-0007", type_affaire: type, prix: 900000, date_compromis_prevue: "2027-01-20", notaire: null, statut: "en_cours" },
  bien: { id: "b1", reference: "B-2026-0003", titre: null, commune: "Dudelange" },
  parties: [{ id: "p1", role, avec_pret: true, contact, societe: null, dossier: null, pieces: [], filtrages: [] }],
});
const fausseBase = () => {
  const lignes: Record<string, unknown>[] = [];
  const svc = { from: (t: string) => ({ insert: async (row: Record<string, unknown>) => { lignes.push({ table: t, ...row }); return { error: null }; } }) } as unknown as SupabaseClient;
  return { svc, lignes };
};

await test("seule l'adresse de Julien est acceptee", () => {
  assert.equal(destinataireAutorise("J.Brebion@mapagroup.org"), true);
  assert.equal(destinataireAutorise("j.brebion@mapagroup.org"), true);
  for (const x of ["exemple133@domaine-test.lu", "admin@mapagroup.org", "j.brebion@mapagroup.org, exemple133@domaine-test.lu", "j.brebion@mapagroup.org\nBcc: x@y.z", " j.brebion@mapagroup.org", "j.brebion@mapagroup.org.example.test", ["j.brebion@mapagroup.org"], null, undefined, ""]) {
    assert.equal(destinataireAutorise(x), false, String(x));
  }
});

await test("tout autre destinataire est refuse, rien n'est envoye ni inscrit", async () => {
  const { svc, lignes } = fausseBase();
  let appels = 0;
  const docs = await genererDocumentsClient(affaire(), "p1", { reglages: null });
  assert.ok(docs.ok);
  const r = await envoyerDocumentsAJulien(svc, { affaire: affaire(), partieId: "p1", langue: "fr", fichiers: docs.fichiers, envoyePar: "admin", envoyer: async () => { appels++; return { ok: true }; } }, "exemple133@domaine-test.lu");
  assert.deepEqual(r, { ok: false, erreur: "destinataire_refuse" });
  assert.equal(appels, 0);
  assert.equal(lignes.length, 0);
});

await test("envoi : Julien seulement, sujet, 4 pieces jointes, ligne dans envois_documents_client", async () => {
  const { svc, lignes } = fausseBase();
  const envoyes: SendMailArgs[] = [];
  const docs = await genererDocumentsClient(affaire(), "p1", { reglages: null });
  assert.ok(docs.ok);
  const r = await envoyerDocumentsAJulien(svc, { affaire: affaire(), partieId: "p1", langue: "fr", fichiers: docs.fichiers, envoyePar: "j.brebion@mapagroup.org", envoyer: async (a) => { envoyes.push(a); return { ok: true }; } });
  assert.deepEqual(r, { ok: true });
  assert.equal(envoyes.length, 1);
  const m = envoyes[0];
  assert.equal(m.to, DESTINATAIRE_DOCUMENTS);
  assert.ok(!JSON.stringify(m.to).includes("exemple133@domaine-test.lu"));
  assert.equal(m.subject, "Votre achat à Dudelange : les documents à compléter");
  assert.equal(m.attachments?.length, 4);
  assert.deepEqual(m.attachments?.map((x) => x.filename), docs.fichiers.map((f) => f.nom));
  assert.equal(m.kind, "documents_client");
  assert.equal(lignes.length, 1);
  assert.equal(lignes[0].table, "envois_documents_client");
  assert.equal(lignes[0].destinataire, DESTINATAIRE_DOCUMENTS);
  assert.equal(lignes[0].resultat, "envoye");
  assert.deepEqual(lignes[0].documents, docs.fichiers.map((f) => f.nom));
  remettreHebergementReel();
  const refus = await genererDocumentsClient(affaire(), "p1", { reglages: null });
  poserHebergementFictif();
  assert.ok(!refus.ok && refus.erreur === "texte_provisoire", "vrai texte a valider : aucun fichier a envoyer");
});

await test("echec d'envoi : inscrit comme echec", async () => {
  const { svc, lignes } = fausseBase();
  const docs = await genererDocumentsClient(affaire(), "p1", { reglages: null });
  assert.ok(docs.ok);
  const r = await envoyerDocumentsAJulien(svc, { affaire: affaire(), partieId: "p1", langue: "fr", fichiers: docs.fichiers, envoyePar: "admin", envoyer: async () => ({ ok: false, error: "smtp_not_configured" }) });
  assert.equal(r.ok, false);
  assert.equal(lignes[0].resultat, "echec");
});

await test("sujet adapte a la vente et a la location", () => {
  assert.equal(sujetMail("vente", "vendeur", "Esch-sur-Alzette"), "Votre vente à Esch-sur-Alzette : les documents à compléter");
  assert.equal(sujetMail("location_10000_plus", "locataire", "Luxembourg"), "Votre location à Luxembourg : les documents à compléter");
  assert.equal(sujetMail("location_inferieure", "bailleur", null), "Votre mise en location : les documents à compléter");
});

await test("corps : vouvoiement, loi, liste numerotee, PDF ou Word, date de retour, confidentialite, appel, signature", () => {
  const fichiers = ["MAPA-Questionnaire-client-A-2026-0007.pdf", "MAPA-Questionnaire-client-A-2026-0007.docx", "MAPA-Pieces-a-fournir-Acquereur.pdf", "MAPA-Notice-donnees-personnelles.pdf"];
  const c = corpsMail({ typeAffaire: "vente", role: "acquereur", dateSignature: "2027-01-20", fichiers });
  assert.ok(/\bvous\b/.test(c) && !/\btu\b|\bton\b|\bta\b/.test(c));
  assert.ok(c.includes("loi contre le blanchiment"));
  for (let i = 1; i <= 4; i++) assert.ok(c.includes(`\n${i}. `), `point ${i}`);
  assert.ok(c.includes("sur ordinateur ou sur téléphone") && c.includes("ou en Word"));
  assert.ok(c.includes("projet d'achat"));
  // Finitions (dec. 2026) : date d'un seul tenant (espaces insecables).
  assert.ok(c.includes("lundi\u00a018\u00a0janvier\u00a02027"), c);
  assert.ok(c.includes("deux jours avant la signature du compromis"));
  assert.ok(c.includes("confidentielles") && c.includes("cinq ans"));
  assert.ok(c.includes("m'appeler"));
  // Etape 11 : signature par le modele unique des e-mails clients.
  assert.ok(c.startsWith("Bonjour,\n") && c.includes("Bien cordialement,\n\nJulien Brebion\nReal Estate Director & Exclusive Sourcing Specialist"));
  // Seule exception : « MAPA Property — ... » des mentions grises, voulu par Julien (16 dec. 2026).
  assert.ok(!/[–—]/.test(c.replace(/MAPA Property — [^\n]*/g, "")));
  const l = corpsMail({ typeAffaire: "location_10000_plus", role: "locataire", dateSignature: null, fichiers });
  assert.ok(l.includes("deux jours avant la signature du bail") && l.includes("projet de location"));
  assert.ok(corpsMail({ typeAffaire: "vente", role: "vendeur", dateSignature: null, fichiers }).includes("la vente de votre bien"));
  assert.ok(corpsMail({ typeAffaire: "location_inferieure", role: "bailleur", dateSignature: null, fichiers }).includes("mise en location"));
  assert.equal(dateRetourIdeale("2027-03-01")?.toISOString().slice(0, 10), "2027-02-27");
});

await test("l'action serveur verifie l'admin en premier et n'envoie jamais au client", () => {
  const src = readFileSync("app/admin/conformite/actions.ts", "utf8");
  assert.ok(src.startsWith('"use server"'));
  const corps = src.slice(src.indexOf("export async function envoyerDocumentsClientAction"));
  assert.ok(corps.indexOf("requireAdmin()") > 0 && corps.indexOf("requireAdmin()") < corps.indexOf("supabaseService()"));
  const mail = readFileSync("lib/conformite/mail.ts", "utf8");
  assert.ok(!/contact\.email|\.email\b.*to:/.test(mail));
  assert.ok(/to: DESTINATAIRE_DOCUMENTS/.test(mail));
});

console.log(`\n${ok} OK, ${ko} echec(s)`);
process.exit(ko ? 1 : 0);
