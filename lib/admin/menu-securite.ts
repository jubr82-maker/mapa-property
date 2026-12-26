// Voyant de securite du bas du menu (27 dec. 2026). Serveur seulement,
// toujours appele apres la verification de la session admin (gabarit de
// l'admin, action de rafraichissement des pastilles).
//
// Memes sources que les pages :
//   - alertes : listerAlertes() de lib/security/alertes-suivi.ts, comme
//     /admin/alertes-securite ; « non traitee » = pas encore resolue ;
//   - derniere connexion : loadConnections() de lib/admin/connections.ts,
//     comme /admin/connexions ; la plus recente reussie.
// Aucune adresse IP, aucun compte : seulement l'appareil et l'heure.
import { listerAlertes, type Alerte } from "@/lib/security/alertes-suivi";
import { loadConnections, type ConnectionRow } from "@/lib/admin/connections";

export type EtatSecurite = {
  /** « inconnu » : tables absentes ou illisibles, ni vert ni rouge. */
  etat: "ok" | "alerte" | "inconnu";
  alertes: number;
  derniere: { appareil: string | null; le: string } | null;
};

export const ETAT_SECURITE_VIDE: EtatSecurite = { etat: "inconnu", alertes: 0, derniere: null };

export function etatSecurite(
  a: { disponible: boolean; alertes: Pick<Alerte, "resolu_le">[] },
  c: { available: boolean; rows: Pick<ConnectionRow, "result" | "browser" | "system" | "created_at">[] },
): EtatSecurite {
  const alertes = a.alertes.filter((x) => !x.resolu_le).length;
  const ok = c.rows.find((r) => r.result === "ok");
  const appareil = ok ? [ok.browser, ok.system].filter(Boolean).join(", ") || null : null;
  return {
    etat: !a.disponible ? "inconnu" : alertes > 0 ? "alerte" : "ok",
    alertes,
    derniere: ok ? { appareil, le: ok.created_at } : null,
  };
}

export async function chargerEtatSecurite(): Promise<EtatSecurite> {
  try {
    const [a, c] = await Promise.all([
      listerAlertes().catch(() => ({ disponible: false, alertes: [] as Alerte[] })),
      loadConnections(50).catch(() => ({ available: false, rows: [] as ConnectionRow[] })),
    ]);
    return etatSecurite(a, c);
  } catch {
    return ETAT_SECURITE_VIDE;
  }
}
