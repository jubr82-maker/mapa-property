// Lancement (10 dec. 2026) : tableau de la liste des estimations, sans
// donnees ni attente (non async), pour la page (donnees de la base) et
// pour l'ecran hors ligne a donnees fictives (scripts/captures-2b).
import type { ReactNode } from "react";
import Link from "next/link";
import { ADMIN_LOCALE } from "@/lib/datetime";
import { lireVisite } from "@/lib/estimation/tarifs-visite";
import { formatPrice } from "@/lib/format/numbers";
import { AdminTable } from "@/components/admin/AdminTable";
import { ListeVide } from "@/components/admin/aide/ListeVide";
import { StatutExplique } from "@/components/admin/aide/StatutExplique";
import { IconeEtat } from "@/components/admin/Etat";
import { Valeur } from "@/components/ui/Valeur";
import { NomPropre } from "@/components/ui/NomPropre";

type Traduire = (cle: string, valeurs?: Record<string, string | number>) => string;

export interface EstimationRow {
  id: string;
  inputs: Record<string, unknown>;
  client_output: { price_low?: number; price_mid?: number; price_high?: number; confidence?: string } | null;
  contact_email: string | null;
  contact_phone: string | null;
  engine: string;
  status: string;
  created_at: string;
  updated_at: string | null;
}

const KNOWN_STATUSES = ["new", "in_progress", "avis_sent", "mandate_signed", "closed"];
const PARCOURS = ["vente", "convenance", "inconnu"] as const;
const KNOWN_ENGINES = ["evs_5_methods", "hedonic_legacy", "manual_admin", "land_zone_2026", "manual_estimate"];
const KNOWN_CONFIDENCES = ["HIGH", "MEDIUM", "LOW", "MANUAL"];
const KNOWN_TYPES = ["appartement", "maison", "penthouse", "duplex", "villa", "immeuble", "terrain", "commerce"];
const KNOWN_STATES = ["to_renovate", "good", "renovated", "new", "excellent", "fair", "major_works"];

/** Palette stricte (27 dec. 2026) : le statut se lit dans le texte, la couleur ne fait qu'aider. */
const STATUS_COLOR: Record<string, string> = {
  new: "bg-(--km-cuivre) text-(--km-sapin)",
  in_progress: "bg-(--km-creme) text-(--km-sapin)",
  avis_sent: "bg-(--km-creme) text-(--km-sapin)",
  mandate_signed: "bg-(--km-sapin) text-(--km-blanc)",
  closed: "bg-(--km-filet) text-(--km-sapin-doux)",
  deleted: "bg-(--km-filet) text-(--km-sapin-doux)",
};

function fmtPrice(n?: number) {
  if (!n) return "";
  return formatPrice(n, ADMIN_LOCALE);
}


export function EstimationsTableau({
  rows,
  t,
  tDate,
  unknown,
  dateCell,
  illisible = false,
}: {
  rows: EstimationRow[];
  t: Traduire;
  tDate: Traduire;
  unknown: string;
  dateCell: (r: EstimationRow) => ReactNode;
  /** La lecture a echoue : le message est au-dessus, la liste n'est pas « vide ». */
  illisible?: boolean;
}) {
  // Legende : chaque statut present dans la liste, explique une seule fois.
  const statuts = KNOWN_STATUSES.filter((s) => rows.some((r) => r.status === s));
  const parcours = PARCOURS.filter((x) => rows.some((r) => (lireVisite(r.inputs).parcours ?? "inconnu") === x));
  return (
    <>
    {rows.length ? (
      <div className="flex flex-wrap items-center gap-x-5 gap-y-1" data-legende-statuts>
        {statuts.map((s) => (
          <StatutExplique key={s} statut={`estimations.${s}`} compact>
            <span className={`inline-block rounded-full px-2 py-0.5 font-mono text-[10px] uppercase tracking-widest ${STATUS_COLOR[s]}`}>{t(`status.${s}`)}</span>
          </StatutExplique>
        ))}
        {parcours.map((x) => (
          <StatutExplique key={x} statut={`estimations_parcours.${x}`} compact>
            <span className="kn-etiquette">{t(x === "inconnu" ? "list.a_qualifier" : `list.parcours_${x}`)}</span>
          </StatutExplique>
        ))}
      </div>
    ) : null}
    <AdminTable cadre="rounded-lg border border-[#3D4F63]/15 bg-white" data-card-primary="2" data-card-keep="1,2,3,7" className="text-sm">
        <thead className="bg-[#F5EFE1] text-left font-mono text-[10px] uppercase tracking-widest text-[#3D4F63]/70">
          <tr>
            <th className="px-4 py-3">{tDate("created_col")}</th>
            <th className="px-4 py-3">{t("list.col_property")}</th>
            <th className="k-num px-4 py-3">{t("list.col_range")}</th>
            <th className="px-4 py-3 text-center">{t("list.col_confidence")}</th>
            <th className="px-4 py-3">{t("list.col_contact")}</th>
            <th className="px-4 py-3">{t("list.col_engine")}</th>
            <th className="px-4 py-3">{t("list.col_status")}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => {
            const inputs = r.inputs as {
              type?: string;
              commune?: string;
              country?: string;
              livingSurface?: number | string;
              surfaceLiving?: number | string;
              state?: string;
              energy?: string;
            };
            const visite = lireVisite(r.inputs);
            const surface = inputs.livingSurface ?? inputs.surfaceLiving;
            const confidence = r.client_output?.confidence;
            return (
              <tr
                key={r.id}
                className="border-t border-[#3D4F63]/10 transition-colors hover:bg-[#F5EFE1]/40"
              >
                <td className="px-4 py-3 font-mono text-[11px] text-[#1A1F2A]/70">
                  <Link
                    href={`/admin/estimations/${r.id}`}
                    className="hover:text-[#9E7B2A] hover:underline"
                  >
                    {dateCell(r)}
                  </Link>
                </td>
                <td className="px-4 py-3">
                  <Link href={`/admin/estimations/${r.id}`} className="block hover:text-[#9E7B2A]">
                    <div className="font-medium text-[#1A1F2A]">
                      {inputs.type && KNOWN_TYPES.includes(inputs.type)
                        ? t(`propertyType.${inputs.type}`)
                        : (inputs.type ?? unknown)}{" "}
                      · <NomPropre texte={inputs.commune ?? inputs.country ?? unknown} />
                    </div>
                    <div className="text-xs text-[#1A1F2A]/60">
                      <Valeur type="surface" valeur={surface} vide={unknown} />
                      {" · "}
                      {inputs.state && KNOWN_STATES.includes(inputs.state)
                        ? t(`state.${inputs.state}`)
                        : (inputs.state ?? unknown)}
                      {" · "}
                      {t("list.energy", { energy: inputs.energy ?? unknown })}
                    </div>
                    {visite.parcours ? (
                      <div className="mt-1 flex flex-wrap gap-1.5">
                        <span className="kn-etiquette" data-parcours={visite.parcours}>{t(`list.parcours_${visite.parcours}`)}</span>
                        {visite.demandee ? <span className="kn-etiquette kn-etiquette-vive">{t(visite.surDevis ? "list.devis" : visite.parcours === "vente" ? "list.visite_gratuite" : "list.visite_payante")}</span> : null}
                      </div>
                    ) : (
                      <div className="mt-1"><span className="kn-etiquette kn-etiquette-vive" data-parcours="a_qualifier">{t("list.a_qualifier")}</span></div>
                    )}
                  </Link>
                </td>
                <td className="k-num px-4 py-3">
                  {(r.client_output?.price_mid ?? 0) > 0 ? (
                    <>
                      <div className="font-display text-base font-bold text-[#9E7B2A]">
                        {fmtPrice(r.client_output?.price_mid)}
                      </div>
                      <div className="font-mono text-[10px] text-[#1A1F2A]/60">
                        {t("range", {
                          low: fmtPrice(r.client_output?.price_low),
                          high: fmtPrice(r.client_output?.price_high),
                        })}
                      </div>
                    </>
                  ) : (
                    <span className="text-sm">{t("list.sans_chiffre")}</span>
                  )}
                </td>
                <td className="px-4 py-3 text-center">
                  <span
                    className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-mono text-[10px] uppercase tracking-widest text-(--km-sapin) ${
                      confidence === "LOW" ? "bg-(--km-cuivre)" : "bg-(--km-creme)"
                    }`}
                  >
                    {confidence === "HIGH" || confidence === "LOW" ? <IconeEtat ok={confidence === "HIGH"} /> : null}
                    {confidence && KNOWN_CONFIDENCES.includes(confidence)
                      ? t(`confidence.${confidence}`)
                      : unknown}
                  </span>
                </td>
                <td className="px-4 py-3 text-xs">
                  {r.contact_email && (
                    <div className="text-[#1A1F2A]">{r.contact_email}</div>
                  )}
                  {r.contact_phone && (
                    <div className="text-[#1A1F2A]/60 font-mono text-[11px]">{r.contact_phone}</div>
                  )}
                  {!r.contact_email && !r.contact_phone && (
                    <span className="text-[#1A1F2A]/40">{t("list.noContact")}</span>
                  )}
                </td>
                <td className="px-4 py-3">
                  <span className="font-mono text-[10px] text-[#1A1F2A]/60">
                    {KNOWN_ENGINES.includes(r.engine) ? t(`engineShort.${r.engine}`) : r.engine}
                  </span>
                </td>
                <td className="px-4 py-3">
                  <span
                    className={`inline-block rounded-full px-2 py-0.5 font-mono text-[10px] uppercase tracking-widest ${
                      STATUS_COLOR[r.status] ?? STATUS_COLOR.new
                    }`}
                  >
                    {KNOWN_STATUSES.includes(r.status) || r.status === "deleted" ? t(`status.${r.status}`) : t("status.unknown")}
                  </span>
                </td>
              </tr>
            );
          })}
          {rows.length === 0 && !illisible && (
            <tr>
              <td colSpan={7} className="px-4 py-6">
                <ListeVide cle="estimations.liste" />
                <Link
                  href="/fr/services/estimer"
                  target="_blank"
                  className="mt-2 inline-block font-mono text-[10px] uppercase tracking-widest text-[#9E7B2A] hover:underline"
                >
                  {t("list.testPublicForm")} →
                </Link>
              </td>
            </tr>
          )}
        </tbody>
      </AdminTable>
    </>
  );
}
