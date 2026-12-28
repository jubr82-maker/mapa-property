"use client";

// « Preparer dans Outlook » pour un modele d'e-mail (C2, 27 dec. 2026).
import { useState } from "react";
import { useTranslations } from "next-intl";
import { BrouillonOutlook } from "@/components/admin/BrouillonOutlook";
import { ListeVide } from "@/components/admin/aide/ListeVide";
import { TexteEntier } from "@/components/ui/NomPropre";
import { copierModeleAction, deposerModeleAction } from "../outlook-actions";

type Props = { id: string; langue: string; actif: boolean; communes: string[]; avecRole: boolean; biens: { id: string; titre: string }[] | null };

export function ModeleOutlook({ id, langue, actif, communes, avecRole, biens }: Props) {
  const t = useTranslations("admin_outlook");
  const [s, setS] = useState({ email: "", civilite: "", prenom: "", nom: "", type: "", commune: "", role: "vendeur", biens: [] as string[] });
  const [version, setVersion] = useState("general");
  const champ = (cle: "email" | "prenom" | "nom", type = "text") => (
    <label className="kn-champ">{t(`champ_${cle}`)}<input className="kn-saisie" type={type} value={s[cle]} maxLength={200} autoComplete="off" onChange={(e) => setS((x) => ({ ...x, [cle]: e.target.value }))} /></label>
  );
  const liste = (cle: "civilite" | "type" | "commune" | "role", options: [string, string][]) => (
    <label className="kn-champ">{t(`champ_${cle}`)}
      <select className="kn-saisie" value={s[cle]} onChange={(e) => setS((x) => ({ ...x, [cle]: e.target.value }))}>
        {options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
      </select>
    </label>
  );
  return (
    <section className="kn-bloc" aria-labelledby="modele-outlook">
      <h2 className="kn-h2" id="modele-outlook"><TexteEntier texte={t("modele_titre")} /></h2>
      <p className="kn-note">{t("modele_aide")}</p>
      <div className="kn-champs">
        <label className="kn-champ">{t("champ_version")}
          <select className="kn-saisie" value={version} onChange={(e) => setVersion(e.target.value)}>
            <option value="general">{t("version_general")}</option>
            <option value="personnel">{t("version_personnel")}</option>
          </select>
        </label>
        {champ("email", "email")}
        {liste("civilite", [["", t("civilite_aucune")], ["Mme", t("civilite_Mme")], ["M", t("civilite_M")]])}
        {champ("prenom")}
        {champ("nom")}
        {liste("type", [["", t("champ_aucun")], ["maison", t("type_maison")], ["appartement", t("type_appartement")]])}
        {liste("commune", [["", t("champ_aucun")], ...communes.map((c): [string, string] => [c, c])])}
        {avecRole ? liste("role", [["vendeur", t("role_vendeur")], ["acquereur", t("role_acquereur")]]) : null}
      </div>
      {biens ? (
        <fieldset className="kn-pile">
          <legend className="kn-fort">{t("champ_biens")}</legend>
          {biens.length ? biens.map((b) => (
            <label key={b.id} className="kn-case">
              <input type="checkbox" checked={s.biens.includes(b.id)} disabled={!s.biens.includes(b.id) && s.biens.length >= 5} onChange={(e) => setS((x) => ({ ...x, biens: e.target.checked ? [...x.biens, b.id] : x.biens.filter((i) => i !== b.id) }))} />
              <span>{b.titre}</span>
            </label>
          )) : <ListeVide cle="emails.biens" />}
        </fieldset>
      ) : null}
      <BrouillonOutlook actif={actif} preparer={() => copierModeleAction(id, langue, version, s)} deposer={() => deposerModeleAction(id, langue, version, s)} />
    </section>
  );
}
