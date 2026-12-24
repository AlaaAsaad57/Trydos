"use client";

import React, { Suspense, useEffect, useState } from "react";
import dynamic from "next/dynamic";
import { createPortal } from "react-dom";
import { MotionConfig } from "framer-motion";
import { useRouter } from "next/navigation";
import { useAppStore } from "store";
import auth from "services/auth";
import { showErrorNotification } from "store/notifications/reducer";
import { Skeleton } from "components/Server/Skeleton";
import { OPEN_TACTILE_EVENT } from "components/products/ProductTactileBadge";
import { useHasHotspots } from "components/products/useHasHotspots";
import ActiveColorDetailsSlider from "components/products/ActiveColorDetailsSlider";
import ExtendedAreaInfo from "components/products/ExtendedAreaInfo";
import ShareButton from "components/products/ShareButton";
import { useIsModalRoute } from "components/ModalRoute/ModalRouteContext";
import { openPage, slidePage } from "components/ModalRoute/pageSlide";
import { useCommentLike } from "components/Server/product/useCommentLike";
import { fetchBuyersComments } from "components/Server/product/ProductBuyersComment/ProductBuyersCommentList";
import { fetchFaqComments } from "components/Server/product/ProductFAQSection/FaqQuestionsList";
import { useAskQuestion } from "components/Server/product/ProductFAQSection/useAskQuestion";
import { useProductLike } from "components/Server/product/ProductFooter.tsx/useProductLike";
import { OverlayForClose } from "components/Server/product/ProductFooter.tsx/OverlayForCLose";
import { useLiveColor, useLiveParam } from "hooks/useLiveColor";
import { formatCount } from "utils/formatCount";
import { GA_EVENT_NAMES, GA_GLOBAL_SCREEN } from "utils/GAEvents";
import { GAevent } from "utils/gtag";
import { translateFunction } from "utils/functions";
import { isValidPhone } from "utils/phone";
import {
  DisableScroll,
  EnableScroll,
  FlagIcon,
  formatTime,
  getVideoUrl,
  whenUserIdReady,
} from "utils/tinyUtils";
import type { DemoDictionary, DemoKey } from "../../DemoApp/demoKeys";
import Toast, { useToast } from "../chat/Toast";
import { colorNotesOf, sizesOf, variantOf } from "../buyData";
import { C, PAGE_MAX, lineBox } from "../demo1Layout";
import type { ListingCurrency } from "../listingData";
import { sentenceStyle, titleStyle } from "../demoCase";
import { toQuestionCard, toReviewCard, type CardWords } from "../productCards";
import type { ProductView, QuestionCardData, ReviewCardData } from "../productData";
import { usePageDir } from "../rtl";
import { NavCtx, type DemoNav } from "../screenNav";
import { appHrefFor } from "../appScreenPaths";
import { appBarShrink } from "../appBarShrink";
import { useCardActions } from "../useCardActions";
import { useCardPages } from "../useCardPages";
import { Chip, LikesView, ProductPage, Rich, type CardLikesProps } from "./ProductPage";
import { PHOTO } from "./ListingParts";
import type { RelatedFirst } from "./ProductRows";
import AppProductBuy from "./AppProductBuy";
import { loadingStages } from "utils/lateBlur";

/** The space a row keeps while its cards are on their way. */
function RowSkeleton({ card, count }: { card: { w: number; h: number; radius: number; gap: number }; count: number }) {
  return (
    <div aria-busy="true" className="flex shrink-0 overflow-hidden" style={{ marginTop: 50, gap: card.gap, paddingInline: 14 }}>
      {Array.from({ length: count }, (_, i) => (
        <span key={i} className="block shrink-0">
          <Skeleton width={card.w} height={card.h} borderRadius={card.radius} />
        </span>
      ))}
    </div>
  );
}
const storiesSkeleton = <RowSkeleton card={{ w: 121, h: 170, radius: 20, gap: 10 }} count={4} />;
const relatedSkeleton = <RowSkeleton card={{ w: PHOTO.w, h: PHOTO.h, radius: 0, gap: 2 }} count={3} />;

// Under the page, and their data comes later: their own chunk.
const StoriesRow = dynamic(() => import("./ProductRows").then((m) => m.StoriesRow), { loading: () => storiesSkeleton });
const RelatedRow = dynamic(() => import("./ProductRows").then((m) => m.RelatedRow), { loading: () => relatedSkeleton });
// Sheets: mounted at their first open. Each draws its own skeleton.
const CardsSheet = dynamic(() => import("./ProductSheets").then((m) => m.CardsSheet), { ssr: false });
const RatingSheet = dynamic(() => import("./ProductSheets").then((m) => m.RatingSheet), { ssr: false });
const DeliverySheet = dynamic(() => import("./ProductSheets").then((m) => m.DeliverySheet), { ssr: false });
const CardMenu = dynamic(() => import("./ProductSheets").then((m) => m.CardMenu), { ssr: false });
const MoreSheet = dynamic(() => import("./ProductSheets").then((m) => m.MoreSheet), { ssr: false });

/**
 * "Touch to inspect", on a photo that has places to touch (no board): the
 * page's own chip, at the photo's bottom. It opens the zoom on those places.
 */
function TouchMark({ photo, index, t }: { photo: string; index: number; t: (key: DemoKey) => string }) {
  const { has, mark } = useHasHotspots(photo);
  return (
    <>
      <span ref={mark} aria-hidden="true" className="absolute bottom-0 block pointer-events-none" style={{ insetInlineStart: 0, width: 1, height: 1 }} />
      {has && (
        <button
          type="button"
          // The old badge's name: the zoom's own tap on the photo looks for it.
          data-pw="product-tactile-badge"
          onClick={(e) => {
            e.stopPropagation();
            window.dispatchEvent(new CustomEvent(OPEN_TACTILE_EVENT, { detail: { index } }));
          }}
          className="absolute flex items-center font-normal whitespace-nowrap cursor-pointer active:opacity-60 [-webkit-tap-highlight-color:transparent]"
          style={{ insetInlineStart: 8, bottom: 8, height: 22, paddingInline: 8, borderRadius: 6, background: "#FCFCFC", color: C.purple, fontSize: 11, lineHeight: `${lineBox(11)}px` }}
        >
          {t("Touch to inspect")}
        </button>
      )}
    </>
  );
}

/** The event fields of the product, as the old page sent them. */
type ProductGA = Record<string, unknown>;

/**
 * True for a shopper with a real phone number. A guest also has a user id, but
 * no comments token, so a like or a question from a guest ends in a 401: ask
 * for the sign-in first. The same rule as `useProfileData`.
 */
function signedInOrAsk() {
  if (isValidPhone(auth.User()?.phone)) return true;
  useAppStore.getState().setLoginOpen(true);
  showErrorNotification(translateFunction("Please Login First"));
  return false;
}

/** The heart of a real card: the live like of the comments backend. */
function RealLikes({ top, like, t }: CardLikesProps) {
  const language = useAppStore((s) => s.language) ?? "en";
  const [burst, setBurst] = useState(0);
  const live = useCommentLike({
    comment_id: like.commentId,
    target_type: like.targetType,
    productId: like.productId,
    is_liked: like.liked,
    total_likes: like.likes,
    language,
  });
  return (
    <LikesView
      top={top}
      liked={live.isLiked}
      burst={burst}
      count={live.likes > 0 ? formatCount(live.likes, language) : null}
      mark={{ commentId: like.commentId, targetType: like.targetType, likes: live.likes }}
      onToggle={() => {
        if (!signedInOrAsk()) return;
        if (!live.isLiked) setBurst((n) => n + 1);
        live.react();
      }}
      t={t}
    />
  );
}

/** The product's videos, full size, over the page. A swipe goes to the next one. */
function VideoOverlay({
  videos,
  onClose,
  label,
}: {
  videos: readonly string[];
  onClose: () => void;
  label: string;
}) {
  useEffect(() => {
    DisableScroll();
    return () => EnableScroll();
  }, []);
  return createPortal(
    <div
      data-pw="product-video-overlay"
      role="dialog"
      aria-label={label}
      onClick={onClose}
      className="fixed inset-0 flex items-center bg-black/80 z-99999999999999"
    >
      <div
        className="flex w-full overflow-x-auto [scroll-snap-type:x_mandatory] [scrollbar-width:none]"
        style={{ height: "65vh" }}
      >
        {videos.map((video, i) => (
          <div key={video} className="flex items-center justify-center shrink-0 w-full h-full [scroll-snap-align:center]">
            <video
              src={getVideoUrl(video, { width: 700, height: 900 })}
              {...loadingStages(getVideoUrl(video, { width: 700, height: 900 }), "large")}
              autoPlay={i === 0}
              controls
              loop
              playsInline
              onClick={(e) => e.stopPropagation()}
              className="max-w-full h-full object-contain rounded-[15px]"
            />
          </div>
        ))}
      </div>
    </div>,
    document.body,
  );
}

/**
 * The real product page (Stage 7c, A-31, A-33): the design (`ProductPage`,
 * XD `Home Page – 49`) with the live product.
 *
 *  - the colour lives in the address (`?color=`), as before. A tap writes it
 *    with no read from the server: every colour's photos are on the page;
 *  - the heart is the live like (S7c-2);
 *  - both bells open the product's alerts, and the more mark opens the new
 *    more sheet (share, alerts, checklist, compare);
 *  - a tap on a photo opens the old zoom overlay. That part also sends
 *    `view_item` and `view_time_product`;
 *  - the blue button is the ask field (S7c-7);
 *  - the review and question rows read their next page near their end
 *    (S7c-10).
 *
 * The buy bar and its size sheet are the new design (Stage 7d, AppProductBuy),
 * in the tab bar's place. Its comment mark shows the review count and goes to
 * the reviews (S7d-9); its share mark opens the old share sheet, as the old
 * footer did. English is in Apple's capital rules (D-4); other languages use
 * the server's dictionary.
 */
export default function AppProduct({
  lang,
  view,
  reviewsOffset,
  questionsOffset,
  info,
  origin,
  days,
  dictionary,
  videos,
  analytics,
  light,
  imagesByColor,
  social,
  buy,
  related,
  stories,
  currency,
  cardFilters,
  serverColor,
  serverSize,
  ownerId,
  ownerType,
}: {
  /** The first products like this one, on their way. */
  related: Promise<RelatedFirst | null>;
  /** The first stories with this product, on their way. */
  stories: Promise<{ data: any[]; has_more?: boolean } | null>;
  currency: ListingCurrency;
  /** The words the search found in the reviews and the questions, to filter by. */
  cardFilters: { reviews: string[]; questions: string[] };
  lang: string;
  view: ProductView;
  /** Where the server's first pages ended. */
  reviewsOffset: unknown;
  questionsOffset: unknown;
  info: { label: string; values: string[] }[];
  origin: { iso: string; text: string } | null;
  /** The values of the delivery lines. */
  days: { day: string; date: string; days: number; country: string };
  dictionary: DemoDictionary;
  videos: readonly string[];
  analytics: ProductGA;
  /** The old "more" sheet's product. */
  light: Record<string, any>;
  /** The zoom overlay's photos, in the same order as the gallery's. */
  imagesByColor: { keys: string[]; images: any[] }[];
  social: { likes: number; liked: boolean; reviews: number; shares: number };
  /** The old add sheet's `ProductData`: the product with its prices and stock. */
  buy: Record<string, any>;
  serverColor?: string;
  serverSize?: string;
  ownerId: unknown;
  ownerType: unknown;
}) {
  const router = useRouter();
  const pageDir = usePageDir();
  const isModal = useIsModalRoute();
  const [, language] = lang.split("-");
  const english = language === "en";
  const t = (key: DemoKey) =>
    english ? titleStyle(key) : (dictionary[key] ?? key);
  const body = (key: DemoKey) =>
    english ? sentenceStyle(key) : (dictionary[key] ?? key);
  const [toast, showToast] = useToast();

  // The colour on show follows the address, also on the browser's back button.
  const liveColor = useLiveColor(serverColor);
  const liveSize = useLiveParam("size", serverSize);
  const found = view.colors.findIndex((c) => c.keys.includes(liveColor ?? ""));
  const picked = found < 0 ? 0 : found;

  const onPick = (index: number) => {
    const color = view.colors[index];
    if (!color || index === picked) return;
    GAevent({
      action: GA_EVENT_NAMES.CHANGE_COLOR,
      params: {
        user_id_custom: auth.UserID(),
        item_id: analytics.item_id,
        item_name: analytics.item_name,
        brand: analytics.brand,
        brand_id: analytics.brand_id,
        category: analytics.category,
        category_id: analytics.category_id,
        price: analytics.price,
        selected_color: color.key,
        selected_size: liveSize,
      },
    });
    const address = new URL(window.location.href);
    address.searchParams.set("color", color.key ?? "");
    // Next keeps `useSearchParams` in step with this call, so the page changes
    // with no read from the server.
    window.history.replaceState(null, "", address);
  };

  /** The size on the page, in its address and in the buy sheet: one size. */
  const sizes = sizesOf(buy);
  const size = sizes.find((code) => code === liveSize?.replace(/_/g, "-")) ?? null;
  const pickSize = (code: string) => {
    if (code === size) return;
    const address = new URL(window.location.href);
    address.searchParams.set("size", code);
    window.history.replaceState(null, "", address);
  };
  const colorKeys = view.colors[picked]?.keys ?? [];
  const soldOut = (code: string) =>
    buy.is_active === false ||
    Boolean(buy.is_country_restricted) ||
    (buy.packed_after_ordering !== 1 &&
      buy.variation?.length > 0 &&
      !(Number(variantOf(buy, colorKeys, code)?.qty) > 0));

  // `view_image` and the screen's view, as the old photo slider sent them: once
  // for each colour on show.
  useEffect(() => {
    const { interaction_type, likes_count, boutique_id, ...product } = analytics;
    return whenUserIdReady(
      (userId: unknown) => {
        const store = useAppStore.getState();
        GAevent({
          action: GA_EVENT_NAMES.VIEW_IMAGE,
          params: {
            user_id_custom:
              userId ?? auth.UserID() ?? store.userProfile?.id ?? store.user?.id,
            ...product,
          },
        });
        GAevent({
          action: GA_EVENT_NAMES.SCREEN_VIEW,
          params: {
            screen_name: GA_GLOBAL_SCREEN.PRODUCT_SCREEN,
            screen_path: window.location.pathname,
          },
        });
      },
      () => auth.UserID(),
    );
  }, [analytics.item_id, picked]);

  const onBack = () => {
    if (isModal) {
      router.back();
      return;
    }
    const store = useAppStore.getState();
    const last = store.lastPathname;
    const listing = ["boutiques", "filters", "featured", "flashdeals"].some(
      (word) => last?.includes(word),
    );
    const href = last || `/${lang}`;
    slidePage(href, () => {
      store.setIsNavigating(listing ? { is_boutique: true } : { is_full_home: true });
      router.push(href);
    });
  };

  // The product page is not a screen of the mount, so the buy bar gets its
  // nav here. Its bag tap opens the bag page, with the page slide.
  const buyNav: DemoNav = {
    shown: null,
    navigate: (to) => {
      const href = appHrefFor(lang, to);
      openPage(href, () => router.push(href));
    },
    back: onBack,
    locale: lang,
    t: (key: DemoKey) => dictionary[key] ?? key,
    barShrink: appBarShrink,
  };

  const [burst, setBurst] = useState(0);
  const like = useProductLike({
    total_likes: social.likes,
    isLiked: social.liked,
    productId: view.id,
    name: light.name,
    category: light.category?.name,
    brand: light.brand?.name,
    price: light.offer_price,
    brand_id: light.brand?.id,
    category_id: light.category?.id,
  });
  /** The heart by the name and the buy bar's heart: one like. */
  const heart = {
    liked: like.liked,
    burst,
    toggle: () => {
      if (!signedInOrAsk()) return;
      if (!like.liked) setBurst((n) => n + 1);
      like.toggle();
    },
  };

  const cardWords: CardWords = {
    date: formatTime,
    goodQuality: t("Good Quality"),
    trueSize: t("True Size"),
    dear: t("Dear"),
  };
  const reviews = useCardPages({
    first: view.reviews,
    offset: reviewsOffset,
    read: (offset) =>
      fetchBuyersComments({ productId: view.id, offset, language }),
    toCard: (comment) => toReviewCard(comment, cardWords),
    scenario: "Error In reading more reviews in AppProduct",
  });
  const questions = useCardPages({
    first: view.questions,
    offset: questionsOffset,
    read: (offset) => fetchFaqComments({ productId: view.id, offset, language }),
    toCard: (comment) => toQuestionCard(comment, cardWords),
    scenario: "Error In reading more questions in AppProduct",
  });

  // The questions this shopper asked now. Search shows them seconds later, so
  // they are kept here as the old list kept them.
  const [asked, setAsked] = useState<QuestionCardData[]>([]);
  const question = useAskQuestion({
    language,
    color: liveColor,
    size: liveSize,
    owner_id: ownerId,
    owner_type: ownerType,
    productId: view.id,
    onAdded: (comment) =>
      setAsked((list) => [toQuestionCard(comment, cardWords), ...list]),
  });

  const cardActions = useCardActions(language);
  /** The new sheet over the page. `seen` keeps it mounted while it slides out. */
  const [panel, setPanel] = useState<"reviews" | "questions" | "rating" | "delivery" | "more" | "alerts" | null>(null);
  const [seen, setSeen] = useState<ReadonlySet<string>>(new Set());
  const show = (next: NonNullable<typeof panel>) => {
    setSeen((now) => new Set(now).add(next));
    setPanel(next);
  };
  const [menuCard, setMenuCard] = useState<ReviewCardData | QuestionCardData | null>(null);
  const openMenu = (card: ReviewCardData | QuestionCardData) => {
    setSeen((now) => new Set(now).add("menu"));
    setMenuCard(card);
  };
  const bagCount = useAppStore((s) => s.localCart?.length ?? 0);

  /** The old share sheet, over the page (the buy bar's share mark and the more sheet's row). */
  const [sheet, setSheet] = useState<"shares" | null>(null);
  const sharingTo = useAppStore((s) => s.selectedContactsForShare) as unknown[] | undefined;
  const [videoOpen, setVideoOpen] = useState(false);
  // The sheet and the video hang on <body>, which the server does not draw.
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  // The small card plays the product's videos one after another.
  const [clip, setClip] = useState(0);
  const clipUrl = videos[clip] ? getVideoUrl(videos[clip], { width: 700, height: 900, end: 10 }) : null;
  const video = clipUrl ? (
    <video
      key={clip}
      src={clipUrl}
      {...loadingStages(clipUrl, "large")}
      autoPlay
      loop={videos.length === 1}
      onEnded={() => setClip((now) => (now + 1) % videos.length)}
      muted
      playsInline
      className="block w-full h-full object-cover"
    />
  ) : undefined;

  return (
    <MotionConfig reducedMotion="user">
      <div
        data-pw="app-product"
        dir={pageDir}
        className="relative w-full mx-auto font-quicksand"
        style={{ maxWidth: PAGE_MAX, overflowX: "clip" }}
      >
        <ProductPage
          t={t}
          body={body}
          view={{
            ...view,
            reviews: cardActions.reviews(reviews.cards),
            questions: cardActions.questions([
              ...asked,
              ...questions.cards.filter(
                (card) => !asked.some((mine) => mine.id === card.id),
              ),
            ]),
          }}
          bag={{ count: bagCount, open: () => buyNav.navigate("cart") }}
          photoMark={(index) => {
            const photo = view.colors[picked]?.photos[index];
            return photo && <TouchMark key={photo.src} photo={photo.src} index={index} t={t} />;
          }}
          colorNotes={colorNotesOf(buy, view.colors, picked, size)}
          sizes={{
            list: sizes.map((code) => ({ code, on: code === size, sold: soldOut(code) })),
            onPick: pickSize,
          }}
          onRating={view.ratings?.length ? () => show("rating") : undefined}
          onDelivery={() => show("delivery")}
          reviewTaps={{ all: () => show("reviews"), menu: openMenu }}
          questionTaps={{ all: () => show("questions"), menu: openMenu }}
          stories={
            <Suspense fallback={storiesSkeleton}>
              <StoriesRow
                first={stories}
                productId={view.id}
                head={
                  <div className="flex items-start" style={{ marginTop: 20, paddingInlineStart: 14 }}>
                    <Chip icon="productStory" bg={C.ink} ink="#FCFCFC" minW={84}>
                      {t("Product Story")}
                    </Chip>
                  </div>
                }
              />
            </Suspense>
          }
          related={
            <Suspense fallback={relatedSkeleton}>
              <RelatedRow
                first={related}
                productId={view.id}
                lang={lang}
                currency={currency}
                t={t}
                head={
                  <div className="flex items-start" style={{ marginTop: 24, paddingInlineStart: 14 }}>
                    <Chip icon="productPeopleDark" bg="#F4F4F4" ink={C.ink} minW={120}>
                      {t("You May Also Like")}
                    </Chip>
                  </div>
                }
              />
            </Suspense>
          }
          reviewsMore={reviews.more}
          questionsMore={questions.more}
          picked={picked}
          onPick={onPick}
          onBack={onBack}
          backHref={isModal ? undefined : `/${lang}`}
          onBell={() => show("alerts")}
          onMore={() => show("more")}
          heart={heart}
          lines={{
            delivery: {
              text: t("{day} <m>{date} </m>| <m>{days}</m> work days in your hands in <m>{country}</m>"),
              values: days,
            },
            inHands: {
              text: t("<m>just {days} days</m> In your hands"),
              values: { days: days.days },
            },
            arrives: {
              text: t("<b>{date}</b> in {country}"),
              values: { date: days.date, country: days.country },
            },
            returnText: {
              text: body(
                "Within <m>{days} days</m> after receiving the product, you can return it without conditions or reasons with complete ease and \n<a>get the amount back </a>to your wallet",
              ),
              values: { days: view.returnDays },
            },
          }}
          info={info.map((row, i) => (
            <span key={i}>
              {row.label}
              <span className="font-medium"> | </span>
              {row.values.map((value, n) => (
                <React.Fragment key={n}>
                  {n > 0 && <span className="font-bold"> . </span>}
                  <span className="font-medium">{value}</span>
                </React.Fragment>
              ))}
            </span>
          ))}
          origin={
            origin
              ? { mark: <FlagIcon iso={origin.iso} isFromProductPage />, text: origin.text }
              : null
          }
          video={video}
          onVideo={() => setVideoOpen(true)}
          Likes={RealLikes}
          ask={{
            placeholder: body("Ask Seller Your Question About This Product …"),
            sending: question.loading,
            canAsk: signedInOrAsk,
            send: question.send,
          }}
          onReviewsSeen={() =>
            GAevent({
              action: GA_EVENT_NAMES.VIEW_COMMENTS,
              params: {
                user_id_custom: auth.UserID(),
                item_id: analytics.item_id,
                item_name: analytics.item_name,
                brand_id: analytics.brand_id,
                category: analytics.category,
                category_id: analytics.category_id,
                brand: analytics.brand,
                price: analytics.price,
              },
            })
          }
        />
        <Toast text={toast} bottom={110} fixed />
      </div>
      <NavCtx.Provider value={buyNav}>
      <AppProductBuy
        lang={lang}
        slug={String(light.slug ?? "")}
        product={buy}
        view={view}
        picked={picked}
        onPick={onPick}
        heart={{ ...heart, likes: like.totalLikes }}
        counts={{ comments: social.reviews, shares: social.shares }}
        // The bar's layer is above a sheet's, so it steps away for the page's own sheets too.
        away={
          sheet !== null ||
          panel === "reviews" ||
          panel === "questions" ||
          panel === "rating" ||
          panel === "delivery"
        }
        onComments={() =>
          document
            .querySelector('[data-pw="demo-product-reviews-section"]')
            ?.scrollIntoView({ behavior: "smooth", block: "start" })
        }
        onShare={() => setSheet("shares")}
        onSoon={() => showToast(t("Soon available"))}
        size={size}
        onSize={pickSize}
        t={t}
      />
      </NavCtx.Provider>
      {seen.has("reviews") && (
        <CardsSheet
          open={panel === "reviews"}
          onClose={() => setPanel(null)}
          kind="reviews"
          filters={cardFilters.reviews}
          read={(filter, offset) =>
            fetchBuyersComments({ productId: view.id, offset, filter: filter as any, language })
          }
          toCard={(comment) => toReviewCard(comment, cardWords)}
          shown={(cards) => cardActions.reviews(cards as ReviewCardData[])}
          Likes={RealLikes}
          onMenu={openMenu}
          t={t}
        />
      )}
      {seen.has("questions") && (
        <CardsSheet
          open={panel === "questions"}
          onClose={() => setPanel(null)}
          kind="questions"
          filters={cardFilters.questions}
          read={(filter, offset) =>
            fetchFaqComments({ productId: view.id, offset, filter: filter as any, language })
          }
          toCard={(comment) => toQuestionCard(comment, cardWords)}
          shown={(cards) => cardActions.questions(cards as QuestionCardData[])}
          first={asked}
          Likes={RealLikes}
          onMenu={openMenu}
          t={t}
        />
      )}
      {seen.has("rating") && (
        <RatingSheet open={panel === "rating"} onClose={() => setPanel(null)} view={view} t={t} />
      )}
      {seen.has("delivery") && (
        <DeliverySheet
          open={panel === "delivery"}
          onClose={() => setPanel(null)}
          productId={view.id}
          days={days.days}
          line={{
            text: t("{day} <m>{date} </m>| <m>{days}</m> work days in your hands in <m>{country}</m>"),
            values: days,
          }}
          t={t}
          body={body}
        />
      )}
      {(seen.has("more") || seen.has("alerts")) && (
        <MoreSheet
          open={panel === "more" || panel === "alerts" ? panel : null}
          onClose={() => setPanel(null)}
          product={light}
          lang={lang}
          onShare={() => {
            setPanel(null);
            setSheet("shares");
          }}
          t={t}
        />
      )}
      {seen.has("menu") && (
        <CardMenu card={menuCard} onClose={() => setMenuCard(null)} actions={cardActions} t={t} />
      )}
      {/* The zoom overlay. After the page: it finds the gallery's photos when it mounts. */}
      <ActiveColorDetailsSlider
        serverColor={serverColor}
        productGA={analytics}
        language={language}
        imagesByColor={imagesByColor}
      />
      {mounted &&
        createPortal(
          <div
            className="product-details-footer alternate-product-details-footer z-999999999"
            dir={pageDir}
            style={sheet ? { minHeight: 0 } : { display: "none" }}
          >
            {sheet && (
              <OverlayForClose
                close={() => {
                  useAppStore.getState().setSelectedContactsForShare([]);
                  setSheet(null);
                }}
              />
            )}
            <ExtendedAreaInfo
              product_data={{ ...light, total_shares: social.shares }}
              active={sheet !== null}
              option="shares"
            />
            {/* The old footer's send button, once a contact is picked in the share sheet. */}
            {sheet === "shares" && (sharingTo?.length ?? 0) > 0 && (
              <div className="product-options-container" style={{ zIndex: "999999999" }}>
                <ShareButton
                  Image={light.image}
                  brand={light.brand}
                  category={light.category}
                  close={() => setSheet(null)}
                  details={light.details}
                  id={light.id}
                  name={light.name}
                  price={light.offer_price}
                  slug={light.slug}
                  boutique_id={light.boutique_id}
                />
              </div>
            )}
          </div>,
          document.body,
        )}
      {mounted && videoOpen && (
        <VideoOverlay videos={videos} onClose={() => setVideoOpen(false)} label={t("Video")} />
      )}
    </MotionConfig>
  );
}
