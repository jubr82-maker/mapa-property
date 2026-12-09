// Chantier 2A (dec. 2026) : telechargement des listes officielles. Appele
// uniquement par la route de mise a jour quotidienne (protegee par secret).
// En-tetes neutres : aucun nom de personne, d'agence ni de societe.
import { createHash } from "node:crypto";
import type { ListeSanctions } from "@/lib/conformite/listes";
import { URL_LISTE_UE } from "@/lib/conformite/sanctions/ue";
import { URL_LISTE_ONU } from "@/lib/conformite/sanctions/onu";

export const URLS_LISTES: Record<ListeSanctions, string> = { ue: URL_LISTE_UE, onu: URL_LISTE_ONU };
/** User-Agent neutre (aucun nom). */
export const USER_AGENT_NEUTRE = "Mozilla/5.0 (compatible; sanctions-list-reader/1.0)";
export const TAILLE_MAX_OCTETS = 150 * 1024 * 1024;
const DELAI_MS = 120_000;

export type Fetcher = (url: string, init: RequestInit) => Promise<Response>;
export type Telechargement = { ok: true; xml: string; empreinte: string; octets: number } | { ok: false; erreur: string };

export function empreinteSha256(contenu: string | Buffer): string {
  return createHash("sha256").update(contenu).digest("hex");
}

export async function telechargerListe(liste: ListeSanctions, opts: { fetcher?: Fetcher } = {}): Promise<Telechargement> {
  const fetcher = opts.fetcher ?? fetch;
  const ctrl = new AbortController();
  const minuteur = setTimeout(() => ctrl.abort(), DELAI_MS);
  try {
    const res = await fetcher(URLS_LISTES[liste], {
      method: "GET",
      headers: { "user-agent": USER_AGENT_NEUTRE, accept: "application/xml,text/xml" },
      signal: ctrl.signal,
      cache: "no-store",
      redirect: "follow",
    });
    if (!res.ok) return { ok: false, erreur: `http_${res.status}` };
    const annonce = Number(res.headers.get("content-length") ?? 0);
    if (annonce > TAILLE_MAX_OCTETS) return { ok: false, erreur: "trop_gros" };
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length > TAILLE_MAX_OCTETS) return { ok: false, erreur: "trop_gros" };
    if (!buf.length) return { ok: false, erreur: "vide" };
    return { ok: true, xml: buf.toString("utf8"), empreinte: empreinteSha256(buf), octets: buf.length };
  } catch (e) {
    return { ok: false, erreur: (e as { name?: string })?.name === "AbortError" ? "delai" : "reseau" };
  } finally {
    clearTimeout(minuteur);
  }
}
