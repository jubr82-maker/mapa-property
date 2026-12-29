// Fond uni du site (creme le jour, sapin la nuit), derriere toutes les pages.
// 30 dec. 2026, regle de Julien : aucune ligne decorative dans le contenu. Les
// quatre courbes cuivre, leur animation et leur JavaScript sont retires ; il
// ne reste que la couleur de fond. Composant serveur, sans aucun script.

export function AmbientBackgroundLite() {
  return (
    <div
      aria-hidden="true"
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 0,
        pointerEvents: "none",
        backgroundColor: "var(--ambient-bg)",
        transition: "background-color 0.4s ease",
      }}
    />
  );
}
