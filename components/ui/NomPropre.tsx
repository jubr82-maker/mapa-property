// Confort visuel (dec. 2026) : noms de communes et adresses. Le texte ne
// se coupe qu'entre les mots, jamais au milieu d'un nom compose :
// « Mondorf-les-Bains », « Esch-sur-Alzette », « L-3450 » restent entiers
// (chaque mot a trait d'union dans un span de classe globale "mot-entier",
// white-space: nowrap, app/globals.css). Pas de trait d'union insecable
// (U+2011) : les polices du site ne l'ont pas toutes.
// Composant serveur sans etat : utilisable aussi dans un composant client.
import { typographie } from "@/lib/format/typographie";

/** Decoupe le texte : mots composes (avec trait d'union) a garder entiers. */
export function decouperNomPropre(texte: string): { mot: string; entier: boolean }[] {
  return texte
    // Une espace insecable ne separe pas deux morceaux : « Mondorf-les-Bains\u00a0: »
    // garde son deux-points dans le meme bloc (27 dec. 2026).
    .split(/([^\S\u00a0\u202f]+)/)
    .filter((m) => m !== "")
    .map((mot) => ({ mot, entier: /\S-\S/.test(mot) }));
}

export function NomPropre({ texte, className }: { texte: string | null | undefined; className?: string }) {
  if (!texte) return null;
  const morceaux = decouperNomPropre(texte).map((m, i) =>
    m.entier ? (
      <span key={i} className="mot-entier">
        {m.mot}
      </span>
    ) : (
      m.mot
    ),
  );
  return className ? <span className={className}>{morceaux}</span> : <>{morceaux}</>;
}

/**
 * Finitions (dec. 2026) : texte courant des pages publiques (traductions).
 * Chaque mot compose (« Grand-Duché », « Off-Market-Immobilien »,
 * « Mondorf-les-Bains ») reste entier tant qu'il tient sur la ligne. Plus
 * large que son cadre (long mot allemand sur un telephone de 390 px, tuile
 * etroite), il se coupe a un trait d'union, proprement, au lieu de sortir
 * de l'ecran (classe "mot-entier-souple", app/globals.css). A n'utiliser que
 * pour du contenu de page, jamais dans un attribut (alt, aria-label, title).
 */
export function TexteEntier({ texte, className }: { texte: string | null | undefined; className?: string }) {
  if (!texte) return null;
  const morceaux = decouperNomPropre(typographie(texte)).map((m, i) =>
    m.entier ? (
      <span key={i} className="mot-entier-souple">
        {m.mot}
      </span>
    ) : (
      m.mot
    ),
  );
  return className ? <span className={className}>{morceaux}</span> : <>{morceaux}</>;
}

/**
 * Derniers defauts (11 dec. 2026) : texte saisi par un client ou un agent
 * (message d'une demande, notes). Espaces insecables posees a l'affichage,
 * sans modifier la base : « 3 500 000 € », « 186 m² », « 10 juillet 2027 »
 * restent sur une ligne (regles de lib/format/insecables-regles.mjs) ; mots
 * composes entiers comme TexteEntier.
 */
export function TexteSaisi({ texte, className }: { texte: string | null | undefined; className?: string }) {
  if (!texte) return null;
  return <TexteEntier texte={texte} className={className} />;
}
