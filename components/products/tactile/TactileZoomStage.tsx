"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { translateFunction } from "utils/functions";
import {
  findSteadyRegion,
  findTappedRegion,
  placeLoupe,
  regionCenter,
} from "./geometry";
import { INK, PURPLE } from "./look";
import type { HotspotRegion } from "./types";

const TRANSPARENT_PIXEL =
  "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7";
const LOUPE_SIZE_PX = 164;
const LOUPE_RADIUS_PX = LOUPE_SIZE_PX / 2;
/** From the finger to the magnifier's centre: its radius and 40 px of free room. */
const LOUPE_LIFT_PX = LOUPE_RADIUS_PX + 40;
/** How soon the magnifier catches up with a finger, in ms. The picture in it never lags. */
const FOLLOW_MS = 45;
/** A press shorter than this, that moves less than this, is a tap. */
const TAP_MS = 300;
const TAP_SLOP_PX = 8;

/** The picture is never larger than its slide: `cqw` / `cqh` are the slide's own size. */
const FIT_SLIDE = { maxWidth: "100cqw", maxHeight: "100cqh" } as const;

const LOUPE_SHADOW = "0 10px 30px rgba(29,29,29,0.24), 0 0 0 0.5px rgba(29,29,29,0.12)";

interface Focus {
  /** On the picture, 0 to 1, so it stays right when the picture changes size. */
  nx: number;
  ny: number;
  /** finger: the magnifier is lifted off it; mouse: centred on it; pin: held on a part. */
  kind: "finger" | "mouse" | "pin";
}

export interface TactileZoomStageProps {
  /** Untransformed original image URL for full-resolution clarity. */
  imageSrc: string;
  /** The product page's own copy, already in the browser: shown until the original is ready. */
  previewSrc?: string;
  alt: string;
  language?: string;
  /** True only for the active slide or previously visited slides (strict lazy loading). */
  shouldLoad: boolean;
  /** True only for the currently focused Embla slide. */
  isActive: boolean;
  /** Turns on the magnifier. Off, a finger swipes between the photos. */
  inspectMode: boolean;
  regions: HotspotRegion[];
  activeRegionId: string | null;
  /** Set when the shopper taps a region chip in the sheet. */
  focusTarget?: { region: HotspotRegion; nonce: number } | null;
  zoomLevel?: number;
  onActiveRegionChange?: (region: HotspotRegion | null) => void;
  onSlideClick?: () => void;
}

export default function TactileZoomStage({
  imageSrc,
  previewSrc,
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

  const slideRef = useRef<HTMLDivElement | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const loupeRef = useRef<HTMLDivElement | null>(null);
  const lensRef = useRef<HTMLDivElement | null>(null);
  const lensImgRef = useRef<HTMLImageElement | null>(null);

  const focusRef = useRef<Focus | null>(null);
  /** Where the magnifier is drawn now. null: hidden, so the next one starts at its place. */
  const drawnRef = useRef<{ x: number; y: number } | null>(null);
  const sideRef = useRef<1 | -1 | null>(null);
  const frameRef = useRef<number | null>(null);
  const frameTimeRef = useRef(0);
  const hitIdRef = useRef<string | null>(activeRegionId);
  /** The one finger that holds the magnifier. A second finger is ignored. */
  const pressRef = useRef<{ id: number; x: number; y: number; at: number; moved: boolean } | null>(null);

  const canInspect = inspectMode && isActive && imgLoaded && !imgError;

  // The frame loop outlives a render, so it reads the newest props from here.
  const latestRef = useRef({ regions, zoomLevel, onActiveRegionChange });
  useLayoutEffect(() => {
    latestRef.current = { regions, zoomLevel, onActiveRegionChange };
  });

  useEffect(() => {
    hitIdRef.current = activeRegionId;
  }, [activeRegionId]);

  // A new address starts again. A picture the browser already holds may never
  // fire `load`, so it is read from the element.
  useEffect(() => {
    const el = imgRef.current;
    setImgError(false);
    setImgLoaded(Boolean(shouldLoad && imageSrc && el?.complete && el.naturalWidth > 0));
  }, [shouldLoad, imageSrc]);

  const reportRegion = (region: HotspotRegion | null) => {
    const id = region?.id ?? null;
    if (id === hitIdRef.current) return;
    hitIdRef.current = id;
    if (id) {
      try {
        navigator.vibrate?.(10);
      } catch {
        // Some browsers refuse to vibrate; the magnifier works without it.
      }
    }
    latestRef.current.onActiveRegionChange?.(region);
  };

  /** One frame, written straight to the DOM: a drag renders nothing in React. */
  const drawFrame = (now: number) => {
    frameRef.current = null;
    const focus = focusRef.current;
    const loupe = loupeRef.current;
    const lens = lensRef.current;
    const lensImg = lensImgRef.current;
    // Read on every frame: a slide or a resize moves the picture, and a kept
    // rectangle would show the wrong place.
    const pic = imgRef.current?.getBoundingClientRect();
    const slide = slideRef.current?.getBoundingClientRect();
    if (!focus || !loupe || !lens || !lensImg || !pic || !slide) return;
    if (pic.width <= 0 || pic.height <= 0) return;

    const zoom = latestRef.current.zoomLevel;
    const x = focus.nx * pic.width;
    const y = focus.ny * pic.height;

    let target = { x, y };
    if (focus.kind === "finger") {
      const placed = placeLoupe(
        x,
        y,
        LOUPE_RADIUS_PX,
        LOUPE_LIFT_PX,
        {
          left: slide.left - pic.left + 8,
          top: slide.top - pic.top + 4,
          right: slide.right - pic.left - 8,
          bottom: slide.bottom - pic.top,
        },
        sideRef.current,
      );
      sideRef.current = placed.side;
      target = placed;
    }

    const from = drawnRef.current;
    const elapsed = Math.min(64, Math.max(0, now - frameTimeRef.current));
    frameTimeRef.current = now;
    let at = target;
    if (from && focus.kind !== "mouse") {
      const step = 1 - Math.exp(-elapsed / FOLLOW_MS);
      at = {
        x: from.x + (target.x - from.x) * step,
        y: from.y + (target.y - from.y) * step,
      };
      if (Math.hypot(target.x - at.x, target.y - at.y) < 0.3) at = target;
    }
    drawnRef.current = { x: at.x, y: at.y };

    loupe.style.transform = `translate3d(${at.x - LOUPE_RADIUS_PX}px, ${at.y - LOUPE_RADIUS_PX}px, 0)`;
    lens.style.opacity = "1";
    lens.style.transform = "scale(1)";
    const w = `${pic.width * zoom}px`;
    const h = `${pic.height * zoom}px`;
    if (lensImg.style.width !== w) lensImg.style.width = w;
    if (lensImg.style.height !== h) lensImg.style.height = h;
    lensImg.style.transform = `translate3d(${LOUPE_RADIUS_PX - x * zoom}px, ${LOUPE_RADIUS_PX - y * zoom}px, 0)`;

    if (focus.kind !== "pin") {
      reportRegion(
        findSteadyRegion(
          focus.nx,
          focus.ny,
          latestRef.current.regions,
          pic.width,
          pic.height,
          hitIdRef.current,
        ),
      );
    }
    if (at !== target) requestDraw();
  };

  const requestDraw = () => {
    if (frameRef.current !== null) return;
    if (!drawnRef.current) frameTimeRef.current = performance.now();
    frameRef.current = requestAnimationFrame(drawFrame);
  };

  const hideLoupe = () => {
    focusRef.current = null;
    drawnRef.current = null;
    sideRef.current = null;
    if (frameRef.current !== null) cancelAnimationFrame(frameRef.current);
    frameRef.current = null;
    if (lensRef.current) {
      lensRef.current.style.opacity = "0";
      lensRef.current.style.transform = "scale(0.8)";
    }
  };

  const pinTo = (region: HotspotRegion) => {
    const [nx, ny] = regionCenter(region);
    focusRef.current = { nx, ny, kind: "pin" };
    requestDraw();
  };

  useEffect(() => {
    if (!canInspect) {
      pressRef.current = null;
      hideLoupe();
    }
  }, [canInspect]);

  useEffect(
    () => () => {
      if (frameRef.current !== null) cancelAnimationFrame(frameRef.current);
      frameRef.current = null;
    },
    [],
  );

  // An open magnifier follows a new zoom, a turned phone and a resized window.
  useEffect(() => {
    if (focusRef.current) requestDraw();
  }, [zoomLevel]);
  useEffect(() => {
    const el = imgRef.current;
    if (!el || !canInspect || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => {
      if (focusRef.current) requestDraw();
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [canInspect]);

  // A chip can be tapped before the original has loaded: it is then shown on load.
  useEffect(() => {
    if (focusTarget && canInspect) pinTo(focusTarget.region);
  }, [focusTarget?.nonce, canInspect]);

  const pointAt = (e: React.PointerEvent, kind: "finger" | "mouse") => {
    const pic = imgRef.current?.getBoundingClientRect();
    if (!pic || pic.width <= 0 || pic.height <= 0) return;
    focusRef.current = {
      nx: Math.min(1, Math.max(0, (e.clientX - pic.left) / pic.width)),
      ny: Math.min(1, Math.max(0, (e.clientY - pic.top) / pic.height)),
      kind,
    };
    requestDraw();
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!canInspect || e.pointerType === "mouse" || pressRef.current) return;
    pressRef.current = {
      id: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      at: e.timeStamp,
      moved: false,
    };
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // The pointer is already gone; its cancel event ends the press.
    }
    pointAt(e, "finger");
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!canInspect) return;
    if (e.pointerType === "mouse") {
      pointAt(e, "mouse");
      return;
    }
    const press = pressRef.current;
    if (press?.id !== e.pointerId) return;
    if (Math.hypot(e.clientX - press.x, e.clientY - press.y) > TAP_SLOP_PX) {
      press.moved = true;
    }
    pointAt(e, "finger");
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const press = pressRef.current;
    if (press?.id !== e.pointerId) return;
    pressRef.current = null;
    const focus = focusRef.current;
    const pic = imgRef.current?.getBoundingClientRect();
    const isTap = !press.moved && e.timeStamp - press.at < TAP_MS;
    const tapped =
      isTap && focus && pic
        ? findTappedRegion(focus.nx, focus.ny, regions, pic.width, pic.height)
        : null;
    // A tap on a part keeps it magnified, so the shopper can read about it.
    if (tapped) {
      pinTo(tapped);
      reportRegion(tapped);
    } else {
      hideLoupe();
    }
  };

  const handlePointerCancel = (e: React.PointerEvent<HTMLDivElement>) => {
    if (pressRef.current?.id !== e.pointerId) return;
    pressRef.current = null;
    hideLoupe();
  };

  const handlePointerLeave = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === "mouse" && canInspect) hideLoupe();
  };

  return (
    <div className="h-full w-full px-[12px]" onClick={onSlideClick}>
      <div
        ref={slideRef}
        className="relative flex h-full w-full items-center justify-center"
        style={{ containerType: "size" }}
      >
        {previewSrc && (
          <img
            src={previewSrc}
            alt=""
            aria-hidden="true"
            decoding="async"
            draggable={false}
            className="pointer-events-none absolute left-1/2 top-1/2 h-auto w-auto -translate-x-1/2 -translate-y-1/2 select-none rounded-[15px]"
            style={{
              ...FIT_SLIDE,
              // It leaves only after the original has faded in over it.
              opacity: shouldLoad && imgLoaded ? 0 : 1,
              transition: shouldLoad && imgLoaded ? "opacity 0.2s 0.25s" : "none",
            }}
          />
        )}

        {shouldLoad && !imgLoaded && !imgError && (
          <span role="status" className="sr-only">
            {translateFunction("Loading full resolution", language)}
          </span>
        )}

        {imgError && (
          <span
            role="status"
            className="absolute bottom-[12px] left-1/2 z-10 -translate-x-1/2 whitespace-nowrap rounded-[6px] bg-white px-[10px] py-[6px] text-[12px]"
            style={{ color: INK, boxShadow: "0 3px 10px rgba(0,0,0,0.1)" }}
          >
            {translateFunction("Failed to load image", language)}
          </span>
        )}

        <div
          data-pw="tactile-zoom-stage"
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerCancel}
          onPointerLeave={handlePointerLeave}
          // A long press would open the browser's "save image" menu over the magnifier.
          onContextMenu={(e) => {
            if (canInspect) e.preventDefault();
          }}
          style={{
            touchAction: canInspect ? "none" : "pan-y pinch-zoom",
            WebkitTouchCallout: "none",
            // The magnifier is centred on the mouse, so the arrow would hide its middle.
            cursor: canInspect ? "none" : "grab",
          }}
          className="relative inline-flex select-none"
        >
          <img
            ref={imgRef}
            src={shouldLoad && imageSrc ? imageSrc : TRANSPARENT_PIXEL}
            alt={alt}
            loading="lazy"
            decoding="async"
            draggable={false}
            onLoad={() => {
              if (!shouldLoad || !imageSrc) return;
              setImgLoaded(true);
              setImgError(false);
            }}
            onError={() => {
              if (!shouldLoad || !imageSrc) return;
              setImgError(true);
              setImgLoaded(false);
            }}
            style={{
              ...FIT_SLIDE,
              opacity: shouldLoad && imgLoaded ? 1 : 0,
              transition: "opacity 0.25s",
            }}
            className="block h-auto w-auto rounded-[15px]"
          />

          {isActive && imgLoaded && regions.length > 0 && (
            <div className="pointer-events-none absolute inset-0" aria-hidden="true">
              {regions.map((region) => {
                const [cx, cy] = regionCenter(region);
                const isSelected = activeRegionId === region.id;
                return (
                  <button
                    key={region.id}
                    type="button"
                    tabIndex={-1}
                    data-pw={`hotspot-dot-${region.id}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      onActiveRegionChange?.(region);
                    }}
                    style={{
                      left: `${cx * 100}%`,
                      top: `${cy * 100}%`,
                      // While the magnifier is on, the picture itself reads the taps.
                      pointerEvents: canInspect ? "none" : "auto",
                    }}
                    className="absolute flex h-[44px] w-[44px] -translate-x-1/2 -translate-y-1/2 cursor-pointer items-center justify-center"
                  >
                    <span
                      className="flex h-[20px] w-[20px] items-center justify-center rounded-full"
                      style={{
                        background: "rgba(255,255,255,0.55)",
                        boxShadow: "0 1px 5px rgba(29,29,29,0.22)",
                        transform: isSelected ? "scale(1.2)" : "none",
                        transition: "transform 0.25s cubic-bezier(0.32, 0.72, 0, 1)",
                      }}
                    >
                      <span
                        className="h-[8px] w-[8px] rounded-full"
                        style={{
                          background: isSelected ? PURPLE : "#FFFFFF",
                          transition: "background-color 0.2s",
                        }}
                      />
                    </span>
                  </button>
                );
              })}
            </div>
          )}

          {canInspect && (
            <div
              ref={loupeRef}
              data-pw="magnifier-loupe"
              aria-hidden="true"
              style={{ width: LOUPE_SIZE_PX, height: LOUPE_SIZE_PX, willChange: "transform" }}
              className="pointer-events-none absolute left-0 top-0 z-30"
            >
              {/* The place is on the outer box and the grow on this one, so they never fight. */}
              <div
                ref={lensRef}
                className="relative h-full w-full overflow-hidden rounded-full bg-[#F8F8F8]"
                style={{
                  opacity: 0,
                  transform: "scale(0.8)",
                  transition:
                    "opacity 0.16s ease-out, transform 0.26s cubic-bezier(0.32, 0.72, 0, 1)",
                  boxShadow: LOUPE_SHADOW,
                }}
              >
                <img
                  ref={lensImgRef}
                  src={imageSrc}
                  alt=""
                  decoding="async"
                  draggable={false}
                  style={{ maxWidth: "none", willChange: "transform" }}
                  className="absolute left-0 top-0 select-none"
                />
                {/* The white edge. On a described part it gets a thin purple line. */}
                <span
                  className="absolute inset-0 rounded-full"
                  style={{
                    boxShadow: `inset 0 0 0 3px #FFFFFF, inset 0 0 0 4px ${
                      activeRegionId ? PURPLE : "rgba(29,29,29,0.08)"
                    }`,
                    transition: "box-shadow 0.2s",
                  }}
                />
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
