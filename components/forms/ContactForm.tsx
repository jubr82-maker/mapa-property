"use client";

import { getAttribution } from "@/lib/pilotage/attribution-client";
import dynamic from "next/dynamic";
import { useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Turnstile, type TurnstileHandle } from "@/components/ui/Turnstile";
import { CountrySelect } from "@/components/ui/CountrySelect";
import { PhoneInput } from "@/components/ui/PhoneInput";
import { Link } from "@/i18n/navigation";
import { DEFAULT_COUNTRY } from "@/lib/countries";
import { leadFormTypeOf, track, trackLead } from "@/lib/tracking/track";
import type { LuPlace } from "@/lib/geo/lu-place-match";
import { TexteEntier } from "@/components/ui/NomPropre";

// Liste fermee des localites du Luxembourg (oct. 2026), chargee a la
// demande : seules les pages de mandat telechargent ce code. Rendue aussi
// par le serveur ; tant que le code arrive, la meme case reste visible.
export function CaseLocalite() {
  const t = useTranslations("form");
  return (
    <span className="flex w-full items-center justify-between gap-2 rounded-md border border-line bg-bg px-4 py-2.5 text-sm" data-localite-attente>
      <span className="text-ink-soft">{t("city_lu_choose")}</span>
      <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" className="h-4 w-4 shrink-0">
        <path d="M5 7.5l5 5 5-5" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </span>
  );
}

const LuLocalityField = dynamic(() => import("./LuLocalityField").then((m) => m.LuLocalityField), { loading: CaseLocalite });

interface Props {
  type: string;
  source?: string;
  propertyRef?: string;
  /** Titre du bien concerné (fiche bien) — transmis à GA4/tracking pour
   *  identifier quels biens génèrent des leads. Absent hors contexte bien. */
  propertyTitle?: string;
  defaultMessage?: string;
  showSubject?: boolean;
  /**
   * Localites officielles du Luxembourg (registre CACLR), transmises par les
   * pages de mandat : pays Luxembourg = liste fermee, jamais de texte libre.
   */
  luPlaces?: LuPlace[];
}

type Status = "idle" | "submitting" | "success" | "error";
type ErrorKind = "captcha" | "invalid" | "generic";

const sitekey = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;
const turnstileEnabled = Boolean(sitekey);

// Sprint MANDATS-A PARTIE 2 : detection des formulaires de mandat.
// Pour ces types, on affiche un champ "Localite du bien" obligatoire.
// Aucun autre usage (general_contact, property_request, nda_request,
// waitlist, etc.) ne le voit.
function isMandateFormType(type: string): boolean {
  return type.startsWith("mandate_") || type === "search_mandate";
}

export function ContactForm({
  type,
  source = "website",
  propertyRef,
  propertyTitle,
  defaultMessage = "",
  showSubject = false,
  luPlaces,
}: Props) {
  const locale = useLocale();
  const t = useTranslations("form");
  const tRgpd = useTranslations("rgpd");
  const [status, setStatus] = useState<Status>("idle");
  const [errorKind, setErrorKind] = useState<ErrorKind>("generic");
  const [token, setToken] = useState<string | null>(null);
  const [captchaFailed, setCaptchaFailed] = useState(false);
  const turnstileRef = useRef<TurnstileHandle>(null);
  const [country, setCountry] = useState(DEFAULT_COUNTRY);
  const [city, setCity] = useState("");
  const [luPlace, setLuPlace] = useState<LuPlace | null>(null);
  const [rgpd, setRgpd] = useState(false);
  const isMandateForm = isMandateFormType(type);
  // Code pays de CountrySelect : "LU" (aucun module de recherche ici, seul
  // le champ charge a la demande l'embarque).
  const luCity = isMandateForm && Boolean(luPlaces) && country === "LU";

  // Si Turnstile n'est pas configuré côté client, on autorise la soumission
  // sans token (le back-end fait le bon choix : skip dev / fail prod).
  // Si configuré, on attend un token AVANT le submit — SAUF si Turnstile
  // est indisponible (script bloqué/timeout 10 s) : on débloque alors et
  // on laisse le serveur valider/rejeter (BUG T3 : plus de moulinage
  // infini sur « Vérification anti-spam en cours… »).
  const captchaReady = !turnstileEnabled || Boolean(token) || captchaFailed;

  const onSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (status === "submitting") return;
    setStatus("submitting");
    const form = e.currentTarget;
    const formData = new FormData(form);
    // Sprint C3 : capture du champ subject (ajoute en B3 via <select>).
    // Sans cette ligne, le DOM contenait bien le select mais le payload
    // construit manuellement omettait `subject` → l'admin recevait le lead
    // SANS objet. Fix critique pour le tri par sujet cote admin.
    const subjectRaw = String(formData.get("subject") ?? "").trim();
    const payload = {
      first_name: String(formData.get("first_name") ?? ""),
      last_name: String(formData.get("last_name") ?? ""),
      email: String(formData.get("email") ?? ""),
      phone: String(formData.get("phone") ?? ""),
      country,
      // Sprint MANDATS-A PARTIE 2 : la localite n'est envoyee que pour
      // les formulaires de mandat. /api/lead la persiste dans leads.city.
      city: luCity ? luPlace?.name : isMandateForm && city.trim() ? city.trim() : undefined,
      city_commune: luCity ? luPlace?.commune : undefined,
      rgpd_consent: rgpd,
      subject: subjectRaw || undefined,
      message: String(formData.get("message") ?? ""),
      type,
      source,
      property_ref: propertyRef,
      lang: locale,
      turnstile_token: token ?? undefined,
    };
    try {
      const res = await fetch("/api/lead", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...payload, attribution: getAttribution() }),
      });
      if (res.ok) {
        setStatus("success");
        form.reset();
        setLuPlace(null);
        trackLead(leadFormTypeOf(type), locale);
        track("form_submit", {
          form: type,
          source,
          property_id: propertyRef,
          property_title: propertyTitle,
        });
        return;
      }
      if (res.status === 403) setErrorKind("captcha");
      else if (res.status === 400) setErrorKind("invalid");
      else setErrorKind("generic");
      setStatus("error");
      // Le token Turnstile est a usage unique (5 min) : sans reset, un
      // second essai renverrait le meme token deja consomme/expire et
      // echouerait systematiquement (timeout-or-duplicate cote Cloudflare).
      setToken(null);
      setCaptchaFailed(false);
      turnstileRef.current?.reset();
    } catch {
      setErrorKind("generic");
      setStatus("error");
      setToken(null);
      setCaptchaFailed(false);
      turnstileRef.current?.reset();
    }
  };

  const errorMessage =
    errorKind === "captcha"
      ? t("error_captcha")
      : errorKind === "invalid"
        ? t("error_invalid")
        : t("error");
  const submitDisabled =
    status === "submitting" ||
    !rgpd ||
    (turnstileEnabled && !captchaReady) ||
    (isMandateForm && (luCity ? !luPlace : !city.trim()));
  const submitLabel =
    status === "submitting"
      ? t("submitting")
      : !captchaReady
        ? t("captcha_pending")
        : t("submit");

  // Sprint C3 : bouton 'Envoyer une nouvelle demande' qui reset le state
  // local au lieu de bloquer l'utilisateur sur 'Demande recue'. Comme
  // 'status' est un useState local, naviguer ailleurs puis revenir sur
  // /contact monte un composant neuf avec status='idle' → formulaire vide
  // par defaut. Aucune persistance localStorage/sessionStorage volontaire.
  if (status === "success") {
    return (
      <div className="rounded-xl border border-gold bg-gold/5 p-6 text-ink">
        <p className="font-mono text-xs uppercase tracking-[0.3em] text-gold-deep">
          {t("success_eyebrow")}
        </p>
        <p className="mt-2 font-display text-xl font-bold">{t("success_title")}</p>
        <p className="mt-2 text-sm text-ink-mid"><TexteEntier texte={t("success_text")} /></p>
        <button
          type="button"
          onClick={() => {
            setStatus("idle");
            setErrorKind("generic");
            setRgpd(false);
            setToken(null);
            setCaptchaFailed(false);
          }}
          className="mt-5 inline-flex items-center gap-2 rounded-full border border-gold px-5 py-2 font-mono text-xs uppercase tracking-[0.2em] text-gold-text transition-colors hover:bg-gold/10"
        >
          {t("send_another")} →
        </button>
      </div>
    );
  }

  return (
    <form onSubmit={onSubmit} className="grid grid-cols-1 gap-4">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field name="first_name" label={t("first_name")} required />
        <Field name="last_name" label={t("last_name")} required />
      </div>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field name="email" type="email" label={t("email")} required />
        <PhoneInput name="phone" label={t("phone")} />
      </div>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <CountrySelect
          label={t("country")}
          value={country}
          onChange={setCountry}
          name="country"
        />
      </div>
      {isMandateForm && (
        <label className="flex flex-col gap-1.5">
          <span className="font-mono text-[10px] uppercase tracking-[0.25em] text-ink-soft">
            {t("city_label")}
            <span className="ml-1 text-gold-deep">*</span>
          </span>
          {luCity && luPlaces ? (
            <LuLocalityField
              places={luPlaces}
              value={luPlace}
              onChange={setLuPlace}
              className="rounded-md border border-line bg-bg px-4 py-2.5 text-sm text-ink placeholder:text-ink-soft focus:border-gold focus:outline-none"
            />
          ) : (
            <input
              name="city"
              type="text"
              value={city}
              onChange={(e) => setCity(e.target.value)}
              placeholder={t("city_placeholder")}
              required
              className="rounded-md border border-line bg-bg px-4 py-2.5 text-sm text-ink placeholder:text-ink-soft focus:border-gold focus:outline-none"
            />
          )}
        </label>
      )}
      {showSubject && <SubjectSelect t={t} />}
      <Field
        name="message"
        label={t("message")}
        as="textarea"
        defaultValue={defaultMessage}
        required
      />

      <Turnstile
        ref={turnstileRef}
        onToken={setToken}
        onUnavailable={() => setCaptchaFailed(true)}
        className="mt-2"
      />

      {status === "error" && (
        <p className="rounded-md border border-accent-warm/40 bg-accent-warm/10 px-4 py-2 font-mono text-xs text-accent-warm">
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
          {tRgpd("consent_label")}{" "}
          <Link
            href="/legal/rgpd"
            target="_blank"
            className="underline hover:text-gold-deep"
          >
            {tRgpd("policy_link")}
          </Link>
        </span>
      </label>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-xs text-ink-soft">{t("rgpd_notice")}</p>
        <button
          type="submit"
          disabled={submitDisabled}
          className="inline-flex items-center justify-center gap-2 rounded-full bg-gold px-6 py-3 font-mono text-xs font-semibold uppercase tracking-[0.2em] text-bg-contrast shadow-md shadow-gold/20 transition-transform hover:scale-[1.02] disabled:scale-100 disabled:cursor-not-allowed disabled:opacity-80"
        >
          {submitLabel}
          <span aria-hidden>→</span>
        </button>
      </div>
    </form>
  );
}

interface FieldProps {
  name: string;
  label: string;
  type?: string;
  required?: boolean;
  defaultValue?: string;
  as?: "input" | "textarea";
}

// Sprint B3 : 6 sujets pre-cadres pour le formulaire contact (au lieu
// d'un input texte libre). Valeurs envoyees au backend sous name='subject'
// pour rester retro-compatible avec l'API /api/contact existante.
const SUBJECT_OPTIONS = [
  "mandat_vente",
  "mandat_recherche",
  "estimation",
  "mise_en_location",
  "informations",
  "offmarket_arcova",
] as const;

function SubjectSelect({
  t,
}: {
  t: ReturnType<typeof useTranslations>;
}) {
  return (
    <label className="flex flex-col gap-1.5">
      <span className="font-mono text-[10px] uppercase tracking-[0.25em] text-ink-soft">
        {t("subject")}
        <span className="ml-1 text-gold-deep">*</span>
      </span>
      <select
        name="subject"
        required
        defaultValue=""
        className="w-full min-w-0 rounded-md border border-line bg-bg px-3 py-2.5 text-sm text-ink focus:border-gold focus:outline-none sm:px-4"
      >
        <option value="" disabled>
          {t("subject_select")}
        </option>
        {SUBJECT_OPTIONS.map((opt) => (
          <option key={opt} value={opt}>
            {t(`subject_${opt}`)}
          </option>
        ))}
      </select>
    </label>
  );
}

function Field({
  name,
  label,
  type = "text",
  required,
  defaultValue,
  as = "input",
}: FieldProps) {
  return (
    <label className="flex flex-col gap-1.5">
      <span className="font-mono text-[10px] uppercase tracking-[0.25em] text-ink-soft">
        {label}
        {required && <span className="ml-1 text-gold-deep">*</span>}
      </span>
      {as === "textarea" ? (
        <textarea
          name={name}
          required={required}
          defaultValue={defaultValue}
          rows={5}
          className="rounded-md border border-line bg-bg px-4 py-2.5 text-sm text-ink placeholder:text-ink-soft focus:border-gold focus:outline-none"
        />
      ) : (
        <input
          name={name}
          type={type}
          required={required}
          defaultValue={defaultValue}
          className="rounded-md border border-line bg-bg px-4 py-2.5 text-sm text-ink placeholder:text-ink-soft focus:border-gold focus:outline-none"
        />
      )}
    </label>
  );
}
