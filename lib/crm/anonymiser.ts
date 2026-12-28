// E-mails clients (16 dec. 2026) : anonymisation d'un contact de la vue
// « A anonymiser (plus de 3 ans) », sur confirmation de Julien. Serveur
// seulement, TOUJOURS appele apres une garde administrateur.
//   - seulement un contact qui n'est pas client (aucune affaire) et dont le
//     dernier contact venant de lui a plus de 3 ans ;
//   - identite effacee : nom remplace par « Anonyme » (chiffre), prenom,
//     telephone, e-mail, adresses, naissance, fiche complete, empreintes,
//     reference externe, textes libres des demandes et de l'historique ;
//   - statistiques gardees : reference, roles, projet, recherche, budgets,
//     langue, source, dates, demandes (sans texte) ;
//   - trace gardee : une ligne au journal AVANT l'effacement (sans journal,
//     rien n'est efface), date et auteur sur la fiche.
import type { SupabaseClient } from "@supabase/supabase-js";
import { sceller } from "@/lib/conformite/chiffrement";
import { journaliser } from "@/lib/conformite/journal";
import { estRefContact } from "@/lib/crm/contacts-outils";
import { chargerContactsEnrichis } from "@/lib/crm/liste-enrichie";

export const NOM_ANONYME = "Anonyme";

/** confirmee : reference affichee quand la confirmation a ete donnee ; elle doit etre celle du contact a effacer (IA30). */
export async function anonymiserContact(svc: SupabaseClient, qui: string, ref: string, confirmee: unknown, maintenant = new Date()): Promise<{ ok: true } | { ok: false; erreur: string }> {
  if (!estRefContact(ref)) return { ok: false, erreur: "reference" };
  if (confirmee !== ref) return { ok: false, erreur: "confirmation" };
  const e = await chargerContactsEnrichis(svc, [ref], maintenant);
  const l = e.lignes[0];
  if (!l) return { ok: false, erreur: "introuvable" };
  if (!e.sql60) return { ok: false, erreur: "sql60" };
  // Demandes, affaires, historique ou choix illisibles : le contact est peut-etre recent ou client.
  if (e.incomplet) return { ok: false, erreur: "lecture_incomplete" };
  if (l.anonymise) return { ok: false, erreur: "deja_anonymise" };
  if (!l.a_anonymiser) return { ok: false, erreur: "pas_a_anonymiser" };
  if (!(await journaliser(svc, { qui, objet: "contact", action: "anonymisation", cible_id: l.id, cible_reference: ref, detail: "plus_de_3_ans" }))) return { ok: false, erreur: "journal" };
  let chiffre: Record<string, unknown>;
  try {
    chiffre = sceller("crm_contacts", {
      nom: NOM_ANONYME, prenom: null, telephone: null, email: null, adresse: null, date_naissance: null, lieu_naissance: null, nationalite: null,
      prochaine_action: null, adresse_rue: null, adresse_code_postal: null, adresse_ville: null, adresse_pays: null, fiche_complete: null,
    });
  } catch {
    return { ok: false, erreur: "cle" };
  }
  const { error } = await svc.from("crm_contacts").update({
    ...chiffre,
    empreinte_telephone: null,
    empreinte_email: null,
    empreinte_controle: null,
    reference_externe: null,
    prochaine_action_le: null,
    saluer_prenom: false,
    anonymise_le: maintenant.toISOString(),
    anonymise_par: qui.slice(0, 200) || "inconnu",
  }).eq("id", l.id);
  if (error) {
    console.error("[crm/anonymiser] effacement impossible", { code: error.code });
    return { ok: false, erreur: "ecriture" };
  }
  const d = await svc.from("crm_demandes").update({ message: null, demande: null }).eq("contact_id", l.id);
  if (d.error) console.error("[crm/anonymiser] demandes", { code: d.error.code });
  const h = await svc.from("crm_historique").update({ texte: null }).eq("contact_id", l.id);
  if (h.error) console.error("[crm/anonymiser] historique", { code: h.error.code });
  return { ok: true };
}
