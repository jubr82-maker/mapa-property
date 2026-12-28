"use client";

import { useMemo, useState, useTransition } from "react";
import { formatDateTime } from "@/lib/datetime";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Trash2 } from "lucide-react";
import { sendRefinement } from "@/app/admin/estimations/actions";
import { BoutonFerme } from "@/components/admin/aide/BoutonFerme";
import { ErreurExpliquee } from "@/components/admin/aide/ErreurExpliquee";
import { StatutExplique } from "@/components/admin/aide/StatutExplique";
import { MethodDetails } from "@/components/admin/MethodDetails";
import { formatPrice } from "@/lib/format/numbers";
import { Valeur } from "@/components/ui/Valeur";
import { Alerte, Etat } from "@/components/admin/Etat";
import { TexteEntier } from "@/components/ui/NomPropre";
import type { VueEnvoi } from "@/lib/estimation/envoi-unique";
import { EnvoiNonConfirme, JournalEnvois } from "./EnvoiNonConfirme";

type MethodKey =
  | "observatoire"
  | "sales_comparison"
  | "hedonic"
  | "income_capitalization"
  | "depreciated_replacement"
  | "statec_reference";

/** « deleted » : a la corbeille, un statut choisi la remet dans la liste. */
type Status = "new" | "in_progress" | "avis_sent" | "mandate_signed" | "closed" | "deleted";
/** Ou montrer le resultat : pres du champ touche, pas en bas de la page (IA53). */
type Zone = "suivi" | "poids";

interface MethodResult {
  applicable: boolean;
  price: number | null;
  details: Record<string, unknown>;
  warnings: string[];
}

interface Props {
  id: string;
  status: Status;
  notes: string | null;
  contactEmail: string | null;
  contactPhone: string | null;
  contactName: string | null;
  consent: boolean;
  rgpdConsentAt?: string | null;
  refinementSentAt: string | null;
  /** Etat de l'envoi unique de l'affinage ; null : SQL 74 pas encore lance. */
  refinementEnvoi: VueEnvoi;
  refinementJournal: string[];
  copieActive: boolean;
  methods: Record<string, MethodResult>;
  weightsInitial: Record<string, number>;
  statusLabels: Record<string, string>;
  methodLabels: Record<string, string>;
}

type RefinementFeedback =
  | { kind: "sent"; sentAt: string }
  | { kind: "error"; message: string }
  | null;

const METHOD_ORDER: MethodKey[] = [
  "observatoire",
  "hedonic",
  "statec_reference",
  "sales_comparison",
  "depreciated_replacement",
  "income_capitalization",
];

const STATUS_FLOW: Status[] = [
  "new",
  "in_progress",
  "avis_sent",
  "mandate_signed",
  "closed",
];

function fmtPrice(n: number | null) {
  if (n == null) return "";
  return formatPrice(n, "fr");
}

function roundDisplay(n: number) {
  return Math.round(n / 10000) * 10000;
}

export function EstimationDetailClient({
  id,
  status: initialStatus,
  notes: initialNotes,
  contactEmail,
  contactPhone,
  contactName,
  consent,
  rgpdConsentAt,
  refinementSentAt: initialRefinementSentAt,
  refinementEnvoi,
  refinementJournal,
  copieActive,
  methods,
  weightsInitial,
  statusLabels,
  methodLabels,
}: Props) {
  const t = useTranslations("admin_estimations");
  const tn = useTranslations("admin_notices");
  const router = useRouter();
  const [status, setStatus] = useState<Status>(initialStatus);
  const [notes, setNotes] = useState(initialNotes ?? "");
  const [justSentAt, setRefinementSentAt] = useState<string | null>(null);
  const refinementSentAt = initialRefinementSentAt ?? justSentAt;
  const [refinementFeedback, setRefinementFeedback] =
    useState<RefinementFeedback>(null);
  const [isSendingRefinement, startRefinementTransition] = useTransition();
  const [weights, setWeights] = useState<Record<MethodKey, number>>({
    observatoire: weightsInitial.observatoire ?? 1.0,
    sales_comparison: weightsInitial.sales_comparison ?? 0,
    hedonic: weightsInitial.hedonic ?? 0,
    income_capitalization: weightsInitial.income_capitalization ?? 0,
    depreciated_replacement: weightsInitial.depreciated_replacement ?? 0,
    statec_reference: weightsInitial.statec_reference ?? 0,
  });
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState<{ ok: boolean; text: string; zone: Zone } | null>(null);
  const tc = useTranslations("admin_complements");
  const resultat = (zone: Zone) =>
    savedMsg?.zone === zone ? (
      <p className="mt-2 text-sm" role={savedMsg.ok ? "status" : "alert"}>
        <Etat ok={savedMsg.ok}>{savedMsg.text}</Etat>
        {savedMsg.ok ? null : <ErreurExpliquee cle="commun.enregistrement" suite />}
      </p>
    ) : null;

  const aucuneMethode = !METHOD_ORDER.some((k) => methods[k]?.applicable && (methods[k]?.price ?? 0) > 0);
  /** Terrain, immeuble, commerce : le moteur n'a rien calcule, il n'y a aucune carte a montrer. */
  const sansMethodes = !METHOD_ORDER.some((k) => methods[k]);
  // null : aucun calcul possible, donc aucune fourchette a montrer ni a enregistrer (jamais « 0 € »).
  const recomputed = useMemo(() => {
    const applicable = METHOD_ORDER.filter(
      (k) => methods[k]?.applicable && (methods[k]?.price ?? 0) > 0,
    );
    const totalW = applicable.reduce((s, k) => s + weights[k], 0);
    if (totalW === 0) return null;
    let weighted = 0;
    for (const k of applicable) {
      const w = weights[k] / totalW;
      weighted += (methods[k].price as number) * w;
    }
    weighted = Math.round(weighted);
    // Fourchette indicative ±10% (confiance moyenne par défaut sur ajustement manuel)
    return {
      weighted,
      low: roundDisplay(weighted * 0.9),
      mid: roundDisplay(weighted),
      high: roundDisplay(weighted * 1.1),
    };
  }, [methods, weights]);

  // Message lisible à partir du code d'erreur renvoyé par l'API.
  async function errorMessage(res: Response): Promise<string> {
    const body = (await res.json().catch(() => ({}))) as { error?: string; message?: string };
    const code = body?.error ?? "";
    if (code === "not_found") return t("errors.notFound");
    if (code === "invalid_status") return t("errors.invalidStatus");
    if (code === "feature_unavailable") return t("errors.deleteUnavailable");
    if (res.status === 401 || res.status === 403) return t("errors.sessionExpired");
    // Motif reel renvoye par la route, sinon le statut HTTP.
    return body?.message || tn("err_http", { status: res.status });
  }


  /** Vrai si c'est enregistre. Le message reste jusqu'au prochain essai. */
  async function patchEstimation(payload: Record<string, unknown>, zone: Zone): Promise<boolean> {
    setSaving(true);
    setSavedMsg(null);
    try {
      const res = await fetch(`/api/admin/estimations/${id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        setSavedMsg({ ok: false, text: await errorMessage(res), zone });
        return false;
      }
      setSavedMsg({ ok: true, text: t("detail.saved"), zone });
      router.refresh();
      return true;
    } catch {
      setSavedMsg({ ok: false, text: tn("err_network"), zone });
      return false;
    } finally {
      setSaving(false);
    }
  }

  /** Le statut affiche est toujours celui de la base : un echec remet l'ancien. */
  async function changerStatut(s: Status) {
    const avant = status;
    setStatus(s);
    if (!(await patchEstimation({ status: s }, "suivi"))) setStatus(avant);
  }

  async function deleteEstimation() {
    if (
      !window.confirm(t("detail.deleteConfirm"))
    )
      return;
    setSaving(true);
    setSavedMsg(null);
    try {
      const res = await fetch(`/api/admin/estimations/${id}`, {
        method: "DELETE",
      });
      if (!res.ok) {
        setSavedMsg({ ok: false, text: await errorMessage(res), zone: "poids" });
        return;
      }
      router.push("/admin/estimations");
      router.refresh();
    } catch {
      setSavedMsg({ ok: false, text: tn("err_network"), zone: "poids" });
    } finally {
      setSaving(false);
    }
  }

  function setSliderValue(k: MethodKey, v: number) {
    setWeights((prev) => ({ ...prev, [k]: v }));
  }

  function resetDefaultWeights() {
    setWeights({
      observatoire: 1.0,
      sales_comparison: 0,
      hedonic: 0,
      income_capitalization: 0,
      depreciated_replacement: 0,
      statec_reference: 0,
    });
  }

  return (
    <>
      {/* Bloc contact + suivi */}
      <section className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="rounded-lg border border-[#3D4F63]/15 bg-white p-5">
          <h2 className="mb-3 font-mono text-[10px] uppercase tracking-widest text-[#3D4F63]/60">
            {t("detail.contactTitle")}
          </h2>
          <dl className="space-y-2 text-sm">
            {contactName && (
              <div className="flex justify-between gap-3">
                <dt className="text-[#1A1F2A]/60">{t("detail.name")}</dt>
                <dd className="font-medium text-[#1A1F2A]">{contactName}</dd>
              </div>
            )}
            <div className="flex justify-between gap-3">
              <dt className="text-[#1A1F2A]/60"><TexteEntier texte={t("detail.email")} /></dt>
              <dd className="font-medium text-[#1A1F2A]">
                {contactEmail ? (
                  <a className="underline hover:text-[#9E7B2A]" href={`mailto:${contactEmail}`}>
                    {contactEmail}
                  </a>
                ) : (
                  t("notProvided")
                )}
              </dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt className="text-[#1A1F2A]/60">{t("detail.phone")}</dt>
              <dd className="font-mono text-[#1A1F2A]">
                {contactPhone ? (
                  <a className="underline hover:text-[#9E7B2A]" href={`tel:${contactPhone}`}>
                    {contactPhone}
                  </a>
                ) : (
                  t("notProvided")
                )}
              </dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt className="text-[#1A1F2A]/60"><TexteEntier texte={t("detail.consent")} /></dt>
              <dd className="text-right">
                <Etat ok={Boolean(rgpdConsentAt || consent)} data-consentement>
                  {rgpdConsentAt
                    ? t("detail.consentGivenOn", { date: formatDateTime(rgpdConsentAt) })
                    : consent
                      ? t("detail.consentGiven")
                      : t("detail.consentMissing")}
                </Etat>
              </dd>
            </div>
          </dl>
        </div>

        <div className="rounded-lg border border-[#3D4F63]/15 bg-white p-5">
          <h2 className="mb-3 font-mono text-[10px] uppercase tracking-widest text-[#3D4F63]/60">
            <TexteEntier texte={t("detail.followUpTitle")} />
          </h2>
          <BoutonFerme className="ka-ferme-large" ferme={STATUS_FLOW.includes(status)} cle="estimations.statut_actuel" enCours={saving}>
          <div className="flex flex-wrap gap-2">
            {STATUS_FLOW.map((s) => {
              const isActive = s === status;
              return (
                <button
                  key={s}
                  type="button"
                  disabled={saving || isActive}
                  aria-pressed={isActive}
                  onClick={() => void changerStatut(s)}
                  className={`rounded-full border px-3 py-1 font-mono text-[10px] uppercase tracking-widest transition-colors ${
                    isActive
                      ? "border-[#9E7B2A] bg-[#9E7B2A] text-white"
                      : "kn-eteint border-[#3D4F63]/30 bg-white text-[#3D4F63] hover:border-[#9E7B2A] hover:text-[#9E7B2A]"
                  } disabled:cursor-not-allowed`}
                >
                  {statusLabels[s]}
                </button>
              );
            })}
          </div>
          </BoutonFerme>
          <p className="mt-1 text-sm">{status === "deleted" ? <strong>{statusLabels[status]}</strong> : <StatutExplique statut={`estimations.${status}`}><strong>{statusLabels[status]}</strong></StatutExplique>}</p>
          <div className="mt-4">
            <label htmlFor="estimation-notes" className="font-mono text-[10px] uppercase tracking-widest text-[#3D4F63]/60">
              {t("detail.notes")}
            </label>
            <textarea
              id="estimation-notes"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              onBlur={() => {
                if (notes !== (initialNotes ?? "")) {
                  void patchEstimation({ notes }, "suivi");
                }
              }}
              rows={3}
              placeholder={t("detail.notesPlaceholder")}
              className="mt-1 w-full rounded-md border border-[#3D4F63]/20 bg-white px-3 py-2 text-sm text-[#1A1F2A] placeholder:text-ink-soft placeholder:opacity-100 focus:border-[#9E7B2A] focus:outline-none"
            />
          </div>
          {resultat("suivi")}
        </div>
      </section>

      {/* Bloc "Proposer un affinage au client".
          Bouton desactive si consent absent OU mail deja envoye.
          Server action sendRefinement (auth check + garde-fous DB). */}
      <section className="rounded-lg border border-[#3D4F63]/15 bg-white p-5">
        <h2 className="mb-3 font-mono text-[10px] uppercase tracking-widest text-[#3D4F63]/60">
          {t("refinement.title")}
        </h2>
        {(() => {
          const noEmail = !contactEmail;
          const noConsent = consent !== true;
          const alreadySent = refinementSentAt != null;
          const aTrancher = !alreadySent && (refinementEnvoi?.etat === "non_confirme" || refinementEnvoi?.interrompu === true);
          const bloque = !refinementEnvoi || refinementEnvoi.etat !== "pret";
          const disabled =
            noEmail || noConsent || alreadySent || isSendingRefinement || bloque;
          let helper: string | null = null;
          if (noEmail) {
            helper = t("refinement.noEmail");
          } else if (noConsent) {
            helper = t("refinement.noConsent");
          } else if (alreadySent) {
            helper = t("refinement.sentOn", { date: formatDateTime(refinementSentAt as string) });
          } else if (bloque) {
            helper = t(`refinement.${!refinementEnvoi ? "sql74" : aTrancher ? "unconfirmed" : "in_progress"}`);
          }
          return (
            <>
              <p className="text-sm text-[#1A1F2A]/70">
                <TexteEntier texte={t("refinement.intro")} />
              </p>
              <div className="mt-3 flex flex-wrap items-center gap-3">
                <BoutonFerme enCours={isSendingRefinement}>
                <button
                  type="button"
                  disabled={disabled}
                  aria-describedby="affinage-raison"
                  data-raison-ecrite={helper ? true : undefined}
                  onClick={() => {
                    setRefinementFeedback(null);
                    startRefinementTransition(async () => {
                      // Reponse perdue : l'e-mail est peut-etre parti, l'ecran le dit (IA54).
                      const res = await sendRefinement(id).catch(() => null);
                      if (!res) {
                        setRefinementFeedback({ kind: "error", message: tc("envoi_incertain") });
                        router.refresh();
                        return;
                      }
                      if (res.ok) {
                        setRefinementSentAt(res.sentAt);
                        setRefinementFeedback({
                          kind: "sent",
                          sentAt: res.sentAt,
                        });
                        router.refresh();
                        return;
                      }
                      const msg =
                        res.reason === "no_email"
                          ? t("refinement.noEmail")
                          : res.reason === "no_consent"
                            ? t("refinement.noConsent")
                            : res.reason === "already_sent"
                              ? t("refinement.alreadySentOn", { date: formatDateTime(res.sentAt) })
                              : res.reason === "unauthorized"
                                ? t("errors.sessionExpired")
                                : res.reason === "not_found"
                                  ? t("errors.notFound")
                                  : t(`refinement.${res.reason}`);
                      setRefinementFeedback({ kind: "error", message: msg });
                      router.refresh();
                    });
                  }}
                  className="kn-btn"
                >
                  {isSendingRefinement
                    ? t("refinement.sending")
                    : alreadySent
                      ? t("refinement.alreadySent")
                      : t("refinement.send")}
                </button>
                </BoutonFerme>
                {helper && (
                  <p id="affinage-raison" className="font-mono text-[10px] uppercase tracking-[0.18em] text-[#1A1F2A]/60">
                    {helper}
                  </p>
                )}
              </div>
              {refinementFeedback?.kind === "sent" && (
                <p className="mt-3 text-sm" role="status">
                  <Etat ok><TexteEntier texte={t("refinement.sent", { date: formatDateTime(refinementFeedback.sentAt) })} /></Etat>
                </p>
              )}
              {refinementFeedback?.kind === "error" && (
                <Alerte className="mt-3 text-sm"><p>{refinementFeedback.message}</p></Alerte>
              )}
              {aTrancher || refinementJournal.length ? (
                <div className="kn-pile mt-3">
                  {aTrancher ? <EnvoiNonConfirme id={id} genre="affinage" rouvert={!!refinementEnvoi?.rouvert} interrompu={!!refinementEnvoi?.interrompu} copieActive={copieActive} /> : null}
                  <JournalEnvois lignes={refinementJournal} />
                </div>
              ) : null}
            </>
          );
        })()}
      </section>

      {/* Les 6 methodes - chacune avec son detail tabulaire repliable */}
      {sansMethodes ? null : (
      <section>
        <h2 className="mb-4 font-display text-lg font-bold text-[#1A1F2A]">
          {t("methods.title")}
        </h2>
        <p className="mb-4 text-xs text-[#1A1F2A]/60">
          <TexteEntier texte={t("methods.intro")} />
        </p>
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {METHOD_ORDER.map((k) => {
            const m = methods[k];
            if (!m) return null;
            const isObservatoire = k === "observatoire";
            const cardClass = isObservatoire
              ? "rounded-lg border-2 border-gold bg-white p-5 shadow-sm md:col-span-2"
              : m.applicable
                ? "rounded-lg border border-ink/15 bg-white p-4"
                : "rounded-lg border border-ink/10 bg-bg/40 p-4";
            const priceClass = isObservatoire
              ? "mt-1 font-display text-3xl font-bold text-gold-text"
              : m.applicable
                ? "mt-1 font-display text-xl font-bold text-gold-text"
                : "mt-1 font-display text-base text-ink-soft";
            return (
              <article key={k} className={cardClass}>
                <header className="flex items-baseline justify-between gap-2">
                  <p className="font-mono text-[10px] uppercase tracking-widest text-gold-text">
                    {methodLabels[k] ?? k}
                    {isObservatoire && (
                      <span className="ml-2 rounded bg-gold/10 px-1.5 py-0.5 text-[10px] text-gold-text">
                        {t("methods.source")}
                      </span>
                    )}
                  </p>
                </header>
                <p className={priceClass}>
                  {m.applicable ? fmtPrice(m.price) : t("methods.notApplicable")}
                </p>
                {!m.applicable && (
                  <p className="mt-2 text-xs italic text-ink-soft">
                    {(m.details as { reason?: string })?.reason ?? t("methods.noReason")}
                  </p>
                )}
                {m.applicable && m.details && (
                  <details className="mt-3" open={isObservatoire}>
                    <summary className="cursor-pointer font-mono text-[10px] uppercase tracking-widest text-ink-soft hover:text-ink">
                      {t("methods.details")}
                    </summary>
                    <MethodDetails
                      methodKey={k}
                      details={m.details as Record<string, unknown>}
                    />
                  </details>
                )}
                {m.warnings.length > 0 && (
                  <ul className="mt-2 space-y-1 text-xs">
                    {m.warnings.map((w, i) => (
                      <li key={i}><Etat ok={false}>{t("methods.warning", { text: w })}</Etat></li>
                    ))}
                  </ul>
                )}
              </article>
            );
          })}
        </div>
      </section>
      )}

      {/* Curseurs de pondération */}
      <section className="rounded-lg border border-[#3D4F63]/15 bg-white p-6">
        {aucuneMethode ? (
          <>
            <h2 className="font-display text-lg font-bold text-[#1A1F2A]">{t(sansMethodes ? "methods.title" : "weights.title")}</h2>
            <p className="mt-2 text-sm text-[#1A1F2A]" data-aucune-methode>{t("weights.aucune")}</p>
          </>
        ) : (
        <>
        <header className="mb-4 flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="font-display text-lg font-bold text-[#1A1F2A]">
              {t("weights.title")}
            </h2>
            <p className="mt-1 text-xs text-[#1A1F2A]/60">
              {t("weights.intro")}
            </p>
          </div>
          <button
            type="button"
            onClick={resetDefaultWeights}
            className="font-mono text-[10px] uppercase tracking-widest text-[#3D4F63]/60 hover:text-[#9E7B2A]"
          >
            {t("weights.reset")}
          </button>
        </header>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {METHOD_ORDER.map((k) => {
            const applicable = methods[k]?.applicable;
            return (
              <div key={k}>
                <div className="flex items-center justify-between text-sm">
                  <label
                    htmlFor={`poids-${k}`}
                    className={`font-mono text-[11px] uppercase tracking-widest ${
                      applicable ? "text-[#3D4F63]" : "text-[#1A1F2A]/30"
                    }`}
                  >
                    {methodLabels[k]}
                    {!applicable && ` ${t("weights.notApplicable")}`}
                  </label>
                  <span className="font-mono text-xs text-[#9E7B2A]">
                    <Valeur type="pourcentage" valeur={weights[k] * 100} decimales={0} />
                  </span>
                </div>
                <input
                  id={`poids-${k}`}
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={weights[k]}
                  disabled={!applicable}
                  onChange={(e) => setSliderValue(k, Number(e.target.value))}
                  className="mt-1 w-full accent-[var(--km-sapin)]"
                />
              </div>
            );
          })}
        </div>

        </>
        )}

        {recomputed ? (
        <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-[#3D4F63]/10 pt-4">
          <div>
            <p className="font-mono text-[10px] uppercase tracking-widest text-[#3D4F63]/60">
              {t("weights.newRange")}
            </p>
            <p className="mt-1 font-display text-xl font-bold text-[#9E7B2A]">
              {fmtPrice(recomputed.mid)}
            </p>
            <p className="font-mono text-[10px] text-[#1A1F2A]/60">
              {t("range", { low: fmtPrice(recomputed.low), high: fmtPrice(recomputed.high) })}
              {" · "}
              {t("weights.rawWeighted", { price: fmtPrice(recomputed.weighted) })}
            </p>
          </div>
          <BoutonFerme enCours={saving}>
          <button
            type="button"
            disabled={saving}
            onClick={() =>
              patchEstimation({
                weights_used: weights,
                client_output_override: {
                  price_low: recomputed.low,
                  price_mid: recomputed.mid,
                  price_high: recomputed.high,
                },
              }, "poids")
            }
            className="rounded-md bg-[#9E7B2A] px-5 py-2 font-mono text-[11px] uppercase tracking-widest text-white kn-eteint"
          >
            {saving ? t("saving") : t("weights.save")}
          </button>
          </BoutonFerme>
        </div>
        ) : aucuneMethode ? null : <p className="mt-6 text-sm text-ink">{t("weights.poidsNuls")}</p>}
        {resultat("poids")}
        {status === "deleted" ? null : (
        <div className="mt-6 flex flex-wrap items-center justify-between gap-4 border-t border-[#3D4F63]/15 pt-4">
          <p className="text-sm">
            <Etat ok={false}>{t("detail.dangerZone")}</Etat>
          </p>
          <BoutonFerme enCours={saving}>
            <button type="button" onClick={deleteEstimation} disabled={saving} className="kn-btn kn-btn-2" data-supprimer>
              <Trash2 className="kn-icone" aria-hidden="true" />
              {t("detail.delete")}
            </button>
          </BoutonFerme>
        </div>
        )}
      </section>
    </>
  );
}
