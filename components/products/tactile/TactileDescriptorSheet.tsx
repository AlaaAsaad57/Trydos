"use client";

import { useEffect, useRef } from "react";
import { translateFunction } from "utils/functions";
import { isRtlLanguage, resolveRegionText } from "./geometry";
import { CHIP, INK, SHEET_SURFACE, chipLine } from "./look";
import type { HotspotRegion } from "./types";

const ZOOM_LEVELS = [2, 2.5, 3, 4] as const;

/**
 * The text's height never changes: a short text, a long one and the hint take
 * the same room. If the sheet grew, the photo above it would move under the
 * shopper's finger. A longer text scrolls.
 */
const TEXT_H = 92;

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
  const chipsRef = useRef<HTMLDivElement | null>(null);
  const activeId = activeRegion?.id;

  // A part found with the finger brings its chip into view.
  useEffect(() => {
    if (!activeId) return;
    const row = chipsRef.current;
    const chip = row?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (!row || !chip) return;
    const rowBox = row.getBoundingClientRect();
    const chipBox = chip.getBoundingClientRect();
    row.scrollBy?.({
      left: chipBox.left + chipBox.width / 2 - (rowBox.left + rowBox.width / 2),
      behavior: "smooth",
    });
  }, [activeId]);

  if (!regions.length) return null;

  const uiRtl = isRtlLanguage(language);
  const resolved = activeRegion ? resolveRegionText(activeRegion, language) : null;
  const contentRtl = resolved ? isRtlLanguage(resolved.lang) : uiRtl;
  const facts = resolved
    ? [resolved.entry.material, resolved.entry.feel].filter(Boolean)
    : [];

  return (
    <div
      dir={uiRtl ? "rtl" : "ltr"}
      data-pw="tactile-descriptor-sheet"
      onClick={(e) => e.stopPropagation()}
      className="mx-auto w-full max-w-[680px] pt-[16px]"
      style={{
        ...SHEET_SURFACE,
        color: INK,
        paddingBottom: "calc(12px + env(safe-area-inset-bottom))",
      }}
    >
      <div className="flex items-center gap-[12px] pe-[16px]">
        <div
          ref={chipsRef}
          className="flex min-w-0 flex-1 items-center gap-[6px] overflow-x-auto py-[8px] ps-[16px] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          {regions.map((region) => {
            const isSelected = activeId === region.id;
            return (
              <button
                key={region.id}
                type="button"
                data-pw={`tactile-chip-${region.id}`}
                aria-pressed={isSelected}
                onClick={() => onSelectRegion(region)}
                className={`${CHIP} px-[10px]`}
                style={chipLine(isSelected)}
              >
                {resolveRegionText(region, language).entry.title ||
                  translateFunction("Product Part", language)}
              </button>
            );
          })}
        </div>

        {/* One track with a white thumb, as light as the demo's tabs. */}
        <div
          dir="ltr"
          className="flex h-[28px] shrink-0 items-center rounded-[8px] bg-[#F4F4F4] p-[2px]"
        >
          {ZOOM_LEVELS.map((z) => (
            <button
              key={z}
              type="button"
              data-pw={`tactile-zoom-${z}`}
              aria-pressed={zoomLevel === z}
              onClick={() => onZoomChange(z)}
              className={`relative h-[24px] min-w-[28px] cursor-pointer rounded-[6px] px-[4px] text-[11px] transition-[background-color,color] duration-200 before:absolute before:inset-x-0 before:inset-y-[-10px] before:content-[''] ${
                zoomLevel === z ? "medium bg-white text-[#1D1D1D]" : "text-[#707070]"
              }`}
              style={{
                boxShadow: zoomLevel === z ? "0 1px 3px rgba(0,0,0,0.12)" : "none",
              }}
            >
              {`${z}\u00d7`}
            </button>
          ))}
        </div>
      </div>

      <div
        className="mt-[6px] overflow-y-auto overscroll-contain px-[16px] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        style={{ height: TEXT_H }}
      >
        {resolved ? (
          <div
            key={activeId}
            dir={contentRtl ? "rtl" : "ltr"}
            data-pw="tactile-descriptor-active"
            className="opacity-100 transition-opacity duration-200 starting:opacity-0"
          >
            <h3 className="medium m-0 text-[14px] leading-[20px]">
              {resolved.entry.title || translateFunction("Product Part", language)}
            </h3>
            {facts.length > 0 && (
              <p className="m-0 mt-[2px] text-[12px] leading-[18px]">
                {facts.map((fact, i) => (
                  <span key={i}>
                    {i > 0 && <span className="mx-[6px] text-[#C3C3C3]">|</span>}
                    {fact}
                  </span>
                ))}
              </p>
            )}
            {resolved.entry.description && (
              <p className="m-0 mt-[4px] whitespace-pre-line text-[12px] leading-[18px] text-[#707070]">
                {resolved.entry.description}
              </p>
            )}
          </div>
        ) : (
          <div
            data-pw="tactile-descriptor-idle"
            className="opacity-100 transition-opacity duration-200 starting:opacity-0"
          >
            <p className="medium m-0 text-[14px] leading-[20px]">
              {translateFunction("Slide your finger to feel details", language)}
            </p>
            <p className="m-0 mt-[2px] text-[12px] leading-[18px] text-[#707070]">
              {translateFunction("Tap a part or slide over the photo to magnify", language)}
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
