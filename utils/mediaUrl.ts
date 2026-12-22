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

const KNOWN_TRANSFORM_KEYS = new Set([
  "w",
  "h",
  "q",
  "f",
  "c",
  "b",
  "vc",
  "so",
  "eo",
]);
const VALID_TRANSFORM_FLAGS = new Set(["lossy"]);

/**
 * Matches MediaServing's transformation segment grammar (e.g. "w_500,h_700,c_lpad,b_auto",
 * "f_auto", "q_auto:good", "fl_lossy", "so_0") so transform prefixes can be stripped cleanly
 * to recover the untouched original path in `originals/`.
 */
export function isMediaTransformSegment(segment: string): boolean {
  if (!segment || !segment.trim()) return false;
  const parts = segment.split(",");
  if (parts.length === 0) return false;
  return parts.every((part) => {
    const trimmed = part.trim();
    if (!trimmed) return false;
    if (trimmed.startsWith("fl_")) {
      return VALID_TRANSFORM_FLAGS.has(trimmed.slice(3));
    }
    const sepIndex = trimmed.indexOf("_");
    if (sepIndex <= 0) return false;
    return KNOWN_TRANSFORM_KEYS.has(trimmed.slice(0, sepIndex));
  });
}

type MediaImageInput =
  | string
  | { file_path?: string | null }
  | null
  | undefined;

function readRawImageValue(input: MediaImageInput): string {
  if (!input) return "";
  if (typeof input === "string") return input.trim();
  if (typeof input === "object" && typeof input.file_path === "string") {
    return input.file_path.trim();
  }
  return "";
}

function stripLeadingTransforms(relPath: string): string {
  const segments = relPath
    .replace(/^\/+/, "")
    .split("/")
    .filter((s) => s.length > 0);

  let start = 0;
  // Never strip the final segment (filename).
  while (start < segments.length - 1 && isMediaTransformSegment(segments[start])) {
    start++;
  }
  return segments.slice(start).join("/");
}

/**
 * Extracts the clean relative image path inside the media server's `originals/`
 * store (e.g. "product/shoe.jpg") from a relative `file_path`, `/image/upload/...`,
 * transformed URL, or legacy host URL. Returns null for non-media/external URLs.
 */
export function extractMediaRelativeImagePath(input: MediaImageInput): string | null {
  const raw = readRawImageValue(input);
  if (!raw || raw === "false" || /^(data|blob):/i.test(raw) || raw.startsWith("//")) {
    return null;
  }

  let pathname = raw;
  if (isFullUrl(raw)) {
    const migrated = replaceOldMediaHost(raw);
    try {
      const parsed = new URL(migrated);
      if (!isKnownMediaHost(parsed.hostname)) return null;
      pathname = parsed.pathname;
    } catch {
      return null;
    }
  } else {
    // Drop any query or hash on a relative path.
    pathname = raw.split(/[?#]/)[0];
  }

  // Decode percent-encoded characters safely so downstream re-encoding never double-encodes.
  let normalized = pathname.replace(/^\/+/, "");
  try {
    normalized = decodeURIComponent(normalized);
  } catch {
    // Keep as-is if malformed encoding
  }

  // Strip leading "image/upload/" (or legacy "upload/") prefix when present.
  normalized = normalized
    .replace(/^image\/upload\/+/i, "")
    .replace(/^upload\/+/i, "");

  const withoutTransforms = stripLeadingTransforms(normalized);
  if (!withoutTransforms) return null;

  const segments = withoutTransforms.split("/");
  if (segments.some((s) => !s || s === "." || s === ".." || s.includes("\\") || s.includes("\0"))) {
    return null;
  }

  return segments.join("/");
}

function encodeMediaPathSegments(relPath: string): string {
  return relPath
    .split("/")
    .map((segment) => encodeURIComponent(segment))
    .join("/");
}

/**
 * Returns the original, untransformed image URL for maximum zoom/magnifier clarity.
 * Strips any `w_.../h_.../f_auto/...` transform segments and migrates stopped media hosts.
 * External (non-media) full URLs are returned unchanged.
 */
export function getMediaOriginalImageUrl(input: MediaImageInput): string {
  const raw = readRawImageValue(input);
  if (!raw) return "";
  if (/^(data|blob):/i.test(raw) || raw.startsWith("//")) return raw;

  const relPath = extractMediaRelativeImagePath(raw);
  if (relPath) {
    const imageBase = getMediaImageBaseUrl();
    const encoded = encodeMediaPathSegments(relPath);
    return imageBase ? `${imageBase}/${encoded}` : `/${encoded}`;
  }

  if (isFullUrl(raw)) {
    return replaceOldMediaHost(raw);
  }

  const imageBase = getMediaImageBaseUrl();
  const clean = raw.replace(/^\/+/, "");
  return imageBase ? `${imageBase}/${clean}` : `/${clean}`;
}

/**
 * Returns the public MediaServing sidecar JSON URL for a product image's tactile hotspots:
 * `${getMediaServerBaseUrl()}/hotspots/json/<dir>/<stem>.json`.
 * Returns null if the media base is unset, the URL is external, or the path is under `chat/`.
 */
export function getMediaHotspotsJsonUrl(input: MediaImageInput): string | null {
  const base = getMediaServerBaseUrl();
  if (!base) return null;

  const relPath = extractMediaRelativeImagePath(input);
  if (!relPath) return null;

  const segments = relPath.split("/");
  if (segments[0]?.toLowerCase() === "chat") return null;

  const last = segments[segments.length - 1];
  const dotIdx = last.lastIndexOf(".");
  const stem = dotIdx > 0 ? last.slice(0, dotIdx) : last;
  if (!stem) return null;

  const jsonSegments = [...segments.slice(0, -1), `${stem}.json`];
  return `${base}/hotspots/json/${jsonSegments.map(encodeURIComponent).join("/")}`;
}
