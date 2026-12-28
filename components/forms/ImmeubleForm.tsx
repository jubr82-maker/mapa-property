"use client";

// Demande d'estimation d'un immeuble de rapport, sur dossier (27 dec. 2026).
// Formulaire court : raison, lieu, nombre de lots, coordonnees. AUCUN fichier
// n'est envoye par le site public ; les documents passent plus tard par un
// lien securise. Meme route, memes accords et meme anti-robots que le
// questionnaire (/api/estimate, type « immeuble », dossier: true).
import { useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { ArrowIcon, CheckLine, ChoiceList, LineInput, SuggestionEmail } from "@/components/forms/estimation-champs";
import { PlaceCombobox, type ComboboxPlace } from "@/components/forms/PlaceCombobox";
import { DELAIS_PROPOSES, HONEYPOT, REPLY_LANGS } from "@/components/forms/estimate-questionnaire-logic";
import { PhoneInput } from "@/components/ui/PhoneInput";
import { Turnstile, type TurnstileHandle } from "@/components/ui/Turnstile";
import { Link } from "@/i18n/navigation";
import { DEFAULT_COUNTRY } from "@/lib/countries";
import { parcoursDe } from "@/lib/estimation/tarifs-visite";
import { panneServeur, posterEstimation } from "@/lib/forms/envoi-estimation";
import { revealFirstError, scrollToAndFocus } from "@/lib/forms/step-scroll";
import { getAttribution } from "@/lib/pilotage/attribution-client";
import { readTrackingSessionId, trackLead } from "@/lib/tracking/track";
import { validateEmail, validateFirstName, validateLastName, validatePhone } from "@/lib/validators/contact";

const LOTS_MAX = 1000;
/** `serveur` : demande non confirmee par le serveur, texte a afficher. */
type Echec = "general" | "captcha" | "limit" | "country" | "commune" | { serveur: string };

/** Textes de la page, ecrits par le serveur (namespace estimate_building). */
export interface TextesImmeuble {
  lots: string;
  lotsAide: string;
  erreurRaison: string;
  erreurLieu: string;
  erreurLots: string;
  vente: string;
  convenance: string;
  apres: string;
  recu: string;
  retour: string;
}

export function ImmeubleForm({ places, textes }: { places: ComboboxPlace[]; textes: TextesImmeuble }) {
  const t = useTranslations("estimate_questionnaire");
  const tf = useTranslations("estimate_form");
  const tRgpd = useTranslations("rgpd");
  const locale = useLocale();

  const [raison, setRaison] = useState("");
  const [lieu, setLieu] = useState<ComboboxPlace | null>(null);
  const [lots, setLots] = useState("");
  const [prenom, setPrenom] = useState("");
  const [nom, setNom] = useState("");
  const [email, setEmail] = useState("");
  const [telephone, setTelephone] = useState("");
  const [pays, setPays] = useState(DEFAULT_COUNTRY);
  const [accord, setAccord] = useState(false);
  const [piege, setPiege] = useState("");
  const [tente, setTente] = useState(false);
  const [enCours, setEnCours] = useState(false);
  const [echec, setEchec] = useState<Echec | null>(null);
  const [envoye, setEnvoye] = useState(false);

  const formRef = useRef<HTMLFormElement>(null);
  const lieuRef = useRef<HTMLDivElement>(null);
  const turnstileRef = useRef<TurnstileHandle>(null);
  const [jeton, setJeton] = useState<string | null>(null);
  const [captchaAbsent, setCaptchaAbsent] = useState(false);
  const captchaPret = !process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY || Boolean(jeton) || captchaAbsent;

  const nombreLots = Number(lots);
  const lotsValides = Number.isInteger(nombreLots) && nombreLots >= 1 && nombreLots <= LOTS_MAX;
  const rPrenom = validateFirstName(prenom);
  const rNom = validateLastName(nom);
  const rEmail = validateEmail(email);
  // Telephone facultatif, comme dans le questionnaire : l'indicatif seul compte comme vide.
  const sansTelephone = telephone.replace(/^\+\d+/, "").replace(/\D/g, "") === "";
  const rTelephone = sansTelephone ? { valid: true, error: undefined } : validatePhone(telephone, pays || DEFAULT_COUNTRY);
  const complet = raison !== "" && lieu !== null && lotsValides && rPrenom.valid && rNom.valid && rEmail.valid && rTelephone.valid && accord;
  const offre = raison === "" ? null : parcoursDe(raison) === "vente" ? textes.vente : textes.convenance;

  const montrerErreur = () => {
    const choix = formRef.current?.querySelector<HTMLElement>("[role=radio]");
    if (raison === "" && formRef.current && choix) scrollToAndFocus(formRef.current, choix);
    else if (lieu === null && lieuRef.current) scrollToAndFocus(lieuRef.current, lieuRef.current.querySelector("input"));
    else revealFirstError(formRef.current);
  };

  const envoyer = async () => {
    if (enCours) return;
    if (!complet || !lieu) {
      setTente(true);
      requestAnimationFrame(montrerErreur);
      return;
    }
    if (!captchaPret) return;
    setEnCours(true);
    setEchec(null);
    try {
      const corps = {
        type: "immeuble",
        dossier: true,
        unitsCount: nombreLots,
        country: "LU",
        locality: lieu.name,
        commune: lieu.commune,
        quartier: lieu.quartier || undefined,
        delaiVente: raison,
        visiteDemandee: true,
        contactFirstName: prenom.trim(),
        contactLastName: nom.trim(),
        contactName: `${prenom.trim()} ${nom.trim()}`,
        contactEmail: email.trim(),
        contactPhone: sansTelephone ? undefined : telephone,
        contactPhoneCountry: sansTelephone ? undefined : pays,
        rgpdConsent: accord,
        captchaToken: jeton ?? undefined,
        sessionId: readTrackingSessionId() ?? undefined,
        locale,
        replyLang: REPLY_LANGS.find((l) => l === locale) ?? "fr",
        attribution: getAttribution() ?? undefined,
        origine: new URLSearchParams(window.location.search).get("utm_campaign") || undefined,
        [HONEYPOT]: piege || undefined,
      };
      const res = await posterEstimation(corps, () => {
        // Jeton a usage unique : un nouveau pour un nouvel essai.
        turnstileRef.current?.reset();
        setJeton(null);
      });
      const panne = await panneServeur(res);
      if (!res || panne) return setEchec({ serveur: panne?.message ?? t("server_error") });
      if (res.status === 403) return setEchec("captcha");
      if (res.status === 429) return setEchec("limit");
      if (res.status === 422) {
        const j = (await res.json().catch(() => ({}))) as { reason?: string };
        return setEchec(j.reason === "commune" ? "commune" : "country");
      }
      if (!res.ok) throw new Error();
      // « Envoye » seulement si la route le dit.
      const json = (await res.json().catch(() => null)) as { ok?: boolean } | null;
      if (json?.ok !== true) return setEchec({ serveur: t("server_error") });
      setEnvoye(true);
      trackLead("estimation");
      window.scrollTo({ top: 0, behavior: "auto" });
    } catch {
      setEchec("general");
    } finally {
      setEnCours(false);
    }
  };

  if (envoye) {
    return (
      <div role="status" className="flex flex-col items-start gap-5 text-ink" data-immeuble-recu>
        <h2 className="t-h2 break-words">{t("done_title")}</h2>
        <p className="lecture text-[17px] leading-relaxed">{textes.recu}</p>
        <p className="lecture text-[17px] leading-relaxed">{textes.apres}</p>
        {offre && <p className="lecture text-[17px] font-semibold leading-relaxed">{offre}</p>}
        <p className="lecture text-[15px] leading-relaxed text-ink-mid">{t("done_spam")}</p>
        <Link href="/services/estimer" className="inline-flex min-h-11 items-center gap-2 text-[15px] font-semibold text-ink underline underline-offset-4 hover:text-gold-text">
          {textes.retour}
        </Link>
      </div>
    );
  }

  const erreur = (oui: boolean, texte: string) => (oui ? <p role="alert" className="text-sm font-semibold text-gold-text">{texte}</p> : null);
  // Lieu et telephone, composants partages : meme cadre, meme hauteur et memes couleurs que les autres champs.
  const memeCadre =
    "[&_[role=combobox]]:min-h-11 [&_[role=combobox]]:border-line [&_[role=combobox]]:placeholder:text-ink-soft [&_[role=combobox]]:focus:border-gold [&_input[type=tel]]:min-h-11 [&_input[aria-invalid=true]]:border-gold-text [&_.text-red-500]:text-gold-text";

  return (
    <form
      ref={formRef}
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        void envoyer();
      }}
      className="relative flex w-full min-w-0 flex-col gap-10 text-ink"
      data-immeuble-form
    >
      <div data-field className="flex flex-col gap-4">
        <h3 className="text-lg font-semibold leading-snug">{t("q_sale_title")}</h3>
        <ChoiceList pleine label={t("q_sale_title")} options={DELAIS_PROPOSES.map((d) => ({ key: d, label: t(`sale_${d}`), sub: "" }))} value={raison} onPick={setRaison} invalid={tente && raison === ""} />
        {erreur(tente && raison === "", textes.erreurRaison)}
        {offre && (
          <p role="status" className="text-[17px] font-semibold leading-snug text-gold-text" data-immeuble-offre>
            {offre}
          </p>
        )}
      </div>

      <div className={`flex w-full min-w-0 flex-col gap-6 ${memeCadre}`} data-immeuble-champs>
        <div ref={lieuRef} className="flex flex-col gap-2 [&_label]:block">
          <PlaceCombobox places={places} value={lieu} onSelect={setLieu} label={tf("locality")} placeholder={tf("locality_placeholder")} noResultText={tf("place_no_result")} listLabel={tf("place_list_label")} invalid={tente && lieu === null} />
          {erreur(tente && lieu === null, textes.erreurLieu)}
        </div>
        <div className="flex flex-col gap-2">
          <LineInput cadre label={textes.lots} value={lots} placeholder="6" onChange={setLots} maxLength={4} required invalid={tente && !lotsValides} error={tente && !lotsValides ? textes.erreurLots : undefined} />
          <p className="text-sm text-ink-mid">{textes.lotsAide}</p>
        </div>
        <LineInput cadre label={t("f_first_name")} value={prenom} placeholder={t("ph_first_name")} onChange={setPrenom} autoComplete="given-name" text required invalid={tente && !rPrenom.valid} error={tente && rPrenom.error ? tf(`validation.${rPrenom.error}`) : undefined} />
        <LineInput cadre label={t("f_last_name")} value={nom} placeholder={t("ph_last_name")} onChange={setNom} autoComplete="family-name" text required invalid={tente && !rNom.valid} error={tente && rNom.error ? tf(`validation.${rNom.error}`) : undefined} />
        <LineInput cadre label={t("f_email")} value={email} placeholder={t("ph_email")} onChange={setEmail} autoComplete="email" type="email" text required invalid={tente && !rEmail.valid} error={tente && rEmail.error ? tf(`validation.${rEmail.error}`) : undefined} />
        <SuggestionEmail email={email} texte={tf("coverage_suggestions")} onPick={setEmail} />
        <div data-field>
          <PhoneInput label={t("f_phone_optional")} onChange={setTelephone} onCountryChange={setPays} error={tente && rTelephone.error ? tf(`validation.${rTelephone.error}`) : undefined} />
        </div>
        {/* Champ piege : invisible, ignore au clavier et par les lecteurs d'ecran. */}
        <div aria-hidden="true" className="absolute left-0 top-0 h-px w-px overflow-hidden opacity-0">
          <input type="text" name={HONEYPOT} tabIndex={-1} autoComplete="off" value={piege} onChange={(e) => setPiege(e.target.value.slice(0, 200))} />
        </div>
        <div>
          <CheckLine checked={accord} onChange={setAccord} required invalid={tente && !accord}>
            {tRgpd("consent_label")}{" "}
            <Link href="/legal/rgpd" target="_blank" className="text-gold-text underline hover:text-ink">
              {tRgpd("policy_link")}
            </Link>
          </CheckLine>
          {tente && !accord && <p role="alert" className="pl-8 text-sm font-semibold text-gold-text">{t("consent_error")}</p>}
        </div>
        <div>
          <Turnstile ref={turnstileRef} onToken={setJeton} onUnavailable={() => setCaptchaAbsent(true)} />
        </div>
        {complet && !captchaPret && (
          <p role="status" className="text-sm text-ink-mid">
            {t("captcha_wait")}
          </p>
        )}
        {echec && (
          <p role="alert" className="text-[15px] font-semibold leading-relaxed text-gold-text">
            {typeof echec === "object" ? echec.serveur : echec === "captcha" ? t("captcha_error") : echec === "limit" ? t("limit_error") : echec === "general" ? tf("error") : tf(echec === "country" ? "coverage_country" : "coverage_commune")}
          </p>
        )}
        <button
          type="submit"
          disabled={enCours}
          aria-disabled={!complet || !captchaPret || undefined}
          className={`inline-flex min-h-[58px] max-w-full items-center self-start justify-center gap-2.5 rounded-full px-8 py-3 text-center text-[17px] font-semibold transition-colors ${complet && captchaPret ? "bg-ink text-bg hover:opacity-90" : "bg-ink/10 text-ink"}`}
        >
          <span>{enCours ? t("sending") : t("send_request")}</span>
          <ArrowIcon />
        </button>
        <p className="text-[15px] leading-relaxed text-ink-mid">{textes.apres}</p>
      </div>
    </form>
  );
}
