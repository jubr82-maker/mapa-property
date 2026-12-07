// Sujets des preferences e-mail, lisibles par le navigateur (etape 1, dec.
// 2026) : separes de preferences.ts, qui utilise la cle de service et ne doit
// jamais etre importe par un composant navigateur.

/** Sujets proposes ; par defaut tout est coche. */
export const EMAIL_TOPICS = ["biens", "offmarket", "journal", "marche"] as const;
export type EmailTopic = (typeof EMAIL_TOPICS)[number];
export type PreferenceView = { emailMasked: string; topics: EmailTopic[]; unsubscribedAll: boolean; unsubscribedAt: string | null };
