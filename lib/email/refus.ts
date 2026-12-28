// Un « non » vaut partout (audit du 28 dec. 2026, G3 et F7). Serveur seulement.
//   - desinscription par la page de preferences ou en un clic : reportee sur
//     toutes les fiches contact de la meme adresse ;
//   - « non » d'une campagne : reporte sur les autres fiches de la meme
//     adresse et sur la page de preferences.
// Le visiteur a deja sa reponse quand le report commence a compter : un report
// rate n'annule jamais son refus (les envois relisent aussi la page de
// preferences), l'agence est prevenue et reprendreRefus le refait plus tard.
// Journaux : codes seulement.
import type { SupabaseClient } from "@supabase/supabase-js";
import { empreinteEmail, ouvrir } from "@/lib/conformite/chiffrement";
import { sqlAbsent } from "@/lib/crm/contacts-outils";
import { jourLux } from "@/lib/email/fetes";
import { empreinteJeton } from "@/lib/email/jetons";
import { CONTEXTE_ADRESSE, ensurePreferenceToken, lireRefus } from "@/lib/email/preferences";
import { INTERNAL_NOTIFICATION_RECIPIENTS, sendMail } from "@/lib/email/smtp";
import { hitLimit } from "@/lib/rate-limit";
import { decryptField, isEncryptedField } from "@/lib/security/field-crypto";

const JOUR_MS = 24 * 60 * 60_000;
const DELAI_ALERTE_MS = 8_000;
const DELAI_BASE_MS = 3_000;
const LOT = 100;

/** Fiches de ces adresses pas encore en refus : refus date d'aujourd'hui. Leur nombre ; null : ecriture impossible. */
async function refuserFiches(svc: SupabaseClient, empreintes: readonly string[]): Promise<number | null> {
  let n = 0;
  for (let i = 0; i < empreintes.length; i += LOT) {
    const { data, error } = await svc.from("crm_contacts").update({ consentement_offres: false, consentement_le: jourLux(new Date()) })
      .in("empreinte_email", empreintes.slice(i, i + LOT)).or("consentement_offres.is.null,consentement_offres.is.true").select("id").abortSignal(AbortSignal.timeout(DELAI_BASE_MS));
    // Pas encore de fiches contact dans la base : rien a reporter.
    if (error && sqlAbsent(error)) return n;
    if (error) {
      console.warn("[desinscription] fiches non mises a jour", { code: error.code });
      return null;
    }
    n += (data ?? []).length;
  }
  return n;
}

/** L'agence l'apprend une fois par jour au plus, sans aucune donnee de la personne. */
async function prevenir(): Promise<void> {
  let minuterie: ReturnType<typeof setTimeout> | undefined;
  const envoyer = async () => {
    if (!(await hitLimit("report-refus", { windowMs: JOUR_MS, max: 1, namespace: "alerte-refus" })).ok) return;
    await sendMail({
      to: INTERNAL_NOTIFICATION_RECIPIENTS,
      subject: "Alerte MAPA Property : un refus n'a pas été noté sur la fiche contact",
      text: "Une personne vient de se désinscrire. Son refus est enregistré et les envois du site le respectent, mais il n'a pas pu être noté sur sa fiche contact.\n\nOuvrez la page E-mails de l'admin : le site refait alors ce report tout seul. Si cette alerte revient demain, demandez à Claude Code de vérifier.\n\nCette alerte part une fois par jour au plus.",
      kind: "security_alert",
    });
  };
  try {
    await Promise.race([envoyer(), new Promise((f) => (minuterie = setTimeout(f, DELAI_ALERTE_MS)))]);
  } catch {
    console.error("[desinscription] alerte impossible");
  } finally {
    clearTimeout(minuterie);
  }
}

/** Deux essais, puis l'alerte. `essai` rend null si rien n'est sur. Ne throw jamais. */
async function reporter(essai: () => Promise<boolean | null>): Promise<boolean> {
  for (let i = 0; i < 2; i++) {
    const r = await essai().catch(() => null);
    if (r !== null) return r;
  }
  await prevenir();
  return false;
}

/**
 * Desinscription du site : le meme refus sur les fiches contact. L'adresse est
 * relue par le jeton, jamais fournie par le visiteur.
 */
export async function reporterRefus(svc: SupabaseClient, jeton: string): Promise<boolean> {
  return reporter(async () => {
    const { data, error } = await svc.rpc("email_preferences_get", { p_token: jeton }).abortSignal(AbortSignal.timeout(DELAI_BASE_MS));
    if (error) return null;
    const l = ((data ?? []) as { email: string | null; unsubscribed_all: boolean }[])[0];
    if (!l?.unsubscribed_all || !l.email) return false;
    const adresse = isEncryptedField(l.email) ? decryptField(l.email, { context: CONTEXTE_ADRESSE }) : l.email;
    const empreinte = empreinteEmail(adresse);
    if (!empreinte) return false;
    return (await refuserFiches(svc, [empreinte])) === null ? null : true;
  });
}

/** « Non » d'une campagne (deja note sur la fiche du destinataire) : autres fiches de la meme adresse, puis page de preferences. */
export async function reporterNon(svc: SupabaseClient, jeton: string): Promise<boolean> {
  return reporter(async () => {
    const d = await svc.from("email_envoi_destinataires").select("contact_id").eq("jeton_empreinte", empreinteJeton(jeton)).limit(1).abortSignal(AbortSignal.timeout(DELAI_BASE_MS));
    if (d.error) return null;
    const contact = ((d.data ?? []) as { contact_id: string }[])[0]?.contact_id;
    if (!contact) return false;
    const c = await svc.from("crm_contacts").select("email,empreinte_email").eq("id", contact).limit(1).abortSignal(AbortSignal.timeout(DELAI_BASE_MS));
    if (c.error) return null;
    const ligne = ((c.data ?? []) as { email: string | null; empreinte_email: string | null }[])[0];
    // Fiche anonymisee ou sans adresse : plus rien a refuser.
    if (!ligne?.email) return false;
    if (ligne.empreinte_email && (await refuserFiches(svc, [ligne.empreinte_email])) === null) return null;
    const { email } = ouvrir("crm_contacts", ligne);
    const lien = email ? await ensurePreferenceToken(email, svc) : null;
    if (!lien) return null;
    const p = await svc.rpc("email_preferences_set", { p_token: lien, p_topics: [], p_unsubscribe_all: true }).abortSignal(AbortSignal.timeout(DELAI_BASE_MS));
    return p.error || p.data !== true ? null : true;
  });
}

/** Refait les reports manques : toutes les adresses desinscrites vers leurs fiches. Nombre de fiches corrigees ; null : impossible. */
export async function reprendreRefus(svc: SupabaseClient): Promise<number | null> {
  try {
    const r = await lireRefus(svc);
    if (!r) return null;
    const empreintes = new Set(r.empreintes);
    for (const a of r.clair) {
      const e = empreinteEmail(a);
      if (e) empreintes.add(e);
    }
    return await refuserFiches(svc, [...empreintes]);
  } catch {
    console.warn("[desinscription] reprise impossible");
    return null;
  }
}
