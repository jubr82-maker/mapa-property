// Sprint Apimo Lot C : Cron de synchronisation Apimo -> Supabase.
//
// DESACTIVE le 2026-09-03 : l'entree cron a ete retiree de vercel.json (pas
// d'acces API Apimo prevu, risque de reecrasement des modifs back-office).
// Ce fichier reste en place, en sommeil. Voir NOTES_APIMO_CRON_DESACTIVE.md
// a la racine pour la procedure de reactivation.
//
// Pattern aligne sur app/api/cron/bce-rates/route.ts :
//   - GET + auth Bearer CRON_SECRET (Vercel cron envoie ce header)
//   - Mode no-op si APIMO_* absents OU SUPABASE_SERVICE_ROLE_KEY absent
//   - Service role inline pour bypasser RLS sur properties + property_images
//
// Logique :
//   1. Lit max(updated_at) des properties avec apimo_id IS NOT NULL ->
//      timestamp UNIX pour sync incrementale Apimo (?timestamp=...).
//   2. Pagine GET /agencies/{id}/properties (limit 1000, offset += 1000),
//      max 10 pages de securite.
//   3. Pour chaque bien : UPSERT (ON CONFLICT apimo_id) puis DELETE+INSERT
//      property_images. Try/catch par bien -> un echec ne bloque pas le run.
//   4. Retourne compteurs detailles + erreurs par bien.

import { NextResponse } from "next/server";
import { isAuthorizedCron } from "@/lib/security/cron-auth";
import { codeErreur, safeError } from "@/lib/security/safe-log";
import { isApimoConfigured, apimoFetch, getApimoAgencyId } from "@/lib/apimo/client";
import type { ApimoProperty } from "@/lib/apimo/client";
import {
  mapApimoToProperty,
  extractApimoImages,
} from "@/lib/apimo/mapper";

export const dynamic = "force-dynamic";

const PAGE_LIMIT = 1000;
const MAX_PAGES = 10; // securite : max 10_000 biens par run

/**
 * Reponse Apimo souple : selon configuration / version API, les biens sont
 * dans `response` (array direct) ou imbrique sous `data` / `products` / `items`.
 * On essaye les variantes connues.
 */
interface ApimoListResponse {
  status?: string;
  total_items?: number;
  processing_offset?: number;
  processing_limit?: number;
  response?: ApimoProperty[];
  data?: ApimoProperty[];
  products?: ApimoProperty[];
  items?: ApimoProperty[];
}

function extractBiens(payload: ApimoListResponse | null): ApimoProperty[] {
  if (!payload) return [];
  if (Array.isArray(payload.response)) return payload.response;
  if (Array.isArray(payload.data)) return payload.data;
  if (Array.isArray(payload.products)) return payload.products;
  if (Array.isArray(payload.items)) return payload.items;
  return [];
}

export async function GET(req: Request) {
  // --- AUTH cron ---
  if (!isAuthorizedCron(req)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  // --- GARDE NO-OP 1 : config Apimo absente ---
  if (!isApimoConfigured()) {
    return NextResponse.json({
      ok: true,
      stubbed: true,
      reason: "apimo_not_configured",
    });
  }

  // --- GARDE NO-OP 2 : service role absent (pas d'ecriture DB possible) ---
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) {
    return NextResponse.json({
      ok: true,
      stubbed: true,
      reason: "service_role_missing",
    });
  }

  // --- SUPABASE service_role ---
  const { createClient } = await import("@supabase/supabase-js");
  const sb = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
  );

  // --- Biens archives (oct. 2026) : jamais republies par la synchro. ---
  // Lecture impossible (D13, 28 dec. 2026) : rien n'est synchronise. Avant,
  // aucun bien n'etait alors tenu pour archive.
  const illisible = (quoi: string, e: unknown) => {
    console.error("[cron/apimo-sync] lecture impossible", { quoi, ...safeError(e) });
    return NextResponse.json({ ok: false, error: "lecture_impossible", detail: `${quoi}: ${codeErreur(e)}` }, { status: 503 });
  };
  const archivedApimoIds = new Set<string>();
  const { data: archivedRows, error: archivedErr } = await sb
    .from("properties")
    .select("apimo_id")
    .not("archived_at", "is", null)
    .not("apimo_id", "is", null);
  if (archivedErr) return illisible("biens_archives", archivedErr);
  for (const r of (archivedRows ?? []) as { apimo_id: string | number }[]) {
    archivedApimoIds.add(String(r.apimo_id));
  }

  // --- TIMESTAMP sync incrementale ---
  // Illisible : arret aussi, sinon tout Apimo serait relu et reecrit.
  let sinceUnix: number | undefined;
  const { data: lastRow, error: lastErr } = await sb
    .from("properties")
    .select("updated_at")
    .not("apimo_id", "is", null)
    .order("updated_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (lastErr) return illisible("derniere_synchronisation", lastErr);
  const lastIso = (lastRow as { updated_at?: string } | null)?.updated_at;
  if (lastIso) {
    const ms = new Date(lastIso).getTime();
    if (Number.isFinite(ms)) sinceUnix = Math.floor(ms / 1000);
  }

  const agencyId = getApimoAgencyId();
  const path = `/agencies/${agencyId}/properties`;

  // --- PAGINATION ---
  let totalSynced = 0;
  let created = 0;
  let updated = 0;
  let images = 0;
  const errors: Array<{ apimo_id?: number; reason: string }> = [];

  for (let page = 0; page < MAX_PAGES; page++) {
    const offset = page * PAGE_LIMIT;
    const res = await apimoFetch<ApimoListResponse>(path, {
      query: {
        limit: PAGE_LIMIT,
        offset,
        timestamp: sinceUnix,
      },
    });

    if (!res.ok) {
      return NextResponse.json(
        {
          ok: false,
          error: "apimo_fetch_failed",
          status: res.status,
          // Jamais la reponse d'Apimo elle-meme.
          detail: codeErreur(res.error),
          synced: totalSynced,
        },
        { status: 502 },
      );
    }

    const biens = extractBiens(res.data);
    if (biens.length === 0) break;

    for (const bien of biens) {
      try {
        const row = mapApimoToProperty(bien);
        if (row.apimo_id !== null && row.apimo_id !== undefined && archivedApimoIds.has(String(row.apimo_id))) {
          row.is_published = false;
        }
        // Avant-premiere (C1 et serie 5, 26 dec. 2026) : cette
        // synchronisation ne publie JAMAIS un bien d'elle-meme.
        //   - bien cree pour la premiere fois : enregistre hors ligne, il
        //     passe par l'avant-premiere comme un bien saisi a la main ;
        //   - bien deja connu et hors ligne : il le reste (seul Julien publie) ;
        //   - bien deja publie : is_published n'est pas envoye (IA64, 28 dec.
        //     2026), une depublication faite entre-temps n'est jamais ecrasee ;
        //   - lecture impossible : le bien n'est pas touche (erreur notee).
        if (row.apimo_id !== null && row.apimo_id !== undefined) {
          const { data: existant, error: exErr } = await sb.from("properties").select("id").eq("apimo_id", row.apimo_id).limit(1);
          if (exErr) {
            errors.push({ apimo_id: bien.id, reason: "lecture_bien_existant" });
            continue;
          }
          if (!existant?.length) row.is_published = false;
          else if (row.is_published) delete (row as Partial<typeof row>).is_published;
        } else {
          // Sans identifiant Apimo, rien ne permet de savoir si le bien existe : jamais publie.
          row.is_published = false;
        }
        // Statut et visibilite changent toujours ensemble (IA64).
        const envoi: typeof row & { status?: string } = row.is_published === false ? { ...row, status: "draft" } : row;
        const { data: upserted, error: upsertErr } = await sb
          .from("properties")
          .upsert(envoi, { onConflict: "apimo_id" })
          .select("id, created_at, updated_at")
          .single();

        if (upsertErr || !upserted) {
          errors.push({
            apimo_id: bien.id,
            reason: upsertErr ? codeErreur(upsertErr) : "upsert_returned_null",
          });
          continue;
        }

        // Heuristique created vs updated : created_at == updated_at = INSERT,
        // sinon UPDATE. Approximation safe (les 2 sont default now() en DB).
        const rowMeta = upserted as { id: string; created_at: string; updated_at: string };
        if (rowMeta.created_at === rowMeta.updated_at) {
          created++;
        } else {
          updated++;
        }

        // --- Images : strategie REPLACE (DELETE + INSERT) ---
        const imgRows = extractApimoImages(bien);
        const { error: delErr } = await sb
          .from("property_images")
          .delete()
          .eq("property_id", rowMeta.id);
        if (delErr) {
          errors.push({
            apimo_id: bien.id,
            reason: `delete_images: ${codeErreur(delErr)}`,
          });
        }
        if (imgRows.length > 0) {
          const insertPayload = imgRows.map((img) => ({
            property_id: rowMeta.id,
            url: img.url,
            sort: img.sort,
          }));
          const { error: insErr } = await sb
            .from("property_images")
            .insert(insertPayload);
          if (insErr) {
            errors.push({
              apimo_id: bien.id,
              reason: `insert_images: ${codeErreur(insErr)}`,
            });
          } else {
            images += imgRows.length;
          }
        }

        totalSynced++;
      } catch (e) {
        errors.push({
          apimo_id: bien.id,
          reason: `exception: ${codeErreur(e)}`,
        });
      }
    }

    // Fin de pagination : moins de biens que la limite -> dernier paquet.
    if (biens.length < PAGE_LIMIT) break;
  }

  return NextResponse.json({
    ok: true,
    synced: totalSynced,
    created,
    updated,
    images,
    errors,
    since_unix: sinceUnix ?? null,
  });
}
