// Une alerte de securite (25 dec. 2026) : page ouverte par la notification,
// apres connexion complete. Type, codes et nombres ; jamais une donnee client.
import Link from "next/link";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { requireAdminPage } from "@/lib/admin/require-admin";
import { estUuid } from "@/lib/crm/contacts-outils";
import { ADMIN_LOCALE, formatDateTime } from "@/lib/datetime";
import { lireAlerte, type TypeAlerte } from "@/lib/security/alertes-suivi";
import { Suivi } from "../_components/Suivi";
import { AidePage } from "@/components/admin/aide/AidePage";

export const dynamic = "force-dynamic";

/** Page de l'admin a ouvrir pour verifier, selon le type. */
const OU: Record<TypeAlerte, string> = {
  leak_detected: "/admin/securite#controle-fuite",
  export_unusual: "/admin/journal-securite",
  mass_access: "/admin/journal-securite",
  login_burst: "/admin/connexions",
  new_device: "/admin/connexions",
  trap_touched: "/admin/journal-securite",
  ai_blocked: "/admin/rapport-du-jour",
  backup_failed: "/admin/sante",
  daily_missing: "/admin/sante",
  essai: "/admin/alertes-securite",
};

export default async function AlerteSecuritePage({ params }: { params: Promise<{ id: string }> }) {
  await requireAdminPage();
  const { id } = await params;
  const a = estUuid(id) ? await lireAlerte(id) : null;
  if (!a) notFound();
  const t = await getTranslations({ locale: ADMIN_LOCALE, namespace: "admin_alertes_secu" });
  const faits: [string, string][] = [
    [t("ouverte_le"), formatDateTime(a.ouverte_le)],
    [t("occurrences"), String(a.occurrences)],
    [t("notifications"), String(a.notifications)],
  ];
  if (a.relais_mode) faits.push([t("relais"), t(`relais_${a.relais_mode}`)]);
  if (a.vu_le) faits.push([t("vu"), t("par_le", { qui: a.vu_par ?? "", date: formatDateTime(a.vu_le) })]);
  if (a.resolu_le) faits.push([t("resolu"), t("par_le", { qui: a.resolu_par ?? "", date: formatDateTime(a.resolu_le) })]);
  if (a.note) faits.push([t("note"), a.note]);
  return (
    <>
    <AidePage route="/admin/alertes-securite/[id]" />
    <div className="k-page">
      <header className="k-head">
        <div>
          <Link href="/admin/alertes-securite" className="k-retour"><span>{t("retour")}</span></Link>
          <h1 className="k-h1">{t(`type_${a.type}`)}</h1>
          <p className="k-sub">{t(`quoi_${a.type}`)}</p>
        </div>
      </header>
      <section className="k-section">
        <dl className="ks-liste">
          {faits.map(([k, v]) => (
            <div key={k} className="k-kv"><dt className="k-lbl">{k}</dt><dd style={{ margin: 0 }}>{v}</dd></div>
          ))}
        </dl>
        <div className="ks-actions">
          <Link href={OU[a.type] ?? "/admin/securite"} className="k-btn k-btn-ghost">{t("verifier")}</Link>
          <Link href="/admin/alertes-securite/fuite" className="k-btn k-btn-ghost">{t("fiche_ouvrir")}</Link>
        </div>
      </section>
      {!a.resolu_le ? <section className="k-section"><Suivi id={a.id} vu={Boolean(a.vu_le)} /></section> : null}
    </div>
    </>
  );
}
