// Chantier 2B (dec. 2026) : liste des contacts (maquette 2). Vue sans acces
// a la base : la page lit, dechiffre, filtre, puis passe des valeurs simples.
import Link from "next/link";
import { useTranslations } from "next-intl";
import { dateCourte } from "@/lib/crm/contacts-outils";
import { ExportContacts } from "./ExportContacts";
import { lib, nomAffiche, quand, resumeRecherche } from "./format";
import { TexteEntier } from "@/components/ui/NomPropre";

export const FILTRES = ["tous", "acheteur", "vendeur", "locataire", "bailleur", "retard", "nouveaux", "doublons"] as const;
export type Filtre = (typeof FILTRES)[number];

export type LigneContact = {
  reference: string;
  nom: string | null;
  prenom: string | null;
  telephone: string | null;
  email: string | null;
  roles: string[];
  projet: string | null;
  types_bien: string[];
  communes: string[];
  chambres_min: number | null;
  budget_min: number | null;
  budget_max: number | null;
  prochaine_action: string | null;
  prochaine_action_le: string | null;
  retard: boolean;
  nouveau: boolean;
  /** Contact complet : date de validation du client, ou validation retiree. */
  valide_le?: string | null;
  validation_retiree?: boolean;
  dernier_echange_le: string | null;
};

export type ListeProps = {
  lignes: LigneContact[];
  q: string;
  filtre: Filtre;
  compteurs: Record<Filtre, number>;
  maintenantIso: string;
  sql50: boolean;
  cle: boolean;
  erreur: boolean;
};

const CLASSE_FILTRE: Partial<Record<Filtre, string>> = { retard: "k-chip-orange", doublons: "k-chip-jaune" };

export function ListeView({ lignes, q, filtre, compteurs, maintenantIso, sql50, cle, erreur }: ListeProps) {
  const t = useTranslations("admin_contacts");
  const tl = useTranslations("admin_listes");
  const tc = useTranslations("admin_contact_complet");
  const lien = (f: Filtre) => {
    const p = new URLSearchParams();
    if (f !== "tous") p.set("f", f);
    if (q) p.set("q", q);
    const s = p.toString();
    return s ? `/admin/contacts?${s}` : "/admin/contacts";
  };

  return (
    <div className="k-page">
      <header className="k-head">
        <div>
          <p className="k-lbl" style={{ marginBottom: 10 }}>{t("fil_gestion")}</p>
          <h1 className="k-h1 k-h1-xl">{t("titre")}</h1>
        </div>
        <div className="k-wrap-lg" style={{ alignItems: "flex-start" }}>
          <Link href="/admin/contacts/nouveau" className="k-btn" style={{ fontWeight: 500 }}>{t("nouveau_contact")}</Link>
          <Link href="/admin/contacts/importer" className="k-btn k-btn-ghost" style={{ fontWeight: 500 }}>{t("importer_contacts")}</Link>
          <ExportContacts />
        </div>
      </header>

      {!sql50 ? <p className="k-band k-band-jaune">{t("etat_sql50")}</p> : null}
      {!cle ? <p className="k-band k-band-orange">{t("etat_cle")}</p> : null}
      {erreur ? <p className="k-band k-band-orange">{t("etat_lecture")}</p> : null}

      <form method="get" action="/admin/contacts" className="k-wrap" role="search">
        <label className="k-search">
          <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
            <circle cx="11" cy="11" r="7" />
            <path d="m20 20-3.5-3.5" />
          </svg>
          <span className="kc-sr">{t("rechercher")}</span>
          <input type="search" name="q" defaultValue={q} placeholder={t("recherche_placeholder")} maxLength={120} />
        </label>
        {filtre !== "tous" ? <input type="hidden" name="f" value={filtre} /> : null}
      </form>

      <nav className="k-wrap" aria-label={t("filtres_titre")}>
        {FILTRES.map((f) => (
          <Link
            key={f}
            href={lien(f)}
            className={`k-chip ${filtre === f ? "k-chip-on" : (CLASSE_FILTRE[f] ?? "")}`}
            aria-current={filtre === f ? "page" : undefined}
          >
            {t("filtre_compte", { libelle: t(`filtre.${f}`), n: compteurs[f] ?? 0 })}
          </Link>
        ))}
      </nav>
      {filtre === "doublons" && compteurs.doublons > 0 ? (
        <p className="k-note"><Link href="/admin/contacts/doublons" className="k-a">{t("voir_paires")}</Link></p>
      ) : null}

      <div className="k-scroll">
        <div className="k-tw kc-tw-liste">
          <div className="kc-grille kc-th k-hide-sm" aria-hidden="true">
            <span className="k-lbl">{t("col_contact")}</span>
            <span className="k-lbl">{t("col_role")}</span>
            <span className="k-lbl">{t("col_recherche")}</span>
            <span className="k-lbl">{t("col_prochaine_action")}</span>
            <span className="k-lbl">{t("col_dernier_echange")}</span>
          </div>
          {lignes.length === 0 ? <p className="kc-vide">{q || filtre !== "tous" ? t("liste_vide_filtre") : t("liste_vide")}</p> : null}
          {lignes.map((c) => (
            <Link key={c.reference} href={`/admin/contacts/${c.reference}`} className="kc-grille kc-lr">
              <span className="kc-c">
                <span className="kc-nom">
                  <TexteEntier texte={nomAffiche(t, c)} />
                  {c.nouveau ? <span className="k-new">{t("pastille_nouveau")}</span> : null}
                  {c.valide_le ? <span className="kc-valide">{tc("badge_valide", { date: dateCourte(c.valide_le) })}</span> : c.validation_retiree ? <span className="kc-retiree">{tc("badge_retiree")}</span> : null}
                </span>
                <span className="kc-ref">{c.reference}</span>
                {c.telephone ? <span className="kc-petit">{c.telephone}</span> : null}
                {c.email ? <span className="kc-petit">{c.email}</span> : null}
              </span>
              <span className="kc-cell">{c.roles.length ? c.roles.map((r) => lib(tl, "roles_contact", r)).join(", ") : t("role_aucun")}</span>
              <span className="kc-cell-2">{resumeRecherche(t, tl, c)}</span>
              <span className={`kc-cell ${c.retard ? "kc-retard" : ""}`}>
                {c.prochaine_action
                  ? c.prochaine_action_le
                    ? t("action_et_quand", { action: c.prochaine_action, quand: quand(t, c.prochaine_action_le, maintenantIso) })
                    : c.prochaine_action
                  : t("action_aucune")}
              </span>
              <span className="kc-date">{c.dernier_echange_le ? dateCourte(c.dernier_echange_le) : t("echange_aucun")}</span>
            </Link>
          ))}
        </div>
      </div>
    </div>
  );
}
