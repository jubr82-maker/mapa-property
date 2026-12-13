"use client";

// Biens proposes (13 dec. 2026) : case « Ne pas montrer les biens d'un
// autre pays », cochee par defaut. Les deux listes sont calculees sur le
// serveur (lib/crm/contacts.ts, biensProposes) ; la case choisit seulement
// celle qui s'affiche.
import { useState, type ReactNode } from "react";
import { TexteEntier } from "@/components/ui/NomPropre";

export function ChoixPays({ libelle, memePays, tousPays }: { libelle: string; memePays: ReactNode; tousPays: ReactNode }) {
  const [coche, setCoche] = useState(true);
  return (
    <>
      <label className="k-wrap" style={{ gap: 12, fontSize: 15, marginBottom: 12 }}>
        <input type="checkbox" className="k-box" checked={coche} onChange={(e) => setCoche(e.target.checked)} />
        <TexteEntier texte={libelle} />
      </label>
      {coche ? memePays : tousPays}
    </>
  );
}
