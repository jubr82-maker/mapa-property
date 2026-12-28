"use client";

// Chantier 2B (dec. 2026) : ajout d'une partie ou d'un mandataire a une
// affaire. Contact choisi parmi les resultats de la recherche (serveur),
// role, societe representee et financement : listes fermees.
import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { FINANCEMENTS, ROLES, type Financement, type Role } from "@/lib/conformite/listes";
import type { ContactChoix } from "@/lib/crm/affaires";
import { ajouterPartieAction } from "../actions";
import { reponse } from "./commun";
import { BoutonFerme } from "@/components/admin/aide/BoutonFerme";
import { ListeVide } from "@/components/admin/aide/ListeVide";

export function PartieForm({ affaireId, reference, resultats, societes }: { affaireId: string; reference: string; resultats: ContactChoix[]; societes: ContactChoix[] }) {
  const t = useTranslations("admin_affaires");
  const tl = useTranslations("admin_listes");
  const [contact, setContact] = useState<string>(resultats.length === 1 ? resultats[0].id : "");
  const [role, setRole] = useState<Role | "">("");
  const [societe, setSociete] = useState("");
  const [financement, setFinancement] = useState<Financement | "">("");
  const [erreur, setErreur] = useState<string | null>(null);
  const [enCours, demarrer] = useTransition();

  const ajouter = () => {
    setErreur(null);
    if (!contact) return setErreur(t("partie.choisir_contact"));
    if (!role) return setErreur(t("partie.choisir_role"));
    demarrer(async () => {
      const r = await reponse(ajouterPartieAction({ affaireId, contactId: contact, role, societeId: societe || null, financement: financement || null }));
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- vue rendue aussi hors de Next (captures) : pas de routeur monte
      if (r.ok) window.location.assign(`/admin/affaires/${reference}`);
      else setErreur(t(`erreurs.${r.raison}`));
    });
  };

  return (
    <div className="k-stack" style={{ gap: 28 }}>
      <section className="k-section">
        <h2 className="k-h2">{t("partie.resultats")}</h2>
        {resultats.length === 0 ? <ListeVide cle="affaires.contacts" /> : null}
        {resultats.map((c) => (
          <label key={c.id} className="k-aff-choix">
            <input type="radio" name="contact" className="k-box" checked={contact === c.id} onChange={() => setContact(c.id)} />
            <span>
              <strong>{c.nom ?? t("commun.nom_illisible", { ref: c.reference })}</strong> · <span className="k-ref">{c.reference}</span>
              {c.societe ? ` · ${tl("types_contact.societe")}` : ""}
            </span>
          </label>
        ))}
      </section>

      <fieldset className="k-field" style={{ border: 0, padding: 0, margin: 0 }}>
        <legend className="k-lbl" style={{ marginBottom: 8 }}>{t("partie.role")}</legend>
        <div className="k-wrap">
          {ROLES.map((r) => (
            <label key={r.code} className="k-chip">
              <input type="radio" name="role" value={r.code} checked={role === r.code} onChange={() => setRole(r.code)} />
              {tl(`roles.${r.code}`)}
            </label>
          ))}
        </div>
      </fieldset>

      <div className="k-grid-fields">
        <label className="k-field">
          <span className="k-lbl">{t("partie.societe")}</span>
          <select className="k-select" value={societe} onChange={(e) => setSociete(e.target.value)}>
            <option value="">{t("partie.aucune_societe")}</option>
            {societes.map((s) => (
              <option key={s.id} value={s.id}>
                {[s.reference, s.nom].filter(Boolean).join(" · ")}
              </option>
            ))}
          </select>
          <span className="k-note">{t("partie.societe_aide")}</span>
        </label>
        <fieldset className="k-field" style={{ border: 0, padding: 0, margin: 0 }}>
          <legend className="k-lbl" style={{ marginBottom: 8 }}>{t("partie.financement")}</legend>
          <div className="k-wrap">
            {FINANCEMENTS.map((f) => (
              <label key={f.code} className="k-chip">
                <input type="radio" name="financement" value={f.code} checked={financement === f.code} onChange={() => setFinancement(f.code)} />
                {tl(`financements.${f.code}`)}
              </label>
            ))}
            <label className="k-chip">
              <input type="radio" name="financement" value="" checked={financement === ""} onChange={() => setFinancement("")} />
              {t("partie.financement_inconnu")}
            </label>
          </div>
        </fieldset>
      </div>

      <div className="k-wrap-lg">
        <BoutonFerme enCours={enCours}>
          <button type="button" className="k-btn k-btn-orange" onClick={ajouter} disabled={enCours}>
            {t(enCours ? "partie.ajout" : "partie.ajouter")}
          </button>
        </BoutonFerme>
        {erreur ? <p className="k-error" role="alert">{erreur}</p> : null}
      </div>
    </div>
  );
}
