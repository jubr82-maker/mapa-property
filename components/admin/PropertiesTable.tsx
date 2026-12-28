"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { AdminFilterPanel } from "@/components/admin/AdminFilterPanel";
import { AdminListCard } from "@/components/admin/AdminListCard";
import { AdminSwitch } from "@/components/admin/AdminSwitch";
import {
  setPropertyPublished,
  setPropertyFeatured,
  archiveProperty,
  restoreProperty,
  deleteProperty,
  purgePropertyMedia,
} from "@/app/admin/properties/actions";
import { formatPrice, formatSurface } from "@/lib/format/numbers";
import { PROPERTY_TYPE_GROUPS } from "@/lib/taxonomy/property-types";
import { useRechercheDifferee } from "@/components/admin/useRechercheDifferee";
import { AdminTable } from "@/components/admin/AdminTable";
import { NomPropre } from "@/components/ui/NomPropre";
import { BoutonFerme } from "@/components/admin/aide/BoutonFerme";
import { ListeVide } from "@/components/admin/aide/ListeVide";
import type { CleVide } from "@/lib/admin/aide/vides";

type Row = {
  id: string;
  slug: string | null;
  title: string | null;
  city: string | null;
  country: string | null;
  transaction: string | null;
  /** Libelle traduit de la transaction (cote serveur). */
  transaction_label: string;
  price: number | null;
  surface: number | null;
  bedrooms: number | null;
  energy: string | null;
  cover: string | null;
  is_published: boolean;
  is_featured: boolean;
  /** "Archive le ..." (lib/datetime.ts, Europe/Luxembourg), onglet Archives. */
  archived_label?: string | null;
  /** Etape 1D, filtre « A completer » : manques ecrits en clair (cote serveur). */
  gaps_label?: string | null;
};

/** Libelles next-intl (admin_properties), resolus cote serveur. */
export type PropertiesTableLabels = {
  archive: string;
  restore: string;
  delete: string;
  purgeMedia: string;
  archivedCol: string;
  archiveConfirm: string;
  deleteTitle: string;
  deleteBodyTemplate: string;
  deleteInputLabel: string;
  deleteMismatch: string;
  cancel: string;
  deletedMediaTitle: string;
  deletedNoMedia: string;
  purgeConfirm: string;
  purgeDoneTemplate: string;
  errorTemplate: string;
  /** Plus affiche (videCle le remplace) : accepte pour les captures existantes. */
  emptyList?: string;
};

const fill = (template: string, values: Record<string, string | number>) =>
  template.replace(/\{(\w+)\}/g, (m, k: string) => (k in values ? String(values[k]) : m));

export function PropertiesTable({
  rows,
  mode = "active",
  archiveEnabled = false,
  labels,
  videCle = "biens.liste",
}: {
  rows: Row[];
  mode?: "active" | "archived";
  archiveEnabled?: boolean;
  labels: PropertiesTableLabels;
  /** Texte de la liste vide (lib/admin/aide/vides/biens-site.ts). */
  videCle?: CleVide;
}) {
  const t = useTranslations("admin_properties");
  const tt = useTranslations("property_types");
  const router = useRouter();
  const sp = useSearchParams();
  const [, startTransition] = useTransition();
  // Biens supprimes pendant la session : fichiers restants a supprimer
  // separement (affiches ici car la ligne disparait apres rafraichissement).
  const [deleted, setDeleted] = useState<{ reference: string; media: string[] }[]>([]);

  const setParam = (key: string, value: string) => {
    const next = new URLSearchParams(sp.toString());
    if (value) next.set(key, value);
    else next.delete(key);
    startTransition(() => router.replace(`/admin/properties?${next.toString()}`));
  };
  const chercher = useRechercheDifferee((v) => setParam("q", v));

  return (
    <div className="space-y-4">
      <AdminFilterPanel active={(sp.get("q") ? 1 : 0) + (sp.get("transaction") ? 1 : 0) + (sp.get("type") ? 1 : 0)}>
      <div className="flex flex-wrap items-center gap-3 rounded-xl border border-[#3D4F63]/15 bg-white p-4">
        <input
          type="search"
          placeholder={t("search_placeholder")}
          aria-label={t("search_placeholder")}
          defaultValue={sp.get("q") ?? ""}
          onChange={(e) => chercher(e.target.value)}
          className="min-w-0 flex-[1_1_16rem] rounded-md border border-[#3D4F63]/20 bg-white px-3 py-2 font-sans text-sm focus:border-[#e0af6e] focus:outline-none"
        />
        <select
          aria-label={t("col_transaction")}
          value={sp.get("transaction") ?? ""}
          onChange={(e) => setParam("transaction", e.target.value)}
          className="rounded-md border border-[#3D4F63]/20 bg-white px-3 py-2 font-sans text-sm"
        >
          <option value="">{t("filter_transaction_all")}</option>
          <option value="sale">{t("transaction_sale")}</option>
          <option value="rent">{t("transaction_rent")}</option>
        </select>
        <select
          value={sp.get("type") ?? ""}
          onChange={(e) => setParam("type", e.target.value)}
          aria-label={t("field_property_type")}
          className="max-w-full rounded-md border border-[#3D4F63]/20 bg-white px-3 py-2 font-sans text-sm"
          data-type-filter
        >
          <option value="">{t("filter_type_all")}</option>
          {PROPERTY_TYPE_GROUPS.map((g) => (
            <optgroup key={g.key} label={tt(`group.${g.key}`)}>
              <option value={`g:${g.key}`}>{t("filter_type_group", { group: tt(`group.${g.key}`) })}</option>
              {g.types.map((x) => (
                <option key={x.slug} value={x.slug}>
                  {tt(`type.${x.slug}`)}
                </option>
              ))}
            </optgroup>
          ))}
        </select>
      </div>
      </AdminFilterPanel>

    {deleted.map((d) => (
      <div
        key={d.reference}
        className="rounded-md border border-[#3D4F63]/20 bg-[#3D4F63]/5 p-3 text-[11px] text-[#3D4F63]"
      >
        <p className="font-semibold">
          {d.reference} : {d.media.length ? labels.deletedMediaTitle : labels.deletedNoMedia}
        </p>
        {d.media.length > 0 && (
          <ul className="mt-1 list-disc space-y-0.5 pl-4 font-mono break-all">
            {d.media.map((u) => (
              <li key={u}>{u}</li>
            ))}
          </ul>
        )}
      </div>
    ))}

    {/* Telephone (seconde passe, oct. 2026) : cartes compactes. */}
    <ul className="space-y-3 md:hidden" data-admin-list-cards>
      {rows.length === 0 ? (
        <li><ListeVide cle={videCle} /></li>
      ) : (
        rows.map((r) => (
          <PropertyRow
            key={r.id}
            row={r}
            mode={mode}
            archiveEnabled={archiveEnabled}
            labels={labels}
            onDeleted={(d) => setDeleted((prev) => [d, ...prev])}
            variant="card"
          />
        ))
      )}
    </ul>

    <AdminTable cadre="hidden rounded-2xl border border-[#3D4F63]/15 bg-white md:block" data-no-cards className="text-sm">
        <thead className="bg-[#3D4F63]/5 text-left font-mono text-[10px] uppercase tracking-[0.25em] text-[#3D4F63]/70">
          <tr>
            <th className="px-4 py-3">{t("col_reference")}</th>
            <th className="px-4 py-3">{t("col_photo")}</th>
            <th className="px-4 py-3">{t("col_title")}</th>
            <th className="px-4 py-3">{t("col_transaction")}</th>
            <th className="k-num px-4 py-3">{t("col_price")}</th>
            <th className="k-num px-4 py-3">{t("col_surface")}</th>
            {mode === "active" ? (
              <>
                <th className="px-4 py-3 text-center">{t("col_published")}</th>
                <th className="px-4 py-3 text-center">{t("col_featured")}</th>
              </>
            ) : (
              <th className="px-4 py-3" colSpan={2}>{labels.archivedCol}</th>
            )}
            <th>
              <span className="sr-only">{t("col_actions")}</span>
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-[#3D4F63]/10">
          {rows.length === 0 ? (
            <tr>
              <td colSpan={9} className="px-4 py-4">
                <ListeVide cle={videCle} />
              </td>
            </tr>
          ) : (
            rows.map((r) => (
              <PropertyRow
                key={r.id}
                row={r}
                mode={mode}
                archiveEnabled={archiveEnabled}
                labels={labels}
                onDeleted={(d) => setDeleted((prev) => [d, ...prev])}
              />
            ))
          )}
        </tbody>
      </AdminTable>
    </div>
  );
}

function PropertyRow({
  row,
  mode,
  archiveEnabled,
  labels,
  onDeleted,
  variant = "row",
}: {
  row: Row;
  mode: "active" | "archived";
  archiveEnabled: boolean;
  labels: PropertiesTableLabels;
  onDeleted: (d: { reference: string; media: string[] }) => void;
  /** "row" : ligne du tableau (ordinateur) ; "card" : carte compacte (telephone). */
  variant?: "row" | "card";
}) {
  const t = useTranslations("admin_properties");
  const tn = useTranslations("admin_notices");
  const tc = useTranslations("admin_complements");
  const router = useRouter();
  const [pub, setPub] = useState(row.is_published);
  const [feat, setFeat] = useState(row.is_featured);
  const [busy, startTransition] = useTransition();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [typedRef, setTypedRef] = useState("");
  const [message, setTexte] = useState<string | null>(null);
  const [reussi, setReussi] = useState(false);
  const setMessage = (texte: string | null, ok = false) => {
    setTexte(texte);
    setReussi(ok);
  };
  const reference = row.slug || row.id;

  const run = (
    action: () => Promise<{ ok: true; media?: string[]; purged?: number } | { ok: false; error: string }>,
    onDone?: (r: { media?: string[]; purged?: number }) => void,
  ) => {
    setMessage(null);
    startTransition(async () => {
      const r = await action().catch(() => null);
      if (!r) {
        setMessage(tn("err_network"));
        return;
      }
      if (!r.ok) {
        setMessage(
          r.error === "reference_mismatch"
            ? labels.deleteMismatch
            : fill(labels.errorTemplate, {
                // Codes d'erreur des actions traduits a l'affichage.
                message: t.has(`err_code_${r.error}`) ? t(`err_code_${r.error}`) : r.error,
              }),
        );
        return;
      }
      onDone?.(r);
      router.refresh();
    });
  };

  const onArchive = () => {
    if (window.confirm(labels.archiveConfirm)) run(() => archiveProperty(row.id));
  };
  const onRestore = () => run(() => restoreProperty(row.id));
  const onPurge = () => {
    if (window.confirm(labels.purgeConfirm)) {
      run(
        () => purgePropertyMedia(row.id),
        (r) => setMessage(fill(labels.purgeDoneTemplate, { count: r.purged ?? 0 }), true),
      );
    }
  };
  const onDelete = () => {
    if (typedRef.trim() !== reference) {
      setMessage(labels.deleteMismatch);
      return;
    }
    run(
      () => deleteProperty(row.id, typedRef),
      (r) => {
        setConfirmDelete(false);
        onDeleted({ reference, media: r.media ?? [] });
      },
    );
  };

  // Interrupteurs : retour a l'etat precedent et motif reel si l'action
  // echoue (resultat { ok, error }).
  const toggle = (set: (v: boolean) => void, next: boolean, action: () => Promise<{ ok: boolean; error?: string }>) => {
    set(next);
    setMessage(null);
    startTransition(async () => {
      try {
        const r = await action();
        if (!r.ok) {
          set(!next);
          setMessage(r.error ?? "");
        }
      } catch {
        set(!next);
        setMessage(tn("err_network"));
      }
    });
  };
  const onPub = (next: boolean) => toggle(setPub, next, () => setPropertyPublished(row.id, next));
  const onFeat = (next: boolean) => toggle(setFeat, next, () => setPropertyFeatured(row.id, next));

  const actionsBlock = (
    <>
      <div className="flex flex-wrap justify-end gap-1.5">
        <Link
          href={`/admin/properties/${row.id}`}
          className="rounded border border-[#3D4F63]/20 px-2.5 py-1 font-mono text-[10px] uppercase tracking-[0.2em] text-[#3D4F63] hover:border-[#e0af6e] hover:text-[#e0af6e] disabled:cursor-not-allowed disabled:opacity-40"
        >
          {t("edit")}
        </Link>
        {mode === "active" ? (
          <>
            {/* IA70 : un bien hors ligne n'a pas de page publique. */}
            {pub ? (
              <Link
                href={`/fr/biens/${row.slug || row.id}`}
                target="_blank"
                className="rounded border border-[#3D4F63]/20 px-2.5 py-1 font-mono text-[10px] uppercase tracking-[0.2em] text-[#3D4F63] hover:border-[#e0af6e] hover:text-[#e0af6e] disabled:cursor-not-allowed disabled:opacity-40"
              >
                {t("view")}
              </Link>
            ) : (
              <span className="px-1 py-1 text-xs text-ink-mid">{tc("pas_en_ligne")}</span>
            )}
            <BoutonFerme enCours={busy} ferme={!archiveEnabled} cle="biens.archivage_inactif">
              <button type="button" onClick={onArchive} disabled={busy || !archiveEnabled} className="rounded border border-[#3D4F63]/20 px-2.5 py-1 font-mono text-[10px] uppercase tracking-[0.2em] text-[#3D4F63] hover:border-[#e0af6e] hover:text-[#e0af6e] disabled:cursor-not-allowed disabled:opacity-40">
                {labels.archive}
              </button>
            </BoutonFerme>
          </>
        ) : (
          <BoutonFerme enCours={busy} ferme={!archiveEnabled} cle="biens.archivage_inactif">
            <span className="flex flex-wrap justify-end gap-1.5">
            <button type="button" onClick={onRestore} disabled={busy || !archiveEnabled} className="rounded border border-[#3D4F63]/20 px-2.5 py-1 font-mono text-[10px] uppercase tracking-[0.2em] text-[#3D4F63] hover:border-[#e0af6e] hover:text-[#e0af6e] disabled:cursor-not-allowed disabled:opacity-40">
              {labels.restore}
            </button>
            <button type="button" onClick={onPurge} disabled={busy || !archiveEnabled} className="rounded border border-red-300 px-2.5 py-1 font-mono text-[10px] uppercase tracking-[0.2em] text-red-700 hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-40">
              {labels.purgeMedia}
            </button>
            <button
              type="button"
              onClick={() => {
                setConfirmDelete(true);
                setTypedRef("");
                setMessage(null);
              }}
              disabled={busy || !archiveEnabled}
              className="rounded border border-red-300 px-2.5 py-1 font-mono text-[10px] uppercase tracking-[0.2em] text-red-700 hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-40"
            >
              {labels.delete}
            </button>
            </span>
          </BoutonFerme>
        )}
      </div>
      {confirmDelete && (
        <div
          role="alertdialog"
          aria-label={labels.deleteTitle}
          className="mt-3 rounded-md border border-red-300 bg-red-50 p-3 text-left text-xs text-red-900"
        >
          <p className="font-semibold">{labels.deleteTitle}</p>
          <p className="mt-1">{fill(labels.deleteBodyTemplate, { ref: reference })}</p>
          <label className="mt-2 block">
            <span className="sr-only">{labels.deleteInputLabel}</span>
            <input
              type="text"
              value={typedRef}
              onChange={(e) => setTypedRef(e.target.value)}
              placeholder={labels.deleteInputLabel}
              autoComplete="off"
              className="w-full rounded border border-red-300 bg-white px-2 py-1 font-mono text-xs text-[#1A1F2A]"
            />
          </label>
          <div className="mt-2 flex justify-end gap-1.5">
            <button type="button" onClick={() => setConfirmDelete(false)} className="rounded border border-[#3D4F63]/20 px-2.5 py-1 font-mono text-[10px] uppercase tracking-[0.2em] text-[#3D4F63] hover:border-[#e0af6e] hover:text-[#e0af6e] disabled:cursor-not-allowed disabled:opacity-40">
              {labels.cancel}
            </button>
            <BoutonFerme enCours={busy} ferme={typedRef.trim() !== reference} cle="biens.reference_a_taper">
              <button
                type="button"
                onClick={onDelete}
                disabled={busy || typedRef.trim() !== reference}
                className="rounded border border-red-300 px-2.5 py-1 font-mono text-[10px] uppercase tracking-[0.2em] text-red-700 hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-40"
              >
                {labels.delete}
              </button>
            </BoutonFerme>
          </div>
        </div>
      )}
      {message && <p role={reussi ? "status" : "alert"} className={`mt-2 text-left text-xs ${reussi ? "text-emerald-800" : "text-red-700"}`}>{message}</p>}
    </>
  );

  // Telephone (seconde passe, oct. 2026) : vignette a gauche, titre, une
  // ligne d'essentiel, interrupteurs, actions sur une ligne.
  if (variant === "card") {
    const essentials = [
      row.transaction_label,
      row.price ? formatPrice(row.price, "fr") : "",
      row.surface ? formatSurface(row.surface, "fr") : "",
      row.bedrooms != null ? t("bedrooms_short", { count: row.bedrooms }) : "",
    ]
      .filter(Boolean)
      .join(" · ");
    return (
      <AdminListCard
        thumb={row.cover}
        title={row.title || t("untitled")}
        meta={essentials}
        sub={[row.slug, row.city].filter(Boolean).join(" · ")}
        note={row.gaps_label}
        controls={
          mode === "active" ? (
            <>
              <AdminSwitch checked={pub} onChange={onPub} disabled={busy} label={t("toggle_published")} showLabel />
              <AdminSwitch checked={feat} onChange={onFeat} disabled={busy} label={t("toggle_featured")} showLabel />
            </>
          ) : row.archived_label ? (
            <span className="text-[14px] text-ink-mid">{row.archived_label}</span>
          ) : null
        }
        actions={actionsBlock}
      />
    );
  }

  return (
    <tr className="hover:bg-[#3D4F63]/5">
      <td className="px-4 py-3 font-mono text-[10px] uppercase tracking-[0.15em] text-[#e0af6e]">
        {row.slug}
      </td>
      <td className="px-4 py-3">
        {row.cover ? (
          <div className="relative h-12 w-16 overflow-hidden rounded-md bg-[#3D4F63]/10">
            <Image src={row.cover} alt="" fill sizes="64px" className="object-cover" />
          </div>
        ) : (
          <div className="h-12 w-16 rounded-md bg-[#3D4F63]/10" />
        )}
      </td>
      <td className="px-4 py-3">
        <p className="font-medium text-[#1A1F2A]">{row.title || t("untitled")}</p>
        <p className="text-xs text-[#3D4F63]/60">
          <NomPropre texte={[row.country, row.city].filter(Boolean).join(" · ")} />
        </p>
        {row.gaps_label && (
          <p className="mt-1 max-w-xs whitespace-normal text-xs font-semibold text-gold-text" data-property-gaps>
            {row.gaps_label}
          </p>
        )}
      </td>
      <td className="px-4 py-3 text-xs uppercase tracking-wide text-[#3D4F63]/80">
        {row.transaction_label}
      </td>
      <td className="k-num px-4 py-3 font-mono text-xs">
        {row.price ? formatPrice(row.price, "fr") : ""}
      </td>
      <td className="k-num px-4 py-3 font-mono text-xs">
        {[
          row.surface ? formatSurface(row.surface, "fr") : "",
          row.bedrooms != null ? t("bedrooms_short", { count: row.bedrooms }) : "",
        ]
          .filter(Boolean)
          .join(" · ")}
      </td>
      {mode === "active" ? (
        <>
          <td className="px-4 py-3 text-center">
            <AdminSwitch checked={pub} onChange={onPub} disabled={busy} label={t("toggle_published")} />
          </td>
          <td className="px-4 py-3 text-center">
            <AdminSwitch checked={feat} onChange={onFeat} disabled={busy} label={t("toggle_featured")} />
          </td>
        </>
      ) : (
        <td className="px-4 py-3 font-mono text-[11px] text-[#3D4F63]/80" colSpan={2}>
          {row.archived_label}
        </td>
      )}
      <td className="px-4 py-3 text-right">
        {actionsBlock}
      </td>
    </tr>
  );
}
