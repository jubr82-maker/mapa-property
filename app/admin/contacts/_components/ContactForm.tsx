"use client";

// Chantier 2B (dec. 2026) : creation et modification d'un contact. Listes
// fermees en puces (jamais de texte libre la ou une liste existe), communes
// du Luxembourg depuis la liste officielle du projet. Doublon par telephone
// ou e-mail a la creation : bandeau jaune et « Créer quand même ».
// Contact complet (dec. 2026) :
//   - creation courte : nom, prenom, telephone ou e-mail, role ; le reste
//     se complete ensuite, barre « Fiche complète à X % » ;
//   - sections repliables (identite, coordonnees, piece, argent, societe) ;
//     un lien « #champ-... » ouvre la section et place le curseur sur le champ ;
//   - telephone avec indicatif (PhoneInput du site public, +352 par defaut) ;
//   - adresse en 4 champs (code postal et ville verifies au Luxembourg) ;
//   - bloc « Ce qu'il cherche » (acheteur, locataire, investisseur) et
//     « Ce qu'il vend ou loue » (vendeur, bailleur), suivant le role ;
//   - charge du contact en liste fermee.
import { useEffect, useMemo, useRef, useState, useTransition, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { PhoneInput } from "@/components/ui/PhoneInput";
import { DateField } from "@/components/ui/DateField";
import { sansAccents } from "@/lib/conformite/noms";
import { luxembourgIsoDate } from "@/lib/datetime";
import {
  cherche, CIVILITES, paie, completude, doitJustifierFonds, ETATS_CIVILS, FORMES_JURIDIQUES, ORIGINES_FONDS, MODES_PAIEMENT, PERSONNES_MAPA,
  ANCRE_CHAMP, RAISONS_NOM_USAGE, REGIMES_MATRIMONIAUX, REPONSES_PPE_FICHE, SECTEURS, TYPES_PIECE_ID, vend, villesPourCode, type Beneficiaire, type PlageCodePostal,
} from "@/lib/crm/fiche";
import { BoutonFerme } from "@/components/admin/aide/BoutonFerme";
import { ErreurExpliquee } from "@/components/admin/aide/ErreurExpliquee";
import { enregistrerContactAction } from "../actions";
import { erreur, lib } from "./format";
import { TexteEntier } from "@/components/ui/NomPropre";

export type FicheForm = {
  telephone_pays: string;
  civilite: string;
  nom_naissance: string;
  nom_usage: string;
  raison_nom_usage: string;
  prenoms: string[];
  date_naissance: string;
  ville_naissance: string;
  pays_naissance: string;
  nationalites: string[];
  etat_civil: string;
  regime_matrimonial: string;
  profession: string;
  secteur: string;
  piece_type: string;
  piece_numero: string;
  piece_pays: string;
  piece_expiration: string;
  origine_fonds: string;
  origine_fonds_precision: string;
  banque: string;
  banque_pays: string;
  mode_paiement: string;
  ppe_reponse: string;
  forme_juridique: string;
  rcs_numero: string;
  rcs_pays: string;
  tva_numero: string;
  date_constitution: string;
  activite: string;
  // Gardes tels quels (modifies depuis la fiche de la societe).
  representants: string[];
  beneficiaires: Beneficiaire[];
};

export type ValeursContact = {
  type_contact: string;
  nom: string;
  prenom: string;
  telephone: string;
  email: string;
  adresse: string;
  langue: string;
  source: string;
  roles: string[];
  projet: string;
  types_bien: string[];
  communes: string[];
  chambres_min: string;
  budget_min: string;
  budget_max: string;
  options_bien: string[];
  /** null : reponse a demander (jamais confondue avec un refus, audit IA29). */
  consentement_offres: boolean | null;
  prochaine_action: string;
  prochaine_action_le: string;
  reference_externe: string;
  charge_par: string;
  adresse_rue: string;
  adresse_code_postal: string;
  adresse_ville: string;
  adresse_pays: string;
  vend_types_bien: string[];
  vend_commune: string;
  vend_prix: string;
  fiche: FicheForm;
};

export type ListesFormulaire = {
  types_contact: string[];
  langues: string[];
  sources_contact: string[];
  roles_contact: string[];
  projets: string[];
  types_bien_recherche: string[];
  options_bien: string[];
};

export type ContactFormProps = {
  reference: string | null;
  initial: ValeursContact;
  listes: ListesFormulaire;
  communes: string[];
  retour: string | null;
  desactive?: boolean;
  /** Tous les pays (code ISO, nom en francais), Luxembourg en tete. */
  pays: { code: string; nom: string }[];
  /** Plages de codes postaux du Luxembourg et leur localite. */
  codesPostaux: PlageCodePostal[];
  /** Localites du Luxembourg (liste officielle du projet). */
  villesLu: string[];
};

const ACCORDS: Record<string, boolean | null> = { oui: true, non: false, a_demander: null };
const nombre = (v: string) => (v.trim() === "" ? null : Number(v.replace(/\s/g, "")));
const SECTION_DU_CHAMP: Record<string, string> = {
  "champ-nom-naissance": "sec-identite",
  "champ-prenoms": "sec-identite",
  "champ-date-naissance": "sec-identite",
  "champ-lieu-naissance": "sec-identite",
  "champ-nationalites": "sec-identite",
  "champ-profession": "sec-identite",
  "champ-adresse": "sec-coordonnees",
  "champ-piece": "sec-piece",
  "champ-origine-fonds": "sec-argent",
  "champ-banque": "sec-argent",
  "champ-mode-paiement": "sec-argent",
  "champ-forme-juridique": "sec-societe",
  "champ-rcs": "sec-societe",
  "champ-activite": "sec-societe",
  "champ-ppe": "sec-identite",
};

/** Fiche du formulaire -> fiche envoyee (valeurs vides retirees cote serveur). */
function ficheEnvoyee(f: FicheForm) {
  return { ...f, prenoms: f.prenoms.map((p) => p.trim()).filter(Boolean), nationalites: f.nationalites.filter(Boolean) };
}

export function ContactForm({ reference, initial, listes, communes, retour, desactive = false, pays, codesPostaux, villesLu }: ContactFormProps) {
  const t = useTranslations("admin_contacts");
  const tc = useTranslations("admin_contact_complet");
  const tl = useTranslations("admin_listes");
  const router = useRouter();
  const [v, setV] = useState<ValeursContact>(initial);
  const [filtreCommune, setFiltreCommune] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [doublons, setDoublons] = useState<string[]>([]);
  const [enCours, demarrer] = useTransition();
  const racine = useRef<HTMLFormElement>(null);
  const creation = reference === null;
  const societe = v.type_contact === "societe";

  const maj = <K extends keyof ValeursContact>(k: K, x: ValeursContact[K]) => setV((p) => ({ ...p, [k]: x }));
  const majF = <K extends keyof FicheForm>(k: K, x: FicheForm[K]) => setV((p) => ({ ...p, fiche: { ...p.fiche, [k]: x } }));
  const bascule = (k: "roles" | "types_bien" | "options_bien" | "communes" | "vend_types_bien", code: string) =>
    setV((p) => ({ ...p, [k]: p[k].includes(code) ? p[k].filter((x) => x !== code) : [...p[k], code] }));
  const lc = (liste: string, code: string) => (code ? tc(`listes.${liste}.${code}`) : "");

  // Lien direct « #champ-... » : la section s'ouvre et le curseur va sur le champ.
  useEffect(() => {
    const aller = () => {
      const id = window.location.hash.slice(1);
      if (!id) return;
      const sec = SECTION_DU_CHAMP[id];
      const d = sec ? (document.getElementById(sec) as HTMLDetailsElement | null) : null;
      if (d) d.open = true;
      const el = document.getElementById(id);
      if (!el) return;
      el.scrollIntoView({ block: "center" });
      (el.querySelector("input, select, textarea") as HTMLElement | null)?.focus();
    };
    aller();
    window.addEventListener("hashchange", aller);
    return () => window.removeEventListener("hashchange", aller);
  }, []);

  const proposees = useMemo(() => {
    const f = sansAccents(filtreCommune);
    if (!f) return [];
    return communes.filter((c) => !v.communes.includes(c) && sansAccents(c).includes(f)).slice(0, 12);
  }, [filtreCommune, communes, v.communes]);

  const villesDuCp = v.adresse_pays === "LU" ? villesPourCode(codesPostaux, v.adresse_code_postal) : [];
  const cpInconnu = v.adresse_pays === "LU" && !!v.adresse_code_postal.trim() && !villesDuCp.length;

  const etat = completude({
    type_contact: v.type_contact,
    roles: v.roles,
    nom: v.nom || null,
    prenom: v.prenom || null,
    telephone: v.telephone || null,
    email: v.email || null,
    adresse: { rue: v.adresse_rue || null, code_postal: v.adresse_code_postal || null, ville: v.adresse_ville || null, pays: v.adresse_pays || null },
    fiche: Object.fromEntries(Object.entries(ficheEnvoyee(v.fiche)).filter(([, x]) => (Array.isArray(x) ? x.length : x !== ""))) as never,
  });

  const envoyer = (forcer: boolean) =>
    demarrer(async () => {
      setMessage(null);
      const montrerCherche = !v.roles.length || cherche(v.roles);
      const montrerVend = vend(v.roles);
      // L'accord ne part que s'il a change ici : une desinscription recue entre-temps n'est jamais ecrasee.
      const { consentement_offres: accord, ...reste } = v;
      const saisie = {
        ...reste,
        ...(accord !== initial.consentement_offres ? { consentement_offres: accord } : {}),
        prenom: societe ? "" : v.prenom,
        source: v.source || null,
        projet: montrerCherche ? v.projet || null : null,
        types_bien: montrerCherche ? v.types_bien : [],
        communes: montrerCherche ? v.communes : [],
        options_bien: montrerCherche ? v.options_bien : [],
        chambres_min: montrerCherche ? nombre(v.chambres_min) : null,
        budget_min: montrerCherche ? nombre(v.budget_min) : null,
        budget_max: montrerCherche ? nombre(v.budget_max) : null,
        prochaine_action: v.prochaine_action.trim() || null,
        prochaine_action_le: v.prochaine_action.trim() ? v.prochaine_action_le : "",
        charge_par: v.charge_par || null,
        adresse4: { rue: v.adresse_rue, code_postal: v.adresse_code_postal, ville: v.adresse_ville, pays: v.adresse_pays },
        vend_types_bien: montrerVend ? v.vend_types_bien : [],
        vend_commune: montrerVend ? v.vend_commune || null : null,
        vend_prix: montrerVend ? nombre(v.vend_prix) : null,
        fiche: ficheEnvoyee(v.fiche),
      };
      const envoi = (accordConfirme: boolean) => enregistrerContactAction({ reference, forcer, accordConfirme, saisie }).catch(() => ({ ok: false as const, erreur: "inconnue", doublons: undefined }));
      let r = await envoi(false);
      if (!r.ok && r.erreur === "accord_a_confirmer" && window.confirm(t("accord_confirme"))) r = await envoi(true);
      if (!r.ok) {
        if (r.erreur === "doublon" && r.doublons?.length) {
          setDoublons(r.doublons);
          return;
        }
        setMessage(tc.has(`erreurs.${r.erreur}`) ? tc(`erreurs.${r.erreur}`) : erreur(t, r.erreur));
        return;
      }
      setDoublons([]);
      router.push(retour ?? `/admin/contacts/${r.reference}`);
      router.refresh();
    });

  const puces = (nom: string, codes: string[], liste: string, choisis: string[], onClic: (c: string) => void, multiple: boolean, libelle?: (c: string) => string) => (
    <div className="k-wrap" role={multiple ? "group" : "radiogroup"} aria-label={nom}>
      {codes.map((code) => (
        <label key={code} className="k-chip">
          {/* Un bouton radio deja choisi n'a pas de « change » : un second clic retire le choix quand la ligne peut rester vide. */}
          <input
            type={multiple ? "checkbox" : "radio"}
            name={nom}
            value={code}
            checked={choisis.includes(code)}
            onChange={() => onClic(code)}
            onClick={multiple ? undefined : () => { if (choisis.includes(code)) onClic(code); }}
          />
          {libelle ? libelle(code) : lib(tl, liste, code)}
        </label>
      ))}
    </div>
  );

  const choix = (id: string, label: string, valeur: string, codes: readonly string[], liste: string, onChange: (x: string) => void, vide = true) => (
    <label className="k-field" id={id}>
      <span className="k-lbl">{label}</span>
      <select className="k-input" value={valeur} onChange={(e) => onChange(e.target.value)}>
        {vide ? <option value="">{tc("choisir")}</option> : null}
        {codes.map((c) => <option key={c} value={c}>{lc(liste, c)}</option>)}
      </select>
    </label>
  );

  const choixPays = (label: string, valeur: string, onChange: (x: string) => void, id?: string) => (
    <label className="k-field" id={id}>
      <span className="k-lbl">{label}</span>
      <select className="k-input" value={valeur} onChange={(e) => onChange(e.target.value)}>
        <option value="">{tc("choisir")}</option>
        {pays.map((p) => <option key={p.code} value={p.code}>{p.nom}</option>)}
      </select>
    </label>
  );

  const texte = (id: string | undefined, label: string, valeur: string, onChange: (x: string) => void, max = 120, type = "text") => (
    <label className="k-field" id={id}>
      <span className="k-lbl">{label}</span>
      <input className="k-input" type={type} maxLength={max} value={valeur} onChange={(e) => onChange(e.target.value)} autoComplete="off" />
    </label>
  );

  // Dates (13 dec. 2026) : champ unique a trois cases et calendrier (components/ui/DateField.tsx).
  const dateChamp = (id: string | undefined, label: string, valeur: string, onChange: (x: string) => void, max?: string) => (
    <label className="k-field" id={id}>
      <span className="k-lbl">{label}</span>
      <DateField value={valeur} onChange={onChange} ariaLabel={label} max={max} />
    </label>
  );

  const section = (id: string, titre: string, children: ReactNode, ouverte = false) => (
    <details id={id} className="kc-details" open={ouverte || undefined}>
      <summary className="k-h2 kc-summary">{titre}</summary>
      <div className="k-stack" style={{ gap: 16, paddingTop: 12 }}>{children}</div>
    </details>
  );

  const f = v.fiche;
  const marie = f.etat_civil === "marie" || f.etat_civil === "partenariat";
  const fondsObligatoires = doitJustifierFonds(v.roles);
  // Documents exacts : l'origine des fonds n'est demandee qu'a qui paie (jamais a un vendeur ou un bailleur seul).
  const origineVisible = paie(v.roles) || !!f.origine_fonds;

  return (
    <form
      ref={racine}
      className="k-stack"
      style={{ gap: 36 }}
      onSubmit={(e) => {
        e.preventDefault();
        envoyer(false);
      }}
    >
      <section className="k-stack" style={{ gap: 16 }}>
        <h2 className="k-h2">{tc("essentiel")}</h2>
        {creation ? <p className="k-note"><TexteEntier texte={tc("creation_courte")} /></p> : null}
        <div className="k-field">
          <span className="k-lbl">{t("champ_type_contact")}</span>
          {puces(t("champ_type_contact"), listes.types_contact, "types_contact", [v.type_contact], (c) => maj("type_contact", c), false)}
        </div>
        <div className="k-grid-fields">
          <label className="k-field">
            <span className="k-lbl">{societe ? t("champ_raison_sociale") : t("champ_nom")}</span>
            <input className="k-input" required maxLength={300} value={v.nom} onChange={(e) => maj("nom", e.target.value)} autoComplete="off" />
          </label>
          {!societe ? (
            <label className="k-field">
              <span className="k-lbl">{t("champ_prenom")}</span>
              <input className="k-input" required={creation} maxLength={300} value={v.prenom} onChange={(e) => maj("prenom", e.target.value)} autoComplete="off" />
            </label>
          ) : null}
          <div className="k-field" id="champ-telephone">
            <PhoneInput label={t("champ_telephone")} defaultValue={initial.telephone} pays={initial.fiche.telephone_pays || null} onChange={(x) => maj("telephone", x)} onCountryChange={(iso) => majF("telephone_pays", iso)} />
          </div>
          <label className="k-field">
            <span className="k-lbl"><TexteEntier texte={t("champ_email")} /></span>
            <input className="k-input" type="email" maxLength={200} value={v.email} onChange={(e) => maj("email", e.target.value)} autoComplete="off" />
          </label>
        </div>
        <div className="k-field">
          <span className="k-lbl">{t("champ_roles")}</span>
          {puces(t("champ_roles"), listes.roles_contact, "roles_contact", v.roles, (c) => bascule("roles", c), true)}
        </div>
        <div className="k-field">
          <span className="k-lbl">{t("champ_langue")}</span>
          {puces(t("champ_langue"), listes.langues, "langues", [v.langue], (c) => maj("langue", c), false)}
        </div>
        <div className="k-grid-fields">
          <label className="k-field">
            <span className="k-lbl">{t("champ_charge_par")}</span>
            <select className="k-input" value={v.charge_par} onChange={(e) => maj("charge_par", e.target.value)}>
              <option value="">{tc("choisir")}</option>
              {PERSONNES_MAPA.map((p) => <option key={p} value={p}>{tc(`listes.personnes.${p}`)}</option>)}
              {v.charge_par && !(PERSONNES_MAPA as readonly string[]).includes(v.charge_par) ? <option value={v.charge_par}>{v.charge_par}</option> : null}
            </select>
          </label>
          <label className="k-field">
            <span className="k-lbl">{t("champ_reference_externe")}</span>
            <input className="k-input" maxLength={60} pattern="[A-Za-z0-9][A-Za-z0-9_./\-]{0,59}" value={v.reference_externe} onChange={(e) => maj("reference_externe", e.target.value)} />
          </label>
        </div>
        <div className="k-field">
          <span className="k-lbl">{t("champ_source")}</span>
          {puces(t("champ_source"), listes.sources_contact.filter((c) => c !== "import_apimo" || v.source === c), "sources_contact", [v.source], (c) => maj("source", v.source === c ? "" : c), false)}
        </div>
      </section>

      <section className="k-stack" style={{ gap: 10 }} aria-live="polite">
        <p className="k-lbl">{tc("completude", { pct: etat.pct })}</p>
        <div className="k-progress" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={etat.pct}><span style={{ width: `${etat.pct}%` }} /></div>
        {etat.manquants.length ? (
          <p className="k-note">
            {tc("manque")}{" "}
            {etat.manquants.map((m, i) => (
              <span key={m}>
                {i ? ", " : ""}
                {m === "representants" || m === "beneficiaires" ? <span>{tc(`champs.${m}`)}</span> : <a className="k-a" href={`#${ANCRE_CHAMP[m]}`}>{tc(`champs.${m}`)}</a>}
              </span>
            ))}
          </p>
        ) : null}
      </section>

      {!societe
        ? section(
            "sec-identite",
            tc("sec_identite"),
            <>
              <div className="k-grid-fields">
                {choix("champ-civilite", tc("champ.civilite"), f.civilite, CIVILITES, "civilites", (x) => majF("civilite", x))}
                {texte("champ-nom-naissance", tc("champ.nom_naissance"), f.nom_naissance, (x) => majF("nom_naissance", x), 200)}
                {texte(undefined, tc("champ.nom_usage"), f.nom_usage, (x) => majF("nom_usage", x), 200)}
                {f.nom_usage.trim() ? choix("champ-raison-nom-usage", tc("champ.raison_nom_usage"), f.raison_nom_usage, RAISONS_NOM_USAGE, "raisons_nom_usage", (x) => majF("raison_nom_usage", x)) : null}
              </div>
              <div className="k-field" id="champ-prenoms">
                <span className="k-lbl">{tc("champ.prenoms")}</span>
                {f.prenoms.map((p, i) => (
                  <div key={i} className="k-wrap">
                    <input className="k-input" style={{ flex: "1 1 220px" }} maxLength={100} value={p} aria-label={tc("champ.prenom_n", { n: i + 1 })} onChange={(e) => majF("prenoms", f.prenoms.map((x, j) => (j === i ? e.target.value : x)))} />
                    {f.prenoms.length > 1 ? <button type="button" className="k-btn k-btn-ghost k-btn-sm" onClick={() => majF("prenoms", f.prenoms.filter((_, j) => j !== i))}>{tc("retirer")}</button> : null}
                  </div>
                ))}
                {f.prenoms.length < 8 ? <button type="button" className="k-btn k-btn-ghost k-btn-sm" style={{ alignSelf: "flex-start" }} onClick={() => majF("prenoms", [...f.prenoms, ""])}>{tc("ajouter_prenom")}</button> : null}
                <span className="k-note">{tc("prenoms_aide")}</span>
              </div>
              <div className="k-grid-fields">
                {dateChamp("champ-date-naissance", tc("champ.date_naissance"), f.date_naissance, (x) => majF("date_naissance", x), luxembourgIsoDate())}
                {texte("champ-lieu-naissance", tc("champ.ville_naissance"), f.ville_naissance, (x) => majF("ville_naissance", x), 120)}
                {choixPays(tc("champ.pays_naissance"), f.pays_naissance, (x) => majF("pays_naissance", x))}
              </div>
              <div className="k-field" id="champ-nationalites">
                <span className="k-lbl">{tc("champ.nationalites")}</span>
                {(f.nationalites.length ? f.nationalites : [""]).map((n, i) => (
                  <div key={i} className="k-wrap">
                    <select className="k-input" style={{ flex: "1 1 220px" }} value={n} aria-label={tc("champ.nationalite_n", { n: i + 1 })} onChange={(e) => majF("nationalites", (f.nationalites.length ? f.nationalites : [""]).map((x, j) => (j === i ? e.target.value : x)))}>
                      <option value="">{tc("choisir")}</option>
                      {pays.map((p) => <option key={p.code} value={p.code}>{p.nom}</option>)}
                    </select>
                    {f.nationalites.length > 1 ? <button type="button" className="k-btn k-btn-ghost k-btn-sm" onClick={() => majF("nationalites", f.nationalites.filter((_, j) => j !== i))}>{tc("retirer")}</button> : null}
                  </div>
                ))}
                {f.nationalites.length < 5 ? <button type="button" className="k-btn k-btn-ghost k-btn-sm" style={{ alignSelf: "flex-start" }} onClick={() => majF("nationalites", [...(f.nationalites.length ? f.nationalites : [""]), ""])}>{tc("ajouter_nationalite")}</button> : null}
              </div>
              <div className="k-grid-fields">
                {choix("champ-etat-civil", tc("champ.etat_civil"), f.etat_civil, ETATS_CIVILS, "etats_civils", (x) => majF("etat_civil", x))}
                {marie ? choix("champ-regime", tc("champ.regime_matrimonial"), f.regime_matrimonial, REGIMES_MATRIMONIAUX, "regimes", (x) => majF("regime_matrimonial", x)) : null}
                {texte("champ-profession", tc("champ.profession"), f.profession, (x) => majF("profession", x), 120)}
                {choix("champ-secteur", tc("champ.secteur"), f.secteur, SECTEURS, "secteurs", (x) => majF("secteur", x))}
              </div>
              {choix("champ-ppe", tc("champ.ppe_reponse"), f.ppe_reponse, REPONSES_PPE_FICHE, "ppe", (x) => majF("ppe_reponse", x))}
              <p className="k-note"><TexteEntier texte={tc("ppe_aide")} /></p>
            </>,
          )
        : section(
            "sec-societe",
            tc("sec_societe"),
            <>
              <div className="k-grid-fields">
                {choix("champ-forme-juridique", tc("champ.forme_juridique"), f.forme_juridique, FORMES_JURIDIQUES, "formes", (x) => majF("forme_juridique", x))}
                {texte("champ-rcs", tc("champ.rcs_numero"), f.rcs_numero, (x) => majF("rcs_numero", x), 40)}
                {choixPays(tc("champ.rcs_pays"), f.rcs_pays, (x) => majF("rcs_pays", x))}
                {texte(undefined, tc("champ.tva_numero"), f.tva_numero, (x) => majF("tva_numero", x), 40)}
                {dateChamp(undefined, tc("champ.date_constitution"), f.date_constitution, (x) => majF("date_constitution", x))}
              </div>
              {texte("champ-activite", tc("champ.activite"), f.activite, (x) => majF("activite", x), 300)}
              <p className="k-note"><TexteEntier texte={tc("liens_aide")} /></p>
            </>,
          )}

      {section(
        "sec-coordonnees",
        societe ? tc("sec_siege") : tc("sec_coordonnees"),
        <div className="k-grid-fields" id="champ-adresse">
          {texte(undefined, tc("champ.adresse_rue"), v.adresse_rue, (x) => maj("adresse_rue", x), 200)}
          {choixPays(tc("champ.adresse_pays"), v.adresse_pays, (x) => maj("adresse_pays", x))}
          <label className="k-field">
            <span className="k-lbl">{tc("champ.adresse_code_postal")}</span>
            <input
              className="k-input"
              maxLength={20}
              value={v.adresse_code_postal}
              placeholder={v.adresse_pays === "LU" ? "L-1234" : undefined}
              aria-invalid={cpInconnu || undefined}
              onChange={(e) => {
                const x = e.target.value;
                const vs = v.adresse_pays === "LU" ? villesPourCode(codesPostaux, x) : [];
                setV((p) => ({ ...p, adresse_code_postal: x, adresse_ville: vs.length === 1 ? vs[0] : vs.includes(p.adresse_ville) ? p.adresse_ville : vs.length ? "" : p.adresse_ville }));
              }}
            />
            {cpInconnu ? <span className="k-error">{tc("cp_inconnu")}</span> : null}
          </label>
          {v.adresse_pays === "LU" ? (
            <label className="k-field">
              <span className="k-lbl">{tc("champ.adresse_ville")}</span>
              <select className="k-input" value={v.adresse_ville} onChange={(e) => maj("adresse_ville", e.target.value)}>
                <option value="">{tc("choisir")}</option>
                {(villesDuCp.length ? villesDuCp : villesLu).map((x) => <option key={x} value={x}>{x}</option>)}
              </select>
            </label>
          ) : (
            texte(undefined, tc("champ.adresse_ville"), v.adresse_ville, (x) => maj("adresse_ville", x), 120)
          )}
        </div>,
      )}

      {!societe
        ? section(
            "sec-piece",
            tc("sec_piece"),
            <div className="k-grid-fields" id="champ-piece">
              {choix("champ-piece-type", tc("champ.piece_type"), f.piece_type, TYPES_PIECE_ID, "pieces", (x) => majF("piece_type", x))}
              {texte(undefined, tc("champ.piece_numero"), f.piece_numero, (x) => majF("piece_numero", x), 40)}
              {choixPays(tc("champ.piece_pays"), f.piece_pays, (x) => majF("piece_pays", x))}
              {dateChamp(undefined, tc("champ.piece_expiration"), f.piece_expiration, (x) => majF("piece_expiration", x))}
            </div>,
          )
        : null}

      {section(
        "sec-argent",
        fondsObligatoires ? tc("sec_argent_obligatoire") : origineVisible ? tc("sec_argent") : tc("sec_banque"),
        <>
          <div className="k-grid-fields">
            {origineVisible ? choix("champ-origine-fonds", tc("champ.origine_fonds"), f.origine_fonds, ORIGINES_FONDS, "origines_fonds", (x) => majF("origine_fonds", x)) : null}
            {origineVisible && f.origine_fonds === "autre" ? texte("champ-origine-precision", tc("champ.origine_fonds_precision"), f.origine_fonds_precision, (x) => majF("origine_fonds_precision", x), 300) : null}
            {texte("champ-banque", tc("champ.banque"), f.banque, (x) => majF("banque", x), 120)}
            {choixPays(tc("champ.banque_pays"), f.banque_pays, (x) => majF("banque_pays", x))}
            {origineVisible ? choix("champ-mode-paiement", tc("champ.mode_paiement"), f.mode_paiement, MODES_PAIEMENT, "modes_paiement", (x) => majF("mode_paiement", x)) : null}
          </div>
        </>,
      )}
      <p className="k-note"><TexteEntier texte={t("form_chiffre")} /></p>

      {!v.roles.length || cherche(v.roles) ? (
        <section className="k-stack" style={{ gap: 16 }}>
          <h2 className="k-h2">{tc("sec_cherche")}</h2>
          <div className="k-field">
            <span className="k-lbl">{t("champ_projet")}</span>
            {puces(t("champ_projet"), listes.projets, "projets", [v.projet], (c) => maj("projet", v.projet === c ? "" : c), false)}
          </div>
          <div className="k-field">
            <span className="k-lbl">{t("champ_types_bien")}</span>
            {puces(t("champ_types_bien"), listes.types_bien_recherche, "types_bien_recherche", v.types_bien, (c) => bascule("types_bien", c), true)}
          </div>
          <div className="k-field">
            <span className="k-lbl">{t("champ_communes")}</span>
            {v.communes.length ? (
              <div className="k-wrap">
                {v.communes.map((c) => (
                  <button key={c} type="button" className="k-chip k-chip-on" onClick={() => bascule("communes", c)} aria-label={t("commune_retirer", { commune: c })}>
                    {c} <span aria-hidden="true">×</span>
                  </button>
                ))}
              </div>
            ) : null}
            <label className="k-search" style={{ flex: "0 1 auto" }}>
              <span className="kc-sr">{t("commune_chercher")}</span>
              <input type="search" value={filtreCommune} onChange={(e) => setFiltreCommune(e.target.value)} placeholder={t("commune_chercher")} maxLength={60} />
            </label>
            {proposees.length ? (
              <div className="k-wrap">
                {proposees.map((c) => (
                  <button key={c} type="button" className="k-chip" onClick={() => { bascule("communes", c); setFiltreCommune(""); }}>
                    {c}
                  </button>
                ))}
              </div>
            ) : filtreCommune ? <p className="k-note">{t("commune_aucune")}</p> : null}
          </div>
          <div className="k-grid-fields">
            <label className="k-field">
              <span className="k-lbl">{t("champ_chambres_min")}</span>
              <input className="k-input" type="number" min={0} max={20} step={1} value={v.chambres_min} onChange={(e) => maj("chambres_min", e.target.value)} />
            </label>
            <label className="k-field">
              <span className="k-lbl">{t("champ_budget_min")}</span>
              <input className="k-input" type="number" min={0} step={1000} value={v.budget_min} onChange={(e) => maj("budget_min", e.target.value)} />
            </label>
            <label className="k-field">
              <span className="k-lbl">{t("champ_budget_max")}</span>
              <input className="k-input" type="number" min={0} step={1000} value={v.budget_max} onChange={(e) => maj("budget_max", e.target.value)} />
            </label>
          </div>
          <div className="k-field">
            <span className="k-lbl">{t("champ_options")}</span>
            {puces(t("champ_options"), listes.options_bien, "options_bien", v.options_bien, (c) => bascule("options_bien", c), true)}
          </div>
        </section>
      ) : null}

      {vend(v.roles) ? (
        <section className="k-stack" style={{ gap: 16 }}>
          <h2 className="k-h2">{tc("sec_vend")}</h2>
          <div className="k-field">
            <span className="k-lbl">{t("champ_types_bien")}</span>
            {puces(tc("sec_vend"), listes.types_bien_recherche, "types_bien_recherche", v.vend_types_bien, (c) => bascule("vend_types_bien", c), true)}
          </div>
          <div className="k-grid-fields">
            <label className="k-field">
              <span className="k-lbl">{tc("champ.vend_commune")}</span>
              <select className="k-input" value={v.vend_commune} onChange={(e) => maj("vend_commune", e.target.value)}>
                <option value="">{tc("choisir")}</option>
                {communes.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </label>
            <label className="k-field">
              <span className="k-lbl">{tc("champ.vend_prix")}</span>
              <input className="k-input" type="number" min={0} step={1000} value={v.vend_prix} onChange={(e) => maj("vend_prix", e.target.value)} />
            </label>
          </div>
        </section>
      ) : null}

      <section className="k-stack" style={{ gap: 16 }}>
        <h2 className="k-h2"><TexteEntier texte={t("form_suivi")} /></h2>
        <div className="k-field">
          <span className="k-lbl"><TexteEntier texte={t("champ_consentement_long")} /></span>
          {puces(t("champ_consentement_long"), Object.keys(ACCORDS), "consentement", [Object.keys(ACCORDS).find((k) => ACCORDS[k] === v.consentement_offres) ?? "a_demander"], (c) => maj("consentement_offres", ACCORDS[c]), false, (c) => t(`consentement_choix.${c}`))}
        </div>
        <div className="k-grid-fields">
          <label className="k-field">
            <span className="k-lbl">{t("champ_prochaine_action")}</span>
            <input className="k-input" maxLength={300} value={v.prochaine_action} onChange={(e) => maj("prochaine_action", e.target.value)} placeholder={t("action_placeholder")} />
          </label>
          <label className="k-field">
            <span className="k-lbl">{t("champ_prochaine_action_le")}</span>
            <input className="k-input" type="datetime-local" value={v.prochaine_action_le} onChange={(e) => maj("prochaine_action_le", e.target.value)} />
          </label>
        </div>
      </section>

      {doublons.length ? (
        <div className="k-band k-band-jaune" role="alert">
          <strong><TexteEntier texte={t("doublon_creation_titre")} /></strong>
          <span>
            <TexteEntier texte={t("doublon_creation_texte")} />{" "}
            {doublons.map((d, i) => (
              <span key={d}>
                {i ? ", " : ""}
                <Link href={`/admin/contacts/${d}`} className="k-ref" style={{ color: "inherit", textDecoration: "underline" }}>{d}</Link>
              </span>
            ))}
          </span>
          <BoutonFerme enCours={enCours}><button type="button" className="k-btn" disabled={enCours} onClick={() => envoyer(true)}>{t("creer_quand_meme")}</button></BoutonFerme>
        </div>
      ) : null}

      {message ? <p className="k-error" role="status">{message}<ErreurExpliquee cle="commun.enregistrement" suite /></p> : null}
      <div className="k-wrap-lg" style={{ alignItems: "flex-start" }}>
        <BoutonFerme ferme={desactive} cle="contacts.reglage_absent" enCours={enCours}>
        <button type="submit" className="k-btn k-btn-lg" disabled={enCours || desactive}>
          {enCours ? t("enregistrement") : reference ? t("enregistrer") : t("creer")}
        </button>
        </BoutonFerme>
        <Link href={retour ?? (reference ? `/admin/contacts/${reference}` : "/admin/contacts")} className="k-btn k-btn-ghost k-btn-lg">{t("annuler")}</Link>
      </div>
    </form>
  );
}
