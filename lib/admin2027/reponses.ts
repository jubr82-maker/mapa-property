// Reponse prete d'une carte du Briefing (janv. 2027) : a qui ecrire, dans
// quelle langue, et l'e-mail modele rempli dans ses deux versions. Serveur
// seulement, TOUJOURS apres la garde de la page. La carte et l'ecran de
// preparation lisent ici la meme chose. Aucune IA, aucune ecriture, aucun
// envoi : l'e-mail est copie ou depose dans Outlook par Julien.
import type { SupabaseClient } from "@supabase/supabase-js";
import { empreinteEmail } from "@/lib/conformite/chiffrement";
import { lireContactOuPanne, type ContactLu } from "@/lib/crm/contacts";
import { sqlAbsent } from "@/lib/crm/contacts-outils";
import { sql60Present } from "@/lib/crm/liste-enrichie";
import { aRefuse } from "@/lib/crm/vendeurs";
import { texteDuModele } from "@/lib/email/campagnes";
import { nomDocument } from "@/lib/email/documents-client";
import { lireSaisie, messageRempli, modelePourOutlook, TYPES_MODELE, type SaisieModele } from "@/lib/email/modele-outlook";
import { estLangueEmail, langueEmailDe, sujetDuModele, texteValide, VERSIONS_EMAIL, type LangueEmail, type VersionEmail } from "@/lib/email/modeles-clients";
import { sujetRefuse } from "@/lib/email/preferences";
import { langueReponse } from "@/lib/estimation/avis-donnees";
import { findOfficialCommune } from "@/lib/estimation/coverage";
import { DONNEE_ILLISIBLE, ouvrirFormulaire } from "@/lib/security/formulaires-crypto";
import { REF_PIEGE } from "@/lib/security/piege";
import type { ManqueReponse, Reponse } from "./briefing";

type Brut = Record<string, unknown>;

/** D'ou vient la personne : une demande du site, ou une fiche du CRM. Jamais un nom ni une adresse dans le lien. */
const SOURCES = {
  lead: { table: "leads", colonnes: "id,first_name,last_name,email,lang", fiche: "/admin/leads/" },
  estimation: { table: "estimation_requests", colonnes: "id,contact_name,contact_email,consent,locale,inputs", fiche: "/admin/estimations/" },
  offmarket: { table: "offmarket_requests", colonnes: "id,prenom,nom,email", fiche: "/admin/offmarket/requests/" },
} as const;
export type Pour = { source: keyof typeof SOURCES | "contact"; id: string };
const POUR = /^(lead|estimation|offmarket|contact):([A-Za-z0-9_-]{1,64})$/;
export function lirePour(v: unknown): Pour | null {
  const m = typeof v === "string" ? POUR.exec(v) : null;
  return m ? { source: m[1] as Pour["source"], id: m[2] } : null;
}
const ecrirePour = (p: Pour) => `${p.source}:${p.id}`;

type Personne = { email: string | null; prenom: string | null; nom: string | null; civilite: string; langue: LangueEmail; type: string | null; commune: string | null; accord: boolean | null; connu: boolean | null };

const lisible = (v: unknown): string | null => (typeof v === "string" && v.trim() && v !== DONNEE_ILLISIBLE ? v.trim() : null);
const civiliteDe = (c: ContactLu) => (c.fiche.civilite === "madame" ? "Mme" : c.fiche.civilite === "monsieur" ? "M" : "");

/** Fiches du CRM a cette adresse ou cette reference : « Je le connais » (SQL 61), et la premiere pour la civilite. */
async function ficheDe(sb: SupabaseClient, par: { empreinte: string } | { reference: string }): Promise<{ contact: ContactLu | null; connu: boolean | null } | "panne"> {
  const lire = (colonnes: string) => {
    const q = sb.from("crm_contacts").select(colonnes).is("fusionne_dans", null).neq("reference", REF_PIEGE);
    return ("empreinte" in par ? q.eq("empreinte_email", par.empreinte) : q.eq("reference", par.reference)).order("reference").limit(20);
  };
  let sql61 = true;
  let r = await lire("reference,connu_personnellement");
  if (r.error && sqlAbsent(r.error)) {
    sql61 = false;
    r = await lire("reference");
  }
  if (r.error) return sqlAbsent(r.error) ? { contact: null, connu: null } : "panne";
  const lignes = (r.data ?? []) as unknown as { reference: string; connu_personnellement?: boolean }[];
  if (!lignes.length) return { contact: null, connu: null };
  const connu = sql61 ? lignes.some((l) => l.connu_personnellement === true) : null;
  const lu = await lireContactOuPanne(sb, lignes[0].reference);
  if (!lu.ok) return lu.erreur === "lecture" ? "panne" : { contact: null, connu };
  return { contact: lu.valeur.contact, connu };
}

async function personneDe(sb: SupabaseClient, pour: Pour): Promise<Personne | null | "panne"> {
  if (pour.source === "contact") {
    const f = await ficheDe(sb, { reference: pour.id });
    if (f === "panne") return f;
    const c = f.contact;
    return c && { email: c.email, prenom: c.type_contact === "societe" ? null : c.prenom, nom: c.nom, civilite: civiliteDe(c), langue: langueEmailDe(c.langue), type: null, commune: null, accord: null, connu: f.connu };
  }
  const s = SOURCES[pour.source];
  const { data, error } = await sb.from(s.table).select(s.colonnes).eq("id", pour.id).maybeSingle();
  if (error) return "panne";
  if (!data) return null;
  const l = ouvrirFormulaire(s.table, data as unknown as Brut) as Brut;
  const inputs = (l.inputs ?? {}) as Brut;
  const email = lisible(l.email) ?? lisible(l.contact_email);
  let empreinte: string | null = null;
  try {
    empreinte = email && empreinteEmail(email);
  } catch {
    return "panne";
  }
  const f = empreinte ? await ficheDe(sb, { empreinte }) : { contact: null, connu: null };
  if (f === "panne") return f;
  const c = f.contact;
  const langue = pour.source === "estimation" ? langueReponse(inputs.replyLang, l.locale) : estLangueEmail(l.lang) ? l.lang : langueEmailDe(c?.langue);
  return {
    email,
    // Une estimation porte un seul nom complet : le prenom n'est jamais devine, il vient de la fiche.
    prenom: lisible(l.first_name) ?? lisible(l.prenom) ?? (c && c.type_contact !== "societe" ? c.prenom : null),
    nom: lisible(l.last_name) ?? lisible(l.nom) ?? c?.nom ?? null,
    civilite: c ? civiliteDe(c) : "",
    langue: langueEmailDe(langue),
    type: lisible(inputs.type),
    commune: lisible(inputs.commune),
    accord: pour.source === "estimation" ? l.consent !== false : null,
    connu: f.connu,
  };
}

export type Preparation = {
  modele: string;
  langue: LangueEmail;
  connu: boolean | null;
  saisie: SaisieModele;
  /** Objet et message remplis, a retoucher pour cette personne. */
  textes: Record<VersionEmail, { objet: string; message: string }>;
  /** E-mail complet en texte, tel qu'il sera copie. */
  complets: Record<VersionEmail, { objet: string; texte: string }>;
};

/** E-mail modele rempli pour cette personne, ou ce qui l'empeche. Memes refus que l'ecran qui le prepare. */
export async function preparerReponse(sb: SupabaseClient, modele: string, pour: Pour, piece: string | null, langueVoulue: LangueEmail | null = null): Promise<{ ok: true; valeur: Preparation } | { ok: false; manque: ManqueReponse }> {
  const non = (manque: ManqueReponse) => ({ ok: false as const, manque });
  try {
    const p = await personneDe(sb, pour);
    if (!p || p === "panne") return non("illisible");
    if (!p.email) return non("email");
    if (p.accord === false) return non("accord");
    const refus = (await aRefuse(sb, p.email, empreinteEmail)) || (await sujetRefuse(sb, p.email, sujetDuModele(modele) ?? null));
    if (refus) return non(refus === "illisible" ? "illisible" : "refus");
    const langue = langueVoulue ?? p.langue;
    const saisie = lireSaisie({ email: p.email, civilite: p.civilite, prenom: p.prenom, nom: p.nom, type: (TYPES_MODELE as readonly string[]).includes(p.type ?? "") ? p.type : "", commune: findOfficialCommune(p.commune ?? "") ?? "", role: "vendeur", piece });
    if (!saisie) return non("email");
    const [document, sql60] = await Promise.all([nomDocument(piece, langue), sql60Present(sb)]);
    const deVersion = async (v: VersionEmail) => {
      const texte = sql60 ? (await texteDuModele(sb, modele, langue, v))?.texte : (texteValide(modele, langue, v) ?? texteValide(modele, langue));
      const message = texte && messageRempli(modele, langue, texte, saisie, document);
      const complet = texte && modelePourOutlook(modele, langue, texte, saisie, [], document);
      return message && complet?.ok ? { message, complet: { objet: complet.email.objet, texte: complet.email.text } } : null;
    };
    const [personnel, general] = await Promise.all(VERSIONS_EMAIL.map(deVersion));
    if (!personnel || !general) return non("illisible");
    return { ok: true, valeur: { modele, langue, connu: p.connu, saisie, textes: { personnel: personnel.message, general: general.message }, complets: { personnel: personnel.complet, general: general.complet } } };
  } catch {
    console.error("[briefing] reponse impossible a preparer");
    return non("illisible");
  }
}

/**
 * Ce que montre la carte. Julien connait la personne : version personnelle ;
 * sa fiche dit le contraire : version generique ; rien ne le dit : les deux,
 * la generique d'abord.
 */
export async function reponsePour(sb: SupabaseClient, modele: string, pour: Pour, piece: string | null = null): Promise<Reponse> {
  const r = await preparerReponse(sb, modele, pour, piece);
  if (!r.ok) return { vues: [], manque: r.manque, pour: ecrirePour(pour) };
  const p = r.valeur;
  const versions: VersionEmail[] = p.connu === null ? ["general", "personnel"] : [p.connu ? "personnel" : "general"];
  const lien = (v: VersionEmail, ancre: string) => `/admin/emails/modeles/${modele}/${p.langue}?${new URLSearchParams({ pour: ecrirePour(pour), ...(piece ? { piece } : {}), version: v })}#${ancre}`;
  return {
    vues: versions.map((v) => ({ version: v, destinataire: p.saisie.email, objet: p.complets[v].objet, texte: p.complets[v].texte, href: lien(v, "modele-outlook"), hrefModifier: lien(v, "modele-message") })),
    manque: null,
    pour: ecrirePour(pour),
  };
}

/** Fiche a ouvrir depuis l'ecran de preparation, pour noter la reponse. */
export const ficheDePour = (p: Pour): string => (p.source === "contact" ? `/admin/contacts/${p.id}` : `${SOURCES[p.source].fiche}${p.id}`);
