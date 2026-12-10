"use client";

// Chantier 2B (dec. 2026) : creation et modification d'un contact. Listes
// fermees en puces (jamais de texte libre la ou une liste existe), communes
// du Luxembourg depuis la liste officielle du projet. Doublon par telephone
// ou e-mail a la creation : bandeau jaune et « Créer quand même ».
import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { sansAccents } from "@/lib/conformite/noms";
import { enregistrerContactAction } from "../actions";
import { erreur, lib } from "./format";
import { TexteEntier } from "@/components/ui/NomPropre";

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
  consentement_offres: boolean;
  prochaine_action: string;
  prochaine_action_le: string;
  reference_externe: string;
  charge_par: string;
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
};

const nombre = (v: string) => (v.trim() === "" ? null : Number(v.replace(/\s/g, "")));

export function ContactForm({ reference, initial, listes, communes, retour, desactive = false }: ContactFormProps) {
  const t = useTranslations("admin_contacts");
  const tl = useTranslations("admin_listes");
  const router = useRouter();
  const [v, setV] = useState<ValeursContact>(initial);
  const [filtreCommune, setFiltreCommune] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [doublons, setDoublons] = useState<string[]>([]);
  const [enCours, demarrer] = useTransition();

  const maj = <K extends keyof ValeursContact>(k: K, x: ValeursContact[K]) => setV((p) => ({ ...p, [k]: x }));
  const bascule = (k: "roles" | "types_bien" | "options_bien" | "communes", code: string) =>
    setV((p) => ({ ...p, [k]: p[k].includes(code) ? p[k].filter((x) => x !== code) : [...p[k], code] }));

  const proposees = useMemo(() => {
    const f = sansAccents(filtreCommune);
    if (!f) return [];
    return communes.filter((c) => !v.communes.includes(c) && sansAccents(c).includes(f)).slice(0, 12);
  }, [filtreCommune, communes, v.communes]);

  const envoyer = (forcer: boolean) =>
    demarrer(async () => {
      setMessage(null);
      const saisie = {
        ...v,
        prenom: v.type_contact === "societe" ? "" : v.prenom,
        source: v.source || null,
        projet: v.projet || null,
        chambres_min: nombre(v.chambres_min),
        budget_min: nombre(v.budget_min),
        budget_max: nombre(v.budget_max),
        prochaine_action: v.prochaine_action.trim() || null,
        prochaine_action_le: v.prochaine_action.trim() ? v.prochaine_action_le : "",
      };
      const r = await enregistrerContactAction({ reference, forcer, saisie }).catch(() => ({ ok: false as const, erreur: "inconnue", doublons: undefined }));
      if (!r.ok) {
        if (r.erreur === "doublon" && r.doublons?.length) {
          setDoublons(r.doublons);
          return;
        }
        setMessage(erreur(t, r.erreur));
        return;
      }
      setDoublons([]);
      router.push(retour ?? `/admin/contacts/${r.reference}`);
      router.refresh();
    });

  const puces = (nom: string, codes: string[], liste: string, choisis: string[], onClic: (c: string) => void, multiple: boolean) => (
    <div className="k-wrap" role={multiple ? "group" : "radiogroup"} aria-label={nom}>
      {codes.map((code) => (
        <label key={code} className="k-chip">
          <input type={multiple ? "checkbox" : "radio"} name={`${liste}`} checked={choisis.includes(code)} onChange={() => onClic(code)} />
          {lib(tl, liste, code)}
        </label>
      ))}
    </div>
  );

  return (
    <form
      className="k-stack"
      style={{ gap: 36 }}
      onSubmit={(e) => {
        e.preventDefault();
        envoyer(false);
      }}
    >
      <section className="k-stack" style={{ gap: 16 }}>
        <h2 className="k-h2">{t("form_identite")}</h2>
        <div className="k-field">
          <span className="k-lbl">{t("champ_type_contact")}</span>
          {puces(t("champ_type_contact"), listes.types_contact, "types_contact", [v.type_contact], (c) => maj("type_contact", c), false)}
        </div>
        <div className="k-grid-fields">
          <label className="k-field">
            <span className="k-lbl">{v.type_contact === "societe" ? t("champ_raison_sociale") : t("champ_nom")}</span>
            <input className="k-input" required maxLength={300} value={v.nom} onChange={(e) => maj("nom", e.target.value)} autoComplete="off" />
          </label>
          {v.type_contact !== "societe" ? (
            <label className="k-field">
              <span className="k-lbl">{t("champ_prenom")}</span>
              <input className="k-input" maxLength={300} value={v.prenom} onChange={(e) => maj("prenom", e.target.value)} autoComplete="off" />
            </label>
          ) : null}
          <label className="k-field">
            <span className="k-lbl">{t("champ_telephone")}</span>
            <input className="k-input" type="tel" maxLength={40} value={v.telephone} onChange={(e) => maj("telephone", e.target.value)} autoComplete="off" />
          </label>
          <label className="k-field">
            <span className="k-lbl"><TexteEntier texte={t("champ_email")} /></span>
            <input className="k-input" type="email" maxLength={200} value={v.email} onChange={(e) => maj("email", e.target.value)} autoComplete="off" />
          </label>
        </div>
        <label className="k-field">
          <span className="k-lbl">{t("champ_adresse")}</span>
          <input className="k-input" maxLength={300} value={v.adresse} onChange={(e) => maj("adresse", e.target.value)} autoComplete="off" />
        </label>
        <p className="k-note"><TexteEntier texte={t("form_chiffre")} /></p>
        <div className="k-field">
          <span className="k-lbl">{t("champ_langue")}</span>
          {puces(t("champ_langue"), listes.langues, "langues", [v.langue], (c) => maj("langue", c), false)}
        </div>
        <div className="k-field">
          <span className="k-lbl">{t("champ_source")}</span>
          {puces(t("champ_source"), listes.sources_contact, "sources_contact", [v.source], (c) => maj("source", v.source === c ? "" : c), false)}
        </div>
        <div className="k-grid-fields">
          <label className="k-field">
            <span className="k-lbl">{t("champ_reference_externe")}</span>
            <input className="k-input" maxLength={60} pattern="[A-Za-z0-9][A-Za-z0-9_./\-]{0,59}" value={v.reference_externe} onChange={(e) => maj("reference_externe", e.target.value)} />
          </label>
          <label className="k-field">
            <span className="k-lbl">{t("champ_charge_par")}</span>
            <input className="k-input" maxLength={80} value={v.charge_par} onChange={(e) => maj("charge_par", e.target.value)} />
          </label>
        </div>
      </section>

      <section className="k-stack" style={{ gap: 16 }}>
        <h2 className="k-h2">{t("form_recherche")}</h2>
        <div className="k-field">
          <span className="k-lbl">{t("champ_roles")}</span>
          {puces(t("champ_roles"), listes.roles_contact, "roles_contact", v.roles, (c) => bascule("roles", c), true)}
        </div>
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

      <section className="k-stack" style={{ gap: 16 }}>
        <h2 className="k-h2"><TexteEntier texte={t("form_suivi")} /></h2>
        <label className="k-wrap" style={{ gap: 12, fontSize: 15 }}>
          <input type="checkbox" className="k-box" checked={v.consentement_offres} onChange={(e) => maj("consentement_offres", e.target.checked)} />
          <TexteEntier texte={t("champ_consentement_long")} />
        </label>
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
          <button type="button" className="k-btn" disabled={enCours} onClick={() => envoyer(true)}>{t("creer_quand_meme")}</button>
        </div>
      ) : null}

      {message ? <p className="k-error" role="status">{message}</p> : null}
      <div className="k-wrap-lg">
        <button type="submit" className="k-btn k-btn-lg" disabled={enCours || desactive}>
          {enCours ? t("enregistrement") : reference ? t("enregistrer") : t("creer")}
        </button>
        <Link href={retour ?? (reference ? `/admin/contacts/${reference}` : "/admin/contacts")} className="k-btn k-btn-ghost k-btn-lg">{t("annuler")}</Link>
      </div>
    </form>
  );
}
