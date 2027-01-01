// Apercu des contacts sans ouvrir la fiche (janv. 2027) : derniere action et
// rendez-vous a venir. Serveur seulement, TOUJOURS apres la garde
// administrateur. Ni note, ni message, ni lieu : des dates et des sortes.
// Une lecture en panne est dite, jamais montree comme « rien ».
import type { SupabaseClient } from "@supabase/supabase-js";
import { sqlAbsent } from "@/lib/crm/contacts-outils";
import { toutesPages } from "@/lib/crm/pages";
import { estTypeRdv, type TypeRdv } from "@/lib/crm/rendez-vous";

/** `type` : code de la liste types_echange, ou sorte de rendez-vous si `rdv`. */
export type DerniereAction = { le: string; type: string; rdv: boolean };
export type RdvAVenir = { le: string; type: TypeRdv };
export type Apercus = {
  actions: Map<string, DerniereAction> | "panne";
  /** « absent » : SQL 94 pas encore execute. */
  rdv: Map<string, RdvAVenir[]> | "panne" | "absent";
};
type Erreur = { code?: string } | null;

/** Lignes techniques de l'historique : pas une action avec la personne. */
const TECHNIQUES = new Set(["fusion", "reprise"]);
const paquets = (ids: readonly string[]) => Array.from({ length: Math.ceil(ids.length / 200) }, (_, i) => ids.slice(i * 200, i * 200 + 200));

export async function lireApercus(svc: SupabaseClient, ids: readonly string[], maintenant = new Date()): Promise<Apercus> {
  const panne = (quoi: string, e: Erreur) => console.error("[crm/apercus] lecture impossible", { quoi, code: e?.code });
  // Fiches absorbees par une fusion : leurs echanges comptent pour la fiche gardee.
  const garde = new Map(ids.map((id) => [id, id]));
  for (let suite = [...ids], tour = 0; suite.length && tour < 20; tour++) {
    const trouves: string[] = [];
    for (const p of paquets(suite)) {
      const r = await toutesPages((de, a) => svc.from("crm_contacts").select("id,fusionne_dans").in("fusionne_dans", p).order("id").range(de, a));
      if (r.error) return (panne("fusions", r.error), { actions: "panne", rdv: "panne" });
      for (const x of r.data) if (!garde.has(String(x.id))) {
        garde.set(String(x.id), garde.get(String(x.fusionne_dans))!);
        trouves.push(String(x.id));
      }
    }
    suite = trouves;
  }
  const actions = new Map<string, DerniereAction>();
  const noter = (id: unknown, a: DerniereAction) => {
    const c = garde.get(String(id));
    // Jamais une date a venir dans « derniere action ».
    if (!c || Date.parse(a.le) > maintenant.getTime()) return;
    const avant = actions.get(c);
    if (!avant || Date.parse(a.le) > Date.parse(avant.le)) actions.set(c, a);
  };
  const aVenir = new Map<string, RdvAVenir[]>();
  let histoire = true;
  let agenda: "ok" | "panne" | "absent" = "ok";
  type Page = Awaited<ReturnType<typeof toutesPages>> | null;
  for (const p of paquets([...garde.keys()])) {
    const [h, r]: [Page, Page] = await Promise.all([
      histoire ? toutesPages((de, a) => svc.from("crm_historique").select("id,contact_id,le,type_echange").in("contact_id", p).order("id").range(de, a)) : null,
      agenda === "ok" ? toutesPages((de, a) => svc.from("rendez_vous").select("id,contact_id,type,etat,debut").in("contact_id", p).in("etat", ["prevu", "fait"]).order("id").range(de, a)) : null,
    ]);
    if (h?.error) (panne("historique", h.error), (histoire = false));
    for (const x of h?.data ?? []) if (!TECHNIQUES.has(String(x.type_echange))) noter(x.contact_id, { le: String(x.le), type: String(x.type_echange), rdv: false });
    if (r?.error) {
      agenda = sqlAbsent(r.error) ? "absent" : "panne";
      if (agenda === "panne") panne("agenda", r.error);
    }
    for (const x of r?.data ?? []) {
      if (!estTypeRdv(x.type)) continue;
      if (x.etat === "fait") noter(x.contact_id, { le: String(x.debut), type: x.type, rdv: true });
      else if (Date.parse(String(x.debut)) >= maintenant.getTime()) {
        const c = garde.get(String(x.contact_id));
        if (c) aVenir.set(c, [...(aVenir.get(c) ?? []), { le: String(x.debut), type: x.type }]);
      }
    }
  }
  for (const l of aVenir.values()) l.sort((a, b) => Date.parse(a.le) - Date.parse(b.le));
  // Agenda en panne : la derniere action pourrait etre un rendez-vous non lu.
  return { actions: histoire && agenda !== "panne" ? actions : "panne", rdv: agenda === "ok" ? aVenir : agenda };
}
