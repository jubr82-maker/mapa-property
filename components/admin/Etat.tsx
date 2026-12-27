// Etats et alertes de l'admin dans la palette stricte (27 dec. 2026) : plus de
// vert ni de rouge. Le sens est porte par le texte et par une icone (coche ou
// triangle), jamais par la couleur seule. Classes : app/admin/nuit.css.
// Composants sans etat, utilisables cote serveur et cote navigateur.
import type { HTMLAttributes, ReactNode } from "react";

/** Coche (fait, obtenu) ou triangle (a verifier, manquant). Decoratif : le texte dit tout. */
export function IconeEtat({ ok }: { ok: boolean }) {
  return (
    <svg className="kn-icone" data-icone={ok ? "ok" : "alerte"} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {ok ? <path d="M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18ZM8 12.2l2.8 2.8L16 9.6" /> : <path d="M12 3.6 2.6 20h18.8L12 3.6ZM12 10v4.4M12 17.2v.1" />}
    </svg>
  );
}

export function Etat({ ok, children, className = "", ...reste }: { ok: boolean; children: ReactNode } & HTMLAttributes<HTMLSpanElement>) {
  return (
    <span className={`kn-etat ${className}`.trim()} {...reste}>
      <IconeEtat ok={ok} />
      <span>{children}</span>
    </span>
  );
}

/** Bandeau d'alerte. `forte` : fond cuivre, pour ce qui ne peut pas attendre. */
export function Alerte({ forte = false, children, className = "", role = "alert", ...reste }: { forte?: boolean; children: ReactNode } & HTMLAttributes<HTMLDivElement>) {
  return (
    <div role={role} className={`kn-alerte ${forte ? "kn-alerte-forte" : ""} ${className}`.replace(/\s+/g, " ").trim()} {...reste}>
      <IconeEtat ok={false} />
      <div className="kn-alerte-texte">{children}</div>
    </div>
  );
}
