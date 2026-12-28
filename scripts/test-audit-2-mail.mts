// Audit du 28 dec. 2026, lot 2, G38 : l'e-mail des documents d'une affaire
// est ecrit dans la langue du client (francais, anglais ou allemand), comme
// celui du pack d'un contact. Sans reseau, personnes inventees.
// Lancement : node --import ./scripts/test-helpers/no-network.mjs --import tsx scripts/test-audit-2-mail.mts
import { strict as assert } from "node:assert";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { AffaireComplete } from "../lib/conformite/donnees";
import { corpsMail, DESTINATAIRE_DOCUMENTS, envoyerDocumentsAJulien, sujetMail } from "../lib/conformite/mail";
import type { SendMailArgs } from "../lib/email/smtp";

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

const affaire = (langue: string, role: "acquereur" | "vendeur" | "bailleur" | "locataire" | "mandataire" = "acquereur"): AffaireComplete =>
  ({
    affaire: { id: "a1", reference: "A-2026-0007", type_affaire: "vente", prix: 900000, date_compromis_prevue: "2099-01-20", notaire: null, statut: "en_cours" },
    bien: { id: "b1", reference: "B-2026-0003", titre: null, commune: "Dudelange" },
    parties: [{ id: "p1", role, avec_pret: true, contact: { id: "c1", reference: "C-2026-0001", type_contact: "personne_physique", nom: "Exemple", prenom: "Client", telephone: null, email: null, adresse: null, date_naissance: null, lieu_naissance: null, nationalite: null, langue }, societe: null, dossier: null, pieces: [], filtrages: [] }],
  }) as unknown as AffaireComplete;

const noms = ["MAPA-Questionnaire-client-A-2026-0007.pdf", "MAPA-Questionnaire-client-A-2026-0007.docx", "MAPA-Pieces-a-fournir-Acquereur.pdf", "MAPA-Notice-donnees-personnelles.pdf"];
const svc = { from: () => ({ insert: async () => ({ error: null }) }) } as unknown as SupabaseClient;

async function envoi(langue: string): Promise<SendMailArgs> {
  const partis: SendMailArgs[] = [];
  const r = await envoyerDocumentsAJulien(svc, {
    affaire: affaire(langue),
    partieId: "p1",
    langue: "fr",
    fichiers: noms.map((nom) => ({ nom, type: "application/pdf" as const, contenu: new Uint8Array([1]) })),
    envoyePar: "admin",
    envoyer: async (a) => {
      partis.push(a);
      return { ok: true };
    },
  });
  assert.deepEqual(r, { ok: true });
  assert.equal(partis.length, 1);
  assert.equal(partis[0].to, DESTINATAIRE_DOCUMENTS);
  return partis[0];
}

const FRANCAIS = /Merci pour|Vous trouverez|blanchiment|L'idéal|Bonjour|cordialement/;

await test("client anglophone : objet, corps et langue de l'e-mail en anglais", async () => {
  const m = await envoi("en");
  assert.equal(m.locale, "en");
  assert.equal(m.subject, "Your purchase in Dudelange: the documents to complete");
  const t = String(m.text);
  assert.ok(!FRANCAIS.test(t), t);
  assert.ok(t.includes("anti-money laundering law") && t.includes("two days before the signing of the preliminary sale agreement"));
  // Virgule selon la version de Node ; date d'un seul tenant dans tous les cas.
  assert.ok(/Sunday,?\u00a018\u00a0January\u00a02099/.test(t), t);
  for (const n of noms) assert.ok(t.includes(`(${n})`), n);
});

await test("client germanophone : objet, corps et langue de l'e-mail en allemand", async () => {
  const m = await envoi("de");
  assert.equal(m.locale, "de");
  assert.equal(m.subject, "Ihr Kauf in Dudelange: die auszufüllenden Unterlagen");
  const t = String(m.text);
  assert.ok(!FRANCAIS.test(t), t);
  assert.ok(t.includes("Geldwäsche") && t.includes("zwei Tage vor der Unterzeichnung des Vorvertrags"));
  assert.ok(t.includes("Sonntag,\u00a018.\u00a0Januar\u00a02099"), t);
});

await test("client francophone ou luxembourgeois : francais, comme avant", async () => {
  for (const langue of ["fr", "lb"]) {
    const m = await envoi(langue);
    assert.equal(m.locale, "fr");
    assert.equal(m.subject, "Votre achat à Dudelange : les documents à compléter");
    assert.ok(FRANCAIS.test(String(m.text)));
  }
});

await test("chaque role, vente et location, dans les trois langues : aucun texte vide, aucun francais ailleurs", () => {
  for (const langue of ["fr", "en", "de"] as const) {
    for (const role of ["vendeur", "acquereur", "bailleur", "locataire", "mandataire"] as const) {
      for (const type of ["vente", "location_inferieure", "location_10000_plus"] as const) {
        const sujet = sujetMail(type, role, null, langue);
        const corps = corpsMail({ typeAffaire: type, role, dateSignature: null, etape: "acte", fichiers: noms, langue });
        assert.ok(sujet.length > 10 && !/undefined/.test(sujet + corps), `${langue} ${role} ${type}`);
        if (langue !== "fr") assert.ok(!FRANCAIS.test(corps) && !/Votre|documents à/.test(sujet), `${langue} ${role} ${type}`);
      }
    }
  }
});

console.log(`\n${ok} OK, ${ko} echec(s)`);
process.exit(ko ? 1 : 0);
