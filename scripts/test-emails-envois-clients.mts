// E-mails clients utilisables (24 dec. 2026) : regle legale des envois,
// marquage « client » trace, versions Personnel et General (repli),
// textes de Joyeux Noel, test toujours possible, liste des destinataires.
// Sans reseau, sans base (fausse base en memoire), donnees fictives.
// Lancement : node --import tsx scripts/test-emails-envois-clients.mts
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import type { SupabaseClient } from "@supabase/supabase-js";
import { peutRecevoir, type FaitsEnvoi } from "../lib/email/regles-envoi";
import { marquerClientMapa, marquerConnu } from "../lib/email/marquages";
import { marquable, marquerClients, testFictif, texteDuModele, validerTexte } from "../lib/email/campagnes";
import { correspond, filtrer, lignesDestinataires } from "../lib/email/destinataires-vue";
import { modele, modifieAvantRemplacement, texteValide, versionDuContact } from "../lib/email/modeles-clients";
import { composerEmail, remplirChampsLibres, type DonneesContact } from "../lib/email/publipostage";
import type { LigneListe } from "../lib/crm/liste-filtres";
import type { Destinataire } from "../lib/email/campagnes";

let ok = 0;
let ko = 0;
const test = async (nom: string, fn: () => void | Promise<void>) => {
  try {
    await fn();
    ok++;
    console.log(`OK   ${nom}`);
  } catch (e) {
    ko++;
    console.log(`FAIL ${nom}\n     ${e instanceof Error ? e.message : String(e)}`);
  }
};
const lire = (f: string) => readFileSync(f, "utf8");
const MAINTENANT = new Date("2026-12-24T15:00:00Z");

// ---------------------------------------------------------------------------
// Fausse base : lecture filtree (eq, in), ecritures notees dans l'ordre.
// ---------------------------------------------------------------------------
type Ligne = Record<string, unknown>;
function fausseBase(tables: Record<string, Ligne[]>, opts: { journalKo?: boolean; colonnesAbsentes?: string[] } = {}) {
  const log: { table: string; type: string; valeur: unknown; filtres: string[] }[] = [];
  const from = (table: string) => {
    let rows = [...(tables[table] ?? [])];
    let op: { type: string; valeur: unknown } | null = null;
    let cols = "";
    const filtres: string[] = [];
    const absente = () => (opts.colonnesAbsentes ?? []).some((c) => cols.split(",").includes(c) || (op && typeof op.valeur === "object" && op.valeur && c in (op.valeur as Ligne)));
    const res = async (un: boolean) => {
      if (absente()) return { data: null, error: { code: "42703" } };
      if (op) {
        if (table === "journal_acces_conformite" && opts.journalKo) return { data: null, error: { code: "42501" } };
        log.push({ table, ...op, filtres });
        return { data: op.type === "update" ? rows.map((r) => ({ id: r.id })) : null, error: null };
      }
      return { data: un ? (rows[0] ?? null) : rows, error: null };
    };
    const api: Record<string, unknown> = {
      select: (c?: string) => ((cols = c ?? cols), api),
      order: () => api,
      limit: () => api,
      range: () => api,
      or: () => api,
      eq: (c: string, v: unknown) => {
        filtres.push(`${c}=${String(v)}`);
        rows = rows.filter((r) => r[c] === v);
        return api;
      },
      in: (c: string, vs: unknown[]) => {
        filtres.push(`${c} in ${vs.join(",")}`);
        rows = rows.filter((r) => vs.includes(r[c]));
        return api;
      },
      insert: (v: unknown) => ((op = { type: "insert", valeur: v }), api),
      update: (v: unknown) => ((op = { type: "update", valeur: v }), api),
      upsert: (v: unknown) => ((op = { type: "upsert", valeur: v }), api),
      delete: () => ((op = { type: "delete", valeur: null }), api),
      maybeSingle: () => res(true),
      single: () => res(true),
      then: (a: (x: unknown) => unknown, b?: (e: unknown) => unknown) => res(false).then(a, b),
    };
    return api;
  };
  return { svc: { from } as unknown as SupabaseClient, log, ecritures: () => log.filter((x) => x.table !== "journal_acces_conformite") };
}

// ---------------------------------------------------------------------------
// 1. Regle legale des envois (inchangee) : accord, ou client ; refus bloquant
// ---------------------------------------------------------------------------
const faits = (x: Partial<FaitsEnvoi> = {}): FaitsEnvoi => ({ email: true, consentement: null, client: false, deDemande: true, suiviDemandeEnvoye: false, dernierContactLe: "2026-11-01T10:00:00Z", anonymise: false, ...x });

await test("regle legale : sans accord et pas client, ecarte ; client ou accord, envoye ; tous les modeles de prospection", () => {
  for (const m of ["fin-annee", "voeux", "printemps", "selection", "avis-google"]) {
    assert.deepEqual(peutRecevoir(m, faits(), MAINTENANT), { ok: false, raison: "sans_accord" }, m);
    assert.deepEqual(peutRecevoir(m, faits({ client: true }), MAINTENANT), { ok: true }, m);
    assert.deepEqual(peutRecevoir(m, faits({ consentement: true }), MAINTENANT), { ok: true }, m);
  }
});

await test("regle legale : un refus reste toujours bloquant, meme client, meme avec un accord plus ancien", () => {
  for (const m of ["fin-annee", "voeux", "selection", "suivi-demande"]) {
    assert.deepEqual(peutRecevoir(m, faits({ consentement: false, client: true }), MAINTENANT), { ok: false, raison: "refus" }, m);
  }
});

await test("regle legale : le texte de regles-envoi.ts n'a pas change (accord ou client, refus d'abord)", () => {
  const src = lire("lib/email/regles-envoi.ts");
  assert.ok(src.includes('if (f.consentement === false) return { ok: false, raison: "refus" };'));
  assert.ok(src.includes('if (f.consentement !== true && !f.client) return { ok: false, raison: "sans_accord" };'));
  assert.ok(src.indexOf('raison: "refus"') < src.indexOf('raison: "sans_accord"'));
});

await test("« connu personnellement » ne donne aucun droit d'envoi : il ne touche que la version", () => {
  const src = lire("lib/email/regles-envoi.ts");
  assert.ok(!/connu/.test(src), "les regles d'envoi ignorent ce reglage");
  assert.equal(versionDuContact(true, null), "personnel");
  assert.equal(versionDuContact(false, null), "general");
  assert.equal(versionDuContact(true, "general"), "general");
  assert.equal(versionDuContact(false, "personnel"), "personnel");
});

await test("client = affaire conclue OU marque a la main ; aucun autre chemin", () => {
  const src = lire("lib/crm/liste-enrichie.ts");
  assert.ok(src.includes("const client = !!pc?.affaire || clientMapa;"));
  assert.ok(src.includes("clientMapa: x.client_mapa === true"));
});

// ---------------------------------------------------------------------------
// 2. Marquage client : trace datee au journal, avant l'ecriture
// ---------------------------------------------------------------------------
const C1 = { id: "c0000000-0000-4000-8000-000000000001", reference: "C-2026-0001" };

await test("marquage client : journal (qui, contact, oui) AVANT la fiche ; date et auteur sur la fiche", async () => {
  const b = fausseBase({ crm_contacts: [{ id: C1.id }] });
  assert.deepEqual(await marquerClientMapa(b.svc, "exemple1@domaine-test.lu", C1, true, MAINTENANT, "envoi:x"), { ok: true });
  assert.deepEqual(b.log.map((x) => x.table), ["journal_acces_conformite", "crm_contacts"]);
  const j = b.log[0].valeur as Ligne;
  assert.equal(j.qui, "exemple1@domaine-test.lu");
  assert.equal(j.objet, "contact");
  assert.equal(j.action, "modification");
  assert.equal(j.cible_reference, "C-2026-0001");
  assert.equal(j.detail, "client_mapa:oui:envoi:x");
  assert.deepEqual(b.log[1].valeur, { client_mapa: true, client_mapa_le: MAINTENANT.toISOString(), client_mapa_par: "exemple1@domaine-test.lu" });
});

await test("marquage client : retrait trace aussi ; journal indisponible, rien n'est ecrit", async () => {
  const b = fausseBase({ crm_contacts: [{ id: C1.id }] });
  assert.deepEqual(await marquerClientMapa(b.svc, "a", C1, false, MAINTENANT, "fiche"), { ok: true });
  assert.equal((b.log[0].valeur as Ligne).detail, "client_mapa:non:fiche");
  assert.deepEqual(b.log[1].valeur, { client_mapa: false, client_mapa_le: null, client_mapa_par: null });
  const k = fausseBase({ crm_contacts: [{ id: C1.id }] }, { journalKo: true });
  assert.deepEqual(await marquerClientMapa(k.svc, "a", C1, true, MAINTENANT), { ok: false, erreur: "journal" });
  assert.equal(k.ecritures().length, 0);
});

await test("marquage client : SQL 61 absent, erreur claire « sql61 »", async () => {
  const b = fausseBase({ crm_contacts: [{ id: C1.id }] }, { colonnesAbsentes: ["client_mapa"] });
  assert.deepEqual(await marquerClientMapa(b.svc, "a", C1, true, MAINTENANT), { ok: false, erreur: "sql61" });
});

await test("« Je le connais personnellement » : journal avant, oui et non", async () => {
  const b = fausseBase({ crm_contacts: [{ id: C1.id }] });
  assert.deepEqual(await marquerConnu(b.svc, "a", C1, true), { ok: true });
  assert.equal((b.log[0].valeur as Ligne).detail, "connu_personnellement:oui");
  assert.deepEqual(b.log[1].valeur, { connu_personnellement: true });
});

const ENVOI = "e0000000-0000-4000-8000-000000000001";
const envoiLigne = (statut = "brouillon") => ({ id: ENVOI, modele: "fin-annee", statut, origine: "fete", fete_cle: "fin-annee-2026", bien_ids: [], cree_le: "2026-12-15T08:00:00Z", test_le: null });
const dest = (cid: string, etat: string, raison: string | null) => ({ id: `d-${cid}`, envoi_id: ENVOI, contact_id: cid, langue: "fr", etat, raison, envoye_le: null, choix: null, echec_code: null, version: null });
const C2 = "c0000000-0000-4000-8000-000000000002";
const C3 = "c0000000-0000-4000-8000-000000000003";

await test("marquer comme clients : un refus n'est jamais selectionnable, rien n'est ecrit", async () => {
  const b = fausseBase({ email_envois: [envoiLigne()], email_envoi_destinataires: [dest(C1.id, "ecarte", "sans_accord"), dest(C2, "ecarte", "refus")] });
  assert.deepEqual(await marquerClients(b.svc, "a", ENVOI, [C1.id, C2], MAINTENANT), { ok: false, erreur: "pas_selectionnable" });
  assert.equal(b.log.length, 0);
});

await test("marquer comme clients : seulement les ecartes « pas d'accord et pas client » de CET envoi", async () => {
  const b = fausseBase({ email_envois: [envoiLigne()], email_envoi_destinataires: [dest(C1.id, "a_envoyer", null), dest(C2, "ecarte", "plus_de_3_ans")] });
  for (const ids of [[C1.id], [C2], [C3]]) assert.deepEqual(await marquerClients(b.svc, "a", ENVOI, ids, MAINTENANT), { ok: false, erreur: "pas_selectionnable" }, ids.join());
  assert.equal(b.log.length, 0);
});

await test("marquer comme clients : saisie fausse ou envoi termine, refus avant toute ecriture", async () => {
  const b = fausseBase({ email_envois: [envoiLigne("termine")], email_envoi_destinataires: [dest(C1.id, "ecarte", "sans_accord")] });
  assert.deepEqual(await marquerClients(b.svc, "a", ENVOI, [C1.id], MAINTENANT), { ok: false, erreur: "statut" });
  for (const x of [[], ["pas-un-id"], "x", null, new Array(501).fill(C1.id)]) assert.deepEqual(await marquerClients(b.svc, "a", ENVOI, x, MAINTENANT), { ok: false, erreur: "saisie" });
  assert.equal(b.log.length, 0);
});

await test("marquer comme clients : refus et anonymise reverifies sur la fiche AVANT le premier marquage, puis regles revues", () => {
  const src = lire("lib/email/campagnes.ts");
  const corps = src.slice(src.indexOf("export async function marquerClients"), src.indexOf("export async function choisirVersion"));
  const verif = corps.indexOf('l!.accord === "non" || l!.anonymise');
  const premier = corps.indexOf("marquerClientMapa(");
  assert.ok(verif > 0 && premier > verif, "verification avant toute ecriture");
  assert.ok(corps.indexOf("peutRecevoir(") > premier, "regles d'envoi revues apres le marquage");
  assert.ok(corps.includes('.eq("etat", "ecarte")'), "seul un ecarte change d'etat");
  assert.equal(marquable({ etat: "ecarte", raison: "sans_accord" }), true);
  assert.equal(marquable({ etat: "ecarte", raison: "refus" }), false);
  assert.equal(marquable({ etat: "a_envoyer", raison: null }), false);
});

await test("envoi un par un : les regles sont revues au moment d'envoyer (un refus arrive entre-temps l'emporte)", () => {
  const src = lire("lib/email/campagnes.ts");
  // G24 : l'essai qui envoie vraiment (plus d'acquereur : ecarte) est dans test-audit-5-campagnes.mts.
  const envoi = src.slice(src.indexOf("export async function envoyerSuivant"), src.indexOf("export async function trancher"));
  const regles = envoi.indexOf("const v = peutRecevoir(envoi.modele, faitsEnvoi(l, secteur ? e.lignes : undefined), maintenant);");
  const refus = envoi.indexOf("await aRefuse(svc, l.email!, empreinteEmail)");
  assert.ok(regles > 0 && refus > regles && envoi.indexOf("await sendMail(") > refus, "regles, puis refus, puis envoi");
  assert.ok(!/acquereursSecteur: \d/.test(src), "nombre d'acquereurs jamais ecrit en dur");
  assert.ok(src.includes("listUnsubscribe: liens.non"), "lien de refus dans chaque e-mail");
});

// ---------------------------------------------------------------------------
// 3. Versions Personnel et General
// ---------------------------------------------------------------------------
await test("Joyeux Noel : textes de Julien en fr, en, de ; luxembourgeois inchange ; Personnel vide en lb", () => {
  const g = (l: "fr" | "en" | "de" | "lb") => texteValide("fin-annee", l)!;
  const p = (l: "fr" | "en" | "de" | "lb") => texteValide("fin-annee", l, "personnel");
  assert.equal(g("fr").objet, "Belles fêtes de fin d'année");
  assert.equal(g("en").objet, "Season's greetings");
  assert.equal(g("de").objet, "Frohe Festtage");
  assert.equal(p("fr")!.objet, "Joyeux Noël, [prénom] !");
  assert.equal(p("en")!.objet, "Merry Christmas, [prénom]!");
  assert.equal(p("de")!.objet, "Frohe Weihnachten, [prénom]!");
  assert.ok(p("fr")!.paragraphes[1].includes("Vous accompagner dans votre projet à [commune du bien] a été un vrai plaisir"));
  assert.ok(g("de").paragraphes[3].includes("ob Verkauf, Kauf oder Miete in Luxemburg"));
  assert.equal(g("lb").objet, "Schéi Chrëschtdeeg a schéi Feierdeeg!");
  assert.equal(g("lb").paragraphes.length, 3);
  assert.equal(p("lb"), null);
  assert.deepEqual(modele("fin-annee")!.remplace_le!.langues, ["fr", "en", "de"]);
});

await test("ancien texte Joyeux Noel modifie en base avant le remplacement : ignore en fr, en, de ; garde en lb", () => {
  assert.equal(modifieAvantRemplacement("fin-annee", "fr", "2026-12-20T10:00:00Z"), true);
  assert.equal(modifieAvantRemplacement("fin-annee", "de", "2026-12-24T08:00:00Z"), true);
  assert.equal(modifieAvantRemplacement("fin-annee", "fr", "2026-12-24T16:00:00Z"), false, "modifie apres : garde");
  assert.equal(modifieAvantRemplacement("fin-annee", "lb", "2026-12-20T10:00:00Z"), false, "luxembourgeois : version modifiee gardee");
  assert.equal(modifieAvantRemplacement("voeux", "fr", "2026-12-20T10:00:00Z"), false);
});

const textesBase = (lignes: Ligne[], perso: Ligne[] = []) => fausseBase({ email_modeles_textes: lignes, email_modeles_textes_personnel: perso });
const ligneTexte = (langue: string, objet: string, modifie_le = "2026-12-20T10:00:00Z") => ({ modele: "fin-annee", langue, objet, paragraphes: ["Texte modifie exemple."], modifie_le });

await test("choix du texte : Personnel demande et rempli, Personnel ; vide, repli sur General ; lb modifie garde", async () => {
  const b = textesBase([ligneTexte("lb", "Objet lb modifie"), ligneTexte("fr", "Ancien objet fr")]);
  const fr = await texteDuModele(b.svc, "fin-annee", "fr", "personnel");
  assert.deepEqual([fr!.version, fr!.repli, fr!.texte.objet], ["personnel", false, "Joyeux Noël, [prénom] !"]);
  const lb = await texteDuModele(b.svc, "fin-annee", "lb", "personnel");
  assert.deepEqual([lb!.version, lb!.repli, lb!.texte.objet, lb!.modifie], ["general", true, "Objet lb modifie", true]);
  const frG = await texteDuModele(b.svc, "fin-annee", "fr", "general");
  assert.deepEqual([frG!.texte.objet, frG!.modifie], ["Belles fêtes de fin d'année", false], "ancien fr ignore");
});

await test("choix du texte : Personnel ecrit dans l'admin l'emporte ; autre modele sans Personnel, General", async () => {
  const b = textesBase([], [{ modele: "fin-annee", langue: "lb", objet: "Perso lb exemple", paragraphes: ["Moien [prénom],", "Text."], modifie_le: "2026-12-24T16:00:00Z" }]);
  const lb = await texteDuModele(b.svc, "fin-annee", "lb", "personnel");
  assert.deepEqual([lb!.version, lb!.repli, lb!.texte.objet], ["personnel", false, "Perso lb exemple"]);
  const v = await texteDuModele(textesBase([]).svc, "voeux", "fr", "personnel");
  assert.deepEqual([v!.version, v!.repli], ["general", true]);
});

await test("champs libres permis dans tout texte ; passage inconnu toujours refuse", () => {
  const v = texteValide("voeux", "fr")!;
  assert.equal(validerTexte("voeux", "fr", { objet: "Bonne année, [prénom] !", paragraphes: [...v.paragraphes, "À bientôt à [commune du bien]."] }).ok, true);
  assert.deepEqual(validerTexte("voeux", "fr", { objet: "x", paragraphes: ["[MOT_DE_PASSE]"] }), { ok: false, erreur: "champ_inconnu" });
});

// ---------------------------------------------------------------------------
// 4. Remplissage : prenom, commune du bien (jamais de trou)
// ---------------------------------------------------------------------------
const donnees = (x: Partial<DonneesContact> = {}): DonneesContact => ({
  civilite: "madame", nom: "Exemple 1", prenom: "Client", saluerPrenom: false, typeContact: "personne", langue: "fr",
  recherche: { type: null, commune: null }, vend: { type: null, commune: null }, demande: null,
  affaire: { type: "vente", role: "acquereur", typeBien: "maison", commune: "Steinfort" }, communeAdresse: null, ...x,
});
const LIENS = { oui: "https://exemple.test/oui", non: "https://exemple.test/non" };

await test("Personnel fr : « Joyeux Noël, Client ! », « Bonjour Client, », « projet à Steinfort a été »", () => {
  const r = composerEmail("fin-annee", "fr", texteValide("fin-annee", "fr", "personnel")!, donnees(), LIENS);
  assert.ok(r.ok);
  if (!r.ok) return;
  assert.equal(r.email.objet, "Joyeux Noël, Client !");
  assert.ok(r.email.text.startsWith("Bonjour Client,\n\n"));
  assert.ok(r.email.text.includes("votre projet à Steinfort a été un vrai plaisir"));
  assert.equal(r.email.text.split("Bonjour").length - 1, 1, "une seule salutation");
  assert.ok(!/\[|\]/.test(r.email.objet + r.email.text.replace(/https?:\S+/g, "")));
  assert.ok(r.email.html.includes(LIENS.non), "lien de refus present");
});

await test("sans commune : la phrase s'ecrit sans « à [commune du bien] » (fr, en, de)", () => {
  const d = donnees({ affaire: null });
  const attendu = { fr: "votre projet a été un vrai plaisir", en: "on your project was a real pleasure", de: "bei Ihrem Projekt zu begleiten" } as const;
  for (const l of ["fr", "en", "de"] as const) {
    const r = composerEmail("fin-annee", l, texteValide("fin-annee", l, "personnel")!, { ...d, langue: l }, LIENS);
    assert.ok(r.ok, l);
    if (r.ok) assert.ok(r.email.text.includes(attendu[l]), `${l} : ${r.email.text.slice(0, 400)}`);
  }
});

await test("sans prenom (ou societe) : objet sans virgule orpheline, salutation automatique", () => {
  for (const d of [donnees({ prenom: null }), donnees({ typeContact: "societe", civilite: null })]) {
    const r = composerEmail("fin-annee", "fr", texteValide("fin-annee", "fr", "personnel")!, d, LIENS);
    assert.ok(r.ok);
    if (!r.ok) continue;
    assert.equal(r.email.objet, "Joyeux Noël !");
    assert.ok(!r.email.text.includes("Bonjour ,") && !r.email.text.includes("Bonjour [prénom]"));
  }
  const en = composerEmail("fin-annee", "en", texteValide("fin-annee", "en", "personnel")!, donnees({ prenom: null, langue: "en" }), LIENS);
  assert.ok(en.ok && en.email.objet === "Merry Christmas!");
});

await test("General fr : « Bonjour Client, » et objet « Belles fêtes de fin d'année » ; Luxembourg-Ville nommee par langue", () => {
  const r = composerEmail("fin-annee", "fr", texteValide("fin-annee", "fr")!, donnees(), LIENS);
  assert.ok(r.ok && r.email.text.startsWith("Bonjour Client,\n\n") && r.email.objet === "Belles fêtes de fin d'année");
  assert.equal(remplirChampsLibres("projet à [commune du bien] a", "fr", donnees({ affaire: { type: "vente", role: "vendeur", typeBien: null, commune: "Luxembourg" } })), "projet à Luxembourg-Ville a");
  assert.equal(remplirChampsLibres("Merry Christmas, [prénom]!", "en", donnees({ prenom: "  " })), "Merry Christmas!");
});

// ---------------------------------------------------------------------------
// 5. Test toujours possible
// ---------------------------------------------------------------------------
await test("« M'envoyer un test » : bouton jamais grise faute de destinataire ; contact fictif sinon", async () => {
  const src = lire("app/admin/emails/_components/EnvoiPilote.tsx");
  assert.ok(src.includes("disabled={enCours || boucle} onClick"), "pas de condition sur le nombre de destinataires");
  assert.ok(!src.includes("disabled={enCours || boucle || aEnvoyer === 0}"));
  const c = lire("lib/email/campagnes.ts");
  assert.ok(c.includes("?? (await testFictif(svc, envoi.modele"), "repli sur le contact fictif");
  const t = await testFictif(textesBase([]).svc, "fin-annee", LIENS);
  assert.ok(t && t.email.text.includes("Client") && t.email.objet === "Belles fêtes de fin d'année");
  assert.ok(t && t.email.html.includes(LIENS.non));
});

// ---------------------------------------------------------------------------
// 6. Liste des destinataires : vrais noms, filtres, recherche
// ---------------------------------------------------------------------------
const ligne = (id: string, x: Partial<LigneListe> = {}): LigneListe => ({
  id, reference: `C-2026-000${id.slice(-1)}`, nom: `Exemple ${id.slice(-1)}`, prenom: "Client", type_contact: "personne", langue: "fr", roles: [], projet: null, projet_deduit: false,
  telephone: "+352 000 000 001", email: `exemple${id.slice(-1)}@domaine-test.lu`, recherche: { types: ["maison"], communes: ["Steinfort"], chambres_min: null, budget_min: null, budget_max: null },
  vend: { types: [], commune: null, prix: null }, demande: null, nb_demandes: 0, etape: "nouveau" as LigneListe["etape"], accord: "a_demander", kyc: "sans_objet",
  compatibles: [], prochaine_action: null, prochaine_action_le: null, retard: false, client: false, anonymise: false, a_anonymiser: false, de_demande: true, suivi_envoye: false,
  dernier_contact_le: null, cree_le: "2024-03-01T10:00:00Z", saluer_prenom: false, empreinte_telephone: null, ...x,
});
const D = (cid: string, etat: Destinataire["etat"], raison: string | null, version: Destinataire["version"] = null): Destinataire => ({ id: `d-${cid}`, contact_id: cid, langue: "fr", etat, raison, envoye_le: null, choix: null, echec_code: null, version });

await test("liste : vrais nom, prenom et e-mail ; refus jamais marquable ; version qui partira ; premier contact", () => {
  const e = {
    lignes: [ligne(C1.id, { connu_perso: true }), ligne(C2, { accord: "non" }), ligne(C3)],
    contacts: new Map([[C1.id, { source: "recommandation" } as never]]),
    demandes: new Map([[C1.id, [{ id: "x2", le: "2025-02-01T10:00:00Z", origine: "athome.lu", type: null, categorie: null, etape: null, ville: "Steinfort", produit: "Maison exemple", bien_id: null }, { id: "x1", le: "2023-05-01T10:00:00Z", origine: "Site", type: null, categorie: null, etape: null, ville: null, produit: "Appartement exemple", bien_id: null }]]]),
    biensInfos: new Map(),
  };
  const l = lignesDestinataires(e, [D(C1.id, "ecarte", "sans_accord"), D(C2, "ecarte", "refus"), D(C3, "a_envoyer", null, "personnel")], new Set(["fr"]));
  assert.equal(l[0].nom, "Client Exemple 1");
  assert.equal(l[0].email, "exemple1@domaine-test.lu");
  assert.deepEqual([l[0].marquable, l[1].marquable, l[2].marquable], [true, false, false]);
  assert.equal(l[1].refus, true);
  assert.deepEqual([l[0].version, l[2].version], ["personnel", "personnel"]);
  assert.deepEqual([l[0].origine, l[0].bien, l[0].premier_contact_le, l[0].source], ["Site", "Appartement exemple", "2023-05-01T10:00:00Z", "recommandation"]);
  const sansPerso = lignesDestinataires(e, [D(C1.id, "a_envoyer", null)], new Set());
  assert.deepEqual([sansPerso[0].version, sansPerso[0].repli], ["general", true]);
});

await test("liste : recherche (nom, prenom, e-mail, reference, sans accents) et filtres", () => {
  const x = { nom: "Client Exemple 1", email: "exemple1@domaine-test.lu", reference: "C-2026-0001" };
  for (const q of ["client", "EXEMPLE 1", "exemple1@domaine", "c-2026-0001", "clïent"]) assert.ok(correspond(x, q), q);
  assert.ok(!correspond(x, "Exemple 9") && !correspond(x, "autre"));
  // Chaque mot dans un meme champ : « 2 » de la reference ne compte pas pour le nom.
  const y = { nom: "Client Exemple 1", email: "exemple1@domaine-test.lu", reference: "C-2026-0001" };
  assert.ok(!correspond(y, "Exemple 2"), "le 2 de 2026 ne fait pas trouver Exemple 1");
  assert.ok(correspond(y, "exemple client") && correspond(y, "ÉXEMPLE 1") && correspond(y, "exemple1@"));
  const r = { etat: "ecarte" as const, raison: "refus", refus: true };
  assert.deepEqual([filtrer(r, "refus"), filtrer(r, "pas_client"), filtrer(r, "ecartes"), filtrer(r, "a_envoyer")], [true, false, true, false]);
  assert.ok(filtrer({ etat: "ecarte", raison: "sans_accord", refus: false }, "pas_client"));
});

await test("ecran : case a cocher seulement pour un marquable ; confirmation avec le rappel ; textes en fr, en, de", () => {
  const src = lire("app/admin/emails/_components/ListeDestinataires.tsx");
  assert.ok(src.includes("peutMarquer && l.marquable ?"));
  assert.ok(src.includes('t("marquer_confirmer_texte"'));
  const fr = JSON.parse(lire("messages/fr.json")).admin_emails;
  assert.ok(fr.marquer_confirmer_texte.startsWith("À utiliser seulement pour une vente, un achat ou une location réellement conclus avec MAPA Property."));
  assert.ok(fr.marquer_clients.startsWith("Marquer comme clients (transaction conclue avec MAPA Property)"));
  for (const l of ["en", "de"]) {
    const m = JSON.parse(lire(`messages/${l}.json`)).admin_emails;
    for (const k of ["marquer_confirmer_texte", "marquer_clients", "client_mapa", "connu_perso", "etat_sql61"]) assert.ok(typeof m[k] === "string" && m[k].length > 3, `${l} ${k}`);
  }
});

await test("gardes : chaque action verifie l'administrateur en premier", () => {
  for (const [f, noms] of [["app/admin/emails/actions.ts", ["marquerClientsAction", "choisirVersionAction", "enregistrerTexteAction", "testAction"]], ["app/admin/contacts/actions.ts", ["clientMapaAction", "connuPersoAction"]]] as const) {
    const src = lire(f);
    for (const n of noms) {
      const corps = src.slice(src.indexOf(`export async function ${n}`));
      const g = corps.indexOf("const admin = await requireAdmin();");
      assert.ok(g > 0 && g < corps.indexOf("supabaseService()"), `${n}`);
    }
  }
});

console.log(`\n${ok} OK, ${ko} echec(s)`);
process.exit(ko ? 1 : 0);
