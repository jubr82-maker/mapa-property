// Espace proprietaire (janv. 2027) : page ouverte par un lien prive, sans mot
// de passe. Le bien vient du jeton, jamais de l'adresse. Jamais indexee,
// jamais mise en cache, jamais mesuree ; des nombres, aucun nom d'acquereur.
import type { Metadata } from "next";
import { headers } from "next/headers";
import Image from "next/image";
import type { ReactNode } from "react";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { formatDateOnly } from "@/lib/datetime";
import { formatNumber, formatWithUnit, insecable } from "@/lib/format/numbers";
import { isOptimizedImageSrc } from "@/lib/image-hosts";
import { ouvrirEspaceProprietaire, type EspaceProprietaire, type Nombre } from "@/lib/proprietaire/espace";
import { estLangueProprietaire, type LangueProprietaire } from "@/lib/proprietaire/regles";
import { safeError } from "@/lib/security/safe-log";
import { supabaseService } from "@/lib/supabase-service";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "espace_proprietaire" });
  return { title: `${t("titre")}, MAPA Property`, robots: { index: false, follow: false }, referrer: "no-referrer", openGraph: null, twitter: null };
}

export default async function EspaceProprietairePage({ params }: { params: Promise<{ locale: string; jeton: string }> }) {
  const { locale, jeton } = await params;
  setRequestLocale(locale);
  const l: LangueProprietaire = estLangueProprietaire(locale) ? locale : "fr";
  const t = await getTranslations({ locale: l, namespace: "espace_proprietaire" });
  const h = await headers();
  const ip = h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip")?.trim() || "unknown";
  const r = await ouvrirEspaceProprietaire(supabaseService(), jeton, ip, l).catch((e) => {
    console.error("[espace-proprietaire] page", safeError(e));
    return { etat: "panne" as const };
  });
  return (
    <div className="page-marges pt-28 pb-20 lg:pt-36">
      <div className="page-large">
        <h1 className="t-h1 break-words">{t("titre")}</h1>
        {r.etat === "ok" ? <Contenu e={r.espace} l={l} /> : <p className="mt-6 text-lg text-ink break-words" role="alert">{t(r.etat === "limite" ? "trop_ouvertures" : r.etat === "panne" ? "panne" : "lien_invalide")}</p>}
        <p className="mt-12"><Link href="/contact" className="inline-flex min-h-[52px] max-w-full items-center justify-center rounded-full bg-ink px-6 py-3 text-center text-[15px] font-semibold text-bg">{t("contacter")}</Link></p>
      </div>
    </div>
  );
}

const TITRE = "font-display text-3xl font-bold text-ink break-words";
const NOTE = "text-base text-ink-mid break-words";

async function Contenu({ e, l }: { e: EspaceProprietaire; l: LangueProprietaire }) {
  const t = await getTranslations({ locale: l, namespace: "espace_proprietaire" });
  /** Un nombre enregistre ; zero ou panne : une phrase. Rien ne l'enregistre : rien. */
  const chiffre = (cle: string, valeur: Nombre, nom: string, zero: string, note?: ReactNode) =>
    valeur === "absent" ? null : (
      <li key={cle} className="min-w-0" data-chiffre={cle}>
        {valeur === "panne" ? <p className={NOTE}>{t("chiffre_panne", { nom })}</p> : valeur === 0 ? <p className="text-lg text-ink break-words">{zero}</p> : (
          <p className="text-lg text-ink break-words"><strong className="block font-display text-5xl font-bold">{formatNumber(valeur, l)}</strong>{nom}</p>
        )}
        {note && typeof valeur === "number" ? <p className={`mt-1 ${NOTE}`}>{note}</p> : null}
      </li>
    );
  const c = e.comparaison;
  const m2 = (n: number) => formatWithUnit(n, "€/m²", l, { maxDecimals: 0 });
  const date = (d: string) => insecable(formatDateOnly(d, l));
  const total = typeof e.vues.total === "number" ? e.vues.total : 0;
  return (
    <div className="mt-8 space-y-14">
      <section className="grid items-center gap-8 md:grid-cols-2">
        {e.photo ? <div className="relative aspect-[4/3] overflow-hidden rounded-2xl bg-bg-soft"><Image src={e.photo} alt="" fill sizes="(max-width: 768px) 100vw, 50vw" className="object-cover" unoptimized={!isOptimizedImageSrc(e.photo)} /></div> : null}
        <div className="min-w-0 space-y-2">
          <h2 className="t-h2 break-words">{e.titre ?? t("bien_sans_titre")}</h2>
          {e.ville ? <p className="text-lg text-ink-mid break-words">{e.ville}</p> : null}
          {e.enLigne ? null : <p className={NOTE}>{t("hors_ligne")}</p>}
        </div>
      </section>

      <section className="space-y-6" data-bloc="chiffres">
        <h2 className={TITRE}>{t("chiffres")}</h2>
        <ul className="grid grid-cols-1 gap-8 sm:grid-cols-2 lg:grid-cols-4">
          {chiffre("vues", total ? e.vues.mois : e.vues.total, t("vues"), total ? t("vues_mois_zero") : t("vues_zero"), total ? t("vues_note", { total }) : null)}
          {chiffre("demandes", e.demandes, t("demandes"), t("demandes_zero"))}
          {chiffre("visites_faites", e.visites.faites, t("visites_faites"), t("visites_faites_zero"))}
          {chiffre("visites_prevues", e.visites.prevues, t("visites_prevues"), t("visites_prevues_zero"))}
        </ul>
        <p className={NOTE}>{t("chiffres_note")}</p>
      </section>

      {e.avis ? (
        <section className="space-y-3" data-bloc="avis">
          <h2 className={TITRE}>{t("avis")}</h2>
          {e.avis === "panne" ? <p className={NOTE}>{t("avis_panne")}</p> : <><p className="max-w-4xl whitespace-pre-line text-lg text-ink break-words">{e.avis.texte}</p><p className={NOTE}>{t("avis_le", { date: date(e.avis.le) })}</p></>}
        </section>
      ) : null}

      {c ? (
        <section className="space-y-6" data-bloc="comparaison">
          <h2 className={TITRE}>{t("comparaison", { commune: c.commune })}</h2>
          <dl className="grid grid-cols-1 gap-8 sm:grid-cols-2 lg:grid-cols-3">
            {c.bienM2 && c.surface ? <div className="min-w-0"><dt className="text-lg text-ink break-words">{t("prix_bien")}</dt><dd className="font-display text-4xl font-bold text-ink">{m2(c.bienM2)}</dd><dd className={NOTE}>{t("prix_bien_note", { surface: formatWithUnit(c.surface, "m²", l) })}</dd></div> : null}
            {c.lignes.map((x) => (
              <div key={x.genre} className="min-w-0" data-officiel={x.genre}>
                <dt className="text-lg text-ink break-words">{t(`prix_${x.genre}`)}</dt>
                <dd className="font-display text-4xl font-bold text-ink">{m2(x.prix)}</dd>
                {x.bas && x.haut ? <dd className={NOTE}>{t("fourchette", { bas: m2(x.bas), haut: m2(x.haut) })}</dd> : null}
                {x.n ? <dd className={NOTE}>{x.genre === "maison_annonce" ? t("nombre_annonces", { n: x.n }) : t("nombre_ventes", { n: x.n })}</dd> : null}
              </div>
            ))}
          </dl>
          <p className="max-w-4xl text-base text-ink break-words">{c.lignes[0].genre === "maison_annonce" ? t("comparaison_maison") : t("comparaison_appart")}</p>
          <p className="text-sm text-ink-mid break-words">{t("source", { du: date(c.du), au: date(c.au), publie: date(c.publieLe) })}</p>
        </section>
      ) : null}
    </div>
  );
}
