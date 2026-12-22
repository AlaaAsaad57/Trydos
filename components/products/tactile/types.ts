import type { SUPPORTED_LANGUAGES } from "utils/locale";

export type SupportedLang = (typeof SUPPORTED_LANGUAGES)[number];

export interface RegionTextEntry {
  title: string;
  material: string;
  feel: string;
  description: string;
}

export type RegionI18nMap = Partial<
  Record<SupportedLang, Partial<RegionTextEntry>>
>;

export interface HotspotRegionBase {
  id: string;
  color?: string;
  i18n?: RegionI18nMap;
  // Legacy v1 flat fields kept for backward compatibility
  title?: string;
  material?: string;
  feel?: string;
  description?: string;
}

export interface CircleHotspotRegion extends HotspotRegionBase {
  shape: "circle";
  x: number;
  y: number;
  radius?: number;
}

export interface PolygonHotspotRegion extends HotspotRegionBase {
  shape: "polygon";
  points: [number, number][];
}

export type HotspotRegion = CircleHotspotRegion | PolygonHotspotRegion;

export interface ProductImageHotspots {
  version?: number;
  image?: string;
  languages?: SupportedLang[];
  updatedAt?: string | null;
  regions: HotspotRegion[];
}

export interface ResolvedRegionText {
  lang: SupportedLang;
  entry: RegionTextEntry;
  isFallback: boolean;
}
