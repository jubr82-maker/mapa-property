// E-mails clients (16 dec. 2026) : anonymisation d'un contact de la vue
// « A anonymiser (plus de 3 ans) », sur confirmation de Julien. Serveur
// seulement, TOUJOURS appele apres une garde administrateur.
//   - seulement un contact qui n'est pas client (aucune affaire) et dont le
//     dernier contact venant de lui a plus de 3 ans ;
//   - identite effacee partout (lib/crm/effacement.ts, 28 dec. 2026) : la
//     fiche, ses fiches absorbees et leurs copies de fusion, les textes libres,
//     et les formulaires de la meme personne ;
//   - statistiques gardees : reference, roles, projet, recherche, budgets,
//     langue, source, dates, demandes (sans texte) ;
//   - trace gardee : une ligne au journal AVANT l'effacement (sans journal,
//     rien n'est efface), date et auteur sur la fiche, poses en dernier : une
//     table en echec rend une erreur, jamais « reussi ».
import type { SupabaseClient } from "@supabase/supabase-js";
import { estRefContact } from "@/lib/crm/contacts-outils";
import { effacerFiche } from "@/lib/crm/effacement";
import { chargerContactsEnrichis } from "@/lib/crm/liste-enrichie";

/** confirmee : reference affichee quand la confirmation a ete donnee ; elle doit etre celle du contact a effacer (IA30). gardes : lignes laissees (mandat conclu, autre e-mail). */
export async function anonymiserContact(svc: SupabaseClient, qui: string, ref: string, confirmee: unknown, maintenant = new Date()): Promise<{ ok: true; gardes?: number } | { ok: false; erreur: string }> {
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
  const r = await effacerFiche(svc, qui, { id: l.id, reference: ref }, "plus_de_3_ans", maintenant);
  if (!r.ok) return r;
  return r.gardes ? { ok: true, gardes: r.gardes } : { ok: true };
}
