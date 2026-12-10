// Ventes realisees : vue des tableaux (liste a 12 colonnes et vue par
// commune), extraite de page.tsx (confort visuel, dec. 2026). Composant
// non async : toutes les donnees arrivent en props, deja calculees par la
// page (libelles de type et d'agent, comparabilite, commission, vente a
// venir). Il se rend donc aussi hors ligne, avec des donnees fictives
// (scripts/captures-2b/ecrans-ventes.tsx).
//
// Aucun texte coupe : tableaux au modele commun (AdminTable), montants,
// surfaces et dates par Valeur (jamais separes de leur unite), communes et
// adresses par NomPropre (Mondorf-les-Bains reste entier), pastille
// « À venir » passee sous la date (DateAvecPastille).
import Link from "next/link";
import { useTranslations } from "next-intl";
import { AdminTable } from "@/components/admin/AdminTable";
import { DateAvecPastille, Valeur } from "@/components/ui/Valeur";
import { NomPropre } from "@/components/ui/NomPropre";
import { formatPrice } from "@/lib/format/numbers";
import { ComparableControl } from "./ComparableControl";
import { DeleteSaleButton } from "./DeleteSaleButton";

export type VenteLigne = {
  id: string;
  date_acte: string;
  commune: string;
  adresse: string;
  /** Libelle traduit du type de bien. */
  typeLabel: string;
  surface_habitable: number | null;
  prix_vente: number;
  /** Nom affiche de l'agent. */
  agentLabel: string;
  comparable_override: boolean | null;
  /** Commission HT et TTC, ou null (non renseignee). */
  commission: { ht: number; ttc: number } | null;
  /** Acte apres aujourd'hui (pastille « À venir »). */
  aVenir: boolean;
  /** Comparabilite effective et comparabilite automatique (12 mois). */
  effective: boolean;
  autoEffective: boolean;
};

export type VentesTableauProps = {
  vue: "liste" | "commune";
  lignes: VenteLigne[];
  /** Colonne comparable_override absente : etat affiche sans controle. */
  colonneComparableAbsente: boolean;
};

function prixAuM2(r: VenteLigne): number | null {
  return r.surface_habitable ? Math.round(r.prix_vente / r.surface_habitable) : null;
}

function Pastille({ children }: { children: string }) {
  return (
    <span className="rounded-full border border-gold-text/40 px-2 py-0.5 font-mono text-[9px] uppercase tracking-[0.1em] text-gold-text" data-sale-upcoming>
      {children}
    </span>
  );
}

const TH = "px-3 py-2 font-mono text-[10px] uppercase tracking-[0.15em]";
const TH_NUM = `${TH} k-num`;

export function VentesTableau(props: VentesTableauProps) {
  // data-ventes-ardoise : en theme « Creme d'origine », l'encre et les filets
  // reprennent l'ardoise d'avant (admin-theme.css, point 2 ter).
  return (
    <div data-ventes-ardoise>
      <VentesTableauCorps {...props} />
    </div>
  );
}

function VentesTableauCorps({ vue, lignes, colonneComparableAbsente }: VentesTableauProps) {
  const t = useTranslations("admin_sales");

  if (vue === "liste") {
    return (
      <AdminTable cadre="rounded-lg border border-line bg-white" data-card-primary="2" data-card-keep="1,2,4,6,8,9,12" className="text-sm">
        <thead className="bg-ink/5 text-left">
          <tr>
            <th className={TH}>{t("col.date")}</th>
            <th className={TH}>{t("col.commune")}</th>
            <th className={TH}>{t("col.address")}</th>
            <th className={TH}>{t("col.type")}</th>
            <th className={TH_NUM}>{t("col.surface")}</th>
            <th className={TH_NUM}>{t("col.price")}</th>
            <th className={TH_NUM}>{t("col.pricePerM2")}</th>
            <th className={TH_NUM}>{t("col.commissionHt")}</th>
            <th className={TH_NUM}>{t("col.commissionTtc")}</th>
            <th className={TH}>{t("col.agent")}</th>
            <th className={TH}>{t("col.comparable")}</th>
            <th className={TH}>{t("col.actions")}</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {lignes.map((r) => {
            const ppsqm = prixAuM2(r);
            const com = r.commission;
            return (
              <tr key={r.id} className="hover:bg-ink/5">
                <td className="px-3 py-2 font-mono text-xs">
                  <DateAvecPastille valeur={r.date_acte} pastille={r.aVenir ? <Pastille>{t("upcoming.badge")}</Pastille> : null} />
                </td>
                <td className="px-3 py-2 font-medium">
                  <NomPropre texte={r.commune} />
                </td>
                <td className="px-3 py-2 text-xs text-ink">
                  <NomPropre texte={r.adresse} />
                </td>
                <td className="px-3 py-2 text-xs">{r.typeLabel}</td>
                <td className="k-num px-3 py-2 font-mono text-xs">
                  <Valeur type="surface" valeur={r.surface_habitable} />
                </td>
                <td className="k-num px-3 py-2 font-mono font-bold">
                  <Valeur type="prix" valeur={r.prix_vente} />
                </td>
                <td className="k-num px-3 py-2 font-mono text-xs text-gold-text">
                  <Valeur type="prix" valeur={ppsqm} />
                </td>
                <td className="k-num px-3 py-2 font-mono text-xs">
                  {com ? <Valeur type="prixCentimes" valeur={com.ht} /> : <span className="text-ink-soft">{t("commissionNotProvided")}</span>}
                </td>
                <td className="k-num px-3 py-2 font-mono text-xs font-bold">
                  {com ? <Valeur type="prixCentimes" valeur={com.ttc} /> : <span className="font-normal text-ink-soft">{t("commissionNotProvided")}</span>}
                </td>
                <td className="px-3 py-2 text-xs">{r.agentLabel}</td>
                <td className="px-3 py-2">
                  {colonneComparableAbsente ? (
                    <span className="font-mono text-[9px] uppercase tracking-[0.1em] text-ink-soft">
                      {r.effective ? `● ${t("comparable.counts")}` : `○ ${t("comparable.ignored")}`}
                      {` (${t("comparable.mode_auto")})`}
                    </span>
                  ) : (
                    <ComparableControl id={r.id} override={r.comparable_override} autoEffective={r.autoEffective} />
                  )}
                </td>
                <td className="px-3 py-2">
                  <div className="flex items-center gap-2">
                    <Link
                      href={`/admin/ventes-realisees/${r.id}/edit`}
                      className="rounded border border-line-strong px-2 py-1 font-mono text-[10px] uppercase tracking-[0.15em] text-ink hover:bg-ink/5"
                    >
                      {t("edit")}
                    </Link>
                    <DeleteSaleButton id={r.id} label={`${r.commune} · ${r.adresse}`} />
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </AdminTable>
    );
  }

  // Vue PAR COMMUNE : groupes tries par nombre de ventes.
  const parCommune = new Map<string, VenteLigne[]>();
  for (const r of lignes) parCommune.set(r.commune, [...(parCommune.get(r.commune) ?? []), r]);
  const groupes = Array.from(parCommune.entries()).sort((a, b) => b[1].length - a[1].length);

  return (
    <div className="space-y-6">
      {groupes.map(([commune, list]) => {
        const vol = list.reduce((s, r) => s + Number(r.prix_vente || 0), 0);
        const nbComparable = list.filter((r) => r.effective).length;
        return (
          <div key={commune} className="rounded-lg border border-line bg-white">
            <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 border-b border-line bg-ink/5 px-4 py-2">
              <h3 className="font-display text-lg font-bold">
                <NomPropre texte={commune} />
              </h3>
              <p className="font-mono text-[10px] uppercase tracking-[0.15em] text-ink-mid">
                {t("group.summary", { count: list.length, comparable: nbComparable, volume: formatPrice(vol, "fr") })}
              </p>
            </div>
            <AdminTable className="text-sm">
              <thead className="text-left">
                <tr className="text-ink-mid">
                  <th className="px-4 py-1.5 font-mono text-[10px] uppercase tracking-[0.15em]">{t("col.date")}</th>
                  <th className="px-4 py-1.5 font-mono text-[10px] uppercase tracking-[0.15em]">{t("col.type")}</th>
                  <th className="k-num px-4 py-1.5 font-mono text-[10px] uppercase tracking-[0.15em]">{t("col.surface")}</th>
                  <th className="k-num px-4 py-1.5 font-mono text-[10px] uppercase tracking-[0.15em]">{t("col.price")}</th>
                  <th className="k-num px-4 py-1.5 font-mono text-[10px] uppercase tracking-[0.15em]">{t("col.pricePerM2")}</th>
                  <th className="px-4 py-1.5 font-mono text-[10px] uppercase tracking-[0.15em]">{t("col.comparable")}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {list.map((r) => {
                  const mode = r.comparable_override === null ? t("comparable.mode_auto") : t("comparable.mode_forced");
                  return (
                    <tr key={r.id} className={r.effective ? "" : "opacity-50"}>
                      <td className="px-4 py-1.5 font-mono text-xs">
                        <DateAvecPastille valeur={r.date_acte} pastille={r.aVenir ? <Pastille>{t("upcoming.badge")}</Pastille> : null} />
                      </td>
                      <td className="px-4 py-1.5 text-xs">{r.typeLabel}</td>
                      <td className="k-num px-4 py-1.5 font-mono text-xs">
                        <Valeur type="surface" valeur={r.surface_habitable} />
                      </td>
                      <td className="k-num px-4 py-1.5 font-mono font-bold">
                        <Valeur type="prix" valeur={r.prix_vente} />
                      </td>
                      <td className="k-num px-4 py-1.5 font-mono text-xs text-gold-text">
                        <Valeur type="prix" valeur={prixAuM2(r)} />
                      </td>
                      <td className="px-4 py-1.5 font-mono text-[10px] uppercase tracking-[0.1em] text-ink-mid">
                        {r.effective ? `● ${t("comparable.counts")}` : `○ ${t("comparable.ignored")}`} · {mode}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </AdminTable>
          </div>
        );
      })}
    </div>
  );
}
