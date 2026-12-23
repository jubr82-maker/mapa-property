// Fiche client KYC en 4 etapes (15 dec. 2026) : MOTEUR PUR. A partir d'un
// instantane des donnees reelles (fiche du contact, dernier controle,
// reponses manuelles, dossier de conformite de l'affaire liee, pack,
// signatures du gerant), il decrit les 4 etapes, leurs sections A, B, C...
// et leurs lignes, chacune avec son etat (pastille) et ses actions.
//   - aucun acces a la base, aucun reseau, aucun nom : des codes, des
//     dates, des references C-, KYC-, A- ;
//   - adapte au role et au type de client : un vendeur ne voit pas le
//     financement, un locataire sous 10 000 EUR par mois ne voit pas
//     l'origine des fonds, une ligne qui ne s'applique pas est « Sans objet » ;
//   - une ligne remplie automatiquement (listes, dates calculees) est « Auto ».
// Les regles reprennent celles qui existent deja (controles-regles.ts,
// fiche.ts, ecrans/dossier.ts, regles.ts) : rien n'est recalcule en double.
import type { LigneControle } from "@/lib/crm/controles-regles";
import { controleAncien, lignePiece, lignePresse } from "@/lib/crm/controles-regles";
import { ANCRE_CHAMP, MODES_PAIEMENT_SIGNAL, type ChampManquant, type FicheComplete } from "@/lib/crm/fiche";
import { choisirPack } from "@/lib/crm/pack-choix";
import { origineFonds, vigilanceApplicable, type Lettre } from "@/lib/conformite/ecrans/dossier";
import { PIECES_ORIGINE_FONDS } from "@/lib/conformite/regles";
import { SIGNAUX, type ColonneSignal, type Decision, type EtatPartie, type NiveauRisque, type ReponsePpe, type StatutPiece, type TypePiece } from "@/lib/conformite/listes";
import { LIEN_GOAML, mailtoSanctions } from "@/lib/crm/controles-regles";
import {
  ETAPES_KYC, estTermine, estVert, lienEtape,
  type ActionKyc, type DetailKyc, type EtapeKyc, type EtapeVue, type EtatKyc4, type FicheKyc, type LigneKyc, type SectionKyc,
} from "@/lib/crm/kyc4-listes";

export type DossierInstant = {
  id: string;
  reference: string;
  role: string;
  avec_pret: boolean | null;
  etats: Record<Lettre, EtatPartie>;
  mode_rencontre: string | null;
  objet: string | null;
  piece_vue_original_le: string | null;
  ppe_reponse: ReponsePpe | null;
  ppe_controle_fait: boolean;
  signaux: Record<ColonneSignal, boolean | null>;
  niveau_risque: NiveauRisque | null;
  vr: { origine: boolean; justificatifs: boolean; raison: boolean; accord: boolean; suivi: boolean };
  decision: Decision | null;
  valide_le: string | null;
  prochaine_revue: string | null;
  fin_conservation: string | null;
  /** Vendeur : compte qui recoit le prix ; qui paie : compte qui paie. Au nom du client ? */
  compte_au_nom: boolean | null;
  pieces: Partial<Record<TypePiece, StatutPiece>>;
  /** Documents remis au client : envoyes, recus. */
  documents: { cle: "pieces" | "questionnaire" | "notice"; envoye_le: string | null; recue_le: string | null }[];
  motif_refus: string | null;
};

export type InstantKyc = {
  reference: string;
  societe: boolean;
  roles: string[];
  aujourdhui: string;
  maintenantIso: string;
  /** champsManquants(etatFiche(contact)) */
  manquants: ChampManquant[];
  fiche: Pick<FicheComplete, "piece_type" | "piece_numero" | "piece_pays" | "piece_expiration" | "origine_fonds" | "mode_paiement" | "ppe_reponse" | "representants" | "beneficiaires">;
  /** Locataire sans affaire : loyer recherche (budget maximum), pour le seuil de 10 000 EUR. */
  loyerRecherche: number | null;
  controle: { fait_le: string; lignes: LigneControle[] } | null;
  manuels: {
    presse: { resultat: string; le: string } | null;
    vigilance_pays: boolean;
    vigilance_ppe: boolean;
    rbe: { resultat: string; le: string } | null;
  };
  rbe_depose_le: string | null;
  valide_le: string | null;
  /** Personnes liees d'une societe (representants, beneficiaires) : controles au vert, piece presente. */
  liees: { reference: string; representant: boolean; beneficiaire: boolean; pourcentage: number | null; vert: boolean; piece_manquante: boolean }[];
  affaire: { reference: string; type_affaire: string; prix: number | null; statut: string } | null;
  dossier: DossierInstant | null;
  pack_envoye_le: string | null;
  signatures: Partial<Record<"nomination" | "politique" | "evaluation", string>>;
  /** SQL 58 passe (comparaison RBE, motif de refus). */
  sql58: boolean;
  liens: { lbr: string; rbe: string };
};

// ---------------------------------------------------------------------------
// Petits outils
// ---------------------------------------------------------------------------

const ligne = (cle: string, etat: EtatKyc4, detail?: DetailKyc, actions: ActionKyc[] = [], ref?: string): LigneKyc => ({ cle, etat, ...(detail ? { detail } : {}), actions, ...(ref ? { ref } : {}) });

function section(lettre: string, cle: string, lignes: LigneKyc[]): SectionKyc {
  const comptees = lignes.filter((l) => l.etat !== "sans_objet");
  return { lettre, cle, lignes, faits: comptees.filter((l) => estTermine(l.etat)).length, total: comptees.length };
}

const LETTRES = "ABCDEFGHIJ";
const sections = (s: [string, LigneKyc[]][]): SectionKyc[] => s.map(([cle, l], i) => section(LETTRES[i], cle, l));

function etape(e: EtapeKyc, s: SectionKyc[]): EtapeVue {
  const toutes = s.flatMap((x) => x.lignes);
  const comptees = toutes.filter((l) => l.etat !== "sans_objet");
  return {
    etape: e,
    sections: s,
    aFaire: toutes.filter((l) => l.etat === "a_faire" || l.etat === "bloquant").length,
    bloquants: toutes.filter((l) => l.etat === "bloquant").length,
    faits: comptees.filter((l) => estTermine(l.etat)).length,
    total: comptees.length,
  };
}

const ajouterJours = (iso: string, n: number) => {
  const d = new Date(`${iso.slice(0, 10)}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

/** Liens directs. */
const champ = (ref: string, c: ChampManquant | "mode_paiement" | "ppe") =>
  c === "representants" || c === "beneficiaires"
    ? `/admin/contacts/${ref}#liens`
    : `/admin/contacts/${ref}/modifier#${c === "mode_paiement" ? "champ-mode-paiement" : c === "ppe" ? "champ-ppe" : ANCRE_CHAMP[c]}`;
const partie = (d: DossierInstant, lettre: Lettre) => `/admin/conformite/dossiers/${d.reference}#kyc-${lettre}`;
const fiche = (ref: string, ancre: "controles" | "pack" | "liens") => `/admin/contacts/${ref}#${ancre}`;
const completer = (href: string, cle = "completer"): ActionKyc => ({ genre: "lien", cle, href, style: "secondaire" });
const SANS_DOSSIER: DetailKyc = { code: "sans_dossier" };
// « Creer l'affaire » : l'affaire s'ouvre deja reliee a ce contact (role a choisir dans la liste fermee).
const lienSansDossier = (i: InstantKyc): ActionKyc[] => (i.affaire ? [] : [{ genre: "lien", cle: "creer_affaire", href: `/admin/affaires/nouvelle?contact=${i.reference}`, style: "secondaire" }]);

/** Ligne qui depend du dossier de conformite de l'affaire liee. */
function duDossier(i: InstantKyc, cle: string, f: (d: DossierInstant) => LigneKyc): LigneKyc {
  return i.dossier ? f(i.dossier) : ligne(cle, "en_attente", SANS_DOSSIER, lienSansDossier(i));
}

const depuisChamp = (i: InstantKyc, cle: string, c: ChampManquant): LigneKyc =>
  i.manquants.includes(c) ? ligne(cle, "a_faire", { code: "manquant" }, [completer(champ(i.reference, c))]) : ligne(cle, "fait");

function depuisPiece(d: DossierInstant | null, cle: string, type: TypePiece, lettre: Lettre, opts: { obligatoire?: boolean } = {}): LigneKyc {
  if (!d) return ligne(cle, "en_attente", SANS_DOSSIER);
  const s = d.pieces[type];
  if (s === "recue") return ligne(cle, "fait", { code: "recue" });
  if (s === "sans_objet" || (!s && !opts.obligatoire)) return ligne(cle, "sans_objet");
  return ligne(cle, "a_faire", { code: "manque" }, [{ genre: "lien", cle: "ajouter", href: partie(d, lettre), style: "secondaire" }]);
}

/**
 * Qui paie ? (meme regle que la partie E du dossier). Sans dossier, un role
 * qui paie l'emporte (comme paie() de la fiche contact) : un vendeur qui
 * achete aussi justifie l'origine des fonds.
 */
export function origineDe(i: InstantKyc) {
  const role = i.dossier?.role ?? (i.roles.includes("acheteur") || i.roles.includes("investisseur") ? "acquereur" : i.roles.includes("locataire") ? "locataire" : i.roles.includes("vendeur") ? "vendeur" : i.roles.includes("bailleur") ? "bailleur" : null);
  const loyer = i.affaire ? i.affaire.prix : i.loyerRecherche;
  return { role, of: origineFonds(role, i.affaire?.type_affaire ?? null, loyer) };
}

const ligneControle = (i: InstantKyc, code: LigneControle["code"]) => i.controle?.lignes.find((l) => l.code === code) ?? null;

// ---------------------------------------------------------------------------
// Etape 1 : le client
// ---------------------------------------------------------------------------

function etapeClient(i: InstantKyc): EtapeVue {
  const { role, of } = origineDe(i);
  const ref = i.reference;
  const d = i.dossier;

  // D. L'operation
  const operation: LigneKyc[] = [
    i.affaire ? ligne("affaire", "auto", { code: "affaire", ref: i.affaire.reference }, [{ genre: "lien", cle: "ouvrir", href: `/admin/affaires/${i.affaire.reference}`, style: "secondaire" }]) : ligne("affaire", "en_attente", { code: "aucune_affaire" }, lienSansDossier(i)),
    duDossier(i, "objet", (x) => (x.objet ? ligne("objet", "fait", { code: "objet", valeur: x.objet }) : ligne("objet", "a_faire", { code: "manquant" }, [completer(partie(x, "A"))]))),
  ];

  // E. L'argent
  const argent: LigneKyc[] = [];
  if (role === "vendeur") {
    argent.push(ligne("mode_paiement", "sans_objet", { code: "vendeur" }));
    argent.push(duDossier(i, "compte_recoit", (x) => (x.compte_au_nom === true ? ligne("compte_recoit", "fait") : ligne("compte_recoit", "a_faire", { code: x.compte_au_nom === false ? "compte_tiers" : "manquant" }, [completer(partie(x, "E"))]))));
  } else if (!of.applicable) {
    argent.push(ligne("mode_paiement", "sans_objet", { code: of.raison }));
    argent.push(ligne("banque", "sans_objet", { code: of.raison }));
  } else {
    const m = i.fiche.mode_paiement ?? null;
    argent.push(
      !m
        ? ligne("mode_paiement", "a_faire", { code: "manquant" }, [completer(champ(ref, "mode_paiement"))])
        : MODES_PAIEMENT_SIGNAL.includes(m)
          ? ligne("mode_paiement", "a_faire", { code: "mode_signal", valeur: m }, [completer(d ? partie(d, "F") : champ(ref, "mode_paiement"), "voir_risque")])
          : ligne("mode_paiement", "fait", { code: "mode", valeur: m }),
    );
    argent.push(depuisChamp(i, "banque", "banque"));
    argent.push(duDossier(i, "compte_payeur", (x) => (x.compte_au_nom === true ? ligne("compte_payeur", "fait") : ligne("compte_payeur", "a_faire", { code: x.compte_au_nom === false ? "compte_tiers" : "manquant" }, [completer(partie(x, "E"))]))));
  }

  if (i.societe) {
    // A. La societe
    const lbr: ActionKyc = { genre: "externe", cle: "ouvrir_lbr", href: i.liens.lbr };
    const societe = [
      depuisChamp(i, "forme_juridique", "forme_juridique"),
      i.manquants.includes("rcs") ? ligne("rcs", "a_faire", { code: "manquant" }, [completer(champ(ref, "rcs")), lbr]) : ligne("rcs", "fait", undefined, [lbr]),
      depuisChamp(i, "activite", "activite"),
      depuisChamp(i, "siege", "adresse"),
    ];
    // B. Les representants
    const reps = i.liees.filter((p) => p.representant);
    const representants = reps.length
      ? reps.map((p) => (p.vert ? ligne("representant", "fait", { code: "controle_vert", ref: p.reference }, [], p.reference) : ligne("representant", "a_faire", { code: p.piece_manquante ? "piece_manquante" : "controle_pas_vert", ref: p.reference }, [{ genre: "lien", cle: "ouvrir_fiche_kyc", href: lienEtape(p.reference, "client"), style: "secondaire" }], p.reference)))
      : [ligne("representants", "a_faire", { code: "aucun_lie" }, [completer(champ(ref, "representants"), "ajouter")])];
    // C. Les beneficiaires effectifs
    const bes = i.liees.filter((p) => p.beneficiaire);
    const rbe: ActionKyc = { genre: "externe", cle: "ouvrir_rbe", href: i.liens.rbe };
    const beneficiaires: LigneKyc[] = bes.length
      ? bes.map((p) => (p.vert ? ligne("beneficiaire", "fait", { code: "controle_vert", ref: p.reference, n: p.pourcentage ?? undefined }, [], p.reference) : ligne("beneficiaire", "a_faire", { code: p.piece_manquante ? "piece_manquante" : "controle_pas_vert", ref: p.reference, n: p.pourcentage ?? undefined }, [{ genre: "lien", cle: "ouvrir_fiche_kyc", href: lienEtape(p.reference, "client"), style: "secondaire" }], p.reference)))
      : [ligne("beneficiaires", "a_faire", { code: "aucun_lie" }, [completer(champ(ref, "beneficiaires"), "ajouter")])];
    beneficiaires.push(i.rbe_depose_le ? ligne("extrait_rbe", "fait", { code: "depose", date: i.rbe_depose_le.slice(0, 10) }, [rbe]) : ligne("extrait_rbe", "a_faire", { code: "a_deposer" }, [rbe, { genre: "lien", cle: "deposer", href: fiche(ref, "controles"), style: "secondaire" }]));
    const cmp = i.manuels.rbe;
    beneficiaires.push(
      !i.sql58
        ? ligne("comparaison_rbe", "en_attente", { code: "sql58" })
        : !i.rbe_depose_le
          ? ligne("comparaison_rbe", "en_attente", { code: "extrait_attendu" })
          : cmp?.resultat === "rien_trouve"
            ? ligne("comparaison_rbe", "fait", { code: "identique", date: cmp.le.slice(0, 10) })
            : cmp?.resultat === "a_signaler"
              ? ligne("comparaison_rbe", "bloquant", { code: "signaler_lbr", date: ajouterJours(cmp.le, 30) }, [lbr])
              : ligne("comparaison_rbe", "a_faire", { code: "a_comparer" }, [rbe, { genre: "action", cle: "identique", code: "rbe_identique", style: "ok" }, { genre: "action", cle: "different", code: "rbe_different", style: "probleme" }]),
    );
    // E (societe) : comptes annuels en plus.
    argent.push(depuisPiece(d, "comptes_annuels", "comptes_annuels", "B", { obligatoire: true }));
    return etape("client", sections([["societe", societe], ["representants", representants], ["beneficiaires", beneficiaires], ["operation", operation], ["argent", argent]]));
  }

  // Personne physique
  // A. L'identite
  const identite = [
    i.manquants.includes("nom_naissance") || i.manquants.includes("prenoms")
      ? ligne("nom", "a_faire", { code: "manquant" }, [completer(champ(ref, i.manquants.includes("nom_naissance") ? "nom_naissance" : "prenoms"))])
      : ligne("nom", "fait"),
    depuisChamp(i, "date_naissance", "date_naissance"),
    depuisChamp(i, "lieu_naissance", "lieu_naissance"),
    depuisChamp(i, "nationalites", "nationalites"),
    depuisChamp(i, "adresse", "adresse"),
    depuisChamp(i, "profession", "profession"),
  ];
  // B. La piece d'identite (alerte 60 jours avant l'expiration)
  const p = lignePiece(i.fiche, i.aujourdhui);
  const pieceLigne =
    p.raison === "manquante"
      ? ligne("piece", "a_faire", { code: "manquant" }, [completer(champ(ref, "piece"))])
      : p.raison === "expiree"
        ? ligne("piece", "bloquant", { code: "expiree", date: p.date }, [completer(champ(ref, "piece"), "renouveler")])
        : p.raison === "expire_bientot"
          ? ligne("piece", "en_attente", { code: "expire_bientot", date: p.date }, [completer(champ(ref, "piece"), "renouveler")])
          : ligne("piece", "fait", { code: "valide", date: p.date });
  const piece: LigneKyc[] = [
    pieceLigne,
    duDossier(i, "rencontre", (x) => (x.mode_rencontre ? ligne("rencontre", "fait", { code: x.mode_rencontre }) : ligne("rencontre", "a_faire", { code: "manquant" }, [completer(partie(x, "A"))]))),
    duDossier(i, "original_vu", (x) =>
      x.mode_rencontre === "a_distance"
        ? ligne("original_vu", "sans_objet", { code: "a_distance" })
        : x.piece_vue_original_le
          ? ligne("original_vu", "fait", { code: "vu_le", date: x.piece_vue_original_le })
          : ligne("original_vu", "a_faire", { code: "manquant" }, [completer(partie(x, "B"))]),
    ),
    duDossier(i, "copie_certifiee", (x) =>
      x.mode_rencontre !== "a_distance"
        ? ligne("copie_certifiee", "sans_objet", { code: "en_personne" })
        : x.pieces.piece_identite === "recue"
          ? ligne("copie_certifiee", "fait", { code: "recue" })
          : ligne("copie_certifiee", "a_faire", { code: "manque" }, [{ genre: "lien", cle: "ajouter", href: partie(x, "B"), style: "secondaire" }]),
    ),
  ];
  // C. Le mandataire
  const mandataire = [d && (role === "mandataire" || (d.pieces.procuration_mandataire && d.pieces.procuration_mandataire !== "sans_objet")) ? depuisPiece(d, "procuration", "procuration_mandataire", "B", { obligatoire: true }) : ligne("procuration", "sans_objet", { code: "aucun_mandataire" })];
  return etape("client", sections([["identite", identite], ["piece", piece], ["mandataire", mandataire], ["operation", operation], ["argent", argent]]));
}

// ---------------------------------------------------------------------------
// Etape 2 : les controles
// ---------------------------------------------------------------------------

function etapeControles(i: InstantKyc): EtapeVue {
  const ref = i.reference;
  const d = i.dossier;
  const lancer: ActionKyc = { genre: "action", cle: "lancer", code: "lancer_controles", style: "principal" };
  const versFiche: ActionKyc = { genre: "lien", cle: "examiner", href: fiche(ref, "controles"), style: "secondaire" };

  // A. Filtrage : sanctions UE, ONU, Luxembourg, pays a haut risque.
  const filtre = (cle: string, code: LigneControle["code"]): LigneKyc => {
    const l = ligneControle(i, code);
    if (!l) return ligne(cle, "a_faire", { code: "jamais_lance" }, [lancer]);
    const det: DetailKyc = { code: `f_${l.raison}`, date: i.controle!.fait_le.slice(0, 10), valeur: l.version ?? undefined };
    if (l.etat === "ok") return ligne(cle, "auto", det);
    if (l.etat === "bloquant") return ligne(cle, "bloquant", det, [versFiche]);
    if (code === "pays_risque" && l.raison === "vigilance") return ligne(cle, "a_faire", det, [{ genre: "action", cle: "vigilance_faite", code: "vigilance_pays_fait", style: "ok" }]);
    if (l.raison === "liste_absente") return ligne(cle, "a_faire", det, [{ genre: "lien", cle: "telecharger_listes", href: "/admin/conformite#listes-sanctions", style: "secondaire" }]);
    if (l.raison === "date_manquante" || l.raison === "nationalite_manquante") return ligne(cle, "a_faire", det, [completer(champ(ref, l.raison === "date_manquante" ? "date_naissance" : "nationalites"))]);
    return ligne(cle, "a_faire", det, [versFiche]);
  };
  const filtrage = [filtre("sanctions_ue", "sanctions_ue"), filtre("sanctions_onu", "sanctions_onu"), filtre("sanctions_lu", "sanctions_lu"), filtre("pays_risque", "pays_risque")];

  // B. Personne politiquement exposee : UN SEUL controle (fiche contact et dossier reunis).
  let ppe: LigneKyc;
  const recherche: ActionKyc = { genre: "recherche", cle: "recherche_google", quoi: "ppe" };
  const pdf: ActionKyc[] = d ? [{ genre: "lien", cle: "ajouter_pdf", href: partie(d, "D"), style: "secondaire" }] : [];
  if (i.societe) {
    ppe = ligne("ppe", "sans_objet", { code: "societe" });
  } else {
    const fichePpe = i.fiche.ppe_reponse && i.fiche.ppe_reponse !== "sans_reponse" ? i.fiche.ppe_reponse : null;
    const dossierPpe = d?.ppe_reponse && d.ppe_reponse !== "sans_reponse" ? d.ppe_reponse : null;
    const reponse = fichePpe ?? dossierPpe;
    // Les deux sources sont gardees : la plus prudente l'emporte (un « oui » d'un cote compte).
    const oui = [fichePpe, dossierPpe].some((r) => typeof r === "string" && r.startsWith("oui_"));
    const sources = [fichePpe ? "fiche" : null, dossierPpe ? "dossier" : null].filter(Boolean).join("_et_") || undefined;
    if (!reponse) ppe = ligne("ppe", "a_faire", { code: "attente_reponse" }, [completer(champ(ref, "ppe"), "saisir_reponse"), recherche, ...pdf]);
    else if (d && !d.ppe_controle_fait) ppe = ligne("ppe", "a_faire", { code: oui ? "oui_preuve" : "non_preuve", valeur: sources }, [recherche, ...pdf]);
    else if (oui && !i.manuels.vigilance_ppe) ppe = ligne("ppe", "a_faire", { code: "oui_vigilance", valeur: sources }, [recherche, { genre: "action", cle: "vigilance_faite", code: "vigilance_ppe_fait", style: "ok" }]);
    else ppe = ligne("ppe", "fait", { code: oui ? "oui_vigilance_faite" : "non", valeur: sources }, [recherche]);
  }

  // C. Presse
  const pr = i.manuels.presse;
  const lp = lignePresse(pr ? (pr.resultat as "rien_trouve" | "a_signaler") : null, pr?.le ?? null);
  const rech: ActionKyc = { genre: "recherche", cle: "recherche_presse", quoi: "presse" };
  const presse =
    lp.etat === "ok"
      ? ligne("presse", "fait", { code: "rien_trouve", date: pr?.le.slice(0, 10) }, [rech])
      : lp.raison === "a_examiner"
        ? ligne("presse", "a_faire", { code: "article_negatif", date: pr?.le.slice(0, 10) }, [versFiche])
        : ligne("presse", "a_faire", { code: "a_faire" }, [rech, { genre: "action", cle: "rien_negatif", code: "presse_rien", style: "ok" }, { genre: "lien", cle: "article_negatif", href: fiche(ref, "controles"), style: "probleme" }]);

  // D. Origine des fonds (liste fermee)
  const { of } = origineDe(i);
  const origine: LigneKyc[] = [];
  if (!of.applicable) {
    origine.push(ligne("origine_fonds", "sans_objet", { code: of.raison }));
  } else {
    origine.push(i.manquants.includes("origine_fonds") || !i.fiche.origine_fonds ? ligne("origine_fonds", "a_faire", { code: "manquant" }, [completer(champ(ref, "origine_fonds"))]) : ligne("origine_fonds", "fait", { code: "origine", valeur: i.fiche.origine_fonds }));
    const pieces = d ? PIECES_ORIGINE_FONDS.filter((t) => d.pieces[t] && d.pieces[t] !== "sans_objet") : [];
    origine.push(
      !d
        ? ligne("justificatifs", "en_attente", SANS_DOSSIER)
        : !pieces.length
          ? ligne("justificatifs", "a_faire", { code: "a_demander" }, [completer(partie(d, "E"))])
          : pieces.every((t) => d.pieces[t] === "recue")
            ? ligne("justificatifs", "fait", { code: "recus", n: pieces.length })
            : ligne("justificatifs", "a_faire", { code: "manquent", n: pieces.filter((t) => d.pieces[t] !== "recue").length }, [{ genre: "lien", cle: "ajouter", href: partie(d, "E"), style: "secondaire" }]),
    );
  }

  // E. Risque : signaux du modele 04, niveau, revue (2 ans, 1 an, 6 mois).
  const risque: LigneKyc[] = [];
  if (!d) {
    risque.push(ligne("signaux", "en_attente", SANS_DOSSIER, lienSansDossier(i)));
    risque.push(ligne("niveau", "en_attente", SANS_DOSSIER));
  } else {
    const sansReponse = SIGNAUX.filter((s) => typeof d.signaux[s.colonne] !== "boolean").length;
    const oui = SIGNAUX.filter((s) => d.signaux[s.colonne] === true).length;
    risque.push(sansReponse ? ligne("signaux", "a_faire", { code: "sans_reponse", n: sansReponse }, [completer(partie(d, "F"), "repondre")]) : ligne("signaux", "fait", { code: "repondus", n: oui }));
    risque.push(d.niveau_risque ? ligne("niveau", "fait", { code: `niveau_${d.niveau_risque}`, valeur: d.niveau_risque }) : ligne("niveau", "a_faire", { code: "manquant" }, [completer(partie(d, "F"), "coter")]));
  }

  // F. Vigilance renforcee : seulement si risque eleve ou personne exposee.
  const paysVigilance = ligneControle(i, "pays_risque")?.raison === "vigilance" || ligneControle(i, "pays_risque")?.raison === "vigilance_faite";
  const ppeOui = !i.societe && [i.fiche.ppe_reponse, d?.ppe_reponse].some((r) => typeof r === "string" && r.startsWith("oui_"));
  const applicable = vigilanceApplicable(d?.niveau_risque ?? null, ppeOui ? "oui_lui_meme" : null, d?.signaux.signal_ppe ?? null) || paysVigilance;
  const vigilance: LigneKyc[] = [];
  if (!applicable) vigilance.push(ligne("vigilance", "sans_objet", { code: "non_applicable" }));
  else if (!d) vigilance.push(ligne("vigilance", "en_attente", SANS_DOSSIER, lienSansDossier(i)));
  else {
    const manque = (["origine", "justificatifs", "raison", "accord", "suivi"] as const).filter((k) => !d.vr[k]);
    vigilance.push(manque.length ? ligne("vigilance", "a_faire", { code: "points_manquants", n: manque.length }, [completer(partie(d, "G"))]) : ligne("vigilance", "fait", { code: "faite" }));
  }

  // G. Sur la duree : controle de moins de 30 jours avant l'acte, prochaine revue.
  const duree: LigneKyc[] = [];
  const maintenant = new Date(i.maintenantIso);
  if (!i.controle) duree.push(ligne("dernier_controle", "a_faire", { code: "jamais_lance" }, [lancer]));
  else if (i.affaire?.statut === "en_cours" && controleAncien(i.controle.fait_le, maintenant)) duree.push(ligne("dernier_controle", "a_faire", { code: "avant_acte", date: i.controle.fait_le.slice(0, 10) }, [lancer]));
  else duree.push(ligne("dernier_controle", "auto", { code: "fait_le", date: i.controle.fait_le.slice(0, 10) }));
  if (!d) duree.push(ligne("prochaine_revue", "en_attente", SANS_DOSSIER));
  else if (!d.prochaine_revue) duree.push(ligne("prochaine_revue", "en_attente", { code: "apres_decision" }));
  else if (d.prochaine_revue < i.aujourdhui) duree.push(ligne("prochaine_revue", "a_faire", { code: "depassee", date: d.prochaine_revue }, [completer(partie(d, "F"), "revoir")]));
  else duree.push(ligne("prochaine_revue", "auto", { code: "prevue", date: d.prochaine_revue }));

  return etape("controles", sections([["filtrage", filtrage], ["ppe", [ppe]], ["presse", [presse]], ["origine", origine], ["risque", risque], ["vigilance", vigilance], ["duree", duree]]));
}

// ---------------------------------------------------------------------------
// Etape 3 : les documents
// ---------------------------------------------------------------------------

export const JOURS_RELANCE = 7;

/** Attentes qui ne retiennent jamais « Accepter ». */
export const ATTENTE_NON_BLOQUANTE: ReadonlySet<string> = new Set(["apres_decision", "cinq_ans", "expire_bientot"]);
const SANS_DOSSIER_CODES: ReadonlySet<string> = new Set(["sans_dossier", "aucune_affaire"]);

function etapeDocuments(i: InstantKyc): EtapeVue {
  const ref = i.reference;
  const d = i.dossier;
  const contenu = choisirPack({ type_contact: i.societe ? "societe" : "personne_physique", roles: i.roles, avecPret: d?.avec_pret ?? null });
  const versPack: ActionKyc = { genre: "lien", cle: "creer_pack", href: fiche(ref, "pack"), style: "principal" };
  const pack = !contenu
    ? [ligne("pack", "sans_objet", { code: "aucun_role" })]
    : [i.pack_envoye_le ? ligne("pack", "fait", { code: "envoye", date: i.pack_envoye_le.slice(0, 10), valeur: contenu.roles.join("+") }, [{ ...versPack, cle: "renvoyer", style: "secondaire" }]) : ligne("pack", "a_faire", { code: "a_envoyer", valeur: contenu.roles.join("+") }, [versPack])];

  // B. Retours signes : questionnaire et notice ; relance apres 7 jours.
  const retours: LigneKyc[] = (["questionnaire", "notice"] as const).map((cle) => {
    if (!contenu) return ligne(cle, "sans_objet");
    if (!d) {
      if (!i.pack_envoye_le) return ligne(cle, "en_attente", { code: "pack_a_envoyer" });
      return ligne(cle, "en_attente", SANS_DOSSIER, lienSansDossier(i));
    }
    const doc = d.documents.find((x) => x.cle === cle);
    const envoye = doc?.envoye_le ?? i.pack_envoye_le;
    if (doc?.recue_le) return ligne(cle, "fait", { code: "recu", date: doc.recue_le.slice(0, 10) });
    if (!envoye) return ligne(cle, "en_attente", { code: "pack_a_envoyer" });
    const relance = ajouterJours(envoye, JOURS_RELANCE);
    const ajouter: ActionKyc = { genre: "lien", cle: "ajouter", href: partie(d, cle === "questionnaire" ? "E" : "B"), style: "secondaire" };
    return relance <= i.aujourdhui ? ligne(cle, "a_faire", { code: "relancer", date: envoye.slice(0, 10) }, [{ ...versPack, cle: "relancer", style: "principal" }, ajouter]) : ligne(cle, "en_attente", { code: "envoye_relance_le", date: relance }, [ajouter]);
  });

  // C. Pieces recues (dossier) : « Ajouter » mene a la partie du dossier.
  const LETTRE_PIECE: Partial<Record<TypePiece, Lettre>> = { extrait_rcs: "C", extrait_rbe: "C", statuts_coordonnes: "C", pouvoir_signataire: "C", identite_beneficiaire: "C", organigramme: "C" };
  const pieces: LigneKyc[] = !d
    ? [ligne("pieces", "en_attente", SANS_DOSSIER, lienSansDossier(i))]
    : (Object.entries(d.pieces) as [TypePiece, StatutPiece][])
        .filter(([, s]) => s !== "sans_objet")
        .map(([t, s]) => (s === "recue" ? ligne("piece_recue", "fait", { code: "recue_type", valeur: t }) : ligne("piece_recue", "a_faire", { code: "manque_type", valeur: t }, [{ genre: "lien", cle: "ajouter", href: partie(d, (PIECES_ORIGINE_FONDS as readonly string[]).includes(t) ? "E" : LETTRE_PIECE[t] ?? "B"), style: "secondaire" }])));
  if (d && !pieces.length) pieces.push(ligne("pieces", "en_attente", { code: "aucune_piece" }, [completer(partie(d, "B"))]));

  // D. Conservation : 5 ans apres la fin de la relation.
  const conservation = [!d ? ligne("conservation", "en_attente", SANS_DOSSIER) : d.fin_conservation ? ligne("conservation", "auto", { code: "jusqu_au", date: d.fin_conservation }) : ligne("conservation", "en_attente", { code: "cinq_ans" })];

  return etape("documents", sections([["pack", pack], ["retours", retours], ["pieces", pieces], ["conservation", conservation]]));
}

/**
 * Lignes des etapes 1 a 3 qui retiennent « Accepter » : ni vertes, ni « en
 * attente » sans consequence (ATTENTE_NON_BLOQUANTE ; sans dossier, ce qui
 * depend du dossier). Meme regle pour la fiche KYC et pour le parcours en
 * questions (24 dec. 2026), qui liste ces lignes avant la decision.
 */
export function lignesBloquantes(avant: readonly EtapeVue[], avecDossier: boolean): { etape: EtapeKyc; ligne: LigneKyc }[] {
  return avant.flatMap((e) =>
    e.sections.flatMap((s) =>
      s.lignes
        .filter((l) => !(estVert(l.etat) || (l.etat === "en_attente" && !!l.detail && (ATTENTE_NON_BLOQUANTE.has(l.detail.code) || (!avecDossier && SANS_DOSSIER_CODES.has(l.detail.code))))))
        .map((ligne) => ({ etape: e.etape, ligne })),
    ),
  );
}

// ---------------------------------------------------------------------------
// Etape 4 : la decision
// ---------------------------------------------------------------------------

function etapeDecision(i: InstantKyc, avant: EtapeVue[]): { vue: EtapeVue; possible: boolean } {
  const ref = i.reference;
  const d = i.dossier;
  const resume = avant.map((e) =>
    ligne(`resume_${e.etape}`, e.aFaire ? (e.bloquants ? "bloquant" : "a_faire") : e.sections.flatMap((s) => s.lignes).some((l) => l.etat === "en_attente") ? "en_attente" : "fait", { code: e.aFaire ? "points_a_faire" : "complet", n: e.aFaire }, [{ genre: "lien", cle: "ouvrir", href: lienEtape(ref, e.etape), style: "secondaire" }]),
  );
  // « En attente » qui ne retient pas la decision : ce qui se calcule apres
  // elle (revue, conservation), une piece encore valide, et, pour un client
  // sans affaire, ce qui depend du dossier de conformite (la decision est
  // alors la validation du client, comme sur la fiche contact).
  const toutVert = lignesBloquantes(avant, !!d).length === 0;
  const possible = toutVert && (!d || !!d.niveau_risque);

  // B. Decision
  const decision: LigneKyc[] = [];
  const refuser: ActionKyc = { genre: "action", cle: "refuser", code: "refuser", style: "probleme" };
  if (d?.decision === "refuser") decision.push(ligne("decision", "bloquant", { code: "refuse", valeur: d.motif_refus ?? undefined, date: d.valide_le?.slice(0, 10) }, d.motif_refus === "sanctions_confirmee" ? [{ genre: "externe", cle: "ecrire_ministere", href: mailtoSanctions(ref) }] : []));
  else if (d?.decision === "suspendre") decision.push(ligne("decision", "en_attente", { code: "suspendu" }, [completer(partie(d, "H"))]));
  else if (d?.decision === "accepter" || d?.decision === "sous_conditions") decision.push(ligne("decision", "fait", { code: d.decision, date: d.valide_le?.slice(0, 10) }));
  else if (!d && i.valide_le) decision.push(ligne("decision", "fait", { code: "client_valide", date: i.valide_le.slice(0, 10) }));
  else decision.push(ligne("decision", "a_faire", { code: possible ? "a_decider" : "pas_tout_vert" }, possible ? [{ genre: "action", cle: "accepter", code: "accepter", style: "ok" }, refuser] : [refuser]));
  if (d) decision.push(i.valide_le ? ligne("client_valide", "fait", { code: "valide_le", date: i.valide_le.slice(0, 10) }) : ligne("client_valide", d.decision === "refuser" ? "sans_objet" : "a_faire", { code: "apres_accord" }));

  // C. Signatures du gerant (espace conformite) : nomination, politique, evaluation.
  const signatures = (["nomination", "politique", "evaluation"] as const).map((doc) => (i.signatures[doc] ? ligne(`signature_${doc}`, "fait", { code: "signe_le", date: i.signatures[doc]!.slice(0, 10) }) : ligne(`signature_${doc}`, "a_faire", { code: "a_signer" }, [{ genre: "signer", cle: "signer", document: doc }])));

  // D. Apres la decision
  const apres: LigneKyc[] = [];
  if (!d) apres.push(ligne("dossier_rempli", "en_attente", SANS_DOSSIER, lienSansDossier(i)));
  else {
    const restent = (Object.entries(d.etats) as [Lettre, EtatPartie][]).filter(([, e]) => e === "a_faire").length;
    apres.push(restent ? ligne("dossier_rempli", d.decision ? "a_faire" : "en_attente", { code: "parties_restantes", n: restent, ref: d.reference }, [{ genre: "lien", cle: "ouvrir_dossier", href: `/admin/conformite/dossiers/${d.reference}`, style: "secondaire" }]) : ligne("dossier_rempli", "auto", { code: "dossier_complet", ref: d.reference }, [{ genre: "lien", cle: "ouvrir_dossier", href: `/admin/conformite/dossiers/${d.reference}`, style: "secondaire" }]));
  }
  apres.push(i.affaire?.statut === "en_cours" ? ligne("controle_avant_acte", "auto", { code: "trente_jours" }) : ligne("controle_avant_acte", "sans_objet", { code: "aucune_affaire_en_cours" }));
  apres.push(d?.prochaine_revue ? ligne("revue", "auto", { code: "prevue", date: d.prochaine_revue }) : ligne("revue", "en_attente", { code: "apres_decision" }));
  apres.push(ligne("export_aed", "auto", { code: "registres" }, [{ genre: "lien", cle: "exporter", href: "/admin/conformite#registres", style: "secondaire" }]));

  // E. En cas de doute : alerte interne, puis declaration goAML si le doute demeure.
  const alerte = d ? `/admin/conformite/alertes/nouvelle?dossier=${d.reference}` : i.affaire ? `/admin/conformite/alertes/nouvelle?affaire=${i.affaire.reference}` : "/admin/conformite/alertes/nouvelle";
  const doute = [ligne("doute", "sans_objet", { code: "si_doute" }, [{ genre: "lien", cle: "alerte_interne", href: alerte, style: "probleme" }, { genre: "externe", cle: "goaml", href: LIEN_GOAML }])];

  return { vue: etape("decision", sections([["resume", resume], ["decision", decision], ["signatures", signatures], ["apres", apres], ["doute", doute]])), possible: possible && !d?.decision && !(!d && i.valide_le) };
}

/** Les 4 etapes, dans l'ordre. */
export function construireFicheKyc(i: InstantKyc): FicheKyc {
  const avant = [etapeClient(i), etapeControles(i), etapeDocuments(i)];
  const dec = etapeDecision(i, avant);
  const etapes = [...avant, dec.vue];
  return { etapes: ETAPES_KYC.map((e) => etapes.find((x) => x.etape === e)!), decisionPossible: dec.possible };
}

/**
 * Etats du dossier de conformite remplis d'apres la fiche (« Accepter ») :
 * A operation, B identite, C beneficiaires, D filtrage, E origine des fonds,
 * F risque, G vigilance renforcee. Seules les parties au vert passent a
 * « Fait » (ou « Sans objet ») ; rien n'est jamais remis a « A faire ».
 */
export function etatsDossierDepuisFiche(f: FicheKyc): Partial<Record<Lettre, EtatPartie>> {
  const sec = (e: EtapeKyc, cle: string) => f.etapes.find((x) => x.etape === e)?.sections.find((s) => s.cle === cle) ?? null;
  const etat = (...s: (SectionKyc | null)[]): EtatPartie | null => {
    const lignes = s.filter((x): x is SectionKyc => !!x).flatMap((x) => x.lignes);
    if (!lignes.length || !lignes.every((l) => estVert(l.etat))) return null;
    return lignes.every((l) => l.etat === "sans_objet") ? "sans_objet" : "fait";
  };
  const out: Partial<Record<Lettre, EtatPartie>> = {};
  const pose = (l: Lettre, e: EtatPartie | null) => {
    if (e) out[l] = e;
  };
  pose("A", etat(sec("client", "operation")));
  pose("B", etat(sec("client", "identite") ?? sec("client", "societe"), sec("client", "piece") ?? sec("client", "representants")));
  pose("C", sec("client", "beneficiaires") ? etat(sec("client", "beneficiaires")) : "sans_objet");
  pose("D", etat(sec("controles", "filtrage"), sec("controles", "ppe"), sec("controles", "presse")));
  pose("E", etat(sec("controles", "origine")));
  pose("F", etat(sec("controles", "risque")));
  pose("G", etat(sec("controles", "vigilance")));
  return out;
}

/** Etape a ouvrir par defaut : la premiere qui a encore des points a faire. */
export function premiereEtapeAFaire(f: FicheKyc): EtapeKyc {
  return f.etapes.find((e) => e.aFaire > 0)?.etape ?? "decision";
}
