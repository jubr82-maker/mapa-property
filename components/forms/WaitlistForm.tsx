"use client";

// Inscription a l'avant-premiere. 25 dec. 2026 : recherche a choix ferme
// (achat ou location, type, localites du registre officiel comme dans
// l'admin, budget, chambres, delai) ; accord explicite obligatoire.
// Reutilise Turnstile + honeypot. POST -> /api/liste-attente.

import { getAttribution } from "@/lib/pilotage/attribution-client";
import { useId, useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { LuLocalityField } from "@/components/forms/LuLocalityField";
import { CHAMBRES_MAX, DELAIS_ACQUEREUR, LIEUX_MAX, PROJETS_ACQUEREUR, TYPES_ACQUEREUR } from "@/lib/crm/recherche-choix";
import type { LuPlace } from "@/lib/geo/lu-place-match";
import { Turnstile, type TurnstileHandle } from "@/components/ui/Turnstile";
import { Link } from "@/i18n/navigation";
import { posterFormulaire, type ErreurEnvoi } from "@/lib/forms/envoi-formulaire";
import { LONGUEURS } from "@/lib/forms/listes";
import { track, trackLead } from "@/lib/tracking/track";

type Status = "idle" | "submitting" | "success" | "error";

const sitekey = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;
const turnstileEnabled = Boolean(sitekey);

export function WaitlistForm({ places }: { places: LuPlace[] }) {
  const locale = useLocale();
  const t = useTranslations("waitlist_page");
  const tForm = useTranslations("form");
  const [status, setStatus] = useState<Status>("idle");
  const [erreur, setErreur] = useState<ErreurEnvoi>("panne");
  const turnstileRef = useRef<TurnstileHandle>(null);
  const aideId = useId();
  const [token, setToken] = useState<string | null>(null);
  const [captchaFailed, setCaptchaFailed] = useState(false);
  const [projet, setProjet] = useState<(typeof PROJETS_ACQUEREUR)[number]>("achat");
  const [types, setTypes] = useState<string[]>([]);
  const [lieux, setLieux] = useState<LuPlace[]>([]);
  const [manque, setManque] = useState(false);
  const [rgpd, setRgpd] = useState(false);

  const captchaReady = !turnstileEnabled || Boolean(token) || captchaFailed;

  const onSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (status === "submitting") return;
    setManque(!types.length || !lieux.length);
    if (!types.length || !lieux.length) return;
    setStatus("submitting");
    const form = e.currentTarget;
    const formData = new FormData(form);
    const payload = {
      first_name: String(formData.get("first_name") ?? "").trim(),
      last_name: String(formData.get("last_name") ?? "").trim(),
      email: String(formData.get("email") ?? "").trim(),
      recherche: {
        projet,
        types,
        lieux: lieux.map((l) => ({ name: l.name, commune: l.commune })),
        budget: Number(String(formData.get("budget") ?? "").replace(/\D/g, "")),
        chambres: Number(formData.get("chambres") ?? 0),
        delai: String(formData.get("delai") ?? ""),
      },
      rgpd_consent: rgpd,
      lang: locale,
      honeypot: String(formData.get("honeypot") ?? ""),
      turnstile_token: token ?? undefined,
    };
    const envoi = await posterFormulaire("/api/liste-attente", { ...payload, attribution: getAttribution() }, () => {
      // Jeton a usage unique : un nouveau pour un nouvel essai.
      turnstileRef.current?.reset();
      setToken(null);
    });
    if (envoi.ok) {
      setStatus("success");
      form.reset();
      setTypes([]);
      setLieux([]);
      setRgpd(false);
      trackLead("waitlist", locale);
      track("form_submit", { form: "waitlist" });
      return;
    }
    setErreur(envoi.erreur);
    setStatus("error");
  };

  const errorMessage =
    erreur === "captcha" ? t("error_captcha") : erreur === "saisie" ? t("error_invalid") : tForm(erreur === "limite" ? "error_limit" : "error_server");
  const submitDisabled = status === "submitting" || !rgpd || !captchaReady;

  if (status === "success") {
    return (
      <div role="status" className="rounded-xl border border-gold bg-gold/5 p-6 text-ink">
        <p className="font-mono text-xs uppercase tracking-[0.3em] text-gold-deep">
          {tForm("success_eyebrow")}
        </p>
        <p className="mt-2 font-display text-xl font-bold">
          {t("success_title")}
        </p>
        <p className="mt-2 text-sm text-ink-mid">{t("success_text")}</p>
      </div>
    );
  }

  return (
    <form onSubmit={onSubmit} className="grid grid-cols-1 gap-4">
      {/* Honeypot anti-bot (hors flux visuel). */}
      <input
        type="text"
        name="honeypot"
        tabIndex={-1}
        autoComplete="off"
        aria-hidden
        className="pointer-events-none absolute -left-[9999px] size-0 opacity-0"
      />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field name="first_name" label={t("label_first_name")} autoComplete="given-name" maxLength={LONGUEURS.nom} required />
        <Field name="last_name" label={t("label_last_name")} autoComplete="family-name" maxLength={LONGUEURS.nom} required />
      </div>
      <Field name="email" type="email" label={t("label_email")} autoComplete="email" maxLength={LONGUEURS.email} required />
      <fieldset className="flex min-w-0 flex-col gap-2">
        <legend className={LABEL}>{t("label_projet")}</legend>
        <div className="flex flex-wrap gap-x-6">
          {PROJETS_ACQUEREUR.map((p) => (
            <label key={p} className={CHOIX}>
              <input type="radio" name="projet" value={p} checked={projet === p} onChange={() => setProjet(p)} className="size-5 accent-gold-deep" />
              {t(`projet_${p}`)}
            </label>
          ))}
        </div>
      </fieldset>
      <fieldset className="flex min-w-0 flex-col gap-2">
        <legend className={LABEL}>{t("label_types")}</legend>
        <div className="flex flex-wrap gap-x-6">
          {TYPES_ACQUEREUR.map((x) => (
            <label key={x} className={CHOIX}>
              <input type="checkbox" checked={types.includes(x)} onChange={(e) => setTypes(e.target.checked ? [...types, x] : types.filter((y) => y !== x))} className="size-5 accent-gold-deep" />
              {t(`type_${x}`)}
            </label>
          ))}
        </div>
      </fieldset>
      <div className="flex min-w-0 flex-col gap-2">
        <span className={LABEL}>{t("label_lieux")}</span>
        {lieux.length > 0 && (
          <ul className="flex flex-wrap gap-2">
            {lieux.map((l) => (
              <li key={`${l.name}|${l.commune}`}>
                <button
                  type="button"
                  onClick={() => setLieux(lieux.filter((x) => x !== l))}
                  aria-label={t("retirer_lieu", { lieu: l.name })}
                  className="inline-flex min-h-11 items-center gap-2 rounded-full border border-line-strong px-4 text-left text-sm text-ink"
                >
                  {l.name}
                  <span aria-hidden>×</span>
                </button>
              </li>
            ))}
          </ul>
        )}
        {lieux.length < LIEUX_MAX && (
          <LuLocalityField
            places={places}
            value={null}
            onChange={(l) => {
              if (l && !lieux.some((x) => x.name === l.name && x.commune === l.commune)) setLieux([...lieux, l]);
            }}
            className="min-h-11 w-full rounded-md border border-line-strong bg-bg px-4 py-2.5 text-left text-sm text-ink focus:border-gold focus:outline-none"
          />
        )}
      </div>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field name="budget" label={t(projet === "achat" ? "label_budget_achat" : "label_budget_loyer")} inputMode="numeric" required />
        <Choix name="chambres" label={t("label_chambres")} options={Array.from({ length: CHAMBRES_MAX + 1 }, (_, n) => [String(n), n ? t("chambres_n", { n }) : t("chambres_0")])} />
      </div>
      <Choix name="delai" label={t("label_delai")} options={DELAIS_ACQUEREUR.map((d) => [d, t(`delai_${d}`)])} />
      {manque && (
        <p role="alert" className="text-sm text-[var(--erreur)]">
          {t("error_choix")}
        </p>
      )}

      <Turnstile
        ref={turnstileRef}
        onToken={setToken}
        onUnavailable={() => setCaptchaFailed(true)}
        className="mt-2"
      />

      {status === "error" && (
        <p role="alert" className="rounded-md border border-[var(--erreur)] px-4 py-2 text-sm text-[var(--erreur)]">
          {errorMessage}
        </p>
      )}

      <label className="flex items-start gap-3 text-sm leading-snug text-ink-mid">
        <input
          type="checkbox"
          checked={rgpd}
          onChange={(e) => setRgpd(e.target.checked)}
          className="mt-0.5 size-4 accent-gold-deep"
        />
        <span>
          {t("label_rgpd")}{" "}
          <Link
            href="/legal/rgpd"
            target="_blank"
            className="underline hover:text-gold-deep"
          >
            {t("rgpd_policy_link")}
          </Link>
        </span>
      </label>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p id={aideId} className="text-xs text-ink-soft">{rgpd ? t("rgpd_notice") : tForm("missing_hint")}</p>
        <button
          type="submit"
          aria-describedby={aideId}
          disabled={submitDisabled}
          className="gold-shine-bg inline-flex items-center justify-center gap-2 rounded-full px-6 py-3 font-mono text-xs font-semibold uppercase tracking-[0.2em] text-bg-contrast transition-transform hover:scale-[1.02] disabled:scale-100 disabled:opacity-80"
        >
          {status === "submitting"
            ? t("submitting")
            : !captchaReady
              ? tForm("captcha_pending")
              : t("submit")}
          <span aria-hidden>→</span>
        </button>
      </div>
    </form>
  );
}

const LABEL = "font-mono text-[10px] uppercase tracking-[0.25em] text-ink-soft";
const CHOIX = "flex min-h-11 items-center gap-2 text-sm text-ink";
const SAISIE = "min-h-11 w-full rounded-md border border-line-strong bg-bg px-4 py-2.5 text-sm text-ink placeholder:text-ink-soft focus:border-gold focus:outline-none";

function Choix({ name, label, options }: { name: string; label: string; options: string[][] }) {
  return (
    <label className="flex min-w-0 flex-col gap-1.5">
      <span className={LABEL}>{label}</span>
      <select name={name} className={SAISIE}>
        {options.map(([v, l]) => (
          <option key={v} value={v}>
            {l}
          </option>
        ))}
      </select>
    </label>
  );
}

function Field({ name, label, type = "text", required, inputMode, autoComplete, maxLength }: { name: string; label: string; type?: string; required?: boolean; inputMode?: "numeric"; autoComplete?: string; maxLength?: number }) {
  return (
    <label className="flex min-w-0 flex-col gap-1.5">
      <span className={LABEL}>
        {label}
        {required && <span className="ml-1 text-gold-deep">*</span>}
      </span>
      <input name={name} type={type} inputMode={inputMode} autoComplete={autoComplete} maxLength={maxLength} required={required} className={SAISIE} />
    </label>
  );
}
