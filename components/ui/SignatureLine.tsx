interface SignatureLineProps {
  /** Conserves pour les pages qui les passent encore : sans effet visible. */
  align?: "left" | "center";
  variant?: "default" | "thin";
  width?: string;
  className?: string;
}

/**
 * Espace sous les grands titres. Jusqu'au 30 dec. 2026, ce composant dessinait
 * un petit filet cuivre. Regle de Julien : aucune ligne decorative dans le
 * contenu (seulement en en-tete et en pied de page). Le trait est retire ici,
 * une seule fois pour toutes les pages ; l'espace entre le titre et la suite
 * ne bouge pas.
 */
export function SignatureLine({ className = "" }: SignatureLineProps) {
  return <span aria-hidden="true" className={`block mt-2 mb-4 ${className}`.trim()} />;
}
