// Single source of truth for media-server URLs derived from
// NEXT_PUBLIC_MEDIA_SERVER_BASE_URL (e.g. "https://media_server.ramaaz.dev").
//
// Reads NEXT_PUBLIC_MEDIA_SERVER_BASE_URL with direct dot notation so Next.js
// statically inlines it into client bundles, strips any trailing slash, and
// returns "" (never "undefined/image/upload") when unset.

export function getMediaServerBaseUrl(): string {
  return (process.env.NEXT_PUBLIC_MEDIA_SERVER_BASE_URL ?? "")
    .trim()
    .replace(/\/+$/, "");
}

export function getMediaImageBaseUrl(): string {
  const base = getMediaServerBaseUrl();
  if (!base) return "";
  return base.endsWith("/image/upload") ? base : `${base}/image/upload`;
}

export function getMediaVideoBaseUrl(): string {
  const base = getMediaServerBaseUrl();
  if (!base) return "";
  return base.endsWith("/video/upload") ? base : `${base}/video/upload`;
}

// ── Media paths without the host ────────────────────────────────────────────
// Backends store a path such as "/image/upload/stories/1.jpg" or
// "/chat/file/9f2c.jpg", never the host. The web (and the mobile app) add the
// media base only when they show a file, so a change of media host never breaks
// a saved record. See _specs/media-paths-without-host and
// docs/media-paths-backend-checks.md.
//
// Do not use GetImageUrl for these values: it adds getMediaImageBaseUrl(), which
// already ends in /image/upload, so a story path would get /image/upload twice.

/** Media hosts the app has used. The host of the configured media base counts too. */
export const KNOWN_MEDIA_HOSTS = [
  "media_server.ramaaz.dev",
  "media.ramaaz.dev",
  "new-media.ramaaz.dev",
  "new-mediav3.ramaaz.dev",
];

function configuredMediaHost(): string {
  const base = getMediaServerBaseUrl();
  if (!base) return "";
  try {
    return new URL(base).hostname.toLowerCase();
  } catch {
    return "";
  }
}

/** Is this host one of our media hosts? Letter case and port do not matter. */
export function isKnownMediaHost(hostname: string): boolean {
  const host = String(hostname || "").toLowerCase();
  if (!host) return false;
  return KNOWN_MEDIA_HOSTS.includes(host) || host === configuredMediaHost();
}

const isFullUrl = (value: string) => /^https?:\/\//i.test(value);

/** Old media servers that are switched off. Their files are on the server of the
 *  media base, under the same path. */
const STOPPED_MEDIA_HOSTS = ["media_server.ramaaz.dev", "media.ramaaz.dev"];

/**
 * A saved full URL on a stopped media server, moved to the media base.
 *
 * A request to a stopped server fails only after about 20 seconds. On Home, ten
 * such pictures held back the script files of the next page, so a tap took 12 to
 * 15 seconds. Any other value is returned unchanged.
 */
export function replaceOldMediaHost(url: string): string {
  const base = getMediaServerBaseUrl();
  if (!base) return url;
  // Some story records have two slashes after the host; keep one.
  const [, host, path] = /^https?:\/\/([^/:?#]+)(?::\d+)?\/+(.*)$/i.exec(url) ?? [];
  if (!host || !STOPPED_MEDIA_HOSTS.includes(host.toLowerCase())) return url;
  return `${base}/${path}`;
}

/**
 * The value a browser can load, for a stored story or chat file.
 *
 * A path gets the plain media base in front (one slash between them, any query
 * kept). A full URL is returned unchanged, unless it is on a stopped media server
 * (see replaceOldMediaHost). Values that are not media references — empty, null,
 * undefined, the voice marker "false", data:, blob: and protocol-relative "//"
 * values — are returned unchanged.
 */
export function toMediaUrl<T>(value: T): T | string {
  if (typeof value !== "string" || !value) return value;
  if (value === "false") return value;
  if (/^(data|blob):/i.test(value)) return value;
  if (isFullUrl(value)) return replaceOldMediaHost(value);
  if (value.startsWith("//")) return value;
  const path = `/${value.replace(/^\/+/, "")}`;
  return `${getMediaServerBaseUrl()}${path}`;
}

/**
 * The value a writer may save on a backend: a path without the host.
 *
 * A path is returned as it is. A full URL on a known media host returns its path
 * and query. Anything else (another host, a "//" value, empty) returns null, and
 * the caller must treat the upload as failed.
 */
export function toMediaPath(value: unknown): string | null {
  if (typeof value !== "string" || !value) return null;
  if (value.startsWith("/") && !value.startsWith("//")) return value;
  if (!isFullUrl(value)) return null;
  try {
    const url = new URL(value);
    if (!isKnownMediaHost(url.hostname)) return null;
    return `${url.pathname}${url.search}`;
  } catch {
    return null;
  }
}
