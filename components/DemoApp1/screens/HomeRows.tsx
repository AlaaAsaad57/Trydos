"use client";

import React, { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { openPage } from "components/ModalRoute/pageSlide";
import { GetNextRecommendations } from "serverRequests/recommendations";
import auth from "services/auth";
import { useAppStore } from "store";
import { GA_EVENT_NAMES } from "utils/GAEvents";
import { GAevent } from "utils/gtag";
import { LogError } from "utils/functions";
import { loadingStages } from "utils/lateBlur";
import XdIcon from "../../DemoApp/XdIcon";
import type { DemoDictionary, DemoKey } from "../../DemoApp/demoKeys";
import PageEdge from "../chat/PageEdge";
import { C, lineBox } from "../demo1Layout";
import { titleStyle } from "../demoCase";
import type { StoreOffer } from "../homeData";
import { toStoreCard, type ListingCurrency, type StoreCard } from "../listingData";
import { useMouseDrag } from "../useMouseDrag";
import { Stroke } from "../ui";
import { BlockHead } from "./HomeSections";
import { CardSkeleton, CardStrip } from "./ProductRows";

/**
 * The Home rows that no XD board holds: flash deals, featured, the stores'
 * photos and the recommended products. They lie under the file's own blocks,
 * with the file's block head (tab, icon, pill and line) and the store page's
 * product card, so the top of Home stays as the file draws it.
 */

const TONE = {
  flash: { color: "#FF6201", icon: "listFlash", pill: 80 },
  featured: { color: C.purple, icon: "qualityAssurance", pill: 80 },
  offers: { color: C.ink, icon: "filmRoll", pill: 80 },
  recommended: { color: C.blue, icon: "highQuality", pill: 80 },
} as const;

type Words = { lang: string; dictionary: DemoDictionary };

const useWords = ({ lang, dictionary }: Words) => {
  const english = lang.endsWith("-en");
  return (key: DemoKey) => (english ? titleStyle(key) : (dictionary[key] ?? key));
};

/** Opens a page of the app from a link, with the page slide. A click with a modifier is left to the browser. */
function useOpen() {
  const router = useRouter();
  return (href: string, data: Record<string, unknown>) => (e: React.MouseEvent) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    openPage(href, () => {
      useAppStore.getState().setIsNavigating(data);
      router.push(href);
    });
  };
}

/** Flash deals or featured: the first products, and a link to all of them. */
export function HomeProductRow({
  kind,
  cards,
  ...words
}: Words & { kind: "flash" | "featured"; cards: StoreCard[] }) {
  const t = useWords(words);
  const open = useOpen();
  const href = `/${words.lang}/${kind === "flash" ? "flashDeals" : "featured"}`;
  return (
    <section data-pw={`demo-home-${kind}`} className="flex flex-col shrink-0">
      <BlockHead
        mt={24}
        tone={TONE[kind]}
        title={t(kind === "flash" ? "Flash Deals" : "Featured Products")}
        line={
          <a
            href={href}
            data-pw={`demo-home-${kind}-all`}
            onClick={open(href, { is_boutique: true })}
            className="font-medium no-underline active:opacity-60"
            style={{ color: C.blue }}
          >
            {t("See all")}
          </a>
        }
      />
      <CardStrip cards={cards} lang={words.lang} t={t} />
    </section>
  );
}

/**
 * The shopper's recommended products. They are read in the browser, when the
 * row comes near the screen: Home's own HTML is one shared copy for everybody.
 */
export function RecommendedRow({ currency, ...words }: Words & { currency: ListingCurrency }) {
  const t = useWords(words);
  const [country, language] = words.lang.split("-");
  const [cards, setCards] = useState<StoreCard[]>([]);
  const [done, setDone] = useState(false);
  const page = useRef<{ busy: boolean; offset: unknown }>({ busy: false, offset: null });
  const list = useRef<HTMLDivElement>(null);
  const load = async () => {
    if (page.current.busy || done) return;
    page.current.busy = true;
    try {
      const answer = await GetNextRecommendations({
        country,
        language,
        limit: 7,
        offset: page.current.offset ? JSON.stringify(page.current.offset) : null,
      });
      const now = new Date();
      const fresh = (answer?.items ?? [])
        .map((product: any) => toStoreCard(product, words.lang, currency, now))
        .filter((card: StoreCard) => !cards.some((old) => old.id === card.id));
      page.current.offset = answer?.offset;
      setCards((old) => [...old, ...fresh]);
      if (fresh.length === 0 || !answer?.offset) setDone(true);
    } catch (error) {
      LogError({ error, scenario: "Error In reading the recommended products in RecommendedRow" });
      setDone(true);
    } finally {
      page.current.busy = false;
    }
  };
  if (done && cards.length === 0) return null;
  return (
    <section data-pw="recommended-products" className="flex flex-col shrink-0">
      <BlockHead mt={24} tone={TONE.recommended} title={t("Recommended Products")} line={null} />
      {/* The first page waits for the page's scroll, the next ones for the row's own. */}
      {cards.length === 0 && <PageEdge onReach={() => void load()} count={0} testId="demo-home-recommended-first" />}
      <CardStrip
        cards={cards}
        lang={words.lang}
        list={list}
        t={t}
        onOpened={(card) =>
          GAevent({
            action: GA_EVENT_NAMES.RECOMENDED,
            params: { user_id_custom: auth.UserID(), select_item_recommended: card.id },
          })
        }
        tail={
          !done && (
            <span className="flex shrink-0" style={{ gap: 2 }}>
              {cards.length > 0 && (
                <PageEdge onReach={() => void load()} count={cards.length} root={list} testId="demo-home-recommended-more" />
              )}
              <CardSkeleton />
              {cards.length === 0 && <CardSkeleton />}
            </span>
          )
        }
      />
    </section>
  );
}

/** The stores' own photos, words and products: one white card for each store. */
export function StoreOffers({ offers, ...words }: Words & { offers: StoreOffer[] }) {
  const t = useWords(words);
  return (
    <section data-pw="demo-home-offers" className="flex flex-col shrink-0">
      <BlockHead mt={24} tone={TONE.offers} title={t("Store Collections")} line={null} />
      <div className="flex flex-col" style={{ marginTop: 8, gap: 10 }}>
        {offers.map((offer) => (
          <OfferCard key={offer.slug} offer={offer} />
        ))}
      </div>
    </section>
  );
}

function OfferCard({ offer }: { offer: StoreOffer }) {
  const open = useOpen();
  const photos = useMouseDrag<HTMLDivElement>();
  const tiles = useMouseDrag<HTMLDivElement>();
  const row = "flex w-full overflow-x-auto overflow-y-hidden [scrollbar-width:none] [&::-webkit-scrollbar]:hidden";
  const toStore = open(offer.href, { is_boutique: true });
  return (
    <article data-pw={`boutique-${offer.slug}`} className="relative flex flex-col bg-white" style={{ gap: 2, paddingBottom: 2 }}>
      <div {...photos} className={`${row} [scroll-snap-type:x_mandatory]`} style={{ gap: 2, overscrollBehaviorX: "contain" }}>
        {offer.photos.map((src) => (
          <a
            key={src}
            href={offer.href}
            data-pw="boutique-banner"
            onClick={toStore}
            draggable={false}
            className="relative block shrink-0 w-full [scroll-snap-align:start]"
            style={{ aspectRatio: "1280 / 750" }}
          >
            <img src={src} {...loadingStages(src, "large")} alt={offer.name} loading="lazy" decoding="async" draggable={false} className="block w-full h-full object-cover select-none" />
          </a>
        ))}
      </div>
      <a href={offer.href} onClick={toStore} data-pw="boutique_link" className="flex items-center no-underline active:opacity-60" style={{ minHeight: 44, gap: 10, padding: "8px 14px", color: C.ink }}>
        {offer.logo && <img src={offer.logo} {...loadingStages(offer.logo, "small")} alt="" loading="lazy" className="block shrink-0 object-contain" style={{ height: 20, width: "auto", maxWidth: 90 }} />}
        <span className="flex flex-col min-w-0" style={{ fontSize: 11, lineHeight: `${lineBox(11)}px` }}>
          <bdi className="font-medium">{offer.name}</bdi>
          {offer.description && (
            <bdi className="font-normal line-clamp-2" style={{ marginTop: 3, color: C.grey }}>
              {offer.description}
            </bdi>
          )}
        </span>
      </a>
      {offer.tiles.length > 0 && (
        <div {...tiles} className={row} style={{ gap: 2, overscrollBehaviorX: "contain" }}>
          {offer.tiles.map((tile) => (
            <a
              key={tile.href}
              href={tile.href}
              data-pw={tile.isProduct ? "boutique_product_link" : "boutique_category_link"}
              onClick={open(tile.href, tile.isProduct ? { is_product: true, name: tile.name, images: [], cardPhoto: tile.image } : { is_boutique: true })}
              draggable={false}
              className="relative block shrink-0"
              style={{ width: 100, height: 140 }}
            >
              <img src={tile.image} {...loadingStages(tile.image, "large")} alt={tile.name} loading="lazy" decoding="async" draggable={false} className="block w-full h-full object-cover select-none" />
              {tile.trending && (
                <span aria-hidden="true" className="absolute flex items-center justify-center" style={{ insetInlineEnd: 6, top: 6, width: 18, height: 18, borderRadius: 6, background: "#F0EFFF" }}>
                  <XdIcon name="productTrendUp" size={11} />
                </span>
              )}
              <Stroke color={C.grey} width={0.3} />
            </a>
          ))}
        </div>
      )}
      <Stroke color={C.grey} width={0.3} />
    </article>
  );
}
