"use client";

// Import d'un fichier de prix par commune (A4, 27 dec. 2026) : lire, regarder
// l'apercu, puis enregistrer.
import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { formatPrice } from "@/lib/format/numbers";
import { NomPropre, TexteEntier } from "@/components/ui/NomPropre";
import { BoutonFerme } from "@/components/admin/aide/BoutonFerme";
import { importerPrixOfficielsAction, type RetourImport } from "../actions";

export function ImportOfficiel({ disponible }: { disponible: boolean }) {
  const t = useTranslations("admin_prix");
  const router = useRouter();
  const form = useRef<HTMLFormElement>(null);
  const [r, setR] = useState<RetourImport | null>(null);
  const [genre, setGenre] = useState("appartement");
  const [enCours, demarrer] = useTransition();
  const lancer = (enregistrer: boolean) => {
    if (!form.current?.reportValidity()) return;
    const f = new FormData(form.current);
    if (enregistrer) f.set("enregistrer", "oui");
    demarrer(async () => {
      const x = await importerPrixOfficielsAction(f).catch(() => ({ ok: false as const, erreur: "enregistrement" }));
      setR(x);
      if (x.ok && x.enregistre) router.refresh();
    });
  };
  const terrain = genre === "terrain";
  return (
    <form ref={form} className="kn-bloc" onSubmit={(e) => { e.preventDefault(); lancer(false); }} onChange={() => setR(null)}>
      <h2 className="kn-h2">{t("import_titre")}</h2>
      <p className="kn-note"><TexteEntier texte={t("import_aide")} /></p>
      <div className="kn-champs">
        <label className="kn-champ">{t("fichier")}<input className="kn-saisie" type="file" name="fichier" accept=".csv,.xlsx" required /></label>
        <label className="kn-champ">{t("genre")}
          <select className="kn-saisie" name="genre" value={genre} onChange={(e) => setGenre(e.target.value)}>
            {(["appartement", "vefa", "maison", "terrain"] as const).map((g) => <option key={g} value={g}>{t(`genre_${g}`)}</option>)}
          </select>
        </label>
        <label className="kn-champ">{t("periode")}<input className="kn-saisie" name="periode" placeholder={t("periode_exemple")} minLength={4} maxLength={80} required /></label>
        <label className="kn-champ">{t("source")}<input className="kn-saisie" name="source" defaultValue="Observatoire de l'Habitat" minLength={4} maxLength={200} required /></label>
      </div>
      {genre === "maison" ? <p className="kn-bandeau" role="status">{t("import_maison_alerte")}</p> : null}
      <div className="kn-rang">
        <BoutonFerme enCours={enCours}>
          <button type="submit" className="kn-btn kn-btn-2" disabled={enCours}>{t("verifier")}</button>
        </BoutonFerme>
        <BoutonFerme ferme={!disponible || !r?.ok || r.enregistre} cle={!disponible ? "prix.base" : r?.ok ? "prix.deja_enregistre" : "prix.a_verifier"} enCours={enCours}>
          <button type="button" className="kn-btn" disabled={enCours || !disponible || !r?.ok || r.enregistre} onClick={() => lancer(true)}>{t("import_enregistrer")}</button>
        </BoutonFerme>
      </div>
      {r && !r.ok ? <p className="kn-bandeau kn-bandeau-alerte" role="alert">{t(`erreur_${r.erreur}`)}</p> : null}
      {r?.ok ? (
        <>
          <p className="kn-fort" role="status">{t(r.enregistre ? "import_fait" : "import_apercu", { n: r.lecture.lignes.length, colonne: r.lecture.colonne })}</p>
          {r.lecture.sansPrix ? <p className="kn-note">{t("import_sans_prix", { n: r.lecture.sansPrix })}</p> : null}
          {r.lecture.inconnues.length ? <p className="kn-note">{t("import_inconnues", { liste: r.lecture.inconnues.join(", ") })}</p> : null}
          <div className="kn-lignes">
            {r.lecture.lignes.map((l) => (
              <div key={l.commune}><p><NomPropre texte={l.commune} /></p><p className="kn-valeur">{t(terrain ? "prix_are" : "prix_m2", { prix: formatPrice(l.prix, "fr") })}</p></div>
            ))}
          </div>
        </>
      ) : null}
    </form>
  );
}
