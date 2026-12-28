// Chantier 2B (dec. 2026) : liste des affaires (lignes, puces de filtre).
// Vue sans acces base : la page lit les donnees et les passe ici.
import Link from "next/link";
import { useTranslations } from "next-intl";
import type { LigneAffaire } from "@/lib/crm/affaires";
import { jour, prixAffaire, titreAffaire } from "./commun";
import { NomPropre } from "@/components/ui/NomPropre";
import { ErreurExpliquee } from "@/components/admin/aide/ErreurExpliquee";
import { ListeVide } from "@/components/admin/aide/ListeVide";
import { StatutExplique } from "@/components/admin/aide/StatutExplique";
import { STATUTS } from "@/lib/admin/aide/statuts";

export const FILTRES = ["toutes", "en_cours", "bloquees", "signees", "abandonnees", "vente", "location_10000_plus", "location_inferieure"] as const;
export type Filtre = (typeof FILTRES)[number];

const SIGNES = ["compromis_signe", "bail_signe", "acte_signe"];

export function garder(f: Filtre, l: LigneAffaire): boolean {
  switch (f) {
    case "toutes":
      return true;
    case "en_cours":
      return l.statut === "en_cours";
    case "bloquees":
      return l.statut === "en_cours" && l.points > 0;
    case "signees":
      return SIGNES.includes(l.statut);
    case "abandonnees":
      return l.statut === "abandonnee";
    default:
      return l.titre.type === f;
  }
}

export function ListeView({ lignes, filtre, erreur }: { lignes: LigneAffaire[]; filtre: Filtre; erreur?: "schema" | "lecture" | null }) {
  const t = useTranslations("admin_affaires");
  const tl = useTranslations("admin_listes");
  const visibles = lignes.filter((l) => garder(filtre, l));
  return (
    <div className="k-page">
      <header className="k-head k-head-rule">
        <div className="k-stack">
          <p className="k-lbl">{t("liste.fil")}</p>
          <h1 className="k-h1">{t("liste.titre")}</h1>
        </div>
        <Link href="/admin/affaires/nouvelle" className="k-btn">
          {t("liste.nouvelle")}
        </Link>
      </header>

      {erreur ? <p className="k-error">{t(erreur === "schema" ? "erreurs.schema" : "erreurs.lecture")}{erreur === "lecture" ? <ErreurExpliquee cle="affaires.lecture" suite /> : null}</p> : null}

      <nav className="k-wrap" aria-label={t("liste.filtres")}>
        {FILTRES.map((f) => {
          const n = lignes.filter((l) => garder(f, l)).length;
          const cls = f === filtre ? "k-chip k-chip-on" : f === "bloquees" && n > 0 ? "k-chip k-chip-orange" : "k-chip";
          return (
            <Link key={f} href={f === "toutes" ? "/admin/affaires" : `/admin/affaires?filtre=${f}`} className={cls} aria-current={f === filtre ? "page" : undefined}>
              {t(`liste.filtre.${f}`, { n })}
            </Link>
          );
        })}
      </nav>

      <section className="k-section">
        {visibles.length === 0 && !erreur ? <ListeVide cle={lignes.length ? "affaires.filtre" : "affaires.liste"} /> : null}
        {visibles.length ? (
          <div className="k-wrap" data-legende-statuts>
            {/* Legende : chaque etat affiche dans la liste, explique une seule fois. */}
            {visibles.some((l) => l.statut === "en_cours" && l.points === 0) ? <StatutExplique statut="affaires_signature.possible" compact><span className="k-ok">{t("commun.signature_possible")}</span></StatutExplique> : null}
            {visibles.some((l) => l.statut === "en_cours" && l.points > 0) ? <StatutExplique statut="affaires_signature.bloquee" compact><span className="k-todo">{STATUTS["affaires_signature.bloquee"].nom}</span></StatutExplique> : null}
            {[...new Set(visibles.map((l) => l.statut))].filter((s) => s !== "en_cours").map((s) => (
              <StatutExplique key={s} statut={`affaires.${s}`} compact><span className="k-na">{tl(`statuts_affaire.${s}`)}</span></StatutExplique>
            ))}
          </div>
        ) : null}
        {visibles.map((l) => (
          <Link key={l.reference} href={`/admin/affaires/${l.reference}`} className="k-aff-ligne">
            <span className="k-stack" style={{ gap: 4 }}>
              <span className="k-ref">{l.reference}</span>
              <span className="k-aff-titre"><NomPropre texte={titreAffaire(t, l.titre)} /></span>
              <span className="k-aff-meta">
                {[l.bienRef ?? t("liste.sans_bien"), prixAffaire(t, l.titre.type, l.prix), l.parties.length ? t("liste.parties", { refs: l.parties.join(", ") }) : t("liste.aucune_partie")].join(" · ")}
              </span>
            </span>
            <span className="k-aff-fin">
              {l.statut !== "en_cours" ? (
                <span className="k-na">{tl(`statuts_affaire.${l.statut}`)}</span>
              ) : l.points === 0 ? (
                <span className="k-ok">{t("commun.signature_possible")}</span>
              ) : (
                <span className="k-todo">{t("liste.signature_bloquee", { n: l.points })}</span>
              )}
              <span className="k-note">{l.dateCompromis ? t(l.titre.type === "vente" ? (l.compromisSigne ? "liste.compromis_signe" : "liste.compromis_prevu") : l.compromisSigne ? "liste.bail_signe" : "liste.bail_prevu", { date: jour(l.dateCompromis) }) : t("liste.date_absente")}</span>
            </span>
          </Link>
        ))}
      </section>
    </div>
  );
}
