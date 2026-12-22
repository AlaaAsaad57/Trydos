"use client";

import { useEffect, useRef, useState } from "react";
import useEmblaCarousel from "embla-carousel-react";
import CloseIcon from "components/Home/Stories/CloseIcon";
import { useAppStore } from "store";
import { DisableScroll, EnableScroll, whenUserIdReady } from "utils/tinyUtils";
import { getMediaOriginalImageUrl } from "utils/mediaUrl";
import { translateFunction } from "utils/functions";
import { GAevent } from "utils/gtag";
import { GA_EVENT_NAMES } from "utils/GAEvents";
import auth from "services/auth";
import { OPEN_TACTILE_EVENT } from "./ProductTactileBadge";
import { isRtlLanguage, resolveRegionText } from "./tactile/geometry";
import { useProductHotspots } from "./tactile/useProductHotspots";
import TactileZoomStage from "./tactile/TactileZoomStage";
import TactileDescriptorSheet from "./tactile/TactileDescriptorSheet";
import type { HotspotRegion } from "./tactile/types";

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

  const isOpen = imageShow >= 0;
  const isRtl = isRtlLanguage(language);
  const activeImage = isOpen ? images?.[activeIndex] : null;
  const { regions, hasHotspots } = useProductHotspots(activeImage, isOpen);

  // Auto-enable tactile inspect mode when hotspots exist unless the shopper switches to swipe mode.
  const isInspectMode = hasHotspots && (inspectOverride ?? true);
  const inspectModeRef = useRef(isInspectMode);
  inspectModeRef.current = isInspectMode;

  const lastTrackedInspectSlideRef = useRef<number | null>(null);

  const [emblaRef1, emblaApi] = useEmblaCarousel({
    startIndex: 0,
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
    DisableScroll();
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
        const handler: EventListener = () => {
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
        setInspectOverride(null);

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
    setActiveIndex(clamped);
    setVisitedSlides((prev) => {
      if (prev.has(clamped)) return prev;
      const next = new Set(prev);
      next.add(clamped);
      return next;
    });
    setActiveRegion(null);
    setFocusTarget(null);
    setInspectOverride(null);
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

  return (
    <>
      {isOpen && (
        <div
          data-pw="product-details-modal"
          className="fixed inset-0 bg-[#0b0b0e]/95 backdrop-blur-sm flex flex-col justify-between h-screen w-screen top-0 left-0 z-9999999999 overflow-hidden"
        >
          {/* Top toolbar: slide counter, tactile mode toggle, and close icon */}
          <div
            dir={isRtl ? "rtl" : "ltr"}
            className="relative z-50 flex items-center justify-between gap-2 px-4 pt-5 pb-2 pr-[72px]"
          >
            <div className="flex items-center gap-2">
              {totalImages > 1 && (
                <span
                  dir="ltr"
                  className="rounded-full bg-white/12 px-3 py-1 text-[12px] font-medium text-white/90"
                >
                  {`${activeIndex + 1} / ${totalImages}`}
                </span>
              )}

              {hasHotspots && (
                <button
                  type="button"
                  data-pw="tactile-mode-toggle"
                  onClick={() => {
                    setInspectOverride(!isInspectMode);
                    if (isInspectMode) {
                      setFocusTarget(null);
                    }
                  }}
                  className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[12px] font-medium transition-colors cursor-pointer ${
                    isInspectMode
                      ? "bg-white text-[#141417]"
                      : "bg-white/15 text-white hover:bg-white/25"
                  }`}
                >
                  {isInspectMode ? (
                    <>
                      <svg
                        width="14"
                        height="14"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        aria-hidden="true"
                      >
                        <polyline points="15 18 9 12 15 6" />
                        <polyline points="9 18 3 12 9 6" />
                      </svg>
                      <span>{translateFunction("Swipe photos", language)}</span>
                    </>
                  ) : (
                    <>
                      <svg
                        width="14"
                        height="14"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2.2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        aria-hidden="true"
                      >
                        <circle cx="11" cy="11" r="7" />
                        <line x1="21" y1="21" x2="16.65" y2="16.65" />
                      </svg>
                      <span>
                        {translateFunction("Touch to inspect", language)}
                      </span>
                    </>
                  )}
                </button>
              )}
            </div>

            <span className="absolute right-3 top-4 z-50">
              <CloseIcon close={handleClose} />
            </span>
          </div>

          {/* Center Embla stage with lazy-loaded original images and 60fps loupe */}
          <div className="relative flex-1 min-h-0 flex items-center justify-center w-full">
            {totalImages > 1 && activeIndex > 0 && (
              <button
                type="button"
                aria-label={translateFunction("Previous image", language)}
                onClick={() => goToSlide(activeIndex - 1)}
                className={`hidden lg:flex absolute top-1/2 -translate-y-1/2 z-40 h-10 w-10 items-center justify-center rounded-full bg-white/15 text-white hover:bg-white/25 transition-colors cursor-pointer ${
                  isRtl ? "right-4" : "left-4"
                }`}
              >
                <svg
                  width="18"
                  height="18"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  {isRtl ? (
                    <polyline points="9 18 15 12 9 6" />
                  ) : (
                    <polyline points="15 18 9 12 15 6" />
                  )}
                </svg>
              </button>
            )}

            <div
              className="embla w-full h-full overflow-hidden"
              ref={emblaRef1}
            >
              <div
                className={`embla__container h-full flex ${
                  isRtl ? "flex-row-reverse" : "flex-row"
                }`}
              >
                {images?.map((img: any, i: number) => {
                  const slideKey =
                    typeof img === "string"
                      ? `${img}-${i}`
                      : `${img?.file_path ?? "slide"}-${i}`;
                  const originalUrl = getMediaOriginalImageUrl(img);
                  const isSlideActive = i === activeIndex;
                  const shouldLoadSlide =
                    isSlideActive || visitedSlides.has(i);

                  return (
                    <div
                      className="embla__slide flex justify-center items-center min-w-full h-full"
                      key={slideKey}
                    >
                      <TactileZoomStage
                        imageSrc={originalUrl}
                        alt={productGA?.item_name || ""}
                        language={language}
                        shouldLoad={shouldLoadSlide}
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
                className={`hidden lg:flex absolute top-1/2 -translate-y-1/2 z-40 h-10 w-10 items-center justify-center rounded-full bg-white/15 text-white hover:bg-white/25 transition-colors cursor-pointer ${
                  isRtl ? "left-4" : "right-4"
                }`}
              >
                <svg
                  width="18"
                  height="18"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  {isRtl ? (
                    <polyline points="15 18 9 12 15 6" />
                  ) : (
                    <polyline points="9 18 15 12 9 6" />
                  )}
                </svg>
              </button>
            )}
          </div>

          {/* Bottom area: 4-language tactile descriptor sheet + zero-bandwidth slide dots */}
          <div className="relative z-40 w-full px-3 pb-4 pt-1 flex flex-col gap-2">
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

            {totalImages > 1 && (
              <div
                dir={isRtl ? "rtl" : "ltr"}
                className="flex items-center justify-center gap-1.5 py-1"
              >
                {images.map((img: any, i: number) => {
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
                      onClick={() => goToSlide(i)}
                      className={`h-2 rounded-full transition-all cursor-pointer ${
                        selected
                          ? "w-6 bg-white"
                          : "w-2 bg-white/35 hover:bg-white/60"
                      }`}
                    />
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
}

export default ProductDetailsSlider;
