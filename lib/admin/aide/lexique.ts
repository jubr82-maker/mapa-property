// Lexique du back-office (28 dec. 2026) : les mots du metier et de l'outil, en
// francais simple. `cle` : ancre de la page /admin/lexique, ne jamais la
// changer (les pages d'aide y renvoient). Les tarifs de la visite se changent
// dans l'admin : jamais recopies ici (audit I213). Les taux des mandats sont
// ceux de lib/legal/honoraires.ts, compares par scripts/test-audit-8-restes.mts.
export type MotDuLexique = { cle: string; mot: string; definition: string; lien?: { href: string; texte: string } };

const mots: MotDuLexique[] = [
  { cle: "affaire", mot: "Affaire", definition: "Une vente ou une location en cours, avec son bien, ses parties (vendeur, acquéreur, bailleur, locataire) et ses pièces à réunir.", lien: { href: "/admin/affaires", texte: "Ouvrir les affaires" } },
  { cle: "avis-de-valeur", mot: "Avis de valeur", definition: "Le prix que nous donnons pour un bien après une demande en ligne. Il est gratuit et envoyé sous 24\u00a0heures (48\u00a0heures le week-end). Ce n'est ni une visite ni un rapport écrit.", lien: { href: "/admin/estimations", texte: "Ouvrir les estimations" } },
  { cle: "badge", mot: "Badge (pastille)", definition: "Le petit rond cuivre avec un chiffre, dans le menu. Il compte ce qui attend une action de ta part. Il disparaît quand tout est traité." },
  { cle: "bellegen-akt", mot: "Bëllegen Akt", definition: "Un crédit d'impôt sur les droits d'enregistrement, pour l'achat de sa résidence principale au Luxembourg. Loi votée le 17 décembre 2026 : 45\u00a0000\u00a0€ par acquéreur, avec effet au 16 juillet 2026, applicable dès sa publication." },
  { cle: "convenance", mot: "Estimation de convenance", definition: "Une évaluation à un motif précis, sans projet de vente : succession, séparation ou dossier bancaire. L'avis de valeur en ligne est gratuit pour tous. La visite et le rapport écrit détaillé sont payants, toujours + TVA 17\u00a0%, et entièrement déduits de nos honoraires si le client vend ensuite avec nous. Les tarifs en vigueur sont dans les réglages des prix. Un immeuble, un terrain, un commerce ou un bureau est sur devis.", lien: { href: "/admin/reglages-prix", texte: "Ouvrir les réglages des prix" } },
  { cle: "estimation-de-vente", mot: "Estimation de vente", definition: "Le client pense vendre. L'avis de valeur en ligne est gratuit, et la visite est gratuite et sans engagement." },
  { cle: "espace-vendeur", mot: "Espace vendeur", definition: "Une page privée du site où un vendeur suit la vente de son bien. Il l'ouvre avec un lien personnel que tu lui donnes. Il n'a jamais accès au back-office." },
  { cle: "ht", mot: "HT", definition: "Hors taxe : le prix avant la TVA. Nos honoraires sont toujours annoncés HT, avec la mention « + TVA 17\u00a0% »." },
  { cle: "kyc", mot: "KYC", definition: "De l'anglais « connaître son client ». Ce sont les vérifications que la loi contre le blanchiment demande avant une affaire : identité, origine de l'argent, listes de sanctions.", lien: { href: "/admin/conformite/dossiers", texte: "Ouvrir les dossiers KYC" } },
  { cle: "lead", mot: "Lead (demande)", definition: "Une personne qui nous a écrit par un formulaire du site ou en parlant à Eléna, l'assistante du site. Ce n'est pas encore un client.", lien: { href: "/admin/leads", texte: "Ouvrir les demandes" } },
  { cle: "lien-court", mot: "Lien court", definition: "Une adresse courte de notre site qui mène à une page plus longue. Elle est facile à écrire dans une publication ou un message. Les clics sont comptés, jamais le nom des personnes." },
  { cle: "lien-suivi", mot: "Lien suivi", definition: "Un lien vers le site avec une petite étiquette à la fin. Elle dit de quelle publication vient la visite. Elle ne contient aucun nom ni aucune donnée personnelle." },
  { cle: "mandat-autonome", mot: "Mandat autonome", definition: "Le vendeur s'occupe lui-même de sa vente. Nous l'aidons sur la partie juridique et chez le notaire. Honoraires : 1\u00a0% HT du prix net vendeur." },
  { cle: "mandat-exclusif", mot: "Mandat exclusif", definition: "Le vendeur confie la vente à MAPA Property seulement. Honoraires : 3\u00a0% HT du prix net vendeur." },
  { cle: "mandat-de-recherche", mot: "Mandat de recherche", definition: "Un acquéreur nous charge de trouver un bien pour lui. Au Luxembourg, la recherche est gratuite, uniquement avec un mandat exclusif : 3\u00a0% à 5\u00a0% HT du prix d'acquisition, dus à l'acte. En Europe, une avance est demandée à la signature, toujours déduite de notre commission." },
  { cle: "mandat-semi-exclusif", mot: "Mandat semi-exclusif", definition: "Le vendeur garde le droit de vendre lui-même à une personne de son entourage. Pour tout le reste, MAPA Property est sa seule agence. Honoraires : 4\u00a0% HT du prix net vendeur." },
  { cle: "mandat-simple", mot: "Mandat simple", definition: "Le vendeur garde le droit de passer aussi par d'autres agences. Honoraires : 5\u00a0% HT du prix net vendeur." },
  { cle: "nda", mot: "NDA (accord de confidentialité)", definition: "Un document où la personne s'engage à ne pas répéter ce qu'elle apprend sur un bien discret. Il se rencontre surtout avec l'off-market." },
  { cle: "off-market", mot: "Off-market", definition: "Un bien à vendre sans annonce publique complète, à la demande du vendeur. Les personnes intéressées demandent l'accès, et c'est nous qui décidons.", lien: { href: "/admin/offmarket", texte: "Ouvrir l'off-market" } },
  { cle: "relance", mot: "Relance", definition: "Un message ou un appel pour reprendre contact avec une personne qui n'a pas répondu. Avant de relancer, regarde toujours si la personne a refusé d'être recontactée." },
  { cle: "reserve", mot: "Réserve (réseaux)", definition: "Les publications déjà préparées qui attendent une date. On pioche dedans pour remplir la semaine.", lien: { href: "/admin/reseaux", texte: "Ouvrir les réseaux sociaux" } },
  { cle: "statut", mot: "Statut", definition: "Le mot qui dit où en est une demande, un bien ou un dossier : à valider, publiée, payée, etc. À côté de chaque statut, le bouton « Que veut dire ce statut ? » explique ce qui le fait changer." },
  { cle: "tva", mot: "TVA", definition: "La taxe ajoutée au prix HT. Elle est de 17\u00a0% sur nos honoraires au Luxembourg." },
];

export const LEXIQUE: readonly MotDuLexique[] = [...mots].sort((a, b) => a.mot.localeCompare(b.mot, "fr"));
export const LEXIQUE_PAR_CLE: ReadonlyMap<string, MotDuLexique> = new Map(LEXIQUE.map((m) => [m.cle, m]));
