import Link from "next/link";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { ADMIN_LOCALE } from "@/lib/datetime";
import { requireAdminPage } from "@/lib/admin/require-admin";
import { blocRendezVous } from "@/app/admin/agenda/bloc";
import { AidePage } from "@/components/admin/aide/AidePage";
import { StatutExplique } from "@/components/admin/aide/StatutExplique";
import { PropertyVideoForm } from "@/components/admin/PropertyVideoForm";
import { adminLuPlaces, foreignCitySuggestions } from "@/lib/admin/property-location";
import { PropertyEditForm } from "@/components/admin/PropertyEditForm";
import { cityPageOptions } from "@/lib/internal-links";
import { loadListingModels } from "@/lib/listing/model-server";
import { modelesLisibles } from "@/lib/admin/modeles-lisibles";
import { PhotoAltEditor } from "@/components/admin/PhotoAltEditor";
import { propertyPathFor, seoContext } from "@/lib/listing/property-paths";
import { selectPublicImages } from "@/lib/property-images";
import { storagePathOf } from "@/lib/admin/property-photos-save";
import { typeName } from "@/lib/listing/listing-seo";
import { sanitizeListingData } from "@/lib/listing/listing-data";
import { PropertyPhotosSection } from "@/components/admin/PropertyPhotosSection";
import { RevalidateButton } from "@/components/admin/RevalidateButton";
import type { PhotoData } from "@/components/admin/PhotoManager";
import { ImportSummaryBanner } from "@/components/admin/ImportSummaryBanner";
import { draftTodo } from "@/lib/import-listing/todo";
import { loadClaudeUsage } from "@/lib/claude/usage";
import { getUsdPerEur } from "@/lib/claude/usd-rate";
import { TexteEntier } from "@/components/ui/NomPropre";
import { LectureImpossible } from "@/components/admin/LectureImpossible";
import { safeError } from "@/lib/security/safe-log";
import { Retour } from "@/app/admin/_k/Retour";
import { Epingler } from "@/components/admin/a27/Epingler";
import { OuvrirChamp } from "@/components/admin/a27/OuvrirChamp";
import { CompatiblesBien } from "./_compatibles/CompatiblesBien";
import "./_compatibles/compatibles.css";

export const dynamic = "force-dynamic";
// Amelioration des photos (nov. 2026) : une photo par appel.
export const maxDuration = 300;

export default async function AdminPropertyEditPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ import?: string; created?: string }>;
}) {
  // Garde serveur (etape 1) : admin de la liste en double authentification.
  const { supabase, user } = await requireAdminPage();
  const { id } = await params;
  const sp = await searchParams;
  const imported = sp.import === "1";
  const cree = sp.created === "1";
  const tc = await getTranslations({ locale: ADMIN_LOCALE, namespace: "admin_complements" });
  const t = await getTranslations({ locale: ADMIN_LOCALE, namespace: "admin_properties" });
  const tl = await getTranslations({ locale: ADMIN_LOCALE, namespace: "admin_listing" });
  const ta27 = await getTranslations({ locale: ADMIN_LOCALE, namespace: "admin_2027" });

  // Select elargi a toutes les colonnes de contenu de `properties` :
  // PropertyEditForm doit pouvoir modifier chaque champ de la fiche.
  const { data, error } = await supabase
    .from("properties")
    // Chaîne unique (littéral) requise : Supabase infère le type des colonnes
    // sélectionnées à partir du littéral exact passé à .select() : une
    // concaténation ou un .join() runtime dégrade le type en GenericStringError.
    .select(
      "id, slug, property_type, title_fr, title_en, title_de, description_fr, description_en, description_de, short_description_fr, short_description_en, short_description_de, price, price_on_demand, price_min, price_max, city, country, transaction, video_url, badge, badge_size, badge_position, surface, living_surface, usable_surface, land_surface, terrace_surface, balcony_surface, garden_surface, kitchen_surface, area_total, bedrooms, bathrooms, douches, wc, bureaux, locaux_stockage, floor, has_laundry, has_dressing, has_pool, parking, energy, thermal, ges, year, year_built, amenities, current_use, potential_use, status, is_published",
    )
    .eq("id", id)
    .maybeSingle();

  // Panne (IA71) : la page le dit, elle n'est pas « introuvable ». Un
  // identifiant mal ecrit (22P02) reste une page introuvable.
  if (error && error.code !== "22P02") {
    console.error("[admin/properties/[id]] lecture", safeError(error));
    return <><AidePage route="/admin/properties/[id]" /><LectureImpossible parent="/admin/properties" erreur={error} /></>;
  }
  if (!data) notFound();

  // Type de mandat (oct. 2026) : colonne ajoutee par le SQL 16. Lue a part
  // pour que la fiche reste editable tant que ce SQL n'est pas execute
  // (colonne absente : boutons desactives, rien n'est envoye).
  const refRes = await supabase.from("properties").select("reference").eq("id", id).maybeSingle();
  const reference = (refRes.data as { reference?: string | null } | null)?.reference ?? String(data.id).slice(0, 8);
  // Agenda (SQL 94) : rien n'est lu dans l'ancien admin.
  const rendezVous = await blocRendezVous(supabase, user.email, "bien", String(data.id), String(data.id));
  const mandateRes = await supabase.from("properties").select("mandate_type").eq("id", id).maybeSingle();
  // Consommation Claude (SQL 40) : "base pas encore prete" tant qu'absent.
  const claudeUsage = await loadClaudeUsage(supabase, await getUsdPerEur());
  const mandateAvailable = !mandateRes.error;
  const mandateType = mandateAvailable ? ((mandateRes.data as { mandate_type?: string | null } | null)?.mandate_type ?? null) : null;
  // Bandeaux (SQL 35, nov. 2026) : meme principe ; colonnes absentes =
  // listes desactivees et mention "enregistrables apres le SQL 35".
  const bannerRes = await supabase.from("properties").select("status_banner, banner_position, banner_color").eq("id", id).maybeSingle();
  const bannerAvailable = !bannerRes.error;
  const bannerRow = bannerAvailable ? ((bannerRes.data as { status_banner?: string | null; banner_position?: string | null; banner_color?: string | null } | null) ?? null) : null;
  // Modele d'annonce (SQL 17) : meme principe, colonne listing_data.
  const listingRes = await supabase.from("properties").select("listing_data").eq("id", id).maybeSingle();
  const listingAvailable = !listingRes.error;
  const listingData = listingAvailable ? ((listingRes.data as { listing_data?: unknown } | null)?.listing_data ?? null) : null;
  const [models, modelesLus] = await Promise.all([loadListingModels(), modelesLisibles(supabase)]);
  // Croisements (16 dec. 2026) : etat de publication (alerte, avant-premiere).
  const publie = data.is_published === true;

  // Referencement (oct. 2026) : textes alternatifs des photos (SQL 20) et
  // apercu Google de la fiche.
  const altRes = await supabase.from("property_images").select("url, sort, alt_fr, alt_en, alt_de, room_id").eq("property_id", id).order("sort", { ascending: true });
  const altAvailable = !altRes.error;
  // Memes photos que la fiche publique (anciennes images Apimo masquees exclues).
  const altRows = selectPublicImages((altRes.data as { url: string; sort: number | null; alt_fr: string | null; alt_en: string | null; alt_de: string | null; room_id: string | null }[] | null) ?? []).map((r) => ({
    url: r.url,
    room_id: r.room_id,
    alt_fr: r.alt_fr ?? "",
    alt_en: r.alt_en ?? "",
    alt_de: r.alt_de ?? "",
  }));
  const photosWithoutAlt = altAvailable ? altRows.filter((r) => !r.alt_fr || !r.alt_en || !r.alt_de).length : null;
  const listingRooms = sanitizeListingData(listingData).levels.flatMap((lv) => lv.rooms);
  const seoCtx = { fr: seoContext("fr"), en: seoContext("en"), de: seoContext("de") };
  const pType = (data as { property_type?: string | null }).property_type ?? null;
  const altCtx = Object.fromEntries(
    (["fr", "en", "de"] as const).map((l) => [l, { seo: seoCtx[l].seo, typeLabel: typeName(pType, l, seoCtx[l].types, seoCtx[l].subtypes[pType ?? ""]) }]),
  ) as Record<"fr" | "en" | "de", { seo: (typeof seoCtx)["fr"]["seo"]; typeLabel: string }>;

  // Photos depuis la table `property_images` (schema
  // réel = table jointe, pas colonne jsonb). cover = sort 0.
  // Reconstruire le path bucket à partir de l'URL publique : Supabase Storage
  // public URL pattern = `.../storage/v1/object/public/{bucket}/{path}`.
  // On extrait ce qui suit `/property-images/` pour permettre les deletes.
  const { data: imgs, error: imgsErr } = await supabase
    .from("property_images")
    .select("url, sort")
    .eq("property_id", id)
    .order("sort", { ascending: true });
  // Nov. 2026 : l'admin montre EXACTEMENT les photos de la fiche publique
  // (meme regle, lib/property-images.ts). Avant, il montrait aussi les
  // anciennes images Apimo, que la fiche masque des qu'une photo a ete
  // envoyee depuis l'admin (ex. 19 photos dans l'admin, 12 sur la fiche).
  // Les lignes masquees restent en base, jamais supprimees.
  const imgRows = (imgs ?? []).map((r) => ({ url: r.url ?? "", sort: r.sort as number | null }));
  const publicRows = selectPublicImages(imgRows);
  const hiddenPhotos = imgRows.length - publicRows.length;
  const initialPhotos: PhotoData[] = publicRows.map((row, i) => ({
    url: row.url,
    path: storagePathOf(row.url),
    isCover: i === 0,
    order: i,
  }));
  // Adresse publique a jour de la fiche (meme calcul que le site).
  const publicPath = data.slug ? `/fr${propertyPathFor(data as Parameters<typeof propertyPathFor>[0], "fr")}` : null;

  // Import d'une annonce (nov. 2026) : champs a completer du brouillon.
  const importTodo = imported
    ? draftTodo(
        {
          title_fr: data.title_fr ?? null,
          transaction: data.transaction ?? null,
          property_type: data.property_type ?? null,
          country: data.country ?? null,
          city: data.city ?? null,
          price: data.price ?? null,
          price_on_demand: data.price_on_demand ?? null,
          living_surface: data.living_surface ?? null,
          bedrooms: data.bedrooms ?? null,
          energy: data.energy ?? null,
          description_fr: data.description_fr ?? null,
        },
        t("import_title_fallback"),
      )
    : undefined;

  const countryLabel =
    data.country && t.has(`country_${data.country}`) ? t(`country_${data.country}`) : data.country;
  const transactionLabel =
    data.transaction && t.has(`transaction_${data.transaction}`)
      ? t(`transaction_${data.transaction}`)
      : (data.transaction ?? "");

  return (
    <>
    <AidePage route="/admin/properties/[id]" />
    <div className="space-y-8">
      <header className="space-y-2">
        <Retour parent="/admin/properties" />
        <p className="font-mono text-[11px] uppercase tracking-[0.3em] text-[#e0af6e]">
          {t("edit_kicker")}
        </p>
        <h1 className="font-display text-3xl font-bold text-[#3D4F63]">
          {data.title_fr ?? data.slug ?? data.id}
        </h1>
        <p className="text-sm text-[#3D4F63]/70">
          {[countryLabel, data.city].filter(Boolean).join(" · ")}
          {transactionLabel && (
            <>
              {" · "}
              <span className="font-mono text-[11px] uppercase tracking-[0.2em]">
                {transactionLabel}
              </span>
            </>
          )}
        </p>
        <div className="text-sm font-semibold text-ink">
          <StatutExplique statut={`bien.${publie ? "published" : "draft"}`}>{t(publie ? "status_published" : "status_draft")}</StatutExplique>
        </div>
        {/* Nouvel admin seulement : rien ne s'affiche dans l'ancien. */}
        <Epingler href={`/admin/properties/${data.id}`} reference={reference} />
        {cree && <p role="status" className="rounded-md border border-emerald-300 bg-emerald-50 px-3 py-2 text-sm text-emerald-900"><TexteEntier texte={tc("bien_cree")} /></p>}
      </header>

      {importTodo && <ImportSummaryBanner propertyId={data.id} todo={importTodo} />}

      {/* Rendu seulement dans le nouvel admin, comme les rendez-vous. */}
      {rendezVous ? <p><Link href={`/admin/properties/${data.id}/suivi`} className="inline-flex min-h-11 items-center font-semibold text-ink underline underline-offset-4"><TexteEntier texte={ta27("bien_suivi")} /></Link></p> : null}
      {rendezVous}

      {/* Croisements (16 dec. 2026) : contacts dont la recherche correspond. */}
      <CompatiblesBien bienId={data.id} publie={publie} />

      {/* Formulaire complet de la fiche (description, caractéristiques,
          prix), au-dessus de la section vidéo. */}
      <section className="rounded-2xl border border-[#3D4F63]/15 bg-white p-6">
        <header className="mb-4">
          <p className="font-mono text-[11px] uppercase tracking-[0.3em] text-[#e0af6e]">
            {t("content_kicker")}
          </p>
          <h2 className="mt-1 font-display text-xl font-bold text-[#3D4F63]">
            {t("content_title")}
          </h2>
          <p className="mt-2 text-sm text-[#3D4F63]/70">
            {t("content_hint")}
          </p>
        </header>
        {modelesLus ? null : <p role="alert" className="mb-4 rounded-md border border-ink/15 bg-bg-soft p-4 text-sm text-ink">{tc("modeles_non_lus")}</p>}
        <PropertyEditForm
          propertyId={data.id}
          claudeUsage={claudeUsage}
          mandateAvailable={mandateAvailable}
          banner={{ available: bannerAvailable, coverUrl: initialPhotos[0]?.url ?? null }}
          listing={{
            available: listingAvailable,
            initialData: listingData,
            models: {
              fr: { templates: models.fr.templates, vocab: models.fr.vocab },
              en: { templates: models.en.templates, vocab: models.en.vocab },
              de: { templates: models.de.templates, vocab: models.de.vocab },
            },
            transaction: data.transaction ?? null,
            city: data.city ?? null,
            cityPages: cityPageOptions(),
          }}
          seo={{ slug: data.slug, ctx: seoCtx, photosWithoutAlt }}
          location={{ country: data.country ?? null, city: data.city ?? null, luPlaces: adminLuPlaces(), foreignSuggestions: foreignCitySuggestions() }}
          todo={importTodo}
          initial={{
            property_type: data.property_type ?? null,
            mandate_type: mandateType,
            status_banner: bannerRow?.status_banner ?? null,
            banner_position: bannerRow?.banner_position ?? null,
            banner_color: bannerRow?.banner_color ?? null,
            title_fr: data.title_fr ?? null,
            title_en: data.title_en ?? null,
            title_de: data.title_de ?? null,
            description_fr: data.description_fr ?? null,
            description_en: data.description_en ?? null,
            description_de: data.description_de ?? null,
            short_description_fr: data.short_description_fr ?? null,
            short_description_en: data.short_description_en ?? null,
            short_description_de: data.short_description_de ?? null,
            surface: data.surface ?? null,
            living_surface: data.living_surface ?? null,
            usable_surface: data.usable_surface ?? null,
            land_surface: data.land_surface ?? null,
            terrace_surface: data.terrace_surface ?? null,
            balcony_surface: data.balcony_surface ?? null,
            garden_surface: data.garden_surface ?? null,
            kitchen_surface: data.kitchen_surface ?? null,
            area_total: data.area_total ?? null,
            bedrooms: data.bedrooms ?? null,
            bathrooms: data.bathrooms ?? null,
            douches: data.douches ?? null,
            wc: data.wc ?? null,
            bureaux: data.bureaux ?? null,
            locaux_stockage: data.locaux_stockage ?? null,
            floor: data.floor ?? null,
            has_laundry: data.has_laundry ?? false,
            has_dressing: data.has_dressing ?? false,
            has_pool: data.has_pool ?? false,
            parking: data.parking ?? null,
            energy: data.energy ?? null,
            thermal: data.thermal ?? null,
            ges: data.ges ?? null,
            year: data.year ?? null,
            year_built: data.year_built ?? null,
            price: data.price ?? null,
            price_on_demand: data.price_on_demand ?? false,
            price_min: data.price_min ?? null,
            price_max: data.price_max ?? null,
            amenities: data.amenities ?? null,
            current_use: data.current_use ?? null,
            potential_use: data.potential_use ?? null,
            status: data.status ?? "draft",
            is_published: data.is_published === true,
            badge: data.badge ?? null,
            badge_size: data.badge_size ?? null,
            badge_position: data.badge_position ?? null,
          }}
        />
      </section>

      <section id="champ-video" className="scroll-mt-24 rounded-2xl border border-[#3D4F63]/15 bg-white p-6">
        <header className="mb-4">
          <p className="font-mono text-[11px] uppercase tracking-[0.3em] text-[#e0af6e]">
            {t("video_kicker")}
          </p>
          <h2 className="mt-1 font-display text-xl font-bold text-[#3D4F63]">
            <TexteEntier texte={t("video_title")} />
          </h2>
          <p className="mt-2 text-sm text-[#3D4F63]/70">
            {t("video_hint")}
          </p>
        </header>
        <PropertyVideoForm
          propertyId={data.id}
          initialVideoUrl={data.video_url ?? ""}
        />
      </section>

      {/* Photos via PhotoManager generique (glisser-deposer, photo
          principale, suppression). */}
      <section id="champ-photos" className="scroll-mt-24 rounded-2xl border border-[#3D4F63]/15 bg-white p-6">
        <header className="mb-4">
          <p className="font-mono text-[11px] uppercase tracking-[0.3em] text-[#e0af6e]">
            {t("photos_kicker")}
          </p>
          <h2 className="mt-1 font-display text-xl font-bold text-[#3D4F63]">
            {t("photos_title", { count: initialPhotos.length })}
          </h2>
          <p className="mt-2 text-sm text-[#3D4F63]/70">
            <TexteEntier texte={t("photos_hint")} />
          </p>
        </header>
        {/* Photos illisibles (IA71) : jamais « aucune photo », rien a modifier d'une liste incomplete. */}
        {imgsErr ? (
          <LectureImpossible erreur={imgsErr} />
        ) : (
          <PropertyPhotosSection
            propertyId={data.id}
            initialPhotos={initialPhotos}
            hiddenCount={hiddenPhotos}
          />
        )}
        {publicPath && publie && (
          <a
            href={publicPath}
            target="_blank"
            rel="noopener noreferrer"
            data-view-online
            className="mt-4 inline-flex min-h-11 items-center text-sm text-ink-mid underline decoration-ink/30 underline-offset-4 hover:text-gold"
          >
            <TexteEntier texte={t("view_online")} />
          </a>
        )}
      </section>

      <section className="rounded-2xl border border-[#3D4F63]/15 bg-white p-6" data-admin-photo-alts>
        <header className="mb-4">
          <h2 className="font-display text-xl font-bold text-[#3D4F63]">{tl("alt_title")}</h2>
          <p className="mt-2 text-sm text-[#3D4F63]/70"><TexteEntier texte={tl("alt_hint")} /></p>
        </header>
        {imgsErr ? (
          <LectureImpossible erreur={imgsErr} />
        ) : (
          <PhotoAltEditor
            propertyId={data.id}
            available={altAvailable}
            photos={altRows}
            rooms={listingRooms}
            ctx={altCtx}
            city={data.city ?? null}
            title={data.title_fr ?? ""}
          />
        )}
      </section>

      <section className="rounded-2xl border border-[#3D4F63]/10 bg-[#F5EFE1]/40 p-6">
        <p className="font-mono text-[10px] uppercase tracking-[0.25em] text-[#3D4F63]/70">
          {t("public_preview")}
        </p>
        {publie ? (
          <Link
            href={`/fr/biens/${data.slug ?? data.id}`}
            target="_blank"
            className="mt-2 inline-flex items-center gap-2 font-mono text-xs uppercase tracking-[0.2em] text-[#3D4F63] hover:text-[#e0af6e]"
          >
            {t("view_listing")}
          </Link>
        ) : (
          <p className="mt-2 text-sm text-ink-mid">{tc("pas_en_ligne")}</p>
        )}
        {/* Bouton de mise a jour manuelle de la fiche publique. Utile si
            l'admin veut voir ses modifs immediatement (revalidation de la
            fiche toutes les 30 min). Les server actions
            invalident deja la fiche par slug, ce bouton est un fallback
            de confort. */}
        {data.slug && (
          <div className="mt-4">
            <RevalidateButton path={publicPath ?? `/fr/biens/${data.slug}`} />
          </div>
        )}
      </section>
      <OuvrirChamp />
    </div>
    </>
  );
}
