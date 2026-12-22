"use client";

import { useEffect, useRef, useState } from "react";
import { translateFunction } from "utils/functions";
import { findHitRegion, regionCenter } from "./geometry";
import type { HotspotRegion } from "./types";

const TRANSPARENT_PIXEL =
  "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7";
const LOUPE_SIZE_PX = 168;
const LOUPE_HALF_PX = LOUPE_SIZE_PX / 2;
const TOUCH_LIFT_OFFSET_PX = 85;

export interface TactileZoomStageProps {
  /** Untransformed original image URL for full-resolution clarity. */
  imageSrc: string;
  alt: string;
  language?: string;
  /** True only for the active slide or previously visited slides (strict lazy loading). */
  shouldLoad: boolean;
  /** True only for the currently focused Embla slide. */
  isActive: boolean;
  /** Enables touch-locked 60fps magnifier loupe + hotspot inspection. */
  inspectMode: boolean;
  regions: HotspotRegion[];
  activeRegionId: string | null;
  /** Triggered when the shopper taps a region chip in the bottom sheet. */
  focusTarget?: { region: HotspotRegion; nonce: number } | null;
  zoomLevel?: number;
  onActiveRegionChange?: (region: HotspotRegion | null) => void;
  onSlideClick?: () => void;
}

export default function TactileZoomStage({
  imageSrc,
  alt,
  language = "en",
  shouldLoad,
  isActive,
  inspectMode,
  regions,
  activeRegionId,
  focusTarget,
  zoomLevel = 2.5,
  onActiveRegionChange,
  onSlideClick,
}: TactileZoomStageProps) {
  const [imgLoaded, setImgLoaded] = useState(false);
  const [imgError, setImgError] = useState(false);
  const [stageSize, setStageSize] = useState({ width: 0, height: 0 });

  const stageRef = useRef<HTMLDivElement | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const loupeRef = useRef<HTMLDivElement | null>(null);
  const loupeImgRef = useRef<HTMLImageElement | null>(null);
  const crosshairRef = useRef<HTMLDivElement | null>(null);

  const stageRectRef = useRef<DOMRect | null>(null);
  const pointerActiveRef = useRef(false);
  const rafIdRef = useRef<number | null>(null);
  const pendingPointRef = useRef<{
    clientX: number;
    clientY: number;
    isTouch: boolean;
  } | null>(null);
  const lastFocusLocalRef = useRef<{
    x: number;
    y: number;
    isTouch: boolean;
  } | null>(null);
  const lastHitIdRef = useRef<string | null>(activeRegionId);

  // Sync external activeRegionId changes (e.g. chip selection or slide switch).
  useEffect(() => {
    lastHitIdRef.current = activeRegionId;
  }, [activeRegionId]);

  // Reset image load state when the URL changes, and recover immediately if already cached in memory.
  useEffect(() => {
    setImgLoaded(false);
    setImgError(false);
  }, [imageSrc]);

  useEffect(() => {
    if (!shouldLoad || !imageSrc) return;
    const el = imgRef.current;
    if (el && el.complete && el.naturalWidth > 0) {
      setImgLoaded(true);
      setImgError(false);
    }
  }, [shouldLoad, imageSrc]);

  // Measure the exact shrink-wrapped image dimensions via ResizeObserver so normalized
  // [0..1] coordinates stay pixel-aligned across aspect ratios and viewport rotations.
  useEffect(() => {
    const imgEl = imgRef.current;
    if (!imgEl || !isActive) return;

    const measure = () => {
      const rect = imgEl.getBoundingClientRect();
      stageRectRef.current = rect;
      if (rect.width > 0 && rect.height > 0) {
        setStageSize((prev) =>
          Math.abs(prev.width - rect.width) < 0.5 &&
          Math.abs(prev.height - rect.height) < 0.5
            ? prev
            : { width: rect.width, height: rect.height },
        );
      }
    };

    measure();

    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(imgEl);
    return () => observer.disconnect();
  }, [isActive, imgLoaded, imageSrc]);

  // Cancel any queued animation frame and hide loupe when leaving inspect mode or unmounting.
  const hideLoupeDom = () => {
    if (loupeRef.current) {
      loupeRef.current.style.opacity = "0";
      loupeRef.current.style.pointerEvents = "none";
    }
    if (crosshairRef.current) {
      crosshairRef.current.style.opacity = "0";
    }
    lastFocusLocalRef.current = null;
  };

  useEffect(() => {
    if (!inspectMode || !isActive) {
      pointerActiveRef.current = false;
      pendingPointRef.current = null;
      if (rafIdRef.current !== null) {
        cancelAnimationFrame(rafIdRef.current);
        rafIdRef.current = null;
      }
      hideLoupeDom();
    }
  }, [inspectMode, isActive]);

  useEffect(() => {
    return () => {
      if (rafIdRef.current !== null) {
        cancelAnimationFrame(rafIdRef.current);
        rafIdRef.current = null;
      }
    };
  }, []);

  /**
   * Direct GPU-composited DOM update (translate3d only) — zero React re-renders during drag.
   */
  const renderLoupeAtLocal = (
    rawX: number,
    rawY: number,
    rectWidth: number,
    rectHeight: number,
    isTouch: boolean,
    explicitRegion?: HotspotRegion | null,
  ) => {
    if (rectWidth <= 0 || rectHeight <= 0) return;

    const x = Math.min(rectWidth, Math.max(0, rawX));
    const y = Math.min(rectHeight, Math.max(0, rawY));
    lastFocusLocalRef.current = { x, y, isTouch };

    if (crosshairRef.current) {
      crosshairRef.current.style.opacity = "1";
      crosshairRef.current.style.transform = `translate3d(${x}px, ${y}px, 0) translate(-50%, -50%)`;
    }

    // Lift loupe 85px above finger on touchscreens; flip below if near the top edge.
    const offsetY = isTouch ? -TOUCH_LIFT_OFFSET_PX : 0;
    let loupeLeft = x - LOUPE_HALF_PX;
    let loupeTop = y - LOUPE_HALF_PX + offsetY;

    loupeLeft = Math.min(
      rectWidth - LOUPE_HALF_PX * 0.45,
      Math.max(-LOUPE_HALF_PX * 0.45, loupeLeft),
    );
    if (isTouch && loupeTop < -LOUPE_HALF_PX * 0.4) {
      loupeTop = y + 28;
    }

    if (loupeRef.current) {
      loupeRef.current.style.opacity = "1";
      loupeRef.current.style.transform = `translate3d(${loupeLeft}px, ${loupeTop}px, 0)`;
    }

    if (loupeImgRef.current) {
      const zoomedW = rectWidth * zoomLevel;
      const zoomedH = rectHeight * zoomLevel;
      const imgTx = LOUPE_HALF_PX - x * zoomLevel;
      const imgTy = LOUPE_HALF_PX - y * zoomLevel;
      loupeImgRef.current.style.width = `${zoomedW}px`;
      loupeImgRef.current.style.height = `${zoomedH}px`;
      loupeImgRef.current.style.transform = `translate3d(${imgTx}px, ${imgTy}px, 0)`;
    }

    const hit =
      explicitRegion !== undefined
        ? explicitRegion
        : findHitRegion(
            x / rectWidth,
            y / rectHeight,
            regions,
            rectWidth,
            rectHeight,
          );

    const nextId = hit?.id ?? null;
    if (nextId !== lastHitIdRef.current) {
      lastHitIdRef.current = nextId;
      if (nextId && typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
        try {
          navigator.vibrate(10);
        } catch {
          // Ignore browsers blocking vibration without gesture
        }
      }
      onActiveRegionChange?.(hit);
    }
  };

  // Re-apply zoom transform immediately if zoom level changes while loupe is visible.
  useEffect(() => {
    const focus = lastFocusLocalRef.current;
    if (!focus || !inspectMode || !isActive) return;
    const rect = stageRectRef.current ?? imgRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0 || rect.height <= 0) return;
    renderLoupeAtLocal(focus.x, focus.y, rect.width, rect.height, focus.isTouch);
  }, [zoomLevel]);

  // Snap loupe to a region when the user selects a chip in TactileDescriptorSheet.
  useEffect(() => {
    if (!focusTarget || !isActive || !inspectMode) return;
    const rect = imgRef.current?.getBoundingClientRect() ?? stageRectRef.current;
    if (!rect || rect.width <= 0 || rect.height <= 0) return;
    stageRectRef.current = rect;
    const [cx, cy] = regionCenter(focusTarget.region);
    renderLoupeAtLocal(
      cx * rect.width,
      cy * rect.height,
      rect.width,
      rect.height,
      false,
      focusTarget.region,
    );
  }, [focusTarget?.nonce]);

  const flushPendingPointer = () => {
    rafIdRef.current = null;
    const pending = pendingPointRef.current;
    if (!pending) return;
    pendingPointRef.current = null;

    const rect = stageRectRef.current ?? imgRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0 || rect.height <= 0) return;

    renderLoupeAtLocal(
      pending.clientX - rect.left,
      pending.clientY - rect.top,
      rect.width,
      rect.height,
      pending.isTouch,
    );
  };

  const schedulePointerUpdate = (
    clientX: number,
    clientY: number,
    isTouch: boolean,
  ) => {
    pendingPointRef.current = { clientX, clientY, isTouch };
    if (rafIdRef.current === null) {
      rafIdRef.current = requestAnimationFrame(flushPendingPointer);
    }
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!inspectMode || !isActive || !imgLoaded) return;
    pointerActiveRef.current = true;
    const rect = imgRef.current?.getBoundingClientRect();
    if (rect && rect.width > 0 && rect.height > 0) {
      stageRectRef.current = rect;
    }
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Synthetic events or unsupported pointer capture
    }
    schedulePointerUpdate(e.clientX, e.clientY, e.pointerType === "touch");
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!inspectMode || !isActive || !imgLoaded) return;
    if (e.pointerType === "touch" && !pointerActiveRef.current) return;
    if (!stageRectRef.current) {
      const rect = imgRef.current?.getBoundingClientRect();
      if (rect && rect.width > 0 && rect.height > 0) {
        stageRectRef.current = rect;
      }
    }
    schedulePointerUpdate(e.clientX, e.clientY, e.pointerType === "touch");
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    pointerActiveRef.current = false;
    if (e.pointerType === "touch") {
      hideLoupeDom();
    }
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // Ignore if not captured
    }
  };

  const handlePointerLeave = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== "touch") {
      pointerActiveRef.current = false;
      hideLoupeDom();
    }
  };

  const canInspect = inspectMode && isActive && imgLoaded && !imgError;
  const effectiveSrc = shouldLoad && imageSrc ? imageSrc : TRANSPARENT_PIXEL;

  return (
    <div
      className="relative flex w-full h-full items-center justify-center px-3 py-2"
      onClick={onSlideClick}
    >
      <div
        ref={stageRef}
        data-pw="tactile-zoom-stage"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onPointerLeave={handlePointerLeave}
        style={{
          touchAction: canInspect ? "none" : "pan-y pinch-zoom",
        }}
        className={`relative inline-flex items-center justify-center max-w-full max-h-full select-none ${
          canInspect ? "cursor-crosshair" : "cursor-grab"
        }`}
      >
        {/* Subtle non-blocking loading shimmer while the original image downloads lazily */}
        {shouldLoad && !imgLoaded && !imgError && (
          <div
            aria-label={translateFunction("Loading full resolution", language)}
            className="absolute inset-0 min-w-[220px] min-h-[300px] rounded-[12px] bg-white/10 animate-pulse flex items-center justify-center pointer-events-none"
          >
            <div className="w-7 h-7 rounded-full border-2 border-white/30 border-t-white animate-spin" />
          </div>
        )}

        {imgError && (
          <div className="rounded-[12px] bg-white/10 px-4 py-6 text-center text-sm text-white/80">
            {translateFunction("Failed to load image", language)}
          </div>
        )}

        {/* Untransformed original image — always lazy-loaded with async decoding */}
        <img
          ref={imgRef}
          src={effectiveSrc}
          alt={alt}
          loading="lazy"
          decoding="async"
          draggable={false}
          onLoad={() => {
            if (shouldLoad && imageSrc) {
              setImgLoaded(true);
              setImgError(false);
              const rect = imgRef.current?.getBoundingClientRect();
              if (rect && rect.width > 0 && rect.height > 0) {
                stageRectRef.current = rect;
                setStageSize({ width: rect.width, height: rect.height });
              }
            }
          }}
          onError={() => {
            if (shouldLoad && imageSrc) {
              setImgError(true);
              setImgLoaded(false);
            }
          }}
          className={`block max-w-full max-h-[68vh] w-auto h-auto rounded-[10px] transition-opacity duration-200 ${
            shouldLoad && imgLoaded ? "opacity-100" : "opacity-0"
          }`}
        />

        {/* Pulsing hotspot hint dots aligned 1:1 with the rendered image box */}
        {isActive && imgLoaded && regions.length > 0 && (
          <div
            className="pointer-events-none absolute inset-0"
            aria-hidden="true"
          >
            {regions.map((region) => {
              const [cx, cy] = regionCenter(region);
              const color = region.color || "#38bdf8";
              const isSelected = activeRegionId === region.id;
              return (
                <button
                  key={region.id}
                  type="button"
                  tabIndex={-1}
                  data-pw={`hotspot-dot-${region.id}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    const rect =
                      imgRef.current?.getBoundingClientRect() ??
                      stageRectRef.current;
                    if (rect && rect.width > 0 && rect.height > 0 && inspectMode) {
                      stageRectRef.current = rect;
                      renderLoupeAtLocal(
                        cx * rect.width,
                        cy * rect.height,
                        rect.width,
                        rect.height,
                        false,
                        region,
                      );
                    } else {
                      onActiveRegionChange?.(region);
                    }
                  }}
                  style={{
                    left: `${cx * 100}%`,
                    top: `${cy * 100}%`,
                    backgroundColor: color,
                    boxShadow: isSelected
                      ? `0 0 0 4px rgba(255,255,255,0.85), 0 0 14px ${color}`
                      : `0 0 0 2px rgba(255,255,255,0.85)`,
                  }}
                  className={`pointer-events-auto absolute -translate-x-1/2 -translate-y-1/2 rounded-full transition-transform duration-150 ${
                    isSelected ? "w-4 h-4 scale-110" : "w-3 h-3 animate-pulse"
                  }`}
                />
              );
            })}
          </div>
        )}

        {/* Touch crosshair at the exact point under the finger/cursor */}
        {canInspect && (
          <div
            ref={crosshairRef}
            aria-hidden="true"
            style={{ opacity: 0, willChange: "transform" }}
            className="pointer-events-none absolute top-0 left-0 z-20 w-5 h-5 rounded-full border-2 border-white shadow-[0_0_8px_rgba(0,0,0,0.8)] transition-opacity duration-75"
          />
        )}

        {/* GPU-accelerated circular magnifier loupe using the cached original image */}
        {canInspect && (
          <div
            ref={loupeRef}
            data-pw="magnifier-loupe"
            aria-hidden="true"
            style={{
              width: `${LOUPE_SIZE_PX}px`,
              height: `${LOUPE_SIZE_PX}px`,
              opacity: 0,
              willChange: "transform",
            }}
            className="pointer-events-none absolute top-0 left-0 z-30 overflow-hidden rounded-full border-[2.5px] border-white/95 bg-black shadow-[0_12px_32px_rgba(0,0,0,0.65)] transition-opacity duration-75"
          >
            <img
              ref={loupeImgRef}
              src={imageSrc}
              alt=""
              loading="lazy"
              decoding="async"
              draggable={false}
              style={{
                width: `${stageSize.width * zoomLevel}px`,
                height: `${stageSize.height * zoomLevel}px`,
                maxWidth: "none",
                willChange: "transform",
              }}
              className="pointer-events-none absolute top-0 left-0 select-none"
            />
            {/* Center reticle inside the loupe */}
            <span className="pointer-events-none absolute left-1/2 top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full border border-white/90 shadow-[0_0_4px_rgba(0,0,0,0.9)]" />
            {/* Magnification tag */}
            <span
              dir="ltr"
              className="pointer-events-none absolute bottom-2 left-1/2 -translate-x-1/2 rounded-full bg-black/75 px-2 py-0.5 text-[10px] font-semibold text-white"
            >
              {`${zoomLevel}\u00d7`}
            </span>
          </div>
        )}
      </div>
    </div>
  );
}
