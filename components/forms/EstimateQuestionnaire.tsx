"use client";

// Questionnaire d'estimation (17 dec. 2026), une question par ecran.
// Reference de design : docs/estimation/maquette-questionnaire-validee-2026-12-17.html
// (maquette validee par Julien), dans la charte du site : colonne unique
// centree de 760 px au plus, aucun bloc cote a cote, aucun cadre empile,
// aucun texte coupe (les textes passent a la ligne, jamais tronques).
//
// Remplace components/forms/EstimateForm.tsx et en garde tout le
// comportement : lieux du registre officiel (PlaceCombobox, liste calculee
// par la page), validations des coordonnees (lib/validators/contact),
// captcha Turnstile (envoi permis s'il ne charge pas en 10 s, jeton remis a
// zero apres tout echec), consentements, attribution, refus de la route
// (pays, lieu avec suggestions, valeur hors seuil, donnees absentes,
// estimation sur visite), mention obligatoire, enregistrement du lead.
//
// Resultat (17 dec. 2026) : prix et fourchette arrondis aux 5 000 €
// (lib/estimation/display-price.ts) ; le bouton principal envoie en un geste
// une demande d'estimation sur mesure a /api/contact (coordonnees reprises,
// recapitulatif ecrit par le code, nouveau jeton anti-robots, un seul envoi).
//
// Chaque ecran a son adresse (?etape=...) : le retour du navigateur ramene a
// la question precedente sans rien perdre. Les reponses (hors coordonnees)
// sont gardees dans sessionStorage pour survivre a un rechargement.
// La logique pure (parcours, reponses suffisantes, corps envoye) vit dans
// ./estimate-questionnaire-logic.ts, testee sans navigateur.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { getAttribution } from "@/lib/pilotage/attribution-client";
import { formatPrice, formatSurface } from "@/lib/format/numbers";
import { Valeur } from "@/components/ui/Valeur";
import { revealFirstError, revealStep, useStepReveal } from "@/lib/forms/step-scroll";
import type { EstimateResult } from "@/lib/estimate";
import { readTrackingSessionId, track, trackLead } from "@/lib/tracking/track";
import { mesurerEstimation } from "@/lib/tracking/estimation";
import { DisclaimerLegal } from "@/components/ui/DisclaimerLegal";
import { Turnstile, type TurnstileHandle } from "@/components/ui/Turnstile";
import { PlaceCombobox, type ComboboxPlace } from "@/components/forms/PlaceCombobox";
import { PhoneInput } from "@/components/ui/PhoneInput";
import { Link } from "@/i18n/navigation";
import { DEFAULT_COUNTRY } from "@/lib/countries";
import { validateFirstName, validateLastName, validateEmail, validatePhone } from "@/lib/validators/contact";
import { TexteEntier } from "@/components/ui/NomPropre";
import { displayPrices } from "@/lib/estimation/display-price";
import {
  ATYPICALS,
  CONDITIONS,
  DELAIS_VENTE,
  ENERGIES,
  FLOORS,
  INITIAL_STATE,
  PROPERTY_TYPES,
  WORK_GROUPS,
  adresseValide,
  buildEstimateRequest,
  buildPayload,
  canSendRequest,
  isFlat,
  isHouse,
  num,
  pickedWorks,
  restoreState,
  stepForRefusal,
  stepReady,
  stepsFor,
  workIssue,
  worksLevelOf,
  contactTypedIn,
  type QState,
  type QType,
  type RequestStatus,
  type StepId,
  type WorkCategory,
} from "@/components/forms/estimate-questionnaire-logic";

/** Lieu propose au questionnaire (cf. lib/estimation/coverage.ts). */
export type EstimatePlace = ComboboxPlace;

interface PlaceSuggestion {
  name: string;
  commune: string;
}

interface EstimateBasis {
  locality: string;
  commune: string;
  quartier: string | null;
  attached: boolean;
}

interface Outcome {
  result: EstimateResult;
  basis: EstimateBasis | null;
  usedComparables: boolean;
  confidence: string | null;
}

type Blocked =
  | { kind: "country" | "commune"; suggestions: PlaceSuggestion[] }
  | { kind: "unrealistic" | "no_data" | "manual" };

const CURRENT_YEAR = new Date().getFullYear();
const STORAGE_KEY = "mapa-estimation-questionnaire";
// Coordonnees, adresse, prix d'achat et consentements jamais gardes dans le navigateur.
const NOT_STORED: (keyof QState)[] = ["firstName", "lastName", "email", "phone", "message", "contactConsent", "rgpdConsent", "adresse", "relance", "prixAchat", "anneeAchat"];

// Etiquette energie officielle (escalier A+ vert a I rouge) : couleurs de
// l'echelle reglementaire, pas de la charte (seule exception de couleur).
const ENERGY_SCALE: Record<(typeof ENERGIES)[number], { bg: string; fg: "light" | "dark"; width: number }> = {
  "A+": { bg: "rgb(27 122 58)", fg: "light", width: 36 },
  A: { bg: "rgb(46 154 70)", fg: "light", width: 42 },
  B: { bg: "rgb(134 188 63)", fg: "dark", width: 48 },
  C: { bg: "rgb(203 214 43)", fg: "dark", width: 54 },
  D: { bg: "rgb(242 211 27)", fg: "dark", width: 60 },
  E: { bg: "rgb(244 165 31)", fg: "dark", width: 66 },
  F: { bg: "rgb(235 109 38)", fg: "dark", width: 72 },
  G: { bg: "rgb(221 58 46)", fg: "light", width: 78 },
  H: { bg: "rgb(180 36 31)", fg: "light", width: 84 },
  I: { bg: "rgb(125 21 20)", fg: "light", width: 90 },
};

function newId(): string {
  try {
    return crypto.randomUUID();
  } catch {
    return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  }
}

function writeUrl(id: StepId, mode: "push" | "replace") {
  const url = new URL(window.location.href);
  if (url.searchParams.get("etape") === id && mode === "push") return;
  url.searchParams.set("etape", id);
  const next = `${url.pathname}${url.search}${url.hash}`;
  if (mode === "push") window.history.pushState(null, "", next);
  else window.history.replaceState(null, "", next);
}

/** Ecran autorise : dans le parcours, sans sauter une question sans reponse ; resultat seulement s'il existe. */
function resolveStep(wanted: string | null, s: QState, hasResult: boolean): StepId {
  const path = stepsFor(s.type);
  const firstMissing = path.findIndex((id) => id !== "resultat" && !stepReady(id, s, CURRENT_YEAR));
  const limit = firstMissing === -1 ? path.length - 1 : firstMissing;
  const i = path.indexOf(wanted as StepId);
  const resultIdx = path.indexOf("resultat");
  if (i === -1) return path[0];
  if (i === resultIdx && !hasResult) return path[Math.min(limit, resultIdx - 1)];
  return path[Math.min(i, limit)];
}

export function EstimateQuestionnaire({ places = [] }: { places?: EstimatePlace[] }) {
  const t = useTranslations("estimate_questionnaire");
  const tf = useTranslations("estimate_form");
  const tRgpd = useTranslations("rgpd");
  const locale = useLocale();

  const [s, setS] = useState<QState>(INITIAL_STATE);
  const [stepId, setStepId] = useState<StepId>("type");
  const [maxIdx, setMaxIdx] = useState(0);
  const [hydrated, setHydrated] = useState(false);
  // Reponse modifiee apres un resultat : le calcul sera relance.
  const [relaunch, setRelaunch] = useState(false);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [blocked, setBlocked] = useState<Blocked | null>(null);
  const [error, setError] = useState<"general" | "captcha" | null>(null);
  const [pending, setPending] = useState(false);
  const [showErrors, setShowErrors] = useState(false);
  const [touched, setTouched] = useState({ first: false, last: false, email: false, phone: false, adresse: false });
  const [consentTried, setConsentTried] = useState(false);
  // Serie 4 : avis detaille demande depuis la fourchette (coordonnees exigees)
  // et resultat affiche calcule avec ou sans coordonnees.
  const [wantDetail, setWantDetail] = useState(false);
  const [outcomeWithContact, setOutcomeWithContact] = useState(false);
  const [placeFieldKey, setPlaceFieldKey] = useState(0);
  const sessionIdRef = useRef("");

  const set = <K extends keyof QState>(key: K, value: QState[K]) => setS((d) => ({ ...d, [key]: value }));

  // Captcha (inchange) : jeton exige par /api/estimate si configure ;
  // script indisponible : envoi permis, le serveur tranche.
  const turnstileRef = useRef<TurnstileHandle>(null);
  const [captchaToken, setCaptchaToken] = useState<string | null>(null);
  const [captchaFailed, setCaptchaFailed] = useState(false);
  const turnstileEnabled = Boolean(process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY);
  const captchaReady = !turnstileEnabled || Boolean(captchaToken) || captchaFailed;

  // Demande sur mesure depuis le resultat : son propre jeton anti-robots
  // (celui du calcul est deja consomme), meme repli apres 10 s.
  const requestTurnstileRef = useRef<TurnstileHandle>(null);
  const [requestToken, setRequestToken] = useState<string | null>(null);
  const [requestCaptchaFailed, setRequestCaptchaFailed] = useState(false);
  const [requestStatus, setRequestStatus] = useState<RequestStatus>("idle");
  const requestCaptchaReady = !turnstileEnabled || Boolean(requestToken) || requestCaptchaFailed;
  // Ecran du resultat quitte : jeton oublie (le widget en redemande un au
  // retour) ; nouveau resultat : le repli anti-robots repart de zero.
  useEffect(() => {
    if (stepId !== "resultat") setRequestToken(null);
  }, [stepId]);
  useEffect(() => {
    setRequestCaptchaFailed(false);
  }, [outcome]);

  const path = useMemo(() => stepsFor(s.type), [s.type]);
  const idx = Math.max(0, path.indexOf(stepId));
  const resultIdx = path.length - 1;
  const total = resultIdx;

  const stepRef = useRef<HTMLDivElement>(null);
  useStepReveal(stepId, stepRef);
  const showFirstError = () => {
    if (!revealFirstError(stepRef.current)) revealStep(stepRef.current);
  };

  const placesByName = useMemo(() => new Map(places.map((p) => [p.name, p])), [places]);
  const selectedPlace = placesByName.get(s.locality) ?? null;

  // Refs lues par l'ecouteur du bouton retour du navigateur.
  const stateRef = useRef(s);
  const outcomeRef = useRef(outcome);
  stateRef.current = s;
  outcomeRef.current = outcome;

  // Premier affichage : reponses gardees, puis ecran demande dans l'adresse.
  useEffect(() => {
    let restored = INITIAL_STATE;
    let max = 0;
    let sid = "";
    try {
      const raw = window.sessionStorage.getItem(STORAGE_KEY);
      if (raw) {
        const o = JSON.parse(raw) as { s?: unknown; max?: unknown; sid?: unknown };
        restored = restoreState(o.s);
        max = Number.isInteger(o.max) ? Number(o.max) : 0;
        sid = typeof o.sid === "string" && /^[\w-]{8,64}$/.test(o.sid) ? o.sid : "";
      }
    } catch {
      // Stockage indisponible (navigation privee stricte) : depart a zero.
    }
    // Identifiant de session : celui du suivi avec l'accord statistiques
    // seulement, sinon un identifiant propre a l'onglet (aucun cookie lu).
    sessionIdRef.current = readTrackingSessionId() ?? (sid || newId());
    const target = resolveStep(new URLSearchParams(window.location.search).get("etape"), restored, false);
    setS(restored);
    setMaxIdx(max);
    setStepId(target);
    writeUrl(target, "replace");
    setHydrated(true);
  }, []);

  // Retour et avance du navigateur : l'ecran suit l'adresse.
  useEffect(() => {
    const onPop = () => {
      const wanted = new URLSearchParams(window.location.search).get("etape");
      const target = resolveStep(wanted, stateRef.current, Boolean(outcomeRef.current));
      setStepId(target);
      setShowErrors(false);
      if (target !== wanted) writeUrl(target, "replace");
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  // Reponses gardees pour un rechargement (jamais les coordonnees).
  useEffect(() => {
    if (!hydrated) return;
    try {
      const kept: Record<string, unknown> = { ...s };
      for (const k of NOT_STORED) delete kept[k];
      window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify({ s: kept, max: maxIdx, sid: sessionIdRef.current }));
    } catch {
      // Stockage plein ou refuse : le questionnaire continue sans.
    }
  }, [s, maxIdx, hydrated]);

  const go = useCallback(
    (id: StepId) => {
      const p = stepsFor(stateRef.current.type);
      setStepId(id);
      setShowErrors(false);
      setMaxIdx((m) => Math.max(m, p.indexOf(id)));
      writeUrl(id, "push");
    },
    [],
  );

  // Reponse changee apres un resultat : le resultat n'est plus valable, le
  // calcul sera relance (ecran des coordonnees, captcha compris).
  const outcomeKey = useRef("");
  useEffect(() => {
    if (outcome && answersKey(s) !== outcomeKey.current) {
      setOutcome(null);
      setRelaunch(true);
    }
  }, [s, outcome]);

  /** Retour a une question deja repondue (pastille, Modifier, refus). */
  const editStep = (id: StepId) => {
    setBlocked(null);
    setError(null);
    go(id);
  };

  // ---- Coordonnees ---------------------------------------------------------
  const firstRes = validateFirstName(s.firstName);
  const lastRes = validateLastName(s.lastName);
  const emailRes = validateEmail(s.email);
  const phoneRes = validatePhone(s.phone, s.phoneCountry || DEFAULT_COUNTRY);
  const adresseOk = adresseValide(s.adresse, s.type === "terrain");
  const contactValid = adresseOk && firstRes.valid && lastRes.valid && emailRes.valid && phoneRes.valid;
  const contactReady = contactValid && s.contactConsent && s.rgpdConsent && captchaReady;
  // Serie 4 (26/12, decision de Julien) : la fourchette de prix s'affiche tout
  // de suite, sans coordonnees (adresse du bien, accord RGPD et anti-robots
  // seulement) ; l'avis de valeur detaille n'est envoye qu'avec les
  // coordonnees. Coordonnees commencees : completes et valides (meme regle
  // que le serveur, app/api/estimate/route.ts).
  const contactTyped = contactTypedIn(s);
  const contactNeeded = wantDetail || contactTyped;
  const rangeReady = contactNeeded ? contactReady : adresseOk && s.rgpdConsent && captchaReady;
  const rangeReadyButCaptcha = contactNeeded ? contactValid && s.contactConsent && s.rgpdConsent : adresseOk && s.rgpdConsent;

  const submit = async (override?: PlaceSuggestion) => {
    // Double protection : verification juste avant l'envoi (coordonnees
    // exigees seulement si commencees ou pour l'avis detaille).
    if (contactNeeded ? !contactValid : !adresseOk) {
      setTouched({ first: contactNeeded, last: contactNeeded, email: contactNeeded, phone: contactNeeded, adresse: true });
      return;
    }
    const state: QState = override
      ? { ...s, locality: override.name, commune: override.commune, quartier: placesByName.get(override.name)?.quartier ?? "" }
      : s;
    setPending(true);
    setError(null);
    setBlocked(null);
    try {
      const body = buildPayload(state, {
        attribution: getAttribution(),
        sessionId: sessionIdRef.current,
        locale,
        captchaToken,
      });
      const res = await fetch("/api/estimate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!res.ok) {
        // Jeton deja consomme par le serveur : un nouveau pour l'essai suivant.
        turnstileRef.current?.reset();
        setCaptchaToken(null);
      } else {
        // Jeton a usage unique, succes compris : un nouveau calcul en demande un autre.
        turnstileRef.current?.reset();
        setCaptchaToken(null);
      }
      if (res.status === 403) {
        setError("captcha");
        return;
      }
      if (res.status === 422) {
        const j = (await res.json().catch(() => ({}))) as { error?: string; reason?: string; suggestions?: PlaceSuggestion[] };
        if (j.error === "UNREALISTIC_ESTIMATE") return setBlocked({ kind: "unrealistic" });
        if (j.error === "NO_MARKET_DATA") return setBlocked({ kind: "no_data" });
        // Terrain de plus de 2 000 m2, travaux au-dela du garde-fou : avis de valeur sur visite.
        if (j.error === "MANUAL_ESTIMATE") return setBlocked({ kind: "manual" });
        if (j.error === "OUT_OF_COVERAGE" || j.error === "COUNTRY_NOT_COVERED") {
          return setBlocked({
            kind: j.reason === "commune" ? "commune" : "country",
            suggestions: Array.isArray(j.suggestions) ? j.suggestions : [],
          });
        }
      }
      if (!res.ok) throw new Error();
      const json = (await res.json()) as {
        result: EstimateResult;
        engine?: string;
        confidence?: string;
        usedComparables?: boolean;
        basis?: EstimateBasis;
      };
      if (override) setS(state);
      outcomeKey.current = answersKey(state);
      setOutcomeWithContact(contactTypedIn(state));
      setOutcome({
        result: json.result,
        basis: json.basis ?? null,
        usedComparables: json.usedComparables === true,
        confidence: typeof json.confidence === "string" ? json.confidence : null,
      });
      setRelaunch(false);
      // Nouveau resultat : une nouvelle demande sur mesure devient possible.
      setRequestStatus("idle");
      go("resultat");
      // Langue de la page lue dans l'adresse (trackLead).
      trackLead("estimation");
      track("estimation_compute", {
        country: "LU",
        type: state.type,
        commune: state.commune || undefined,
        quartier: state.quartier || undefined,
        living_surface: num(state.livingSurface) || undefined,
        engine: json.engine,
        confidence: json.confidence,
        price_mid: json.result?.range?.mid,
        has_contact: Boolean(state.email || state.phone),
      });
    } catch {
      setError("general");
    } finally {
      setPending(false);
    }
  };

  // Reponse modifiee apres un resultat : nouveau calcul a l'ARRIVEE sur
  // l'ecran des coordonnees (jamais a la frappe), des qu'il est complet et
  // qu'un nouveau jeton anti-robots est la.
  const [autoSend, setAutoSend] = useState(false);
  useEffect(() => {
    if (!autoSend) return;
    if (stepId !== "coordonnees") return setAutoSend(false);
    if (!rangeReady || pending) return;
    setAutoSend(false);
    void submit();
    // submit lit l'etat courant ; declenchement seulement sur ces conditions.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoSend, stepId, rangeReady, pending]);

  // Ecran du resultat sans resultat (reponse changee pendant l'envoi) : retour aux coordonnees.
  useEffect(() => {
    if (hydrated && stepId === "resultat" && !outcome && !pending) {
      setStepId("coordonnees");
      writeUrl("coordonnees", "replace");
    }
  }, [hydrated, stepId, outcome, pending]);

  // Mesure des etapes (25 dec. 2026) : nom de l'ecran seulement, apres accord
  // aux statistiques ; jamais une reponse ni une coordonnee.
  useEffect(() => {
    if (hydrated) mesurerEstimation(stepId);
  }, [hydrated, stepId]);

  const ready = stepId === "coordonnees" ? rangeReady : stepReady(stepId, s, CURRENT_YEAR);

  const onContinue = () => {
    // Rien de change depuis le resultat : retour au resultat, sans nouvel
    // envoi. Coordonnees donnees apres une fourchette anonyme : nouvel envoi
    // (c'est lui qui demande l'avis detaille).
    if (outcome && !relaunch && !(contactNeeded && !outcomeWithContact)) {
      go("resultat");
      return;
    }
    if (stepId === "coordonnees") {
      if (!rangeReady) {
        setTouched({ first: contactNeeded, last: contactNeeded, email: contactNeeded, phone: contactNeeded, adresse: true });
        setConsentTried(true);
        requestAnimationFrame(showFirstError);
        return;
      }
      void submit();
      return;
    }
    if (!ready) {
      setShowErrors(true);
      requestAnimationFrame(showFirstError);
      return;
    }
    const next = relaunch
      ? (path.find((id) => id !== "resultat" && !stepReady(id, s, CURRENT_YEAR)) ?? "coordonnees")
      : path[Math.min(idx + 1, resultIdx)];
    if (relaunch && next === "coordonnees") setAutoSend(true);
    go(next);
  };

  const onPrevious = () => {
    if (idx > 0) go(path[idx - 1]);
  };

  const restart = () => {
    setS(INITIAL_STATE);
    setOutcome(null);
    setBlocked(null);
    setError(null);
    setRelaunch(false);
    setAutoSend(false);
    setWantDetail(false);
    setOutcomeWithContact(false);
    setRequestStatus("idle");
    setMaxIdx(0);
    setTouched({ first: false, last: false, email: false, phone: false, adresse: false });
    setConsentTried(false);
    setPlaceFieldKey((k) => k + 1);
    stateRef.current = INITIAL_STATE;
    go("type");
  };

  // ---- Reponses deja donnees ------------------------------------------------
  const sq = (v: string) => formatSurface(num(v) || 0, locale);
  const surfaceOf = (st: QState) => (st.type === "terrain" ? num(st.landSurface) : num(st.livingSurface));

  // ---- Demande d'estimation sur mesure (un geste, un seul envoi) -------------
  const requestBusy = useRef(false);
  const sendRequest = async () => {
    if (!outcome || requestBusy.current || !canSendRequest(requestStatus, requestCaptchaReady)) return;
    requestBusy.current = true;
    setRequestStatus("sending");
    const shown = displayPrices(outcome.result.range, surfaceOf(s));
    const body = buildEstimateRequest({
      s,
      title: t("request_title"),
      answers: path
        .filter((id) => id !== "resultat" && id !== "coordonnees")
        .flatMap((id) => (id === "lieu" ? [valueOf(id), { label: t("f_address"), value: s.adresse }] : [valueOf(id)])),
      note: { label: t("f_message"), value: s.message },
      result: {
        label: t("r_result"),
        value: t("v_result", { price: formatPrice(shown.mid, locale), low: formatPrice(shown.low, locale), high: formatPrice(shown.high, locale) }),
      },
      footer: t("request_footer"),
      locale,
      captchaToken: requestToken,
    });
    try {
      const res = await fetch("/api/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!res.ok) throw new Error();
      setRequestStatus("sent");
      mesurerEstimation("rendez_vous");
      track("form_submit", { form: "estimation_request", source: "estimation", commune: s.commune || undefined, type: s.type });
    } catch {
      setRequestStatus("error");
    } finally {
      // Jeton a usage unique : un nouveau pour un nouvel essai.
      requestTurnstileRef.current?.reset();
      setRequestToken(null);
      requestBusy.current = false;
    }
  };
  const valueOf = (id: StepId): { label: string; value: string } => {
    const L = (k: string) => t(k);
    switch (id) {
      case "type":
        return { label: L("r_type"), value: s.type ? t(`type_${s.type}`) : "" };
      case "lieu":
        return { label: L("r_place"), value: selectedPlace ? placeLabelOf(selectedPlace) : "" };
      case "surface": {
        if (!s.livingSurface) return { label: L("r_surface"), value: "" };
        const parts = [t("v_living", { value: sq(s.livingSurface) })];
        if (s.surfaceTotal) parts.push(t("v_total", { value: sq(s.surfaceTotal) }));
        return { label: L("r_surface"), value: parts.join(", ") };
      }
      case "maison":
        return {
          label: L("r_house"),
          value: s.landSurface ? `${t("v_land", { value: sq(s.landSurface) })}, ${t("v_basement", { value: sq(s.basement) })}` : "",
        };
      case "terrain":
        return { label: L("r_land"), value: s.landSurface ? sq(s.landSurface) : "" };
      case "etage": {
        if (!s.floorType) return { label: L("r_floor"), value: "" };
        const parts = [t(`floor_${s.floorType}`)];
        if (s.lift !== null) parts.push(t(s.lift ? "v_lift_yes" : "v_lift_no"));
        if (s.vefa) parts.push(t("v_vefa"));
        return { label: L("r_floor"), value: parts.join(", ") };
      }
      case "logement":
        return { label: L("r_kind"), value: s.atypicalType ? t(`kind_${s.atypicalType}`) : "" };
      case "pieces":
        return { label: L("r_rooms"), value: t("v_rooms", { bedrooms: num(s.bedrooms) || 0, bathrooms: num(s.bathrooms) || 0 }) };
      case "annee":
        return { label: L("r_year"), value: s.yearUnknown ? t("v_year_unknown") : s.year };
      case "etat":
        return { label: L("r_condition"), value: s.condition ? t(`condition_${s.condition}`) : "" };
      case "travaux": {
        const level = worksLevelOf(s);
        if (s.worksDone === "non") return { label: L("r_works"), value: t("v_works_none") };
        if (!level || level === "aucun") return { label: L("r_works"), value: "" };
        return { label: L("r_works"), value: `${t(`level_${level}`)}, ${t("v_items", { count: pickedWorks(s).length })}` };
      }
      case "aprevoir": {
        if (s.worksFuture === "non") return { label: L("r_future"), value: t("v_future_none") };
        if (s.worksFuture !== "oui" || s.futureCats.length === 0) return { label: L("r_future"), value: "" };
        const parts = [t("v_items", { count: s.futureCats.length })];
        if (num(s.futureAmount) > 0) parts.push(t("v_quote", { value: formatPrice(num(s.futureAmount), locale) }));
        return { label: L("r_future"), value: parts.join(", ") };
      }
      case "energie":
        return {
          label: L("r_energy"),
          value: !s.energy ? "" : s.energy === "unknown" ? t("v_energy_unknown") : t("v_energy", { c: s.energy }),
        };
      case "exterieurs": {
        const parts: string[] = [];
        if (num(s.balcony) > 0) parts.push(t("v_balcony", { value: sq(s.balcony) }));
        if (num(s.terrace) > 0) parts.push(t("v_terrace", { value: sq(s.terrace) }));
        if (isFlat(s.type) && num(s.garden) > 0) parts.push(t("v_garden", { value: sq(s.garden) }));
        return { label: L("r_outdoor"), value: parts.length ? capitalize(parts.join(", ")) : t("v_no_outdoor") };
      }
      case "parkings":
        return {
          label: L("r_parking"),
          value: [
            t("v_parking_in", { count: num(s.parkingIn) || 0 }),
            t("v_parking_out", { count: num(s.parkingOut) || 0 }),
            num(s.cave) > 0 ? t("v_cave", { value: sq(s.cave) }) : t("v_no_cave"),
          ].join(", "),
        };
      case "achat": {
        const parts: string[] = [];
        if (num(s.prixAchat) > 0) parts.push(formatPrice(num(s.prixAchat), locale));
        if (s.anneeAchat) parts.push(s.anneeAchat);
        return { label: L("r_purchase"), value: parts.length ? parts.join(", ") : t("v_purchase_none") };
      }
      case "vente":
        return { label: L("r_sale"), value: s.delaiVente ? t(`sale_${s.delaiVente}`) : "" };
      case "coordonnees":
        return { label: L("r_contact"), value: `${s.firstName.trim()} ${s.lastName.trim()}`.trim() };
      case "resultat":
        return { label: "", value: "" };
    }
  };

  const answered = path
    .map((id, j) => ({ id, j }))
    .filter(({ id, j }) => id !== "resultat" && j !== idx && (j < idx || (j <= maxIdx && stepReady(id, s, CURRENT_YEAR))));

  const progress = Math.round((Math.min(idx, total) / Math.max(1, total)) * 100);
  const isResult = stepId === "resultat" && outcome !== null;
  const pad = (n: number) => String(n).padStart(2, "0");

  // ---- Rendu -----------------------------------------------------------------
  return (
    <div className="mx-auto flex w-full max-w-[760px] min-w-0 flex-col items-center gap-8 text-ink">
      {/* POL2-6 : mention legale obligatoire en tete du formulaire d'estimation. */}
      <DisclaimerLegal className="text-center" />

      <header className="flex w-full flex-col items-center gap-3">
        <div
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={progress}
          aria-label={t("progress_aria", { percent: progress })}
          className="h-0.5 w-full bg-ink/10"
        >
          <div className="h-0.5 bg-gold-text transition-[width] duration-300" style={{ width: `${progress}%` }} />
        </div>
        <span className="t-eyebrow text-center">{isResult ? t("progress_done") : t("progress_free")}</span>
        {answered.length > 0 && !isResult && (
          <ul aria-label={t("answers_aria")} className="flex w-full flex-wrap justify-center gap-1.5">
            {answered.map(({ id }) => {
              const v = valueOf(id);
              return (
                <li key={id} className="max-w-full">
                  <button
                    type="button"
                    onClick={() => editStep(id)}
                    aria-label={t("edit_aria", { label: v.label })}
                    className="inline-flex min-h-[34px] max-w-full items-center gap-1.5 rounded-full bg-ink/[0.06] px-3 py-1 text-center text-[13px] leading-snug text-ink transition-colors hover:bg-ink/10"
                  >
                    <span className="break-words">{v.value || v.label}</span>
                    <PencilIcon />
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </header>

      <section ref={stepRef} className="flex w-full min-w-0 scroll-mt-28 flex-col items-stretch gap-9">
        <div className="flex flex-col items-center gap-3.5 text-center">
          <span className="t-eyebrow text-gold-text">
            {stepId === "resultat" ? t("result_kicker") : t("question_count", { n: pad(idx + 1), total: pad(total) })}
          </span>
          <h2 className="t-h2 break-words">{titleOf(stepId, s, t)}</h2>
          {subOf(stepId, s, t) && <p className="max-w-[560px] text-[17px] leading-relaxed text-ink-mid">{subOf(stepId, s, t)}</p>}
        </div>

        {stepId === "type" && (
          <div className="flex w-full flex-col items-center gap-3 sm:flex-row sm:justify-center">
            {PROPERTY_TYPES.map((p) => (
              <ChoiceTile
                key={p}
                active={s.type === p}
                onClick={() => {
                  if (stepsFor(p).join() !== stepsFor(s.type).join()) setMaxIdx(0);
                  set("type", p);
                }} label={t(`type_${p}`)} icon={<TypeIcon type={p} />} />
            ))}
          </div>
        )}

        {stepId === "lieu" && (
          <div className="mx-auto flex w-full max-w-[560px] flex-col items-stretch gap-3 text-center [&_label]:block [&_label]:text-center [&_input]:min-h-14 [&_input]:text-center [&_input]:font-display [&_input]:text-[clamp(18px,5vw,34px)] [&_input]:font-semibold [&_input::placeholder]:font-sans [&_input::placeholder]:text-base [&_input::placeholder]:font-normal">
            <p className="text-sm text-ink-mid">{tf("country_implicit")}</p>
            <PlaceCombobox
              key={placeFieldKey}
              autoFocus={placeFieldKey > 0}
              places={places}
              value={selectedPlace}
              onSelect={(place) => {
                setS((d) => ({ ...d, locality: place?.name ?? "", commune: place?.commune ?? "", quartier: place?.quartier ?? "" }));
              }}
              label={tf("locality")}
              placeholder={tf("locality_placeholder")}
              noResultText={tf("place_no_result")}
              listLabel={tf("place_list_label")}
            />
            {selectedPlace && (
              <p className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-sm text-ink-mid">
                <span>
                  {selectedPlace.quartier ? (
                    <TexteEntier texte={tf("place_selected_quartier", { quartier: selectedPlace.quartier })} />
                  ) : (
                    tf("place_selected", { commune: selectedPlace.commune })
                  )}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setS((d) => ({ ...d, locality: "", commune: "", quartier: "" }));
                    setPlaceFieldKey((k) => k + 1);
                  }}
                  className="font-mono text-[11px] uppercase tracking-[0.2em] text-ink underline underline-offset-4 hover:no-underline"
                >
                  {tf("place_change")}
                </button>
              </p>
            )}
          </div>
        )}

        {stepId === "surface" && (
          <NumberStack>
            <NumberField label={t("f_living")} unit="m²" value={s.livingSurface} placeholder="85" onChange={(v) => set("livingSurface", v)} min={10} max={400} big slider required t={t} />
            <NumberField label={t("f_total")} unit="m²" value={s.surfaceTotal} placeholder="" onChange={(v) => set("surfaceTotal", v)} min={0} max={2000} t={t} />
          </NumberStack>
        )}

        {stepId === "maison" && (
          <NumberStack>
            <NumberField label={t("f_land")} unit="m²" value={s.landSurface} placeholder="600" onChange={(v) => set("landSurface", v)} min={50} max={3000} big slider required t={t} />
            <NumberField label={t("f_basement")} unit="m²" value={s.basement} placeholder="0" onChange={(v) => set("basement", v)} min={0} max={1000} t={t} />
          </NumberStack>
        )}

        {stepId === "terrain" && (
          <NumberStack>
            <NumberField label={t("f_land")} unit="m²" value={s.landSurface} placeholder="500" onChange={(v) => set("landSurface", v)} min={50} max={3000} big slider required t={t} />
          </NumberStack>
        )}

        {stepId === "etage" && (
          <>
            <ChoiceList
              options={FLOORS.map((f) => ({ key: f, label: t(`floor_${f}`), sub: "" }))}
              value={s.floorType}
              onPick={(k) => set("floorType", k as QState["floorType"])}
            />
            <div className="flex flex-col items-center gap-4">
              <YesNo label={t("f_lift")} value={s.lift} onChange={(v) => set("lift", v)} t={t} />
              <YesNo label={t("f_vefa")} value={s.vefa} onChange={(v) => set("vefa", v)} t={t} />
            </div>
          </>
        )}

        {stepId === "logement" && (
          <ChoiceList
            options={ATYPICALS.map((a) => ({ key: a, label: t(`kind_${a}`), sub: t(`kind_${a}_sub`) }))}
            value={s.atypicalType}
            onPick={(k) => set("atypicalType", k as QState["atypicalType"])}
          />
        )}

        {stepId === "pieces" && (
          <NumberStack>
            <NumberField label={t("f_bedrooms")} value={s.bedrooms} placeholder="2" onChange={(v) => set("bedrooms", v)} min={0} max={20} t={t} />
            <NumberField label={t("f_bathrooms")} value={s.bathrooms} placeholder="1" onChange={(v) => set("bathrooms", v)} min={0} max={10} t={t} />
          </NumberStack>
        )}

        {stepId === "annee" && (
          <>
            <NumberStack>
              <NumberField
                label={t("f_year")}
                value={s.year}
                placeholder="1995"
                onChange={(v) => setS((d) => ({ ...d, year: v, yearUnknown: false }))}
                min={1900}
                max={CURRENT_YEAR + 2}
                big
                slider
                maxLength={4}
                t={t}
              />
            </NumberStack>
            <PillButton active={s.yearUnknown} onClick={() => setS((d) => ({ ...d, yearUnknown: !d.yearUnknown, year: "" }))}>
              {t("year_unknown")}
            </PillButton>
          </>
        )}

        {stepId === "etat" && (
          <ChoiceList
            options={CONDITIONS.map((c) => ({ key: c, label: t(`condition_${c}`), sub: t(`condition_${c}_sub`) }))}
            value={s.condition}
            onPick={(k) => set("condition", k as QState["condition"])}
          />
        )}

        {stepId === "travaux" && (
          <>
            <ChoiceList
              options={[
                { key: "oui", label: t("works_yes"), sub: t("works_yes_sub") },
                { key: "non", label: t("works_no"), sub: "" },
              ]}
              value={s.worksDone}
              onPick={(k) => set("worksDone", k as QState["worksDone"])}
            />
            {s.worksDone === "oui" && (
              <WorksPicker
                picked={pickedWorks(s)}
                onToggle={(c) =>
                  setS((d) => {
                    const w = { ...d.works };
                    if (w[c]) delete w[c];
                    else w[c] = { year: "", amount: "" };
                    return { ...d, works: w };
                  })
                }
                t={t}
              >
                {pickedWorks(s).map((c) => {
                  const e = s.works[c] ?? { year: "", amount: "" };
                  const issue = showErrors ? workIssue(e, CURRENT_YEAR) : null;
                  const patch = (f: "year" | "amount", v: string) => setS((d) => ({ ...d, works: { ...d.works, [c]: { ...(d.works[c] ?? { year: "", amount: "" }), [f]: v } } }));
                  return (
                    <div key={c} className="flex w-full flex-col items-center gap-3 border-t border-line pt-4">
                      <span className="font-display text-2xl font-semibold">{t(`work_${c}`)}</span>
                      <LineInput label={t("f_work_year")} value={e.year} placeholder={String(CURRENT_YEAR - 3)} onChange={(v) => patch("year", v)} maxLength={4} required invalid={issue === "year"} />
                      {issue === "year" && <p className="text-sm text-gold-text">{t("work_year_error", { max: CURRENT_YEAR })}</p>}
                      <LineInput label={t("f_work_amount")} value={e.amount} placeholder="15000" onChange={(v) => patch("amount", v)} maxLength={7} invalid={issue === "amount"} />
                      {issue === "amount" && <p className="text-sm text-gold-text">{t("work_amount_error")}</p>}
                    </div>
                  );
                })}
              </WorksPicker>
            )}
          </>
        )}

        {stepId === "aprevoir" && (
          <>
            <ChoiceList
              options={[
                { key: "oui", label: t("future_yes"), sub: t("future_yes_sub") },
                { key: "non", label: t("future_no"), sub: "" },
              ]}
              value={s.worksFuture}
              onPick={(k) => set("worksFuture", k as QState["worksFuture"])}
            />
            {s.worksFuture === "oui" && (
              <>
                <WorksPicker
                  picked={s.futureCats}
                  onToggle={(c) => setS((d) => ({ ...d, futureCats: d.futureCats.includes(c) ? d.futureCats.filter((x) => x !== c) : [...d.futureCats, c] }))}
                  t={t}
                />
                <NumberStack>
                  <NumberField label={t("f_quote")} unit="€" value={s.futureAmount} placeholder="" onChange={(v) => set("futureAmount", v)} min={0} max={2_000_000} step={1000} maxLength={7} t={t} />
                </NumberStack>
              </>
            )}
          </>
        )}

        {stepId === "energie" && (
          <>
            <EnergyLadder value={s.energy} onPick={(c) => set("energy", c)} t={t} />
            <PillButton active={s.energy === "unknown"} onClick={() => set("energy", "unknown")}>
              {t("energy_unknown")}
            </PillButton>
          </>
        )}

        {stepId === "exterieurs" && (
          <NumberStack>
            <NumberField label={t("f_balcony")} unit="m²" value={s.balcony} placeholder="0" onChange={(v) => set("balcony", v)} min={0} max={500} t={t} />
            <NumberField label={t("f_terrace")} unit="m²" value={s.terrace} placeholder="0" onChange={(v) => set("terrace", v)} min={0} max={2000} t={t} />
            {isFlat(s.type) && <NumberField label={t("f_garden")} unit="m²" value={s.garden} placeholder="0" onChange={(v) => set("garden", v)} min={0} max={5000} t={t} />}
          </NumberStack>
        )}

        {stepId === "parkings" && (
          <NumberStack>
            <NumberField label={t("f_parking_in")} value={s.parkingIn} placeholder="0" onChange={(v) => set("parkingIn", v)} min={0} max={10} t={t} />
            <NumberField label={t("f_parking_out")} value={s.parkingOut} placeholder="0" onChange={(v) => set("parkingOut", v)} min={0} max={10} t={t} />
            <NumberField
              label={isHouse(s.type) ? t("f_cave_house") : t("f_cave_flat")}
              unit="m²"
              value={s.cave}
              placeholder="0"
              onChange={(v) => set("cave", v)}
              min={0}
              max={500}
              t={t}
            />
          </NumberStack>
        )}

        {stepId === "achat" && (
          <NumberStack>
            <NumberField label={t("f_purchase_price")} unit="€" value={s.prixAchat} placeholder="" onChange={(v) => set("prixAchat", v)} min={0} max={50_000_000} step={5000} maxLength={8} t={t} />
            <LineInput label={t("f_purchase_year")} value={s.anneeAchat} placeholder={String(CURRENT_YEAR - 10)} onChange={(v) => set("anneeAchat", v)} maxLength={4} invalid={showErrors && !ready} error={showErrors && !ready ? t("purchase_error", { max: CURRENT_YEAR }) : undefined} />
          </NumberStack>
        )}

        {stepId === "vente" && (
          <ChoiceList
            options={DELAIS_VENTE.map((d) => ({ key: d, label: t(`sale_${d}`), sub: "" }))}
            value={s.delaiVente}
            onPick={(k) => set("delaiVente", k as QState["delaiVente"])}
          />
        )}

        {stepId === "coordonnees" && (
          <div className="mx-auto flex w-full max-w-[560px] flex-col items-stretch gap-6">
            <p className="text-center text-[15px] leading-relaxed text-ink-mid" data-coordonnees-note>
              {wantDetail ? t("contact_note_detail") : t("contact_note_optional")}
            </p>
            <LineInput
              label={t("f_address")}
              value={s.adresse}
              placeholder={t("ph_address")}
              onChange={(v) => set("adresse", v)}
              onBlur={() => setTouched((x) => ({ ...x, adresse: true }))}
              autoComplete="street-address"
              text
              required
              maxLength={200}
              invalid={touched.adresse && !adresseOk}
              error={touched.adresse && !adresseOk ? t("address_error") : undefined}
            />
            <LineInput
              label={t("f_first_name")}
              value={s.firstName}
              placeholder={t("ph_first_name")}
              onChange={(v) => set("firstName", v)}
              onBlur={() => setTouched((x) => ({ ...x, first: true }))}
              autoComplete="given-name"
              text
              required={contactNeeded}
              invalid={contactNeeded && touched.first && !firstRes.valid}
              error={contactNeeded && touched.first && !firstRes.valid && firstRes.error ? tf(`validation.${firstRes.error}`) : undefined}
            />
            <LineInput
              label={t("f_last_name")}
              value={s.lastName}
              placeholder={t("ph_last_name")}
              onChange={(v) => set("lastName", v)}
              onBlur={() => setTouched((x) => ({ ...x, last: true }))}
              autoComplete="family-name"
              text
              required={contactNeeded}
              invalid={contactNeeded && touched.last && !lastRes.valid}
              error={contactNeeded && touched.last && !lastRes.valid && lastRes.error ? tf(`validation.${lastRes.error}`) : undefined}
            />
            <LineInput
              label={t("f_email")}
              value={s.email}
              placeholder={t("ph_email")}
              onChange={(v) => set("email", v)}
              onBlur={() => setTouched((x) => ({ ...x, email: true }))}
              autoComplete="email"
              type="email"
              text
              required={contactNeeded}
              invalid={contactNeeded && touched.email && !emailRes.valid}
              error={contactNeeded && touched.email && !emailRes.valid && emailRes.error ? tf(`validation.${emailRes.error}`) : undefined}
            />
            <div data-field className="text-left">
              <PhoneInput
                label={t("f_phone")}
                defaultValue={s.phone || null}
                pays={s.phone ? s.phoneCountry : null}
                onChange={(v) => set("phone", v)}
                onCountryChange={(iso) => set("phoneCountry", iso)}
                onBlur={() => setTouched((x) => ({ ...x, phone: true }))}
                error={contactNeeded && touched.phone && !phoneRes.valid && phoneRes.error ? tf(`validation.${phoneRes.error}`) : undefined}
              />
            </div>
            <label className="flex flex-col gap-1">
              <span className="t-eyebrow text-center">{t("f_message")}</span>
              <textarea
                value={s.message}
                onChange={(e) => set("message", e.target.value.slice(0, 5000))}
                placeholder={t("ph_message")}
                rows={2}
                className="min-h-16 w-full resize-y border-0 border-b border-ink/50 bg-transparent px-0 py-1.5 text-center text-[17px] text-ink placeholder:text-ink/35 focus:border-ink focus:outline-none"
              />
            </label>
            <div className="flex flex-col gap-3 text-left">
              <label className="flex items-start gap-3 text-[14.5px] leading-normal text-ink-mid">
                <input
                  type="checkbox"
                  checked={s.contactConsent}
                  onChange={(e) => set("contactConsent", e.target.checked)}
                  aria-required={contactNeeded ? "true" : undefined}
                  aria-invalid={contactNeeded && consentTried && !s.contactConsent ? true : undefined}
                  className="mt-0.5 size-5 shrink-0 accent-ink"
                />
                <span>{tf("contact_consent")}</span>
              </label>
              <label className="flex items-start gap-3 text-[14.5px] leading-normal text-ink-mid">
                <input
                  type="checkbox"
                  checked={s.rgpdConsent}
                  onChange={(e) => set("rgpdConsent", e.target.checked)}
                  aria-required="true"
                  aria-invalid={consentTried && !s.rgpdConsent ? true : undefined}
                  className="mt-0.5 size-5 shrink-0 accent-ink"
                />
                <span>
                  {tRgpd("consent_label")}{" "}
                  <Link href="/legal/rgpd" target="_blank" className="text-gold-text underline hover:text-ink">
                    {tRgpd("policy_link")}
                  </Link>
                </span>
              </label>
            </div>
            <label className="flex items-start gap-3 text-left text-[14.5px] leading-normal text-ink-mid">
              <input type="checkbox" checked={s.relance} onChange={(e) => set("relance", e.target.checked)} className="mt-0.5 size-5 shrink-0 accent-ink" />
              <span>{t("followup_consent")}</span>
            </label>
            <div className="flex justify-center">
              <Turnstile ref={turnstileRef} onToken={setCaptchaToken} onUnavailable={() => setCaptchaFailed(true)} />
            </div>
            {!captchaReady && rangeReadyButCaptcha && (
              <p role="status" className="text-center text-sm text-ink-mid">{t("captcha_wait")}</p>
            )}
          </div>
        )}

        {stepId === "coordonnees" && (error || blocked) && (
          <RefusalNotice
            blocked={blocked}
            error={error}
            onPickSuggestion={(p) => {
              if (captchaReady) return void submit(p);
              setS((d) => ({ ...d, locality: p.name, commune: p.commune, quartier: placesByName.get(p.name)?.quartier ?? "" }));
              setBlocked(null);
              setAutoSend(true);
            }}
            onBack={() => {
              const kind = blocked ? blocked.kind : "error";
              const target = stepForRefusal(kind, s.type);
              setBlocked(null);
              setError(null);
              if (target !== "coordonnees") {
                setRelaunch(true);
                go(target);
              }
            }}
            t={t}
            tf={tf}
          />
        )}

        {isResult && outcome && <ResultBlock outcome={outcome} surface={surfaceOf(s)} t={t} tf={tf} locale={locale} />}

        <div className="flex flex-col items-center gap-2.5 pt-2">
          {isResult ? (
            <>
              {!outcomeWithContact ? (
                <>
                  <p className="max-w-[600px] text-center text-[15px] leading-relaxed text-ink-mid">{t("detail_needs_contact")}</p>
                  <button
                    type="button"
                    data-avis-detaille
                    onClick={() => {
                      setWantDetail(true);
                      go("coordonnees");
                    }}
                    className="inline-flex min-h-[58px] max-w-full items-center justify-center rounded-full bg-ink px-8 py-3 text-center text-[17px] font-semibold text-bg transition-colors hover:opacity-90"
                  >
                    {t("cta_detail")}
                  </button>
                </>
              ) : requestStatus === "sent" ? (
                <p role="status" className="max-w-[600px] text-center text-[17px] font-bold leading-relaxed text-gold-text">
                  {t("request_sent")}
                </p>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => void sendRequest()}
                    disabled={!canSendRequest(requestStatus, requestCaptchaReady)}
                    className={`inline-flex min-h-[58px] max-w-full items-center justify-center rounded-full px-8 py-3 text-center text-[17px] font-semibold transition-colors ${
                      canSendRequest(requestStatus, requestCaptchaReady) ? "bg-ink text-bg hover:opacity-90" : "bg-ink/10 text-ink/45"
                    }`}
                  >
                    {requestStatus === "sending" ? t("request_sending") : requestStatus === "error" ? t("request_retry") : t("cta_request")}
                  </button>
                  <div className="flex justify-center">
                    <Turnstile quiet ref={requestTurnstileRef} onToken={setRequestToken} onUnavailable={() => setRequestCaptchaFailed(true)} />
                  </div>
                  {requestStatus === "error" && (
                    <p role="alert" className="max-w-[600px] text-center text-[15px] font-semibold leading-relaxed text-gold-text">
                      {t("request_error")}
                    </p>
                  )}
                  {!requestCaptchaReady && requestStatus !== "sending" && (
                    <p role="status" className="text-center text-sm text-ink-mid">{t("captcha_wait")}</p>
                  )}
                </>
              )}
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={onContinue}
                disabled={pending}
                aria-disabled={!ready || undefined}
                className={`inline-flex min-h-[58px] max-w-full items-center justify-center gap-2.5 rounded-full px-8 py-3 text-center text-[17px] font-semibold transition-colors ${
                  ready ? "bg-ink text-bg hover:opacity-90" : "bg-ink/10 text-ink/45"
                }`}
              >
                <span>
                  {pending
                    ? t("computing")
                    : stepId === "coordonnees"
                      ? relaunch
                        ? t("update_result")
                        : contactNeeded
                          ? t("see_result")
                          : t("see_range")
                      : t("continue")}
                </span>
                <ArrowIcon />
              </button>
              <button
                type="button"
                onClick={onPrevious}
                className={`inline-flex min-h-11 items-center gap-2 px-3 text-[15px] font-semibold text-ink hover:text-gold-text ${idx > 0 ? "" : "invisible"}`}
              >
                <ArrowIcon back />
                <span>{t("previous")}</span>
              </button>
            </>
          )}
        </div>

        {isResult && (
          <>
            <div className="flex flex-col items-center gap-1.5 pt-3">
              <span className="t-eyebrow pb-2 text-gold-text">{t("your_answers")}</span>
              <ul className="flex w-full flex-col items-center">
                {path
                  .filter((id) => id !== "resultat")
                  .map((id) => {
                    const v = valueOf(id);
                    return (
                      <li key={id} className="w-full max-w-[560px]">
                        <button
                          type="button"
                          onClick={() => editStep(id)}
                          aria-label={t("edit_aria", { label: v.label })}
                          className="flex w-full flex-col items-center gap-1 border-t border-line py-3 text-center text-ink"
                        >
                          <span className="t-eyebrow">{v.label}</span>
                          <span className="break-words text-base leading-snug">{v.value || t("to_complete")}</span>
                          <span className="text-[13px] text-gold-text underline">{t("edit")}</span>
                        </button>
                      </li>
                    );
                  })}
              </ul>
              <button type="button" onClick={restart} className="mt-2 inline-flex min-h-11 items-center justify-center px-3 text-center text-[15px] text-ink-mid underline underline-offset-4 hover:text-ink">
                {tf("restart")}
              </button>
            </div>
            <aside role="note" aria-label={tf("result_view.footer_combined.title")} className="mx-auto flex max-w-[600px] flex-col gap-3 text-center">
              <h3 className="t-h3">{tf("result_view.footer_combined.title")}</h3>
              <p className="text-sm leading-relaxed text-ink-mid">{tf("result_view.footer_combined.p1")}</p>
              <p className="text-sm leading-relaxed text-ink-mid">{tf("result_view.footer_combined.p2")}</p>
              <p className="text-xs italic leading-relaxed text-ink-soft">{tf("result_view.footer_combined.p3")}</p>
              <p className="t-eyebrow">{tf("result_view.footer_combined.source")}</p>
            </aside>
          </>
        )}
      </section>
    </div>
  );
}

type T = ReturnType<typeof useTranslations>;

/** Reponses qui font le prix (coordonnees exclues) : un changement invalide le resultat. */
function answersKey(s: QState): string {
  const kept: Record<string, unknown> = { ...s };
  for (const k of NOT_STORED) delete kept[k];
  delete kept.phoneCountry;
  return JSON.stringify(kept);
}

function capitalize(x: string): string {
  return x ? x.charAt(0).toUpperCase() + x.slice(1) : x;
}

function placeLabelOf(p: ComboboxPlace): string {
  if (p.name.includes("(") || p.name === p.commune) return p.name;
  return `${p.name} (${p.commune})`;
}

function titleOf(id: StepId, s: QState, t: T): string {
  const k: Record<StepId, string> = {
    type: "q_type_title",
    lieu: "q_place_title",
    surface: "q_surface_title",
    maison: "q_house_title",
    terrain: "q_land_title",
    etage: "q_floor_title",
    logement: "q_kind_title",
    pieces: "q_rooms_title",
    annee: "q_year_title",
    etat: "q_condition_title",
    travaux: "q_works_title",
    aprevoir: "q_future_title",
    energie: "q_energy_title",
    exterieurs: "q_outdoor_title",
    parkings: "q_parking_title",
    achat: "q_purchase_title",
    vente: "q_sale_title",
    coordonnees: "q_contact_title",
    resultat: "q_result_title",
  };
  return t(k[id]);
}

function subOf(id: StepId, s: QState, t: T): string {
  switch (id) {
    case "type":
      return t("q_type_sub");
    case "lieu":
      return t("q_place_sub");
    case "surface":
      return t("q_surface_sub");
    case "maison":
    case "terrain":
      return t("q_land_sub");
    case "annee":
      return t("q_year_sub");
    case "travaux":
      return t("q_works_sub");
    case "aprevoir":
      return t("q_future_sub");
    case "energie":
      return t("q_energy_sub");
    case "exterieurs":
      return t("q_outdoor_sub");
    case "parkings":
      return isHouse(s.type) ? t("q_parking_sub_house") : t("q_parking_sub_flat");
    case "achat":
      return t("q_purchase_sub");
    case "coordonnees":
      return t("q_contact_sub");
    default:
      return "";
  }
}

// ---- Elements d'ecran ----------------------------------------------------------

const chosen = (active: boolean) => (active ? "bg-ink text-bg" : "bg-ink/[0.06] text-ink hover:bg-ink/10");

function ChoiceTile({ active, onClick, label, icon }: { active: boolean; onClick: () => void; label: string; icon: React.ReactNode }) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={active}
      onClick={onClick}
      className={`flex min-h-[112px] w-full max-w-[236px] min-w-0 flex-col items-center justify-center gap-3 rounded-[18px] p-4 text-center transition-colors sm:min-h-[132px] sm:flex-1 ${chosen(active)}`}
    >
      {icon}
      <span className="font-display text-[22px] font-semibold leading-tight hyphens-auto break-words">{label}</span>
    </button>
  );
}

function ChoiceList({ options, value, onPick }: { options: { key: string; label: string; sub: string }[]; value: string; onPick: (k: string) => void }) {
  return (
    <div role="radiogroup" className="mx-auto flex w-full max-w-[560px] flex-col gap-2.5">
      {options.map((o) => (
        <button
          key={o.key}
          type="button"
          role="radio"
          aria-checked={value === o.key}
          onClick={() => onPick(o.key)}
          className={`flex min-h-[64px] flex-col items-center justify-center gap-1 rounded-2xl px-[18px] py-3 text-center transition-colors ${chosen(value === o.key)}`}
        >
          <span className="text-[17px] font-semibold leading-snug">{o.label}</span>
          {o.sub && <span className="text-[13.5px] leading-snug opacity-75">{o.sub}</span>}
        </button>
      ))}
    </div>
  );
}

function PillButton({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={`mx-auto inline-flex min-h-11 max-w-full items-center justify-center rounded-full px-5 py-2 text-center text-[15px] leading-snug transition-colors ${chosen(active)}`}
    >
      {children}
    </button>
  );
}

function YesNo({ label, value, onChange, t }: { label: string; value: boolean | null; onChange: (v: boolean) => void; t: T }) {
  return (
    <div role="radiogroup" aria-label={label} className="flex flex-col items-center gap-2">
      <span className="text-center text-base font-medium">{label}</span>
      <div className="flex rounded-full bg-ink/[0.07] p-1">
        {[true, false].map((v) => (
          <button
            key={String(v)}
            type="button"
            role="radio"
            aria-checked={value === v}
            onClick={() => onChange(v)}
            className={`h-11 min-w-[68px] rounded-full px-4 text-[15px] font-semibold transition-colors ${value === v ? "bg-ink text-bg" : "text-ink"}`}
          >
            {v ? t("yes") : t("no")}
          </button>
        ))}
      </div>
    </div>
  );
}

function NumberStack({ children }: { children: React.ReactNode }) {
  return <div className="mx-auto flex w-full max-w-[420px] flex-col gap-9">{children}</div>;
}

/** Grand chiffre a taper, boutons moins et plus d'une unite, curseur en option. */
function NumberField({
  label,
  unit,
  value,
  placeholder,
  onChange,
  min,
  max,
  big = false,
  slider = false,
  required = false,
  step = 1,
  maxLength = 6,
  t,
}: {
  label: string;
  unit?: string;
  value: string;
  placeholder: string;
  onChange: (v: string) => void;
  min: number;
  max: number;
  big?: boolean;
  slider?: boolean;
  required?: boolean;
  step?: number;
  maxLength?: number;
  t: T;
}) {
  const n = num(value);
  const cur = Number.isFinite(n) ? n : 0;
  const clean = (v: string) => v.replace(/[^0-9]/g, "").slice(0, maxLength);
  return (
    <div data-field className="flex flex-col gap-2.5">
      <span className="t-eyebrow text-center">{label}</span>
      <div className="flex items-center gap-2 sm:gap-3.5">
        <button
          type="button"
          aria-label={t("minus_aria", { label })}
          onClick={() => onChange(String(Math.max(min, cur - step)))}
          className="size-11 shrink-0 rounded-full bg-ink/[0.07] text-2xl leading-none text-ink sm:size-12"
        >
          −
        </button>
        <div className="flex min-w-0 flex-1 items-baseline gap-1.5 border-b-2 border-ink">
          <input
            type="text"
            inputMode="numeric"
            pattern="[0-9]*"
            aria-label={label}
            aria-required={required || undefined}
            value={value}
            placeholder={placeholder}
            onChange={(e) => onChange(clean(e.target.value))}
            className={`w-full min-w-0 flex-1 bg-transparent pb-1.5 text-center font-display font-extrabold leading-none text-ink placeholder:text-ink/35 focus:outline-none ${
              big ? "text-[clamp(40px,12vw,84px)]" : "text-[clamp(32px,9vw,48px)]"
            }`}
          />
          {unit && <span className="shrink-0 font-display text-[22px] font-bold text-gold-text">{unit}</span>}
        </div>
        <button
          type="button"
          aria-label={t("plus_aria", { label })}
          onClick={() => onChange(String(Math.max(min, cur + step)).slice(0, maxLength))}
          className="size-11 shrink-0 rounded-full bg-ink text-2xl leading-none text-bg sm:size-12"
        >
          +
        </button>
      </div>
      {slider && (
        <input
          type="range"
          aria-label={label}
          tabIndex={-1}
          min={min}
          max={max}
          step={1}
          value={Math.max(min, Math.min(max, cur || min))}
          onChange={(e) => onChange(e.target.value)}
          className="mt-1.5 w-full accent-ink"
        />
      )}
    </div>
  );
}

/** Champ souligne centre (coordonnees, annee et montant d'un poste). */
function LineInput({
  label,
  value,
  placeholder,
  onChange,
  onBlur,
  autoComplete,
  type = "text",
  text = false,
  required = false,
  invalid = false,
  error,
  maxLength,
}: {
  label: string;
  value: string;
  placeholder: string;
  onChange: (v: string) => void;
  onBlur?: () => void;
  autoComplete?: string;
  type?: "text" | "email";
  text?: boolean;
  required?: boolean;
  invalid?: boolean;
  error?: string;
  maxLength?: number;
}) {
  return (
    <label className="mx-auto flex w-full max-w-[560px] flex-col gap-1">
      <span className="t-eyebrow text-center">{label}</span>
      <input
        type={type}
        inputMode={text ? (type === "email" ? "email" : "text") : "numeric"}
        autoComplete={autoComplete ?? "off"}
        value={value}
        placeholder={placeholder}
        onChange={(e) => onChange(text ? e.target.value.slice(0, maxLength ?? 120) : e.target.value.replace(/[^0-9]/g, "").slice(0, maxLength ?? 7))}
        onBlur={onBlur}
        aria-required={required || undefined}
        aria-invalid={invalid || undefined}
        className={`w-full min-w-0 border-0 border-b bg-transparent px-0 pt-1.5 pb-2 text-center text-[19px] text-ink placeholder:text-ink/35 focus:outline-none ${
          invalid ? "border-gold-text" : "border-ink/50 focus:border-ink"
        }`}
      />
      {error && <span className="text-center text-sm text-gold-text">{error}</span>}
    </label>
  );
}

function WorksPicker({ picked, onToggle, t, children }: { picked: readonly WorkCategory[]; onToggle: (c: WorkCategory) => void; t: T; children?: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-[18px] text-center">
      <span className="t-eyebrow">{t("which_items")}</span>
      {WORK_GROUPS.map((g) => (
        <div key={g.key} className="flex flex-col items-center gap-2.5">
          <span className="text-[15px] font-semibold">{t(`group_${g.key}`)}</span>
          <div className="flex flex-wrap justify-center gap-2">
            {g.items.map((c) => (
              <button
                key={c}
                type="button"
                role="checkbox"
                aria-checked={picked.includes(c)}
                onClick={() => onToggle(c)}
                className={`inline-flex min-h-11 max-w-full items-center rounded-full px-4 py-2 text-center text-[15px] leading-snug transition-colors ${chosen(picked.includes(c))}`}
              >
                {t(`work_${c}`)}
              </button>
            ))}
          </div>
        </div>
      ))}
      {children}
    </div>
  );
}

function EnergyLadder({ value, onPick, t }: { value: QState["energy"]; onPick: (c: (typeof ENERGIES)[number]) => void; t: T }) {
  return (
    <div className="mx-auto flex w-full max-w-[520px] flex-col gap-1.5">
      <div role="radiogroup" aria-label={t("q_energy_title")} className="flex flex-col gap-1.5">
        {ENERGIES.map((c) => {
          const e = ENERGY_SCALE[c];
          const on = value === c;
          return (
            <button
              key={c}
              type="button"
              role="radio"
              aria-checked={on}
              aria-label={t("energy_aria", { c })}
              onClick={() => onPick(c)}
              className="flex h-[38px] items-center p-0"
            >
              <span
                className={`flex h-[34px] items-center rounded-l-[3px] rounded-r-[17px] pl-3.5 font-display text-xl font-extrabold ${e.fg === "light" ? "text-text-contrast" : "text-bg-contrast"} ${on ? "ring-2 ring-ink ring-offset-2 ring-offset-bg" : ""}`}
                style={{ width: `${e.width}%`, background: e.bg }}
              >
                {c}
              </span>
            </button>
          );
        })}
      </div>
      {value && value !== "unknown" && <p className="pt-2 text-center text-sm font-semibold text-gold-text">{t("energy_yours", { c: value })}</p>}
    </div>
  );
}

function RefusalNotice({
  blocked,
  error,
  onPickSuggestion,
  onBack,
  t,
  tf,
}: {
  blocked: Blocked | null;
  error: "general" | "captcha" | null;
  onPickSuggestion: (p: PlaceSuggestion) => void;
  onBack: () => void;
  t: T;
  tf: T;
}) {
  const keys = blocked
    ? {
        country: ["coverage_title", "coverage_country", "coverage_cta"],
        commune: ["coverage_title", "coverage_commune", "coverage_cta"],
        unrealistic: ["unrealistic_title", "unrealistic_body", "unrealistic_cta"],
        no_data: ["no_data_title", "no_data_body", "no_data_cta"],
        manual: ["manual_title", "manual_body", "manual_cta"],
      }[blocked.kind]
    : null;
  const suggestions = blocked && (blocked.kind === "country" || blocked.kind === "commune") ? blocked.suggestions : [];
  return (
    <div role="status" className="mx-auto flex w-full max-w-[600px] flex-col items-center gap-3 text-center">
      {keys ? (
        <>
          <p className="t-eyebrow text-ink">{tf(keys[0])}</p>
          <p className="text-[15px] leading-relaxed text-ink-mid">{tf(keys[1])}</p>
        </>
      ) : (
        <p className="text-[15px] font-semibold leading-relaxed text-gold-text">{error === "captcha" ? t("captcha_error") : tf("error")}</p>
      )}
      {suggestions.length > 0 && (
        <div className="flex flex-wrap items-center justify-center gap-2">
          <span className="text-sm text-ink-mid">{tf("coverage_suggestions")}</span>
          {suggestions.map((p) => (
            <button
              key={`${p.name}|${p.commune}`}
              type="button"
              onClick={() => onPickSuggestion(p)}
              className="inline-flex min-h-11 items-center rounded-full bg-ink/[0.07] px-4 text-[15px] text-ink hover:bg-ink/10"
            >
              {p.name}
            </button>
          ))}
        </div>
      )}
      {keys && (
        <Link href="/contact" className="gold-shine-bg inline-flex min-h-[52px] max-w-full items-center justify-center rounded-full px-6 py-3 text-center text-[15px] font-semibold">
          {tf(keys[2])}
        </Link>
      )}
      <button type="button" onClick={onBack} className="inline-flex min-h-11 items-center px-3 text-[15px] font-semibold text-ink underline underline-offset-4 hover:text-gold-text">
        {t("back_to_question")}
      </button>
    </div>
  );
}

function ResultBlock({ outcome, surface, t, tf, locale }: { outcome: Outcome; surface: number; t: T; tf: T; locale: string }) {
  const { result, basis, usedComparables, confidence } = outcome;
  // Affichage client : arrondi aux 5 000 €, prix au m2 tire du prix arrondi.
  const { low, mid, high, perSqm } = displayPrices(result.range, surface);
  const pos = high > low ? Math.min(100, Math.max(0, ((mid - low) / (high - low)) * 100)) : 50;
  const conf = confidence === "HIGH" || confidence === "MEDIUM" || confidence === "LOW" ? confidence : null;
  return (
    <div className="flex flex-col items-center gap-6 text-center">
      <span className="font-display text-[clamp(40px,9vw,64px)] font-semibold leading-none text-gold-text">
        <Valeur texte={formatPrice(mid, locale)} />
      </span>
      <div className="flex w-full max-w-[560px] flex-col gap-2.5">
        <span className="t-eyebrow">{t("range_label")}</span>
        <div className="relative h-2 rounded bg-gold/40" aria-hidden="true">
          <span className="absolute -top-1.5 -ml-2.5 size-5 rounded-full bg-ink ring-4 ring-bg" style={{ left: `${pos}%` }} />
        </div>
        <div className="flex flex-wrap justify-between gap-x-4 gap-y-1 text-sm text-ink-mid">
          <span className="flex flex-col items-start gap-0.5" aria-label={t("range_low_aria", { value: formatPrice(low, locale) })}>
            <span className="t-eyebrow">{tf("range_low")}</span>
            <Valeur texte={formatPrice(low, locale)} />
          </span>
          <span className="flex flex-col items-end gap-0.5" aria-label={t("range_high_aria", { value: formatPrice(high, locale) })}>
            <span className="t-eyebrow">{tf("range_high")}</span>
            <Valeur texte={formatPrice(high, locale)} />
          </span>
        </div>
      </div>
      {perSqm > 0 && <p className="text-sm text-ink-mid">{tf("price_per_sqm", { value: formatPrice(perSqm, locale) })}</p>}
      {conf && (
        <p className="max-w-[600px] text-[15px] leading-relaxed text-ink-mid">
          <strong className="text-gold-text">{t(`confidence_${conf}`)}</strong> {t(`confidence_${conf}_body`)}
        </p>
      )}
      {/* Mention obligatoire (16 dec. 2026), sous chaque resultat, en cuivre fonce, jamais repliee ni masquee. */}
      <p className="max-w-[600px] text-base font-semibold leading-relaxed text-gold-text">{tf("online_estimate_notice")}</p>
      <p className="max-w-[600px] text-[15px] leading-relaxed text-ink-mid">{t("asking_vs_sold")}</p>
      <p className="max-w-[600px] text-sm leading-relaxed text-ink-mid">{usedComparables ? tf("methodology_with_sales") : tf("methodology_without_sales")}</p>
      {basis && (
        <p className="max-w-[600px] text-sm leading-relaxed text-ink-mid">
          {basis.quartier ? <TexteEntier texte={tf("basis_quartier", { quartier: basis.quartier })} /> : tf("basis_commune", { commune: basis.commune })}
          {basis.attached && ` ${tf("basis_attached", { locality: basis.locality, commune: basis.commune })}`}
        </p>
      )}
    </div>
  );
}

// ---- Icones au trait -------------------------------------------------------------

function TypeIcon({ type }: { type: QType }) {
  const paths: Record<QType, React.ReactNode> = {
    appartement: (
      <>
        <rect x="7" y="4" width="20" height="26" rx="1.5" />
        <path d="M12 10h3M19 10h3M12 16h3M19 16h3M12 22h3M19 22h3M15 30v-4h4v4" />
      </>
    ),
    maison: (
      <>
        <path d="M5 15L17 5l12 10" />
        <path d="M8 13v16h18V13" />
        <path d="M14 29v-8h6v8" />
      </>
    ),
    terrain: (
      <>
        <path d="M4 26l8-6 7 4 11-8" />
        <path d="M4 30h26" />
        <path d="M24 7v6M21 10h6" />
      </>
    ),
  };
  return (
    <svg width="36" height="36" viewBox="0 0 34 34" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" strokeLinecap="round" aria-hidden="true">
      {paths[type]}
    </svg>
  );
}

function PencilIcon() {
  return (
    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="shrink-0 text-gold-text">
      <path d="M4 20h4L19 9l-4-4L4 16v4z" />
    </svg>
  );
}

function ArrowIcon({ back = false }: { back?: boolean }) {
  return (
    <svg width={back ? 16 : 18} height={back ? 16 : 18} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="shrink-0">
      {back ? <path d="M19 12H5M11 6l-6 6 6 6" /> : <path d="M5 12h14M13 6l6 6-6 6" />}
    </svg>
  );
}
