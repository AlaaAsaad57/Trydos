"use client";

import { translateFunction } from "utils/functions";
import { isRtlLanguage, resolveRegionText } from "./geometry";
import type { HotspotRegion } from "./types";

const ZOOM_LEVELS = [2, 2.5, 3, 4] as const;

export interface TactileDescriptorSheetProps {
  regions: HotspotRegion[];
  activeRegion: HotspotRegion | null;
  language?: string;
  zoomLevel: number;
  onZoomChange: (zoom: number) => void;
  onSelectRegion: (region: HotspotRegion) => void;
}

export default function TactileDescriptorSheet({
  regions,
  activeRegion,
  language = "en",
  zoomLevel,
  onZoomChange,
  onSelectRegion,
}: TactileDescriptorSheetProps) {
  if (!regions.length) return null;

  const uiRtl = isRtlLanguage(language);
  const resolved = activeRegion
    ? resolveRegionText(activeRegion, language)
    : null;
  const contentRtl = resolved ? isRtlLanguage(resolved.lang) : uiRtl;

  return (
    <div
      dir={uiRtl ? "rtl" : "ltr"}
      data-pw="tactile-descriptor-sheet"
      onClick={(e) => e.stopPropagation()}
      className="w-full max-w-[680px] mx-auto rounded-[18px] sm:rounded-t-[20px] sm:rounded-b-none bg-[#141417]/92 backdrop-blur-md border border-white/12 px-4 py-3 text-white shadow-[0_-8px_30px_rgba(0,0,0,0.45)]"
    >
      {/* Quick-jump region chips + magnification selector */}
      <div className="flex items-center justify-between gap-2 mb-2.5">
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5">
          {regions.map((region) => {
            const label =
              resolveRegionText(region, language).entry.title ||
              translateFunction("Product Part", language);
            const isSelected = activeRegion?.id === region.id;
            const color = region.color || "#38bdf8";
            return (
              <button
                key={region.id}
                type="button"
                data-pw={`tactile-chip-${region.id}`}
                onClick={() => onSelectRegion(region)}
                className={`inline-flex items-center gap-1.5 shrink-0 rounded-full px-2.5 py-1 text-[11px] font-medium transition-colors cursor-pointer ${
                  isSelected
                    ? "bg-white text-[#141417]"
                    : "bg-white/10 text-white/90 hover:bg-white/20"
                }`}
              >
                <span
                  className="w-2 h-2 rounded-full shrink-0"
                  style={{ backgroundColor: color }}
                />
                <span>{label}</span>
              </button>
            );
          })}
        </div>

        <div
          dir="ltr"
          className="flex items-center gap-1 shrink-0 rounded-full bg-white/8 p-0.5"
        >
          {ZOOM_LEVELS.map((z) => (
            <button
              key={z}
              type="button"
              data-pw={`tactile-zoom-${z}`}
              onClick={() => onZoomChange(z)}
              className={`rounded-full px-2 py-0.5 text-[10px] font-semibold transition-colors cursor-pointer ${
                zoomLevel === z
                  ? "bg-white text-[#141417]"
                  : "text-white/75 hover:text-white"
              }`}
            >
              {`${z}\u00d7`}
            </button>
          ))}
        </div>
      </div>

      {/* Active descriptor details or idle touch hint */}
      {resolved && activeRegion ? (
        <div
          dir={contentRtl ? "rtl" : "ltr"}
          data-pw="tactile-descriptor-active"
          className="space-y-1.5"
        >
          <div className="flex flex-wrap items-center gap-2">
            <span
              className="w-2.5 h-2.5 rounded-full shrink-0"
              style={{ backgroundColor: activeRegion.color || "#38bdf8" }}
            />
            <h3 className="text-[14px] font-semibold leading-snug text-white m-0">
              {resolved.entry.title ||
                translateFunction("Product Part", language)}
            </h3>
            {resolved.entry.material && (
              <span className="rounded-full bg-sky-500/20 border border-sky-400/35 px-2.5 py-0.5 text-[11px] text-sky-200">
                {resolved.entry.material}
              </span>
            )}
            {resolved.entry.feel && (
              <span className="rounded-full bg-emerald-500/20 border border-emerald-400/35 px-2.5 py-0.5 text-[11px] text-emerald-200">
                {resolved.entry.feel}
              </span>
            )}
          </div>
          {resolved.entry.description && (
            <p className="text-[12px] leading-relaxed text-white/80 whitespace-pre-line max-h-[84px] overflow-y-auto m-0">
              {resolved.entry.description}
            </p>
          )}
        </div>
      ) : (
        <div
          data-pw="tactile-descriptor-idle"
          className="flex flex-col gap-0.5 py-0.5"
        >
          <p className="text-[13px] font-medium text-white m-0">
            {translateFunction("Slide your finger to feel details", language)}
          </p>
          <p className="text-[11px] text-white/65 m-0">
            {translateFunction(
              "Tap a part or slide over the photo to magnify",
              language,
            )}
          </p>
        </div>
      )}
    </div>
  );
}
