"use client";

// Questionnaire d'estimation (17 dec. 2026), une question par ecran.
// Reference de design : docs/estimation/maquette-questionnaire-validee-2026-12-17.html,
// aucun cadre empile, aucun texte coupe (les textes passent a la ligne).
//
// 27 dec. 2026 (ergonomie) : le choix du bien d'abord, quatre cartes sur une
// rangee, puis deux colonnes pendant les questions a partir de 1024 px (la
// question a gauche, reperes et reponses a droite). L'immeuble de rapport a sa
// page a part (/services/estimer/immeuble-de-rapport).
//
// 27 dec. 2026 (nuit) : AUCUN prix n'est affiche au visiteur. Le dernier ecran
// confirme la demande : prix officiels de la commune par e-mail tout de suite,
// avis de valeur de Julien Brebion sous 24 h (48 h le week-end). Cinq types de
// biens, listes a choix, langue de la reponse, deux accords facultatifs
// separes, champ piege contre les robots. Une demande envoyee n'est plus
// modifiable ici (un seul e-mail immediat) : « Faire une autre demande ».
//
// Garde : lieux du registre officiel (PlaceCombobox), validations des
// coordonnees (lib/validators/contact), captcha Turnstile (envoi permis s'il
// ne charge pas en 10 s), attribution, adresse par ecran (?etape=...),
// reponses hors coordonnees gardees dans sessionStorage. La logique pure est
// dans lib/estimation/estimate-questionnaire-logic.ts, testee sans navigateur.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { getAttribution } from "@/lib/pilotage/attribution-client";
import { formatDecimal, formatPrice, formatSurface } from "@/lib/format/numbers";
import { panneServeur, posterEstimation } from "@/lib/forms/envoi-estimation";
import { revealFirstError, revealStep, useStepReveal } from "@/lib/forms/step-scroll";
import { readTrackingSessionId, track, trackLead } from "@/lib/tracking/track";
import { mesurerEstimation } from "@/lib/tracking/estimation";
import { DisclaimerLegal } from "@/components/ui/DisclaimerLegal";
import { Turnstile, type TurnstileHandle } from "@/components/ui/Turnstile";
import { PlaceCombobox, type ComboboxPlace } from "@/components/forms/PlaceCombobox";
import { PhoneInput } from "@/components/ui/PhoneInput";
import { Link } from "@/i18n/navigation";
import { DEFAULT_COUNTRY } from "@/lib/countries";
import { validateFirstName, validateLastName, validateEmail, validatePhone } from "@/lib/validators/contact";
import { ArrowIcon, CheckLine, ChoiceList, LineInput, SuggestionEmail, Volet, chosen, flechesRadio } from "@/components/forms/estimation-champs";
import { TexteEntier } from "@/components/ui/NomPropre";
import { baremeDe, parcoursDe, prixHt, remplirTarifs, visiteProposee, type TarifsVisite } from "@/lib/estimation/tarifs-visite";
import {
  ATYPICALS,
  BASEMENTS,
  CONDITIONS_PROPOSEES,
  DELAIS_PROPOSES,
  ENERGIES,
  FLOORS,
  HONEYPOT,
  HOUSE_KINDS,
  INITIAL_STATE,
  OUI_NON_NSP,
  OUTDOORS,
  PARKINGS,
  REPLY_LANGS,
  TYPES_QUESTIONNAIRE,
  WORK_GROUPS,
  adresseValide,
  buildPayload,
  isFlat,
  isHouse,
  num,
  numAres,
  picked,
  pickedWorks,
  restoreState,
  stepForRefusal,
  stepReady,
  stepsFor,
  tarifDeEtat,
  togglePick,
  workIssue,
  worksLevelOf,
  type QState,
  type QType,
  type StepId,
  type WorkCategory,
} from "@/lib/estimation/estimate-questionnaire-logic";

/** Lieu propose au questionnaire (cf. lib/estimation/coverage.ts). */
export type EstimatePlace = ComboboxPlace;

interface PlaceSuggestion {
  name: string;
  commune: string;
}

/** « Comment ça se passe » : textes prets a afficher. */
export interface Explications {
  titre: string;
  /** Titre du volet repliable, sous 1024 px. */
  question: string;
  etapes: { label: string; texte: string }[];
  /** Quatre lignes courtes, a cote des questions. */
  bref: string[];
  fin: string;
}

const PAGE_IMMEUBLE = "/services/estimer/immeuble-de-rapport";

/** Reponse de /api/estimate : jamais un prix. */
interface Sent {
  /** Le serveur n'a pas pu verifier le tarif accepte, ou aucun montant n'etait lisible : Julien le confirme. */
  tarifAConfirmer: boolean;
  delaiHeures: 24 | 48;
}

type Blocked = { kind: "country" | "commune"; suggestions: PlaceSuggestion[] };

/** `serveur` : demande non confirmee par le serveur, texte a afficher. */
type Erreur = "general" | "captcha" | "limit" | { serveur: string };

const CURRENT_YEAR = new Date().getFullYear();
const STORAGE_KEY = "mapa-estimation-questionnaire";
// Coordonnees, adresse, prix d'achat, loyers et accords : jamais gardes dans le navigateur.
const NOT_STORED: (keyof QState)[] = ["firstName", "lastName", "email", "phone", "message", "rgpdConsent", "adresse", "optSixMois", "optBarometre", "relanceAccord", "prixAchat", "anneeAchat", "rents", "tarifAccepte", "piege"];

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

/** Ecran autorise : dans le parcours, sans sauter une question sans reponse ; confirmation seulement apres l'envoi. */
function resolveStep(wanted: string | null, s: QState, sent: boolean, tarifs: TarifsVisite | null): StepId {
  if (sent) return "resultat";
  const path = stepsFor(s.type, s.delaiVente);
  const firstMissing = path.findIndex((id) => id !== "resultat" && !stepReady(id, s, CURRENT_YEAR, tarifs));
  const last = path.length - 2;
  const limit = firstMissing === -1 ? last : Math.min(firstMissing, last);
  const i = path.indexOf(wanted as StepId);
  if (i === -1) return path[0];
  return path[Math.min(i, limit)];
}

/**
 * `tarifs` : reglages du jour, lus par le serveur, toujours ecrits hors taxes
 * avec le taux de TVA (prixHt). null : illisibles, « tarif communique sur demande ».
 * `mention` : phrase du bas, avec le delai de l'avis (messages/estimation, quatre langues).
 * `explications` : « Comment ça se passe », ecrit par le serveur (tarif du jour compris).
 */
export function EstimateQuestionnaire({ places = [], tarifs: tarifsServeur = null, mention, explications }: { places?: EstimatePlace[]; tarifs?: TarifsVisite | null; mention: string; explications: Explications }) {
  const t = useTranslations("estimate_questionnaire");
  const tf = useTranslations("estimate_form");
  const tRgpd = useTranslations("rgpd");
  const locale = useLocale();

  const [s, setS] = useState<QState>(INITIAL_STATE);
  const [stepId, setStepId] = useState<StepId>("type");
  const [maxIdx, setMaxIdx] = useState(0);
  const [hydrated, setHydrated] = useState(false);
  const [sent, setSent] = useState<Sent | null>(null);
  const [blocked, setBlocked] = useState<Blocked | null>(null);
  const [error, setError] = useState<Erreur | null>(null);
  const [pending, setPending] = useState(false);
  const [showErrors, setShowErrors] = useState(false);
  const [touched, setTouched] = useState({ first: false, last: false, email: false, phone: false, adresse: false });
  const [consentTried, setConsentTried] = useState(false);
  const [tarifs, setTarifs] = useState<TarifsVisite | null>(tarifsServeur);
  /** Tarif change entre l'affichage et l'envoi : le client revoit l'ecran du tarif. */
  const [tarifChange, setTarifChange] = useState(false);
  const [placeFieldKey, setPlaceFieldKey] = useState(0);
  const sessionIdRef = useRef("");

  const set = <K extends keyof QState>(key: K, value: QState[K]) => setS((d) => ({ ...d, [key]: value }));

  // Captcha : jeton exige par /api/estimate si configure ; script
  // indisponible : envoi permis, le serveur tranche.
  const turnstileRef = useRef<TurnstileHandle>(null);
  const [captchaToken, setCaptchaToken] = useState<string | null>(null);
  const [captchaFailed, setCaptchaFailed] = useState(false);
  const turnstileEnabled = Boolean(process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY);
  const captchaReady = !turnstileEnabled || Boolean(captchaToken) || captchaFailed;

  const path = useMemo(() => stepsFor(s.type, s.delaiVente), [s.type, s.delaiVente]);
  const idx = Math.max(0, path.indexOf(stepId));
  const total = path.length - 1;
  /** Sur la question du type, le choix peut encore changer : aucun total. */
  const totalConnu = s.type !== "" && stepId !== "type";

  const stepRef = useRef<HTMLDivElement>(null);
  useStepReveal(stepId, stepRef);
  const showFirstError = () => {
    if (!revealFirstError(stepRef.current)) revealStep(stepRef.current);
  };

  const placesByName = useMemo(() => new Map(places.map((p) => [p.name, p])), [places]);
  const selectedPlace = placesByName.get(s.locality) ?? null;

  // Refs lues par l'ecouteur du bouton retour du navigateur.
  const stateRef = useRef(s);
  const sentRef = useRef(sent);
  const tarifsRef = useRef(tarifs);
  useEffect(() => {
    stateRef.current = s;
    sentRef.current = sent;
    tarifsRef.current = tarifs;
  }, [s, sent, tarifs]);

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
    // Immeuble de rapport (27 dec. 2026) : une page a part. Un ancien lien vers
    // ses questions y mene, sans perdre la source de la visite ; une ancienne
    // reponse gardee dans l'onglet redevient « pas repondu ».
    const adresse = new URLSearchParams(window.location.search);
    const voulu = adresse.get("etape");
    if (voulu === "immeuble" || voulu === "loyers" || (restored.type === "immeuble" && voulu && voulu !== "type")) {
      adresse.delete("etape");
      try {
        window.sessionStorage.removeItem(STORAGE_KEY);
      } catch {
        // Stockage indisponible : rien a effacer.
      }
      const reste = adresse.toString();
      window.location.replace(`/${locale}${PAGE_IMMEUBLE}${reste ? `?${reste}` : ""}`);
      return;
    }
    if (restored.type === "immeuble") {
      restored = INITIAL_STATE;
      max = 0;
    }
    // Identifiant de session : celui du suivi avec l'accord statistiques
    // seulement, sinon un identifiant propre a l'onglet (aucun cookie lu).
    sessionIdRef.current = readTrackingSessionId() ?? (sid || newId());
    const target = resolveStep(voulu, restored, false, tarifsRef.current);
    // Stockage et adresse lisibles apres le premier rendu seulement (rendu serveur identique).
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setS(restored);
    setMaxIdx(max);
    setStepId(target);
    writeUrl(target, "replace");
    setHydrated(true);
  }, [locale]);

  // Retour et avance du navigateur : l'ecran suit l'adresse.
  useEffect(() => {
    const onPop = () => {
      const wanted = new URLSearchParams(window.location.search).get("etape");
      const target = resolveStep(wanted, stateRef.current, Boolean(sentRef.current), tarifsRef.current);
      setStepId(target);
      setShowErrors(false);
      if (target !== wanted) writeUrl(target, "replace");
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  // Reponses gardees pour un rechargement (jamais les coordonnees) ; effacees apres l'envoi.
  useEffect(() => {
    if (!hydrated) return;
    try {
      if (sent) {
        window.sessionStorage.removeItem(STORAGE_KEY);
        return;
      }
      const kept: Record<string, unknown> = { ...s };
      for (const k of NOT_STORED) delete kept[k];
      window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify({ s: kept, max: maxIdx, sid: sessionIdRef.current }));
    } catch {
      // Stockage plein ou refuse : le questionnaire continue sans.
    }
  }, [s, maxIdx, hydrated, sent]);

  const go = useCallback((id: StepId) => {
    const p = stepsFor(stateRef.current.type, stateRef.current.delaiVente);
    setStepId(id);
    setShowErrors(false);
    setMaxIdx((m) => Math.max(m, p.indexOf(id)));
    writeUrl(id, "push");
  }, []);

  /** Retour a une question deja repondue (pastille, refus). */
  const editStep = (id: StepId) => {
    setBlocked(null);
    setError(null);
    go(id);
  };

  // ---- Coordonnees ---------------------------------------------------------
  const firstRes = validateFirstName(s.firstName);
  const lastRes = validateLastName(s.lastName);
  const emailRes = validateEmail(s.email);
  // Telephone facultatif : vide, ou valide. L'indicatif seul compte comme vide.
  const phoneEmpty = s.phone.replace(/^\+\d+/, "").replace(/\D/g, "") === "";
  const phoneRes = phoneEmpty ? { valid: true, error: undefined } : validatePhone(s.phone, s.phoneCountry || DEFAULT_COUNTRY);
  const adresseOk = adresseValide(s.adresse, s.type === "terrain");
  const contactValid = adresseOk && firstRes.valid && lastRes.valid && emailRes.valid && phoneRes.valid;
  const contactReady = contactValid && s.rgpdConsent && captchaReady;

  const submit = async (override?: PlaceSuggestion) => {
    if (!contactReady || pending) return;
    // Une reponse changee en revenant en arriere peut changer le tarif : il se relit avant l'envoi.
    if (!stepReady("vente", s, CURRENT_YEAR) || !stepReady("visite", s, CURRENT_YEAR, tarifs)) return go(s.delaiVente ? "visite" : "vente");
    const state: QState = {
      ...s,
      ...(override ? { locality: override.name, commune: override.commune, quartier: placesByName.get(override.name)?.quartier ?? "" } : {}),
      ...(phoneEmpty ? { phone: "" } : {}),
    };
    setPending(true);
    setError(null);
    setBlocked(null);
    try {
      // La source reste dans l'adresse d'un bout a l'autre du questionnaire (writeUrl la garde).
      const origine = new URLSearchParams(window.location.search).get("utm_campaign") ?? "";
      const body = buildPayload(state, { attribution: getAttribution(), sessionId: sessionIdRef.current, locale, captchaToken, origine });
      const res = await posterEstimation(body, () => {
        // Jeton a usage unique : un nouveau pour un nouvel essai.
        turnstileRef.current?.reset();
        setCaptchaToken(null);
      });
      const panne = await panneServeur(res);
      if (!res || panne) return setError({ serveur: panne?.message ?? t("server_error") });
      if (res.status === 403) return setError("captcha");
      if (res.status === 429) return setError("limit");
      if (res.status === 409) {
        const j = (await res.json().catch(() => ({}))) as { tarifs?: TarifsVisite };
        if (j.tarifs) setTarifs(j.tarifs);
        setS((d) => ({ ...d, tarifAccepte: null }));
        setTarifChange(true);
        return go("visite");
      }
      if (res.status === 422) {
        const j = (await res.json().catch(() => ({}))) as { reason?: string; suggestions?: PlaceSuggestion[] };
        return setBlocked({ kind: j.reason === "commune" ? "commune" : "country", suggestions: Array.isArray(j.suggestions) ? j.suggestions : [] });
      }
      if (!res.ok) throw new Error();
      // « Envoye » seulement si la route le dit.
      const json = (await res.json().catch(() => null)) as { ok?: boolean; delaiHeures?: number; tarifAConfirmer?: boolean } | null;
      if (json?.ok !== true) return setError({ serveur: t("server_error") });
      if (override) setS(state);
      setSent({ delaiHeures: json.delaiHeures === 48 ? 48 : 24, tarifAConfirmer: json.tarifAConfirmer === true });
      go("resultat");
      // Langue de la page lue dans l'adresse (trackLead).
      trackLead("estimation");
      track("estimation_compute", {
        country: "LU",
        type: state.type,
        commune: state.commune || undefined,
        quartier: state.quartier || undefined,
        living_surface: num(state.livingSurface) || undefined,
        has_contact: true,
      });
    } catch {
      setError("general");
    } finally {
      setPending(false);
    }
  };

  // Mesure des etapes (25 dec. 2026) : nom de l'ecran seulement, apres accord
  // aux statistiques ; jamais une reponse ni une coordonnee.
  useEffect(() => {
    if (hydrated) mesurerEstimation(stepId);
  }, [hydrated, stepId]);

  const ready = stepId === "coordonnees" ? contactReady : stepReady(stepId, s, CURRENT_YEAR, tarifs);

  const onContinue = () => {
    if (stepId === "coordonnees") {
      if (!contactReady) {
        setTouched({ first: true, last: true, email: true, phone: true, adresse: true });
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
    go(path[Math.min(idx + 1, path.length - 2)]);
  };

  const onPrevious = () => {
    if (idx > 0) go(path[idx - 1]);
  };

  const restart = () => {
    setS(INITIAL_STATE);
    setSent(null);
    setBlocked(null);
    setError(null);
    setMaxIdx(0);
    setTouched({ first: false, last: false, email: false, phone: false, adresse: false });
    setConsentTried(false);
    setTarifChange(false);
    setPlaceFieldKey((k) => k + 1);
    stateRef.current = INITIAL_STATE;
    sentRef.current = null;
    go("type");
  };

  // ---- Visite : gratuite pour une vente, payante sinon -------------------------
  const convenance = parcoursDe(s.delaiVente) === "convenance";
  const tarif = convenance ? tarifDeEtat(s, tarifs) : null;
  const montant = tarif ? prixHt(tarif, locale) : null;
  /** Texte de la case, envoye tel quel avec l'accord : le serveur garde ce que le client a lu. */
  const accord = montant ? t("tariff_accept", { tarif: montant }) : "";
  const surDevis = !baremeDe(s.type, num(s.livingSurface));
  /** Derniere ligne de la confirmation : ce qui se passe vraiment pour cette demande. */
  const cas = !convenance ? "free" : surDevis ? "quote" : !montant ? "confirm" : "paid";
  const suite = !visiteProposee(s.delaiVente, s.type) ? t("done_value") : t(cas === "paid" && s.visite === "oui" && sent?.tarifAConfirmer ? "done_check_yes" : `done_${cas}_${s.visite === "oui" ? "yes" : "no"}`, { tarif: montant ?? "" });

  // ---- Reponses deja donnees ------------------------------------------------
  const sq = (v: string) => formatSurface(num(v) || 0, locale);
  const ares = () => t("v_ares", { value: formatDecimal(numAres(s.landAres) || 0, locale, { maxDecimals: 2 }) });
  const valueOf = (id: StepId): { label: string; value: string } => {
    const L = (k: string) => t(k);
    switch (id) {
      case "type":
        return { label: L("r_type"), value: s.type ? t(`type_${s.type}`) : "" };
      case "lieu":
        return { label: L("r_place"), value: selectedPlace ? placeLabelOf(selectedPlace) : "" };
      case "surface": {
        if (!s.livingSurface) return { label: L("r_surface"), value: "" };
        const parts = [s.type === "commerce" ? sq(s.livingSurface) : t("v_living", { value: sq(s.livingSurface) })];
        if (s.surfaceTotal) parts.push(t("v_total", { value: sq(s.surfaceTotal) }));
        return { label: L("r_surface"), value: parts.join(", ") };
      }
      case "maison":
        return { label: L("r_house"), value: s.houseKind ? `${t(`house_${s.houseKind}`)}, ${t("v_levels", { count: num(s.levels) || 0 })}` : "" };
      case "terrain":
        return { label: L("r_land"), value: s.landAres ? ares() : "" };
      case "soussol":
        return {
          label: L("r_basement"),
          value: s.basementKind ? (s.basementKind === "amenage" ? t("v_basement", { value: sq(s.basement) }) : t(`basement_${s.basementKind}`)) : "",
        };
      case "parcelle":
        return {
          label: L("r_plot"),
          value: s.constructible && s.viabilise && s.pap ? [`${L("f_constructible")} : ${t(`ynn_${s.constructible}`)}`, `${L("f_viabilise")} : ${t(`ynn_${s.viabilise}`)}`, `${L("f_pap")} : ${t(`ynn_${s.pap}`)}`].join(", ") : "",
        };
      case "immeuble":
        return {
          label: L("r_building"),
          value: s.surfaceTotal ? [t("v_units", { count: num(s.units) || 0 }), t("v_shops", { count: num(s.shops) || 0 }), t("v_total", { value: sq(s.surfaceTotal) })].join(", ") : "",
        };
      case "loyers":
        return {
          label: L("r_rents"),
          value: s.occupancy ? [...(num(s.rents) > 0 ? [t("v_rents", { value: formatPrice(num(s.rents), locale) })] : []), t("v_occupancy", { value: num(s.occupancy) || 0 })].join(", ") : "",
        };
      case "etage": {
        if (!s.floorType) return { label: L("r_floor"), value: "" };
        const parts = [t(`floor_${s.floorType}`)];
        if (num(s.totalFloors) > 0) parts.push(t("v_total_floors", { count: num(s.totalFloors) }));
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
        return { label: L("r_energy"), value: !s.energy ? "" : s.energy === "unknown" ? t("v_energy_unknown") : t("v_energy", { c: s.energy }) };
      case "exterieurs": {
        if (!s.outdoorPick) return { label: L("r_outdoor"), value: "" };
        const parts: string[] = [];
        if (picked(s.outdoorPick, "balcon")) parts.push(t("v_balcony", { value: sq(s.balcony) }));
        if (picked(s.outdoorPick, "terrasse")) parts.push(t("v_terrace", { value: sq(s.terrace) }));
        if (picked(s.outdoorPick, "jardin")) parts.push(t("v_garden", { value: sq(s.garden) }));
        return { label: L("r_outdoor"), value: parts.length ? capitalize(parts.join(", ")) : t("v_no_outdoor") };
      }
      case "parkings": {
        if (!s.parkingPick) return { label: L("r_parking"), value: "" };
        const parts: string[] = [];
        if (picked(s.parkingPick, "interieur")) parts.push(t("v_parking_in", { count: num(s.parkingIn) || 0 }));
        if (picked(s.parkingPick, "garage")) parts.push(t("v_garages", { count: num(s.garages) || 0 }));
        if (picked(s.parkingPick, "exterieur")) parts.push(t("v_parking_out", { count: num(s.parkingOut) || 0 }));
        if (!parts.length) parts.push(t("v_no_parking"));
        parts.push(num(s.cave) > 0 ? t("v_cave", { value: sq(s.cave) }) : t("v_no_cave"));
        return { label: L("r_parking"), value: parts.join(", ") };
      }
      case "achat": {
        const parts: string[] = [];
        if (num(s.prixAchat) > 0) parts.push(formatPrice(num(s.prixAchat), locale));
        if (s.anneeAchat) parts.push(s.anneeAchat);
        return { label: L("r_purchase"), value: parts.length ? parts.join(", ") : t("v_purchase_none") };
      }
      case "vente":
        return { label: L("r_sale"), value: s.delaiVente ? t(`sale_${s.delaiVente}`) : "" };
      case "visite":
        return { label: L("r_visit"), value: !s.visite ? "" : s.visite === "non" ? t("v_visit_none") : t(convenance ? "v_visit_paid" : "v_visit_free") };
      case "coordonnees":
      case "resultat":
        return { label: "", value: "" };
    }
  };

  const isResult = stepId === "resultat" && sent !== null;
  const answered = path
    .map((id, j) => ({ id, j }))
    .filter(({ id, j }) => id !== "resultat" && id !== "coordonnees" && j !== idx && (j < idx || (j <= maxIdx && stepReady(id, s, CURRENT_YEAR, tarifs))));
  const reponses = answered.map(({ id }) => ({ id, ...valueOf(id) }));
  /** Questions apres le choix du bien : reperes et reponses a droite sur grand ecran. */
  const deuxColonnes = stepId !== "type" && !isResult;
  const progress = Math.round((Math.min(idx, total) / Math.max(1, total)) * 100);
  const pad = (n: number) => String(n).padStart(2, "0");
  const triplet = (key: "constructible" | "viabilise" | "pap", label: string) => (
    <ChipRow label={label} options={OUI_NON_NSP.map((k) => ({ key: k, label: t(`ynn_${k}`) }))} isOn={(k) => s[key] === k} onPick={(k) => set(key, k as QState[typeof key])} />
  );

  // ---- Rendu -----------------------------------------------------------------
  return (
    <div className="flex w-full min-w-0 flex-col items-center gap-12 text-ink lg:gap-16" data-estimation-ecran={stepId}>
      <div className={`w-full min-w-0 ${deuxColonnes ? "lg:grid lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)] lg:gap-16 xl:gap-20" : ""}`}>
        {/* Finitions (27 dec. 2026) : a cote des reperes, la question est calee a gauche ;
            sur une seule colonne (telephone, choix du bien, confirmation) elle reste centree. */}
        <div className={`flex w-full min-w-0 flex-col items-center gap-8 ${stepId === "type" ? "" : "mx-auto max-w-[760px]"} ${deuxColonnes ? "lg:mx-0" : ""}`}>
      {stepId !== "type" && (
      <header className={`flex w-full flex-col items-center gap-3 ${deuxColonnes ? "lg:items-start" : ""}`}>
        <div
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={progress}
          aria-label={t("progress_aria", { percent: progress })}
          className="h-0.5 w-full bg-ink/10"
        >
          <div className="h-0.5 bg-gold-text transition-[width] duration-300 motion-reduce:transition-none" style={{ width: `${progress}%` }} />
        </div>
        <span className={`t-eyebrow text-center ${deuxColonnes ? "lg:text-left" : ""}`}>{isResult ? t("progress_done") : t("progress_free")}</span>
        {deuxColonnes && reponses.length > 0 && (
          <Volet key={stepId} titre={t("answers_count", { n: reponses.length })} className="lg:hidden">
            <VosReponses reponses={reponses} onEdit={editStep} t={t} />
          </Volet>
        )}
      </header>
      )}

      <section ref={stepRef} className={`flex w-full min-w-0 scroll-mt-28 flex-col items-stretch ${stepId === "type" ? "gap-7" : "gap-9"}`}>
        {isResult && sent ? (
          <Confirmation delai={sent.delaiHeures} suite={suite} onRestart={restart} t={t} />
        ) : stepId === "type" ? null : (
          <div className="flex flex-col items-center gap-3.5 text-center lg:items-start lg:text-left" data-question-tete>
            {/* Le total depend du type de bien : avant ce choix, seulement la barre de progression. */}
            {totalConnu && <span className="t-eyebrow text-gold-text" data-question-count>{t("question_count", { n: pad(idx + 1), total: pad(total) })}</span>}
            <h2 className="t-h2 break-words">{t(stepId === "visite" && convenance ? "q_visit_title_paid" : TITLES[stepId])}</h2>
            {subOf(stepId, s, t) && <p className="max-w-[560px] text-[17px] leading-relaxed text-ink-mid">{subOf(stepId, s, t)}</p>}
          </div>
        )}

        {stepId === "type" && (
          <>
            <div role="radiogroup" aria-label={t("q_type_title")} onKeyDown={flechesRadio} className="grid w-full grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4 lg:gap-5">
              {TYPES_QUESTIONNAIRE.map((p) => (
                <ChoiceTile
                  key={p}
                  active={s.type === p}
                  onClick={() => {
                    if (stepsFor(p).join() !== stepsFor(s.type).join()) setMaxIdx(0);
                    set("type", p);
                  }}
                  label={t(`type_${p}`)}
                  icon={<TypeIcon type={p} />}
                />
              ))}
            </div>
            <LigneImmeuble t={t} />
          </>
        )}

        {stepId === "lieu" && (
          <div className="mx-auto flex w-full max-w-[560px] flex-col items-stretch gap-3 text-center lg:mx-0 lg:text-left [&_label]:block [&_input]:min-h-14 [&_input]:text-center lg:[&_input]:text-left [&_input]:font-display [&_input]:text-[clamp(18px,5vw,34px)] [&_input]:font-semibold [&_input::placeholder]:font-sans [&_input::placeholder]:text-base [&_input::placeholder]:font-normal">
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
              <p className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-sm text-ink-mid lg:justify-start">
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
                  className="inline-flex min-h-11 items-center px-2 text-[15px] font-semibold text-ink underline underline-offset-4 hover:no-underline"
                >
                  {tf("place_change")}
                </button>
              </p>
            )}
          </div>
        )}

        {stepId === "surface" && (
          <NumberStack>
            <NumberField label={s.type === "commerce" ? t("f_surface_pro") : t("f_living")} unit="m²" value={s.livingSurface} placeholder="85" onChange={(v) => set("livingSurface", v)} min={10} max={400} big slider required t={t} />
            {s.type !== "commerce" && <NumberField label={t("f_total")} unit="m²" value={s.surfaceTotal} placeholder="" onChange={(v) => set("surfaceTotal", v)} min={0} max={2000} t={t} />}
          </NumberStack>
        )}

        {stepId === "maison" && (
          <>
            <ChoiceList label={t("q_house_title")} options={HOUSE_KINDS.map((k) => ({ key: k, label: t(`house_${k}`), sub: t(`house_${k}_sub`) }))} value={s.houseKind} onPick={(k) => set("houseKind", k as QState["houseKind"])} />
            <NumberStack>
              <NumberField label={t("f_levels")} value={s.levels} placeholder="2" onChange={(v) => set("levels", v)} min={1} max={10} maxLength={2} t={t} />
            </NumberStack>
          </>
        )}

        {stepId === "terrain" && (
          <NumberStack>
            <NumberField label={t("f_land")} unit={t("unit_ares")} value={s.landAres} placeholder="5" onChange={(v) => set("landAres", v)} min={0} max={30} big decimal required maxLength={8} t={t} />
          </NumberStack>
        )}

        {stepId === "soussol" && (
          <>
            <ChoiceList label={t("q_basement_title")} options={BASEMENTS.map((k) => ({ key: k, label: t(`basement_${k}`), sub: "" }))} value={s.basementKind} onPick={(k) => set("basementKind", k as QState["basementKind"])} />
            {s.basementKind === "amenage" && (
              <NumberStack>
                <NumberField label={t("f_basement")} unit="m²" value={s.basement} placeholder="40" onChange={(v) => set("basement", v)} min={0} max={1000} required t={t} />
              </NumberStack>
            )}
          </>
        )}

        {stepId === "parcelle" && (
          <div className="flex flex-col gap-7">
            {triplet("constructible", t("f_constructible"))}
            {triplet("viabilise", t("f_viabilise"))}
            {triplet("pap", t("f_pap"))}
          </div>
        )}

        {stepId === "etage" && (
          <>
            <ChoiceList label={t("q_floor_title")} options={FLOORS.map((f) => ({ key: f, label: t(`floor_${f}`), sub: "" }))} value={s.floorType} onPick={(k) => set("floorType", k as QState["floorType"])} />
            <NumberStack>
              <NumberField label={t("f_total_floors")} value={s.totalFloors} placeholder="4" onChange={(v) => set("totalFloors", v)} min={1} max={40} maxLength={2} required t={t} />
            </NumberStack>
            <div className="flex flex-col items-center gap-4 lg:items-start">
              <YesNo label={t("f_lift")} value={s.lift} onChange={(v) => set("lift", v)} t={t} />
              <YesNo label={t("f_vefa")} value={s.vefa} onChange={(v) => set("vefa", v)} t={t} />
            </div>
          </>
        )}

        {stepId === "logement" && (
          <ChoiceList label={t("q_kind_title")} options={ATYPICALS.map((a) => ({ key: a, label: t(`kind_${a}`), sub: t(`kind_${a}_sub`) }))} value={s.atypicalType} onPick={(k) => set("atypicalType", k as QState["atypicalType"])} />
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
          <ChoiceList label={t("q_condition_title")} options={CONDITIONS_PROPOSEES.map((c) => ({ key: c, label: t(`condition_${c}`), sub: t(`condition_${c}_sub`) }))} value={s.condition} onPick={(k) => set("condition", k as QState["condition"])} />
        )}

        {stepId === "travaux" && (
          <>
            <ChoiceList
              label={t("q_works_title")}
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
                    <div key={c} className="flex w-full flex-col items-center gap-3 border-t border-line pt-4 lg:items-start">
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
              label={t("q_future_title")}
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
          <>
            <ChipRow
              multi
              label={t("which_outdoor")}
              options={["aucun", ...OUTDOORS.filter((o) => o !== "jardin" || isFlat(s.type))].map((k) => ({ key: k, label: t(`outdoor_${k}`) }))}
              isOn={(k) => picked(s.outdoorPick, k)}
              onPick={(k) => setS((d) => ({ ...d, outdoorPick: togglePick(d.outdoorPick, k) }))}
            />
            <NumberStack>
              {picked(s.outdoorPick, "balcon") && <NumberField label={t("f_balcony")} unit="m²" value={s.balcony} placeholder="8" onChange={(v) => set("balcony", v)} min={0} max={500} required t={t} />}
              {picked(s.outdoorPick, "terrasse") && <NumberField label={t("f_terrace")} unit="m²" value={s.terrace} placeholder="20" onChange={(v) => set("terrace", v)} min={0} max={2000} required t={t} />}
              {picked(s.outdoorPick, "jardin") && <NumberField label={t("f_garden")} unit="m²" value={s.garden} placeholder="50" onChange={(v) => set("garden", v)} min={0} max={5000} required t={t} />}
            </NumberStack>
          </>
        )}

        {stepId === "parkings" && (
          <>
            <ChipRow
              multi
              label={t("which_parking")}
              options={["aucun", ...PARKINGS].map((k) => ({ key: k, label: t(`parking_${k}`) }))}
              isOn={(k) => picked(s.parkingPick, k)}
              onPick={(k) => setS((d) => ({ ...d, parkingPick: togglePick(d.parkingPick, k) }))}
            />
            <NumberStack>
              {picked(s.parkingPick, "exterieur") && <NumberField label={t("f_parking_out")} value={s.parkingOut} placeholder="1" onChange={(v) => set("parkingOut", v)} min={1} max={20} maxLength={2} t={t} />}
              {picked(s.parkingPick, "interieur") && <NumberField label={t("f_parking_in")} value={s.parkingIn} placeholder="1" onChange={(v) => set("parkingIn", v)} min={1} max={20} maxLength={2} t={t} />}
              {picked(s.parkingPick, "garage") && <NumberField label={t("f_garages")} value={s.garages} placeholder="1" onChange={(v) => set("garages", v)} min={1} max={20} maxLength={2} t={t} />}
              <NumberField label={isHouse(s.type) ? t("f_cave_house") : t("f_cave_flat")} unit="m²" value={s.cave} placeholder="0" onChange={(v) => set("cave", v)} min={0} max={500} t={t} />
            </NumberStack>
          </>
        )}

        {stepId === "achat" && (
          <NumberStack>
            <NumberField label={t("f_purchase_price")} unit="€" value={s.prixAchat} placeholder="" onChange={(v) => set("prixAchat", v)} min={0} max={50_000_000} step={5000} maxLength={8} t={t} />
            <LineInput label={t("f_purchase_year")} value={s.anneeAchat} placeholder={String(CURRENT_YEAR - 10)} onChange={(v) => set("anneeAchat", v)} maxLength={4} invalid={showErrors && !ready} error={showErrors && !ready ? t("purchase_error", { max: CURRENT_YEAR }) : undefined} />
          </NumberStack>
        )}

        {stepId === "vente" && (
          <ChoiceList label={t("q_sale_title")} options={DELAIS_PROPOSES.map((d) => ({ key: d, label: t(`sale_${d}`), sub: d === "valeur_seule" ? t("sale_valeur_seule_sub") : parcoursDe(d) === "convenance" ? remplirTarifs(t("sale_mission_sub", { tarif: "{tarif}" }), tarifs, locale) : "" }))} value={s.delaiVente} onPick={(k) => set("delaiVente", k as QState["delaiVente"])} />
        )}

        {stepId === "visite" && (
          <>
            {tarifChange && (
              <p role="alert" className="text-center text-[15px] font-semibold text-gold-text lg:text-left">
                {t("tariff_changed")}
              </p>
            )}
            {convenance && (
              <div className="flex flex-col items-center gap-2 text-center lg:items-start lg:text-left" data-tarif-visite>
                <span className="t-eyebrow">{t("tariff_label")}</span>
                <p className="font-display text-[clamp(32px,9vw,52px)] font-extrabold leading-tight">{montant ?? t(surDevis ? "tariff_quote" : "tariff_on_request")}</p>
                <p className="max-w-[560px] text-[17px] leading-relaxed">{t(montant ? "tariff_invoice" : surDevis ? "tariff_quote_sub" : "tariff_on_request_sub")}</p>
              </div>
            )}
            <ChoiceList
              label={t(convenance ? "q_visit_title_paid" : "q_visit_title")}
              options={[
                { key: "oui", label: t(convenance ? "visit_paid_yes" : "visit_free_yes"), sub: "" },
                { key: "non", label: t("visit_no"), sub: t("visit_no_sub") },
              ]}
              value={s.visite}
              onPick={(k) => setS((d) => ({ ...d, visite: k as QState["visite"], tarifAccepte: null }))}
            />
            {tarif && s.visite === "oui" && (
              <div className="mx-auto w-full max-w-[560px] text-left lg:mx-0">
                <CheckLine checked={stepReady("visite", s, CURRENT_YEAR, tarifs)} onChange={(v) => set("tarifAccepte", v ? { ...tarif, texte: accord } : null)} required invalid={showErrors && !ready}>
                  {accord}
                </CheckLine>
              </div>
            )}
          </>
        )}

        {stepId !== "coordonnees" && showErrors && !ready && (
          <p role="alert" className="text-center text-[15px] font-semibold text-gold-text lg:text-left">
            {stepId === "visite" && s.visite === "oui" ? t("tariff_accept_error") : t("answer_missing")}
          </p>
        )}

        {stepId === "coordonnees" && (
          <div className="relative mx-auto flex w-full max-w-[560px] flex-col items-stretch gap-6 lg:mx-0">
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
              required
              invalid={touched.first && !firstRes.valid}
              error={touched.first && firstRes.error ? tf(`validation.${firstRes.error}`) : undefined}
            />
            <LineInput
              label={t("f_last_name")}
              value={s.lastName}
              placeholder={t("ph_last_name")}
              onChange={(v) => set("lastName", v)}
              onBlur={() => setTouched((x) => ({ ...x, last: true }))}
              autoComplete="family-name"
              text
              required
              invalid={touched.last && !lastRes.valid}
              error={touched.last && lastRes.error ? tf(`validation.${lastRes.error}`) : undefined}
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
              required
              invalid={touched.email && !emailRes.valid}
              error={touched.email && emailRes.error ? tf(`validation.${emailRes.error}`) : undefined}
            />
            {touched.email && <SuggestionEmail email={s.email} texte={tf("coverage_suggestions")} onPick={(v) => set("email", v)} />}
            <div data-field className="text-left">
              <PhoneInput
                label={t("f_phone_optional")}
                defaultValue={s.phone || null}
                pays={s.phone ? s.phoneCountry : null}
                onChange={(v) => set("phone", v)}
                onCountryChange={(iso) => set("phoneCountry", iso)}
                onBlur={() => setTouched((x) => ({ ...x, phone: true }))}
                error={touched.phone && phoneRes.error ? tf(`validation.${phoneRes.error}`) : undefined}
              />
            </div>
            <ChipRow
              label={t("f_reply_lang")}
              options={REPLY_LANGS.map((l) => ({ key: l, label: t(`reply_${l}`) }))}
              isOn={(k) => (s.replyLang || locale) === k}
              onPick={(k) => set("replyLang", k as QState["replyLang"])}
            />
            <label className="flex flex-col gap-1">
              <span className="t-eyebrow text-center lg:text-left">{t("f_message")}</span>
              <textarea
                value={s.message}
                onChange={(e) => set("message", e.target.value.slice(0, 5000))}
                placeholder={t("ph_message")}
                rows={2}
                className="min-h-16 w-full resize-y border-0 border-b border-ink/50 bg-transparent px-0 py-1.5 text-center text-[17px] text-ink placeholder:text-ink/70 focus:border-ink focus:outline-none lg:text-left"
              />
            </label>
            {/* Champ piege : invisible, ignore au clavier et par les lecteurs d'ecran. */}
            <div aria-hidden="true" className="absolute left-0 top-0 h-px w-px overflow-hidden opacity-0">
              <input type="text" name={HONEYPOT} tabIndex={-1} autoComplete="off" value={s.piege} onChange={(e) => set("piege", e.target.value.slice(0, 200))} />
            </div>
            <div className="flex flex-col gap-1 text-left">
              <CheckLine checked={s.rgpdConsent} onChange={(v) => set("rgpdConsent", v)} required invalid={consentTried && !s.rgpdConsent}>
                {tRgpd("consent_label")}{" "}
                <Link href="/legal/rgpd" target="_blank" className="text-gold-text underline hover:text-ink">
                  {tRgpd("policy_link")}
                </Link>
              </CheckLine>
              {consentTried && !s.rgpdConsent && <p className="pl-8 text-sm font-semibold text-gold-text">{t("consent_error")}</p>}
              <CheckLine checked={s.optSixMois} onChange={(v) => set("optSixMois", v)}>
                {t("opt_six_months")}
              </CheckLine>
              <CheckLine checked={s.optBarometre} onChange={(v) => set("optBarometre", v)}>
                {t("opt_barometer")}
              </CheckLine>
              <CheckLine checked={s.relanceAccord} onChange={(v) => set("relanceAccord", v)}>
                {t("opt_followup")}
              </CheckLine>
            </div>
            <div className="flex justify-center lg:justify-start">
              <Turnstile ref={turnstileRef} onToken={setCaptchaToken} onUnavailable={() => setCaptchaFailed(true)} />
            </div>
            {!captchaReady && contactValid && s.rgpdConsent && (
              <p role="status" className="text-center text-sm text-ink-mid lg:text-left">
                {t("captcha_wait")}
              </p>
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
            }}
            onBack={() => editStep(stepForRefusal(blocked ? blocked.kind : "error"))}
            t={t}
            tf={tf}
          />
        )}

        {!isResult && (
          <div className={`flex flex-col items-center gap-2.5 ${stepId === "type" ? "" : "pt-2 lg:items-start"}`} data-question-boutons>
            <button
              type="button"
              onClick={onContinue}
              disabled={pending}
              aria-disabled={!ready || undefined}
              className={`inline-flex min-h-[58px] max-w-full items-center justify-center gap-2.5 rounded-full px-8 py-3 text-center text-[17px] font-semibold transition-colors ${
                ready ? "bg-ink text-bg hover:opacity-90" : "bg-ink/10 text-ink"
              }`}
            >
              <span>{pending ? t("sending") : stepId === "coordonnees" ? t("send_request") : t("continue")}</span>
              <ArrowIcon />
            </button>
            {idx > 0 && (
              <button type="button" onClick={onPrevious} className="inline-flex min-h-11 items-center gap-2 px-3 text-[15px] font-semibold text-ink hover:text-gold-text lg:px-0">
                <ArrowIcon back />
                <span>{t("previous")}</span>
              </button>
            )}
          </div>
        )}
      </section>
        </div>

        {/* Repere de droite, a partir de 1024 px : collant, defile seul si la liste est longue. */}
        {deuxColonnes && (
          <aside className="hidden min-w-0 lg:block" data-colonne-reperes>
            <div className="sticky top-36 flex max-h-[calc(100dvh-10rem)] flex-col gap-9 overflow-y-auto pb-4">
              <section>
                <h2 className="mb-3 font-display text-2xl font-semibold leading-tight">{explications.titre}</h2>
                <ul className="flex flex-col gap-2 text-[15px] leading-snug text-ink-mid">
                  {explications.bref.map((x) => (
                    <li key={x}>{x}</li>
                  ))}
                </ul>
              </section>
              {reponses.length > 0 && (
                <section>
                  <h2 className="mb-3 font-display text-2xl font-semibold leading-tight">{t("answers_title")}</h2>
                  <VosReponses reponses={reponses} onEdit={editStep} t={t} />
                </section>
              )}
            </div>
          </aside>
        )}
      </div>

      {stepId === "type" && <CommentCaSePasse e={explications} />}

      {/* POL2-6 : mention legale obligatoire du formulaire d'estimation. */}
      <DisclaimerLegal className="text-center" texte={mention} />
    </div>
  );
}

type T = ReturnType<typeof useTranslations>;

function capitalize(x: string): string {
  return x ? x.charAt(0).toUpperCase() + x.slice(1) : x;
}

function placeLabelOf(p: ComboboxPlace): string {
  if (p.name.includes("(") || p.name === p.commune) return p.name;
  return `${p.name} (${p.commune})`;
}

const TITLES: Record<StepId, string> = {
  type: "q_type_title",
  lieu: "q_place_title",
  surface: "q_surface_title",
  maison: "q_house_title",
  terrain: "q_land_title",
  soussol: "q_basement_title",
  parcelle: "q_plot_title",
  immeuble: "q_building_title",
  loyers: "q_rents_title",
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
  visite: "q_visit_title",
  coordonnees: "q_contact_title",
  resultat: "done_title",
};

const SUBS: Partial<Record<StepId, string>> = {
  lieu: "q_place_sub",
  surface: "q_surface_sub",
  terrain: "q_land_sub",
  annee: "q_year_sub",
  travaux: "q_works_sub",
  aprevoir: "q_future_sub",
  energie: "q_energy_sub",
  exterieurs: "q_outdoor_sub",
  achat: "q_purchase_sub",
  coordonnees: "q_contact_sub",
};

function subOf(id: StepId, s: QState, t: T): string {
  if (id === "visite") return t(parcoursDe(s.delaiVente) === "convenance" ? "q_visit_sub_paid" : "q_visit_sub");
  const k = SUBS[id];
  return !k || (id === "surface" && s.type === "commerce") ? "" : t(k);
}

// ---- Elements d'ecran ----------------------------------------------------------

/** Demande recue : coche qui se remplit, suite en trois points, aucun prix du bien. `suite` : la visite, selon le parcours. */
function Confirmation({ delai, suite, onRestart, t }: { delai: 24 | 48; suite: string; onRestart: () => void; t: T }) {
  return (
    <div role="status" className="est-apparait flex flex-col items-center gap-7 text-center" data-estimation-confirmation>
      <svg viewBox="0 0 64 64" className="est-coche size-20 text-ink" fill="none" aria-hidden="true">
        <circle cx="32" cy="32" r="30" fill="currentColor" />
        <path d="M20 33l8.5 8.5L45 24" pathLength={1} stroke="var(--bg)" strokeWidth="4.5" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      <h2 className="t-h2 break-words">{t("done_title")}</h2>
      <ol className="flex w-full max-w-[600px] flex-col gap-5 text-left">
        {[t("done_1"), t("done_2", { heures: delai }), suite].map((texte, i) => (
          <li key={i} className="grid grid-cols-[36px_minmax(0,1fr)] items-start gap-3 text-[17px] leading-relaxed">
            <span className="font-display text-3xl font-bold leading-none text-gold-text">{i + 1}</span>
            <span>{texte}</span>
          </li>
        ))}
      </ol>
      <p className="max-w-[600px] text-[15px] leading-relaxed text-ink-mid">{t("done_spam")}</p>
      <button type="button" onClick={onRestart} className="inline-flex min-h-[52px] max-w-full items-center justify-center rounded-full bg-ink px-7 py-3 text-center text-[16px] font-semibold text-bg hover:opacity-90">
        {t("done_again")}
      </button>
    </div>
  );
}

/** Rangee de choix courts ; `multi` : plusieurs reponses possibles. */
function ChipRow({ label, options, isOn, onPick, multi = false }: { label: string; options: { key: string; label: string }[]; isOn: (k: string) => boolean; onPick: (k: string) => void; multi?: boolean }) {
  return (
    <div role={multi ? "group" : "radiogroup"} aria-label={label} onKeyDown={multi ? undefined : flechesRadio} className="flex flex-col items-center gap-2.5 text-center lg:items-start lg:text-left">
      <span className="text-base font-medium">{label}</span>
      <div className="flex flex-wrap justify-center gap-2 lg:justify-start">
        {options.map((o) => (
          <button
            key={o.key}
            type="button"
            role={multi ? "checkbox" : "radio"}
            aria-checked={isOn(o.key)}
            onClick={() => onPick(o.key)}
            className={`inline-flex min-h-11 max-w-full items-center rounded-full px-5 py-2 text-center text-[15px] font-semibold leading-snug transition-colors ${chosen(isOn(o.key))}`}
          >
            {o.label}
          </button>
        ))}
      </div>
    </div>
  );
}

/**
 * Carte du choix du bien : icone et libelle centres. Choisie : creme sur
 * sapin, figes dans les deux modes, avec un anneau cuivre qui la detache du
 * fond sapin du mode sombre.
 */
function ChoiceTile({ active, onClick, label, icon }: { active: boolean; onClick: () => void; label: string; icon: React.ReactNode }) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={active}
      onClick={onClick}
      className={`flex min-h-[148px] w-full min-w-0 flex-col items-center justify-center gap-4 rounded-[18px] px-3 py-6 text-center transition-colors sm:min-h-[184px] lg:min-h-[220px] lg:gap-5 lg:px-6 ${
        active ? "bg-[var(--bg-contrast)] text-[var(--text-contrast)] ring-2 ring-gold" : "bg-ink/[0.06] text-ink hover:bg-ink/10"
      }`}
    >
      {icon}
      <span className="max-w-full font-display text-[clamp(19px,5.2vw,28px)] font-semibold leading-tight hyphens-auto break-words">{label}</span>
    </button>
  );
}

/** Immeuble de rapport : une rangee a part, sans filet, sur le meme fond que les quatre cartes (31 dec. 2026). */
function LigneImmeuble({ t }: { t: T }) {
  return (
    <Link href={PAGE_IMMEUBLE} data-ligne-immeuble className="group flex w-full min-w-0 items-center gap-4 rounded-[18px] bg-ink/[0.06] px-4 py-5 text-left text-ink transition-colors hover:bg-ink/10 sm:gap-6 sm:px-6">
      <TypeIcon type="immeuble" taille={40} />
      <span className="flex min-w-0 flex-1 flex-col gap-1">
        <span className="font-display text-[22px] font-semibold leading-tight">{t("type_immeuble")}</span>
        <span className="text-[15px] leading-snug text-ink-mid">{t("building_sub")}</span>
      </span>
      <ArrowIcon />
    </Link>
  );
}

/** « Comment ça se passe » : quatre etapes sur une rangee, repliees sous 1024 px. */
function CommentCaSePasse({ e }: { e: Explications }) {
  const etapes = (
    <ol className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4 lg:gap-10">
      {e.etapes.map((x, i) => (
        <li key={x.label} className="flex min-w-0 flex-col gap-2">
          <span aria-hidden="true" className="font-display text-3xl font-bold leading-none text-gold-text">
            {i + 1}
          </span>
          <strong className="text-[17px] font-semibold leading-snug">{x.label}</strong>
          <span className="text-[15px] leading-relaxed text-ink-mid">{x.texte}</span>
        </li>
      ))}
    </ol>
  );
  return (
    <section className="w-full min-w-0 text-ink" data-estimation-transparence>
      <Volet titre={e.question} className="lg:hidden">
        {etapes}
      </Volet>
      <div className="hidden lg:block">
        <h2 className="t-h2 mb-8 text-center">{e.titre}</h2>
        {etapes}
      </div>
      <p className="mt-4 text-center text-[17px] font-semibold leading-snug lg:mt-10">{e.fin}</p>
    </section>
  );
}

/** Reponses deja donnees, chacune avec son crayon. */
function VosReponses({ reponses, onEdit, t }: { reponses: { id: StepId; label: string; value: string }[]; onEdit: (id: StepId) => void; t: T }) {
  return (
    <ul className="flex w-full min-w-0 flex-col gap-1.5" data-vos-reponses>
      {reponses.map((r) => (
        <li key={r.id} className="flex min-w-0 items-center gap-3">
          <span className="flex min-w-0 flex-1 flex-col">
            <span className="text-[13px] leading-snug text-ink-mid">{r.label}</span>
            {r.value && <span className="text-[15px] font-medium leading-snug break-words">{r.value}</span>}
          </span>
          <button type="button" onClick={() => onEdit(r.id)} aria-label={t("edit_aria", { label: r.label })} className="flex size-11 shrink-0 items-center justify-center rounded-full transition-colors hover:bg-ink/10">
            <PencilIcon />
          </button>
        </li>
      ))}
    </ul>
  );
}

function PillButton({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={`mx-auto inline-flex lg:mx-0 lg:self-start min-h-11 max-w-full items-center justify-center rounded-full px-5 py-2 text-center text-[15px] leading-snug transition-colors ${chosen(active)}`}
    >
      {children}
    </button>
  );
}

function YesNo({ label, value, onChange, t }: { label: string; value: boolean | null; onChange: (v: boolean) => void; t: T }) {
  return (
    <div role="radiogroup" aria-label={label} onKeyDown={flechesRadio} className="flex flex-col items-center gap-2 lg:items-start">
      <span className="text-center text-base font-medium lg:text-left">{label}</span>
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
  return <div className="mx-auto flex w-full max-w-[420px] flex-col gap-9 lg:mx-0">{children}</div>;
}

/** Grand chiffre a taper, boutons moins et plus, curseur en option. */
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
  decimal = false,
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
  /** Virgule permise (ares). */
  decimal?: boolean;
  required?: boolean;
  step?: number;
  maxLength?: number;
  t: T;
}) {
  const n = decimal ? numAres(value) : num(value);
  const cur = Number.isFinite(n) ? n : 0;
  const clean = (v: string) => (decimal ? v.replace(/\./g, ",").replace(/[^0-9,]/g, "").replace(/(,.*),/g, "$1") : v.replace(/[^0-9]/g, "")).slice(0, maxLength);
  const put = (x: number) => onChange(String(Math.round(Math.max(min, x) * 100) / 100).replace(".", ",").slice(0, maxLength));
  return (
    <div data-field className="flex flex-col gap-2.5">
      <span className="t-eyebrow text-center lg:text-left">{label}</span>
      <div className="flex items-center gap-2 sm:gap-3.5">
        <button type="button" aria-label={t("minus_aria", { label })} onClick={() => put(cur - step)} className="size-11 shrink-0 rounded-full bg-ink/[0.07] text-2xl leading-none text-ink sm:size-12">
          −
        </button>
        <div className="flex min-w-0 flex-1 items-baseline gap-1.5 border-b-2 border-ink">
          <input
            type="text"
            inputMode={decimal ? "decimal" : "numeric"}
            pattern={decimal ? "[0-9]*,?[0-9]*" : "[0-9]*"}
            aria-label={label}
            aria-required={required || undefined}
            value={value}
            placeholder={placeholder}
            onChange={(e) => onChange(clean(e.target.value))}
            className={`w-full min-w-0 flex-1 bg-transparent pb-1.5 text-center font-display font-extrabold leading-none text-ink placeholder:text-ink/70 focus:outline-none ${
              big ? "text-[clamp(40px,12vw,84px)]" : "text-[clamp(32px,9vw,48px)]"
            }`}
          />
          {unit && <span className="shrink-0 font-display text-[22px] font-bold text-gold-text">{unit}</span>}
        </div>
        <button type="button" aria-label={t("plus_aria", { label })} onClick={() => put(cur + step)} className="size-11 shrink-0 rounded-full bg-ink text-2xl leading-none text-bg sm:size-12">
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
          className="mt-1.5 h-11 w-full accent-ink"
        />
      )}
    </div>
  );
}

function WorksPicker({ picked: on, onToggle, t, children }: { picked: readonly WorkCategory[]; onToggle: (c: WorkCategory) => void; t: T; children?: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-[18px] text-center lg:items-start lg:text-left">
      <span className="t-eyebrow">{t("which_items")}</span>
      {WORK_GROUPS.map((g) => (
        <div key={g.key} className="flex flex-col items-center gap-2.5 lg:items-start">
          <span className="text-[15px] font-semibold">{t(`group_${g.key}`)}</span>
          <div className="flex flex-wrap justify-center gap-2 lg:justify-start">
            {g.items.map((c) => (
              <button
                key={c}
                type="button"
                role="checkbox"
                aria-checked={on.includes(c)}
                onClick={() => onToggle(c)}
                className={`inline-flex min-h-11 max-w-full items-center rounded-full px-4 py-2 text-center text-[15px] leading-snug transition-colors ${chosen(on.includes(c))}`}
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

/** Classes A+ a I en escalier, dans la palette du site (27 dec. 2026 : plus de vert ni de rouge). */
function EnergyLadder({ value, onPick, t }: { value: QState["energy"]; onPick: (c: (typeof ENERGIES)[number]) => void; t: T }) {
  return (
    <div className="mx-auto flex w-full max-w-[520px] flex-col gap-1.5 lg:mx-0">
      <div role="radiogroup" aria-label={t("q_energy_title")} onKeyDown={flechesRadio} className="flex flex-col">
        {ENERGIES.map((c, i) => {
          const on = value === c;
          return (
            <button key={c} type="button" role="radio" aria-checked={on} aria-label={t("energy_aria", { c })} onClick={() => onPick(c)} className="group flex h-11 items-center p-0">
              <span
                className={`flex h-9 items-center rounded-l-[3px] rounded-r-[18px] pl-3.5 font-display text-xl font-extrabold transition-colors ${on ? "bg-ink text-bg" : "bg-ink/[0.08] text-ink group-hover:bg-ink/15"}`}
                style={{ width: `${36 + i * 6}%` }}
              >
                {c}
              </span>
            </button>
          );
        })}
      </div>
      {value && value !== "unknown" && <p className="pt-2 text-center text-sm font-semibold text-gold-text lg:text-left">{t("energy_yours", { c: value })}</p>}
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
  error: Erreur | null;
  onPickSuggestion: (p: PlaceSuggestion) => void;
  onBack: () => void;
  t: T;
  tf: T;
}) {
  const suggestions = blocked ? blocked.suggestions : [];
  return (
    <div role="alert" className="mx-auto flex w-full max-w-[600px] flex-col items-center gap-3 text-center lg:mx-0 lg:items-start lg:text-left">
      {blocked ? (
        <>
          <p className="t-eyebrow text-ink">{tf("coverage_title")}</p>
          <p className="text-[15px] leading-relaxed text-ink-mid">{tf(blocked.kind === "country" ? "coverage_country" : "coverage_commune")}</p>
        </>
      ) : (
        <p className="text-[15px] font-semibold leading-relaxed text-gold-text">{error && typeof error === "object" ? error.serveur : error === "captcha" ? t("captcha_error") : error === "limit" ? t("limit_error") : tf("error")}</p>
      )}
      {suggestions.length > 0 && (
        <div className="flex flex-wrap items-center justify-center gap-2 lg:justify-start">
          <span className="text-sm text-ink-mid">{tf("coverage_suggestions")}</span>
          {suggestions.map((p) => (
            <button key={`${p.name}|${p.commune}`} type="button" onClick={() => onPickSuggestion(p)} className="inline-flex min-h-11 items-center rounded-full bg-ink/[0.07] px-4 text-[15px] text-ink hover:bg-ink/10">
              {p.name}
            </button>
          ))}
        </div>
      )}
      {blocked && (
        <>
          <Link href="/contact" className="inline-flex min-h-[52px] max-w-full items-center justify-center rounded-full bg-ink px-6 py-3 text-center text-[15px] font-semibold text-bg">
            {tf("coverage_cta")}
          </Link>
          <button type="button" onClick={onBack} className="inline-flex min-h-11 items-center px-3 text-[15px] font-semibold text-ink underline underline-offset-4 hover:text-gold-text">
            {t("back_to_question")}
          </button>
        </>
      )}
    </div>
  );
}

// ---- Icones au trait -------------------------------------------------------------

const TYPE_ICONS: Record<QType, string> = {
  appartement: "M8.5 4h17A1.5 1.5 0 0 1 27 5.5V30H7V5.5A1.5 1.5 0 0 1 8.5 4zM12 10h3M19 10h3M12 16h3M19 16h3M12 22h3M19 22h3M15 30v-4h4v4",
  maison: "M5 15L17 5l12 10M8 13v16h18V13M14 29v-8h6v8",
  terrain: "M4 26l8-6 7 4 11-8M4 30h26M24 7v6M21 10h6",
  immeuble: "M4 30V11h11v19M15 30V4h15v26M8 16h3M8 21h3M20 9h5M20 15h5M20 21h5M20 30v-4h5v4M2 30h30",
  commerce: "M6 15v15h22V15M4 13l3-9h20l3 9zM11 30v-9h6v9M21 21h3",
};

function TypeIcon({ type, taille = 60 }: { type: QType; taille?: number }) {
  return (
    <svg width={taille} height={taille} viewBox="0 0 34 34" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" strokeLinecap="round" aria-hidden="true" className="shrink-0">
      <path d={TYPE_ICONS[type]} />
    </svg>
  );
}

function PencilIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="shrink-0 text-gold-text">
      <path d="M4 20h4L19 9l-4-4L4 16v4z" />
    </svg>
  );
}
