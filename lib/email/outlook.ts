// Brouillons dans Outlook (C2, 27 dec. 2026). Le message complet est depose
// dans le dossier Brouillons de la boite IONOS par IMAP (port 993, chiffre).
// Outlook le synchronise ; Julien l'ouvre, relit et envoie. Cette voie
// n'envoie jamais d'e-mail.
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
  list(): Promise<{ path: string; name: string; specialUse?: string }[]>;
  append(path: string, content: Buffer, flags?: string[]): Promise<unknown>;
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

function reglagesImap(env: Env): ReglagesImap | null {
  const host = env.IONOS_IMAP_HOST?.trim();
  const user = env.IONOS_IMAP_USER?.trim();
  const password = env.IONOS_IMAP_PASSWORD;
  return host && user && password ? { host, user, password } : null;
}

async function clientReel(r: ReglagesImap): Promise<ClientImap> {
  const { ImapFlow } = await import("imapflow");
  return new ImapFlow({
    host: r.host,
    port: 993,
    secure: true,
    auth: { user: r.user, pass: r.password },
    logger: false,
    connectionTimeout: 15_000,
    greetingTimeout: 10_000,
    socketTimeout: 30_000,
  }) as unknown as ClientImap;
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
  options: { env?: Env; creerClient?: (r: ReglagesImap) => ClientImap | Promise<ClientImap> } = {},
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
