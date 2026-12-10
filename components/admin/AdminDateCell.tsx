// Date et heure de creation, et de derniere modification si elle existe,
// pour les listes et fiches de l'admin. Formatage : lib/datetime.ts (fuseau
// Europe/Luxembourg). Composant serveur.
import { formatDateTime, formatDateTimeShort } from "@/lib/datetime";
import { insecable } from "@/lib/format/numbers";
import { getAdminDateTimeT } from "@/lib/admin/datetime-labels";

export async function AdminDateCell({
  createdAt,
  updatedAt,
  variant = "short",
}: {
  createdAt: string | null | undefined;
  updatedAt?: string | null;
  variant?: "short" | "long";
}) {
  const t = await getAdminDateTimeT();
  const fmt = variant === "long" ? formatDateTime : formatDateTimeShort;
  // Espaces insecables : la date et l'heure ne se coupent jamais (confort visuel).
  const created = insecable(fmt(createdAt));
  const updated = updatedAt && updatedAt !== createdAt ? insecable(fmt(updatedAt)) : "";
  if (variant === "long") {
    return (
      <span className="block">
        <span className="block">{t("created", { date: created })}</span>
        {updated && <span className="block opacity-70">{t("updated", { date: updated })}</span>}
      </span>
    );
  }
  return (
    <span className="block">
      <span className="block">{created}</span>
      {updated && (
        <span className="block text-[10px] opacity-60">{t("updated", { date: updated })}</span>
      )}
    </span>
  );
}
