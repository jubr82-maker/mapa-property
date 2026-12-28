// Page admin : ventes realisees MAPA Property (gestion complete).
// Source : table public.mapa_historical_sales (RLS strict : auth.email dans
// (admin@mapagroup.org, j.brebion@mapagroup.org)).
//
//   - Vue LISTE (plate) : filtres commune + agent + periode, actions par ligne
//     (editer, supprimer, controle comparabilite 3 etats).
//   - Vue PAR LOCALITE : ventes regroupees par commune (count + biens + €/m²).
//   - Ajout via SaleForm (POST).
//
// Comparabilite (logique 2 etats lue par le moteur EVS) :
//   est_comparable = comparable_override IS NOT NULL ? comparable_override
//                                                     : (date_acte <= 12 mois)
//   La colonne comparable_override (migration 20260701d) est lue en
//   best-effort : si absente, on degrade (mode auto par defaut) + banniere.
// Nov. 2026 : commission HT et TTC (colonnes de supabase/sql/32, lues en
// best-effort de la meme facon ; vente sans commission : "Non renseignee").
// Nov. 2026 : totaux HT, TVA, TTC des ventes affichees et recapitulatif par
// agent (part de l'agent selon ses reglages, supabase/sql/33, repli sur
// les reglages par defaut), filtre de periode (lib/admin/sales-summary.ts).

import { AdminFilterPanel } from "@/components/admin/AdminFilterPanel";
import Link from "next/link";
import { requireAdminPage } from "@/lib/admin/require-admin";
import { adminLuPlaces } from "@/lib/admin/property-location";
import { SaleForm } from "./SaleForm";
import { VentesTableau, type VenteLigne } from "./VentesTableau";
import { AdminTable } from "@/components/admin/AdminTable";
import { Valeur } from "@/components/ui/Valeur";
import { AdminNotice } from "@/components/admin/AdminNotice";
import { getTranslations } from "next-intl/server";
import { isPropertyType } from "@/lib/taxonomy/property-types";
import { ADMIN_LOCALE, formatDateOnly } from "@/lib/datetime";
import { formatPrice, insecable } from "@/lib/format/numbers";
import { commissionAmounts, isCommissionColumnMissing, storedCommission } from "@/lib/admin/sale-commission";
import { DEFAULT_AGENT, DEFAULT_AGENT_SHARE_PCT, loadSalesAgents, saleAgentKey } from "@/lib/admin/remuneration-reglages";
import { commissionTotals, isUpcomingSale, luxembourgToday, resolvePeriod, splitBySaleDate, summaryByAgent, type PeriodKey } from "@/lib/admin/sales-summary";
import { TexteEntier } from "@/components/ui/NomPropre";
import { DateField } from "@/components/ui/DateField";
import { AidePage } from "@/components/admin/aide/AidePage";
import { ErreurExpliquee } from "@/components/admin/aide/ErreurExpliquee";
import { ListeVide } from "@/components/admin/aide/ListeVide";
import { StatutExplique } from "@/components/admin/aide/StatutExplique";

// Types : liste unique des types de biens (libelles property_types.type.*).
// Agents : ceux des reglages, limites aux valeurs que la base accepte
// aujourd'hui (Julien Brebion seul, oct. 2026). Une vente encore
// enregistree sous une ancienne valeur est affichee au nom de Julien
// (a reattribuer en base par
// supabase/manual/execution/13_ventes_agent_julien.sql).
const KNOWN_AGENTS = ["julien"];

interface SaleRow {
  id: string;
  property_type: string;
  surface_habitable: number | null;
  surface_terrain: number | null;
  chambres: number | null;
  classe_energie: string | null;
  annee_construction: number | null;
  etat: string | null;
  adresse: string;
  commune: string;
  prix_vente: number;
  date_acte: string;
  agent: string;
  notes: string | null;
  created_at: string;
  comparable_override: boolean | null;
  commission_mode?: string | null;
  commission_taux?: number | null;
  commission_ht?: number | null;
  tva_taux?: number | null;
}

const COMMISSION_SELECT = ", commission_mode, commission_taux, commission_ht, tva_taux";
const SELECT_WITH_OVERRIDE =
  "id, property_type, surface_habitable, surface_terrain, chambres, classe_energie, annee_construction, etat, adresse, commune, prix_vente, date_acte, agent, notes, created_at, comparable_override";
const SELECT_LEGACY =
  "id, property_type, surface_habitable, surface_terrain, chambres, classe_energie, annee_construction, etat, adresse, commune, prix_vente, date_acte, agent, notes, created_at";

/** Lignes lues a la fois : sous la limite de 1000 de la base. */
const PAGE_VENTES = 500;

/** Colonne comparable_override pas encore creee (migration 20260701d). */
const overrideAbsente = (e: { code?: string; message?: string } | null) => !!e && (e.code === "42703" || e.code === "PGRST204") && /comparable_override/.test(e.message ?? "");

/** Commission HT et TTC d'une vente, ou null (non renseignee). */
function commissionOf(r: SaleRow): { ht: number; ttc: number } | null {
  const c = storedCommission(r as unknown as Record<string, unknown>);
  return c ? commissionAmounts(c.ht, c.vat) : null;
}

const PERIOD_LABEL: Record<PeriodKey, string> = {
  mois: "filters.periodMonth",
  annee: "filters.periodYear",
  annee_precedente: "filters.periodPrevYear",
  tout: "filters.periodAll",
  dates: "filters.periodDates",
};

type SearchParams = { commune?: string; agent?: string; periode?: string; du?: string; au?: string; year?: string; vue?: string };

export default async function AdminVentesRealiseesPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  // Garde serveur (etape 1) : admin de la liste en double authentification.
  const { supabase } = await requireAdminPage();
  const t = await getTranslations({ locale: ADMIN_LOCALE, namespace: "admin_sales" });
  const tp = await getTranslations({ locale: ADMIN_LOCALE, namespace: "property_types" });
  const typeLabel = (v: string) => (isPropertyType(v) ? tp(`type.${v}`) : v);

  // Agents proposes : liste fermee des reglages (repli : Julien, 80 %).
  const { agents: savedAgents, source: agentsSource } = await loadSalesAgents(supabase);
  const agents = savedAgents.filter((a) => KNOWN_AGENTS.includes(a.key));
  const agentName = (key: string) => {
    const a = agents.find((x) => x.key === key);
    return a?.displayName ?? (KNOWN_AGENTS.includes(key) ? t(`agent.${key}`) : key);
  };
  const agentLabel = (v: string) => agentName(saleAgentKey(v, agents.map((a) => a.key)));

  const params = await searchParams;
  const communeFilter = String(params.commune ?? "").trim().slice(0, 80) || undefined;
  const agentParam = params.agent?.trim() || undefined;
  const agentFilter = agentParam && agents.some((a) => a.key === agentParam) ? agentParam : undefined;
  // Periode ; ancien lien ?year=AAAA : cette annee, de date a date.
  const today = luxembourgToday();
  const legacyYear = !params.periode && /^\d{4}$/.test(params.year ?? "") ? params.year : undefined;
  const period = legacyYear
    ? resolvePeriod("dates", `${legacyYear}-01-01`, `${legacyYear}-12-31`, today)
    : resolvePeriod(params.periode, params.du, params.au, today);
  const periodFiltered = period.key !== "tout";
  const vue = params.vue === "commune" ? "commune" : "liste";

  // Fenetre auto 12 mois (meme regle que le moteur), calculee cote serveur.
  // Meme jour, un an plus tot, au calendrier de Luxembourg (IA91).
  const cutoffIso = `${Number(today.slice(0, 4)) - 1}${today.slice(4)}`;

  function buildQuery(select: string, debut: number) {
    let q = supabase
      .from("mapa_historical_sales")
      .select(select)
      .order("date_acte", { ascending: false })
      .order("id", { ascending: true })
      .range(debut, debut + PAGE_VENTES - 1);
    if (communeFilter) q = q.ilike("commune", `%${communeFilter}%`);
    // Filtre agent : ses ventes ; pour l'agent par defaut, aussi celles
    // encore enregistrees sous une ancienne valeur (toutes sauf celles des
    // autres agents des reglages).
    if (agentFilter && agentFilter !== DEFAULT_AGENT.key) q = q.eq("agent", agentFilter);
    if (agentFilter === DEFAULT_AGENT.key) {
      const others = agents.map((a) => a.key).filter((k) => k !== agentFilter);
      if (others.length) q = q.not("agent", "in", `(${others.join(",")})`);
    }
    if (period.from) q = q.gte("date_acte", period.from);
    if (period.to) q = q.lte("date_acte", period.to);
    return q;
  }

  // Toutes les ventes, page par page (IA91) : au-dela de 500, les totaux et les
  // commissions etaient faux sans le dire.
  const lireVentes = async (select: string) => {
    const data: SaleRow[] = [];
    for (;;) {
      const r = await buildQuery(select, data.length);
      if (r.error) return { data: null, error: r.error };
      const lot = (r.data as unknown as SaleRow[] | null) ?? [];
      data.push(...lot);
      if (lot.length < PAGE_VENTES) return { data, error: null };
    }
  };

  // Colonne absente seulement (SQL pas encore lance) : lecture sans elle. Une
  // panne reste une panne (IA91), jamais « commission non renseignee ».
  let overrideColumnMissing = false;
  let commissionColumnsMissing = false;
  let res = await lireVentes(SELECT_WITH_OVERRIDE + COMMISSION_SELECT);
  if (isCommissionColumnMissing(res.error)) {
    commissionColumnsMissing = true;
    res = await lireVentes(SELECT_WITH_OVERRIDE);
  }
  if (overrideAbsente(res.error)) {
    overrideColumnMissing = true;
    res = await lireVentes(SELECT_LEGACY + (commissionColumnsMissing ? "" : COMMISSION_SELECT));
    if (isCommissionColumnMissing(res.error)) {
      commissionColumnsMissing = true;
      res = await lireVentes(SELECT_LEGACY);
    }
  }
  const error = res.error;
  const allRows: SaleRow[] = (res.data ?? []).map((r) => ({
    ...r,
    comparable_override: overrideColumnMissing ? null : (r.comparable_override ?? null),
  }));

  const rows = allRows;

  // Comparabilite effective (2 etats) + mode.
  const autoEffective = (r: SaleRow) => r.date_acte >= cutoffIso;
  const isEffective = (r: SaleRow) =>
    r.comparable_override === null ? autoEffective(r) : r.comparable_override;

  const totalCount = rows.length;
  const totalVolume = rows.reduce((sum, r) => sum + Number(r.prix_vente || 0), 0);

  // Commissions des ventes affichees (sans commission : nombre seulement).
  // Realisees seulement ; ventes a venir (acte apres aujourd'hui) a part.
  const split = splitBySaleDate(rows as unknown as ({ agent: string; date_acte: string } & Record<string, unknown>)[], today);
  const saleRecords = split.realized;
  const totals = commissionTotals(saleRecords);
  const upcomingTotals = commissionTotals(split.upcoming);
  const recap = summaryByAgent(saleRecords, agentFilter ? agents.filter((a) => a.key === agentFilter) : agents, DEFAULT_AGENT_SHARE_PCT);
  const periodText =
    period.from && period.to
      ? t("filters.periodRange", { from: insecable(formatDateOnly(period.from)), to: insecable(formatDateOnly(period.to)) })
      : period.from
        ? t("filters.periodFrom", { from: insecable(formatDateOnly(period.from)) })
        : period.to
          ? t("filters.periodTo", { to: insecable(formatDateOnly(period.to)) })
          : t("filters.periodAllText");

  const qs = (over: Partial<SearchParams>) => {
    const p = new URLSearchParams();
    const merged = { commune: communeFilter, agent: agentFilter, periode: periodFiltered ? period.key : undefined, du: period.key === "dates" ? (period.from ?? undefined) : undefined, au: period.key === "dates" ? (period.to ?? undefined) : undefined, vue, ...over };
    if (merged.commune) p.set("commune", merged.commune);
    if (merged.agent) p.set("agent", merged.agent);
    if (merged.periode) p.set("periode", merged.periode);
    if (merged.du) p.set("du", merged.du);
    if (merged.au) p.set("au", merged.au);
    if (merged.vue && merged.vue !== "liste") p.set("vue", merged.vue);
    const str = p.toString();
    return str ? `/admin/ventes-realisees?${str}` : "/admin/ventes-realisees";
  };

  const communeCount = new Set(rows.map((r) => r.commune)).size;

  // Lignes de la vue des tableaux : tout est calcule ici (VentesTableau
  // n'est pas async et recoit ses donnees en props).
  const lignes: VenteLigne[] = rows.map((r) => ({
    id: r.id,
    date_acte: r.date_acte,
    commune: r.commune,
    adresse: r.adresse,
    typeLabel: typeLabel(r.property_type),
    surface_habitable: r.surface_habitable,
    prix_vente: r.prix_vente,
    agentLabel: agentLabel(r.agent),
    comparable_override: r.comparable_override,
    commission: commissionOf(r),
    aVenir: isUpcomingSale(r.date_acte, today),
    effective: isEffective(r),
    autoEffective: autoEffective(r),
  }));

  return (
    <>
    <AidePage route="/admin/ventes-realisees" />
    <div className="space-y-10">
      <header>
        <h1 className="font-display text-3xl font-bold uppercase tracking-[0.05em]">
          {t("title")}
        </h1>
        <p className="mt-2 text-sm text-[#3D4F63]/80">
          {t("intro")}
        </p>
      </header>

      {overrideColumnMissing && (
        <AdminNotice kind="comparable" />
      )}
      {commissionColumnsMissing && !overrideColumnMissing && <AdminNotice kind="commission" />}

      {/* Totaux + filtres */}
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded-lg border border-[#3D4F63]/20 bg-white p-5">
          <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-[#3D4F63]/60">
            {t("count")}
          </p>
          <p className="mt-1 font-display text-3xl font-bold">{totalCount}</p>
        </div>
        <div className="rounded-lg border border-[#3D4F63]/20 bg-white p-5">
          <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-[#3D4F63]/60">
            {t("volume")}
          </p>
          <p className="mt-1 font-display text-3xl font-bold"><Valeur type="prix" valeur={totalVolume} /></p>
        </div>
        <AdminFilterPanel active={[communeFilter, agentFilter, periodFiltered ? period.key : undefined].filter(Boolean).length}>
        <form
          method="get"
          className="space-y-2 rounded-lg border border-[#3D4F63]/20 bg-white p-5"
        >
          <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-[#3D4F63]/60">
            {t("filters.title")}
          </p>
          {vue !== "liste" && <input type="hidden" name="vue" value={vue} />}
          <input
            type="text"
            name="commune"
            placeholder={t("filters.commune")}
            defaultValue={communeFilter ?? ""}
            className="w-full rounded border border-[#3D4F63]/30 px-3 py-1.5 text-sm"
          />
          <select
            name="agent"
            defaultValue={agentFilter ?? ""}
            className="w-full rounded border border-[#3D4F63]/30 px-3 py-1.5 text-sm"
          >
            <option value="">{t("filters.allAgents")}</option>
            {agents.map((a) => (
              <option key={a.key} value={a.key}>
                {agentName(a.key)}
              </option>
            ))}
          </select>
          <select
            name="periode"
            aria-label={t("filters.period")}
            defaultValue={period.key}
            className="w-full rounded border border-[#3D4F63]/30 px-3 py-1.5 text-sm"
          >
            {(["mois", "annee", "annee_precedente", "tout", "dates"] as const).map((k) => (
              <option key={k} value={k}>
                {t(PERIOD_LABEL[k])}
              </option>
            ))}
          </select>
          <div className="grid grid-cols-2 gap-2">
            <label className="block">
              <span className="font-mono text-[10px] uppercase tracking-[0.2em] text-[#3D4F63]/60">{t("filters.from")}</span>
              <DateField
                name="du"
                defaultValue={period.key === "dates" ? (period.from ?? "") : ""}
                inputClassName="mt-1 w-full rounded border border-[#3D4F63]/30 px-2 py-1.5 text-sm"
              />
            </label>
            <label className="block">
              <span className="font-mono text-[10px] uppercase tracking-[0.2em] text-[#3D4F63]/60">{t("filters.to")}</span>
              <DateField
                name="au"
                defaultValue={period.key === "dates" ? (period.to ?? "") : ""}
                inputClassName="mt-1 w-full rounded border border-[#3D4F63]/30 px-2 py-1.5 text-sm"
              />
            </label>
          </div>
          <p className="text-xs text-[#3D4F63]/60">{t("filters.datesHint")}</p>
          <button
            type="submit"
            className="w-full rounded bg-[#3D4F63] px-3 py-1.5 font-mono text-[10px] uppercase tracking-[0.2em] text-white"
          >
            {t("filters.apply")}
          </button>
        </form>
        </AdminFilterPanel>
      </section>

      {/* Formulaire ajout */}
      <section className="rounded-lg border border-[#3D4F63]/20 bg-white p-6">
        <h2 className="font-display text-xl font-bold uppercase tracking-[0.05em]">
          {t("add.title")}
        </h2>
        <p className="mt-1 text-xs text-[#3D4F63]/70">
          {t("add.intro")}
        </p>
        <SaleForm luPlaces={adminLuPlaces()} />
      </section>

      {/* Onglets de vue */}
      <section>
        <div className="mb-4 flex items-center gap-2" data-admin-chips>
          <Link
            href={qs({ vue: "liste" })}
            className={`rounded-full px-4 py-1.5 font-mono text-[10px] uppercase tracking-[0.2em] ${
              vue === "liste" ? "bg-[#3D4F63] text-white" : "border border-[#3D4F63]/20 text-[#3D4F63]"
            }`}
          >
            {t("tabs.list", { count: totalCount })}
          </Link>
          <Link
            href={qs({ vue: "commune" })}
            className={`rounded-full px-4 py-1.5 font-mono text-[10px] uppercase tracking-[0.2em] ${
              vue === "commune" ? "bg-[#3D4F63] text-white" : "border border-[#3D4F63]/20 text-[#3D4F63]"
            }`}
          >
            {t("tabs.byCommune", { count: communeCount })}
          </Link>
        </div>

        {error && (
          <p className="rounded border border-red-300 bg-red-50 p-3 text-sm text-red-700">
            {t("loadError")}
            <ErreurExpliquee cle="commun.lecture" suite />
          </p>
        )}
        {!error && rows.length === 0 && (
          <ListeVide cle={!communeFilter && !agentFilter && !periodFiltered ? "ventes.liste" : "ventes.filtre"} />
        )}
        {!error && rows.length > 0 && (
          <p className="mb-3 flex flex-wrap gap-x-6 text-sm">
            <StatutExplique statut="vente_comparable.compte">{t("comparable.counts")}</StatutExplique>
            <StatutExplique statut="vente_comparable.ignoree">{t("comparable.ignored")}</StatutExplique>
            {rows.some((r) => isUpcomingSale(r.date_acte, today)) ? <StatutExplique statut="vente_comparable.a_venir">{t("upcoming.badge")}</StatutExplique> : null}
          </p>
        )}

        {/* Vue LISTE ou PAR LOCALITE : composant non async (VentesTableau) */}
        {!error && rows.length > 0 && (
          <VentesTableau vue={vue} lignes={lignes} colonneComparableAbsente={overrideColumnMissing} />
        )}
      </section>

      {/* Totaux des commissions des ventes affichees */}
      {!error && (
        <section className="space-y-4" data-sales-totals>
          <div>
            <h2 className="font-display text-xl font-bold uppercase tracking-[0.05em]">{t("totals.title")}</h2>
            <p className="mt-1 text-xs text-[#3D4F63]/70">{periodText}</p>
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            {(
              [
                ["totals.ht", totals.ht],
                ["totals.tva", totals.tva],
                ["totals.ttc", totals.ttc],
              ] as const
            ).map(([key, value]) => (
              <div key={key} className="rounded-lg border border-[#3D4F63]/20 bg-white p-5">
                <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-[#3D4F63]/60">{t(key)}</p>
                <p className="mt-1 font-display text-3xl font-bold"><Valeur type="prixCentimes" valeur={value} /></p>
              </div>
            ))}
          </div>
          <p className="text-xs text-[#3D4F63]/70">{t("totals.notProvided", { count: totals.notProvided, total: totals.count })}</p>
          {upcomingTotals.count > 0 && (
            <p className="text-xs text-[#3D4F63]/70" data-sales-upcoming-total>
              <TexteEntier texte={t("upcoming.total", { count: upcomingTotals.count, ht: formatPrice(upcomingTotals.ht, ADMIN_LOCALE, { decimals: 2 }) })} />
            </p>
          )}

          <h2 className="pt-4 font-display text-xl font-bold uppercase tracking-[0.05em]">{t("recap.title")}</h2>
          <AdminTable cadre="rounded-lg border border-[#3D4F63]/20 bg-white" data-card-primary="1" className="text-sm">
            <thead className="bg-[#3D4F63]/5 text-left">
              <tr>
                <th className="px-3 py-2 font-mono text-[10px] uppercase tracking-[0.15em]">{t("col.agent")}</th>
                <th className="k-num px-3 py-2 font-mono text-[10px] uppercase tracking-[0.15em]">{t("recap.sales")}</th>
                <th className="k-num px-3 py-2 font-mono text-[10px] uppercase tracking-[0.15em]">{t("recap.notProvided")}</th>
                <th className="k-num px-3 py-2 font-mono text-[10px] uppercase tracking-[0.15em]">{t("recap.ht")}</th>
                <th className="k-num px-3 py-2 font-mono text-[10px] uppercase tracking-[0.15em]">{t("recap.ttc")}</th>
                <th className="k-num px-3 py-2 font-mono text-[10px] uppercase tracking-[0.15em]">{t("recap.agentShare")}</th>
                <th className="k-num px-3 py-2 font-mono text-[10px] uppercase tracking-[0.15em]">{t("recap.mapaShare")}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#3D4F63]/10">
              {recap.map((a) => (
                <tr key={a.key}>
                  <td className="px-3 py-2 font-medium">{agentName(a.key)}</td>
                  <td className="k-num px-3 py-2 font-mono text-xs"><Valeur type="nombre" valeur={a.count} /></td>
                  <td className="k-num px-3 py-2 font-mono text-xs"><Valeur type="nombre" valeur={a.notProvided} /></td>
                  <td className="k-num px-3 py-2 font-mono text-xs"><Valeur type="prixCentimes" valeur={a.ht} /></td>
                  <td className="k-num px-3 py-2 font-mono text-xs font-bold"><Valeur type="prixCentimes" valeur={a.ttc} /></td>
                  <td className="k-num px-3 py-2 font-mono text-xs">
                    <Valeur type="prixCentimes" valeur={a.agentHt} /> <span className="text-[#3D4F63]/50">(<Valeur texte={t("recap.share", { pct: a.sharePct })} />)</span>
                  </td>
                  <td className="k-num px-3 py-2 font-mono text-xs"><Valeur type="prixCentimes" valeur={a.mapaHt} /></td>
                </tr>
              ))}
            </tbody>
          </AdminTable>
          {agentsSource === "erreur" ? <AdminNotice kind="read_error" /> : agentsSource !== "saved" && <p className="text-xs text-[#3D4F63]/60"><TexteEntier texte={t("recap.defaults", { pct: DEFAULT_AGENT_SHARE_PCT })} /></p>}
        </section>
      )}
    </div>
    </>
  );
}
