// Espace vendeur (25 dec. 2026) : page ouverte par un lien personnel, sans
// mot de passe. Le bien vient du jeton, jamais de l'adresse. Jamais indexee,
// jamais mise en cache, jamais suivie, aucun nom d'acquereur.
import type { Metadata } from "next";
import { headers } from "next/headers";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { withPageMessages } from "@/components/i18n/withPageMessages";
import { DemandeAction } from "@/components/vendeur/DemandeAction";
import { formatDateOnly, formatDateTime } from "@/lib/datetime";
import { formatNumber } from "@/lib/format/numbers";
import { safeError } from "@/lib/security/safe-log";
import { supabaseService } from "@/lib/supabase-service";
import { ouvrirEspace, type EspaceVendeur, type Locale } from "@/lib/vendeur/espace";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "espace_vendeur" });
  return { title: `${t("titre")}, MAPA Property`, robots: { index: false, follow: false }, referrer: "no-referrer", openGraph: null, twitter: null };
}

/** Une panne n'est jamais un « lien invalide » : le vendeur jetterait un lien bon. */
const REFUS = { limite: "trop_essais", invalide: "lien_invalide", panne: "lecture_indisponible" } as const;

async function EspaceVendeurPage({ params }: { params: Promise<{ locale: string; jeton: string }> }) {
  const { locale, jeton } = await params;
  setRequestLocale(locale);
  const t = await getTranslations({ locale, namespace: "espace_vendeur" });
  const l: Locale = locale === "en" || locale === "de" ? locale : "fr";
  const ip = (await headers()).get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  const r = await ouvrirEspace(supabaseService(), jeton, ip, l).catch((e) => {
    console.error("[espace-vendeur] page", safeError(e));
    return { etat: "panne" as const };
  });
  return (
    <div className="page-marges pt-28 pb-20 lg:pt-36">
      <div className="page-large">
        <h1 className="t-h1 break-words">{t("titre")}</h1>
        {r.etat === "ok" ? <Contenu e={r.espace} l={l} jeton={jeton} /> : <p className="mt-6 text-lg text-ink break-words" role="alert">{t(REFUS[r.etat])}</p>}
      </div>
    </div>
  );
}

const TITRE = "font-display text-2xl font-bold text-ink break-words";

async function Contenu({ e, l, jeton }: { e: EspaceVendeur; l: Locale; jeton: string }) {
  const t = await getTranslations({ locale: l, namespace: "espace_vendeur" });
  const chiffre = (nom: string, valeur: number | null, note: string) => (
    <div className="min-w-0 border-t border-line pt-4">
      <dt className="text-base text-ink break-words">{nom}</dt>
      <dd className="mt-1">
        <span className="block font-display text-5xl font-bold text-ink">{valeur === null ? t("indisponible") : formatNumber(valeur, l)}</span>
        <span className="mt-1 block text-sm text-ink-mid break-words">{note}</span>
      </dd>
    </div>
  );
  return (
    <div className="mt-4 space-y-12">
      <p className="text-lg text-ink-mid break-words">{[e.titre, e.ville].filter(Boolean).join(", ")}</p>
      {e.indisponible.etape ? (
        <section className="space-y-2">
          <h2 className={TITRE}>{t("etape")}</h2>
          <p className="text-base text-ink-mid">{t("lecture_indisponible")}</p>
        </section>
      ) : null}
      {e.etape ? (
        <section className="space-y-2">
          <h2 className={TITRE}>{t("etape")}</h2>
          <p className="text-lg text-ink break-words">{e.etape.texte}</p>
          {e.etape.prevue_le ? <p className="text-base text-ink-mid">{t("etape_le", { date: formatDateOnly(e.etape.prevue_le, l) })}</p> : null}
        </section>
      ) : null}
      <section>
        <h2 className={TITRE}>{t("interet")}</h2>
        {e.enLigne ? null : <p className="mt-2 text-base text-ink-mid">{t("hors_ligne")}</p>}
        <dl className="mt-6 grid grid-cols-1 gap-8 sm:grid-cols-3">
          {chiffre(t("vues_site"), e.vuesSite?.mois ?? null, e.vuesSite ? t("vues_site_note", { total: e.vuesSite.total }) : "")}
          {e.immotop ? chiffre(t("vues_immotop"), e.immotop.vues, t("vues_immotop_note", { date: formatDateOnly(e.immotop.releve_le, l) })) : e.indisponible.immotop ? chiffre(t("vues_immotop"), null, "") : null}
          {chiffre(t("demandes"), e.demandes, t("demandes_note"))}
        </dl>
      </section>
      <section className="space-y-3">
        <h2 className={TITRE}>{t("visites")}</h2>
        {e.indisponible.visites ? <p className="text-base text-ink-mid">{t("lecture_indisponible")}</p> : (
          <>
            <p className="text-lg text-ink">{t("visites_faites", { n: e.faites })}</p>
            {e.aConfirmer ? <p className="text-base text-ink-mid">{t("visites_a_confirmer", { n: e.aConfirmer })}</p> : null}
            {e.prevues.length ? (
              <>
                <p className="text-base text-ink-mid">{t("visites_prevues")}</p>
                <ul className="space-y-1 text-lg text-ink">{e.prevues.map((d, i) => <li key={`${d}${i}`}>{formatDateTime(d, l)}</li>)}</ul>
              </>
            ) : <p className="text-base text-ink-mid">{t("visites_aucune")}</p>}
          </>
        )}
      </section>
      <section className="space-y-4">
        <h2 className={TITRE}>{t("avis")}</h2>
        {e.indisponible.visites ? <p className="text-base text-ink-mid">{t("lecture_indisponible")}</p> : e.avis.length ? e.avis.map((a, i) => (
          <blockquote key={`${a.le}${i}`} className="border-t border-line pt-4">
            <p className="whitespace-pre-line text-lg text-ink break-words">{a.texte}</p>
            <footer className="mt-1 text-sm text-ink-mid">{t("avis_le", { date: formatDateOnly(a.le, l) })}</footer>
          </blockquote>
        )) : <p className="text-base text-ink-mid">{t("avis_aucun")}</p>}
      </section>
      <section className="space-y-3">
        <h2 className={TITRE}>{t("demander")}</h2>
        <p className="text-base text-ink-mid break-words">{t("demander_aide")}</p>
        <DemandeAction jeton={jeton} />
      </section>
    </div>
  );
}

export default withPageMessages(EspaceVendeurPage, ["espace_vendeur"]);
