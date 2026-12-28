"use client";

// Ajouter une publication au calendrier (D3, 27 dec. 2026). Le mode suit le
// format : une story avec le sticker Quiz se publie a la main dans Instagram.
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { BoutonFerme } from "@/components/admin/aide/BoutonFerme";
import { ErreurExpliquee } from "@/components/admin/aide/ErreurExpliquee";
import { DateField } from "@/components/ui/DateField";
import type { FormatPublication } from "@/lib/quiz/quiz";
import { ajouterPublicationAction } from "../actions";

const FORMATS: FormatPublication[] = ["story_quiz", "story_fin", "carrousel", "reel"];
const HEURES = Array.from({ length: 34 }, (_, i) => `${String(6 + Math.floor(i / 2)).padStart(2, "0")}:${i % 2 ? "30" : "00"}`);

export function Ajout({ quiz, jour, disponible }: { quiz: { id: string; titre: string; valide: boolean }[]; jour: string; disponible: boolean }) {
  const t = useTranslations("admin_semaine");
  const tq = useTranslations("admin_quiz");
  const router = useRouter();
  const depart = { titre: "", quiz_id: "", format: "story_quiz" as FormatPublication, langue: "fr", mode: "instagram_main", jour, heure: "18:00" };
  const [s, setS] = useState(depart);
  const [message, setMessage] = useState<{ ok: boolean; texte: string; refus?: boolean } | null>(null);
  const [enCours, demarrer] = useTransition();
  const mettre = (x: Partial<typeof depart>) => {
    setS((v) => ({ ...v, ...x }));
    setMessage(null);
  };
  return (
    <details className="kn-bloc">
      <summary className="kn-h2" style={{ cursor: "pointer", minHeight: 44 }}>{t("ajouter")}</summary>
      <form
        className="kn-pile"
        style={{ marginTop: 14 }}
        onSubmit={(e) => {
          e.preventDefault();
          demarrer(async () => {
            const r = await ajouterPublicationAction({ ...s, quiz_id: s.quiz_id || null }).catch(() => ({ ok: false as const, erreur: "enregistrement" as const }));
            setMessage(r.ok ? { ok: true, texte: t("ajoutee") } : { ok: false, texte: t(`erreur_${r.erreur}`), refus: r.erreur === "valeurs" });
            if (r.ok) {
              setS(depart);
              router.refresh();
            }
          });
        }}
      >
        <div className="kn-champs">
          <label className="kn-champ">{t("quiz")}
            <select className="kn-saisie" value={s.quiz_id} onChange={(e) => mettre({ quiz_id: e.target.value })}>
              <option value="">{t("sans_quiz")}</option>
              {quiz.map((q) => <option key={q.id} value={q.id}>{q.valide ? q.titre : t("option_brouillon", { titre: q.titre })}</option>)}
            </select>
          </label>
          <label className="kn-champ">{t(s.quiz_id ? "nom_facultatif" : "nom")}
            <input className="kn-saisie" maxLength={120} required={!s.quiz_id} value={s.titre} onChange={(e) => mettre({ titre: e.target.value })} />
          </label>
          <label className="kn-champ">{tq("format")}
            <select className="kn-saisie" value={s.format} onChange={(e) => { const format = e.target.value as FormatPublication; mettre({ format, mode: format === "story_quiz" ? "instagram_main" : "business_suite" }); }}>
              {FORMATS.map((f) => <option key={f} value={f}>{tq(`format_${f}`)}</option>)}
            </select>
          </label>
          <label className="kn-champ">{tq("langue")}
            <select className="kn-saisie" value={s.langue} onChange={(e) => mettre({ langue: e.target.value })}>
              {["fr", "en", "de"].map((l) => <option key={l} value={l}>{tq(`langue_${l}`)}</option>)}
            </select>
          </label>
          <label className="kn-champ">{t("mode")}
            <select className="kn-saisie" value={s.mode} onChange={(e) => mettre({ mode: e.target.value })}>
              {["instagram_main", "business_suite"].map((m) => <option key={m} value={m}>{t(`mode_${m}`)}</option>)}
            </select>
          </label>
          <div className="kn-champ"><span>{t("jour")}</span><DateField value={s.jour} onChange={(v) => mettre({ jour: v })} required ariaLabel={t("jour")} inputClassName="kn-saisie" /></div>
          <label className="kn-champ">{t("heure")}
            <select className="kn-saisie" value={s.heure} onChange={(e) => mettre({ heure: e.target.value })}>
              {HEURES.map((h) => <option key={h} value={h}>{h}</option>)}
            </select>
          </label>
        </div>
        <div className="kn-rang"><BoutonFerme ferme={!disponible} cle="reseaux.semaine_sql72" enCours={enCours}><button type="submit" className="kn-btn" disabled={enCours || !disponible}>{t("ajouter_bouton")}</button></BoutonFerme></div>
        {message ? <p className={message.ok ? "kn-fort" : "kn-bandeau kn-bandeau-alerte"} role={message.ok ? "status" : "alert"}>{message.texte}{message.refus ? <ErreurExpliquee cle="reseaux.ajout" suite /> : null}</p> : null}
      </form>
    </details>
  );
}
