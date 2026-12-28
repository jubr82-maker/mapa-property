// Lancement (10 dec. 2026) : liste des mandats d'une section, sans donnees
// ni attente (non async), pour la page (donnees de la base) et pour
// l'ecran hors ligne a donnees fictives (scripts/captures-2b). Adresses et
// communes en mots entiers (TexteEntier).
import type { ReactNode } from "react";
import Link from "next/link";
import { formatDateOnly, luxembourgIsoDate } from "@/lib/datetime";
import { ErreurExpliquee } from "@/components/admin/aide/ErreurExpliquee";
import { ListeVide } from "@/components/admin/aide/ListeVide";
import { StatutExplique } from "@/components/admin/aide/StatutExplique";
import { WorkflowBadge, type AdminTranslator, type WorkflowStatus } from "@/components/admin/WorkflowBadge";
import { formatPrice as formatPriceShared, formatPriceCompact } from "@/lib/format/numbers";
import { TexteEntier } from "@/components/ui/NomPropre";

export type Section = "vente" | "recherche" | "location";

export type MandatRow = {
  id: string;
  created_at: string;
  client_name: string | null;
  client_email: string | null;
  client_phone: string | null;
  client_country: string | null;
  client_city: string | null;
  property_type: string | null;
  type_transaction: string;
  type_mandat: string | null;
  bien_adresse: string | null;
  prix_mise_en_vente: number | null;
  budget_min: number | null;
  budget_max: number | null;
  zones: string[] | null;
  status: string | null;
  notes: string | null;
  workflow_status?: string | null;
  next_follow_up?: string | null;
};

type Translator = AdminTranslator;

/** Cle de traduction d'une valeur enregistree ("semi-exclusif" -> "semi_exclusif"). */
function labelOf(t: Translator, prefix: string, value: string): string {
  const key = `${prefix}${value.replace(/-/g, "_")}`;
  return t.has(key) ? t(key) : value;
}

function formatBudget(t: Translator, min: number | null, max: number | null): string {
  const fmt = (n: number) => formatPriceCompact(n, "fr");
  if (min != null && max != null) return t("budget_range", { min: fmt(min), max: fmt(max) });
  if (min != null) return t("budget_from", { min: fmt(min) });
  if (max != null) return t("budget_up_to", { max: fmt(max) });
  return "";
}

function formatPrice(value: number | null): string {
  if (value == null) return "";
  return formatPriceShared(value, "fr");
}

function formatZonesOrCity(
  zones: string[] | null,
  city: string | null,
): string {
  if (Array.isArray(zones) && zones.length > 0) return zones.join(", ");
  if (city) return city;
  return "";
}

function isPast(dateStr: string | null | undefined): boolean {
  // Jour de Luxembourg, pas celui du serveur (IA62) : jamais « en retard » le jour meme.
  return Boolean(dateStr) && dateStr!.slice(0, 10) < luxembourgIsoDate();
}

export function MandatsListe({
  rows,
  total,
  section,
  sectionLabel,
  t,
  tw,
  dateCell,
  filtre = false,
  illisible = false,
}: {
  /** Un filtre de suivi ou une recherche est actif : la liste vide ne se dit pas pareil. */
  filtre?: boolean;
  /** La lecture a echoue : la liste n'est pas « vide ». */
  illisible?: boolean;
  rows: MandatRow[];
  /** Nombre reel de mandats quand la page n'en affiche qu'une partie. */
  total?: number;
  section: Section;
  sectionLabel: string;
  t: Translator;
  tw: Translator;
  dateCell: (m: MandatRow) => ReactNode;
}) {
  // Legende : chaque statut present dans la liste, explique une seule fois.
  const suivis = [...new Set(rows.map((m) => m.workflow_status ?? "new"))];
  const statuts = [...new Set(rows.flatMap((m) => (m.status ? [m.status] : [])))];
  return (
    <section className="rounded-2xl border border-[#3D4F63]/15 bg-white">
      <header className="border-b border-[#3D4F63]/10 px-4 py-3">
        <p className="font-mono text-[10px] uppercase tracking-[0.25em] text-[#3D4F63]/60">
          {t("list_title", { section: sectionLabel, count: total ?? rows.length })}
        </p>
        {rows.length ? (
          <div className="mt-2 flex flex-wrap items-center gap-x-5 gap-y-1 text-sm" data-legende-statuts>
            {suivis.map((s) => (
              <StatutExplique key={s} statut={`mandats_suivi.${s}`} compact><WorkflowBadge status={s} /></StatutExplique>
            ))}
            {statuts.map((s) => (
              <StatutExplique key={s} statut={`mandats.${s}`} compact><strong>{labelOf(t, "status_", s)}</strong></StatutExplique>
            ))}
          </div>
        ) : null}
      </header>
      <ul className="divide-y divide-[#3D4F63]/10">
        {rows.length === 0 && (
          <li className="px-4 py-3">
            {illisible ? <ErreurExpliquee cle="commun.lecture" /> : <ListeVide cle={filtre ? "mandats.filtre" : "mandats.liste"} />}
          </li>
        )}
        {rows.map((m) => {
          const ws = (m.workflow_status as WorkflowStatus | null) ?? "new";
          const followUpPast = isPast(m.next_follow_up);
          const localite =
            section === "recherche"
              ? formatZonesOrCity(m.zones, m.client_city)
              : (m.bien_adresse ?? m.client_city ?? "");
          const prix =
            section === "recherche"
              ? formatBudget(t, m.budget_min, m.budget_max)
              : formatPrice(m.prix_mise_en_vente);
          const statusLabel = m.status ? labelOf(t, "status_", m.status) : "";
          // Elements secondaires renseignes uniquement, separes par " · ".
          const details = [
            section === "vente" && m.type_mandat
              ? labelOf(t, "type_mandat_", m.type_mandat)
              : "",
            localite,
            prix,
            statusLabel,
          ].filter(Boolean);
          return (
            <li
              key={`mandat-${m.id}`}
              className="flex flex-wrap items-center justify-between gap-3 px-4 py-3"
            >
              <div className="flex items-center gap-3">
                <WorkflowBadge status={ws} />
                <div>
                  <p className="text-sm font-medium text-[#1A1F2A]">
                    {m.client_name?.trim() || m.client_email || tw("not_provided")}
                  </p>
                  <p className="font-mono text-[11px] uppercase tracking-[0.15em] text-[#3D4F63]/60">
                    <TexteEntier texte={details.join(" · ")} />
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-4">
                <span className="font-mono text-[10px] uppercase tracking-[0.2em] text-[#3D4F63]/60">
                  {dateCell(m)}
                </span>
                {m.next_follow_up && (
                  <span
                    className={`rounded-full px-2.5 py-0.5 font-mono text-[10px] uppercase tracking-[0.15em] ${
                      followUpPast
                        ? "bg-red-100 text-red-700 ring-1 ring-inset ring-red-300"
                        : "bg-[#e0af6e]/15 text-[#e0af6e]"
                    }`}
                  >
                    <TexteEntier texte={tw("followup_badge", { date: formatDateOnly(m.next_follow_up) })} />
                  </span>
                )}
                <Link
                  href={`/admin/mandats/${m.id}`}
                  className="rounded-full border border-[#3D4F63]/20 px-3 py-1 font-mono text-[10px] uppercase tracking-[0.2em] text-[#3D4F63] hover:border-[#e0af6e] hover:text-[#e0af6e]"
                >
                  {tw("view")}
                </Link>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
