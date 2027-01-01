// E-mails clients (16 dec. 2026) : donnees INVENTEES, visiblement fausses,
// pour l'apercu d'un modele dans l'admin (regle 1 : jamais une donnee reelle
// de client). Fonction pure.
import { composerEmail, type BienSelection, type DonneesContact, type EmailCompose } from "@/lib/email/publipostage";
import type { LangueEmail, TexteModele } from "@/lib/email/modeles-clients";
import { formatPrice } from "@/lib/format/numbers";

export function donneesFictives(l: LangueEmail): DonneesContact {
  return {
    civilite: "madame",
    nom: "Exemple",
    prenom: "Client",
    saluerPrenom: false,
    langue: l,
    recherche: { type: "maison", commune: "Steinfort" },
    vend: { type: "appartement", commune: "Dudelange" },
    demande: { type: "maison", commune: "Steinfort", reference: "B-2026-001" },
    affaire: { type: "vente", role: "acquereur", typeBien: "maison", commune: "Steinfort" },
    communeAdresse: "Steinfort",
    document: { fr: "justificatif de domicile", en: "proof of address", de: "Wohnsitznachweis", lb: "Beweis vun der Adress" }[l],
  };
}

export const BIENS_FICTIFS: readonly BienSelection[] = [
  { titre: "Maison exemple 1", prix: formatPrice(900_000, "fr"), lien: "https://mapaproperty.lu/fr/biens", photo: null },
  { titre: "Appartement exemple 2", prix: formatPrice(650_000, "fr"), lien: "https://mapaproperty.lu/fr/biens", photo: null },
];

export const LIENS_FICTIFS = { oui: "https://mapaproperty.lu/fr/garder-contact/apercu?choix=oui", non: "https://mapaproperty.lu/fr/garder-contact/apercu?choix=non" };

export function apercuFictif(id: string, l: LangueEmail, texte: TexteModele, liens: { oui: string; non: string } = LIENS_FICTIFS): { ok: true; email: EmailCompose } | { ok: false; raison: string } {
  return composerEmail(id, l, texte, donneesFictives(l), liens, { biens: BIENS_FICTIFS });
}
