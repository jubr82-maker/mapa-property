// Erreurs des rubriques « Clients » et « E-mails ».
import type { ErreurAide } from "../types";

export const ERREURS_CLIENTS = {
  "contacts.fiche": { passe: "La fiche n'a pas pu s'ouvrir.", faire: "Vérifie la référence, puis recharge la page. Si une clé ou le journal manque, préviens Julien : la fiche reste fermée pour protéger le client." },
  "contacts.export": { passe: "Aucun fichier n'a été créé.", faire: "Lis la raison, corrige-la, puis demande un nouveau code dans ton application." },
  "contacts.pack": { passe: "L'action n'a pas été faite.", faire: "Lis la raison, corrige la fiche si besoin, puis réessaie." },
  "contacts.fusion": { passe: "Les deux fiches n'ont pas changé.", faire: "Lis la raison, recharge la page, puis réessaie." },
  "contacts.import": { passe: "L'import n'est pas allé jusqu'au bout.", faire: "Tu peux importer de nouveau le même fichier : les lignes déjà faites sont reconnues." },
  "contacts.import_refus": { passe: "Cette étape n'est pas allée au bout.", faire: "Lis la raison, vérifie ton fichier, puis réessaie." },
  "leads.suppression": { passe: "Le lead n'a pas été supprimé.", faire: "Recharge la page, puis réessaie. Si cela dure, préviens Julien." },
  "leads.export": { passe: "Le fichier n'a pas été créé.", faire: "Recharge la page, puis réessaie. Si cela dure, reconnecte-toi." },
  "emails.envoi": { passe: "L'action n'est pas allée jusqu'au bout.", faire: "Recharge la page et regarde les nombres. Ce qui est déjà parti ne repart pas." },
  "emails.apercu": { passe: "L'aperçu ne peut pas s'afficher avec ce texte.", faire: "Vérifie les passages entre crochets, puis clique sur « Voir l'aperçu »." },
} as const satisfies Record<string, ErreurAide>;
