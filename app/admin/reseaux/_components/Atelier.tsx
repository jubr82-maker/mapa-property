"use client";

// Atelier d'une publication (25 dec. 2026) : langue, format, images, texte,
// date, validation. Partager, enregistrer et copier restent fermes tant que
// Julien n'a pas valide. Le partage est celui du telephone : aucun compte.
import { DateField } from "@/components/ui/DateField";
import { useEffect, useRef, useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import type { Format, Langue } from "@/lib/reseaux/catalogue";
import type { Geste, Statut } from "@/lib/reseaux/publications";
import { publicationAction } from "../actions";
import { fabriquerFilm } from "./film";
import { TexteEntier } from "@/components/ui/NomPropre";
import { BoutonFerme } from "@/components/admin/aide/BoutonFerme";
import { ErreurExpliquee } from "@/components/admin/aide/ErreurExpliquee";
import { StatutExplique } from "@/components/admin/aide/StatutExplique";

type Textes = { legende: string; slides: string[]; lien: string; court: string; sondage: { question: string; reponses: string[] } | null };
type Props = { cle: string; statut: Statut; prevue: string | null; formats: Format[]; film: boolean; langues: Record<Langue, Textes> };
const TAILLE: Record<Format, [number, number]> = { portrait: [1080, 1350], story: [1080, 1920] };

export function Atelier({ cle, statut, prevue, formats, film, langues }: Props) {
  const t = useTranslations("admin_reseaux");
  const [langue, setLangue] = useState<Langue>("fr");
  const [format, setFormat] = useState<Format>(formats[0]);
  const [textes, setTextes] = useState(() => Object.fromEntries(Object.entries(langues).map(([l, x]) => [l, x.legende])) as Record<Langue, string>);
  const [fichiers, setFichiers] = useState<{ de: string; f: File[] } | null>(null);
  const [message, setMessage] = useState<{ ok: boolean; texte: string; refus?: boolean } | null>(null);
  const [filmPret, setFilmPret] = useState<{ de: string; f: File; url: string } | null>(null);
  const [filmEnCours, setFilmEnCours] = useState(false);
  const toile = useRef<HTMLCanvasElement>(null);
  const [enCours, demarrer] = useTransition();
  const valide = statut !== "a_valider";
  const x = langues[langue];
  const url = (n: number) => `/admin/reseaux/image/${cle}/${langue}/${format}/${n}`;
  const choix = `${langue}|${format}`;
  const nb = x.slides.length;
  // Texte change mais pas enregistre (donc pas revalide) : ni partage ni copie.
  const modifie = textes[langue].replace(/\r\n/g, "\n").trim() !== x.legende;

  // Images preparees d'avance : l'iPhone n'ouvre le partage que juste apres l'appui.
  useEffect(() => {
    if (!valide) return;
    let actif = true;
    Promise.all(Array.from({ length: nb }, async (_, n) => {
      const r = await fetch(`/admin/reseaux/image/${cle}/${langue}/${format}/${n}`);
      if (!r.ok) throw new Error("image");
      return new File([await r.blob()], `mapa-property-${cle}-${langue}-${n + 1}.png`, { type: "image/png" });
    })).then((f) => { if (actif) setFichiers({ de: `${langue}|${format}`, f }); }).catch(() => { if (actif) setMessage({ ok: false, texte: t("erreur_images") }); });
    return () => { actif = false; };
  }, [valide, cle, langue, format, nb, t]);
  useEffect(() => () => { if (filmPret) URL.revokeObjectURL(filmPret.url); }, [filmPret]);

  // L'ecran reste en place apres un enregistrement (IA94) : une validation retiree referme tout.
  const prets = valide && fichiers?.de === choix ? fichiers.f : null;
  const filmActuel = valide && filmPret?.de === choix ? filmPret : null;
  const agir = (g: Geste, bon: string) => demarrer(async () => {
    const r = await publicationAction(cle, g).catch(() => ({ ok: false as const, erreur: "echec" }));
    setMessage(r.ok ? { ok: true, texte: bon } : { ok: false, texte: t(`erreur_${r.erreur}`), refus: r.erreur === "invalide" });
  });
  const partager = async (f: File[]) => {
    if (!navigator.canShare?.({ files: f })) { setMessage({ ok: false, texte: t("partage_absent") }); return; }
    try { await navigator.share({ files: f, text: x.legende }); } catch (e) { if ((e as Error).name !== "AbortError") setMessage({ ok: false, texte: t("partage_absent") }); }
  };
  const enregistrer = (f: File[]) => f.forEach((x, i) => setTimeout(() => {
    const u = URL.createObjectURL(x);
    const a = document.createElement("a");
    a.href = u; a.download = x.name; a.click();
    setTimeout(() => URL.revokeObjectURL(u), 10_000);
  }, i * 400));
  const copier = async (texte: string) => {
    try { await navigator.clipboard.writeText(texte); setMessage({ ok: true, texte: t("copie") }); } catch { setMessage({ ok: false, texte: t("copie_impossible") }); }
  };
  const faireFilm = async () => {
    if (!prets || !toile.current) return;
    setFilmEnCours(true);
    const f = await fabriquerFilm(prets, toile.current).catch(() => null);
    setFilmEnCours(false);
    if (f) setFilmPret({ de: choix, f, url: URL.createObjectURL(f) });
    else setMessage({ ok: false, texte: t("film_impossible") });
  };

  return (
    <>
      <section className="k-section">
        <p className={`k-band ${valide ? "k-band-vert" : "k-band-jaune"}`}>{t(`statut_${statut}`)}. {t(valide ? "valide_aide" : "a_valider_aide")}</p>
        <p><StatutExplique statut={`reseaux.${statut}`}><strong>{t(`statut_${statut}`)}</strong></StatutExplique></p>
        <BoutonFerme className="ka-ferme-large" enCours={enCours}>
        <span className="ks-actions">
          {statut === "a_valider" ? <button type="button" className="k-btn k-btn-lg k-btn-orange" disabled={enCours} onClick={() => agir({ type: "valider" }, t("fait_valider"))}>{t("valider")}</button> : null}
          {statut === "validee" ? <button type="button" className="k-btn" disabled={enCours} onClick={() => agir({ type: "publiee" }, t("fait_publiee"))}>{t("marquer_publiee")}</button> : null}
          {valide ? <button type="button" className="k-btn k-btn-ghost" disabled={enCours} onClick={() => agir({ type: "retirer" }, t("fait_retirer"))}>{t("retirer")}</button> : null}
        </span>
        </BoutonFerme>
        {message ? <p className={message.ok ? "k-success" : "k-error"} role="status">{message.texte}{message.refus ? <ErreurExpliquee cle="reseaux.texte_ou_date" suite /> : null}</p> : null}
      </section>
      <section className="k-section">
        <div className="kp-onglets" role="group" aria-label={t("langue")}>
          {(Object.keys(langues) as Langue[]).map((l) => <button key={l} type="button" aria-pressed={l === langue} className={`k-btn k-btn-sm ${l === langue ? "" : "k-btn-ghost"}`} onClick={() => { setLangue(l); setMessage(null); }}>{t(`langue_${l}`)}</button>)}
        </div>
        {formats.length > 1 ? (
          <div className="kp-onglets" role="group" aria-label={t("format")}>
            {formats.map((f) => <button key={f} type="button" aria-pressed={f === format} className={`k-btn k-btn-sm ${f === format ? "" : "k-btn-ghost"}`} onClick={() => { setFormat(f); setMessage(null); }}>{t(`format_${f}`)}</button>)}
          </div>
        ) : null}
        {langue === "lb" ? <p className="k-band k-band-orange">{t("a_relire")}</p> : null}
        <ul className="kp-images">
          {x.slides.map((alt, n) => (
            // eslint-disable-next-line @next/next/no-img-element -- image generee par l'admin, jamais optimisee
            <li key={`${choix}${n}`}><img src={url(n)} alt={alt} width={TAILLE[format][0]} height={TAILLE[format][1]} /></li>
          ))}
        </ul>
        <BoutonFerme className="ka-ferme-large" ferme={!valide || modifie || !prets} cle={!valide ? "reseaux.validation" : modifie ? "reseaux.texte_modifie" : "reseaux.images"}>
        <span className="ks-actions">
          <button type="button" className="k-btn k-btn-lg" disabled={!prets || modifie} onClick={() => prets && !modifie && partager(prets)}>{t("partager")}</button>
          <button type="button" className="k-btn k-btn-ghost" disabled={!prets} onClick={() => prets && enregistrer(prets)}>{t("enregistrer_images")}</button>
          <button type="button" className="k-btn k-btn-ghost" disabled={!valide || modifie} onClick={() => copier(x.legende)}>{t("copier")}</button>
        </span>
        </BoutonFerme>
      </section>
      {film ? (
        <section className="k-section">
          <h2 className="k-h2">{t("film")}</h2>
          <p className="k-sub">{t(format === "story" ? "film_aide" : "film_story")}</p>
          <canvas ref={toile} hidden />
          {filmActuel ? <video className="kp-film" src={filmActuel.url} width={1080} height={1920} controls muted playsInline /> : null}
          <div className="ks-actions">
            <BoutonFerme ferme={!prets || format !== "story"} cle={!valide ? "reseaux.validation" : format !== "story" ? "reseaux.format_story" : "reseaux.images"} enCours={filmEnCours}>
              <button type="button" className="k-btn k-btn-ghost" disabled={!prets || format !== "story" || filmEnCours} onClick={faireFilm}>{t(filmEnCours ? "film_en_cours" : "film_creer")}</button>
            </BoutonFerme>
            {filmActuel ? <button type="button" className="k-btn" onClick={() => partager([filmActuel.f])}>{t("film_partager")}</button> : null}
            {filmActuel ? <button type="button" className="k-btn k-btn-ghost" onClick={() => enregistrer([filmActuel.f])}>{t("film_enregistrer")}</button> : null}
          </div>
        </section>
      ) : null}
      {x.sondage ? (
        <section className="k-section">
          <h2 className="k-h2">{t("sondage")}</h2>
          <p className="k-sub"><TexteEntier texte={t("sondage_aide")} /></p>
          <dl className="k-kv">
            <dt>{t("sondage_question")}</dt><dd>{x.sondage.question}</dd>
            <dt>{t("sondage_reponses")}</dt><dd>{x.sondage.reponses.join(" / ")}</dd>
          </dl>
        </section>
      ) : null}
      <section className="k-section">
        <form className="ks-form" onSubmit={(e) => { e.preventDefault(); agir({ type: "texte", langue, texte: textes[langue] }, t("fait_texte")); }}>
          <label className="k-field"><span className="k-lbl">{t("texte")}</span><textarea className="k-ta" rows={11} maxLength={2200} value={textes[langue]} onChange={(e) => setTextes({ ...textes, [langue]: e.target.value })} /></label>
          <p className="k-note">{t("texte_aide")}</p>
          <BoutonFerme enCours={enCours}><button type="submit" className="k-btn" disabled={enCours}>{t("enregistrer_texte")}</button></BoutonFerme>
        </form>
      </section>
      <section className="k-section">
        <form className="ks-form" onSubmit={(e) => { e.preventDefault(); const d = String(new FormData(e.currentTarget).get("date") ?? ""); agir({ type: "date", date: d || null }, t("fait_date")); }}>
          <div className="k-field"><span className="k-lbl">{t("date")}</span><DateField key={prevue ?? ""} name="date" defaultValue={prevue ?? ""} ariaLabel={t("date")} /></div>
          <p className="k-note">{t(film ? "date_paire" : "date_aide")}</p>
          <BoutonFerme enCours={enCours}><button type="submit" className="k-btn" disabled={enCours}>{t("enregistrer_date")}</button></BoutonFerme>
        </form>
      </section>
      <section className="k-section">
        <h2 className="k-h2"><TexteEntier texte={t("lien")} /></h2>
        <p className="k-sub" style={{ overflowWrap: "anywhere" }}>{x.lien}</p>
        <p className="k-sub" style={{ overflowWrap: "anywhere" }}>{t("lien_court", { lien: x.court })}</p>
        <BoutonFerme className="ka-ferme-large" ferme={!valide} cle="reseaux.liens">
          <span className="ks-actions">
            <button type="button" className="k-btn k-btn-ghost" disabled={!valide} onClick={() => copier(x.lien)}>{t("copier_lien")}</button>
            <button type="button" className="k-btn k-btn-ghost" disabled={!valide} onClick={() => copier(x.court)}>{t("copier_lien_court")}</button>
          </span>
        </BoutonFerme>
      </section>
    </>
  );
}
