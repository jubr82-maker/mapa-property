// Chantier 2B (dec. 2026) : liste des dossiers de conformite (KYC), avec les
// rappels (filtrage a refaire avant l'acte, revue a venir, piece d'identite
// qui expire) et les puces de filtre. Vue sans acces base.
import { useTranslations } from "next-intl";
import { dateCourte, FILTRES_LISTE, TOTAL_PARTIES, type FiltreListe, type LigneDossier, type Rappel } from "@/lib/conformite/ecrans/dossier";
import { codes, DECISIONS, NIVEAUX_RISQUE } from "@/lib/conformite/listes";
import { ListeVide } from "@/components/admin/aide/ListeVide";
import { StatutExplique } from "@/components/admin/aide/StatutExplique";
import { NomPropre, TexteEntier } from "@/components/ui/NomPropre";
import { EffacerEchuForm } from "./DossierFormulaires";

export type DossiersListeProps = {
  lignes: LigneDossier[];
  rappels: Rappel[];
  filtre: FiltreListe;
  /** null : dossiers non lus, aucun chiffre a montrer. */
  compteurs: Record<FiltreListe, number> | null;
  aujourdhui: string;
  sql50: boolean;
  cleAbsente: boolean;
  /** Journal ou lecture en panne : ni liste, ni « aucun dossier ». */
  erreur?: "journal" | "lecture";
};

export function DossiersListeView({ lignes, rappels, filtre, compteurs, aujourdhui, sql50, cleAbsente, erreur }: DossiersListeProps) {
  const t = useTranslations("admin_dossier");
  const tl = useTranslations("admin_listes");
  const colonnes = ["dossier", "contact", "affaire", "role", "avancement", "risque", "decision", "revue"] as const;
  const niveaux = codes(NIVEAUX_RISQUE).filter((n) => lignes.some((l) => l.niveau_risque === n));
  const decisions = [...codes(DECISIONS), "a_decider"].filter((x) => lignes.some((l) => (l.decision ?? "a_decider") === x));
  return (
    <div className="k-page">
      <header className="k-head">
        <div className="k-stack">
          <p className="k-lbl">{t("liste.lbl")}</p>
          <h1 className="k-h1 k-h1-xl"><TexteEntier texte={t("liste.titre")} /></h1>
          <p className="k-sub">{t("liste.intro")}</p>
        </div>
      </header>
      {!sql50 ? <p className="k-note">{t("sql50")}</p> : null}
      {cleAbsente ? <p className="k-error">{t("cle_absente")}</p> : null}
      {erreur ? (
        <div className="k-band k-band-orange" role="alert">
          <strong>{t(`liste.refus_${erreur}_titre`)}</strong>
          <span>{t(`liste.refus_${erreur}`)}</span>
        </div>
      ) : null}

      {erreur ? null : <section className="k-section" aria-labelledby="kyc-rappels">
        <h2 className="k-h2" id="kyc-rappels">
          {t("liste.rappels")}
        </h2>
        {rappels.length === 0 ? <ListeVide cle="conformite.rappels" /> : null}
        {rappels.map((r, i) => (
          <a key={i} className="k-r k-r2 k-row-link" href={`/admin/conformite/dossiers/${r.dossier}`}>
            <span>
              {r.type === "filtrage"
                ? t("liste.rappel_filtrage", { dossier: r.dossier, contact: r.contact, source: tl(`sources_filtrage.${r.source}`), jours: r.jours })
                : r.type === "revue"
                  ? t("liste.rappel_revue", { dossier: r.dossier, contact: r.contact, date: dateCourte(r.date) })
                  : t(`liste.rappel_${r.type}`, { dossier: r.dossier, contact: r.contact, date: dateCourte(r.date) })}
            </span>
            {r.type === "filtrage" || r.date < aujourdhui ? (
              <span className="k-todo">{t(`liste.type_${r.type}`)}</span>
            ) : (
              <span className="k-warn">{t(`liste.type_${r.type}`)}</span>
            )}
          </a>
        ))}
      </section>}

      {/* Fin des 5 ans : jamais d'effacement automatique, un dossier a la fois, reference tapee. */}
      {filtre === "a_effacer" && lignes.length ? (
        <section className="k-section" aria-labelledby="kyc-effacer">
          <h2 className="k-h2" id="kyc-effacer">
            {t("liste.effacer_section")}
          </h2>
          <p className="k-sub">{t("liste.effacer_intro")}</p>
          {lignes.map((l) => (l.id ? <EffacerEchuForm key={l.id} dossierId={l.id} reference={l.reference} /> : null))}
        </section>
      ) : null}

      <div className="k-wrap" role="group" aria-label={t("liste.filtres_aria")}>
        {FILTRES_LISTE.map((f) => (
          <a
            key={f}
            href={f === "tous" ? "/admin/conformite/dossiers" : `/admin/conformite/dossiers?filtre=${f}`}
            className={f === filtre ? "k-chip k-chip-on" : (f === "a_decider" || f === "a_effacer") && compteurs && compteurs[f] > 0 ? "k-chip k-chip-orange" : "k-chip"}
            aria-current={f === filtre ? "page" : undefined}
          >
            {t(`liste.filtres.${f}`)}{compteurs ? ` · ${compteurs[f]}` : null}
          </a>
        ))}
      </div>

      {lignes.length === 0 && !erreur ? <ListeVide cle={filtre === "tous" ? "conformite.dossiers" : "conformite.dossiers_filtre"} /> : null}
      {/* Les lignes sont des liens : les explications sont dans une legende au-dessus. */}
      {niveaux.length ? (
        <p className="k-wrap">
          <span className="k-lbl">{t("liste.col.risque")}</span>
          {niveaux.map((n) => (
            <StatutExplique key={n} statut={`conf_risque.${n}`} compact>
              <span>{tl(`niveaux_risque.${n}`)}</span>
            </StatutExplique>
          ))}
        </p>
      ) : null}
      {decisions.length ? (
        <p className="k-wrap">
          <span className="k-lbl">{t("liste.col.decision")}</span>
          {decisions.map((x) => (
            <StatutExplique key={x} statut={`conf_decision.${x}`} compact>
              <span>{x === "a_decider" ? t("liste.a_decider") : tl(`decisions.${x}`)}</span>
            </StatutExplique>
          ))}
        </p>
      ) : null}
      <div className="k-scroll">
        <div className="k-tw k-kyc-tw">
          <div className="k-kyc-row k-hide-sm" style={{ paddingTop: 0 }}>
            {colonnes.map((c) => (
              <span key={c} className="k-lbl">
                {t(`liste.col.${c}`)}
              </span>
            ))}
          </div>
          {lignes.map((l) => (
            <a key={l.reference} className="k-kyc-row k-row-link" href={`/admin/conformite/dossiers/${l.reference}`} aria-label={t("liste.ouvrir", { ref: l.reference })}>
              <span className="k-kyc-ref">{l.reference}</span>
              <span className="k-kyc-lines">
                <span><NomPropre texte={l.contact_nom || l.contact_reference} /></span>
                {l.contact_nom ? <span className="k-kyc-ref">{l.contact_reference}</span> : null}
              </span>
              <span className="k-kyc-ref">{l.affaire_reference ?? ""}</span>
              <span>{l.role ? tl(`roles.${l.role}`) : ""}</span>
              <span>{t("liste.sur", { n: l.avancement, total: TOTAL_PARTIES })}</span>
              <span>{l.niveau_risque ? <span className={l.niveau_risque === "eleve" ? "k-todo" : l.niveau_risque === "moyen" ? "k-warn" : "k-ok"}>{tl(`niveaux_risque.${l.niveau_risque}`)}</span> : <span className="k-na">{t("liste.non_cote")}</span>}</span>
              <span>{l.decision ? tl(`decisions.${l.decision}`) : <span className="k-todo">{t("liste.a_decider")}</span>}</span>
              <span className="k-kyc-mono">{l.prochaine_revue ? dateCourte(l.prochaine_revue) : t("liste.sans_date")}</span>
            </a>
          ))}
        </div>
      </div>
    </div>
  );
}
