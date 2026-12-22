"use client";

import { useEffect, useRef, useState } from "react";
import useEmblaCarousel from "embla-carousel-react";
import { useAppStore } from "store";
import {
  DisableScroll,
  EnableScroll,
  GetImageUrl,
  whenUserIdReady,
} from "utils/tinyUtils";
import { getMediaOriginalImageUrl } from "utils/mediaUrl";
import { getConfiguredImage, translateFunction } from "utils/functions";
import { GAevent } from "utils/gtag";
import { GA_EVENT_NAMES } from "utils/GAEvents";
import auth from "services/auth";
import { OPEN_TACTILE_EVENT, TACTILE_BADGE_SELECTOR } from "./ProductTactileBadge";
import { isRtlLanguage, resolveRegionText } from "./tactile/geometry";
import { useProductHotspots } from "./tactile/useProductHotspots";
import TactileZoomStage from "./tactile/TactileZoomStage";
import TactileDescriptorSheet from "./tactile/TactileDescriptorSheet";
import { CHIP, INK, chipLine } from "./tactile/look";
import type { HotspotRegion } from "./tactile/types";

/** The copy of a photo that the product page already shows (ProductPhotoSliderWrapper). */
const pagePhotoUrl = (img: any): string =>
  getConfiguredImage({ src: GetImageUrl(img), width: 500, height: 700 });

function Chevron({ back }: { back: boolean }) {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <polyline points={back ? "15 18 9 12 15 6" : "9 18 15 12 9 6"} />
    </svg>
  );
}

function ProductDetailsSlider({
  images,
  productGA,
  resetLoader = true,
  language = "en",
}: any) {
  const { setIsNavigating } = useAppStore();
  const [imageShow, showImage] = useState(-1);
  const [activeIndex, setActiveIndex] = useState(0);
  const [visitedSlides, setVisitedSlides] = useState<Set<number>>(
    () => new Set(),
  );
  const [inspectOverride, setInspectOverride] = useState<boolean | null>(null);
  const [activeRegion, setActiveRegion] = useState<HotspotRegion | null>(null);
  const [focusTarget, setFocusTarget] = useState<{
    region: HotspotRegion;
    nonce: number;
  } | null>(null);
  const [zoomLevel, setZoomLevel] = useState<number>(2.5);
  // Once a photo has shown the sheet, its room stays until the viewer closes.
  // Without it, each swipe between a photo with parts and one without would
  // make every photo grow or shrink.
  const [keepSheetRoom, setKeepSheetRoom] = useState(false);

  const isOpen = imageShow >= 0;
  const isRtl = isRtlLanguage(language);
  const activeImage = isOpen ? images?.[activeIndex] : null;
  const { regions, hasHotspots } = useProductHotspots(activeImage, isOpen);

  useEffect(() => {
    if (hasHotspots) setKeepSheetRoom(true);
  }, [hasHotspots]);

  // Auto-enable tactile inspect mode when hotspots exist unless the shopper switches to swipe mode.
  const isInspectMode = hasHotspots && (inspectOverride ?? true);
  const inspectModeRef = useRef(isInspectMode);
  inspectModeRef.current = isInspectMode;

  /** The photo on show, for the Embla listener. */
  const activeIndexRef = useRef(0);
  const lastTrackedInspectSlideRef = useRef<number | null>(null);

  const [emblaRef1, emblaApi] = useEmblaCarousel({
    // Open at the tapped photo. From 0, the viewer slid past every photo before it.
    startIndex: Math.max(0, imageShow),
    dragFree: false,
    containScroll: "trimSnaps",
    align: "start",
    direction: isRtl ? "rtl" : "ltr",
    watchDrag: () => !inspectModeRef.current,
  });

  const openAtIndex = (index: number, forceInspect: boolean | null = null) => {
    const safeIndex = Math.max(
      0,
      Math.min(index, Math.max(0, (images?.length ?? 1) - 1)),
    );
    if (productGA) {
      GAevent({
        action: GA_EVENT_NAMES.ZOOM_IMAGE,
        params: {
          image_index: safeIndex,
          user_id_custom: auth.UserID(),
          ...productGA,
        },
      });
    }
    // `true` keeps the page where it is, so closing returns to the same place.
    DisableScroll(true);
    activeIndexRef.current = safeIndex;
    setActiveIndex(safeIndex);
    setVisitedSlides((prev) => {
      if (prev.has(safeIndex)) return prev;
      const next = new Set(prev);
      next.add(safeIndex);
      return next;
    });
    setInspectOverride(forceInspect);
    setActiveRegion(null);
    setFocusTarget(null);
    lastTrackedInspectSlideRef.current = null;
    showImage(safeIndex);
  };

  const handleClose = () => {
    EnableScroll();
    setActiveRegion(null);
    setFocusTarget(null);
    setInspectOverride(null);
    setKeepSheetRoom(false);
    lastTrackedInspectSlideRef.current = null;
    showImage(-1);
  };

  // Attach click listeners on main slider slides with proper cleanup (no leaked listeners).
  useEffect(() => {
    const attached: Array<{ elem: Element; handler: EventListener }> = [];
    setIsNavigating(true);
    if (resetLoader) {
      EnableScroll();
      setIsNavigating(null);
    }

    if (resetLoader && productGA) {
      const elements = document.querySelectorAll(".product-slider-images");
      elements.forEach((elem, index) => {
        const handler: EventListener = (event) => {
          // The badge lies on the slide and opens the viewer itself. Without
          // this check one tap opened it twice and reported two zooms.
          if ((event.target as Element).closest?.(TACTILE_BADGE_SELECTOR)) return;
          openAtIndex(index, null);
        };
        elem.addEventListener("click", handler);
        attached.push({ elem, handler });
      });
    }

    const handleOpenTactile = (event: Event) => {
      if (!resetLoader || !productGA) return;
      const detail = (event as CustomEvent<{ index?: number }>).detail;
      openAtIndex(typeof detail?.index === "number" ? detail.index : 0, true);
    };

    window.addEventListener(OPEN_TACTILE_EVENT, handleOpenTactile);

    return () => {
      window.removeEventListener(OPEN_TACTILE_EVENT, handleOpenTactile);
      attached.forEach(({ elem, handler }) => {
        elem.removeEventListener("click", handler);
      });
    };
  }, []);

  // Sync Embla slide selection, lazy-mark visited slides, and report ZOOM_IMAGE analytics.
  useEffect(() => {
    if (emblaApi && imageShow >= 0) {
      if (!productGA) return;
      emblaApi.scrollTo(imageShow);

      const handleSelect = () => {
        const currentIndex = emblaApi.selectedScrollSnap();
        setActiveIndex(currentIndex);
        setVisitedSlides((prev) => {
          if (prev.has(currentIndex)) return prev;
          const next = new Set(prev);
          next.add(currentIndex);
          return next;
        });
        setActiveRegion(null);
        setFocusTarget(null);
        // goToSlide has already moved activeIndexRef; a swipe has not. A shopper
        // who swipes goes on swiping: a photo with parts must not stop them.
        if (activeIndexRef.current !== currentIndex) setInspectOverride(false);
        activeIndexRef.current = currentIndex;

        GAevent({
          action: GA_EVENT_NAMES.ZOOM_IMAGE,
          params: {
            image_index: currentIndex,
            user_id_custom: auth.UserID(),
            ...productGA,
          },
        });
      };

      const handleSettle = () => {
        emblaApi.selectedScrollSnap();
      };

      emblaApi.on("select", handleSelect);
      emblaApi.on("settle", handleSettle);

      return () => {
        emblaApi.off("select", handleSelect);
        emblaApi.off("settle", handleSettle);
      };
    }
  }, [emblaApi, imageShow]);

  // Report tactile inspect activation once per slide visit.
  useEffect(() => {
    if (!isOpen || !isInspectMode || !productGA) return;
    if (lastTrackedInspectSlideRef.current === activeIndex) return;
    lastTrackedInspectSlideRef.current = activeIndex;

    GAevent({
      action: GA_EVENT_NAMES.TACTILE_INSPECT_OPEN,
      params: {
        image_index: activeIndex,
        regions_count: regions.length,
        language,
        user_id_custom: auth.UserID(),
        ...productGA,
      },
    });
  }, [isOpen, isInspectMode, activeIndex, regions.length]);

  // Keyboard navigation & Escape close while fullscreen modal is open.
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        handleClose();
      } else if (e.key === "ArrowRight" && images?.length > 1) {
        const delta = isRtl ? -1 : 1;
        const nextIdx = Math.max(
          0,
          Math.min(images.length - 1, activeIndex + delta),
        );
        if (nextIdx !== activeIndex) goToSlide(nextIdx);
      } else if (e.key === "ArrowLeft" && images?.length > 1) {
        const delta = isRtl ? 1 : -1;
        const nextIdx = Math.max(
          0,
          Math.min(images.length - 1, activeIndex + delta),
        );
        if (nextIdx !== activeIndex) goToSlide(nextIdx);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, activeIndex, images?.length, isRtl]);

  // Existing product view + 20s engagement GA tracking (preserved untouched).
  useEffect(() => {
    if (!productGA) return;
    let engagementTimeoutId: NodeJS.Timeout | null = null;

    const launchEvents = (userId: any) => {
      const activeUserId =
        userId ??
        auth.UserID() ??
        useAppStore.getState().userProfile?.id ??
        useAppStore.getState().user?.id;

      GAevent({
        action: GA_EVENT_NAMES.VIEW_PRODUCT_EVENT,
        params: {
          user_id_custom: activeUserId,
          ...productGA,
        },
      });

      const handleTwentySecondAction = () => {
        if (!productGA) return;

        GAevent({
          action: GA_EVENT_NAMES.VIEW_ITEM_PRODUCT,
          params: {
            user_id_custom:
              auth.UserID() ??
              useAppStore.getState().userProfile?.id ??
              useAppStore.getState().user?.id ??
              activeUserId,
            engagement_time: 20,
            ...productGA,
          },
        });
      };

      engagementTimeoutId = setTimeout(handleTwentySecondAction, 20000);
    };

    const cleanup = whenUserIdReady(launchEvents, () => auth.UserID());

    return () => {
      cleanup();
      if (engagementTimeoutId) {
        clearTimeout(engagementTimeoutId);
      }
    };
  }, [productGA?.item_id]);

  const goToSlide = (targetIndex: number) => {
    if (!images?.length) return;
    const clamped = Math.max(0, Math.min(images.length - 1, targetIndex));
    activeIndexRef.current = clamped;
    setActiveIndex(clamped);
    setVisitedSlides((prev) => {
      if (prev.has(clamped)) return prev;
      const next = new Set(prev);
      next.add(clamped);
      return next;
    });
    setActiveRegion(null);
    setFocusTarget(null);
    emblaApi?.scrollTo(clamped);
  };

  const handleActiveRegionChange = (region: HotspotRegion | null) => {
    setActiveRegion(region);
    if (region && productGA) {
      const resolved = resolveRegionText(region, language);
      GAevent({
        action: GA_EVENT_NAMES.TACTILE_REGION_VIEW,
        params: {
          image_index: activeIndex,
          region_id: region.id,
          region_title: resolved.entry.title,
          language,
          user_id_custom: auth.UserID(),
          ...productGA,
        },
      });
    }
  };

  const handleSelectChip = (region: HotspotRegion) => {
    setInspectOverride(true);
    handleActiveRegionChange(region);
    setFocusTarget((prev) => ({ region, nonce: (prev?.nonce ?? 0) + 1 }));
  };

  const totalImages = images?.length ?? 0;

  const setMode = (inspect: boolean) => {
    if (inspect === isInspectMode) return;
    setInspectOverride(inspect);
    setFocusTarget(null);
  };

  const ARROW =
    "absolute top-1/2 z-40 hidden h-[44px] w-[44px] -translate-y-1/2 cursor-pointer items-center justify-center rounded-full bg-white shadow-[0_3px_10px_rgba(0,0,0,0.1)] active:opacity-60 lg:flex";

  return (
    <>
      {isOpen && (
        <div
          data-pw="product-details-modal"
          role="dialog"
          aria-modal="true"
          aria-label={productGA?.item_name || undefined}
          dir={isRtl ? "rtl" : "ltr"}
          // No `h-screen`: on a phone it is taller than the part you can see,
          // and the sheet's end was under the browser's bar.
          className="fixed inset-0 z-9999999999 flex flex-col overflow-hidden bg-white"
          style={{ color: INK }}
        >
          <div
            className="relative flex shrink-0 items-center justify-between gap-[8px] px-[16px]"
            style={{ paddingTop: "env(safe-area-inset-top)" }}
          >
            <span
              dir="ltr"
              className="min-w-[44px] text-[13px] text-[#707070]"
              style={{ textAlign: isRtl ? "right" : "left" }}
            >
              {totalImages > 1 ? `${activeIndex + 1} / ${totalImages}` : ""}
            </span>

            {hasHotspots && totalImages > 1 && (
              <div className="flex min-w-0 items-center gap-[6px]">
                {[
                  { inspect: true, label: "Touch to inspect" },
                  { inspect: false, label: "Swipe photos" },
                ].map(({ inspect, label }) => (
                  <button
                    key={label}
                    type="button"
                    data-pw={`tactile-mode-${inspect ? "inspect" : "swipe"}`}
                    aria-pressed={isInspectMode === inspect}
                    onClick={() => setMode(inspect)}
                    className={`${CHIP} px-[10px]`}
                    style={chipLine(isInspectMode === inspect)}
                  >
                    {translateFunction(label, language)}
                  </button>
                ))}
              </div>
            )}

            <button
              type="button"
              data-pw="close_stories_icon"
              aria-label={translateFunction("Close", language)}
              onClick={handleClose}
              className="-me-[7px] flex h-[56px] w-[44px] shrink-0 cursor-pointer items-center justify-center active:opacity-60 [-webkit-tap-highlight-color:transparent]"
            >
              <span className="flex h-[30px] w-[30px] items-center justify-center rounded-full bg-[#F4F4F4]">
                <svg
                  width="12"
                  height="12"
                  viewBox="0 0 12 12"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.4"
                  strokeLinecap="round"
                  aria-hidden="true"
                >
                  <path d="M1.5 1.5l9 9M10.5 1.5l-9 9" />
                </svg>
              </span>
            </button>
          </div>

          <div className="relative min-h-0 w-full flex-1">
            {totalImages > 1 && activeIndex > 0 && (
              <button
                type="button"
                aria-label={translateFunction("Previous image", language)}
                onClick={() => goToSlide(activeIndex - 1)}
                className={`${ARROW} start-[16px]`}
              >
                <Chevron back={!isRtl} />
              </button>
            )}

            <div className="embla h-full w-full overflow-hidden" ref={emblaRef1}>
              <div className="embla__container flex h-full">
                {images?.map((img: any, i: number) => {
                  const slideKey =
                    typeof img === "string"
                      ? `${img}-${i}`
                      : `${img?.file_path ?? "slide"}-${i}`;
                  const isSlideActive = i === activeIndex;

                  return (
                    <div className="embla__slide h-full min-w-full" key={slideKey}>
                      <TactileZoomStage
                        imageSrc={getMediaOriginalImageUrl(img)}
                        previewSrc={pagePhotoUrl(img)}
                        alt={productGA?.item_name || ""}
                        language={language}
                        shouldLoad={isSlideActive || visitedSlides.has(i)}
                        isActive={isSlideActive}
                        inspectMode={isSlideActive && isInspectMode}
                        regions={isSlideActive ? regions : []}
                        activeRegionId={
                          isSlideActive ? (activeRegion?.id ?? null) : null
                        }
                        focusTarget={isSlideActive ? focusTarget : null}
                        zoomLevel={zoomLevel}
                        onActiveRegionChange={
                          isSlideActive ? handleActiveRegionChange : undefined
                        }
                        onSlideClick={() => {
                          if (!isInspectMode) {
                            showImage(i);
                          }
                        }}
                      />
                    </div>
                  );
                })}
              </div>
            </div>

            {totalImages > 1 && activeIndex < totalImages - 1 && (
              <button
                type="button"
                aria-label={translateFunction("Next image", language)}
                onClick={() => goToSlide(activeIndex + 1)}
                className={`${ARROW} end-[16px]`}
              >
                <Chevron back={isRtl} />
              </button>
            )}
          </div>

          <div className="flex h-[36px] shrink-0 items-center justify-center">
            {totalImages > 1 &&
              images.map((img: any, i: number) => {
                const dotKey =
                  typeof img === "string"
                    ? `dot-${img}-${i}`
                    : `dot-${img?.file_path ?? i}-${i}`;
                const selected = i === activeIndex;
                return (
                  <button
                    key={dotKey}
                    type="button"
                    data-pw={`slide-dot-${i}`}
                    aria-label={`${i + 1} / ${totalImages}`}
                    aria-current={selected || undefined}
                    onClick={() => goToSlide(i)}
                    className="flex h-[36px] cursor-pointer items-center px-[4px]"
                  >
                    <span
                      className="block h-[6px] rounded-full"
                      style={{
                        width: selected ? 18 : 6,
                        background: selected ? INK : "#D3D3D3",
                        transition:
                          "width 0.3s cubic-bezier(0.32, 0.72, 0, 1), background-color 0.3s",
                      }}
                    />
                  </button>
                );
              })}
          </div>

          {(hasHotspots || keepSheetRoom) && (
            <div
              className="relative z-40 shrink-0"
              // The sheet's height, for a photo that has no sheet of its own.
              style={{ minHeight: "calc(170px + env(safe-area-inset-bottom))" }}
            >
              {hasHotspots && (
                <TactileDescriptorSheet
                  regions={regions}
                  activeRegion={activeRegion}
                  language={language}
                  zoomLevel={zoomLevel}
                  onZoomChange={setZoomLevel}
                  onSelectRegion={handleSelectChip}
                />
              )}
            </div>
          )}
        </div>
      )}
    </>
  );
}

export default ProductDetailsSlider;
