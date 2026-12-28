"use client";

// Photos d'une commune (etape 1B, dec. 2026) : ajout, description par langue,
// retrait du site (la photo reste gardee et peut etre remise).
import { useState, useTransition } from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { BoutonFerme } from "@/components/admin/aide/BoutonFerme";
import { ErreurExpliquee } from "@/components/admin/aide/ErreurExpliquee";
import { ListeVide } from "@/components/admin/aide/ListeVide";
import { saveCityPhotoAlt, setCityPhotoHidden, uploadCityPhoto, type CityPageResult } from "@/app/admin/pages-villes/actions";
import { CITY_LANGS, type CityLang } from "@/lib/city-page-text";
import { compressImageFile } from "@/lib/image-compress";
import { isOptimizedImageSrc } from "@/lib/image-hosts";
import { MAX_PHOTO_BYTES, MAX_PHOTO_MB } from "@/lib/images/limits";

export type AdminCityPhoto = { id: string; url: string; hidden: boolean; alt_fr: string | null; alt_en: string | null; alt_de: string | null };

export function CityPhotos({ slug, photos }: { slug: string; photos: AdminCityPhoto[] }) {
  const t = useTranslations("admin_city_pages");
  const router = useRouter();
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [errors, setErrors] = useState<string[]>([]);

  async function add(files: FileList | null, input: HTMLInputElement) {
    const list = Array.from(files ?? []);
    if (!list.length) return;
    const failed: string[] = [];
    setErrors([]);
    for (let i = 0; i < list.length; i++) {
      setProgress({ done: i + 1, total: list.length });
      const fail = (reason: string) => failed.push(t("photo_failure", { name: list[i].name, reason }));
      if (list[i].size > MAX_PHOTO_BYTES) {
        fail(t("err_file_too_large", { max: MAX_PHOTO_MB }));
        continue;
      }
      try {
        const fd = new FormData();
        fd.append("file", await compressImageFile(list[i]));
        const r = await uploadCityPhoto(slug, fd);
        if (!r.ok) fail(r.error);
      } catch {
        fail(t("err_network"));
      }
    }
    input.value = "";
    setProgress(null);
    setErrors(failed);
    router.refresh();
  }

  return (
    <div className="space-y-5" data-city-photos>
      <label className={`inline-flex min-h-11 cursor-pointer items-center rounded-full bg-ink px-6 text-sm font-semibold text-bg hover:opacity-90 ${progress ? "pointer-events-none opacity-60" : ""}`}>
        <input type="file" multiple accept="image/*,.heic,.heif" className="sr-only" disabled={progress != null} onChange={(e) => void add(e.target.files, e.target)} />
        {progress ? t("photo_sending", { done: progress.done, total: progress.total }) : t("photo_add")}
      </label>
      {errors.length ? (
        <ul role="alert" className="list-disc space-y-1 rounded-xl border border-red-600/60 bg-red-600/10 p-4 pl-8 text-sm text-red-800">
          {errors.map((e) => (
            <li key={e}>{e}</li>
          ))}
        </ul>
      ) : null}
      {photos.length === 0 ? <ListeVide cle="villes.photos" /> : null}
      <ul className="grid grid-cols-1 gap-5 sm:grid-cols-2 xl:grid-cols-3">
        {photos.map((p, i) => (
          <PhotoCard key={p.id} photo={p} n={i + 1} />
        ))}
      </ul>
    </div>
  );
}

function PhotoCard({ photo, n }: { photo: AdminCityPhoto; n: number }) {
  const t = useTranslations("admin_city_pages");
  const router = useRouter();
  const [alts, setAlts] = useState<Record<CityLang, string>>({ fr: photo.alt_fr ?? "", en: photo.alt_en ?? "", de: photo.alt_de ?? "" });
  const [busy, start] = useTransition();
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const run = (fn: () => Promise<CityPageResult>) =>
    start(async () => {
      setNotice(null);
      try {
        const r = await fn();
        setNotice(r.ok ? { ok: true, text: t("saved") } : { ok: false, text: r.error });
        if (r.ok) router.refresh();
      } catch {
        setNotice({ ok: false, text: t("err_network") });
      }
    });

  return (
    <li className={`min-w-0 space-y-3 rounded-2xl border bg-bg-soft p-4 ${photo.hidden ? "border-dashed border-ink/30" : "border-ink/15"}`}>
      <div className="relative aspect-[3/2] overflow-hidden rounded-lg">
        <Image src={photo.url} alt={t("photo_n", { n })} fill sizes="(min-width: 40rem) 320px, 90vw" unoptimized={!isOptimizedImageSrc(photo.url)} className={`object-cover ${photo.hidden ? "opacity-40" : ""}`} />
      </div>
      {photo.hidden ? <p className="text-sm font-semibold text-red-700">{t("photo_is_hidden")}</p> : null}
      {CITY_LANGS.map((l) => (
        <label key={l} className="block">
          <span className="block text-xs font-semibold text-ink">{t("field_alt", { lang: t(`lang_${l}`) })}</span>
          <input lang={l} maxLength={160} value={alts[l]} onChange={(e) => setAlts((a) => ({ ...a, [l]: e.target.value }))} className="mt-1 block min-h-11 w-full rounded-lg border border-ink/30 bg-bg px-3 text-base text-ink focus:border-ink focus:outline-none" />
        </label>
      ))}
      <BoutonFerme enCours={busy}>
        <span className="flex flex-wrap gap-2">
          <button type="button" disabled={busy} onClick={() => run(() => saveCityPhotoAlt(photo.id, alts))} className="min-h-11 rounded-full bg-ink px-4 text-sm font-semibold text-bg hover:opacity-90 disabled:opacity-60">
            {t("save_alt")}
          </button>
          <button type="button" disabled={busy} onClick={() => run(() => setCityPhotoHidden(photo.id, !photo.hidden))} className="min-h-11 rounded-full border border-ink/30 px-4 text-sm font-semibold text-ink hover:border-ink disabled:opacity-60">
            {photo.hidden ? t("photo_show") : t("photo_hide")}
          </button>
        </span>
      </BoutonFerme>
      <p role="status" className={`text-sm font-semibold ${notice?.ok ? "text-emerald-700" : "text-red-700"}`}>
        {notice?.text}
        {notice && !notice.ok ? <ErreurExpliquee cle="fiches.enregistrement" suite /> : null}
      </p>
    </li>
  );
}
