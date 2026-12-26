// Noms des contacts de la base pour la barriere 2 (serie 4, 26 dec. 2026).
// SERVEUR SEULEMENT. Lit uniquement le prenom et le nom (crm_contacts :
// prenom, nom ; leads : first_name, last_name), jamais d'autre colonne.
// Les noms restent en memoire de l'instance quelques minutes, sous forme
// d'index (lib/ia/barrieres.ts) : ils ne sont ni envoyes a une IA, ni ecrits
// dans un journal, ni renvoyes au navigateur.
//
// Base non configuree (aucune adresse ou cle Supabase, poste de
// developpement, tests) : il n'existe aucun contact, la barriere n'a rien a
// comparer. Base configuree mais illisible : { ok: false }, la passerelle
// bloque l'envoi (au moindre doute, rien ne part).
import { supabaseService } from "@/lib/supabase-service";
import { indexerContacts, type IndexContacts, type NomContact } from "@/lib/ia/barrieres";
import { contexte } from "@/lib/conformite/chiffrement";
import { decryptField, fieldKey, isEncryptedField } from "@/lib/security/field-crypto";

/**
 * Serie 4, controle neutre : dans crm_contacts, prenom et nom sont CHIFFRES
 * (« f1:... », lib/conformite/chiffrement.ts). Ils sont dechiffres ici, en
 * memoire, sans passer par ouvrir() (qui signalerait la fiche piege a
 * chaque relecture). Cle absente ou valeur illisible : exception, donc
 * { ok: false } et la passerelle bloque (jamais un index incomplet).
 */
class NomIllisible extends Error {}
let cleChamps: Buffer | undefined;
function enClair(table: "crm_contacts" | "leads", champ: string, v: unknown, cleDonnee?: Buffer): string | null {
  if (typeof v !== "string") return null;
  if (!isEncryptedField(v)) return v;
  try {
    const key = cleDonnee ?? (cleChamps ??= fieldKey());
    return decryptField(v, { key, context: table === "crm_contacts" ? contexte("crm_contacts", champ) : `${table}.${champ}` });
  } catch {
    throw new NomIllisible();
  }
}

const DUREE_CACHE_MS = 5 * 60_000;
const PAGE = 1000;
// Serie 5 : 50 000 contacts exactement remplissaient la limite et
// bloquaient tout envoi (liste jugee incomplete). Limite relevee, meme regle :
// au-dela, la liste serait incomplete et rien ne part.
const LIGNES_MAX = 200_000;

let cache: { jusqua: number; index: IndexContacts } | null = null;

/** Vide l'index (tests, ou apres un ajout de contact si besoin). */
export function viderIndexContacts() {
  cache = null;
}

async function lireTable(table: "crm_contacts" | "leads", colonnes: string, lire: (r: Record<string, unknown>) => NomContact): Promise<NomContact[] | null> {
  const svc = supabaseService();
  const out: NomContact[] = [];
  for (let debut = 0; debut < LIGNES_MAX; debut += PAGE) {
    const { data, error } = await svc.from(table).select(colonnes).range(debut, debut + PAGE - 1);
    if (error) return null;
    const lignes = (data ?? []) as unknown as Record<string, unknown>[];
    for (const r of lignes) out.push(lire(r));
    if (lignes.length < PAGE) return out;
  }
  // Plus de lignes que prevu : la liste serait incomplete, donc pas sure.
  return null;
}

export type ContactsBase = { ok: true; index: IndexContacts } | { ok: false };

/** `o.cle` : cle de dechiffrement creee en memoire par un test ; absente en production (cle du serveur). */
export async function indexDesContacts(now = Date.now(), o: { cle?: Buffer } = {}): Promise<ContactsBase> {
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) return { ok: true, index: indexerContacts([]) };
  if (cache && cache.jusqua > now) return { ok: true, index: cache.index };
  try {
    const [contacts, leads] = await Promise.all([
      lireTable("crm_contacts", "prenom,nom", (r) => ({ prenom: enClair("crm_contacts", "prenom", r.prenom, o.cle), nom: enClair("crm_contacts", "nom", r.nom, o.cle) })),
      lireTable("leads", "first_name,last_name", (r) => ({ prenom: enClair("leads", "first_name", r.first_name, o.cle), nom: enClair("leads", "last_name", r.last_name, o.cle) })),
    ]);
    if (!contacts || !leads) return { ok: false };
    const index = indexerContacts([...contacts, ...leads]);
    cache = { jusqua: now + DUREE_CACHE_MS, index };
    return { ok: true, index };
  } catch {
    return { ok: false };
  }
}
