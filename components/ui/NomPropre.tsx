// Confort visuel (dec. 2026) : noms de communes et adresses. Le texte ne
// se coupe qu'entre les mots, jamais au milieu d'un nom compose :
// « Mondorf-les-Bains », « Esch-sur-Alzette », « L-3450 » restent entiers
// (chaque mot a trait d'union dans un span de classe globale "mot-entier",
// white-space: nowrap, app/globals.css). Pas de trait d'union insecable
// (U+2011) : les polices du site ne l'ont pas toutes.
// Composant serveur sans etat : utilisable aussi dans un composant client.

/** Decoupe le texte : mots composes (avec trait d'union) a garder entiers. */
export function decouperNomPropre(texte: string): { mot: string; entier: boolean }[] {
  return texte
    .split(/(\s+)/)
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
