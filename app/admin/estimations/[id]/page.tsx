import { ouvrirFormulaire } from "@/lib/security/formulaires-crypto";
import { notFound } from "next/navigation";
import { AdminDateCell } from "@/components/admin/AdminDateCell";
import { supabaseService } from "@/lib/supabase-service";
import { requireAdminPage } from "@/lib/admin/require-admin";
import { logSensitive } from "@/lib/security/journal";
import { EstimationDetailClient } from "./EstimationDetailClient";
import { blocRendezVous } from "@/app/admin/agenda/bloc";
import { AidePage } from "@/components/admin/aide/AidePage";
import { PdfExportButton} from "@/components/admin/PdfExportButton";
import { ValueOpinionGenerator } from "@/components/admin/ValueOpinionGenerator";
import { getTranslations } from "next-intl/server";
import { ADMIN_LOCALE, formatDateTime } from "@/lib/datetime";
import type { NumberFormatters } from "@/lib/estimation/display";
import { parametresSaisis } from "@/lib/estimation/parametres";
import { Alerte, Etat } from "@/components/admin/Etat";
import { formatDecimal, formatPercent, formatPrice, formatRateFraction } from "@/lib/format/numbers";
import { ficheDuBien, libelleLieu, libelleLigne, libelleMontant, libelleSource, tEstimation, type Nombres } from "@/lib/estimation/avis-textes";
import { chargerReglages } from "@/lib/estimation/avis-donnees";
import { attendTarifs, dossierDe, type DemandeEstimation } from "@/lib/estimation/avis-serveur";
import { copieEnvoyesActive, outlookActif } from "@/lib/email/outlook";
import { adresseCourte, lireOrigine } from "@/lib/reseaux/liens";
import { baremeDe, facturationDe, lireVisite, prixHt, RAISONS, tarifVisite } from "@/lib/estimation/tarifs-visite";
import { envoiDeAvis, lireEnvoi, lireJournalEnvois, vueEnvoi, type GenreEnvoi } from "@/lib/estimation/envoi-unique";
import { lireRaisons, lireSuivi, raisonBloquee, rapportBloque } from "@/lib/estimation/visite-suivi";
import { LectureImpossible } from "@/components/admin/LectureImpossible";
import { safeError } from "@/lib/security/safe-log";
import { EffacerEstimation } from "./EffacerEstimation";
import { AvisDeValeur } from "./AvisDeValeur";
import { ChoisirRaison } from "./ChoisirRaison";
import { VisiteEtRapport } from "./VisiteEtRapport";
import { Valeur } from "@/components/ui/Valeur";
import { TexteEntier } from "@/components/ui/NomPropre";
import { Retour } from "@/app/admin/_k/Retour";

interface EstimationRow {
  id: string;
  inputs: Record<string, unknown>;
  contact_email: string | null;
  contact_phone: string | null;
  contact_name: string | null;
  consent: boolean;
  rgpd_consent_at?: string | null;
  refinement_sent_at?: string | null;
  client_output: {
    price_low: number;
    price_mid: number;
    price_high: number;
    confidence: "HIGH" | "MEDIUM" | "LOW";
  };
  internal_output: {
    methods: Record<
      string,
      {
        applicable: boolean;
        price: number | null;
        details: Record<string, unknown>;
        warnings: string[];
      }
    >;
    weighted_price: number;
    std_deviation_pct: number;
    confidence_score: number;
    warnings: string[];
    inputs_snapshot: Record<string, unknown>;
    weights_used: Record<string, number>;
    computed_at: string;
  };
  engine: string;
  status: "new" | "in_progress" | "avis_sent" | "mandate_signed" | "closed" | "deleted";
  notes: string | null;
  session_id: string | null;
  ip_hash: string | null;
  locale: string | null;
  created_at: string;
  updated_at: string;
}

const METHOD_KEYS = [
  "observatoire",
  "sales_comparison",
  "hedonic",
  "income_capitalization",
  "depreciated_replacement",
  "statec_reference",
];

const STATUS_KEYS = ["new", "in_progress", "avis_sent", "mandate_signed", "closed"];
const KNOWN_ENGINES = ["evs_5_methods", "hedonic_legacy", "manual_admin", "land_zone_2026", "manual_estimate"];
const KNOWN_CONFIDENCES = ["HIGH", "MEDIUM", "LOW", "MANUAL"];
const KNOWN_LOCALES = ["fr", "en", "de"];

const nombreOuRien = (v: unknown): number | undefined => (typeof v === "number" ? v : undefined);

function fmtPrice(n?: number | null) {
  if (n == null) return "";
  return formatPrice(n, ADMIN_LOCALE);
}


export default async function EstimationDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const { user } = await requireAdminPage();
  const t = await getTranslations({ locale: ADMIN_LOCALE, namespace: "admin_estimations" });
  const supabase = supabaseService();

  const { data: row, error } = await supabase
    .from("estimation_requests")
    .select("*")
    .eq("id", id)
    .maybeSingle();

  // Une panne n'est pas une page introuvable (IA48) ; 22P02 : identifiant mal ecrit.
  if (error && error.code !== "22P02") {
    console.error("[admin/estimations] lecture", safeError(error));
    return <><AidePage route="/admin/estimations/[id]" /><LectureImpossible parent="/admin/estimations" erreur={error} /></>;
  }
  if (!row) notFound();
  await logSensitive({ actor: user.email, action: "view", target: "estimation_requests", id });
  const lu = ouvrirFormulaire("estimation_requests", row) as EstimationRow;
  // 27 dec. 2026 : une demande sans chiffre automatique (terrain, immeuble,
  // commerce...) n'a ni methodes ni prix : jamais d'erreur a l'ouverture.
  const r: EstimationRow = {
    ...lu,
    client_output: lu.client_output ?? { price_low: 0, price_mid: 0, price_high: 0, confidence: "LOW" },
    internal_output: lu.internal_output ?? ({} as EstimationRow["internal_output"]),
  };
  const chiffre = r.client_output.price_mid > 0;
  // Publication d'ou vient la demande (E, 27 dec. 2026).
  const origine = lireOrigine((lu.inputs?.origine as { campagne?: unknown } | undefined)?.campagne);

  // Avis de valeur ligne par ligne, prepare a la reception (A5).
  const reglagesLus = await chargerReglages(supabase);
  const { reglages } = reglagesLus;
  const dossier = await dossierDe(supabase, lu as unknown as DemandeEstimation, reglagesLus);
  const te = tEstimation("fr");
  // Deux parcours : visite gratuite pour une vente, payante sinon (27 dec. 2026).
  const tv = await getTranslations({ locale: ADMIN_LOCALE, namespace: "admin_visite" });
  const visite = lireVisite(lu.inputs);
  const tn = await getTranslations({ locale: ADMIN_LOCALE, namespace: "admin_envoi" });
  const [suivi, envoiAvis, envoiRapport, envoiAffinage, raisons, journalEnvois] = await Promise.all([lireSuivi(supabase, id), lireEnvoi(supabase, id, "avis"), lireEnvoi(supabase, id, "rapport"), lireEnvoi(supabase, id, "affinage"), lireRaisons(supabase, id), lireJournalEnvois(supabase, id)]);
  const copieActive = copieEnvoyesActive();
  // La raison se change tant que le rapport n'est pas parti ; une facture notee ne bloque que le passage en Vente.
  const verrouRaison = raisonBloquee(lu.inputs?.delaiVente, envoiRapport, { ...suivi, facturation: "a_facturer" });
  const choix = (genre: GenreEnvoi) => journalEnvois.filter((x) => x.genre === genre).map((x) => tn(`journal_${x.evenement}`, { date: formatDateTime(x.le) }));
  // Le tarif suit la surface habitable declaree : un autre tarif avec la surface totale est signale, jamais applique seul.
  const tarifHabitable = tarifVisite(lu.inputs?.type, lu.inputs?.livingSurface, dossier.tarifs);
  const tarifTotal = tarifVisite(lu.inputs?.type, lu.inputs?.surfaceTotal, dossier.tarifs);
  const ecartSurface = visite.parcours === "convenance" && tarifHabitable && tarifTotal && tarifTotal.ht !== tarifHabitable.ht ? prixHt(tarifTotal, ADMIN_LOCALE) : null;
  const tarifActuel = tarifHabitable ? prixHt(tarifHabitable, ADMIN_LOCALE) : tv(baremeDe(lu.inputs?.type, lu.inputs?.livingSurface) ? "tarif_illisible" : "sur_devis");
  const confirmerTarif = visite.ecart && !suivi.tarifConfirmeLe;
  // Donnees a recopier par la comptabilite : seul endroit avec la TVA en euros et le total.
  const compte = visite.tarif && !confirmerTarif ? facturationDe(visite.tarif) : null;
  const centimes = (n: number) => formatPrice(n, ADMIN_LOCALE, { decimals: 2 });
  const donneesFacture: [string, string][] | null = compte && [
    [tv("facture_ht"), centimes(compte.ht)],
    [tv("facture_tva", { taux: formatPercent(visite.tarif!.tva, ADMIN_LOCALE) }), centimes(compte.montantTva)],
    [tv("facture_total"), centimes(compte.total)],
  ];
  const ligneTarif: [string, string][] = visite.parcours !== "convenance" ? []
    : !visite.tarif ? [[tv(visite.aConfirmer ? "tarif_a_confirmer" : "tarif_du_bien"), tarifActuel]]
    : [
        [tv("tarif_accepte"), prixHt(visite.tarif, ADMIN_LOCALE)],
        ...(visite.ecart ? [[tv("tarif_actuel"), tarifActuel] as [string, string]] : []),
        ...(visite.texte ? [[tv("texte_accepte"), visite.texte] as [string, string]] : []),
      ];
  const ficheVisite: [string, string][] = [
    [tv("raison"), visite.parcours ? te(`fiche.p_${lu.inputs.delaiVente}`) : tv("raison_absente")],
    [tv("visite"), tv(!visite.demandee ? "visite_non" : visite.parcours === "vente" ? "visite_gratuite" : "visite_payante")],
    ...ligneTarif,
    ...(visite.accepteLe ? [[tv("accepte_le"), formatDateTime(visite.accepteLe)] as [string, string]] : []),
    ...(visite.ecart && suivi.tarifConfirmeLe ? [[tv("tarif_confirme_le"), formatDateTime(suivi.tarifConfirmeLe)] as [string, string]] : []),
    ...(ecartSurface ? [[tv("surface_a_verifier"), tv("surface_ecart", { tarif: ecartSurface })] as [string, string]] : []),
  ];
  const nb: Nombres = {
    prix: (n) => formatPrice(n, ADMIN_LOCALE),
    decimal: (n) => formatDecimal(n, ADMIN_LOCALE),
    pourcent: (n) => formatPercent(n, ADMIN_LOCALE),
  };

  // La raison du jour, pas celle gardee avec le calcul.
  const inputs: Record<string, unknown> = { ...((r.internal_output?.inputs_snapshot ?? r.inputs) as Record<string, unknown>), ...(lu.inputs?.delaiVente ? { delaiVente: lu.inputs.delaiVente } : {}) };
  const methods = r.internal_output?.methods ?? {};
  const weights = r.internal_output?.weights_used ?? {};
  const empty = t("notProvided");
  const methodLabels: Record<string, string> = Object.fromEntries(
    METHOD_KEYS.map((k) => [k, t(`method.${k}`)]),
  );
  const statusLabels: Record<string, string> = Object.fromEntries(
    [...STATUS_KEYS, "deleted"].map((k) => [k, t(`status.${k}`)]),
  );
  const confidence = r.client_output.confidence as string;
  const confidenceText = KNOWN_CONFIDENCES.includes(confidence)
    ? t(`confidence.${confidence}`)
    : empty;

  // Nombres formates selon leur nature (surface, prix au m², rendement...),
  // jamais bruts (lib/estimation/display.ts).
  const numFmt: NumberFormatters = {
    price: (n) => formatPrice(n, ADMIN_LOCALE),
    decimal: (n, d) => formatDecimal(n, ADMIN_LOCALE, { maxDecimals: d }),
    percent: (f) => formatRateFraction(f, ADMIN_LOCALE),
    money: (n) => formatPrice(n, ADMIN_LOCALE, { decimals: 2 }),
    units: { sqm: t("units.sqm"), perSqm: t("units.perSqm"), perSqmMonth: t("units.perSqmMonth") },
  };
  const pays = new Intl.DisplayNames([ADMIN_LOCALE], { type: "region" });
  const parametres = parametresSaisis(inputs, { t, te, nombres: numFmt, date: (iso) => formatDateTime(iso), pays: (code) => pays.of(code) ?? code });

  return (
    <>
    <AidePage route="/admin/estimations/[id]" />
    {await blocRendezVous(supabase, user.email, "estimation", r.id, r.id)}
    <div className="space-y-8">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <Retour parent="/admin/estimations" />
          <h1 className="mt-2 font-display text-3xl font-bold text-[#1A1F2A]">
            {t("detail.title", { id: r.id.slice(0, 8) })}
          </h1>
          <div className="mt-1 font-mono text-xs text-[#1A1F2A]/60">
            <AdminDateCell
              createdAt={r.created_at}
              updatedAt={(row as { updated_at?: string | null }).updated_at}
              variant="long"
            />
          </div>
          {origine?.lien ? <p className="mt-1 text-sm text-[#1A1F2A]">{t("detail.source_lien", { lien: adresseCourte(origine.lien) })}</p> : null}
          <p className="mt-1 font-mono text-xs text-[#1A1F2A]/60">
            {t("detail.engineLabel")}{" "}
            <span className="font-semibold">
              {KNOWN_ENGINES.includes(r.engine) ? t(`engine.${r.engine}`) : r.engine}
            </span>
            {r.locale && (
              <>
                {" · "}
                {t("detail.language", {
                  language: KNOWN_LOCALES.includes(r.locale)
                    ? t(`language.${r.locale}`)
                    : r.locale,
                })}
              </>
            )}
          </p>
        </div>
        <div className="flex items-start gap-3">
          {chiffre ? (
          <div className="rounded-md border border-[#3D4F63]/15 bg-white px-4 py-3 text-right">
            <p className="font-mono text-[10px] uppercase tracking-widest text-[#3D4F63]/60">
              {t("detail.clientPrice")}
            </p>
            <p className="font-display text-2xl font-black text-[#9E7B2A]">
              {fmtPrice(r.client_output.price_mid)}
            </p>
            <p className="font-mono text-[10px] text-[#1A1F2A]/60">
              {t("range", {
                low: fmtPrice(r.client_output.price_low),
                high: fmtPrice(r.client_output.price_high),
              })}
            </p>
          </div>
          ) : null}
          <PdfExportButton href={`/api/admin/exports/estimations/${r.id}`} />
        </div>
      </header>

      {r.status === "deleted" ? <EffacerEstimation id={r.id} /> : null}

      <ChoisirRaison
        id={r.id}
        vue={typeof lu.inputs?.delaiVente === "string" ? lu.inputs.delaiVente : ""}
        raisons={RAISONS.map((x) => [x, te(`fiche.p_${x}`)])}
        parcours={visite.parcours}
        actuelle={(RAISONS as readonly unknown[]).includes(lu.inputs?.delaiVente) ? String(lu.inputs.delaiVente) : ""}
        verrou={verrouRaison ? tv(`erreur_${verrouRaison}`) : null}
        historique={raisons.map((x) => tv("raison_ligne", { date: formatDateTime(x.le), ancienne: x.ancienne ? te(`fiche.p_${x.ancienne}`) : tv("raison_absente"), nouvelle: te(`fiche.p_${x.nouvelle}`) }))}
      />

      {/* Reglages ou avis illisibles : jamais un avis calcule avec de fausses valeurs (I81). */}
      {dossier.panne ? <LectureImpossible /> : null}
      {dossier.avis ? (
        <AvisDeValeur
          key={`${dossier.statut}-${dossier.langue}`}
          envoi={vueEnvoi(envoiDeAvis(envoiAvis, dossier.statut, dossier.valideLe), dossier.valideLe)}
          journal={choix("avis")}
          copieActive={copieActive}
          attendTarifs={attendTarifs(dossier)}
          aQualifier={!visite.parcours}
          id={r.id}
          avis={dossier.avis}
          fiche={ficheDuBien(lu.inputs, te, nb, true)}
          libellesLignes={dossier.avis.lignes.map((l) => libelleLigne(te, l))}
          libellesMontants={dossier.avis.montants.map((m) => libelleMontant(te, m, nb))}
          source={libelleSource(te, dossier.avis.prixSource)}
          lieu={libelleLieu(te, dossier.avis.prixSource)}
          notes={dossier.avis.notes.map((n) => te(`repere.note_${n}`))}
          langue={dossier.langue}
          statut={envoiAvis.etat === "envoye" ? "envoye" : dossier.statut}
          echeance={dossier.echeance}
          maintenant={new Date().toISOString()}
          achat={{ prixAchat: nombreOuRien(lu.inputs.prixAchat), anneeAchat: nombreOuRien(lu.inputs.anneeAchat) }}
          divers={reglages.divers}
          disponible={dossier.disponible}
          outlook={outlookActif()}
          aEmail={Boolean(r.contact_email)}
        />
      ) : null}

      <VisiteEtRapport
        id={r.id}
        parcours={visite.parcours}
        fiche={ficheVisite}
        facturation={visite.parcours === "convenance" ? {
          etat: suivi.facturation,
          numero: suivi.numeroFacture,
          note: !suivi.paiementLe ? tv("jamais_facture") : [tv(`${suivi.facturation}_le`, { date: formatDateTime(suivi.paiementLe) }), ...(suivi.numeroFacture ? [tv("facture_numero_note", { numero: suivi.numeroFacture })] : [])].join(" "),
          journal: suivi.factures.map((x) => tv(x.numero ? "facturation_ligne_numero" : "facturation_ligne", { date: formatDateTime(x.le), etat: tv(`facturation_${x.etat}`), numero: x.numero ?? "" })),
        } : null}
        journal={choix("rapport")}
        copieActive={copieActive}
        confirmerTarif={confirmerTarif}
        donneesFacture={donneesFacture}
        devis={visite.surDevis ? { envoye: !!suivi.devisLe, note: suivi.devisLe ? tv("devis_envoye_le", { date: formatDateTime(suivi.devisLe) }) : tv("devis_aide") } : null}
        visite={visite.demandee ? { etat: suivi.visite, note: suivi.visiteLe ? tv(`visite_${suivi.visite}_le`, { date: formatDateTime(suivi.visiteLe) }) : tv("visite_aide") } : null}
        envoi={vueEnvoi(envoiRapport)}
        bloque={rapportBloque(visite.parcours, suivi)}
        disponible={suivi.disponible}
        email={r.contact_email}
      />

      {/* Bloc Contact + Workflow status */}
      <EstimationDetailClient
        id={r.id}
        status={r.status}
        notes={r.notes}
        contactEmail={r.contact_email}
        contactPhone={r.contact_phone}
        contactName={r.contact_name}
        consent={r.consent}
        rgpdConsentAt={
          r.rgpd_consent_at ??
          ((r.inputs as { rgpdConsent?: boolean })?.rgpdConsent === true
            ? r.created_at
            : null)
        }
        refinementSentAt={r.refinement_sent_at ?? (envoiAffinage.etat === "envoye" ? envoiAffinage.le : null)}
        refinementEnvoi={vueEnvoi(envoiAffinage)}
        refinementJournal={choix("affinage")}
        copieActive={copieActive}
        methods={methods}
        weightsInitial={weights}
        statusLabels={statusLabels}
        methodLabels={methodLabels}
      />

      {/* Inputs snapshot */}
      <section className="rounded-lg border border-[#3D4F63]/15 bg-white p-6">
        <h2 className="mb-4 font-display text-lg font-bold text-[#1A1F2A]">
          {t("detail.inputsTitle")}
        </h2>
        <dl className="grid grid-cols-1 gap-x-6 gap-y-2 text-sm sm:grid-cols-2 md:grid-cols-3" data-parametres-saisis>
          {parametres.map((p) => (
            <div key={p.cle} className="flex min-w-0 justify-between gap-2">
              <dt className="min-w-0 break-words font-mono text-[10px] uppercase tracking-widest text-[#1A1F2A]/70">
                {p.libelle}
              </dt>
              <dd className="min-w-0 break-words text-right text-[#1A1F2A]">
                {p.valeur}
              </dd>
            </div>
          ))}
        </dl>
      </section>

      {/* Indicateurs croisés */}
      {chiffre && r.internal_output.std_deviation_pct !== undefined ? (
      <section className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <div className="rounded-lg border border-[#3D4F63]/15 bg-white p-4">
          <p className="font-mono text-[10px] uppercase tracking-widest text-[#3D4F63]/60">
            {t("detail.confidence")}
          </p>
          <p className="mt-1 font-display text-2xl font-bold text-[#1A1F2A]">
            {confidence === "HIGH" || confidence === "LOW" ? <Etat ok={confidence === "HIGH"}>{confidenceText}</Etat> : confidenceText}
          </p>
          <p className="mt-1 font-mono text-[10px] text-[#1A1F2A]/60">
            {t("detail.score", { score: r.internal_output.confidence_score ?? 0 })}
          </p>
        </div>
        <div className="rounded-lg border border-[#3D4F63]/15 bg-white p-4">
          <p className="font-mono text-[10px] uppercase tracking-widest text-[#3D4F63]/60">
            {t("detail.spread")}
          </p>
          <p className="mt-1 font-display text-2xl font-bold text-[#1A1F2A]">
            <Valeur type="pourcentage" valeur={r.internal_output.std_deviation_pct} />
          </p>
          <p className="mt-1 font-mono text-[10px] text-[#1A1F2A]/60">
            <TexteEntier texte={t("detail.spreadHint")} />
          </p>
        </div>
        <div className="rounded-lg border border-[#3D4F63]/15 bg-white p-4">
          <p className="font-mono text-[10px] uppercase tracking-widest text-[#3D4F63]/60">
            {t("detail.weightedPrice")}
          </p>
          <p className="mt-1 font-display text-2xl font-bold text-[#1A1F2A]">
            {fmtPrice(r.internal_output.weighted_price)}
          </p>
          <p className="mt-1 font-mono text-[10px] text-[#1A1F2A]/60">
            {t("detail.beforeRounding")}
          </p>
        </div>
      </section>
      ) : null}

      {/* Points d'attention globaux */}
      {r.internal_output.warnings?.length > 0 && (
        <Alerte role="region" aria-label={t("detail.warnings", { count: r.internal_output.warnings.length })}>
          <h3 className="font-display text-base font-bold">
            {t("detail.warnings", { count: r.internal_output.warnings.length })}
          </h3>
          <ul className="space-y-1 text-sm">
            {r.internal_output.warnings.map((w, i) => (
              <li key={i}>· {w}</li>
            ))}
          </ul>
        </Alerte>
      )}

      {/* Avis de valeur MAPA Property (PDF, 9 pages) : langue choisie a la
          generation, telechargement direct (aucun stockage), journal. */}
      <section className="rounded-lg border border-[#3D4F63]/15 bg-white p-6" data-admin-value-opinion>
        <p className="font-mono text-[10px] uppercase tracking-widest text-[#3D4F63]/60">
          {t("detail.avisTitle")}
        </p>
        <p className="mt-2 text-sm text-[#1A1F2A]/70"><TexteEntier texte={t("detail.avisText")} /></p>
        <ValueOpinionGenerator
          estimationId={r.id}
          defaultLang={(r.locale && KNOWN_LOCALES.includes(r.locale) ? r.locale : "fr") as "fr" | "en" | "de"}
        />
      </section>
    </div>
    </>
  );
}

export const dynamic = "force-dynamic";
