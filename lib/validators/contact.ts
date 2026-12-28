// Sprint C9 — Validation stricte contact (nom + email + telephone).
//
// 3 validateurs purs reutilisables cote client (EstimateForm Step 3,
// ContactForm, NDAForm) et cote serveur (app/api/estimate/route.ts +
// app/api/lead/route.ts). Retour uniforme : { valid: boolean; error?: code }
// ou` `error` est une cle i18n cote UI (estimate_form.validation.<error>).
//
// Telephone : validation officielle via libphonenumber-js (parseur E.164
// + regles nationales). Couvre les 65 pays du dropdown (UE 27 + Europe
// hors UE + International HNW). Si le numero est saisi avec son indicatif
// (chaine combinee "+352 691 620 127"), le pays sert de fallback.
//
// Email : la forme seulement ; les fournisseurs connus servent a proposer une
// correction quand l'adresse ressemble a une faute de frappe.

import { isValidPhoneNumber, type CountryCode } from "libphonenumber-js";

// ------------------------------------------------------------------------
// Domaines email trustes — providers grand public + FAI Europe + Asie.
// Sources : penetration marche + retour terrain Julien (LU/FR/BE/DE).
// Ordre indicatif (international -> regional). 100+ entrees.
// ------------------------------------------------------------------------
const TRUSTED_EMAIL_DOMAINS = new Set<string>([
  // Internationaux majeurs
  "gmail.com", "googlemail.com",
  "hotmail.com", "outlook.com", "live.com", "msn.com",
  "yahoo.com", "ymail.com", "rocketmail.com",
  "icloud.com", "me.com", "mac.com",
  "protonmail.com", "proton.me", "pm.me", "tutanota.com", "tuta.io",
  "aol.com", "mail.com", "zoho.com", "gmx.com", "fastmail.com",
  // Luxembourg
  "pt.lu", "internet.lu", "vo.lu", "tango.lu",
  "hotmail.lu", "outlook.lu", "yahoo.lu",
  // France
  "hotmail.fr", "outlook.fr", "yahoo.fr", "live.fr", "msn.fr",
  "free.fr", "sfr.fr", "wanadoo.fr", "orange.fr",
  "laposte.net", "numericable.fr", "neuf.fr", "aliceadsl.fr",
  "bbox.fr", "club-internet.fr", "noos.fr",
  // Belgique
  "hotmail.be", "outlook.be", "live.be", "yahoo.be",
  "skynet.be", "telenet.be", "proximus.be", "scarlet.be",
  "belgacom.net", "voo.be",
  // Allemagne / Autriche / Suisse
  "hotmail.de", "outlook.de", "yahoo.de", "live.de",
  "t-online.de", "web.de", "gmx.de", "gmx.net", "gmx.at", "gmx.ch",
  "freenet.de", "arcor.de", "1und1.de", "aon.at", "a1.net",
  "bluewin.ch", "hispeed.ch", "sunrise.ch", "green.ch",
  // Italie
  "libero.it", "virgilio.it", "tin.it", "tiscali.it", "alice.it",
  "hotmail.it", "outlook.it", "yahoo.it", "live.it",
  "fastwebnet.it", "email.it",
  // Espagne
  "hotmail.es", "outlook.es", "yahoo.es", "live.es",
  "terra.es", "telefonica.net", "movistar.es", "ya.com",
  // Portugal
  "sapo.pt", "meo.pt", "iol.pt", "clix.pt",
  "hotmail.pt", "outlook.pt", "yahoo.pt",
  // UK / Irlande
  "hotmail.co.uk", "outlook.co.uk", "yahoo.co.uk", "live.co.uk",
  "btinternet.com", "sky.com", "virginmedia.com", "talktalk.net",
  "ntlworld.com", "tiscali.co.uk", "plus.net",
  "eircom.net", "iol.ie",
  // Pays-Bas
  "hotmail.nl", "outlook.nl", "yahoo.nl", "live.nl",
  "kpnmail.nl", "planet.nl", "ziggo.nl", "home.nl", "xs4all.nl",
  // Pays nordiques
  "hotmail.dk", "outlook.dk", "yahoo.dk",
  "hotmail.se", "outlook.se", "yahoo.se",
  "hotmail.no", "outlook.no", "yahoo.no", "online.no",
  "hotmail.fi", "outlook.fi", "yahoo.fi",
  // Europe centrale & Est
  "wp.pl", "onet.pl", "op.pl", "interia.pl", "gazeta.pl",
  "seznam.cz", "centrum.cz", "volny.cz",
  "freemail.hu", "citromail.hu", "index.hu",
  "mail.ru", "yandex.ru", "rambler.ru",
  "abv.bg", "mail.bg",
  // International cible
  "qq.com", "163.com", "126.com", "sina.com",
  "naver.com", "daum.net",
  "rediffmail.com",
  // Mexique
  "hotmail.com.mx", "outlook.com.mx", "yahoo.com.mx", "live.com.mx",
  "prodigy.net.mx", "telmex.com",
  // Bresil
  "hotmail.com.br", "outlook.com.br", "yahoo.com.br", "uol.com.br",
  "bol.com.br", "terra.com.br", "globo.com",
]);

// ------------------------------------------------------------------------
// Mapping indicatif E.164 -> ISO 3166-1 alpha-2 pour libphonenumber-js.
// Couvre les 65 pays du dropdown PhoneInput. Pour +1 (US/CA partage), on
// resoud par defaut a US ; libphonenumber-js detecte la regle nationale
// par le NDC, donc un numero CA reste valide meme parse comme US.
// ------------------------------------------------------------------------
const PREFIX_TO_ISO: Record<string, CountryCode> = {
  // UE 27
  "+43": "AT", "+32": "BE", "+359": "BG", "+357": "CY", "+385": "HR",
  "+45": "DK", "+372": "EE", "+358": "FI", "+33": "FR", "+49": "DE",
  "+30": "GR", "+36": "HU", "+353": "IE", "+39": "IT", "+371": "LV",
  "+370": "LT", "+352": "LU", "+356": "MT", "+31": "NL", "+48": "PL",
  "+351": "PT", "+420": "CZ", "+40": "RO", "+421": "SK", "+386": "SI",
  "+34": "ES", "+46": "SE",
  // Europe hors UE
  "+355": "AL", "+376": "AD", "+375": "BY", "+387": "BA", "+298": "FO",
  "+350": "GI", "+354": "IS", "+383": "XK", "+423": "LI", "+389": "MK",
  "+373": "MD", "+377": "MC", "+382": "ME", "+47": "NO", "+378": "SM",
  "+381": "RS", "+41": "CH", "+90": "TR", "+380": "UA", "+379": "VA",
  "+44": "GB",
  // International cible HNW
  "+1": "US", "+971": "AE", "+212": "MA", "+966": "SA", "+974": "QA",
  "+972": "IL", "+961": "LB", "+230": "MU", "+27": "ZA", "+65": "SG",
  "+852": "HK", "+86": "CN", "+81": "JP", "+61": "AU", "+55": "BR",
  "+52": "MX",
};

export type ValidationResult = { valid: boolean; error?: string };

// ------------------------------------------------------------------------
// Sprint C10 : separation prenom / nom en 2 champs distincts (EstimateForm
// Step 3 + ContactForm deja separe). Regex 1 mot : lettres (avec accents)
// + tirets/apostrophes, 2-40 chars. Tolere "Jean-Paul", "L'Heureux".
// 27 dec. 2026 : espaces a l'interieur du nom, apostrophe typographique et
// toutes les lettres latines acceptes (« da Silva », « Van der Berg »,
// « Kovač ») : ces noms etaient refuses par erreur.
// ------------------------------------------------------------------------
const SINGLE_NAME_REGEX = /^(?=.{2,40}$)[\p{Script=Latin}'’-]+(?: [\p{Script=Latin}'’-]+)*$/u;

export function validateFirstName(name: string): ValidationResult {
  const trimmed = (name ?? "").trim();
  if (trimmed.length < 2)
    return { valid: false, error: "first_name_too_short" };
  if (trimmed.length > 40)
    return { valid: false, error: "first_name_too_long" };
  if (!SINGLE_NAME_REGEX.test(trimmed))
    return { valid: false, error: "first_name_format" };
  return { valid: true };
}

export function validateLastName(name: string): ValidationResult {
  const trimmed = (name ?? "").trim();
  if (trimmed.length < 2)
    return { valid: false, error: "last_name_too_short" };
  if (trimmed.length > 40)
    return { valid: false, error: "last_name_too_long" };
  if (!SINGLE_NAME_REGEX.test(trimmed))
    return { valid: false, error: "last_name_format" };
  return { valid: true };
}

// ------------------------------------------------------------------------
// Email : la forme seulement (F12, 28 dec. 2026). Les extensions existent par
// centaines (.immo, .bank, .paris) et une adresse d'une seule lettre est
// valable : avant, ces vrais clients etaient refuses. Une faute de frappe
// probable est proposee (suggestionEmail), jamais imposee.
// ------------------------------------------------------------------------
const EMAIL_LOCAL = /^[\p{L}\p{N}!#$%&'*+/=?^_`{|}~-]+(\.[\p{L}\p{N}!#$%&'*+/=?^_`{|}~-]+)*$/u;
const EMAIL_DOMAINE = /^([\p{L}\p{N}]([\p{L}\p{N}-]*[\p{L}\p{N}])?\.)+(\p{L}{2,}|xn--[a-z0-9-]+)$/iu;

export function validateEmail(email: string): ValidationResult {
  const trimmed = (email ?? "").trim();
  if (!trimmed) return { valid: false, error: "email_required" };
  const [local, domain, ...reste] = trimmed.split("@");
  if (reste.length || trimmed.length > 254 || !EMAIL_LOCAL.test(local) || !EMAIL_DOMAINE.test(domain ?? ""))
    return { valid: false, error: "email_format" };
  return { valid: true };
}

/** Une seule lettre ajoutee, oubliee, changee, ou deux voisines inversees. */
function uneFaute(a: string, b: string): boolean {
  if (a === b || Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  const [x, y] = [a.slice(i), b.slice(i)];
  return x.slice(1) === y || x === y.slice(1) || x.slice(1) === y.slice(1) || (x[0] === y[1] && x[1] === y[0] && x.slice(2) === y.slice(2));
}

/**
 * Adresse probablement voulue, ou null : domaine a une faute de frappe d'un
 * fournisseur connu (« gmial.com »). A proposer sous le champ, l'envoi reste
 * possible.
 */
export function suggestionEmail(email: string): string | null {
  const t = (email ?? "").trim();
  if (!validateEmail(t).valid) return null;
  const i = t.indexOf("@");
  const domaine = t.slice(i + 1).toLowerCase();
  if (TRUSTED_EMAIL_DOMAINS.has(domaine)) return null;
  const voulu = [...TRUSTED_EMAIL_DOMAINS].find((d) => d.length >= 7 && uneFaute(domaine, d));
  return voulu ? `${t.slice(0, i)}@${voulu}` : null;
}

// ------------------------------------------------------------------------
// Telephone : delegation a libphonenumber-js, qui parse l'indicatif E.164
// + applique les regles nationales (longueur, prefixe NDC, mobile/fixe).
//
// Accepte 2 formes d'entree :
//  - countryHint = code ISO ("LU", "FR", ...) : valide le national.
//  - countryHint = indicatif ("+352", "+33") : resolu via PREFIX_TO_ISO.
//  - phone peut etre national OU combine ("+352 691 620 127") : libphonenumber
//    detecte automatiquement quand le "+" est present.
// ------------------------------------------------------------------------
export function validatePhone(
  phone: string,
  countryHint: string,
): ValidationResult {
  const trimmed = (phone ?? "").trim();
  if (!trimmed) return { valid: false, error: "phone_required" };
  if (!countryHint) return { valid: false, error: "phone_country_missing" };
  const iso: CountryCode = countryHint.startsWith("+")
    ? (PREFIX_TO_ISO[countryHint] ?? "LU")
    : (countryHint.toUpperCase() as CountryCode);
  try {
    if (!isValidPhoneNumber(trimmed, iso)) {
      return { valid: false, error: "phone_invalid_country" };
    }
    return { valid: true };
  } catch {
    return { valid: false, error: "phone_format" };
  }
}
