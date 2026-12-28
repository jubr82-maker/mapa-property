"use client";

// Chantier 2B (dec. 2026) : formulaire « Nouvelle affaire ». Le type d'une
// location suit le loyer mensuel (regle du seuil, typeLocationPour), comme
// la contrainte de la base.
import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import Link from "next/link";
import { ROLES, TYPES_AFFAIRE, type Role, type TypeAffaire } from "@/lib/conformite/listes";
import { typeLocationPour } from "@/lib/conformite/regles";
import type { BienChoix } from "@/lib/crm/affaires";
import { creerAffaireAction } from "../actions";
import { reponse } from "./commun";
import { DateField } from "@/components/ui/DateField";
import { BoutonFerme } from "@/components/admin/aide/BoutonFerme";

export function NouvelleForm({ biens, cle, contact = null }: { biens: BienChoix[]; cle: boolean; contact?: { reference: string; role: Role | null } | null }) {
  const t = useTranslations("admin_affaires");
  const tl = useTranslations("admin_listes");
  const [type, setType] = useState<TypeAffaire>("vente");
  const [prix, setPrix] = useState("");
  const [role, setRole] = useState<Role | "">(contact?.role ?? "");
  const [erreur, setErreur] = useState<string | null>(null);
  const [creee, setCreee] = useState<{ reference: string; avertissement: "partie" | "adresse" } | null>(null);
  const [enCours, demarrer] = useTransition();

  const changerPrix = (v: string) => {
    setPrix(v);
    const n = Number(v.replace(/[\s\u00a0\u202f]/g, "").replace(",", "."));
    if (type !== "vente" && v.trim() && Number.isFinite(n) && n >= 0) setType(typeLocationPour(n));
  };
  const changerType = (v: TypeAffaire) => {
    const n = Number(prix.replace(/[\s\u00a0\u202f]/g, "").replace(",", "."));
    setType(v !== "vente" && prix.trim() && Number.isFinite(n) ? typeLocationPour(n) : v);
  };

  const envoyer = (form: FormData) => {
    setErreur(null);
    demarrer(async () => {
      const r = await reponse(creerAffaireAction({
        type,
        propertyId: String(form.get("bien") ?? "") || null,
        prix: prix || null,
        dateCompromis: String(form.get("date") ?? "") || null,
        notaire: String(form.get("notaire") ?? "") || null,
        ...(contact ? { contact: contact.reference, role } : {}),
      }));
      // L'affaire existe : jamais « echec », qui ferait creer un doublon (audit IA5).
      if (r.ok && r.avertissement) return setCreee({ reference: r.reference, avertissement: r.avertissement });
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- vue rendue aussi hors de Next (captures) : pas de routeur monte
      if (r.ok) window.location.assign(`/admin/affaires/${r.reference}`);
      else setErreur(t(`erreurs.${r.raison}`));
    });
  };

  if (creee) {
    return (
      <div className="k-stack" role="status">
        <p className="k-error" style={{ margin: 0 }}>{t(creee.avertissement === "partie" ? "nouvelle.avertissement.partie" : "nouvelle.avertissement.adresse", { ref: creee.reference })}</p>
        <Link href={`/admin/affaires/${creee.reference}`} className="k-btn k-btn-orange" style={{ alignSelf: "flex-start" }}>{t("nouvelle.ouvrir_creee")}</Link>
      </div>
    );
  }

  return (
    // onSubmit et non action : React remet a zero les champs libres (bien, date,
    // notaire) apres une action de formulaire, meme refusee (IA N2).
    <form
      onSubmit={(e) => {
        e.preventDefault();
        envoyer(new FormData(e.currentTarget));
      }}
      className="k-stack"
      style={{ gap: 28 }}
    >
      {!cle ? <p className="k-error">{t("erreurs.cle_absente")}</p> : null}
      {contact ? (
        <fieldset className="k-field" style={{ border: 0, padding: 0, margin: 0 }}>
          <legend className="k-lbl" style={{ marginBottom: 8 }}>{t("nouvelle.contact_relie")}</legend>
          <p style={{ margin: "0 0 10px" }}>
            <Link href={`/admin/contacts/${contact.reference}`} className="k-a">{contact.reference}</Link>
          </p>
          <label className="k-field">
            <span className="k-lbl">{t("nouvelle.role_contact")}</span>
            <select className="k-select" value={role} onChange={(e) => setRole(e.target.value as Role | "")} required>
              <option value="">{t("nouvelle.choisir_role")}</option>
              {ROLES.map((x) => (
                <option key={x.code} value={x.code}>{tl(`roles.${x.code}`)}</option>
              ))}
            </select>
          </label>
          <p className="k-note">{t("nouvelle.contact_aide")}</p>
        </fieldset>
      ) : null}
      <fieldset className="k-field" style={{ border: 0, padding: 0, margin: 0 }}>
        <legend className="k-lbl" style={{ marginBottom: 8 }}>{t("nouvelle.type")}</legend>
        <div className="k-wrap">
          {TYPES_AFFAIRE.map((x) => (
            <label key={x.code} className="k-chip">
              <input type="radio" name="type" value={x.code} checked={type === x.code} onChange={() => changerType(x.code)} />
              {tl(`types_affaire.${x.code}`)}
            </label>
          ))}
        </div>
        <p className="k-note">{t("nouvelle.type_aide")}</p>
      </fieldset>

      <div className="k-grid-fields">
        <label className="k-field">
          <span className="k-lbl">{t("nouvelle.bien")}</span>
          <select name="bien" className="k-select" defaultValue="">
            <option value="">{t("nouvelle.aucun_bien")}</option>
            {biens.map((b) => (
              <option key={b.id} value={b.id}>
                {[b.reference, b.titre, b.commune].filter(Boolean).join(" · ")}
              </option>
            ))}
          </select>
        </label>
        <label className="k-field">
          <span className="k-lbl">{t(type === "vente" ? "nouvelle.prix" : "nouvelle.loyer")}</span>
          <input name="prix" className="k-input" inputMode="decimal" value={prix} onChange={(e) => changerPrix(e.target.value)} maxLength={20} />
        </label>
        <label className="k-field">
          <span className="k-lbl">{t(type === "vente" ? "nouvelle.date_compromis" : "nouvelle.date_bail")}</span>
          <DateField name="date" inputClassName="k-input" />
        </label>
        <label className="k-field">
          <span className="k-lbl">{t("nouvelle.notaire")}</span>
          <input name="notaire" className="k-input" maxLength={200} autoComplete="off" />
          <span className="k-note">{t("nouvelle.notaire_aide")}</span>
        </label>
      </div>

      <div className="k-wrap-lg">
        <BoutonFerme ferme={!cle || (!!contact && !role)} cle={cle ? "affaires.role_absent" : "affaires.cle_absente"} enCours={enCours}>
          <button type="submit" className="k-btn k-btn-orange" disabled={enCours || !cle || (!!contact && !role)}>
            {t(enCours ? "nouvelle.creation" : "nouvelle.creer")}
          </button>
        </BoutonFerme>
        {erreur ? <p className="k-error" role="alert">{erreur}</p> : null}
      </div>
    </form>
  );
}
