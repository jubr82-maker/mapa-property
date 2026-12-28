// Contact complet (dec. 2026) : « Creer le pack » d'un contact, en un
// bouton, des la creation du contact (avant meme les controles : on
// l'envoie pour recuperer les pieces).
//   - contenu choisi automatiquement (pack-choix.ts) a partir des modeles
//     01, 02 et 03 et des generateurs existants (PDF a remplir et Word) ;
//   - e-mail dans la langue du contact, prepare avec les pieces jointes et
//     envoye UNIQUEMENT a J.Brebion@mapagroup.org (meme barriere que
//     l'envoi des documents d'une affaire : jamais au client) ;
//   - pack envoye inscrit dans l'historique du contact (chiffre) et au
//     journal des acces (reference seulement).
// Serveur seulement, apres la garde administrateur.
import type { SupabaseClient } from "@supabase/supabase-js";
import { sceller } from "@/lib/conformite/chiffrement";
import { rendreDocx } from "@/lib/conformite/documents/docx";
import { chargerReglagesTraduction, dateCourte, langueAutorisee, TEXTES, type FichierGenere, type LangueDoc } from "@/lib/conformite/documents/generer";
import { noticeDonnees } from "@/lib/conformite/documents/notice";
import { listePieces } from "@/lib/conformite/documents/pieces";
import { rendrePdf } from "@/lib/conformite/documents/pdf";
import { questionnairePersonne, questionnaireSociete, type Prerempli } from "@/lib/conformite/documents/questionnaires";
import { journaliser } from "@/lib/conformite/journal";
import { DESTINATAIRE_DOCUMENTS, destinataireAutorise } from "@/lib/conformite/mail";
import { lireContactOuPanne, type ContactLu } from "@/lib/crm/contacts";
import { sqlAbsent } from "@/lib/crm/contacts-outils";
import { choisirPack, type ContenuPack } from "@/lib/crm/pack-choix";
import { lignesBienSansAffaire, lireSaisieBienPack, type LignesBien, type SaisieBienPack } from "@/lib/crm/pack-bien";
import { luxembourgIsoDate } from "@/lib/datetime";
import { siDefinitif } from "@/lib/documents/texte-provisoire";
import { nomPays } from "@/lib/geo/pays";
import { sendMail, type SendMailArgs, type SendMailResult } from "@/lib/email/smtp";
import { emailClient } from "@/lib/email/layout";

/** `texte` : texte a valider trouve dans un document du pack (audit A44). */
export type Resultat<T> = { ok: true; valeur: T } | { ok: false; erreur: string; texte?: string };

const NOM_ROLE_FICHIER: Record<string, string> = { acquereur: "Acquereur", vendeur: "Vendeur", bailleur: "Bailleur", locataire: "Locataire" };

/** Noms de fichier : la reference du contact, jamais son nom. */
export function nomsFichiersPack(reference: string) {
  return {
    questionnairePdf: `${TEXTES.fr.fichiers.questionnaire}-${reference}.pdf`,
    questionnaireDocx: `${TEXTES.fr.fichiers.questionnaire}-${reference}.docx`,
    pieces: (role: string) => `${TEXTES.fr.fichiers.pieces}-${NOM_ROLE_FICHIER[role] ?? "Client"}.pdf`,
    notice: `${TEXTES.fr.fichiers.notice}.pdf`,
  };
}

function prerempli(c: ContactLu, contenu: ContenuPack, langue: LangueDoc, bien: LignesBien | null): Prerempli {
  const f = c.fiche;
  const prenoms = (f.prenoms ?? []).join(" ") || c.prenom;
  return {
    langue,
    referenceAffaire: c.reference,
    role: contenu.roles[0] ?? null,
    identite: {
      nom: f.nom_naissance ?? c.nom,
      prenom: prenoms,
      dateNaissance: dateCourte(f.date_naissance ?? null),
      lieuNaissance: [f.ville_naissance, f.pays_naissance ? nomPays(f.pays_naissance, langue) : null].filter(Boolean).join(", ") || null,
      nationalite: (f.nationalites ?? []).map((n) => nomPays(n, langue)).join(", ") || null,
      adresse: c.adresse,
      telephone: c.telephone,
      email: c.email,
    },
    // Pack sans affaire (15 dec. 2026) : lignes du bien saisies dans la
    // fenetre, sinon « a preciser ». Contact partie a une affaire : inchange.
    bien: bien ?? {},
  };
}

/** Fichiers du pack (PDF a remplir, Word, listes des pieces, notice). */
export async function genererPack(c: ContactLu, langue: LangueDoc, maintenant = new Date(), bien: LignesBien | null = null): Promise<Resultat<{ contenu: ContenuPack; fichiers: FichierGenere[] }>> {
  const contenu = choisirPack({ type_contact: c.type_contact, roles: c.roles, avecPret: c.fiche.origine_fonds === "pret_bancaire" ? true : null });
  if (!contenu) return { ok: false, erreur: "role_manquant" };
  const t = TEXTES[langue];
  const noms = nomsFichiersPack(c.reference);
  const pre = prerempli(c, contenu, langue, bien);
  const q =
    contenu.questionnaire === "02_societe"
      ? questionnaireSociete(t, { ...pre, identite: {}, societe: { denomination: c.nom, siege: c.adresse, telephone: c.telephone, email: c.email } })
      : questionnairePersonne(t, pre);
  const fichiers: FichierGenere[] = [
    { nom: noms.questionnairePdf, type: "application/pdf", contenu: await rendrePdf(q, { date: maintenant }) },
    { nom: noms.questionnaireDocx, type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", contenu: new Uint8Array(await rendreDocx(q)) },
  ];
  for (const s of contenu.situations) {
    fichiers.push({ nom: noms.pieces(s.role), type: "application/pdf", contenu: await rendrePdf(listePieces(t, { ...s, langue, referenceAffaire: c.reference }), { date: maintenant }) });
  }
  const nomClient = [c.prenom, c.nom].filter((x) => x && x.trim()).join(" ") || null;
  fichiers.push({ nom: noms.notice, type: "application/pdf", contenu: await rendrePdf(noticeDonnees(t, { langue, nomClient, dateRemise: dateCourte(maintenant) ?? "" }), { date: maintenant }) });
  return { ok: true, valeur: { contenu, fichiers } };
}

// ---------------------------------------------------------------------------
// E-mail (dans la langue du contact), envoye a Julien seulement
// ---------------------------------------------------------------------------

const MAIL: Record<LangueDoc, { objet: string; corps: (fichiers: string[]) => string[] }> = {
  fr: {
    objet: "Vos documents à compléter",
    corps: (f) => [
      "Merci pour votre confiance.",
      "",
      "Au Luxembourg, la loi contre le blanchiment d'argent oblige tous les agents immobiliers à vérifier l'identité de leurs clients et, selon l'opération, l'origine des fonds. C'est une obligation légale qui s'applique à tous, elle ne traduit aucune méfiance à votre égard.",
      "",
      "Vous trouverez en pièces jointes :",
      ...f.map((x, i) => `${i + 1}. ${x}`),
      "",
      "Vous pouvez remplir le questionnaire au choix en PDF, directement sur ordinateur ou sur téléphone, ou en Word, puis nous le renvoyer signé avec les pièces demandées.",
      "",
      "Vos informations restent strictement confidentielles. Elles ne servent qu'à votre dossier et ne sont transmises qu'aux personnes et autorités prévues par la loi. Nous les conservons cinq ans après la fin de l'opération, comme la loi l'impose, puis elles sont supprimées.",
      "",
      "Si une question n'est pas claire, n'hésitez pas à m'appeler.",
    ],
  },
  en: {
    objet: "Your documents to complete",
    corps: (f) => [
      "Thank you for your trust.",
      "",
      "In Luxembourg, the anti-money laundering law requires every real estate agent to check the identity of its clients and, depending on the transaction, the origin of the funds. This legal obligation applies to everyone and does not reflect any distrust towards you.",
      "",
      "Please find attached:",
      ...f.map((x, i) => `${i + 1}. ${x}`),
      "",
      "You can fill in the questionnaire either as a PDF, directly on a computer or a phone, or in Word, then send it back to us signed, together with the requested documents.",
      "",
      "Your information remains strictly confidential. It is used only for your file and is shared only with the persons and authorities provided for by law. We keep it for five years after the end of the transaction, as the law requires, and then delete it.",
      "",
      "If anything is unclear, please feel free to call me.",
    ],
  },
  de: {
    objet: "Ihre auszufüllenden Unterlagen",
    corps: (f) => [
      "vielen Dank für Ihr Vertrauen.",
      "",
      "In Luxemburg verpflichtet das Gesetz zur Bekämpfung der Geldwäsche alle Immobilienmakler, die Identität ihrer Kunden und, je nach Geschäft, die Herkunft der Mittel zu prüfen. Diese gesetzliche Pflicht gilt für alle und ist kein Ausdruck von Misstrauen Ihnen gegenüber.",
      "",
      "Im Anhang finden Sie:",
      ...f.map((x, i) => `${i + 1}. ${x}`),
      "",
      "Sie können den Fragebogen als PDF direkt am Computer oder Telefon oder in Word ausfüllen und uns unterschrieben mit den angeforderten Unterlagen zurücksenden.",
      "",
      "Ihre Angaben bleiben streng vertraulich. Sie dienen nur Ihrer Akte und werden nur an die gesetzlich vorgesehenen Personen und Behörden weitergegeben. Wir bewahren sie fünf Jahre nach Abschluss des Geschäfts auf, wie es das Gesetz verlangt, und löschen sie danach.",
      "",
      "Wenn etwas unklar ist, rufen Sie mich gerne an.",
    ],
  },
};

/** Objet du message : la reference du contact, jamais son nom. */
export function objetPack(langue: LangueDoc, reference: string): string {
  return `${MAIL[langue].objet} (${reference})`;
}

/** E-mail complet (texte et HTML) par le modele unique des e-mails clients
 *  (etape 11) : « Bonjour, », formule de fin et signature de Julien. */
export function mailPack(langue: LangueDoc, fichiers: string[]): { text: string; html: string } {
  return emailClient({ lang: langue, corps: MAIL[langue].corps(fichiers).join("\n") });
}

export function corpsPack(langue: LangueDoc, fichiers: string[]): string {
  return mailPack(langue, fichiers).text;
}

/** Contact partie a au moins une affaire (crm_parties) ; null : lecture en panne (I176). Table absente : aucune affaire. */
export async function aUneAffaire(svc: SupabaseClient, contactId: string): Promise<boolean | null> {
  const { data, error } = await svc.from("crm_parties").select("id").eq("contact_id", contactId).limit(1);
  if (error) return sqlAbsent(error) ? false : null;
  return ((data as unknown[] | null) ?? []).length > 0;
}

export type { SaisieBienPack };

export type ResultatPack = { documents: string[]; langueMail: LangueDoc; langueDocuments: LangueDoc; contenu: ContenuPack };

/**
 * Cree le pack et l'envoie a Julien, qui le transfere lui-meme au client.
 * `envoyer` : pour les tests (remplace l'envoi reel).
 */
export async function creerEtEnvoyerPack(
  svc: SupabaseClient,
  qui: string,
  ref: string,
  opts: { envoyer?: (a: SendMailArgs) => Promise<SendMailResult>; maintenant?: Date; to?: string; bien?: unknown } = {},
): Promise<Resultat<ResultatPack>> {
  const to = opts.to ?? DESTINATAIRE_DOCUMENTS;
  if (!destinataireAutorise(to)) return { ok: false, erreur: "destinataire_refuse" };
  // Champs du bien saisis dans la fenetre (pack sans affaire) : controles serveur.
  const saisie = lireSaisieBienPack(opts.bien);
  if (!saisie.ok) return { ok: false, erreur: saisie.raison };
  const lu = await lireContactOuPanne(svc, ref);
  if (!lu.ok) return { ok: false, erreur: lu.erreur };
  const c = lu.valeur.contact;
  if (c.illisibles.length) return { ok: false, erreur: "illisible" };
  const affaire = await aUneAffaire(svc, c.id);
  if (affaire === null) return { ok: false, erreur: "lecture" };
  const langueMail: LangueDoc = c.langue === "en" || c.langue === "de" ? c.langue : "fr";
  // Documents : la langue du contact si sa traduction est validee, sinon le francais.
  const langueDocuments: LangueDoc = langueAutorisee(langueMail, await chargerReglagesTraduction(svc)) ? langueMail : "fr";
  const bien = affaire ? null : lignesBienSansAffaire(TEXTES[langueDocuments].operation, saisie.valeur, langueDocuments, luxembourgIsoDate(opts.maintenant ?? new Date()));
  // Audit A44 : un document du pack contient un texte a valider, rien ne part.
  const cree = await siDefinitif(() => genererPack(c, langueDocuments, opts.maintenant, bien));
  if (!cree.ok) return cree;
  const g = cree.valeur;
  if (!g.ok) return g;
  const noms = g.valeur.fichiers.map((f) => f.nom);
  const args: SendMailArgs = {
    to: DESTINATAIRE_DOCUMENTS,
    subject: objetPack(langueMail, c.reference),
    ...mailPack(langueMail, noms),
    kind: "documents_client",
    locale: langueMail,
    attachments: g.valeur.fichiers.map((f) => ({ filename: f.nom, content: Buffer.from(f.contenu), contentType: f.type })),
  };
  if (!destinataireAutorise(args.to)) return { ok: false, erreur: "destinataire_refuse" };
  // Journal juste avant l'envoi : un document refuse plus haut n'est jamais note comme envoye. Sans journal, rien ne part.
  if (!(await journaliser(svc, { qui, objet: "envoi_documents", action: "envoi", cible_id: c.id, cible_reference: c.reference, detail: "pack_contact" }))) return { ok: false, erreur: "journal" };
  const r = await (opts.envoyer ?? sendMail)(args);
  if (!r.ok) return { ok: false, erreur: "envoi_echoue" };
  const le = (opts.maintenant ?? new Date()).toISOString();
  try {
    const ligne = sceller("crm_historique", { contact_id: c.id, type_echange: "documents_envoyes", texte: noms.join("\n"), par: qui, le });
    const { error } = await svc.from("crm_historique").insert(ligne);
    // Journal : code d'erreur et libelle neutre seulement (15 dec. 2026).
    if (error) console.error("[crm/pack] historique non ecrit", { code: String(error.code ?? "inconnu") });
    else await svc.from("crm_contacts").update({ dernier_echange_le: le }).eq("id", c.id);
  } catch {
    console.error("[crm/pack] historique non ecrit", { code: "cle_absente" });
  }
  return { ok: true, valeur: { documents: noms, langueMail, langueDocuments, contenu: g.valeur.contenu } };
}
