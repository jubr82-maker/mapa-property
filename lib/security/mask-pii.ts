// Masquage des donnees personnelles (etape 0, dec. 2026). Applique AVANT
// tout envoi a Claude (Elena, recherche intelligente), avant tout
// enregistrement d'une question (journal d'Elena, questions sans bonne
// reponse) et dans les historiques techniques (console).
//
// Remplacements : [email], [téléphone], [adresse], [iban], [nom].
// Les montants (« 750 000 € ») et les surfaces (« 120 m2 ») ne sont pas
// des numeros de telephone : ils restent lisibles, la recherche en a besoin.
// Fonction pure, testee dans les 3 langues (scripts/test-etape0-elena.mts).
import { remplacerSixChiffres, remplacerTelephones } from "@/lib/ia/telephones";

export const MASK = {
  email: "[email]",
  phone: "[téléphone]",
  address: "[adresse]",
  iban: "[iban]",
  name: "[nom]",
} as const;

const EMAIL_RE = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;

// IBAN : 2 lettres, 2 chiffres, puis 10 a 30 caracteres (groupes de 4
// separes ou non par des espaces). LU28 0019 4006 4475 0000.
const IBAN_RE = /\b[A-Z]{2}\d{2}(?:[ ]?[A-Z0-9]{4}){2,7}(?:[ ]?[A-Z0-9]{1,4})?\b/gi;

// Numero de compte annonce (« numéro de compte 123456789 », « account
// number », « Kontonummer ») et toute suite de 12 chiffres ou plus.
const ACCOUNT_RE = /\b(num[eé]ro de compte|n[°o] de compte|compte bancaire|account (?:number|no\.?)|bank account|kontonummer|konto(?:nr\.?)?)\s*:?\s*[A-Z0-9][A-Z0-9 .-]{5,}/gi;
// (pas apres « + » ni « 00 » : c'est alors un numero de telephone)
const LONG_DIGITS_RE = /(?<![+\d])\b(?!00)\d(?:[ .-]?\d){11,}\b/g;

// Telephone : 8 a 15 chiffres, indicatif (+352, 0033, 00 352) facultatif.
// Un nombre suivi d'une devise ou d'une unite n'est pas un telephone.
const PHONE_RE = /(?:\+|\b00)?\d(?:[\s./-]?\(?\d\)?){7,14}(?![\s]*(?:€|eur\b|euros?\b|chf\b|\$|£|m2|m²|ha\b|k€|%))/gi;

// Adresse postale : numero puis type de voie (FR, EN, DE), ou voie puis
// numero (allemand : « Hauptstraße 12 »), avec code postal facultatif.
const STREET_FR_EN = "rue|route|avenue|av\\.|boulevard|bd|chemin|place|all[ée]e|impasse|quai|cit[ée]|square|street|st\\.|road|rd\\.|lane|drive";
const ADDRESS_FR_EN_RE = new RegExp(
  `\\b\\d{1,4}\\s?(?:bis|ter|[a-z])?,?\\s+(?:${STREET_FR_EN})\\b[^,.;\\n]{0,60}(?:,?\\s*(?:L-?)?\\d{4,5}\\s+[A-ZÀ-Ü][\\p{L}-]+(?:[ -][A-ZÀ-Ü][\\p{L}-]+)*)?`,
  "giu",
);
const ADDRESS_DE_RE = /\b[A-ZÄÖÜ][\p{L}-]*(?:stra(?:ss|ß)e|str\.|weg|platz|gasse|allee|ring|damm)\s+\d{1,4}\s?[a-z]?\b(?:,?\s*(?:L-?)?\d{4,5}\s+[A-ZÄÖÜ][\p{L}-]+)?/gu;
// Anglais : « 221B Baker Street », « 10 Downing Road ».
const ADDRESS_EN_RE = /\b\d{1,4}[A-Za-z]?\s+(?:[A-Z][\p{L}'-]+\s+){1,3}(?:Street|St\.|Road|Rd\.|Avenue|Lane|Drive|Way|Close|Court)\b/gu;
// Code postal luxembourgeois seul : « L-3450 Dudelange ».
const POSTCODE_RE = /\bL-\d{4}\s+[A-ZÀ-Ü][\p{L}-]+/gu;

// Nom donne en se presentant : jusqu'a 3 mots apres la formule.
const NAME_INTRO =
  "je m'appelle|je m’appelle|mon nom est|mon nom c'est|moi c'est|mon prénom est|mon prenom est|je suis monsieur|je suis madame|ich heiße|ich heisse|mein name ist|mein vorname ist|ich bin herr|ich bin frau|my name is|my name's|i am called|i'm called|this is mr\\.?|this is mrs\\.?|this is ms\\.?";
const NAME_RE = new RegExp(`\\b(${NAME_INTRO})\\s+((?:[\\p{L}'’-]+)(?:\\s+(?!et\\b|and\\b|und\\b|je\\b|i\\b|ich\\b)[\\p{Lu}][\\p{L}'’-]+){0,2})`, "giu");

// Fixe luxembourgeois a 6 chiffres groupes (« 51 23 45 », « 26.12.34 ») :
// jamais un montant (un montant groupe par milliers a des groupes de 3).
const SHORT_PHONE_RE = /(?<![\d.,])\b\d{2}[ .]\d{2}[ .]\d{2}(?:[ .]\d{1,2})?\b(?![ .]?\d)(?![\s]*(?:€|eur\b|euros?\b|m2|m²|%))/gi;
// Presentation sans formule fixe : « I'm Anna Smith », « ich bin Peter
// Muster », « je suis Marie Dupont » : seulement un ou deux mots a majuscule
// (sans drapeau i : « I'm interested », « je suis interesse » restent).
const NAME_CAP_RE = /\b(I'm|I am|Ich bin|ich bin|Je suis|je suis)\s+(\p{Lu}[\p{L}'’-]+(?:\s+\p{Lu}[\p{L}'’-]+)?)/gu;
const NOT_A_NAME = new Set(["Luxembourg", "Luxemburg", "MAPA", "Eléna", "Elena", "Käufer", "Verkäufer", "Mieter", "Vermieter", "Eigentümer", "Interessent", "Interessentin"]);

/** Remplace les donnees personnelles par des reperes neutres. */
export function maskPii(input: string): string {
  let s = String(input ?? "");
  s = s.replace(EMAIL_RE, MASK.email);
  s = s.replace(IBAN_RE, (m) => (/\d/.test(m.slice(4)) && /^[A-Z]{2}\d{2}/i.test(m) && m.replace(/\s/g, "").length >= 14 ? MASK.iban : m));
  s = s.replace(ACCOUNT_RE, (_m, label: string) => `${label} ${MASK.iban}`);
  s = s.replace(ADDRESS_FR_EN_RE, MASK.address);
  s = s.replace(ADDRESS_DE_RE, MASK.address);
  s = s.replace(ADDRESS_EN_RE, MASK.address);
  s = s.replace(POSTCODE_RE, MASK.address);
  s = s.replace(LONG_DIGITS_RE, MASK.iban);
  // Audit B1 et B12 : meme regle que devant une IA, quels que soient les
  // separateurs. Les deux regles d'origine restent derriere, en second filet.
  s =remplacerSixChiffres(remplacerTelephones(s, () => MASK.phone), () => MASK.phone);
  s = s.replace(PHONE_RE, (m) => (m.replace(/\D/g, "").length >= 8 ? MASK.phone : m));
  s = s.replace(SHORT_PHONE_RE, MASK.phone);
  s = s.replace(NAME_RE, (_m, intro: string) => `${intro} ${MASK.name}`);
  s = s.replace(NAME_CAP_RE, (m, intro: string, name: string) => (NOT_A_NAME.has(name.split(/\s+/)[0]) ? m : `${intro} ${MASK.name}`));
  return s;
}

/** Le texte contenait-il une donnee personnelle ? */
export function hasPii(input: string): boolean {
  return maskPii(input) !== String(input ?? "");
}
