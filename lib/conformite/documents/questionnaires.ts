// Chantier 2A (dec. 2026) : contenu des deux questionnaires client
// (modele 01 personne physique, modele 02 societe), decrit en blocs puis
// rendu en PDF a remplir et en Word. Les listes fermees sont des cases a
// cocher ; les valeurs connues du CRM sont deja remplies.
import type { Bloc, Champ, Document, Option } from "@/lib/conformite/documents/modele";
import type { Textes } from "@/lib/conformite/documents/textes-fr";
import type { TypeAffaire } from "@/lib/conformite/listes";

export type RolePrincipal = "vendeur" | "acquereur" | "bailleur" | "locataire";
export const ROLES_PRINCIPAUX: RolePrincipal[] = ["vendeur", "acquereur", "bailleur", "locataire"];

/** Valeurs deja connues, reprises du CRM (jamais envoyees a une IA). */
export type Prerempli = {
  langue: "fr" | "en" | "de";
  referenceAffaire: string | null;
  role: RolePrincipal | null;
  identite: {
    nom?: string | null;
    prenom?: string | null;
    dateNaissance?: string | null;
    lieuNaissance?: string | null;
    nationalite?: string | null;
    adresse?: string | null;
    telephone?: string | null;
    email?: string | null;
  };
  /**
   * Lignes du bien, deja ecrites (documents exacts, dec. 2026) : adresse
   * complete, prix, « signe le 09/12/2026 », « au plus tard le 29/01/2027 »,
   * ou « a preciser ». La commune seule n'est jamais une adresse.
   */
  bien: { adresse?: string | null; prix?: string | null; compromis?: string | null; acte?: string | null; notaire?: string | null; typeAffaire?: TypeAffaire | null };
  /** Locataire sans affaire (pack du contact) : loyer de 10 000 € ou plus ? null : inconnu. */
  loyerEleve?: boolean | null;
};

const ouiNon = (t: Textes): Option[] => [
  { code: "oui", libelle: t.commun.oui },
  { code: "non", libelle: t.commun.non },
];

function rolesOptions(t: Textes): Option[] {
  return ROLES_PRINCIPAUX.map((r) => ({ code: r, libelle: t.commun.roles[r] }));
}

function enTete(t: Textes, p: Prerempli, titre: string, sousTitre: string, pourquoi: string): Bloc[] {
  const blocs: Bloc[] = [
    { t: "titre", texte: titre },
    { t: "sous_titre", texte: sousTitre },
  ];
  if (p.referenceAffaire) blocs.push({ t: "paragraphe", texte: `${t.commun.reference} : ${p.referenceAffaire}`, petit: true });
  blocs.push({ t: "encadre", texte: pourquoi });
  return blocs;
}

function signature(t: Textes, prefixe: string, nomFonction?: string): Bloc {
  const champs: Champ[] = [];
  if (nomFonction) champs.push({ id: `${prefixe}_nom_fonction`, libelle: nomFonction });
  champs.push({ id: `${prefixe}_lieu_date`, libelle: t.commun.lieuDate }, { id: `${prefixe}_signature`, libelle: t.commun.signature, lignes: 3 });
  return { t: "champs", colonnes: 1, champs };
}

function tableauSources(t: Textes, id: string, sources: string[][]): Bloc {
  return {
    t: "tableau",
    id,
    colonnes: [
      { libelle: "", largeur: 6, type: "case" },
      { libelle: t.commun.sourceFonds, largeur: 34, type: "fixe" },
      { libelle: t.commun.montant, largeur: 22, type: "texte" },
      { libelle: t.commun.justificatif, largeur: 38, type: "fixe" },
    ],
    lignes: sources.map(([s, j]) => [null, s, null, j]),
  };
}

/** Numerotation continue des sections retenues (jamais de trou). */
function numeroteur() {
  let n = 0;
  return (texte: string): Bloc => ({ t: "section", texte: `${++n}. ${texte}` });
}

type Lecture = { generique: boolean; achat: boolean; vente: boolean; bailleur: boolean; locataire: boolean; location: boolean; origineLoyer: boolean | null };

/**
 * Ce que le questionnaire contient selon le role. Sans role (modele vierge
 * de l'Espace conformite) : toutes les sections, avec les titres « Si vous
 * achetez », « Si vous vendez ». Locataire : origine des fonds seulement
 * pour un loyer de 10 000 € ou plus (null : loyer inconnu, section annoncee
 * sous condition).
 */
function lecture(p: Prerempli): Lecture {
  const r = p.role;
  const location = r === "bailleur" || r === "locataire" || (p.bien.typeAffaire !== undefined && p.bien.typeAffaire !== null && p.bien.typeAffaire !== "vente");
  return {
    generique: r === null,
    achat: r === "acquereur",
    vente: r === "vendeur",
    bailleur: r === "bailleur",
    locataire: r === "locataire",
    location,
    origineLoyer: r !== "locataire" ? false : p.bien.typeAffaire === "location_10000_plus" ? true : p.bien.typeAffaire === "location_inferieure" ? false : (p.loyerEleve ?? null),
  };
}

function libellePrix(t: Textes, l: Lecture, p: Prerempli): string {
  if (p.bien.typeAffaire === "vente" || l.achat || l.vente) return t.operation.prixVente;
  if (l.location) return t.operation.loyer;
  return t.operation.prixOuLoyer;
}

/** Lignes exactes du bien : adresse complete, prix ou loyer, compromis et acte (ou bail et entree), notaire. */
function champsBien(t: Textes, l: Lecture, p: Prerempli, extra: Champ[] = []): Champ[] {
  const b = p.bien;
  const champs: Champ[] = [
    { id: "bien_adresse", libelle: t.operation.adresse, valeur: b.adresse, lignes: 2 },
    { id: "bien_prix", libelle: libellePrix(t, l, p), valeur: b.prix },
    ...extra,
  ];
  if (l.generique && !b.typeAffaire) {
    champs.push({ id: "bien_compromis", libelle: `${t.operation.compromis} / ${t.operation.bail}`, valeur: b.compromis }, { id: "bien_acte", libelle: `${t.operation.acte} / ${t.operation.entree}`, valeur: b.acte });
  } else if (l.location) {
    champs.push({ id: "bien_compromis", libelle: t.operation.bail, valeur: b.compromis }, { id: "bien_acte", libelle: t.operation.entree, valeur: b.acte });
  } else {
    champs.push({ id: "bien_compromis", libelle: t.operation.compromis, valeur: b.compromis }, { id: "bien_acte", libelle: t.operation.acte, valeur: b.acte });
  }
  if (!l.location || l.generique) champs.push({ id: "bien_notaire", libelle: t.operation.notaire, valeur: b.notaire });
  return champs;
}

const options = (o: Record<string, string>): Option[] => Object.entries(o).map(([code, libelle]) => ({ code, libelle }));

function roleCoche(t: Textes, question: string, p: Prerempli): Bloc {
  return p.role
    ? { t: "paragraphe", texte: `${question} ${t.commun.roles[p.role]}`, gras: true }
    : { t: "choix", id: "role", question, options: rolesOptions(t), coches: [] };
}

export function questionnairePersonne(t: Textes, p: Prerempli): Document {
  const q = t.pp;
  const r = t.selonRole;
  const i = p.identite;
  const l = lecture(p);
  const sec = numeroteur();
  const sousTitre = p.role ? `${r.ppSousTitre} : ${t.commun.roles[p.role].toLowerCase()}` : q.sousTitre;
  const blocs: Bloc[] = [
    ...enTete(t, p, q.titre, sousTitre, q.pourquoi),
    { t: "paragraphe", texte: q.duree, petit: true },
    sec(q.s1),
    roleCoche(t, l.generique ? q.vousEtes : r.vousEtes, p),
    {
      t: "champs",
      champs: [
        { id: "nom_naissance", libelle: q.champs.nomNaissance, valeur: i.nom },
        { id: "nom_usage", libelle: q.champs.nomUsage },
        { id: "prenoms", libelle: q.champs.prenoms, valeur: i.prenom },
        { id: "date_naissance", libelle: q.champs.dateNaissance, valeur: i.dateNaissance },
        { id: "lieu_naissance", libelle: q.champs.lieuNaissance, valeur: i.lieuNaissance },
        { id: "nationalites", libelle: q.champs.nationalites, valeur: i.nationalite },
        { id: "adresse", libelle: q.champs.adresse, valeur: i.adresse, lignes: 2 },
        { id: "pays_fiscal", libelle: q.champs.paysFiscal },
        { id: "telephone", libelle: q.champs.telephone, valeur: i.telephone },
        { id: "email", libelle: q.champs.email, valeur: i.email },
        { id: "profession", libelle: q.champs.profession },
        { id: "employeur", libelle: q.champs.employeur },
      ],
    },
    { t: "choix", id: "propre_compte", question: q.propreCompte, options: ouiNon(t), precision: { id: "propre_compte_pour", libelle: q.propreCompteNon } },
    { t: "choix", id: "procuration", question: q.procuration, options: ouiNon(t), precision: { id: "procuration_qui", libelle: q.procurationOui } },
    sec(q.s2),
    { t: "champs", champs: champsBien(t, l, p) },
  ];
  // Usage prevu : acquereur (et investisseur) seulement.
  if (l.achat || l.generique) blocs.push({ t: "choix", id: "usage", question: q.usage, options: options(q.usages) });

  if (l.achat || l.generique) {
    blocs.push(
      sec(l.generique ? q.s3 : r.financement),
      { t: "paragraphe", texte: l.generique ? q.s3Intro : r.financementIntro, petit: true },
      tableauSources(t, "sources", q.sources),
      sec(l.generique ? q.s4 : r.paiement),
      { t: "champs", champs: [{ id: "banque", libelle: q.banque }, { id: "pays_banque", libelle: q.paysBanque }] },
      { t: "choix", id: "titulaire", question: l.generique ? q.titulaire : r.comptePaie, options: ouiNon(t), precision: { id: "titulaire_autre", libelle: l.generique ? q.titulaireNon : r.comptePaieNon } },
      { t: "choix", id: "tiers", question: q.tiers, options: ouiNon(t), precision: { id: "tiers_qui", libelle: q.tiersOui } },
      { t: "choix", id: "especes", question: q.especes, options: ouiNon(t), precision: { id: "especes_detail", libelle: t.commun.precisez } },
    );
  }

  if (l.vente) {
    blocs.push(
      sec(r.bienVendu),
      { t: "champs", champs: [{ id: "proprietaire_depuis", libelle: r.proprietaireDepuis }, { id: "coproprietaires", libelle: r.coproprietaires }] },
      { t: "choix", id: "acquisition", question: r.acquis, options: options(q.acquisitions) },
      { t: "choix", id: "titre_joint", question: r.titreJoint, options: ouiNon(t) },
      { t: "choix", id: "pret_en_cours", question: r.pret, options: ouiNon(t), precision: { id: "pret_banque", libelle: r.pretOui } },
      { t: "choix", id: "compte_vendeur", question: r.compteRecoit, options: ouiNon(t), precision: { id: "compte_vendeur_autre", libelle: r.compteRecoitNon } },
      { t: "choix", id: "occupation", question: r.occupationActe, options: options(r.occupations) },
    );
  } else if (l.generique) {
    blocs.push(
      sec(q.s5),
      { t: "choix", id: "acquisition", question: q.acquis, options: options(q.acquisitions) },
      { t: "champs", champs: [{ id: "annee_acquisition", libelle: q.anneeAcquisition }, { id: "coproprietaires", libelle: q.coproprietaires }] },
      { t: "choix", id: "compte_vendeur", question: q.compteVendeur, options: ouiNon(t), precision: { id: "compte_vendeur_autre", libelle: q.compteVendeurNon } },
    );
  }

  if (l.bailleur) {
    blocs.push(
      sec(r.bienLoue),
      { t: "champs", colonnes: 1, champs: [{ id: "proprietaire_depuis", libelle: r.proprietaireDepuis }] },
      { t: "choix", id: "titre_joint", question: r.titreJoint, options: ouiNon(t) },
      { t: "choix", id: "occupation", question: r.occupationBail, options: options(r.occupations) },
    );
  }

  if (l.locataire) {
    blocs.push(
      sec(r.revenusLocataire),
      { t: "choix", id: "revenus_mensuels", question: r.revenusMensuels, options: options(r.tranchesMensuelles) },
      { t: "choix", id: "garant", question: r.garant, options: ouiNon(t), precision: { id: "garant_qui", libelle: r.garantOui } },
    );
    if (l.origineLoyer !== false) {
      blocs.push(
        sec(l.origineLoyer ? r.origineLoyer : r.origineLoyerSiEleve),
        { t: "paragraphe", texte: l.origineLoyer ? r.origineLoyerIntro : r.financementIntro, petit: true },
        tableauSources(t, "sources", q.sources),
      );
    }
  }

  // Situation : revenus annuels (achat, vente), fonctions publiques (tous), patrimoine (achat).
  blocs.push(sec(l.generique ? q.s6 : r.situation));
  if (l.generique || l.achat || l.vente) blocs.push({ t: "choix", id: "revenus", question: q.revenus, options: options(q.tranches) });
  blocs.push({ t: "choix", id: "ppe", question: q.ppe, options: ouiNon(t), precision: { id: "ppe_detail", libelle: q.ppeOui } });
  if (l.achat || l.generique) {
    blocs.push({ t: "paragraphe", texte: l.generique ? q.patrimoine : r.patrimoine }, { t: "champs", colonnes: 1, champs: [{ id: "patrimoine", libelle: t.commun.precisions, lignes: 4 }] });
  }
  blocs.push(sec(q.s7), { t: "paragraphe", texte: q.declaration }, signature(t, "client"), { t: "paragraphe", texte: q.cadre, petit: true });
  return { titre: q.titre, langue: p.langue, blocs };
}

export function questionnaireSociete(t: Textes, p: Prerempli & { societe?: { denomination?: string | null; siege?: string | null; telephone?: string | null; email?: string | null } }): Document {
  const q = t.soc;
  const r = t.selonRole;
  const s = p.societe ?? {};
  const l = lecture(p);
  const sec = numeroteur();
  const pouvoirs: Option[] = [
    { code: "statuts", libelle: q.dirigeants.statuts },
    { code: "decision", libelle: q.dirigeants.decision },
    { code: "procuration", libelle: q.dirigeants.procuration },
  ];
  const sousTitre = p.role ? `${r.socSousTitre} : ${t.commun.roles[p.role].toLowerCase()}` : q.sousTitre;
  const blocs: Bloc[] = [
    ...enTete(t, p, q.titre, sousTitre, q.pourquoi),
    sec(q.s1),
    roleCoche(t, l.generique ? q.laSocieteEst : r.laSocieteEst, p),
    {
      t: "champs",
      champs: [
        { id: "denomination", libelle: q.champs.denomination, valeur: s.denomination },
        { id: "forme", libelle: q.champs.forme },
        { id: "rcs", libelle: q.champs.rcs },
        { id: "constitution", libelle: q.champs.constitution },
        { id: "siege", libelle: q.champs.siege, valeur: s.siege, lignes: 2 },
        { id: "adresse_activite", libelle: q.champs.adresseActivite, lignes: 2 },
        { id: "activite", libelle: q.champs.activite },
        { id: "site", libelle: q.champs.site },
        { id: "telephone", libelle: q.champs.telephone, valeur: s.telephone },
        { id: "email", libelle: q.champs.email, valeur: s.email },
        { id: "groupe", libelle: q.champs.groupe },
        { id: "pays_fiscal", libelle: q.champs.paysFiscal },
      ],
    },
    { t: "choix", id: "cotee", question: q.cotee, options: ouiNon(t), precision: { id: "cotee_laquelle", libelle: q.coteeOui } },
    // Tableau ajoute (chantier 2A) : dirigeants et signataires.
    sec(q.s2),
    { t: "paragraphe", texte: q.s2Intro, petit: true },
    {
      t: "tableau",
      id: "dirigeants",
      colonnes: [
        { libelle: q.dirigeants.nom, largeur: 34, type: "texte" },
        { libelle: q.dirigeants.fonction, largeur: 24, type: "texte" },
        ...pouvoirs.map((o) => ({ libelle: `${q.dirigeants.signature} : ${o.libelle}`, largeur: 14, type: "case" as const })),
      ],
      lignes: Array.from({ length: 4 }, () => [null, null, null, null, null]),
    },
    // Tableau ajoute (chantier 2A) : beneficiaires effectifs.
    sec(q.s3),
    { t: "paragraphe", texte: q.s3Intro, petit: true },
    {
      t: "tableau",
      id: "beneficiaires",
      colonnes: [
        { libelle: q.beneficiaires.nom, largeur: 24, type: "texte" },
        { libelle: q.beneficiaires.naissance, largeur: 13, type: "texte" },
        { libelle: q.beneficiaires.nationalite, largeur: 19, type: "texte" },
        { libelle: q.beneficiaires.pourcentage, largeur: 11, type: "texte" },
        // Type de controle : cases de la liste fermee TYPES_CONTROLE
        // (capital, droits_vote, autre_controle), jamais de texte libre.
        { libelle: `${q.beneficiaires.controle} : ${q.beneficiaires.controleCapital}`, largeur: 11, type: "case" },
        { libelle: `${q.beneficiaires.controle} : ${q.beneficiaires.controleVotes}`, largeur: 11, type: "case" },
        { libelle: `${q.beneficiaires.controle} : ${q.beneficiaires.controleAutre}`, largeur: 11, type: "case" },
      ],
      lignes: Array.from({ length: 4 }, () => [null, null, null, null, null, null, null]),
    },
    { t: "paragraphe", texte: q.typesControle, petit: true },
    { t: "choix", id: "detenue", question: q.detenue, options: ouiNon(t), precision: { id: "detenue_detail", libelle: q.detenueOui } },
    { t: "choix", id: "fiducie", question: q.fiducie, options: ouiNon(t), precision: { id: "fiducie_detail", libelle: q.fiducieOui } },
    sec(q.s4),
    { t: "champs", champs: champsBien(t, l, p, [{ id: "raison", libelle: q.operation.raison }, { id: "decision_interne", libelle: q.operation.decision }]) },
  ];

  // Societe locataire (15 dec. 2026) : garantie et capacite financiere, en listes fermees.
  if (l.locataire) {
    blocs.push(
      sec(r.garantieSoc),
      { t: "choix", id: "garantie", question: r.garantieProposee, options: options(r.garanties) },
      { t: "choix", id: "justificatifs_financiers", question: r.justificatifsFinanciers, options: options(r.justificatifsListe), precision: { id: "justificatif_autre", libelle: r.justificatifAutre } },
    );
  }

  // Financement : achat (et modele vierge) ; location : origine des fonds pour un loyer de 10 000 € ou plus.
  if (l.achat || l.generique) {
    blocs.push(
      sec(l.generique ? q.s5 : r.financement),
      { t: "paragraphe", texte: q.s5Intro, petit: true },
      tableauSources(t, "sources", q.sources),
      { t: "champs", champs: [{ id: "banque", libelle: q.banque }, { id: "pays_banque", libelle: q.paysBanque }] },
    );
    if (!l.generique) blocs.push({ t: "choix", id: "titulaire", question: r.comptePaieSoc, options: ouiNon(t), precision: { id: "titulaire_autre", libelle: r.comptePaieNon } });
    blocs.push({ t: "choix", id: "tiers", question: q.tiers, options: ouiNon(t), precision: { id: "tiers_qui", libelle: q.tiersOui } });
  } else if (l.locataire && l.origineLoyer !== false) {
    blocs.push(
      sec(l.origineLoyer ? r.origineLoyer : r.origineLoyerSiEleve),
      { t: "paragraphe", texte: l.origineLoyer ? r.origineLoyerIntro : q.s5Intro, petit: true },
      tableauSources(t, "sources", q.sources),
    );
  }

  if (l.vente) {
    blocs.push(
      sec(r.bienVenduSoc),
      { t: "champs", champs: [{ id: "proprietaire_depuis", libelle: r.proprietaireDepuis }, { id: "coproprietaires", libelle: r.coproprietaires }] },
      { t: "choix", id: "acquisition", question: r.acquis, options: options(t.pp.acquisitions) },
      { t: "choix", id: "titre_joint", question: r.titreJoint, options: ouiNon(t) },
      { t: "choix", id: "pret_en_cours", question: r.pret, options: ouiNon(t), precision: { id: "pret_banque", libelle: r.pretOui } },
      { t: "choix", id: "compte_societe", question: r.compteRecoitSoc, options: ouiNon(t), precision: { id: "compte_autre", libelle: r.compteRecoitNon } },
      { t: "choix", id: "occupation", question: r.occupationActe, options: options(r.occupations) },
    );
  } else if (l.bailleur) {
    blocs.push(
      sec(r.bienLoueSoc),
      { t: "champs", colonnes: 1, champs: [{ id: "proprietaire_depuis", libelle: r.proprietaireDepuis }] },
      { t: "choix", id: "titre_joint", question: r.titreJoint, options: ouiNon(t) },
      { t: "choix", id: "occupation", question: r.occupationBail, options: options(r.occupations) },
    );
  } else if (l.generique) {
    blocs.push(
      sec(q.s6),
      { t: "champs", champs: [{ id: "annee_acquisition", libelle: q.anneeAcquisition }, { id: "mode_acquisition", libelle: q.modeAcquisition }] },
      { t: "choix", id: "compte_societe", question: q.compte, options: ouiNon(t), precision: { id: "compte_autre", libelle: q.compteNon } },
    );
  }

  blocs.push(
    sec(q.s7),
    { t: "choix", id: "ppe", question: q.ppe, options: ouiNon(t), precision: { id: "ppe_detail", libelle: q.ppeOui } },
    sec(q.s8),
    { t: "paragraphe", texte: q.declaration },
    signature(t, "representant", q.nomFonction),
    { t: "paragraphe", texte: q.cadre, petit: true },
  );
  return { titre: q.titre, langue: p.langue, blocs };
}
