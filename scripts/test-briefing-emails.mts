// Quatre e-mails modeles des cartes du Briefing (janv. 2027) : textes exacts
// de Julien, vouvoiement, versions, refus, lien vers l'ecran deja rempli.
// Vraies fonctions et vraie page, fausse base, aucun reseau, donnees inventees.
// Lancement : pnpm test:briefing-emails
import { strict as assert } from "node:assert";
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { as, session } from "./test-helpers/fake-next";
import { installFakeSupabase } from "./test-helpers/fake-supabase";
import { installerPanneLecture } from "./test-helpers/panne-lecture";
import { compteur } from "./test-helpers/compteur";

process.env.FIELD_ENCRYPTION_KEY ??= randomBytes(32).toString("base64");
const { test, fin } = compteur();
const root = join(import.meta.dirname, "..");
const lire = (p: string) => readFileSync(join(root, p), "utf8");
const messages = JSON.parse(lire("messages/fr.json"));
const db = installFakeSupabase({});
const panne = installerPanneLecture();
db.rpc.security_journal_add = () => undefined;
const M = await import("../lib/email/modeles-clients");
const { modelePourOutlook, lireSaisie } = await import("../lib/email/modele-outlook");
const { DOCUMENTS_CLIENT, DOCUMENTS_LB, nomDocument } = await import("../lib/email/documents-client");
const R = await import("../lib/admin2027/reponses");
const { empreinteEmail } = await import("../lib/conformite/chiffrement");
const { supabaseService } = await import("../lib/supabase-service");
const { copierModeleAction } = await import("../app/admin/emails/outlook-actions");
const { chargerBriefing } = await import("../lib/admin2027/charger-briefing");
const { Briefing } = await import("../components/admin/a27/Briefing");
const { NextIntlClientProvider } = createRequire(import.meta.url)("next-intl") as typeof import("next-intl");

const NOUVEAUX = ["relance-vendeur", "demande-offmarket", "piece-manquante", "demande-en-attente"] as const;
const NOW = new Date("2027-01-05T08:00:00.000Z");
const J = 86_400_000;
const ilYa = (ms: number) => new Date(NOW.getTime() - ms).toISOString();
const ID = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const sb = () => supabaseService();
const vider = () => {
  for (const k of Object.keys(db.tables)) delete db.tables[k];
  db.missing.clear();
  panne.tables.clear();
  session.cookies.clear();
  as("admin");
};
const lead = (x = {}) => ({ id: ID(5), type: "contact", first_name: "Client", last_name: "Exemple 5", email: "exemple5@domaine-test.lu", phone: null, lang: "fr", workflow_status: null, created_at: ilYa(3 * 3_600_000), ...x });
const fiche = (n: number, x = {}) => ({ id: ID(100 + n), reference: `C-2027-000${n}`, type_contact: "personne_physique", nom: `Exemple ${n}`, prenom: "Client", email: `exemple${n}@domaine-test.lu`, empreinte_email: empreinteEmail(`exemple${n}@domaine-test.lu`), langue: "fr", fusionne_dans: null, connu_personnellement: false, consentement_offres: null, ...x });
const estimation = (x = {}) => ({ id: ID(2), status: "avis_sent", locale: "fr", consent: true, contact_name: "Client Exemple 2", contact_email: "exemple2@domaine-test.lu", contact_phone: null, created_at: ilYa(20 * J), inputs: { type: "maison", commune: "Mamer", delaiVente: "3_mois" }, ...x });

// Textes de la mission du 2 janvier 2027, mot pour mot ; [votre bien] vaut « votre maison à Mamer » dans l'exemple.
const ATTENDU: Record<(typeof NOUVEAUX)[number], { objet: string; general: string; personnel: string }> = {
  "relance-vendeur": {
    objet: "Votre avis de valeur, Mamer",
    general: "Bonjour Client, Je reviens vers vous au sujet de l'avis de valeur de votre maison à Mamer que je vous ai envoyé. Avez-vous pu le parcourir ? Si des questions se posent, sur le prix, sur le bon moment pour vendre ou sur la façon de présenter votre bien, je vous réponds volontiers, par téléphone, en visioconférence ou chez vous. Dites-moi simplement le moment qui vous convient.",
    personnel: "Bonjour Client, J'espère que vous allez bien. Je me permets de revenir vers vous au sujet de l'avis de valeur de votre maison à Mamer. Je serais heureux d'en parler avec vous, même quelques minutes, pour répondre à vos questions et voir ensemble ce qui est le mieux pour vous. Rien ne presse : dites-moi simplement quand cela vous arrange.",
  },
  "demande-offmarket": {
    objet: "Votre recherche de biens confidentiels",
    general: "Bonjour Client, Merci pour votre demande concernant nos biens confidentiels. Pour vous présenter ceux qui correspondent vraiment à votre projet, je vous propose un court échange d'une dizaine de minutes : vos critères, votre calendrier et le financement envisagé. Comme pour chacun de nos acquéreurs, les dossiers complets sont ensuite communiqués après la signature d'un accord de confidentialité et la vérification de votre capacité financière. Quel moment vous conviendrait le mieux ?",
    personnel: "Bonjour Client, Merci pour votre confiance. J'ai bien noté votre intérêt pour nos biens confidentiels. Je vous propose que l'on en parle de vive voix, une dizaine de minutes, pour que je vous présente uniquement ce qui correspond à ce que vous cherchez. Les dossiers complets suivent après la signature d'un accord de confidentialité. Quand puis-je vous appeler ?",
  },
  "piece-manquante": {
    objet: "Un document pour votre signature",
    general: "Bonjour Client, Pour préparer votre signature, il me manque un document : justificatif de domicile. Nos obligations légales de vérification, dans le cadre de la lutte contre le blanchiment, nous imposent de le contrôler avant toute signature. Je vous indique par retour le moyen sécurisé pour me le transmettre : merci de ne pas envoyer de pièce d'identité par simple e-mail.",
    personnel: "Bonjour Client, Tout avance bien pour votre signature. Il me manque seulement un document : justificatif de domicile. C'est une vérification que la loi nous impose avant chaque signature. Je vous envoie le moyen sécurisé pour me le transmettre : merci de ne pas l'envoyer par simple e-mail.",
  },
  "demande-en-attente": {
    objet: "Votre demande est bien reçue",
    general: "Bonjour Client, Merci pour votre message. Je l'ai bien reçu et je reviens vers vous aujourd'hui avec une réponse complète. Si c'est plus simple pour vous, vous pouvez aussi me joindre par téléphone.",
    personnel: "Bonjour Client, Merci pour votre message, je l'ai bien reçu. Je vous réponds en détail dans la journée. Si c'est urgent, appelez-moi sans hésiter.",
  },
};
const SAISIE = lireSaisie({ email: "exemple1@domaine-test.lu", prenom: "Client", nom: "Exemple 1", type: "maison", commune: "Mamer" })!;
const DISPONIBLE = M.TEXTES_EMAIL.disponibilite;

await test("textes exacts de Julien, deux versions, objet compris ; signature et deux choix comme les autres modeles", () => {
  for (const id of NOUVEAUX) for (const v of M.VERSIONS_EMAIL) {
    const r = modelePourOutlook(id, "fr", M.texteValide(id, "fr", v)!, SAISIE, [], "justificatif de domicile");
    assert.ok(r.ok, `${id} ${v}`);
    assert.equal(r.email.objet, ATTENDU[id].objet, id);
    // La phrase de disponibilite est ajoutee par le site dans chaque e-mail : retiree pour comparer.
    const paragraphes = r.email.text.split("\n\n").filter((p) => !p.startsWith(DISPONIBLE.fr.slice(0, 30)));
    const attendu = ATTENDU[id][v];
    let suite = "";
    for (const p of paragraphes) if (suite.length < attendu.length) suite = suite ? `${suite} ${p}` : p;
    assert.equal(suite, attendu, `${id} ${v}`);
    assert.ok(r.email.text.includes("Julien Brebion") && r.email.html.includes("background:#FFFFFF;color:#000000"), id);
  }
});
await test("quatre langues, deux versions : complets, aucun crochet, aucun tiret long ou moyen, vouvoiement", () => {
  // Tutoiement ou forme familiere, mot entier, dans chaque langue qui distingue les deux.
  const TU: Record<string, RegExp> = { fr: /(?<![\p{L}])(tu|te|toi|ton|ta|tes)(?![\p{L}])|(?<![\p{L}])t'/iu, de: /(?<![\p{L}])(du|dir|dich|dein\p{L}*)(?![\p{L}])/iu, lb: /(?<![\p{L}])(du|dech|däi\p{L}*|deng\p{L}*)(?![\p{L}])/iu, en: /$^/ };
  for (const id of NOUVEAUX) for (const l of M.LANGUES_EMAIL) for (const v of M.VERSIONS_EMAIL) {
    const texte = M.texteValide(id, l, v);
    assert.ok(texte && texte.paragraphes.length === M.texteValide(id, "fr", v)!.paragraphes.length, `${id} ${l} ${v}`);
    const brut = [texte.objet, ...texte.paragraphes].join(" ");
    assert.doesNotMatch(brut, /[\u2013\u2014]/, `${id} ${l}`);
    // Hors champs : « [commune du bien] » est un nom de champ, pas un mot allemand.
    assert.doesNotMatch(brut.replace(/\[[^\]]+\]/g, ""), TU[l], `${id} ${l} ${v}`);
    const r = modelePourOutlook(id, l, texte, SAISIE, [], "document exemple");
    assert.ok(r.ok && !/\[[^\]]+\]/.test(r.email.text + r.email.objet), `${id} ${l} ${v}`);
  }
});
await test("piece manquante : jamais demandee par simple e-mail, dans aucune langue ; sans document, rien n'est prepare", () => {
  const interdit = { fr: /merci de ne pas .*envoyer.* par simple e-mail/, en: /please do not send .* by ordinary e-mail/, de: /Bitte senden Sie (?:kein|es nicht) .*per einfacher E-Mail|Bitte senden Sie es nicht per einfacher E-Mail/, lb: /schéckt .*(?:kee|net).*per einfacher E-Mail/ };
  for (const l of M.LANGUES_EMAIL) for (const v of M.VERSIONS_EMAIL) assert.match(M.texteValide("piece-manquante", l, v)!.paragraphes.join(" "), interdit[l], `${l} ${v}`);
  assert.deepEqual(modelePourOutlook("piece-manquante", "fr", M.texteValide("piece-manquante", "fr")!, SAISIE, []), { ok: false, raison: "document_manquant" });
});
await test("nom du document : connu dans les quatre langues pour chaque piece", async () => {
  for (const p of DOCUMENTS_CLIENT) {
    assert.ok(DOCUMENTS_LB[p], p);
    for (const l of M.LANGUES_EMAIL) assert.ok((await nomDocument(p, l))?.trim(), `${p} ${l}`);
  }
  assert.equal(await nomDocument("justificatif_domicile", "fr"), "justificatif de domicile");
  for (const faux of ["notice_donnees_remise", "inconnu", null]) assert.equal(await nomDocument(faux, "fr"), null);
});
await test("relecture : chaque texte luxembourgeois nouveau est dans le fichier pour Julien", () => {
  const doc = lire("docs/nuit-2027-01-02/relecture-luxembourgeois.md");
  for (const id of NOUVEAUX) for (const v of M.VERSIONS_EMAIL) for (const t of [M.texteValide(id, "lb", v)!].flatMap((x) => [x.objet, ...x.paragraphes])) assert.ok(doc.includes(t), `${id} ${v} : ${t}`);
  for (const t of Object.values(DOCUMENTS_LB)) assert.ok(doc.includes(t!), t);
});
await test("version : personnelle si Julien connait la personne, generique si sa fiche dit le contraire, les deux sans fiche ou sans le champ", async () => {
  const versions = async () => (await R.reponsePour(sb(), "demande-en-attente", { source: "lead", id: ID(5) })).vues.map((v) => v.version);
  const cas: [string, () => void, string[]][] = [
    ["connue", () => (db.tables.crm_contacts = [fiche(5, { connu_personnellement: true })]), ["personnel"]],
    ["pas connue", () => (db.tables.crm_contacts = [fiche(5)]), ["general"]],
    ["aucune fiche", () => undefined, ["general", "personnel"]],
  ];
  for (const [nom, poser, attendu] of cas) {
    vider();
    db.tables.leads = [lead()];
    poser();
    assert.deepEqual(await versions(), attendu, nom);
  }
});
await test("refus, accord, adresse et panne : aucun message prepare, et la carte dit pourquoi", async () => {
  const cas: [string, () => void, string][] = [
    ["refus sur la fiche", () => (db.tables.crm_contacts = [fiche(2, { consentement_offres: false })]), "refus"],
    ["desinscription", () => (db.tables.email_preferences = [{ email: "exemple2@domaine-test.lu", unsubscribed_all: true, topics: [] }]), "refus"],
    ["accord refuse", () => (db.tables.estimation_requests = [estimation({ consent: false })]), "accord"],
    ["sans adresse", () => (db.tables.estimation_requests = [estimation({ contact_email: null })]), "email"],
    ["preferences en panne", () => panne.tables.add("email_preferences"), "illisible"],
  ];
  for (const [nom, poser, manque] of cas) {
    vider();
    db.tables.estimation_requests = [estimation()];
    poser();
    const r = await R.reponsePour(sb(), "relance-vendeur", { source: "estimation", id: ID(2) });
    assert.deepEqual([r.vues, r.manque], [[], manque], nom);
  }
});
await test("cartes : « Prêt pour toi » rempli, lien vers l'ecran deja rempli, jamais un nom ni une adresse dans le lien", async () => {
  vider();
  db.tables.leads = [lead()];
  db.tables.estimation_requests = [estimation()];
  db.tables.estimation_envois = [{ id: 1, estimation_id: ID(2), genre: "avis", etat: "envoye", le: ilYa(8 * J) }];
  db.tables.offmarket_requests = [{ id: ID(7), prenom: "Client", nom: "Exemple 7", email: "exemple7@domaine-test.lu", telephone: null, ville_quartier: "Mamer", status: "pending", workflow_status: null, created_at: ilYa(J), properties_offmarket: null }];
  const d = await chargerBriefing({ sb: sb(), session: sb(), email: "admin@mapagroup.org", prenom: "Julien", maintenant: NOW });
  assert.equal(d.cartes.length, 3);
  for (const c of d.cartes) {
    assert.ok(c.genre !== "avis" && c.reponse?.vues.length === 2, c.cle);
    for (const v of c.reponse.vues) {
      assert.match(v.href, /^\/admin\/emails\/modeles\/[a-z-]+\/fr\?pour=(lead|estimation|offmarket)%3A[0-9a-f-]+&version=(general|personnel)#modele-outlook$/);
      assert.match(v.hrefModifier, /#modele-message$/);
      assert.match(v.texte, /^Bonjour/);
    }
    const html = renderToStaticMarkup(createElement(NextIntlClientProvider, { locale: "fr", messages, timeZone: "Europe/Luxembourg", children: createElement(Briefing, { donnees: { ...d, cartes: [c] } }) } as never));
    for (const k of ["pret", "ouvrir_envoyer", "modifier", "ouvrir_fiche", "version_generique", "version_personnelle"]) assert.ok(html.includes(messages.admin_2027[k]), `${c.cle} ${k}`);
  }
});
await test("ecran de preparation : refuse sans session ; rempli avec la personne ; un refus vide l'ecran", async () => {
  vider();
  db.tables.leads = [lead()];
  const Page = (await import("../app/admin/emails/modeles/[id]/[langue]/page")).default;
  const ouvrir = (q: Record<string, string>) => Page({ params: Promise.resolve({ id: "demande-en-attente", langue: "fr" }), searchParams: Promise.resolve(q) });
  const rendu = async (q: Record<string, string>) => {
    // La page rend son aide puis l'ecran prepare : seul l'ecran est controle ici.
    const page = ((await ouvrir(q)) as { props: { children: { type: (p: unknown) => Promise<never>; props: object }[] } }).props.children.at(-1)!;
    return renderToStaticMarkup(createElement(NextIntlClientProvider, { locale: "fr", messages, timeZone: "Europe/Luxembourg", children: await page.type(page.props) } as never));
  };
  const q = { pour: `lead:${ID(5)}`, version: "personnel" };
  for (const qui of ["anonymous", "no_second_factor", "stranger"] as const) {
    as(qui);
    await assert.rejects(ouvrir(q), /REDIRECT/, qui);
  }
  as("admin");
  const html = await rendu(q);
  assert.match(html, /value="exemple5@domaine-test\.lu"/);
  assert.match(html, /Je vous réponds en détail dans la journée/);
  db.tables.crm_contacts = [fiche(5, { consentement_offres: false })];
  const refuse = await rendu(q);
  assert.doesNotMatch(refuse, /exemple5@/);
  assert.ok(refuse.includes("Rien n&#x27;est préparé") || refuse.includes("Rien n'est préparé"));
  for (const faux of ["lead", "lead:", "autre:1", "lead:../x", "lead:a b", 3, null]) assert.equal(R.lirePour(faux), null, String(faux));
});
await test("message retouche : il remplace le corps pour cette personne ; salutation, signature et controle du refus restent", async () => {
  vider();
  const saisie = { email: "exemple5@domaine-test.lu", prenom: "Client", objet: "Objet retouché", message: "Premier paragraphe d'essai.\n\nSecond paragraphe d'essai." };
  const r = await copierModeleAction("demande-en-attente", "fr", "general", saisie);
  assert.ok(r.ok, JSON.stringify(r));
  assert.equal(r.objet, "Objet retouché");
  assert.ok(r.text.startsWith("Bonjour Client,\n\nPremier paragraphe d'essai.") && r.text.includes("Second paragraphe d'essai.") && r.text.includes("Julien Brebion"));
  assert.ok(!r.text.includes("réponse complète"));
  db.tables.crm_contacts = [fiche(5, { consentement_offres: false })];
  assert.deepEqual(await copierModeleAction("demande-en-attente", "fr", "general", saisie), { ok: false, erreur: "refus" });
});
await test("rien ne part tout seul : aucun envoi dans la preparation, aucune adresse exterieure appelee", () => {
  for (const f of ["lib/admin2027/reponses.ts", "app/admin/emails/outlook-actions.ts", "app/admin/emails/_components/ModeleOutlook.tsx", "app/admin/emails/modeles/[id]/[langue]/page.tsx"]) assert.doesNotMatch(lire(f), /sendMail|createTransport|lancerEnvoi|envoyerSuivant|\bfetch\(/, f);
  assert.equal(db.externalCalls.length, 0);
});

await fin();
