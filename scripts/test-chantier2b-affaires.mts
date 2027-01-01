// Chantier 2B (dec. 2026) : ecrans des affaires (liste, nouvelle, fiche,
// ajout d'une partie, envoi des documents) et route de telechargement.
// Sans reseau, sans base : fausse base en memoire et lecture des sources.
// Lancement : node --import tsx scripts/test-chantier2b-affaires.mts
import { strict as assert } from "node:assert";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import type { SupabaseClient } from "@supabase/supabase-js";
import { blocageAffaire, blocageAffaireDetail, partiesEtat, type AffaireComplete } from "../lib/conformite/donnees";
import { estLangueDoc, genererDocumentsClient, langueAutorisee, LANGUES_DOC } from "../lib/conformite/documents/generer";
import { DESTINATAIRE_DOCUMENTS, destinataireAutorise, envoyerDocumentsAJulien } from "../lib/conformite/mail";
import { codes, FINANCEMENTS, NIVEAUX_RISQUE, ROLES, STATUTS_AFFAIRE, TYPES_AFFAIRE, TYPES_CONTACT, TYPES_PIECE } from "../lib/conformite/listes";
import { raisonsBlocage, typeLocationPour } from "../lib/conformite/regles";
import { chargerFicheAffaire, chargerListeAffaires } from "../lib/crm/affaires";
import { cleCombinaison, combinaisons, communeElidee, controlesAvantEngagement, dateValide, documentsPrevus, matricePieces, signaturePour, typeBienDepuis } from "../lib/crm/affaires-calculs";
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

const lire = (f: string) => readFileSync(f, "utf8");
const walk = (dir: string): string[] =>
  !existsSync(dir) ? [] : readdirSync(dir).flatMap((e) => {
    const p = path.join(dir, e);
    return statSync(p).isDirectory() ? walk(p) : /\.(ts|tsx|css)$/.test(e) ? [p] : [];
  });

const ACTIONS = "app/admin/affaires/actions.ts";
const ROUTE = "app/api/admin/affaires/documents/route.ts";
const ECRANS = [...walk("app/admin/affaires"), ROUTE, "scripts/captures-2b/ecrans-affaires.tsx", "lib/crm/affaires.ts", "lib/crm/affaires-calculs.ts"];
const PAGES = walk("app/admin/affaires").filter((f) => f.endsWith("page.tsx"));

// ---------------------------------------------------------------------------
// Donnees fictives
// ---------------------------------------------------------------------------

const jour = (decalage: number) => new Date(Date.now() + decalage * 86_400_000).toISOString();
const contact = (ref: string, nom: string, type: "personne_physique" | "societe" = "personne_physique") => ({ id: `id-${ref}`, reference: ref, type_contact: type, nom, prenom: "Client", telephone: "+352 600 000 000", email: `${nom.toLowerCase()}@example.test`, adresse: "1 rue Fictive", date_naissance: null, lieu_naissance: null, nationalite: null, langue: "fr" as const });
const filtragesFrais = [
  { source: "sanctions_ue", fait_le: jour(-2), resultat: "aucune_correspondance" },
  { source: "sanctions_onu", fait_le: jour(-2), resultat: "aucune_correspondance" },
  { source: "ppe", fait_le: jour(-2), resultat: "aucune_correspondance" },
];
const DOSSIER_OK = { id: "d1", reference: "KYC-2026-0001", decision: "accepter", valide_le: jour(-1), niveau_risque: "faible", vr_accord_gerant: false, piece_expiration: null, ppe_controle_fait: true, etat_a_partie_operation: "fait", etat_b_identite: "fait", etat_c_beneficiaires: "sans_objet", etat_d_filtrage: "fait", etat_e_origine_fonds: "fait", etat_f_risque: "fait", etat_g_vigilance_renforcee: "sans_objet", etat_h_decision: "fait" };
const DOSSIER_KO = { ...DOSSIER_OK, id: "d2", reference: "KYC-2026-0002", decision: null, valide_le: null, etat_h_decision: "a_faire", etat_f_risque: "a_faire" };

const affaireBloquee = (): AffaireComplete => ({
  affaire: { id: "a1", reference: "A-2026-0017", type_affaire: "vente", prix: 1_490_000, date_compromis_prevue: jour(6).slice(0, 10), notaire: null, statut: "en_cours" },
  bien: { id: "b1", reference: "B-2026-0031", titre: "Maison fictive", commune: "Hagen" },
  parties: [
    { id: "p1", role: "vendeur", avec_pret: null, contact: contact("C-2026-0098", "Exemple 10"), societe: null, dossier: DOSSIER_OK, pieces: [{ type_piece: "titre_propriete", statut: "recue", bloquante: true }], filtrages: filtragesFrais },
    { id: "p2", role: "acquereur", avec_pret: true, contact: contact("C-2026-0142", "Exemple 8"), societe: null, dossier: DOSSIER_KO, pieces: [{ type_piece: "accord_pret", statut: "manque", bloquante: true }], filtrages: filtragesFrais },
  ],
});

/** Fausse base : chaque lecture est passee a `h` (table, colonnes, filtres). */
function fausseBase(h: (table: string, sel: string, f: Record<string, unknown>) => { data: unknown; count?: number }) {
  const lectures: { table: string; sel: string; f: Record<string, unknown> }[] = [];
  const svc = {
    from(table: string) {
      const st = { sel: "", f: {} as Record<string, unknown> };
      const lancer = () => {
        lectures.push({ table, sel: st.sel, f: { ...st.f } });
        return h(table, st.sel, st.f);
      };
      const ch: Record<string, unknown> = {
        select: (s: string) => ((st.sel = s), ch),
        eq: (k: string, v: unknown) => ((st.f[k] = v), ch),
        in: (k: string, v: unknown) => ((st.f[k] = v), ch),
        is: () => ch,
        gte: () => ch,
        not: () => ch,
        order: () => ch,
        limit: () => ch,
        range: () => ch,
        maybeSingle: async () => {
          const r = lancer();
          return { data: Array.isArray(r.data) ? (r.data[0] ?? null) : (r.data ?? null), error: null };
        },
        then: (res: (v: unknown) => unknown, rej: (e: unknown) => unknown) => {
          const r = lancer();
          return Promise.resolve({ data: r.data, count: r.count ?? null, error: null }).then(res, rej);
        },
      };
      return ch;
    },
  } as unknown as SupabaseClient;
  return { svc, lectures };
}

const REGLAGES = { responsable_email: "responsable@mapagroup.org", suppleant_email: "j.brebion@mapagroup.org", suppleant_nom: "Agent Exemple" };
function baseAffaire() {
  const a = affaireBloquee();
  return fausseBase((table, sel, f) => {
    if (table === "conformite_reglages") return { data: REGLAGES };
    if (table === "kyc_alertes") return { data: sel === "id,affaire_id" ? [{ id: "al1", affaire_id: "a1" }] : null, count: 1 };
    if (table === "crm_affaires") {
      if (sel.startsWith("id,reference,type_affaire")) return { data: { ...a.affaire, property_id: "b1", properties: { id: "b1", reference: "B-2026-0031", title_fr: "Maison fictive", city: "Hagen" } } };
      if (sel === "id" && f.reference) return { data: f.reference === "A-2026-0017" ? { id: "a1" } : null };
      if (sel.startsWith("id,property_id")) return { data: [{ ...a.affaire, property_id: "b1", cree_le: jour(-3), properties: { id: "b1", reference: "B-2026-0031", title_fr: "Maison fictive", city: "Hagen", property_type: "Maison" }, crm_parties: a.parties.map((p) => ({ id: p.id, role: p.role, avec_pret: p.avec_pret, contact: { reference: p.contact.reference }, kyc_dossiers: { ...p.dossier, kyc_pieces: p.pieces, kyc_filtrages: p.filtrages } })) }] };
      return { data: [{ id: "a1", cree_le: jour(-3), charge_par: "j.brebion@mapagroup.org", date_acte: null, fin_relation: null, prix_conforme_marche: null, flux_paiement_coherents: null }] };
    }
    if (table === "crm_parties") {
      return {
        data: a.parties.map((p) => ({ id: p.id, role: p.role, avec_pret: p.avec_pret, contact: p.contact, societe: null, kyc_dossiers: { ...p.dossier, kyc_pieces: p.pieces, kyc_filtrages: p.filtrages } })),
      };
    }
    if (table === "properties") return { data: [{ id: "b1", property_type: "Maison" }] };
    if (table === "kyc_pieces") return { data: [{ id: "pc1", dossier_id: "d2", type_piece: "accord_pret", demandee_le: "2026-12-08", relance_le: null }] };
    if (table === "envois_documents_client") return { data: [] };
    return { data: null };
  });
}

// ---------------------------------------------------------------------------
// 1. Droits d'acces : garde en tete de chaque action, page et route
// ---------------------------------------------------------------------------

await test("chaque action serveur commence par requireAdmin(), avant toute lecture ou ecriture", () => {
  const src = lire(ACTIONS);
  assert.ok(/^"use server";/.test(src));
  const fonctions = [...src.matchAll(/export async function (\w+)\s*\(/g)];
  assert.ok(fonctions.length >= 7, `${fonctions.length} actions`);
  for (const [i, m] of fonctions.entries()) {
    const corps = src.slice(m.index!, fonctions[i + 1]?.index ?? src.length);
    const garde = corps.indexOf("const admin = await requireAdmin();\n  if (!admin.ok) return");
    const premiere = Math.min(...["supabaseService()", ".from(", "chargerAffaire(", "sendMail(", "journaliser(", "fetch("].map((g) => (corps.indexOf(g) < 0 ? Infinity : corps.indexOf(g))));
    assert.ok(garde > 0 && garde < premiere, m[1]);
  }
  assert.ok(!/throw new Error\(/.test(src), "aucune exception brute");
});

await test("route de telechargement : requireAdminRoute() en premier, journal AVANT le fichier", () => {
  const src = lire(ROUTE);
  const corps = src.slice(src.indexOf("export async function GET"));
  const i = (x: string) => corps.indexOf(x);
  assert.ok(i("requireAdminRoute()") > 0 && i("requireAdminRoute()") < i("supabaseService()"));
  assert.ok(i("if (!admin.ok) return admin.response;") > 0);
  assert.ok(i("journaliser(") > 0 && i("journaliser(") < i("genererDocumentsClient("));
  assert.ok(/if \(!trace\) return refus\("journal"/.test(corps));
  assert.ok(/no-store/.test(corps));
});

await test("chaque page appelle requireAdminPage() avant supabaseService()", () => {
  assert.equal(PAGES.length, 5);
  for (const f of PAGES) {
    const corps = lire(f).slice(lire(f).indexOf("export default async function Page"));
    const g = corps.indexOf("requireAdminPage()");
    assert.ok(g > 0 && g < corps.indexOf("supabaseService()"), f);
  }
});

await test("fiche : ouverture inscrite au journal AVANT la lecture, refus sans journal", () => {
  const src = lire("app/admin/affaires/[ref]/page.tsx");
  assert.ok(src.indexOf('action: "ouverture"') > 0 && src.indexOf("journaliser(") < src.indexOf("chargerFicheAffaire(svc"));
  assert.ok(/if \(!trace\) return <FicheMessage/.test(src));
});

// 28 dec. 2026 : journal apres la creation (un document refuse n'est plus note
// comme envoye), toujours avant l'envoi. Resultat execute dans test-audit-p5-textes-provisoires.
await test("envoi partiel : garde, generation, journal AVANT l'envoi, puis envoi a Julien (meme chemin que l'action 2A)", () => {
  const src = lire(ACTIONS);
  const corps = src.slice(src.indexOf("export async function envoyerDocumentsChoisisAction"));
  const i = (x: string) => corps.indexOf(x);
  assert.ok(i("requireAdmin()") < i("supabaseService()"));
  assert.ok(i("genererDocumentsClient(") > 0 && i("genererDocumentsClient(") < i("journaliser(") && i("journaliser(") < i("envoyerDocumentsAJulien("));
  assert.equal(corps.split("envoyerDocumentsAJulien(").length, 2, "un seul envoi");
  assert.ok(/if \(!tracee\) return \{ ok: false, raison: "journal" \};\s*const r = await envoyerDocumentsAJulien\(/.test(corps), "refus sans journal, juste avant l'envoi");
  // Jamais de destinataire passe a l'envoi : celui de lib/conformite/mail.ts s'applique.
  assert.ok(/envoyerDocumentsAJulien\(svc, \{[^)]*\}\);/.test(corps));
  // L'action 2A n'est pas modifiee et reste appelee quand tout est coche.
  assert.ok(/envoyerDocumentsClientAction\(\{ affaireId: p\.affaireId, partieId: p\.partieId, langue \}\)/.test(lire("app/admin/affaires/_components/EnvoiForm.tsx")));
});

// ---------------------------------------------------------------------------
// 2. Validation des entrees et listes fermees
// ---------------------------------------------------------------------------

await test("validation : UUID, listes fermees (estDans), dates, longueurs dans les actions", () => {
  const src = lire(ACTIONS);
  for (const x of ["estDans(TYPES_AFFAIRE", "estDans(ROLES", "estDans(FINANCEMENTS", "!estLangueDoc(input.langue)", "UUID.test(", "dateValide(", "NOTAIRE_MAX", "PRIX_MAX"]) assert.ok(src.includes(x), x);
  assert.equal(dateValide("2026-12-16"), true);
  for (const x of ["2026-02-30", "16/12/2026", "2026-12-16T10:00", "", null, 20261216]) assert.equal(dateValide(x), false, String(x));
});

await test("pas de texte libre la ou une liste fermee existe : roles, types, financements, statuts", () => {
  assert.ok(/ROLES\.map/.test(lire("app/admin/affaires/_components/PartieForm.tsx")));
  assert.ok(/FINANCEMENTS\.map/.test(lire("app/admin/affaires/_components/PartieForm.tsx")));
  assert.ok(/TYPES_AFFAIRE\.map/.test(lire("app/admin/affaires/_components/NouvelleForm.tsx")));
  assert.ok(/STATUTS_AFFAIRE\.map/.test(lire("app/admin/affaires/_components/FicheActions.tsx")));
  // Aucun champ texte libre pour un role, un type, un statut ou un financement.
  for (const f of walk("app/admin/affaires/_components").filter((x) => x.endsWith(".tsx"))) {
    assert.ok(!/<input[^>]*name="(role|type|statut|financement)"[^>]*type="text"/.test(lire(f)), f);
  }
});

await test("seuil : le type d'une location suit le loyer (meme regle que la base)", () => {
  assert.equal(typeLocationPour(12_000), "location_10000_plus");
  assert.equal(typeLocationPour(10_000), "location_10000_plus");
  assert.equal(typeLocationPour(9_999.99), "location_inferieure");
  const src = lire(ACTIONS);
  assert.ok(/input\.type !== "vente" && prix !== null \? typeLocationPour\(prix\)/.test(src));
  assert.ok(/typeLocationPour/.test(lire("app/admin/affaires/_components/NouvelleForm.tsx")));
});

await test("le statut ne s'ecrit jamais ici : seulement par changerStatutAffaireAction (regle de blocage)", () => {
  const src = lire(ACTIONS);
  assert.ok(!/statut\s*:/.test(src.slice(src.indexOf("async function majAffaire"), src.indexOf("export async function enregistrerControleAction"))));
  assert.ok(/const permis = \["prix_conforme_marche", "flux_paiement_coherents", "date_acte", "fin_relation"\]/.test(src));
  assert.ok(/changerStatutAffaireAction\(\{ affaireId, statut: choix \}\)/.test(lire("app/admin/affaires/_components/FicheActions.tsx")));
});

// ---------------------------------------------------------------------------
// 3. Blocage : statut signe refuse tant que bloque
// ---------------------------------------------------------------------------

await test("blocage : raisons structurees = texte de la regle 2A (meme liste, meme ordre)", () => {
  const a = affaireBloquee();
  const detail = blocageAffaireDetail(a, "compromis");
  assert.ok(detail.length >= 2);
  assert.ok(detail.some((r) => r.cle === "dossier_non_valide"));
  assert.ok(detail.some((r) => r.cle === "piece_manquante" && r.piece === "accord_pret"));
  const dateSignature = new Date(`${a.affaire.date_compromis_prevue}T12:00:00Z`);
  assert.deepEqual(blocageAffaire(a, "compromis"), raisonsBlocage({ affaire: a.affaire, parties: partiesEtat(a), signature: "compromis", dateSignature }));
  assert.equal(blocageAffaire(a, "compromis").length, detail.length);
});

await test("statut signe refuse tant que bloque (l'action 2A s'appuie sur blocageAffaire), autorise une fois tout vert", () => {
  const a = affaireBloquee();
  assert.ok(blocageAffaire(a, "compromis").length > 0, "refus attendu");
  const vert: AffaireComplete = { ...a, parties: a.parties.map((p) => ({ ...p, dossier: { ...DOSSIER_OK, id: `d-${p.id}`, reference: `KYC-2026-00${p.id === "p1" ? "01" : "02"}` }, pieces: [] })) };
  assert.deepEqual(blocageAffaire(vert, "compromis"), []);
  assert.ok(blocageAffaire(vert, "compromis", { alerteOuverte: true }).length === 1, "alerte : un point, sans detail");
  assert.equal(signaturePour("vente"), "compromis");
  assert.equal(signaturePour("location_10000_plus"), "bail");
  const src = lire("app/admin/conformite/actions.ts");
  assert.ok(/const raisons = blocageAffaire\(a\.valeur, signature/.test(src) && /if \(raisons\.length\) return \{ ok: false, raison: "bloque"/.test(src));
});

// ---------------------------------------------------------------------------
// 4. Alerte interne : jamais revelee a un non-responsable
// ---------------------------------------------------------------------------

await test("alerte interne : un administrateur ni responsable ni suppleant ne la voit jamais (liste et fiche)", async () => {
  const { svc, lectures } = baseAffaire();
  const qui = "admin@mapagroup.org";
  const r = await chargerFicheAffaire(svc, qui, "A-2026-0017");
  assert.ok(r.ok);
  assert.ok(!r.fiche.raisons.some((x) => x.cle === "controle_interne"));
  const ctrl = r.fiche.controles.find((c) => c.cle === "alerte")!;
  assert.deepEqual(ctrl, { cle: "alerte", etat: "sans_objet", valeur: "voir_responsable" });
  const l = await chargerListeAffaires(svc, qui);
  assert.ok(l.ok);
  assert.equal(l.lignes[0].points, r.fiche.raisons.length);
  assert.equal(lectures.filter((x) => x.table === "kyc_alertes").length, 0, "aucune lecture des alertes pour lui");
  assert.ok(!JSON.stringify(r.fiche).includes("controle_interne") && !JSON.stringify(l).includes("controle_interne"));
});

await test("alerte interne : le responsable et le suppleant la voient (un point, sans detail)", async () => {
  for (const qui of ["responsable@mapagroup.org", "J.Brebion@mapagroup.org"]) {
    const { svc } = baseAffaire();
    const r = await chargerFicheAffaire(svc, qui, "A-2026-0017");
    assert.ok(r.ok);
    assert.ok(r.fiche.raisons.some((x) => x.cle === "controle_interne"), qui);
    assert.deepEqual(r.fiche.controles.find((c) => c.cle === "alerte"), { cle: "alerte", etat: "a_faire", valeur: "en_cours" });
    const l = await chargerListeAffaires(svc, qui);
    assert.ok(l.ok && l.lignes[0].points === r.fiche.raisons.length);
  }
});

// ---------------------------------------------------------------------------
// 5. Calculs de la fiche
// ---------------------------------------------------------------------------

await test("fiche : parties, matrice des pieces, pieces manquantes, documents", async () => {
  const { svc } = baseAffaire();
  const r = await chargerFicheAffaire(svc, "admin@mapagroup.org", "A-2026-0017");
  assert.ok(r.ok);
  const f = r.fiche;
  assert.equal(f.titre.typeBien, "maison");
  assert.equal(f.parties[0].etapes.faites, 8);
  assert.equal(f.parties[1].etapes.faites, 6);
  const pret = f.matrice.lignes.find((l) => l.piece === "accord_pret")!;
  assert.deepEqual(pret.cellules, ["non_concernee", "manque"]);
  const titre = f.matrice.lignes.find((l) => l.piece === "titre_propriete")!;
  assert.deepEqual(titre.cellules, ["recue", "non_concernee"]);
  assert.equal(f.manquantes.length, 1);
  assert.equal(f.manquantes[0].role, "acquereur");
  assert.equal(f.documents.find((d) => d.doc === "questionnaire_societe")!.etat, "sans_objet");
  assert.deepEqual(f.controles.find((c) => c.cle === "dossiers_valides"), { cle: "dossiers_valides", etat: "a_faire", valeur: { n: 1, total: 2 } });
  // Charge par : prenom connu dans conformite_reglages, sinon la partie avant le @.
  assert.equal(f.chargePar, "Agent");
});

await test("controles avant engagement : sans objet quand aucune societe ni mandataire, location inferieure sans dossier obligatoire", () => {
  const a = affaireBloquee();
  const c = controlesAvantEngagement(a, blocageAffaireDetail(a, "compromis"), false);
  assert.equal(c.length, 7);
  assert.equal(c.find((x) => x.cle === "pouvoirs")!.etat, "sans_objet");
  assert.equal(c.find((x) => x.cle === "beneficiaires")!.etat, "sans_objet");
  const loc: AffaireComplete = { ...a, affaire: { ...a.affaire, type_affaire: "location_inferieure", prix: 1500 } };
  assert.equal(controlesAvantEngagement(loc, [], undefined).find((x) => x.cle === "dossiers_valides")!.etat, "sans_objet");
  assert.equal(matricePieces(a).colonnes.length, 2);
});

await test("documents prevus = memes fichiers que genererDocumentsClient (mandataire : pas de questionnaire)", async () => {
  const a = affaireBloquee();
  for (const pid of ["p1", "p2"]) {
    const g = await genererDocumentsClient(a, pid, { reglages: null, maintenant: new Date("2026-12-09T10:00:00Z") });
    assert.ok(g.ok);
    assert.deepEqual(documentsPrevus(a, pid).flatMap((d) => d.fichiers.map((f) => f.nom)), g.fichiers.map((f) => f.nom));
  }
  const m: AffaireComplete = { ...a, parties: [...a.parties, { ...a.parties[0], id: "p3", role: "mandataire" }] };
  assert.deepEqual(documentsPrevus(m, "p3").map((d) => d.code), ["pieces", "notice"]);
  assert.equal(combinaisons(documentsPrevus(a, "p2")).length, 7);
  assert.equal(cleCombinaison(["notice", "questionnaire"]), "questionnaire+notice");
});

await test("titre : type de bien et elision de la commune", () => {
  assert.equal(typeBienDepuis("Maison"), "maison");
  assert.equal(typeBienDepuis("Penthouse"), "appartement");
  // Dec. 2026 : le chateau est dans le groupe Maisons de la liste unique des
  // types (sous-type de maison) ; un mot qui n'est pas un type reste sans code.
  assert.equal(typeBienDepuis("Château"), "maison");
  assert.equal(typeBienDepuis("Péniche"), null);
  assert.equal(communeElidee("Esch-sur-Alzette"), true);
  assert.equal(communeElidee("Hagen"), false);
});

// ---------------------------------------------------------------------------
// 6. Langue et destinataire
// ---------------------------------------------------------------------------

await test("langue : anglais et allemand refuses tant que la traduction n'est pas validee", async () => {
  const a = affaireBloquee();
  for (const langue of ["en", "de"] as const) {
    assert.equal(langueAutorisee(langue, null), false);
    assert.equal(langueAutorisee(langue, { traduction_en_validee: false, traduction_de_validee: false }), false);
    const g = await genererDocumentsClient(a, "p2", { langue, reglages: { traduction_en_validee: false, traduction_de_validee: false } });
    assert.deepEqual(g, { ok: false, erreur: "traduction_non_validee" });
  }
  assert.equal(langueAutorisee("en", { traduction_en_validee: true, traduction_de_validee: false }), true);
  const form = lire("app/admin/affaires/_components/EnvoiForm.tsx");
  assert.ok(/disabled=\{!l\.autorisee\}/.test(form) && /onClick=\{\(\) => l\.autorisee && setLangue\(l\.code\)\}/.test(form));
  const page = lire("app/admin/affaires/[ref]/envoi/page.tsx");
  // Langues des documents seulement (fr, en, de) : le luxembourgeois d'un contact n'a pas de document valide.
  assert.ok(/LANGUES_DOC\.map\(\(l\) => \(\{ code: l, autorisee: langueAutorisee\(l, reglages\) \}\)\)/.test(page) && /langueDefaut: langueAutorisee\(langueClient, reglages\) \? langueClient : "fr"/.test(page));
  assert.deepEqual([...LANGUES_DOC], ["fr", "en", "de"]);
  for (const l of LANGUES_DOC) assert.ok(estLangueDoc(l), l);
  for (const x of ["lb", "FR", "fr ", "", null, undefined, 1, ["fr"]]) assert.ok(!estLangueDoc(x), `langue refusee : ${String(x)}`);
  const envoi = lire(ACTIONS).slice(lire(ACTIONS).indexOf("export async function envoyerDocumentsChoisisAction"));
  const refus = envoi.indexOf('if (!estLangueDoc(input.langue)) return { ok: false, raison: "saisie" };');
  assert.ok(refus > 0 && refus < envoi.indexOf("supabaseService()"), "langue refusee avant toute lecture");
});

await test("destinataire : toujours J.Brebion@mapagroup.org, jamais le client", async () => {
  assert.equal(DESTINATAIRE_DOCUMENTS, "J.Brebion@mapagroup.org");
  const a = affaireBloquee();
  const envoyes: SendMailArgs[] = [];
  const lignes: Record<string, unknown>[] = [];
  const svc = { from: () => ({ insert: async (row: Record<string, unknown>) => (lignes.push(row), { error: null }) }) } as unknown as SupabaseClient;
  const g = await genererDocumentsClient(a, "p2", { reglages: null });
  assert.ok(g.ok);
  remettreHebergementReel();
  const refus = await genererDocumentsClient(a, "p2", { reglages: null });
  poserHebergementFictif();
  assert.ok(!refus.ok && refus.erreur === "texte_provisoire", "vrai texte a valider : rien a envoyer");
  const r = await envoyerDocumentsAJulien(svc, { affaire: a, partieId: "p2", langue: "fr", fichiers: g.fichiers.slice(0, 1), envoyePar: "admin@mapagroup.org", envoyer: async (x) => (envoyes.push(x), { ok: true }) });
  assert.ok(r.ok);
  assert.equal(envoyes[0].to, DESTINATAIRE_DOCUMENTS);
  assert.equal(lignes[0].destinataire, DESTINATAIRE_DOCUMENTS);
  assert.equal(destinataireAutorise(a.parties[1].contact.email), false);
  // Aucun de mes fichiers n'envoie un mail lui-meme ni ne choisit une adresse.
  for (const f of ECRANS) assert.ok(!/sendMail\(|nodemailer|\bto:\s*["'`]/.test(lire(f)), f);
  const vue = lire("app/admin/affaires/_components/EnvoiForm.tsx");
  assert.ok(/\{p\.destinataire\}/.test(vue));
  assert.ok(/destinataire: DESTINATAIRE_DOCUMENTS/.test(lire("app/admin/affaires/[ref]/envoi/page.tsx")));
});

// ---------------------------------------------------------------------------
// 7. Ecrans : textes, couleurs, IA, traductions
// ---------------------------------------------------------------------------

await test("aucun tiret long ou moyen, aucun code hexadecimal, aucun texte coupe dans les ecrans", () => {
  for (const f of ECRANS) {
    const src = lire(f);
    assert.ok(!/[–—]/.test(src), `tiret dans ${f}`);
    assert.ok(!/#[0-9a-fA-F]{3}\b|#[0-9a-fA-F]{6}\b/.test(src), `hexadecimal dans ${f}`);
    assert.ok(!/\btruncate\b|text-ellipsis|whitespace-nowrap/.test(src), `texte coupe dans ${f}`);
  }
  const css = lire("app/admin/affaires/_components/affaires.css");
  for (const regle of css.match(/^[^/\s@}][^{]*\{/gm) ?? []) assert.ok(regle.trim().startsWith("body[data-admin]"), regle);
});

await test("aucune IA appelee, aucun import vers une IA, composants dans app/admin seulement", () => {
  for (const f of ECRANS) assert.ok(!/@\/lib\/(claude|elena|chatbot|search\/claude)|api\.anthropic|api\.mistral|versIA\(/.test(lire(f)), f);
  assert.ok(!existsSync("components/admin/affaires"));
  for (const f of walk("app/admin/affaires/_components")) assert.ok(!/field-crypto|supabaseService|supabase-service/.test(lire(f)), `acces base dans une vue : ${f}`);
});

const messages = Object.fromEntries((["fr", "en", "de"] as const).map((l) => [l, JSON.parse(lire(`messages/${l}.json`)) as Record<string, unknown>]));
const cle = (o: unknown, k: string) => k.split(".").reduce<unknown>((x, p) => (x && typeof x === "object" ? (x as Record<string, unknown>)[p] : undefined), o);

await test("traductions : chaque t(...) des ecrans existe en fr, en et de (admin_affaires)", () => {
  const cles = new Set<string>();
  const modeles: string[] = [];
  for (const f of ECRANS.filter((x) => /\.(ts|tsx)$/.test(x))) {
    for (const m of lire(f).matchAll(/\bt\(\s*"([a-z_.0-9]+)"/g)) cles.add(m[1]);
    // Toute chaine qui a la forme d'une cle (ternaires compris) doit exister.
    for (const m of lire(f).matchAll(/"((?:liste|commun|titre|erreurs|nouvelle|fiche|partie|envoi|relance_mail|bien)\.[a-z_.0-9]+)"/g)) cles.add(m[1]);
    for (const m of lire(f).matchAll(/\bt\(\s*`([^`]+)`/g)) modeles.push(m[1]);
  }
  // Modeles : chaque variante possible.
  const variantes: Record<string, string[]> = {
    "erreurs.${r.raison}": ["interdit", "saisie", "introuvable", "journal", "echec", "sql50", "type", "prix", "bien", "date", "notaire", "cle_absente", "role", "financement", "societe", "deja_partie", "partie_introuvable", "traduction_non_validee", "champs_manquants", "destinataire_refuse", "envoi_echoue", "texte_provisoire", "reseau", "contact"],
    "erreurs.${code}": ["journal", "schema"],
    "liste.filtre.${f}": ["toutes", "en_cours", "bloquees", "signees", "abandonnees", "vente", "location_10000_plus", "location_inferieure"],
    "titre.action.${ti.type === \"vente\" ? \"vente\" : \"location\"}": ["vente", "location"],
    "fiche.avant.${c.cle}": ["identifies", "pouvoirs", "beneficiaires", "filtrage", "objet", "dossiers_valides", "alerte"],
    "fiche.avant.${c.valeur}": ["aucune", "en_cours", "voir_responsable"],
    "commun.etat.${c.etat}": ["fait", "a_faire", "sans_objet"],
    "fiche.pieces.cellule.${c}": ["recue", "manque", "selon", "sans_objet", "non_concernee"],
    "fiche.signature.${champ}": ["prix_conforme_marche", "flux_paiement_coherents"],
    "fiche.signature.vigilance_etat.${f.avantSignature.vigilance}": ["fait", "a_faire", "sans_objet"],
    "fiche.docs.note.${d.doc}": ["questionnaire", "notice", "questionnaire_societe"],
    "fiche.docs.nom.${d.doc}": ["pieces", "questionnaire", "notice", "questionnaire_societe"],
    "envoi.doc.${d.code === \"questionnaire\" && d.societe ? \"questionnaire_societe\" : d.code}": ["questionnaire", "questionnaire_societe", "notice"],
    "envoi.doc_note.${d.code}": ["questionnaire", "pieces", "notice"],
    "envoi.format.${f.format}": ["pdf_a_remplir", "word", "pdf"],
    "envoi.langues.${l.code}": ["fr", "en", "de"],
    // Documents exacts (dec. 2026) : section « Le bien » et champs manquants.
    "bien.champ.${c}": ["adresse", "date_compromis", "date_acte", "prix", "notaire"],
    "bien.etat.${e}": ["signe", "prevu"],
    "bien.precision.${e}": ["le", "au_plus_tard"],
    "bien.erreurs.${r.raison}": ["interdit", "saisie", "introuvable", "adresse_rue", "adresse_code_postal", "adresse_ville", "adresse_pays", "date", "prix", "notaire", "sql55", "cle_absente", "journal", "echec"],
  };
  for (const m of modeles) {
    const v = variantes[m];
    assert.ok(v, `modele de cle non couvert par le test : ${m}`);
    const prefixe = m.slice(0, m.indexOf("${"));
    for (const x of v) cles.add(prefixe + x);
  }
  assert.ok(cles.size > 150, `${cles.size} cles`);
  const manquantes = (["fr", "en", "de"] as const).flatMap((l) => [...cles].filter((k) => typeof cle(messages[l].admin_affaires, k) !== "string").map((k) => `${l}:${k}`));
  assert.deepEqual(manquantes, []);
});

await test("traductions : listes fermees utilisees par les ecrans presentes dans admin_listes (fr, en, de)", () => {
  const attendues = [
    ...codes(ROLES).map((c) => `roles.${c}`),
    ...codes(TYPES_PIECE).map((c) => `types_piece.${c}`),
    ...codes(STATUTS_AFFAIRE).map((c) => `statuts_affaire.${c}`),
    ...codes(TYPES_AFFAIRE).map((c) => `types_affaire.${c}`),
    ...codes(NIVEAUX_RISQUE).map((c) => `niveaux_risque.${c}`),
    ...codes(TYPES_CONTACT).map((c) => `types_contact.${c}`),
    ...codes(FINANCEMENTS).map((c) => `financements.${c}`),
  ];
  const manquantes = (["fr", "en", "de"] as const).flatMap((l) => attendues.filter((k) => typeof cle(messages[l].admin_listes, k) !== "string").map((k) => `${l}:${k}`));
  assert.deepEqual(manquantes, []);
});

await test("traductions : memes cles dans les trois langues, sans tiret long ni moyen", () => {
  const plat = (o: unknown, p = ""): string[] => (o && typeof o === "object" ? Object.entries(o as Record<string, unknown>).flatMap(([k, v]) => plat(v, p ? `${p}.${k}` : k)) : [p]);
  const fr = plat(messages.fr.admin_affaires).sort();
  assert.deepEqual(plat(messages.en.admin_affaires).sort(), fr);
  assert.deepEqual(plat(messages.de.admin_affaires).sort(), fr);
  for (const l of ["fr", "en", "de"] as const) assert.ok(!/[–—]/.test(JSON.stringify(messages[l].admin_affaires)), l);
});

console.log(`\n${ok} reussi(s), ${ko} echec(s)`);
if (ko) process.exitCode = 1;
