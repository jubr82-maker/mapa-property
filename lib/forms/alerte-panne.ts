// Panne de reglage qui touche les formulaires publics (audit du 28 dec. 2026,
// A3, F3, F17) : e-mail a l'agence, une fois par jour et par panne, sans aucune
// donnee de client. Ne throw jamais et ne retient pas la reponse au visiteur
// plus de DELAI_MS. Site en ligne seulement. Serveur seulement.
import { INTERNAL_NOTIFICATION_RECIPIENTS, sendMail } from "@/lib/email/smtp";
import { hitLimit } from "@/lib/rate-limit";
import { safeError } from "@/lib/security/safe-log";

const DELAI_MS = 8_000;
const JOUR_MS = 24 * 60 * 60_000;

const PANNES = {
  cle_chiffrement: {
    objet: "les demandes des clients ne sont plus chiffrées",
    texte: "La variable FIELD_ENCRYPTION_KEY est absente ou invalide sur le site en ligne. Les demandes continuent d'arriver, mais elles sont enregistrées en clair. Remettez la clé dans Vercel (la même qu'avant, sinon les anciennes demandes deviennent illisibles), puis demandez à Claude Code la reprise du chiffrement.",
  },
  antirobots_refus: {
    objet: "les formulaires du site refusent tout le monde",
    texte: "La variable TURNSTILE_SECRET_KEY est absente sur le site en ligne. Les formulaires ne peuvent plus vérifier les visiteurs et refusent toutes les demandes : les visiteurs lisent un message d'erreur. Remettez la clé dans Vercel.",
  },
  antirobots_absent: {
    objet: "le contrôle anti-robots est éteint",
    texte: "Une des deux clés anti-robots (NEXT_PUBLIC_TURNSTILE_SITE_KEY et TURNSTILE_SECRET_KEY) est absente sur le site en ligne. Les demandes d'estimation et la connexion à l'admin continuent sans ce contrôle. Remettez les deux clés dans Vercel.",
  },
  colonne: {
    objet: "une colonne manque dans la base des demandes",
    texte: "Une demande a été enregistrée, mais la base n'a pas toutes les colonnes attendues. Les informations sont gardées dans le message de la demande. Un fichier SQL reste sans doute à exécuter dans Supabase.",
  },
} as const;

export async function signalerPanneFormulaire(panne: keyof typeof PANNES, detail?: string): Promise<void> {
  console.error("[formulaires] panne de reglage", { panne, detail });
  if (process.env.VERCEL_ENV !== "production") return;
  let minuterie: ReturnType<typeof setTimeout> | undefined;
  const envoyer = async () => {
    if (!(await hitLimit(`${panne}|${detail ?? ""}`, { windowMs: JOUR_MS, max: 1, namespace: "alerte-formulaires" })).ok) return;
    const { objet, texte } = PANNES[panne];
    await sendMail({
      to: INTERNAL_NOTIFICATION_RECIPIENTS,
      subject: `Alerte MAPA Property : ${objet}`,
      text: [texte, ...(detail ? ["", `Détail : ${detail}`] : []), "", "Cette alerte part une fois par jour au plus."].join("\n"),
      kind: "security_alert",
    });
  };
  try {
    await Promise.race([envoyer(), new Promise((f) => (minuterie = setTimeout(f, DELAI_MS)))]);
  } catch (err) {
    console.error("[formulaires] alerte impossible", safeError(err));
  } finally {
    clearTimeout(minuterie);
  }
}
