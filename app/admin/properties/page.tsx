import Link from "next/link";
import { publicCoverUrl } from "@/lib/property-images";
import { dbFailure } from "@/lib/admin/action-result";
import { getTranslations } from "next-intl/server";
import { ADMIN_LOCALE, formatDateTime } from "@/lib/datetime";
import { requireAdminPage } from "@/lib/admin/require-admin";
import { PropertiesTable } from "@/components/admin/PropertiesTable";
import { AidePage } from "@/components/admin/aide/AidePage";
import { ErreurExpliquee } from "@/components/admin/aide/ErreurExpliquee";
import { ListeVide } from "@/components/admin/aide/ListeVide";
import { StatutExplique } from "@/components/admin/aide/StatutExplique";
import { LIGNES_AFFICHEES, ListeCoupee } from "@/components/admin/ListeCoupee";
import { toutesPages } from "@/lib/crm/pages";
import { AdminNotice } from "@/components/admin/AdminNotice";
import { isPropertyToComplete, propertyGaps } from "@/lib/admin/property-gaps";
import { isPropertyType, PROPERTY_TYPE_GROUP_KEYS } from "@/lib/taxonomy/property-types";
import { getTypeGroup, matchesTypeQuery } from "@/lib/property-types";
import { TexteEntier } from "@/components/ui/NomPropre";
import { safeError } from "@/lib/security/safe-log";
import { Biens } from "@/components/admin/a27/Biens";
import { etatA27 } from "@/lib/admin2027/activation";
import { ADRESSE_GESTION_BIENS } from "@/lib/admin2027/menu";
import { chargerBiensSuivis } from "@/lib/biens/donnees";
import { lireFiltresBiens, trierEtFiltrer } from "@/lib/biens/liste";
import { supabaseService } from "@/lib/supabase-service";

export const dynamic = "force-dynamic";

export default async function AdminPropertiesPage({
  searchParams,
}: {
  searchParams: Promise<{ featured?: string; q?: string; transaction?: string; tab?: string; todo?: string; type?: string; vue?: string; etat?: string; ligne?: string; tri?: string }>;
}) {
  // Garde serveur (etape 1) : admin de la liste en double authentification.
  const { supabase } = await requireAdminPage();
  const raw = await searchParams;
  // Nouvel admin (janv. 2027) : la liste avec note, demandes et recherches.
  // Cette page-ci (publier, archiver, ordre) y reste ouverte avec vue=gestion
  // ou un de ses propres filtres.
  const { actif } = await etatA27();
  if (actif && raw.vue !== "gestion" && !raw.featured && !raw.tab && !raw.todo && !raw.type && !raw.transaction) {
    const biens = await chargerBiensSuivis(supabaseService());
    const filtres = lireFiltresBiens(raw);
    return <Biens biens={biens && trierEtFiltrer(biens, filtres)} total={biens?.length ?? 0} filtres={filtres} aide={<AidePage route="/admin/properties" />} />;
  }
  const adresseTous = actif ? ADRESSE_GESTION_BIENS : "/admin/properties";
  // Parametres d'adresse : textes bornes, transaction de la liste fermee.
  const sp = {
    featured: raw.featured,
    tab: raw.tab,
    q: typeof raw.q === "string" ? raw.q.slice(0, 200) : undefined,
    transaction: raw.transaction === "sale" || raw.transaction === "rent" ? raw.transaction : undefined,
    // Etape 1D : filtre « A completer » (biens publies avec un manque),
    // memes biens que la pastille du menu (lib/admin/property-gaps.ts).
    todo: raw.todo === "1",
    // Type (dec. 2026) : un type de la source unique (avec ses types precis
    // s'il est large) ou un groupe entier ("g:<groupe>").
    type: typeof raw.type === "string" && (isPropertyType(raw.type) || PROPERTY_TYPE_GROUP_KEYS.some((g) => raw.type === `g:${g}`)) ? raw.type : undefined,
  };

  // Onglets Actifs / Archives (oct. 2026). La colonne archived_at n'existe
  // qu'apres le SQL supabase/manual/20261005_archivage_biens.sql : sans
  // elle, la requete filtree echoue et on retombe sur la liste complete,
  // actions d'archivage desactivees (message explicite).
  const archivedTab = sp.tab === "archived" && !sp.todo;
  const tArchive = await getTranslations({ locale: ADMIN_LOCALE, namespace: "admin_properties" });
  const tOrdre = await getTranslations({ locale: ADMIN_LOCALE, namespace: "admin_ordre" });
  const SELECT_BASE =
    "id,slug,transaction,country,city,title_fr,price,surface,bedrooms,energy,is_published,is_featured,featured_order,property_images(url,sort),property_type,price_on_demand";
  // Tous les biens sont lus (IA78) : recherche et comptes portent sur la liste
  // entiere ; l'ecran montre les 500 premiers et dit combien il en manque.
  const buildQuery = (withArchive: boolean) => toutesPages((de, a) => {
    let q = supabase
      .from("properties")
      .select(withArchive ? `${SELECT_BASE},archived_at` : SELECT_BASE)
      .order(withArchive && archivedTab ? "archived_at" : "created_at", { ascending: false })
      .order("id")
      .range(de, a);
    if (sp.todo) q = q.eq("is_published", true);
    if (withArchive) q = archivedTab ? q.not("archived_at", "is", null) : q.is("archived_at", null);
    if (sp.featured === "1") q = q.eq("is_featured", true);
    if (sp.transaction) q = q.eq("transaction", sp.transaction);
    return q;
  });
  let archiveReady = true;
  let { data, error } = await buildQuery(true);
  if (error && /archived_at/.test(error.message ?? "")) {
    archiveReady = false;
    ({ data, error } = await buildQuery(false));
    if (archivedTab) data = [];
  }
  if (error) {
    console.error("[admin/properties] query error:", safeError(error));
  }
  type ListRow = {
    id: string; slug: string | null; transaction: string | null; country: string | null; city: string | null;
    title_fr: string | null; price: number | null; surface: number | null; bedrooms: number | null;
    energy: string | null; is_published: boolean | null; is_featured: boolean | null;
    property_images: unknown; archived_at?: string | null;
    property_type?: string | null; price_on_demand?: boolean | null;
  };
  const list = (data ?? []) as unknown as ListRow[];
  const filtered = list.filter((p) => {
    if (sp.todo && !isPropertyToComplete(p)) return false;
    if (sp.type) {
      const groupKey = sp.type.startsWith("g:") ? sp.type.slice(2) : null;
      if (groupKey ? getTypeGroup(p.property_type) !== groupKey : !matchesTypeQuery(p.property_type, sp.type)) return false;
    }
    if (!sp.q) return true;
    const needle = sp.q.toLowerCase();
    const hay = `${p.slug ?? ""} ${p.title_fr ?? ""} ${p.city ?? ""}`.toLowerCase();
    return hay.includes(needle);
  });
  const filtre = Boolean(sp.q || sp.transaction || sp.type || sp.featured === "1");
  const rows = filtered.slice(0, LIGNES_AFFICHEES).map((p) => {
    type Img = { url: string; sort: number | null };
    // Photo principale : meme regle que le site (lib/property-images.ts).
    const cover = publicCoverUrl((p.property_images as Img[] | null) ?? []);
    return {
      id: p.id,
      slug: p.slug,
      title: p.title_fr,
      city: p.city,
      country: p.country && tArchive.has(`country_${p.country}`) ? tArchive(`country_${p.country}`) : p.country,
      transaction: p.transaction,
      transaction_label:
        p.transaction && tArchive.has(`transaction_${p.transaction}`)
          ? tArchive(`transaction_${p.transaction}`)
          : (p.transaction ?? ""),
      price: p.price,
      surface: p.surface,
      bedrooms: p.bedrooms,
      energy: p.energy,
      cover,
      is_published: !!p.is_published,
      is_featured: !!p.is_featured,
      archived_label: p.archived_at
        ? tArchive("archived_on", { date: formatDateTime(p.archived_at) })
        : null,
      gaps_label: sp.todo
        ? tArchive("gaps_label", { list: propertyGaps(p).map((g) => tArchive(`gap_${g}`)).join(", ") })
        : null,
    };
  });

  return (
    <>
    <AidePage route="/admin/properties" />
    <div className="space-y-8">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="font-mono text-[11px] uppercase tracking-[0.3em] text-[#e0af6e]">
            <TexteEntier texte={tArchive("console_kicker")} />
          </p>
          <h1 className="mt-2 font-display text-4xl font-bold text-[#3D4F63]">
            {tArchive("list_title")}
          </h1>
          <p className="mt-1 text-sm text-[#3D4F63]/70">
            {tArchive("list_count", { count: filtered.length })}
            {". "}
            {tArchive("list_hint")}
          </p>
          {error && (
            <div className="mt-2"><AdminNotice kind="read_error" reason={(await dbFailure(error, "properties")).message} /><ErreurExpliquee cle="commun.lecture" suite /></div>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          <Link
            href={adresseTous}
            className={`rounded-full px-4 py-2 font-mono text-xs uppercase tracking-[0.2em] ${
              !sp.featured && !sp.todo
                ? "bg-[#3D4F63] text-[#F5EFE1]"
                : "border border-[#3D4F63]/20 text-[#3D4F63]"
            }`}
          >
            {tArchive("filter_all")}
          </Link>
          <Link
            href="/admin/properties?featured=1"
            className={`rounded-full px-4 py-2 font-mono text-xs uppercase tracking-[0.2em] ${
              sp.featured === "1"
                ? "bg-[#e0af6e] text-white"
                : "border border-[#3D4F63]/20 text-[#3D4F63]"
            }`}
          >
            {tArchive("filter_featured")}
          </Link>
          <Link
            href="/admin/properties?todo=1"
            data-filter-to-complete
            className={`rounded-full px-4 py-2 font-mono text-xs uppercase tracking-[0.2em] ${
              sp.todo ? "bg-ink text-bg" : "border border-ink/20 text-ink"
            }`}
          >
            {tArchive("filter_to_complete")}
          </Link>
          <Link
            href="/admin/properties/new"
            className="rounded-full bg-[#e0af6e] px-4 py-2 font-mono text-xs uppercase tracking-[0.2em] text-white transition-colors hover:bg-[#3D4F63]"
          >
            {tArchive("new_property")}
          </Link>
        </div>
      </header>
      {!archiveReady && (
        <p className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">
          {tArchive("migration_missing")}
        </p>
      )}
      <nav className="flex flex-wrap gap-2" data-admin-chips>
        <Link
          href={adresseTous}
          className={`rounded-full px-4 py-2 font-mono text-xs uppercase tracking-[0.2em] ${
            !archivedTab ? "bg-[#3D4F63] text-[#F5EFE1]" : "border border-[#3D4F63]/20 text-[#3D4F63]"
          }`}
        >
          {tArchive("tab_active")}
        </Link>
        <Link
          href="/admin/properties?tab=archived"
          className={`rounded-full px-4 py-2 font-mono text-xs uppercase tracking-[0.2em] ${
            archivedTab ? "bg-[#3D4F63] text-[#F5EFE1]" : "border border-[#3D4F63]/20 text-[#3D4F63]"
          }`}
        >
          {tArchive("tab_archived")}
        </Link>
        <Link
          href="/admin/properties/ordre"
          className="rounded-full border border-ink/20 px-4 py-2 font-mono text-xs uppercase tracking-[0.2em] text-ink"
        >
          {tOrdre("onglet_lien")}
        </Link>
      </nav>
      {sp.todo && <p className="text-sm text-ink/70">{tArchive("to_complete_hint")}</p>}
      {!archivedTab && rows.length > 0 ? (
        <p className="flex flex-wrap items-center gap-x-6 gap-y-2 text-sm font-semibold text-ink">
          {(["published", "draft"] as const).filter((s) => rows.some((r) => r.is_published === (s === "published"))).map((s) => (
            <StatutExplique key={s} statut={`bien.${s}`}>{tArchive(`status_${s}`)}</StatutExplique>
          ))}
        </p>
      ) : null}
      <ListeCoupee total={filtered.length} />
      {archivedTab && rows.length === 0 && !filtre ? (
        <ListeVide cle="biens.archives" />
      ) : (
        <PropertiesTable
          rows={rows}
          mode={archivedTab ? "archived" : "active"}
          archiveEnabled={archiveReady}
          labels={{
            archive: tArchive("archive"),
            restore: tArchive("restore"),
            delete: tArchive("delete"),
            purgeMedia: tArchive("purge_media"),
            archivedCol: tArchive("archived_col"),
            archiveConfirm: tArchive("archive_confirm"),
            deleteTitle: tArchive("delete_title"),
            deleteBodyTemplate: tArchive.raw("delete_body") as string,
            deleteInputLabel: tArchive("delete_input_label"),
            deleteMismatch: tArchive("delete_mismatch"),
            cancel: tArchive("cancel"),
            deletedMediaTitle: tArchive("deleted_media_title"),
            deletedNoMedia: tArchive("deleted_no_media"),
            purgeConfirm: tArchive("purge_confirm"),
            purgeDoneTemplate: tArchive.raw("purge_done") as string,
            errorTemplate: tArchive.raw("error") as string,
          }}
          videCle={sp.todo && !filtre ? "biens.a_completer" : filtre ? "biens.filtre" : "biens.liste"}
        />
      )}
    </div>
    </>
  );
}
