// Donnees de l'apercu /admin/apercu-2027 (janv. 2027) : TOUT est invente et
// visiblement faux (Client Exemple 1 a 10, +352 000 000 00X,
// exemple1@domaine-test.lu). Aucune lecture en base. Les memes regles que le
// vrai briefing choisissent et rangent les cartes ; les liens menent aux
// listes, car ces fiches n'existent pas.
import { commissionTotals } from "@/lib/admin/sales-summary";
import { DELAI_REFILTRAGE_JOURS } from "@/lib/conformite/regles";
import { luxembourgInstant, luxembourgIsoDate } from "@/lib/datetime";
import { ajouterJours } from "@/lib/reseaux/catalogue";
import { choisirCartes, RELANCE_DEFAUT, signalDuJour, type Carte, type DonneesBriefing, type LigneAttente, type Reponse, type VueReponse } from "./briefing";

const HEURE = 3_600_000;
const JOUR = 24 * HEURE;
const nom = (n: number) => `Client Exemple ${n}`;
const telephone = (n: number) => `+352 000 000 ${String(n).padStart(3, "0")}`;

/** E-mail d'exemple ; `choix` : les deux versions, comme pour une personne sans fiche. */
function reponseExemple(n: number, objet: string, choix: boolean): Reponse {
  const vue = (version: "general" | "personnel"): VueReponse => ({
    version, destinataire: `exemple${n}@domaine-test.lu`, objet, href: "/admin/emails", hrefModifier: "/admin/emails",
    texte: `Bonjour ${nom(n)},\n\nCeci est un exemple de message, en version ${version === "general" ? "générique" : "personnelle"}. Dans le vrai briefing, cette zone montre l'e-mail modèle rempli avec la fiche.\n\nMAPA Property`,
  });
  return { vues: choix ? [vue("general"), vue("personnel")] : [vue("personnel")], manque: null, pour: `exemple:${n}` };
}

export function donneesExemple(maintenant: Date): DonneesBriefing {
  const ilYa = (ms: number) => new Date(maintenant.getTime() - ms).toISOString();
  const jour = luxembourgIsoDate(maintenant);
  const ceSoir = luxembourgInstant(jour, "23:30").toISOString();
  const cartes: Carte[] = [
    {
      cle: "avis-exemple-1", genre: "avis", echeance: luxembourgInstant(jour, "23:00").toISOString(), depuis: ilYa(20 * HEURE), href: "/admin/estimations", hrefModifier: "/admin/estimations", telephone: null, bien: { type: "maison", commune: "Mamer" }, manque: null,
      brouillon: { destinataire: "exemple1@domaine-test.lu", objet: "Exemple d'objet : votre avis de valeur", texte: `Bonjour ${nom(1)},\n\nCeci est un exemple de message. Dans le vrai briefing, cette zone montre l'e-mail modèle de l'avis de valeur, rempli avec la fiche.\n\nMAPA Property` },
    },
    { cle: "piece-AFF-EXEMPLE-1", genre: "piece", echeance: ceSoir, depuis: ilYa(12 * JOUR), href: "/admin/affaires", telephone: null, affaire: "AFF-EXEMPLE-1", signature: "compromis", date: jour, dans: 0, points: [{ cle: "piece_identite_expiree", contact: "CT-EXEMPLE-2", role: "vendeur" }], filtrageJours: DELAI_REFILTRAGE_JOURS, reponse: reponseExemple(2, "Un document pour votre signature", false) },
    { cle: "relance-exemple-3", genre: "relance", echeance: null, depuis: ilYa(8 * JOUR + HEURE), href: "/admin/vendeurs", telephone: telephone(3), nom: nom(3), bien: { type: "appartement", commune: "Steinfort" }, jours: 8, seuil: RELANCE_DEFAUT, reponse: reponseExemple(3, "Votre avis de valeur, Steinfort", true) },
    { cle: "offmarket-exemple-4", genre: "offmarket", echeance: null, depuis: ilYa(26 * HEURE), href: "/admin/offmarket/requests", telephone: telephone(4), nom: nom(4), objet: "OFF-EXEMPLE-1", reponse: reponseExemple(4, "Votre recherche de biens confidentiels", true) },
    { cle: "attente-exemple-5", genre: "attente", echeance: null, depuis: ilYa(3 * HEURE), href: "/admin/leads", telephone: telephone(5), nom: nom(5), bien: null, reponse: reponseExemple(5, "Votre demande est bien reçue", true) },
  ];
  const choix = choisirCartes(cartes, new Set(), maintenant);
  const lignes: LigneAttente[] = [
    { cle: "offmarket-exemple-4", liste: "offmarket", nom: nom(4), href: "/admin/offmarket/requests", depuis: ilYa(26 * HEURE) },
    { cle: "estimations-exemple-6", liste: "estimations", nom: nom(6), href: "/admin/estimations", depuis: ilYa(5 * HEURE) },
    { cle: "leads-exemple-5", liste: "leads", nom: nom(5), href: "/admin/leads", depuis: ilYa(3 * HEURE) },
  ];
  const ventes = commissionTotals([7, 8].map((n) => ({ agent: nom(n), date_acte: ajouterJours(jour, n), commission_mode: "montant_fixe", commission_taux: null, commission_ht: n * 1000, tva_taux: 17 })));
  const demandes = [...Array.from({ length: 6 }, () => 1), ...Array.from({ length: 8 }, (_, i) => 8 + 7 * i)].map((j) => ({ commune: "Mamer", le: ilYa(j * JOUR) }));
  return {
    maintenant: maintenant.toISOString(),
    prenom: "Julien",
    cartes: choix.choisies,
    reste: choix.reste,
    remises: 0,
    seuilRelance: RELANCE_DEFAUT,
    alertes: [{ affaire: "AFF-EXEMPLE-1", signature: "compromis", href: "/admin/affaires", n: 1 }],
    attente: { lignes, listes: [{ liste: "leads", n: 1 }, { liste: "estimations", n: 1 }, { liste: "offmarket", n: 1 }], total: 3 },
    journee: [
      { cle: "signature-AFF-EXEMPLE-1", genre: "signature", le: null, titre: "AFF-EXEMPLE-1", nom: null, signature: "compromis", href: "/admin/affaires" },
      { cle: "action-exemple-9", genre: "action", le: new Date(maintenant.getTime() + 2 * HEURE).toISOString(), titre: "Rappeler pour la visite", nom: nom(9), href: "/admin/contacts" },
      { cle: "publication-exemple", genre: "publication", le: new Date(maintenant.getTime() + 4 * HEURE).toISOString(), titre: "Publication d'exemple", nom: null, href: "/admin/reseaux/semaine" },
      { cle: "action-exemple-10", genre: "action", le: new Date(maintenant.getTime() - HEURE).toISOString(), titre: null, nom: nom(10), href: "/admin/contacts" },
    ],
    commissions: { ht: ventes.ht, tva: ventes.tva, total: ventes.total, taux: ventes.taux ?? null, ventes: ventes.count, sansMontant: ventes.notProvided },
    signal: signalDuJour(demandes, maintenant),
    nuit: { lisible: true, reussies: ["backup_report", "rapport_du_jour"], echecs: [] },
    incomplet: false,
  };
}
