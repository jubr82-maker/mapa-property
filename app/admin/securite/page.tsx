// Securite du compte admin (oct. 2026) : mot de passe (ancien exige,
// 14 caracteres minimum), Passkeys, appareils de double authentification
// (dont un appareil de secours). Le journal des connexions est dans
// l'espace Securite du pilotage (/admin/journal). Session aal2 obligatoire.
import { getTranslations } from "next-intl/server";
import { requireAdminPage } from "@/lib/admin/require-admin";
import Link from "next/link";
import { ADMIN_LOCALE } from "@/lib/datetime";
import { ChangePasswordCard, FactorsCard, SignOutEverywhereCard } from "@/components/admin/SecurityClient";
import { PasskeysCard, type PasskeySummary } from "@/components/admin/PasskeyClient";
import { CspCard } from "@/components/admin/security/CspCard";
import { TexteEntier } from "@/components/ui/NomPropre";
import { derniersControlesFuite } from "@/lib/security/controle-fuite";
import { formatDateTime } from "@/lib/datetime";
import { PastilleEtat } from "@/components/admin/rapport/RapportVue";
import { Alerte } from "@/components/admin/Etat";
import { AidePage } from "@/components/admin/aide/AidePage";
import { StatutExplique } from "@/components/admin/aide/StatutExplique";

export const dynamic = "force-dynamic";

export default async function AdminSecurityPage() {
  const { supabase } = await requireAdminPage();
  const t = await getTranslations({ locale: ADMIN_LOCALE, namespace: "admin_security" });
  // Panne : dite telle quelle, jamais « aucun appareil » (IA89).
  const tn = await getTranslations({ locale: ADMIN_LOCALE, namespace: "admin_notices" });
  const { data, error: facteursIllisibles } = await supabase.auth.mfa.listFactors();
  const valeur = (v: unknown) => (typeof v === "boolean" ? t(v ? "fuite_oui" : "fuite_non") : typeof v === "object" ? JSON.stringify(v) : String(v));
  const factors = (data?.totp ?? []).map((f) => ({ id: f.id, name: f.friendly_name ?? null, status: f.status }));
  // Passkeys : erreur si la fonction n'est pas activee dans Supabase
  // (Authentication, Passkeys) ; la carte l'indique sans bloquer la page.
  let passkeys: PasskeySummary[] = [];
  let passkeysAvailable = false;
  try {
    const { data: pk, error: pkErr } = await supabase.auth.passkey.list();
    if (!pkErr && pk) {
      passkeysAvailable = true;
      passkeys = pk.map((p) => ({ id: p.id, name: p.friendly_name ?? null, createdAt: p.created_at, lastUsedAt: p.last_used_at ?? null }));
    }
  } catch {
    passkeysAvailable = false;
  }

  // Barriere IA (15 dec. 2026) : dernier resultat de chaque controle de fuite.
  const fuite = await derniersControlesFuite();

  return (
    <>
    <AidePage route="/admin/securite" />
    <div className="space-y-8">
      <header>
        <h1 className="font-display text-4xl font-bold text-[#3D4F63]">{t("security_title")}</h1>
      </header>
      <SignOutEverywhereCard />
      <ChangePasswordCard />
      <PasskeysCard passkeys={passkeys} available={passkeysAvailable} />
      {facteursIllisibles || !data ? (
        <Alerte>
          <p className="font-bold"><TexteEntier texte={tn("read_error_title")} /></p>
          <p className="mt-1"><TexteEntier texte={tn("read_error")} /></p>
        </Alerte>
      ) : (
        <FactorsCard factors={factors} backupName={t("factor_backup_name")} />
      )}
      <CspCard />
      <section id="controle-fuite" className="scroll-mt-24 rounded-2xl border border-[#3D4F63]/15 bg-white p-6">
        <h2 className="font-display text-xl font-bold text-[#3D4F63]"><TexteEntier texte={t("fuite_titre")} /></h2>
        <p className="mt-2 text-sm text-[#3D4F63]/70"><TexteEntier texte={fuite.disponible ? t("fuite_intro") : t("fuite_indisponible")} /></p>
        <ul className="mt-4 divide-y divide-[#3D4F63]/10">
          {fuite.controles.map((c) => (
            <li key={c.controle} id={`fuite-${c.controle}`} className="py-3 text-sm text-[#3D4F63]">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <span className="min-w-0 flex-1"><TexteEntier texte={t(`fuite_c_${c.controle}`)} /></span>
                <span className="font-mono text-xs text-[#3D4F63]/70">{c.fait_le ? formatDateTime(c.fait_le) : t("fuite_jamais")}</span>
                {c.etat ? (
                  <StatutExplique statut={`voyant.${c.etat}`} compact>
                    <PastilleEtat etat={c.etat} libelle={t(`fuite_etat_${c.etat}`)} />
                  </StatutExplique>
                ) : null}
              </div>
              {c.detail && Object.keys(c.detail).length ? (
                <details className="mt-2">
                  <summary className="cursor-pointer font-mono text-xs uppercase tracking-[0.15em] underline underline-offset-4">{t("fuite_detail")}</summary>
                  <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 font-mono text-xs text-[#3D4F63]/80">
                    {Object.entries(c.detail).map(([k, v]) => (
                      <div key={k} className="contents">
                        <dt>{t.has(`fuite_d_${k}`) ? t(`fuite_d_${k}`) : k}</dt>
                        <dd>{valeur(v)}</dd>
                      </div>
                    ))}
                  </dl>
                </details>
              ) : null}
            </li>
          ))}
        </ul>
        <Link href="/admin/rapport-du-jour" className="mt-3 inline-block font-mono text-xs uppercase tracking-[0.2em] text-[#3D4F63] underline underline-offset-4 hover:no-underline">
          <TexteEntier texte={t("fuite_rapport")} />
        </Link>
      </section>
      <section className="rounded-2xl border border-[#3D4F63]/15 bg-white p-6">
        <h2 className="font-display text-xl font-bold text-[#3D4F63]"><TexteEntier texte={t("auth_log_section")} /></h2>
        <p className="mt-2 text-sm text-[#3D4F63]/70"><TexteEntier texte={t("auth_log_moved")} /></p>
        <Link href="/admin/connexions" className="mr-6 mt-3 inline-block font-mono text-xs uppercase tracking-[0.2em] text-[#3D4F63] underline underline-offset-4 hover:no-underline">
          <TexteEntier texte={t("connections_open")} />
        </Link>
        <Link href="/admin/journal" className="mt-3 inline-block font-mono text-xs uppercase tracking-[0.2em] text-[#3D4F63] underline underline-offset-4 hover:no-underline">
          {t("auth_log_open")}
        </Link>
      </section>
    </div>
    </>
  );
}
