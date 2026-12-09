// Chantier 2A (dec. 2026) : contenu des deux questionnaires client
// (modele 01 personne physique, modele 02 societe), decrit en blocs puis
// rendu en PDF a remplir et en Word. Les listes fermees sont des cases a
// cocher ; les valeurs connues du CRM sont deja remplies.
import type { Bloc, Champ, Document, Option } from "@/lib/conformite/documents/modele";
import type { Textes } from "@/lib/conformite/documents/textes-fr";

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
  bien: { adresse?: string | null; prix?: string | null; date?: string | null; notaire?: string | null };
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

export function questionnairePersonne(t: Textes, p: Prerempli): Document {
  const q = t.pp;
  const i = p.identite;
  const blocs: Bloc[] = [
    ...enTete(t, p, q.titre, q.sousTitre, q.pourquoi),
    { t: "paragraphe", texte: q.duree, petit: true },
    { t: "section", texte: q.s1 },
    { t: "choix", id: "role", question: q.vousEtes, options: rolesOptions(t), coches: p.role ? [p.role] : [] },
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
    { t: "section", texte: q.s2 },
    {
      t: "champs",
      champs: [
        { id: "bien_adresse", libelle: q.bien.adresse, valeur: p.bien.adresse },
        { id: "bien_prix", libelle: q.bien.prix, valeur: p.bien.prix },
        { id: "bien_date", libelle: q.bien.date, valeur: p.bien.date },
        { id: "bien_notaire", libelle: q.bien.notaire, valeur: p.bien.notaire },
      ],
    },
    { t: "choix", id: "usage", question: q.usage, options: Object.entries(q.usages).map(([code, libelle]) => ({ code, libelle })) },
    { t: "section", texte: q.s3 },
    { t: "paragraphe", texte: q.s3Intro, petit: true },
    tableauSources(t, "sources", q.sources),
    { t: "section", texte: q.s4 },
    { t: "champs", champs: [{ id: "banque", libelle: q.banque }, { id: "pays_banque", libelle: q.paysBanque }] },
    { t: "choix", id: "titulaire", question: q.titulaire, options: ouiNon(t), precision: { id: "titulaire_autre", libelle: q.titulaireNon } },
    { t: "choix", id: "tiers", question: q.tiers, options: ouiNon(t), precision: { id: "tiers_qui", libelle: q.tiersOui } },
    { t: "choix", id: "especes", question: q.especes, options: ouiNon(t), precision: { id: "especes_detail", libelle: t.commun.precisez } },
    { t: "section", texte: q.s5 },
    { t: "choix", id: "acquisition", question: q.acquis, options: Object.entries(q.acquisitions).map(([code, libelle]) => ({ code, libelle })) },
    { t: "champs", champs: [{ id: "annee_acquisition", libelle: q.anneeAcquisition }, { id: "coproprietaires", libelle: q.coproprietaires }] },
    { t: "choix", id: "compte_vendeur", question: q.compteVendeur, options: ouiNon(t), precision: { id: "compte_vendeur_autre", libelle: q.compteVendeurNon } },
    { t: "section", texte: q.s6 },
    { t: "choix", id: "revenus", question: q.revenus, options: Object.entries(q.tranches).map(([code, libelle]) => ({ code, libelle })) },
    { t: "choix", id: "ppe", question: q.ppe, options: ouiNon(t), precision: { id: "ppe_detail", libelle: q.ppeOui } },
    { t: "paragraphe", texte: q.patrimoine },
    { t: "champs", colonnes: 1, champs: [{ id: "patrimoine", libelle: t.commun.precisions, lignes: 4 }] },
    { t: "section", texte: q.s7 },
    { t: "paragraphe", texte: q.declaration },
    signature(t, "client"),
    { t: "paragraphe", texte: q.cadre, petit: true },
  ];
  return { titre: q.titre, langue: p.langue, blocs };
}

export function questionnaireSociete(t: Textes, p: Prerempli & { societe?: { denomination?: string | null; siege?: string | null; telephone?: string | null; email?: string | null } }): Document {
  const q = t.soc;
  const s = p.societe ?? {};
  const pouvoirs: Option[] = [
    { code: "statuts", libelle: q.dirigeants.statuts },
    { code: "decision", libelle: q.dirigeants.decision },
    { code: "procuration", libelle: q.dirigeants.procuration },
  ];
  const blocs: Bloc[] = [
    ...enTete(t, p, q.titre, q.sousTitre, q.pourquoi),
    { t: "section", texte: q.s1 },
    { t: "choix", id: "role", question: q.laSocieteEst, options: rolesOptions(t), coches: p.role ? [p.role] : [] },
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
    { t: "section", texte: q.s2 },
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
    { t: "section", texte: q.s3 },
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
    { t: "section", texte: q.s4 },
    {
      t: "champs",
      champs: [
        { id: "bien_adresse", libelle: q.operation.adresse, valeur: p.bien.adresse },
        { id: "bien_prix", libelle: q.operation.prix, valeur: p.bien.prix },
        { id: "raison", libelle: q.operation.raison },
        { id: "decision_interne", libelle: q.operation.decision },
        { id: "bien_date", libelle: q.operation.date, valeur: p.bien.date },
        { id: "bien_notaire", libelle: q.operation.notaire, valeur: p.bien.notaire },
      ],
    },
    { t: "section", texte: q.s5 },
    { t: "paragraphe", texte: q.s5Intro, petit: true },
    tableauSources(t, "sources", q.sources),
    { t: "champs", champs: [{ id: "banque", libelle: q.banque }, { id: "pays_banque", libelle: q.paysBanque }] },
    { t: "choix", id: "tiers", question: q.tiers, options: ouiNon(t), precision: { id: "tiers_qui", libelle: q.tiersOui } },
    { t: "section", texte: q.s6 },
    { t: "champs", champs: [{ id: "annee_acquisition", libelle: q.anneeAcquisition }, { id: "mode_acquisition", libelle: q.modeAcquisition }] },
    { t: "choix", id: "compte_societe", question: q.compte, options: ouiNon(t), precision: { id: "compte_autre", libelle: q.compteNon } },
    { t: "section", texte: q.s7 },
    { t: "choix", id: "ppe", question: q.ppe, options: ouiNon(t), precision: { id: "ppe_detail", libelle: q.ppeOui } },
    { t: "section", texte: q.s8 },
    { t: "paragraphe", texte: q.declaration },
    signature(t, "representant", q.nomFonction),
    { t: "paragraphe", texte: q.cadre, petit: true },
  ];
  return { titre: q.titre, langue: p.langue, blocs };
}
