// Liens poses dans un article (28 dec. 2026) : une page du site s'ouvre dans
// le meme onglet ; un autre site s'ouvre dans un nouvel onglet, sans acces a
// la page d'origine.
export function cibleLien(adresse: string): { target: "_blank" | null; rel: "noopener noreferrer" | null } {
  const hote = /^https?:\/\/([^/?#]+)/i.exec(adresse.trim())?.[1].toLowerCase();
  const externe = !!hote && !/^(www\.)?mapaproperty\.lu$/.test(hote);
  return externe ? { target: "_blank", rel: "noopener noreferrer" } : { target: null, rel: null };
}
