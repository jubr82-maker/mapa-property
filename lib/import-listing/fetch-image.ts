// Telechargement d'UNE image dont l'adresse figure dans le contenu colle par
// Julien (nov. 2026). Serveur seulement. Jamais une page web : le contenu
// recu doit etre une image (en-tete image/* ou signature d'image), sinon il
// est refuse et rien n'est lu au-dela. Garde-fous :
//   - https seulement, port standard, pas d'identifiants dans l'adresse ;
//   - jamais une adresse interne (localhost, reseaux prives, .local), ni un
//     nom public qui y mene : l'adresse trouvee est controlee au moment meme
//     de la connexion (E32) ;
//   - redirections suivies a la main (3 au plus), chacune recontrolee ;
//   - 25 Mo au plus (lecture arretee au-dela), 20 secondes au plus ;
//   - AUCUN en-tete ajoute (ni User-Agent personnalise, ni nom, ni e-mail).
// Le lien entre l'adresse et le contenu colle est garanti par un jeton signe
// (lib/import-listing/token.ts) delivre a l'analyse du contenu colle.
import { lookup, type LookupAddress } from "node:dns";
import { request } from "node:https";
import { BlockList, isIP, type LookupFunction } from "node:net";
import { Readable } from "node:stream";

export const MAX_REMOTE_BYTES = 25 * 1024 * 1024;
const TIMEOUT_MS = 20000;

export type FetchImageResult = { ok: true; buffer: Buffer } | { ok: false; code: "url" | "http" | "not_image" | "too_large" | "network" };

const INTERNES = new BlockList();
for (const [reseau, bits] of [["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8], ["169.254.0.0", 16], ["172.16.0.0", 12], ["192.0.0.0", 24], ["192.168.0.0", 16], ["198.18.0.0", 15], ["224.0.0.0", 3]] as const) INTERNES.addSubnet(reseau, bits, "ipv4");
// ::/96 (dont ::1), traduction 64:ff9b::/96, adresses locales et multidiffusion.
for (const [reseau, bits] of [["::", 96], ["64:ff9b::", 96], ["fc00::", 7], ["fe80::", 10], ["ff00::", 8]] as const) INTERNES.addSubnet(reseau, bits, "ipv6");

/** Adresse IP d'une machine interne (ou illisible) : jamais contactee. */
export function adresseInterne(ip: string): boolean {
  const v = isIP(ip);
  return v === 0 || INTERNES.check(ip, v === 4 ? "ipv4" : "ipv6");
}

/** Recherche du nom faite par la connexion elle-meme : refus si une des adresses est interne. */
const chercherAdresse: LookupFunction = (hote, options, suite) => {
  lookup(hote, { ...options, all: true }, (err, trouvees: LookupAddress[]) => {
    if (err) return suite(err, "", 0);
    if (!trouvees.length || trouvees.some((a) => adresseInterne(a.address))) return suite(new Error("adresse_interne"), "", 0);
    if (options.all) return suite(null, trouvees);
    suite(null, trouvees[0].address, trouvees[0].family);
  });
};

/** Telechargement par defaut : comme fetch sans redirection, avec chercherAdresse. */
export function telechargerSansInterne(url: string, init: RequestInit): Promise<Response> {
  return new Promise((resolve, reject) => {
    const req = request(url, { lookup: chercherAdresse, signal: init.signal ?? undefined, agent: false }, (res) => {
      const headers = new Headers();
      for (const [k, v] of Object.entries(res.headers)) if (v !== undefined) headers.set(k, String(v));
      try {
        resolve(new Response(Readable.toWeb(res) as ReadableStream<Uint8Array>, { status: res.statusCode ?? 502, headers }));
      } catch (e) {
        res.destroy();
        reject(e);
      }
    });
    req.on("error", reject);
    req.end();
  });
}

/** Adresse acceptable pour un telechargement d'image. */
export function safeImageUrl(raw: string): URL | null {
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return null;
  }
  const host = u.hostname.toLowerCase();
  if (u.protocol !== "https:" || u.username || u.password || (u.port && u.port !== "443")) return null;
  if (!host.includes(".") || host === "localhost" || /\.(local|localhost|internal|lan|home|corp)$/.test(host)) return null;
  if (host.startsWith("[") || host.includes(":") || (isIP(host) && adresseInterne(host))) return null;
  return u;
}

const SIGNATURES: ((b: Uint8Array) => boolean)[] = [
  (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff, // JPEG
  (b) => b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47, // PNG
  (b) => b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45, // WebP
  (b) => b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46, // GIF
  (b) => b[4] === 0x66 && b[5] === 0x74 && b[6] === 0x79 && b[7] === 0x70, // HEIC, AVIF (ftyp)
  (b) => (b[0] === 0x49 && b[1] === 0x49 && b[2] === 0x2a) || (b[0] === 0x4d && b[1] === 0x4d && b[3] === 0x2a), // TIFF
];

export function looksLikeImage(bytes: Uint8Array): boolean {
  return bytes.length >= 12 && SIGNATURES.some((s) => s(bytes));
}

type Fetcher = (url: string, init: RequestInit) => Promise<Response>;

export async function fetchPastedImage(raw: string, fetcher: Fetcher = telechargerSansInterne): Promise<FetchImageResult> {
  const first = safeImageUrl(raw);
  if (!first) return { ok: false, code: "url" };
  let url: URL = first;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    let res: Response | null = null;
    for (let hop = 0; hop < 4; hop++) {
      res = await fetcher(url.toString(), { redirect: "manual", signal: ctrl.signal, cache: "no-store" });
      if (res.status >= 300 && res.status < 400) {
        const next = res.headers.get("location");
        await res.body?.cancel().catch(() => {});
        let nextUrl: URL | null = null;
        try {
          nextUrl = next ? safeImageUrl(new URL(next, url).toString()) : null;
        } catch {
          nextUrl = null;
        }
        if (!nextUrl || hop === 3) return { ok: false, code: "url" };
        url = nextUrl;
        continue;
      }
      break;
    }
    if (!res || !res.ok || !res.body) {
      await res?.body?.cancel().catch(() => {});
      return { ok: false, code: "http" };
    }
    const type = (res.headers.get("content-type") ?? "").toLowerCase();
    const declared = Number(res.headers.get("content-length") ?? "0");
    if (type && !type.startsWith("image/") && !type.startsWith("application/octet-stream") && !type.startsWith("binary/")) {
      await res.body.cancel().catch(() => {});
      return { ok: false, code: "not_image" };
    }
    if (declared > MAX_REMOTE_BYTES) {
      await res.body.cancel().catch(() => {});
      return { ok: false, code: "too_large" };
    }
    const reader = res.body.getReader();
    const chunks: Uint8Array[] = [];
    let size = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_REMOTE_BYTES) {
        await reader.cancel().catch(() => {});
        return { ok: false, code: "too_large" };
      }
      // Premiers octets : une image, sinon arret immediat.
      if (chunks.length === 0 && value.byteLength >= 12 && !looksLikeImage(value)) {
        await reader.cancel().catch(() => {});
        return { ok: false, code: "not_image" };
      }
      chunks.push(value);
    }
    const buffer = Buffer.concat(chunks);
    if (!looksLikeImage(buffer)) return { ok: false, code: "not_image" };
    return { ok: true, buffer };
  } catch {
    return { ok: false, code: "network" };
  } finally {
    clearTimeout(timer);
  }
}
