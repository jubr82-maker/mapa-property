// Finitions (dec. 2026) : tableau « E-mails envoyés par le site » (page
// Santé de l'admin). Sans etat ni lecture : les lignes et le traducteur
// (namespace admin_pilotage) arrivent de la page, ce qui permet aussi de le
// rendre hors ligne avec des donnees fictives (scripts/captures-2b).
// Origine, type et motif en clair (lib/email/journal.ts) ; un echec reste
// en couleur vive (pastille rouge et motif en rouge).
import { Pill, Table, Td } from "@/components/admin/pilotage/ui";
import { Valeur } from "@/components/ui/Valeur";
import { cleMotifEmail, cleTypeEmail, origineEnvoi } from "@/lib/email/journal";
import type { EmailLogRow } from "@/lib/pilotage/health";

type T = (cle: string, valeurs?: Record<string, string>) => string;

export function EmailJournalTable({ rows, t }: { rows: EmailLogRow[]; t: T }) {
  return (
    <Table head={[t("col_date"), t("col_origin"), t("col_recipient"), t("col_email_kind"), t("col_result"), t("col_reason")]}>
      {rows.map((r, i) => {
        const motif = r.success ? null : cleMotifEmail(r.failure_reason);
        return (
          <tr key={i}>
            <Td mono><Valeur type="dateHeureCourte" valeur={r.created_at} /></Td>
            <Td>{t(`email_origin_${origineEnvoi(r.source)}`)}</Td>
            <Td mono>{r.recipient_masked ?? ""}</Td>
            <Td>{t(cleTypeEmail(r.kind))}</Td>
            <Td>
              <Pill tone={r.success ? "ok" : "critical"}>{r.success ? t("result_ok") : t("result_failed")}</Pill>
            </Td>
            <Td texte>{motif ? <span className="font-semibold text-red-800">{t(motif.cle, motif.valeurs)}</span> : r.copie_envoyes === false ? <span className="font-semibold text-red-800">{t("copie_ratee")}</span> : ""}</Td>
          </tr>
        );
      })}
    </Table>
  );
}
