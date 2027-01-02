// Contenu de depart du formulaire d'une question frequente, utilise par la page
// (serveur) et par le formulaire (navigateur). Hors du fichier « use client » :
// le serveur n'a pas le droit d'appeler une fonction du navigateur (2 janv. 2027).
export type FaqLang = "fr" | "en" | "de";

export type FaqFormValue = {
  id: string | null;
  page_key: string;
  question: Record<FaqLang, string>;
  answer: Record<FaqLang, string>;
  published: boolean;
  /** Reponses d'Elena (page "Eléna") : autres formulations (une par ligne), bouton, source. */
  elena: { variants: string; button_path: string; button_label: Record<FaqLang, string>; source: string; is_template: boolean };
};

export function emptyElena(): FaqFormValue["elena"] {
  return { variants: "", button_path: "", button_label: { fr: "", en: "", de: "" }, source: "", is_template: false };
}

export function emptyFaq(pageKey = ""): FaqFormValue {
  return { id: null, page_key: pageKey, question: { fr: "", en: "", de: "" }, answer: { fr: "", en: "", de: "" }, published: true, elena: emptyElena() };
}
