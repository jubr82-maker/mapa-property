"use client";

import { getAttribution } from "@/lib/pilotage/attribution-client";
import dynamic from "next/dynamic";
import { useEffect, useId, useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { posterFormulaire, type ErreurEnvoi } from "@/lib/forms/envoi-formulaire";
import { LONGUEURS, objetContact, OBJETS_CONTACT } from "@/lib/forms/listes";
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
    <span className="flex w-full items-center justify-between gap-2 rounded-md border border-line-strong bg-bg px-4 py-2.5 text-sm" data-localite-attente>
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
/** Texte de chaque echec (namespace form) : la vraie raison, jamais « verifiez vos informations » pour une panne. */
const TEXTES_ERREUR: Record<ErreurEnvoi, string> = { captcha: "error_captcha", limite: "error_limit", saisie: "error_invalid", panne: "error_server" };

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
  const [erreur, setErreur] = useState<ErreurEnvoi>("panne");
  const [token, setToken] = useState<string | null>(null);
  const [captchaFailed, setCaptchaFailed] = useState(false);
  const turnstileRef = useRef<TurnstileHandle>(null);
  const [country, setCountry] = useState(DEFAULT_COUNTRY);
  const [city, setCity] = useState("");
  const [luPlace, setLuPlace] = useState<LuPlace | null>(null);
  const [rgpd, setRgpd] = useState(false);
  const aideId = useId();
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
      honeypot: String(formData.get("honeypot") ?? ""),
      turnstile_token: token ?? undefined,
    };
    const envoi = await posterFormulaire("/api/lead", { ...payload, attribution: getAttribution() }, () => {
      // Jeton a usage unique : un nouveau pour un nouvel essai. captchaFailed
      // reste tel quel : widget bloque, le bouton ne se referme pas.
      turnstileRef.current?.reset();
      setToken(null);
    });
    if (envoi.ok) {
      setStatus("success");
      form.reset();
      setLuPlace(null);
      setCity("");
      trackLead(leadFormTypeOf(type), locale);
      track("form_submit", {
        form: type,
        source,
        property_id: propertyRef,
        property_title: propertyTitle,
      });
      return;
    }
    setErreur(envoi.erreur);
    setStatus("error");
  };

  const incomplet = !rgpd || (isMandateForm && (luCity ? !luPlace : !city.trim()));
  const submitDisabled = status === "submitting" || incomplet || !captchaReady;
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
      <div role="status" className="rounded-xl border border-gold bg-gold/5 p-6 text-ink">
        <p className="font-mono text-xs uppercase tracking-[0.3em] text-gold-deep">
          {t("success_eyebrow")}
        </p>
        <p className="mt-2 font-display text-xl font-bold">{t("success_title")}</p>
        <p className="mt-2 text-sm text-ink-mid"><TexteEntier texte={t("success_text")} /></p>
        <button
          type="button"
          onClick={() => {
            setStatus("idle");
            setRgpd(false);
            setToken(null);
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
      {/* Champ piege pour les robots : hors de l'ecran, hors tabulation. */}
      <input
        type="text"
        name="honeypot"
        tabIndex={-1}
        autoComplete="off"
        aria-hidden
        className="pointer-events-none absolute -left-[9999px] size-0 opacity-0"
      />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field name="first_name" label={t("first_name")} autoComplete="given-name" maxLength={LONGUEURS.nom} required />
        <Field name="last_name" label={t("last_name")} autoComplete="family-name" maxLength={LONGUEURS.nom} required />
      </div>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field name="email" type="email" label={t("email")} autoComplete="email" maxLength={LONGUEURS.email} required />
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
              className="rounded-md border border-line-strong bg-bg px-4 py-2.5 text-sm text-ink placeholder:text-ink-soft focus:border-gold focus:outline-none"
            />
          ) : (
            <input
              name="city"
              type="text"
              value={city}
              onChange={(e) => setCity(e.target.value)}
              placeholder={t("city_placeholder")}
              maxLength={LONGUEURS.nom}
              required
              className="rounded-md border border-line-strong bg-bg px-4 py-2.5 text-sm text-ink placeholder:text-ink-soft focus:border-gold focus:outline-none"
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
        maxLength={LONGUEURS.message}
        required
      />

      <Turnstile
        ref={turnstileRef}
        onToken={setToken}
        onUnavailable={() => setCaptchaFailed(true)}
        className="mt-2"
      />

      {status === "error" && (
        <p role="alert" className="rounded-md border border-[var(--erreur)] px-4 py-2 text-sm text-[var(--erreur)]">
          {t(TEXTES_ERREUR[erreur])}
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
        <p id={aideId} className="text-xs text-ink-soft">{incomplet ? t("missing_hint") : t("rgpd_notice")}</p>
        <button
          type="submit"
          disabled={submitDisabled}
          aria-describedby={aideId}
          className="inline-flex items-center justify-center gap-2 rounded-full bg-gold px-6 py-3 font-mono text-xs font-semibold uppercase tracking-[0.2em] text-bg-contrast transition-transform hover:scale-[1.02] disabled:scale-100 disabled:cursor-not-allowed disabled:opacity-80"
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
  autoComplete?: string;
  maxLength?: number;
  as?: "input" | "textarea";
}

// Objets de la liste fermee (lib/forms/listes.ts), lue aussi par la route.
// J43 : un lien « /contact?subject=mise-en-location » choisit l'objet d'avance.
function SubjectSelect({
  t,
}: {
  t: ReturnType<typeof useTranslations>;
}) {
  const ref = useRef<HTMLSelectElement>(null);
  useEffect(() => {
    // Apres le premier rendu : la page reste la meme pour tous sur le serveur.
    const objet = objetContact(new URLSearchParams(window.location.search).get("subject"));
    if (objet && ref.current && !ref.current.value) ref.current.value = objet;
  }, []);
  return (
    <label className="flex flex-col gap-1.5">
      <span className="font-mono text-[10px] uppercase tracking-[0.25em] text-ink-soft">
        {t("subject")}
        <span className="ml-1 text-gold-deep">*</span>
      </span>
      <select
        ref={ref}
        name="subject"
        required
        defaultValue=""
        className="w-full min-w-0 rounded-md border border-line-strong bg-bg px-3 py-2.5 text-sm text-ink focus:border-gold focus:outline-none sm:px-4"
      >
        <option value="" disabled>
          {t("subject_select")}
        </option>
        {OBJETS_CONTACT.map((opt) => (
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
  autoComplete,
  maxLength,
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
          maxLength={maxLength}
          rows={5}
          className="rounded-md border border-line-strong bg-bg px-4 py-2.5 text-sm text-ink placeholder:text-ink-soft focus:border-gold focus:outline-none"
        />
      ) : (
        <input
          name={name}
          type={type}
          required={required}
          defaultValue={defaultValue}
          autoComplete={autoComplete}
          maxLength={maxLength}
          className="rounded-md border border-line-strong bg-bg px-4 py-2.5 text-sm text-ink placeholder:text-ink-soft focus:border-gold focus:outline-none"
        />
      )}
    </label>
  );
}
