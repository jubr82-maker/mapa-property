// Les deux fonctions et les deux declencheurs du SQL 74, rejoues en memoire
// sur la fausse base (corrections n° 4, 27 dec. 2026). Memes controles, dans le
// meme ordre, memes reponses que supabase/manual/74_suivi_des_visites_payantes.sql.
// Ce n'est PAS PostgreSQL : le vrai SQL n'est jamais lance par les controles.
// Un appel est execute d'un bloc, comme derriere le verrou de la demande ; une
// erreur remet les tables comme avant, comme une transaction annulee.
import type { FakeDb } from "./fake-supabase";

type Ligne = Record<string, unknown>;
const VENTES = ["3_mois", "6_mois", "annee", "achat_vente", "plus_tard"];
const CONVENANCES = ["succession", "separation", "banque", "valeur_seule"];
const CRM = ["crm_parti_3m", "crm_parti_6m"];
const FACTURE: Record<string, string> = { paye: "payee", facturee: "facturee", non_paye: "a_facturer" };

export interface Sql74 {
  /** true : l'ecriture dans un journal echoue. */
  journalEnPanne: boolean;
}

export function installerSql74(db: FakeDb): Sql74 {
  const etat: Sql74 = { journalEnPanne: false };
  let numero = 1_000_000;
  const table = (nom: string): Ligne[] => {
    if (db.missing.has(nom)) throw Object.assign(new Error(`relation ${nom} absente`), { code: "42P01" });
    return (db.tables[nom] ??= []);
  };
  const demande = (id: unknown) => table("estimation_requests").find((r) => r.id === id);
  const derniere = (id: unknown, evenements: string[]) => table("estimation_visite_journal").findLast((l) => l.estimation_id === id && evenements.includes(String(l.evenement)))?.evenement as string | undefined;
  const refusVente = () => Object.assign(new Error("vente_facturee"), { code: "23514" });
  /** Ajout au journal, avec le declencheur estimation_facture_sans_vente. */
  const journal = (nom: string, l: Ligne) => {
    if (etat.journalEnPanne) throw Object.assign(new Error("journal en panne"), { code: "53100" });
    if (nom === "estimation_visite_journal" && ["facturee", "paye"].includes(String(l.evenement)) && VENTES.includes(String((demande(l.estimation_id)?.inputs as Ligne | undefined)?.delaiVente))) throw refusVente();
    table(nom).push({ id: ++numero, le: new Date().toISOString(), ...l });
  };
  /** Changement de raison, avec le declencheur estimation_vente_sans_facture. */
  const changerRaison = (r: Ligne, nouvelle: string) => {
    if (VENTES.includes(nouvelle) && ["facturee", "paye"].includes(derniere(r.id, Object.keys(FACTURE)) ?? "")) throw refusVente();
    r.inputs = { ...(r.inputs as Ligne), delaiVente: nouvelle };
  };
  const transaction = (f: (a: Ligne) => string) => (a: unknown) => {
    const avant = structuredClone(db.tables);
    try {
      return f(a as Ligne);
    } catch (e) {
      for (const k of Object.keys(db.tables)) db.tables[k] = avant[k] ?? [];
      throw e;
    }
  };

  db.rpc.estimation_changer = transaction(({ p_id, p_quoi, p_vu, p_nouveau }) => {
    const r = demande(p_id);
    if (!r) return "introuvable";
    const i = (r.inputs ?? {}) as Ligne;
    const raison = String(i.delaiVente ?? "");
    const vente = VENTES.includes(raison);
    const facture = FACTURE[derniere(p_id, Object.keys(FACTURE)) ?? "non_paye"];
    const vu = String(p_vu ?? "");
    const nouveau = String(p_nouveau ?? "");
    if (p_quoi === "raison") {
      if (nouveau === "plus_tard" || ![...VENTES, ...CONVENANCES].includes(nouveau)) return "valeurs";
      if (raison !== vu) return "autre_onglet";
      if (raison === nouveau) return "raison_identique";
      const rapport = table("estimation_envois").find((e) => e.estimation_id === p_id && e.genre === "rapport")?.etat;
      if (rapport === "envoye") return "raison_verrouillee";
      if (rapport === "en_cours" || rapport === "non_confirme") return "raison_envoi";
      if (VENTES.includes(nouveau) && facture !== "a_facturer") return "raison_facturee";
      changerRaison(r, nouveau);
      journal("estimation_raisons_journal", { estimation_id: p_id, ancienne: vente || CONVENANCES.includes(raison) ? raison : null, nouvelle: nouveau });
      return "ok";
    }
    if (p_quoi === "facturation") {
      if (!["a_facturer", "facturee", "payee"].includes(nouveau)) return "valeurs";
      if (vente && nouveau !== "a_facturer") return "facturation_vente";
      if (!CONVENANCES.includes(raison)) return "valeurs";
      if (facture !== vu || facture === nouveau) return "autre_onglet";
      journal("estimation_visite_journal", { estimation_id: p_id, evenement: nouveau === "payee" ? "paye" : nouveau === "facturee" ? "facturee" : "non_paye" });
      return "ok";
    }
    if (p_quoi === "visite") {
      if (!["a_planifier", "planifiee", "refusee"].includes(nouveau) || i.visiteDemandee !== true) return "valeurs";
      const visite = (derniere(p_id, ["visite_planifiee", "visite_refusee", "visite_a_planifier"]) ?? "visite_a_planifier").replace("visite_", "");
      if (visite !== vu || visite === nouveau) return "autre_onglet";
      journal("estimation_visite_journal", { estimation_id: p_id, evenement: `visite_${nouveau}` });
      return "ok";
    }
    if (p_quoi === "devis") {
      if (vente) return "valeurs";
      if (derniere(p_id, ["devis_envoye"])) return "autre_onglet";
      journal("estimation_visite_journal", { estimation_id: p_id, evenement: "devis_envoye" });
      return "ok";
    }
    if (p_quoi === "tarif") {
      if (vente || (i.visiteTarif as Ligne | undefined)?.ht === undefined || i.visiteTarifEcart !== true) return "valeurs";
      if (derniere(p_id, ["tarif_confirme"])) return "autre_onglet";
      journal("estimation_visite_journal", { estimation_id: p_id, evenement: "tarif_confirme" });
      return "ok";
    }
    return "valeurs";
  });

  db.rpc.envoi_trancher = transaction(({ p_id, p_genre, p_choix }) => {
    if (p_choix !== "confirme_parti" && p_choix !== "rouvert") return "valeurs";
    const crm = CRM.includes(String(p_genre));
    const cle = crm ? "contact_id" : "estimation_id";
    const e = table(crm ? "crm_envois" : "estimation_envois").find((l) => l[cle] === p_id && l.genre === p_genre);
    if (!e) return "valeurs";
    if (e.etat === "envoye") return "deja_envoye";
    if (e.etat === "brouillon") return "brouillon_existe";
    if (e.etat === "pret") return "autre_onglet";
    if (e.etat === "en_cours" && (p_choix === "rouvert" || Date.parse(String(e.le)) > Date.now() - 15 * 60_000)) return "envoi_en_cours";
    if (p_choix === "rouvert" && e.rouvert_le) return "deja_rouvert";
    e.etat = p_choix === "rouvert" ? "pret" : "envoye";
    if (p_choix === "rouvert") e.rouvert_le = new Date().toISOString();
    if (p_genre === "affinage" && p_choix === "confirme_parti") {
      const r = demande(p_id);
      if (r) r.refinement_sent_at ??= e.le;
    }
    journal(crm ? "crm_envois_journal" : "estimation_envois_journal", { [cle]: p_id, genre: p_genre, evenement: p_choix });
    return "ok";
  });
  return etat;
}
