"use client";

// « Preparer dans Outlook » pour un modele d'e-mail (C2, 27 dec. 2026).
// Janv. 2027 : peut arriver deja rempli depuis une carte du Briefing
// (`prepare`) ; l'objet et le message se retouchent alors pour cette seule
// personne, sans changer le modele. Rien n'est envoye d'ici.
import { useState } from "react";
import { useTranslations } from "next-intl";
import { BrouillonOutlook } from "@/components/admin/BrouillonOutlook";
import { ListeVide } from "@/components/admin/aide/ListeVide";
import { TexteEntier } from "@/components/ui/NomPropre";
import type { VersionEmail } from "@/lib/email/modeles-clients";
import { copierModeleAction, deposerModeleAction } from "../outlook-actions";

type Message = { objet: string; message: string };
type Champs = { email: string; civilite: string; prenom: string; nom: string; type: string; commune: string };
/** Personne et texte prepares par le serveur (lib/admin2027/reponses.ts). */
export type Prepare = { champs: Champs; piece: string; version: VersionEmail; textes: Record<VersionEmail, Message> };
type Props = {
  id: string; langue: string; actif: boolean; communes: string[]; avecRole: boolean; biens: { id: string; titre: string }[] | null;
  /** Documents a demander, liste fermee ; null : le modele n'en demande pas. */
  pieces?: { code: string; nom: string }[] | null;
  prepare?: Prepare | null;
};

export function ModeleOutlook({ id, langue, actif, communes, avecRole, biens, pieces = null, prepare = null }: Props) {
  const t = useTranslations("admin_outlook");
  const [s, setS] = useState({ ...(prepare?.champs ?? { email: "", civilite: "", prenom: "", nom: "", type: "", commune: "" }), role: "vendeur", biens: [] as string[], piece: prepare?.piece ?? "" });
  const [version, setVersion] = useState<VersionEmail>(prepare?.version ?? "general");
  const [textes, setTextes] = useState(prepare?.textes ?? null);
  const ecrire = (x: Partial<Message>) => setTextes((v) => v && { ...v, [version]: { ...v[version], ...x } });
  // Une information qui change la phrase : le message deja rempli ne correspond plus, le modele est relu avec elle.
  const poser = (x: Partial<typeof s>, phrase: boolean) => {
    setS((v) => ({ ...v, ...x }));
    if (phrase) setTextes(null);
  };
  const saisie = { ...s, ...(textes?.[version] ?? {}) };
  const champ = (cle: "email" | "prenom" | "nom", type = "text") => (
    <label className="kn-champ">{t(`champ_${cle}`)}<input className="kn-saisie" type={type} value={s[cle]} maxLength={200} autoComplete="off" onChange={(e) => poser({ [cle]: e.target.value }, false)} /></label>
  );
  const liste = (cle: "civilite" | "type" | "commune" | "role" | "piece", options: [string, string][]) => (
    <label className="kn-champ">{t(`champ_${cle}`)}
      <select className="kn-saisie" value={s[cle]} onChange={(e) => poser({ [cle]: e.target.value }, cle !== "civilite")}>
        {options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
      </select>
    </label>
  );
  return (
    <section className="kn-bloc" aria-labelledby="modele-outlook">
      <h2 className="kn-h2" id="modele-outlook"><TexteEntier texte={t("modele_titre")} /></h2>
      <p className="kn-note"><TexteEntier texte={prepare ? t("prepare_aide") : t("modele_aide")} /></p>
      <div className="kn-champs">
        <label className="kn-champ">{t("champ_version")}
          <select className="kn-saisie" value={version} onChange={(e) => setVersion(e.target.value === "personnel" ? "personnel" : "general")}>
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
        {pieces ? liste("piece", [["", t("champ_aucun")], ...pieces.map((p): [string, string] => [p.code, p.nom])]) : null}
      </div>
      {prepare ? (
        <div className="kn-pile" id="modele-message" tabIndex={-1}>
          {textes ? (
            <>
              <label className="kn-champ">{t("champ_objet")}<input className="kn-saisie" value={textes[version].objet} maxLength={200} onChange={(e) => ecrire({ objet: e.target.value })} /></label>
              <label className="kn-champ">{t("champ_message")}<textarea className="kn-saisie" rows={12} value={textes[version].message} maxLength={6000} onChange={(e) => ecrire({ message: e.target.value })} /></label>
              <p className="kn-note"><TexteEntier texte={t("message_aide")} /></p>
            </>
          ) : (
            <p className="kn-note" role="status"><TexteEntier texte={t("message_modele")} /></p>
          )}
        </div>
      ) : null}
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
      <BrouillonOutlook actif={actif} preparer={() => copierModeleAction(id, langue, version, saisie)} deposer={() => deposerModeleAction(id, langue, version, saisie)} />
    </section>
  );
}
