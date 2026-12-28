// Listes fermees des formulaires publics (audit du 28 dec. 2026, F4, F11, A18,
// J43), lues par les formulaires et par les routes : une seule source.

/** Longueurs maximales, les memes dans le navigateur et sur le serveur (RULES, lib/validators/input.ts) : jamais un refus apres coup. */
export const LONGUEURS = { email: 254, nom: 120, telephone: 40, message: 5000 } as const;

/** Objets du formulaire de contact (libelles : form.subject_<objet>). */
export const OBJETS_CONTACT = ["mandat_vente", "mandat_recherche", "estimation", "mise_en_location", "informations", "offmarket_arcova"] as const;
export type ObjetContact = (typeof OBJETS_CONTACT)[number];

// Anciens mots des liens « /contact?subject=... » du site.
const ALIAS_OBJET: Record<string, ObjetContact> = { gestion_locative: "mise_en_location", location: "mise_en_location", vente: "mandat_vente", recherche: "mandat_recherche", offmarket: "offmarket_arcova", arcova: "offmarket_arcova" };

/** Objet de la liste, meme ecrit « mise-en-location » ; tout autre texte : undefined. */
export function objetContact(v: unknown): ObjetContact | undefined {
  if (typeof v !== "string") return undefined;
  const o = v.trim().toLowerCase().replace(/-/g, "_");
  return OBJETS_CONTACT.find((x) => x === o) ?? (Object.hasOwn(ALIAS_OBJET, o) ? ALIAS_OBJET[o] : undefined);
}

/** Types envoyes par ContactForm, une valeur par formulaire du site. */
export const TYPES_LEAD = ["general_contact", "property_request", "owner_search", "search_mandate", "mandate_exclusive", "mandate_semi", "mandate_simple", "mandate_autonomous"] as const;
export type TypeLead = (typeof TYPES_LEAD)[number];

const SOURCES = /^(contact|website|mandate:(exclusif|semi-exclusif|simple|autonome|recherche)|search:[\w-]{1,60}|property:[\w.%-]{1,250})$/;

/**
 * Type et source d'une demande de /api/lead. Un type inconnu (page ancienne,
 * robot) devient une demande de contact : jamais refuse, un vrai client ne
 * serait pas entendu. Les types reserves a une autre route (liste d'attente,
 * chatbot, off-market) ne peuvent donc pas etre fabriques ici.
 */
export function typeEtSource(type: unknown, source: unknown): { type: TypeLead; source: string } {
  return {
    type: TYPES_LEAD.find((t) => t === type) ?? "general_contact",
    source: typeof source === "string" && SOURCES.test(source) ? source : "website",
  };
}
