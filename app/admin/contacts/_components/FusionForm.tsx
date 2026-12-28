"use client";

// Chantier 2B (dec. 2026) : choix ligne par ligne de la valeur a garder,
// puis « Fusionner en une seule fiche » ou « Ce sont deux personnes
// différentes » (maquette 3). Actions serveur gardees.
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { BoutonFerme } from "@/components/admin/aide/BoutonFerme";
import { ErreurExpliquee } from "@/components/admin/aide/ErreurExpliquee";
import { ecarterDoublonAction, fusionnerAction } from "../actions";
import { erreur } from "./format";

export type LigneComparaison = { champ: string; libelle: string; a: string; b: string; diff: boolean };

export function FusionForm({ a, b, lignes, desactive = false }: { a: string; b: string; lignes: LigneComparaison[]; desactive?: boolean }) {
  const t = useTranslations("admin_contacts");
  const router = useRouter();
  const [choix, setChoix] = useState<Record<string, "a" | "b">>(() => Object.fromEntries(lignes.map((l) => [l.champ, !l.a && l.b ? "b" : "a"])));
  const [message, setMessage] = useState<string | null>(null);
  const [enCours, demarrer] = useTransition();

  const fusionner = () =>
    demarrer(async () => {
      setMessage(null);
      const r = await fusionnerAction({ a, b, choix }).catch(() => ({ ok: false as const, erreur: "inconnue" }));
      if (!r.ok) {
        setMessage(erreur(t, r.erreur));
        return;
      }
      router.push(`/admin/contacts/${r.reference}`);
      router.refresh();
    });
  const ecarter = () =>
    demarrer(async () => {
      setMessage(null);
      const r = await ecarterDoublonAction({ a, b }).catch(() => ({ ok: false as const, erreur: "inconnue" }));
      if (!r.ok) {
        setMessage(erreur(t, r.erreur));
        return;
      }
      router.push("/admin/contacts/doublons");
      router.refresh();
    });

  return (
    <>
      <div>
        {lignes.map((l) => (
          <fieldset key={l.champ} className="kc-cmp kc-cmp-ligne">
            <legend className="kc-sr">{l.libelle}</legend>
            <span className="k-lbl" style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
              {l.libelle}
              {l.diff ? <span className="k-diff">{t("differe")}</span> : null}
            </span>
            {(["a", "b"] as const).map((cote) => (
              <label key={cote} className="kc-opt">
                <input type="radio" name={l.champ} checked={choix[l.champ] === cote} onChange={() => setChoix((p) => ({ ...p, [l.champ]: cote }))} />
                {(cote === "a" ? l.a : l.b) || t("vide")}
              </label>
            ))}
          </fieldset>
        ))}
      </div>
      {message ? <p className="k-error" role="status">{message}<ErreurExpliquee cle="contacts.fusion" suite /></p> : null}
      <div className="k-wrap-lg" style={{ paddingTop: 8 }}>
        <BoutonFerme ferme={desactive} cle="contacts.reglage_absent" enCours={enCours}>
        <button type="button" className="k-btn k-btn-lg" style={{ fontSize: 15, minHeight: 48 }} disabled={enCours || desactive} onClick={fusionner}>
          {t("fusionner")}
        </button>
        </BoutonFerme>
        <BoutonFerme enCours={enCours}>
        <button type="button" className="k-btn k-btn-ghost k-btn-lg" style={{ fontSize: 15, minHeight: 48 }} disabled={enCours} onClick={ecarter}>
          {t("deux_personnes")}
        </button>
        </BoutonFerme>
        <span className="k-note" style={{ fontSize: 14 }}>{t("fusion_30_jours")}</span>
      </div>
    </>
  );
}
