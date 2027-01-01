import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { requireAdminPage } from "@/lib/admin/require-admin";
import { SettingsClient } from "@/components/admin/SettingsClient";
import { ADMIN_LOCALE } from "@/lib/datetime";
import { TexteEntier } from "@/components/ui/NomPropre";
import { AidePage } from "@/components/admin/aide/AidePage";
import { ReglagesA27 } from "@/components/admin/a27/ReglagesA27";
import { etatA27 } from "@/lib/admin2027/activation";
import { CLE_RELANCE, seuilRelance } from "@/lib/admin2027/briefing";
import { chargerReglages } from "@/lib/estimation/avis-donnees";
import { supabaseService } from "@/lib/supabase-service";

export const dynamic = "force-dynamic";

// Sous-traitants RGPD affiches (cles de traduction admin_settings).
const PROCESSORS = [
  "processor_vercel",
  "processor_supabase",
  "processor_cloudflare",
  "processor_ionos",
  "processor_apimo",
  "processor_anthropic",
  "processor_gandi",
] as const;

/** Jours avant une relance de vendeur ; null : reglages illisibles. */
async function seuilActuel(): Promise<number | null> {
  const { reglages, panne } = await chargerReglages(supabaseService());
  return panne ? null : seuilRelance(reglages.divers[CLE_RELANCE]);
}

export default async function AdminSettingsPage() {
  // Garde serveur (etape 1) : admin de la liste en double authentification.
  const { user } = await requireAdminPage();
  const t = await getTranslations({ locale: ADMIN_LOCALE, namespace: "admin_settings" });
  const tc = await getTranslations({ locale: ADMIN_LOCALE, namespace: "admin_contacts" });
  const { actif } = await etatA27();

  return (
    <>
    <AidePage route="/admin/settings" />
    <div className="space-y-8">
      <header>
        <p className="font-mono text-[11px] uppercase tracking-[0.3em] text-[#e0af6e]">
          {t("eyebrow")}
        </p>
        <h1 className="mt-2 font-display text-4xl font-bold text-[#3D4F63]">
          {t("title")}
        </h1>
      </header>

      <SettingsClient userEmail={user.email ?? null} />

      {/* Janv. 2027 : seulement quand cet appareil utilise le nouvel admin. */}
      {actif ? <ReglagesA27 seuil={await seuilActuel()} /> : null}

      <section className="rounded-2xl border border-[#3D4F63]/15 bg-white p-6" data-settings-listing-templates>
        <h2 className="font-display text-xl font-bold text-[#3D4F63]">{t("listing_templates_title")}</h2>
        <p className="mt-2 text-sm text-[#3D4F63]/70">{t("listing_templates_hint")}</p>
        <Link
          href="/admin/settings/modeles"
          className="mt-4 inline-block rounded-full border border-[#3D4F63]/30 px-5 py-2.5 font-mono text-xs uppercase tracking-[0.2em] text-[#3D4F63] hover:border-[#e0af6e]"
        >
          {t("listing_templates_open")}
        </Link>
      </section>

      {/* Chantier 2B : reprise des demandes existantes dans les contacts du CRM. */}
      <section className="rounded-2xl border border-[#3D4F63]/15 bg-white p-6" data-settings-reprise-contacts>
        <h2 className="font-display text-xl font-bold text-[#3D4F63]"><TexteEntier texte={tc("reglages_reprise_titre")} /></h2>
        <p className="mt-2 text-sm text-[#3D4F63]/70">{tc("reglages_reprise_aide")}</p>
        <Link href="/admin/contacts/reprise" className="k-btn mt-4">
          {tc("reprise_titre")}
        </Link>
      </section>

      <section className="rounded-2xl border border-[#3D4F63]/15 bg-white p-6">
        <h2 className="font-display text-xl font-bold text-[#3D4F63]">
          {t("agency_title")}
        </h2>
        <dl className="mt-4 grid grid-cols-1 gap-3 text-sm sm:grid-cols-2">
          <Info label={t("phone")} value={t("see_legal")} />
          <Info label={t("email")} value={t("see_legal")} />
          <Info label={t("notifications")} value={t("notifications_value")} />
          <Info label={t("headquarters")} value={t("headquarters_value")} />
        </dl>
        <p className="mt-3 text-xs text-[#3D4F63]/60">{t("read_only_note")}</p>
      </section>

      <section className="rounded-2xl border border-[#3D4F63]/15 bg-white p-6">
        <h2 className="font-display text-xl font-bold text-[#3D4F63]">
          <TexteEntier texte={t("processors_title")} />
        </h2>
        <ul className="mt-4 space-y-2 text-sm text-[#3D4F63]/80">
          {PROCESSORS.map((key) => (
            <li key={key}>
              • {t.rich(key, { b: (chunks) => <strong>{chunks}</strong> })}
            </li>
          ))}
        </ul>
      </section>
    </div>
    </>
  );
}

function Info({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="font-mono text-[10px] uppercase tracking-[0.2em] text-[#3D4F63]/60">
        {label}
      </dt>
      <dd className="mt-0.5 text-sm text-[#1A1F2A]">{value}</dd>
    </div>
  );
}
