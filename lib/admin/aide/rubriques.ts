// Textes des dix rubriques (28 dec. 2026) : phrase d'accueil et gestes du
// quotidien (page Premiers pas). Rangement : components/admin/admin-rubriques.ts.
import type { RubriqueId } from "@/components/admin/admin-rubriques";

export type Geste = { texte: string; href: string; lien: string };
export type AideRubrique = { but: string; gestes: readonly Geste[] };

export const AIDE_RUBRIQUES: Readonly<Record<RubriqueId, AideRubrique>> = {
  "rub.jour": {
    but: "Savoir en un coup d'œil ce qui t'attend aujourd'hui, et le cocher au fur et à mesure.",
    gestes: [
      { texte: "Le matin, lis les tâches du jour et coche celles qui sont faites.", href: "/admin", lien: "Ma journée" },
      { texte: "Relis le résumé de la veille : demandes, alertes, état du site.", href: "/admin/rapport-du-jour", lien: "Rapport du jour" },
    ],
  },
  "rub.biens": {
    but: "Gérer les biens que nous vendons ou louons : annonces du site, biens discrets, ventes réalisées et documents.",
    gestes: [
      { texte: "Ajoute un bien ou corrige son annonce, ses photos et son prix.", href: "/admin/properties", lien: "Biens en vente" },
      { texte: "Réponds aux personnes qui demandent l'accès à un bien discret.", href: "/admin/offmarket/requests", lien: "Demandes off-market" },
      { texte: "Note une vente terminée pour qu'elle serve de comparaison.", href: "/admin/ventes-realisees", lien: "Ventes réalisées" },
    ],
  },
  "rub.clients": {
    but: "Retrouver chaque personne qui nous a contactés et savoir quoi faire ensuite avec elle.",
    gestes: [
      { texte: "Ouvre les nouvelles demandes et réponds-leur.", href: "/admin/leads", lien: "Leads" },
      { texte: "Note la prochaine action sur la fiche de chaque contact.", href: "/admin/contacts", lien: "Contacts" },
      { texte: "Rappelle les vendeurs qui attendent un appel.", href: "/admin/vendeurs", lien: "Vendeurs" },
    ],
  },
  "rub.estimations": {
    but: "Traiter les demandes d'estimation, suivre les visites et leur facture, et transformer un vendeur en mandat.",
    gestes: [
      { texte: "Envoie l'avis de valeur sous 24\u00a0heures (48\u00a0heures le week-end).", href: "/admin/estimations", lien: "Estimations" },
      { texte: "Suis les demandes de mandat reçues par le site.", href: "/admin/mandats", lien: "Mandats" },
    ],
  },
  "rub.affaires": {
    but: "Suivre les ventes et les locations en cours jusqu'à la signature, puis la rémunération.",
    gestes: [
      { texte: "Regarde ce qui manque dans chaque affaire avant la date du compromis.", href: "/admin/affaires", lien: "Affaires" },
      { texte: "Calcule la rémunération d'une vente.", href: "/admin/remuneration", lien: "Rémunération" },
    ],
  },
  "rub.reseaux": {
    but: "Préparer, valider et publier nos posts, puis voir combien de demandes ils apportent.",
    gestes: [
      { texte: "Relis une publication, valide-la, puis partage-la.", href: "/admin/reseaux", lien: "Réseaux sociaux" },
      { texte: "Coche les étapes des publications de la semaine.", href: "/admin/reseaux/semaine", lien: "Semaine" },
      { texte: "Regarde quelles publications amènent des demandes.", href: "/admin/reseaux-leads", lien: "Réseaux et leads" },
    ],
  },
  "rub.site": {
    but: "Tenir à jour ce que les visiteurs lisent sur le site : textes, articles, villes, questions et avis.",
    gestes: [
      { texte: "Écris ou corrige un article du Journal.", href: "/admin/blog", lien: "Journal (articles)" },
      { texte: "Relis les nouveaux avis clients.", href: "/admin/reviews", lien: "Avis clients" },
      { texte: "Regarde les questions auxquelles Eléna n'a pas su répondre.", href: "/admin/elena-questions", lien: "Questions d'Eléna" },
    ],
  },
  "rub.emails": {
    but: "Écrire à plusieurs clients à la fois, garder de bons modèles et une signature à jour.",
    gestes: [
      { texte: "Prépare un envoi et vérifie la liste des destinataires avant de l'envoyer.", href: "/admin/emails", lien: "E-mails clients" },
      { texte: "Copie la signature à jour dans ta messagerie.", href: "/admin/emails/signature", lien: "Signature" },
    ],
  },
  "rub.conformite": {
    but: "Respecter la loi contre le blanchiment : vérifier les clients, garder les preuves et tenir les registres.",
    gestes: [
      { texte: "Complète le dossier KYC d'un client avant de signer.", href: "/admin/conformite/dossiers", lien: "Dossiers KYC" },
      { texte: "Regarde ce qui est à jour et ce qui manque.", href: "/admin/conformite", lien: "Espace conformité" },
    ],
  },
  "rub.reglages": {
    but: "Voir comment va le site, protéger ton compte et changer les réglages.",
    gestes: [
      { texte: "Regarde d'où viennent les visiteurs.", href: "/admin/trafic", lien: "Trafic et référencement" },
      { texte: "Vérifie que chaque connexion est bien la tienne.", href: "/admin/connexions", lien: "Connexions" },
      { texte: "Change ton mot de passe ou ajoute un appareil.", href: "/admin/securite", lien: "Mot de passe et appareils" },
    ],
  },
};
