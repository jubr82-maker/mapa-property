"use client";

// Documents exacts (11 dec. 2026) : section « Le bien » de l'affaire et
// fenetre des champs manquants (meme formulaire, `seulement` limite les
// champs affiches). Adresse exacte en 4 champs (code postal L-1234 et
// localite verifies au Luxembourg), compromis ou bail (signe le, prevu le),
// acte ou entree (le, au plus tard le), prix ou loyer, notaire. Chaque champ
// peut etre coche « inconnu pour l'instant » : le document ecrit alors
// « a preciser ». Tout est enregistre par enregistrerDetailsAffaireAction.
// Pack sans affaire (15 dec. 2026) : `surValider` remplace l'enregistrement
// (rien en base, la saisie part avec la creation du pack).
import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import type { TypeAffaire } from "@/lib/conformite/listes";
import { villesPourCode, type PlageCodePostal } from "@/lib/crm/fiche";
import { JOURS_NOTAIRE, joursAvant, type ChampUtile, type EtatCompromis, type PrecisionActe } from "@/lib/crm/affaire-details";
import { enregistrerDetailsAffaireAction, type SaisieDetails } from "../actions";
import { reponse } from "./commun";
import { DateField } from "@/components/ui/DateField";
import { BoutonFerme } from "@/components/admin/aide/BoutonFerme";

export type ValeursBien = {
  rue: string;
  code_postal: string;
  ville: string;
  pays: string;
  compromisEtat: EtatCompromis | "";
  dateCompromis: string;
  actePrecision: PrecisionActe | "";
  dateActe: string;
  prix: string;
  notaire: string;
  inconnus: ChampUtile[];
};

export type ListesAdresse = { pays: { code: string; nom: string }[]; codesPostaux: PlageCodePostal[]; villesLu: string[] };

const montantSaisi = (v: string) => Number(v.replace(/[\s\u00a0\u202f]/g, "").replace(",", "."));

/** Champ rempli dans la saisie (sans tenir compte de « inconnu »). */
export function champRempli(v: ValeursBien, c: ChampUtile): boolean {
  switch (c) {
    case "adresse":
      return !!(v.rue.trim() && v.code_postal.trim() && v.ville.trim() && v.pays);
    case "date_compromis":
      return !!v.dateCompromis;
    case "date_acte":
      return !!v.dateActe;
    case "prix":
      return !!v.prix.trim() && Number.isFinite(montantSaisi(v.prix));
    case "notaire":
      return !!v.notaire.trim();
  }
}

export function BienForm({
  affaireId,
  type,
  initial,
  listes,
  seulement,
  onEnregistre,
  onModifie,
  surValider,
}: {
  affaireId: string;
  type: TypeAffaire;
  initial: ValeursBien;
  listes: ListesAdresse;
  /** Fenetre des champs manquants : seulement ces champs, chacun obligatoire ou « inconnu ». */
  seulement?: ChampUtile[];
  onEnregistre?: () => void;
  onModifie?: (modifie: boolean) => void;
  /** Pack sans affaire : recoit la saisie au lieu de l'enregistrer ; renvoie un message d'erreur ou null. */
  surValider?: (v: ValeursBien) => Promise<string | null>;
}) {
  const t = useTranslations("admin_affaires");
  const [v, setV] = useState<ValeursBien>(initial);
  const [message, setMessage] = useState<{ ok: boolean; texte: string } | null>(null);
  const [enCours, demarrer] = useTransition();
  const vente = type === "vente";
  // Fenetre : la date de l'acte saisie a moins de 60 jours rend le notaire
  // necessaire (vente) ; il s'ajoute alors a la fenetre, sans attendre le refus du serveur.
  const notaireAjoute =
    !surValider && !!seulement && vente && seulement.includes("date_acte") && !seulement.includes("notaire") && !initial.notaire.trim() &&
    /^\d{4}-\d{2}-\d{2}$/.test(v.dateActe) && joursAvant(v.dateActe, new Date()) < JOURS_NOTAIRE;
  const montre = (c: ChampUtile) => (seulement ? seulement.includes(c) || (c === "notaire" && notaireAjoute) : c !== "notaire" || vente);
  const libelleChamp = (c: ChampUtile) => (c === "prix" ? t(vente ? "nouvelle.prix" : "nouvelle.loyer") : t(`bien.champ.${c}`));

  const maj = <K extends keyof ValeursBien>(k: K, x: ValeursBien[K]) => {
    setV((p) => ({ ...p, [k]: x }));
    setMessage(null);
    onModifie?.(true);
  };
  const basculeInconnu = (c: ChampUtile, oui: boolean) => maj("inconnus", oui ? [...new Set([...v.inconnus, c])] : v.inconnus.filter((x) => x !== c));

  const villesDuCp = v.pays === "LU" ? villesPourCode(listes.codesPostaux, v.code_postal) : [];
  const cpInconnu = v.pays === "LU" && !!v.code_postal.trim() && !villesDuCp.length;

  const enregistrer = () => {
    const champs = (["adresse", "date_compromis", "date_acte", "prix", "notaire"] as ChampUtile[]).filter(montre);
    if (seulement) {
      const vide = champs.find((c) => !champRempli(v, c) && !v.inconnus.includes(c));
      if (vide) {
        setMessage({ ok: false, texte: t("bien.remplir_ou_inconnu", { champ: libelleChamp(vide) }) });
        return;
      }
    }
    if (surValider) {
      const pour = { ...v, inconnus: v.inconnus.filter((c) => !champRempli(v, c)) };
      demarrer(async () => {
        const e = await surValider(pour).catch(() => t("bien.erreurs.echec"));
        if (e) {
          setMessage({ ok: false, texte: e });
          return;
        }
        onModifie?.(false);
        onEnregistre?.();
      });
      return;
    }
    const saisie: SaisieDetails = { affaireId };
    const vide = (s: string) => (s.trim() ? s.trim() : null);
    if (champs.includes("adresse")) saisie.adresse = { rue: vide(v.rue), code_postal: vide(v.code_postal), ville: vide(v.ville), pays: vide(v.pays) };
    if (champs.includes("date_compromis")) {
      saisie.dateCompromis = v.dateCompromis || null;
      saisie.compromisEtat = v.dateCompromis ? v.compromisEtat || "prevu" : null;
    }
    if (champs.includes("date_acte")) {
      saisie.dateActe = v.dateActe || null;
      saisie.actePrecision = v.dateActe ? v.actePrecision || "au_plus_tard" : null;
    }
    if (champs.includes("prix")) saisie.prix = v.prix.trim() || null;
    if (champs.includes("notaire")) saisie.notaire = vide(v.notaire);
    // « Inconnu » retire des qu'un champ est rempli.
    saisie.inconnus = v.inconnus.filter((c) => !champRempli(v, c));
    demarrer(async () => {
      const r = await reponse(enregistrerDetailsAffaireAction(saisie));
      if (!r.ok && r.raison === "reseau") {
        setMessage({ ok: false, texte: t("erreurs.reseau") });
      } else if (r.ok) {
        setMessage({ ok: true, texte: t("bien.enregistre") });
        onModifie?.(false);
        onEnregistre?.();
      } else {
        setMessage({ ok: false, texte: t(`bien.erreurs.${r.raison}`) });
      }
    });
  };

  const inconnu = (c: ChampUtile) => (
    <label className="k-check" style={{ display: "inline-flex", gap: 8, alignItems: "center", minHeight: 32 }}>
      <input type="checkbox" checked={v.inconnus.includes(c)} onChange={(e) => basculeInconnu(c, e.target.checked)} />
      <span>{t("bien.inconnu")}</span>
    </label>
  );

  return (
    <div className="k-stack" style={{ gap: 18 }}>
      {montre("adresse") ? (
        <fieldset className="k-field" style={{ border: 0, padding: 0, margin: 0 }}>
          <legend className="k-lbl" style={{ marginBottom: 8 }}>{t("bien.champ.adresse")}</legend>
          <div className="k-grid-fields">
            <label className="k-field">
              <span className="k-lbl">{t("bien.rue")}</span>
              <input className="k-input" maxLength={200} value={v.rue} autoComplete="off" onChange={(e) => maj("rue", e.target.value)} />
            </label>
            <label className="k-field">
              <span className="k-lbl">{t("bien.pays")}</span>
              <select className="k-input" value={v.pays} onChange={(e) => maj("pays", e.target.value)}>
                <option value="">{t("bien.choisir")}</option>
                {listes.pays.map((p) => (
                  <option key={p.code} value={p.code}>{p.nom}</option>
                ))}
              </select>
            </label>
            <label className="k-field">
              <span className="k-lbl">{t("bien.code_postal")}</span>
              <input
                className="k-input"
                maxLength={20}
                value={v.code_postal}
                placeholder={v.pays === "LU" ? "L-1234" : undefined}
                aria-invalid={cpInconnu || undefined}
                onChange={(e) => {
                  const x = e.target.value;
                  const vs = v.pays === "LU" ? villesPourCode(listes.codesPostaux, x) : [];
                  setV((p) => ({ ...p, code_postal: x, ville: vs.length === 1 ? vs[0] : vs.includes(p.ville) ? p.ville : vs.length ? "" : p.ville }));
                  setMessage(null);
                  onModifie?.(true);
                }}
              />
              {cpInconnu ? <span className="k-error">{t("bien.cp_inconnu")}</span> : null}
            </label>
            {v.pays === "LU" ? (
              <label className="k-field">
                <span className="k-lbl">{t("bien.localite")}</span>
                <select className="k-input" value={v.ville} onChange={(e) => maj("ville", e.target.value)}>
                  <option value="">{t("bien.choisir")}</option>
                  {(villesDuCp.length ? villesDuCp : listes.villesLu).map((x) => (
                    <option key={x} value={x}>{x}</option>
                  ))}
                </select>
              </label>
            ) : (
              <label className="k-field">
                <span className="k-lbl">{t("bien.localite")}</span>
                <input className="k-input" maxLength={120} value={v.ville} onChange={(e) => maj("ville", e.target.value)} />
              </label>
            )}
          </div>
          {inconnu("adresse")}
        </fieldset>
      ) : null}

      {montre("date_compromis") ? (
        <fieldset className="k-field" style={{ border: 0, padding: 0, margin: 0 }}>
          <legend className="k-lbl" style={{ marginBottom: 8 }}>{t(vente ? "bien.compromis" : "bien.bail")}</legend>
          <div className="k-wrap">
            {(["signe", "prevu"] as const).map((e) => (
              <label key={e} className="k-chip">
                <input type="radio" name={`compromis-${affaireId}`} checked={(v.compromisEtat || "prevu") === e} onChange={() => maj("compromisEtat", e)} />
                {t(`bien.etat.${e}`)}
              </label>
            ))}
            <DateField inputClassName="k-input" value={v.dateCompromis} ariaLabel={t(vente ? "bien.compromis" : "bien.bail")} onChange={(v) => maj("dateCompromis", v)} />
          </div>
          {inconnu("date_compromis")}
        </fieldset>
      ) : null}

      {montre("date_acte") ? (
        <fieldset className="k-field" style={{ border: 0, padding: 0, margin: 0 }}>
          <legend className="k-lbl" style={{ marginBottom: 8 }}>{t(vente ? "bien.acte" : "bien.entree")}</legend>
          <div className="k-wrap">
            {(["le", "au_plus_tard"] as const).map((e) => (
              <label key={e} className="k-chip">
                <input type="radio" name={`acte-${affaireId}`} checked={(v.actePrecision || "au_plus_tard") === e} onChange={() => maj("actePrecision", e)} />
                {t(`bien.precision.${e}`)}
              </label>
            ))}
            <DateField inputClassName="k-input" value={v.dateActe} ariaLabel={t(vente ? "bien.acte" : "bien.entree")} onChange={(v) => maj("dateActe", v)} />
          </div>
          {inconnu("date_acte")}
        </fieldset>
      ) : null}

      {montre("prix") || montre("notaire") ? (
        <div className="k-grid-fields">
          {montre("prix") ? (
            <label className="k-field">
              <span className="k-lbl">{t(vente ? "nouvelle.prix" : "nouvelle.loyer")}</span>
              <input className="k-input" inputMode="decimal" maxLength={20} value={v.prix} onChange={(e) => maj("prix", e.target.value)} />
              {inconnu("prix")}
            </label>
          ) : null}
          {montre("notaire") ? (
            <label className="k-field">
              <span className="k-lbl">{t("nouvelle.notaire")}</span>
              <input className="k-input" maxLength={200} autoComplete="off" value={v.notaire} onChange={(e) => maj("notaire", e.target.value)} />
              <span className="k-note">{t("nouvelle.notaire_aide")}</span>
              {inconnu("notaire")}
            </label>
          ) : null}
        </div>
      ) : null}

      <div className="k-wrap-lg">
        <BoutonFerme enCours={enCours}>
        <button type="button" className="k-btn k-btn-orange" disabled={enCours} onClick={enregistrer}>
          {t(enCours ? (surValider ? "bien.creation_pack" : "bien.enregistrement") : surValider ? "bien.creer_pack" : seulement ? "bien.enregistrer_et_creer" : "bien.enregistrer")}
        </button>
        </BoutonFerme>
        {message ? (
          <p className={message.ok ? "k-ok" : "k-error"} role={message.ok ? "status" : "alert"} style={{ margin: 0 }}>
            {message.texte}
          </p>
        ) : null}
      </div>
    </div>
  );
}
