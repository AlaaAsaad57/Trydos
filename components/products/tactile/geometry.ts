import { SUPPORTED_LANGUAGES } from "utils/locale";
import type {
  HotspotRegion,
  RegionTextEntry,
  ResolvedRegionText,
  SupportedLang,
} from "./types";

const DEFAULT_CIRCLE_RADIUS = 0.06;
const EMPTY_ENTRY: RegionTextEntry = {
  title: "",
  material: "",
  feel: "",
  description: "",
};

/** Normalize any locale string (e.g. "ar", "sy-ar", "KU") to a supported language code. */
export function normalizeLanguage(language?: string | null): SupportedLang {
  if (!language || typeof language !== "string") return "en";
  const lower = language.trim().toLowerCase();
  const code = lower.includes("-") ? lower.split("-").pop() ?? lower : lower;
  if ((SUPPORTED_LANGUAGES as readonly string[]).includes(code)) {
    return code as SupportedLang;
  }
  return "en";
}

/** Arabic and Sorani Kurdish are right-to-left in Trydos. */
export function isRtlLanguage(language?: string | null): boolean {
  const lang = normalizeLanguage(language);
  return lang === "ar" || lang === "ku";
}

/** Ray-casting point-in-polygon check on normalized [0..1] coordinates. */
export function pointInPolygon(
  x: number,
  y: number,
  points: [number, number][],
): boolean {
  if (!Array.isArray(points) || points.length < 3) return false;
  let inside = false;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const xi = points[i][0];
    const yi = points[i][1];
    const xj = points[j][0];
    const yj = points[j][1];
    const intersect =
      yi > y !== yj > y &&
      x < ((xj - xi) * (y - yi)) / (yj - yi + 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

/** Shoelace area in normalized [0..1]^2 units, used to prioritize smaller nested regions. */
export function polygonArea(points: [number, number][]): number {
  if (!Array.isArray(points) || points.length < 3) return 0;
  let area = 0;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    area += points[j][0] * points[i][1] - points[i][0] * points[j][1];
  }
  return Math.abs(area / 2);
}

/** Normalized [x, y] anchor for hint dots and chip jump-to-region focus. */
export function regionCenter(region: HotspotRegion): [number, number] {
  if (region.shape === "circle") {
    return [region.x, region.y];
  }
  const pts = region.points;
  if (!Array.isArray(pts) || pts.length === 0) return [0.5, 0.5];
  let sx = 0;
  let sy = 0;
  for (const pt of pts) {
    sx += pt[0];
    sy += pt[1];
  }
  return [sx / pts.length, sy / pts.length];
}

/**
 * Hit-test normalized coordinates (nx, ny) against circle and polygon hotspot regions.
 * Mirrors MediaServing's preview math exactly: circle radius scales by min(imgW, imgH),
 * and when multiple regions overlap, the smallest (most specific) region wins.
 */
export function findHitRegion(
  nx: number,
  ny: number,
  regions: HotspotRegion[] | null | undefined,
  imgW: number,
  imgH: number,
): HotspotRegion | null {
  if (!regions || regions.length === 0 || imgW <= 0 || imgH <= 0) return null;

  const minDim = Math.min(imgW, imgH);
  let bestRegion: HotspotRegion | null = null;
  let bestArea = Infinity;

  for (const region of regions) {
    if (region.shape === "circle") {
      const radius =
        typeof region.radius === "number" && Number.isFinite(region.radius)
          ? region.radius
          : DEFAULT_CIRCLE_RADIUS;
      const dx = (nx - region.x) * imgW;
      const dy = (ny - region.y) * imgH;
      const radPx = radius * minDim;
      if (Math.hypot(dx, dy) <= radPx) {
        const area = Math.PI * radius * radius;
        if (area < bestArea) {
          bestArea = area;
          bestRegion = region;
        }
      }
    } else if (
      region.shape === "polygon" &&
      Array.isArray(region.points) &&
      region.points.length >= 3
    ) {
      if (pointInPolygon(nx, ny, region.points)) {
        const area = polygonArea(region.points);
        if (area < bestArea) {
          bestArea = area;
          bestRegion = region;
        }
      }
    }
  }

  return bestRegion;
}

function cleanEntry(raw?: Partial<RegionTextEntry> | null): RegionTextEntry {
  if (!raw || typeof raw !== "object") return { ...EMPTY_ENTRY };
  return {
    title: typeof raw.title === "string" ? raw.title.trim() : "",
    material: typeof raw.material === "string" ? raw.material.trim() : "",
    feel: typeof raw.feel === "string" ? raw.feel.trim() : "",
    description:
      typeof raw.description === "string" ? raw.description.trim() : "",
  };
}

function hasAnyText(entry: RegionTextEntry): boolean {
  return Boolean(
    entry.title || entry.material || entry.feel || entry.description,
  );
}

function detectLegacyLang(entry: RegionTextEntry): SupportedLang {
  const combined = `${entry.title} ${entry.material} ${entry.feel} ${entry.description}`;
  return /[\u0600-\u06FF]/.test(combined) ? "ar" : "en";
}

/**
 * Resolves localized descriptor text for a region in Trydos's 4 languages:
 * `i18n[lang]` -> `i18n.en` -> `i18n.ar` -> `i18n.tr` -> `i18n.ku` -> legacy v1 flat fields.
 */
export function resolveRegionText(
  region: HotspotRegion,
  language?: string | null,
): ResolvedRegionText {
  const preferred = normalizeLanguage(language);
  const i18n = region.i18n;

  if (i18n && typeof i18n === "object") {
    const order: SupportedLang[] = [preferred];
    for (const code of SUPPORTED_LANGUAGES) {
      if (code !== preferred) order.push(code);
    }
    for (const code of order) {
      const entry = cleanEntry(i18n[code]);
      if (hasAnyText(entry)) {
        return { lang: code, entry, isFallback: code !== preferred };
      }
    }
  }

  // Backward compatibility for v1 JSON documents with top-level flat strings
  const legacy = cleanEntry(region);
  if (hasAnyText(legacy)) {
    const detected = detectLegacyLang(legacy);
    return {
      lang: detected,
      entry: legacy,
      isFallback: detected !== preferred,
    };
  }

  return {
    lang: preferred,
    entry: { ...EMPTY_ENTRY },
    isFallback: false,
  };
}
