"use client";

// Images, apercu anime du Reel et textes d'un quiz (D2, 27 dec. 2026).
// L'apercu ne demarre jamais seul et peut se parcourir scene par scene.
import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { BoutonFerme } from "@/components/admin/aide/BoutonFerme";
import { DUREES_REEL, PIECES_DE, taillePiece, type FormatPublication, type LangueQuiz, type Piece, type textesACopier } from "@/lib/quiz/quiz";

type Textes = ReturnType<typeof textesACopier>;
const FORMATS = Object.keys(PIECES_DE) as FormatPublication[];
const SCENES = PIECES_DE.reel;

export function Visuels({ id, code, valide, langues, textes }: { id: string; code: string; valide: boolean; langues: LangueQuiz[]; textes: Partial<Record<LangueQuiz, Textes>> }) {
  const t = useTranslations("admin_quiz");
  const [langue, setLangue] = useState<LangueQuiz>(langues[0]);
  const [format, setFormat] = useState<FormatPublication>("story_quiz");
  const [copie, setCopie] = useState<{ cle: string; ok: boolean } | null>(null);
  const src = (p: Piece) => `/admin/reseaux/quiz/${id}/image/${langue}/${p}`;
  const x = textes[langue]!;
  const copier = async (cle: string, texte: string) => {
    try {
      await navigator.clipboard.writeText(texte);
      setCopie({ cle, ok: true });
    } catch {
      setCopie({ cle, ok: false });
    }
  };
  return (
    <>
      <section className="kn-bloc">
        <h2 className="kn-h2">{t("images")}</h2>
        <p className="kn-note">{t(valide ? "images_aide" : "images_brouillon")}</p>
        <div className="kn-rang" role="group" aria-label={t("langue")}>
          {langues.map((l) => <button key={l} type="button" className={`kn-btn${l === langue ? "" : " kn-btn-2"}`} aria-pressed={l === langue} onClick={() => setLangue(l)}>{t(`langue_${l}`)}</button>)}
        </div>
        <div className="kn-rang" role="group" aria-label={t("format")}>
          {FORMATS.map((f) => <button key={f} type="button" className={`kn-btn${f === format ? "" : " kn-btn-2"}`} aria-pressed={f === format} onClick={() => setFormat(f)}>{t(`format_${f}`)}</button>)}
        </div>
        <p className="kn-note">{t(`aide_${format}`)}</p>
        <ul className="kn-images">
          {PIECES_DE[format].map((p, i) => (
            <li key={p} className="kn-pile">
              {/* eslint-disable-next-line @next/next/no-img-element -- image generee par l'admin, jamais optimisee */}
              <img src={src(p)} alt={t("image_alt", { n: i + 1 })} {...taillePiece(p)} loading="lazy" />
              <a className="kn-btn kn-btn-2" href={src(p)} download={`mapa-property-${code}-${langue}-${p}.png`}>{t("telecharger", { n: i + 1 })}</a>
            </li>
          ))}
        </ul>
        {format === "reel" ? <ApercuReel key={langue} src={src} /> : null}
      </section>
      <section className="kn-bloc">
        <h2 className="kn-h2">{t("textes")}</h2>
        <div className="kn-lignes">
          {(Object.keys(x) as (keyof Textes)[]).map((cle) => (
            <div key={cle} className="kn-longue">
              <div>
                <p className="kn-fort">{t(`texte_${cle}`)}</p>
                <p lang={langue} style={{ whiteSpace: "pre-line" }}>{x[cle]}</p>
                {copie?.cle === cle ? <p className="kn-note" role="status">{t(copie.ok ? "copie" : "copie_impossible")}</p> : null}
              </div>
              <p className="kn-valeur"><button type="button" className="kn-btn kn-btn-2" aria-label={t("copier_quoi", { quoi: t(`texte_${cle}`) })} onClick={() => copier(cle, x[cle])}>{t("copier")}</button></p>
            </div>
          ))}
        </div>
      </section>
    </>
  );
}

function ApercuReel({ src }: { src: (p: Piece) => string }) {
  const t = useTranslations("admin_quiz");
  const [n, setN] = useState(0);
  const [lecture, setLecture] = useState(false);
  useEffect(() => {
    if (!lecture) return;
    const id = window.setTimeout(() => {
      if (n + 1 < SCENES.length) setN(n + 1);
      else setLecture(false);
    }, DUREES_REEL[n] * 1000);
    return () => window.clearTimeout(id);
  }, [lecture, n]);
  const aller = (d: number) => {
    setLecture(false);
    setN((v) => Math.min(SCENES.length - 1, Math.max(0, v + d)));
  };
  return (
    <div className="kn-pile">
      <h3 className="kn-h3">{t("reel_apercu")}</h3>
      <p className="kn-note">{t("reel_aide")}</p>
      <div style={{ width: "min(100%, 280px)" }}>
        {/* Toutes les scenes sont chargees d'avance : une seule est montree. */}
        {SCENES.map((p, i) => (
          // eslint-disable-next-line @next/next/no-img-element -- image generee par l'admin, jamais optimisee
          <img key={p} src={src(p)} alt={i === n ? t("image_alt", { n: i + 1 }) : ""} hidden={i !== n} className="kn-apparait" width={1080} height={1920} style={{ display: i === n ? "block" : "none", width: "100%", height: "auto", borderRadius: 10 }} />
        ))}
      </div>
      <p className="kn-note" role="status">{t("scene", { n: n + 1, total: SCENES.length, s: DUREES_REEL[n] })}</p>
      <BoutonFerme className="ka-ferme-large" ferme={n === 0 || n === SCENES.length - 1} cle={n === 0 ? "reseaux.reel_debut" : "reseaux.reel_fin"}>
      <span className="kn-rang">
        <button type="button" className="kn-btn" onClick={() => { if (!lecture && n === SCENES.length - 1) setN(0); setLecture(!lecture); }}>{t(lecture ? "pause" : "lire")}</button>
        <button type="button" className="kn-btn kn-btn-2" disabled={n === 0} onClick={() => aller(-1)}>{t("precedente")}</button>
        <button type="button" className="kn-btn kn-btn-2" disabled={n === SCENES.length - 1} onClick={() => aller(1)}>{t("suivante")}</button>
      </span>
      </BoutonFerme>
    </div>
  );
}
