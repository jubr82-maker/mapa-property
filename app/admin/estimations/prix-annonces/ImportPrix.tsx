"use client";

// Formulaire d'import des prix annonces (25 dec. 2026) : lire, verifier, enregistrer.
import { DateField } from "@/components/ui/DateField";
import { useRef, useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { BoutonFerme } from "@/components/admin/aide/BoutonFerme";
import { ErreurExpliquee } from "@/components/admin/aide/ErreurExpliquee";
import { formatPrice } from "@/lib/format/numbers";
import { importerPrixAction, type Retour } from "./actions";
import { NomPropre, TexteEntier } from "@/components/ui/NomPropre";

export function ImportPrix() {
  const t = useTranslations("admin_prix_annonces");
  const form = useRef<HTMLFormElement>(null);
  const [r, setR] = useState<Retour | null>(null);
  const [enCours, demarrer] = useTransition();
  const lancer = (enregistrer: boolean) => {
    if (!form.current?.reportValidity()) return;
    const f = new FormData(form.current);
    if (enregistrer) f.set("enregistrer", "oui");
    demarrer(async () => setR(await importerPrixAction(f).catch(() => ({ ok: false as const, erreur: "echec" }))));
  };
  const prix = (n: number | null) => (n === null ? t("non_publie") : formatPrice(n, "fr"));
  return (
    <form ref={form} className="ks-form" onSubmit={(e) => { e.preventDefault(); lancer(false); }} onChange={() => setR(null)}>
      <label className="k-field"><span className="k-lbl"><TexteEntier texte={t("fichier")} /></span><input className="k-input" type="file" name="fichier" accept=".xlsx,.csv" required /></label>
      <label className="k-field"><span className="k-lbl">{t("type")}</span>
        <select className="k-select" name="type" defaultValue="maison"><option value="maison">{t("type_maison")}</option><option value="appartement">{t("type_appartement")}</option></select>
      </label>
      <label className="k-field"><span className="k-lbl">{t("periode")}</span><input className="k-input" name="periode" placeholder={t("periode_exemple")} minLength={4} maxLength={40} required /></label>
      <div className="k-field"><span className="k-lbl">{t("publie_le")}</span><DateField name="publie_le" required ariaLabel={t("publie_le")} /></div>
      <div className="ks-actions">
        <BoutonFerme enCours={enCours}>
          <button type="submit" className="k-btn k-btn-ghost" disabled={enCours}>{t("verifier")}</button>
        </BoutonFerme>
        <BoutonFerme ferme={!r?.ok || r.enregistre} cle={r?.ok ? "estimations.import_deja_enregistre" : "estimations.import_pas_lu"} enCours={enCours}>
          <button type="button" className="k-btn" disabled={enCours || !r?.ok || r.enregistre} onClick={() => lancer(true)}>{t("enregistrer")}</button>
        </BoutonFerme>
      </div>
      {r && !r.ok ? <p className="k-error" role="alert">{t(`erreur_${r.erreur}`)}{r.erreur === "fichier" || r.erreur === "colonnes" || r.erreur === "aucune_commune" ? <ErreurExpliquee cle="estimations.import" suite /> : null}</p> : null}
      {r?.ok ? (
        <div style={{ alignSelf: "stretch" }}>
          <p className={r.enregistre ? "k-success" : "k-sub"} role="status">{t(r.enregistre ? "enregistre" : "apercu", { n: r.lignes.length })}</p>
          {r.inconnues.length ? <p className="k-note">{t("inconnues", { liste: r.inconnues.join(", ") })}</p> : null}
          <ul className="ks-liste">
            {r.lignes.map((l) => (
              <li key={l.commune}><strong><NomPropre texte={l.commune} /></strong><span>{t("ligne", { nouveau: prix(l.prix_m2), actuel: prix(l.actuel) })}</span></li>
            ))}
          </ul>
        </div>
      ) : null}
    </form>
  );
}
