// Brouillons dans Outlook (C2, 27 dec. 2026). Le message complet est depose
// dans le dossier Brouillons de la boite IONOS par IMAP (port 993, chiffre).
// Outlook le synchronise ; Julien l'ouvre, relit et envoie. Cette voie
// n'envoie jamais d'e-mail.
//
// Copie des e-mails envoyes par le site dans « Elements envoyes » (copierEnvoye,
// memes secrets, autre interrupteur : OUTLOOK_COPIE_ENVOYES_ACTIF="1").
//
// Serveur seulement (secrets), apres controle de la session admin par l'action
// qui l'appelle. ETEINT par defaut : sans OUTLOOK_BROUILLONS_ACTIF="1",
// aucune connexion n'est ouverte. Le mot de passe ne sort jamais d'ici : ni
// valeur de retour, ni journal (le journal d'imapflow est coupe, une erreur
// n'est notee que par son code technique).
import MailComposer from "nodemailer/lib/mail-composer";
import { SIGNATURE } from "@/lib/email/layout";

export interface EmailPret {
  to: string;
  objet: string;
  html: string;
  text: string;
  pieces?: { filename: string; content: Buffer; contentType: string }[];
}
/** « incertain » : la reponse du serveur s'est perdue pendant le depot, le brouillon existe peut-etre. */
export type RaisonBrouillon = "eteint" | "configuration" | "destinataire" | "depot" | "incertain";
export type ResultatBrouillon = { ok: true } | { ok: false; raison: RaisonBrouillon };

/** Ce qui sert d'imapflow (le vrai client, ou un faux client dans les controles). */
export interface ClientImap {
  connect(): Promise<unknown>;
  /** specialUseSource « name » : marqueur devine par le client d'apres le nom, pas annonce par le serveur. */
  list(): Promise<{ path: string; name: string; specialUse?: string; specialUseSource?: string }[]>;
  append(path: string, content: Buffer, flags?: string[], date?: Date): Promise<unknown>;
  logout(): Promise<unknown>;
  close(): void;
}
export interface ReglagesImap {
  host: string;
  user: string;
  password: string;
}
type Env = Readonly<Record<string, string | undefined>>;

export const outlookActif = (env: Env = process.env): boolean => env.OUTLOOK_BROUILLONS_ACTIF === "1";
export const copieEnvoyesActive = (env: Env = process.env): boolean => env.OUTLOOK_COPIE_ENVOYES_ACTIF === "1";
/** Vrai client, sauf dans les controles (faux client, aucun reseau). */
export type OptionsImap = { env?: Env; creerClient?: (r: ReglagesImap) => ClientImap | Promise<ClientImap> };

function reglagesImap(env: Env): ReglagesImap | null {
  const host = env.IONOS_IMAP_HOST?.trim();
  const user = env.IONOS_IMAP_USER?.trim();
  const password = env.IONOS_IMAP_PASSWORD;
  return host && user && password ? { host, user, password } : null;
}

async function clientReel(r: ReglagesImap): Promise<ClientImap> {
  const { ImapFlow } = await import("imapflow");
  const client = new ImapFlow({
    host: r.host,
    port: 993,
    secure: true,
    auth: { user: r.user, pass: r.password },
    logger: false,
    connectionTimeout: 15_000,
    greetingTimeout: 10_000,
    socketTimeout: 30_000,
  });
  // Coupure entre deux commandes : sans cet ecouteur, elle arreterait le serveur.
  client.on("error", () => {});
  return client as unknown as ClientImap;
}

const uneLigne = (s: string) => s.replace(/[\r\n]+/g, " ").trim();
export const adresseValable = (s: string): boolean => /^[^\s@<>,;"]+@[^\s@<>,;"]+\.[^\s@<>,;"]{2,}$/.test(s) && s.length <= 200;

/** Message complet au format e-mail : en-tetes, texte, HTML, pieces jointes. */
export function construireMessage(e: EmailPret, date: Date = new Date()): Promise<Buffer> {
  return new MailComposer({
    from: { name: SIGNATURE.nom, address: SIGNATURE.email },
    to: uneLigne(e.to),
    subject: uneLigne(e.objet),
    date,
    text: e.text,
    html: e.html,
    attachments: e.pieces?.map((p) => ({ filename: p.filename, content: p.content, contentType: p.contentType })),
    // Jamais de lecture d'un fichier ou d'une adresse web depuis le contenu.
    disableFileAccess: true,
    disableUrlAccess: true,
  })
    .compile()
    .build();
}

const NOMS_BROUILLONS = ["brouillons", "drafts", "entwürfe"];
/** Dossier des brouillons : le marqueur \Drafts du serveur, sinon son nom usuel. */
export function dossierBrouillons(dossiers: readonly { path: string; name: string; specialUse?: string }[]): string | null {
  const marque = dossiers.find((d) => d.specialUse === "\\Drafts");
  if (marque) return marque.path;
  for (const n of NOMS_BROUILLONS) {
    const d = dossiers.find((x) => x.name.normalize("NFC").toLowerCase() === n);
    if (d) return d.path;
  }
  return null;
}

/** Depose le brouillon. Ne throw jamais ; n'envoie jamais rien. */
export async function deposerBrouillon(
  e: EmailPret,
  options: OptionsImap = {},
): Promise<ResultatBrouillon> {
  const env = options.env ?? process.env;
  if (!outlookActif(env)) return { ok: false, raison: "eteint" };
  const reglages = reglagesImap(env);
  if (!reglages) return { ok: false, raison: "configuration" };
  // Destinataire vide permis : Julien le choisit dans Outlook.
  if (e.to && !adresseValable(e.to)) return { ok: false, raison: "destinataire" };
  let client: ClientImap | null = null;
  let depotCommence = false;
  try {
    const message = await construireMessage(e);
    client = await (options.creerClient ?? clientReel)(reglages);
    await client.connect();
    const dossier = dossierBrouillons(await client.list());
    if (!dossier) {
      console.error("[outlook] dossier des brouillons introuvable");
      return { ok: false, raison: "depot" };
    }
    depotCommence = true;
    const depose = await client.append(dossier, message, ["\\Draft", "\\Seen"]);
    if (!depose) return { ok: false, raison: "depot" };
    return { ok: true };
  } catch (err) {
    // Code technique seulement : le message d'une erreur peut citer le compte.
    const e = err as { code?: unknown; responseStatus?: unknown; serverResponseCode?: unknown } | null;
    const code = e?.code;
    console.error("[outlook] brouillon non depose", { code: typeof code === "string" && /^[A-Za-z_]{2,40}$/.test(code) ? code : "inconnu" });
    // Refus ecrit par le serveur : rien n'est depose. Coupure pendant le depot : on ne sait pas.
    return { ok: false, raison: depotCommence && !e?.responseStatus && !e?.serverResponseCode ? "incertain" : "depot" };
  } finally {
    if (client) await client.logout().catch(() => client?.close());
  }
}

/** Dossier des e-mails envoyes : seulement celui que le serveur annonce avec le marqueur \Sent, jamais un nom ecrit ou devine. */
export const dossierEnvoyes = (dossiers: readonly { path: string; specialUse?: string; specialUseSource?: string }[]): string | null =>
  dossiers.find((d) => d.specialUse === "\\Sent" && d.specialUseSource !== "name")?.path ?? null;

const DELAI_COPIE_MS = 10_000;
/**
 * Range dans « Elements envoyes » la copie d'un e-mail que le site vient
 * d'envoyer. null : interrupteur eteint. false : la copie n'a pas pu etre
 * faite ; l'e-mail, lui, est deja parti. Ne throw jamais, 10 secondes au plus.
 */
export async function copierEnvoye(message: () => Promise<Buffer>, date: Date, options: OptionsImap & { delaiMs?: number } = {}): Promise<boolean | null> {
  const env = options.env ?? process.env;
  if (!copieEnvoyesActive(env)) return null;
  const reglages = reglagesImap(env);
  if (!reglages) {
    console.error("[outlook] copie impossible : configuration incomplete");
    return false;
  }
  let client: ClientImap | null = null;
  let minuterie: ReturnType<typeof setTimeout> | undefined;
  const copier = async (): Promise<boolean> => {
    const contenu = await message();
    client = await (options.creerClient ?? clientReel)(reglages);
    await client.connect();
    const dossier = dossierEnvoyes(await client.list());
    if (!dossier) {
      console.error("[outlook] dossier des e-mails envoyes introuvable");
      return false;
    }
    return !!(await client.append(dossier, contenu, ["\\Seen"], date));
  };
  try {
    return await Promise.race([copier(), new Promise<boolean>((_, refuser) => { minuterie = setTimeout(() => refuser({ code: "DELAI" }), options.delaiMs ?? DELAI_COPIE_MS); })]);
  } catch (err) {
    const code = (err as { code?: unknown } | null)?.code;
    console.error("[outlook] copie non faite", { code: typeof code === "string" && /^[A-Za-z_]{2,40}$/.test(code) ? code : "inconnu" });
    return false;
  } finally {
    clearTimeout(minuterie);
    // Fermeture sans attendre : l'e-mail est parti, rien ne doit retarder la suite.
    (client as ClientImap | null)?.close();
  }
}
