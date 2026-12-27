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
  /** Ajout direct d'une ligne, sans la fonction : seul le declencheur controle. */
  ajouterAuJournal: (nom: string, ligne: Record<string, unknown>) => void;
}

export function installerSql74(db: FakeDb): Sql74 {
  const etat: Sql74 = { journalEnPanne: false, ajouterAuJournal: () => {} };
  let numero = 1_000_000;
  const table = (nom: string): Ligne[] => {
    if (db.missing.has(nom)) throw Object.assign(new Error(`relation ${nom} absente`), { code: "42P01" });
    return (db.tables[nom] ??= []);
  };
  const demande = (id: unknown) => table("estimation_requests").find((r) => r.id === id);
  const derniere = (id: unknown, evenements: string[]) => table("estimation_visite_journal").findLast((l) => l.estimation_id === id && evenements.includes(String(l.evenement)))?.evenement as string | undefined;
  const refus = (motif: string) => Object.assign(new Error(motif), { code: "23514" });
  const refusVente = () => refus("vente_facturee");
  /** Ajout au journal, avec le declencheur estimation_facture_sans_vente (vente, ordre, numero). */
  const journal = (nom: string, l: Ligne) => {
    if (etat.journalEnPanne) throw Object.assign(new Error("journal en panne"), { code: "53100" });
    const e = String(l.evenement);
    if (nom === "estimation_visite_journal" && e in FACTURE) {
      if (e !== "non_paye" && VENTES.includes(String((demande(l.estimation_id)?.inputs as Ligne | undefined)?.delaiVente))) throw refusVente();
      if ((e === "facturee") === (derniere(l.estimation_id, Object.keys(FACTURE)) === "facturee")) throw refus("facturation_ordre");
      if (e === "facturee" && !l.numero_facture) throw refus("facture_numero");
    }
    table(nom).push({ id: ++numero, le: new Date().toISOString(), ...l });
  };
  etat.ajouterAuJournal = journal;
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

  db.rpc.estimation_changer = transaction(({ p_id, p_quoi, p_vu, p_nouveau, p_numero }) => {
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
      if (facture !== "facturee" && nouveau !== "facturee") return "facturation_ordre";
      let num: string | null = null;
      if (nouveau === "facturee") {
        if (facture === "payee") num = (table("estimation_visite_journal").findLast((l) => l.estimation_id === p_id && l.evenement === "facturee")?.numero_facture as string | undefined) ?? null;
        num ??= typeof p_numero === "string" ? p_numero.replace(/^ +| +$/g, "") : null;
        if (!num || !/^[A-Za-z0-9][A-Za-z0-9 ./_-]{0,39}$/.test(num) || !/[0-9]/.test(num)) return "facture_numero";
      }
      journal("estimation_visite_journal", { estimation_id: p_id, evenement: nouveau === "payee" ? "paye" : nouveau === "facturee" ? "facturee" : "non_paye", numero_facture: num });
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
    if (p_choix === "brouillon_abandonne") {
      if (p_genre !== "avis") return "valeurs";
      if (!demande(p_id)) return "introuvable";
      const avis = table("estimation_avis").find((l) => l.estimation_id === p_id);
      let l = table("estimation_envois").find((x) => x.estimation_id === p_id && x.genre === "avis");
      if (!l) table("estimation_envois").push((l = { estimation_id: p_id, genre: "avis", etat: "pret", le: new Date().toISOString(), rouvert_le: null }));
      if (l.etat === "envoye" || avis?.statut === "envoye") return "deja_envoye";
      if (l.etat !== "brouillon" && !(l.etat === "pret" && avis?.statut === "brouillon_outlook")) return "autre_onglet";
      if (l.rouvert_le) return "deja_rouvert";
      const le = new Date().toISOString();
      Object.assign(l, { etat: "pret", le, rouvert_le: le });
      if (avis?.statut === "brouillon_outlook") Object.assign(avis, { statut: "a_faire", valide_le: null });
      journal("estimation_envois_journal", { estimation_id: p_id, genre: "avis", evenement: p_choix });
      return "ok";
    }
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
