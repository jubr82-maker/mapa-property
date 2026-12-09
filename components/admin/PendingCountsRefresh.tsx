"use client";

// Etape 1D (dec. 2026) : relit les pastilles du menu une fois la page
// affichee, quand elle vient de marquer des lignes comme vues (liste
// d'attente, ARCOVA). Rien a l'ecran.
import { useEffect } from "react";
import { useAdminNav } from "@/components/admin/AdminNavProvider";

export function PendingCountsRefresh() {
  const { refreshCounts } = useAdminNav();
  useEffect(() => {
    refreshCounts();
  }, [refreshCounts]);
  return null;
}
