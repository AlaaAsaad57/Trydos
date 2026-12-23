"use client";

import React, { use, useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import SheetSkeleton from "components/skeleton/SheetSkeleton";
import { Skeleton } from "components/Server/Skeleton";
import { openPage } from "components/ModalRoute/pageSlide";
import { pageOnItsWay } from "components/global/pageCoverState";
import { GetRelatedProducts } from "serverRequests/listing";
import { GetProductStoriesData } from "serverRequests/product";
import StoryServiceClass from "services/story";
import { useAppStore } from "store";
import { SelectStory } from "store/homepage/actions";
import { LogError } from "utils/functions";
import { toStoreCard, withBag, type ListingCurrency, type StoreCard } from "../listingData";
import { toHomeStory, type HomeStory } from "../useHomeData";
import { useMouseDrag } from "../useMouseDrag";
import { StoryCard } from "./HomeSections";
import ListingColorSheet from "./ListingColorSheet";
import { PHOTO, type T } from "./ListingParts";
import { ProductCard } from "./StorePage";
import PageEdge from "../chat/PageEdge";

// Opens with the add button only: its own chunk.
const AppCardBuy = dynamic(() => import("./AppCardBuy"), { ssr: false, loading: () => <SheetSkeleton /> });

/**
 * The two rows under a product that come after the page (their reads are
 * streamed): the product's stories, and the products like it. No XD board
 * holds them. They are Home's story card and the store page's product card,
 * in a row that scrolls sideways.
 */

const ROW = "flex w-full shrink-0 overflow-x-auto overflow-y-hidden [scrollbar-width:none] [&::-webkit-scrollbar]:hidden";

/** One title over a row: the caller's chip, so it is drawn only with the row. */
type Head = React.ReactNode;

export type RelatedFirst = {
  cards: StoreCard[];
  offset: any;
  pitId: string | null;
};

/**
 * Product cards in a row: the store page's card, with its colour sheet, its
 * add button and its own way to the product's page.
 */
export function CardStrip({
  cards,
  lang,
  list,
  tail,
  onOpened,
  t,
}: {
  cards: readonly StoreCard[];
  lang: string;
  /** The box that scrolls, for a row that loads a page at a time. */
  list?: React.RefObject<HTMLDivElement | null>;
  tail?: React.ReactNode;
  /** A tap opened this product (an event). */
  onOpened?: (card: StoreCard) => void;
  t: T;
}) {
  const router = useRouter();
  const mouse = useMouseDrag<HTMLDivElement>();
  const cart = useAppStore((s) => s.localCart) as any[];
  const [colors, setColors] = useState<{ product: StoreCard; pick: (index: number) => void } | null>(null);
  const [colorsOpen, setColorsOpen] = useState(false);
  const [buying, setBuying] = useState<{ card: StoreCard; colorIndex: number } | null>(null);
  return (
    <>
      <div ref={list} {...mouse} className={ROW} style={{ marginTop: 8, gap: 2, paddingInline: 14, overscrollBehaviorX: "contain" }}>
        {cards.map((plain, i) => {
          const card = withBag(plain, cart ?? []);
          return (
            <div key={card.id} className="shrink-0" style={{ width: PHOTO.w }}>
              <ProductCard
                product={{
                  ...card,
                  // One photo for each colour: a second slider inside a sliding row would take its swipe.
                  colors: card.colors.map((color) => ({ ...color, images: color.images.slice(0, 1) })),
                }}
                // None of these is the page's first picture.
                index={i + 2}
                onOpenColors={(product, pick) => {
                  setColors({ product: { ...product, colors: plain.colors }, pick });
                  setColorsOpen(true);
                }}
                actions={{
                  open: (product, colorIndex) => {
                    const href = product.links[colorIndex] ?? product.links[0];
                    onOpened?.(product);
                    openPage(href, () => {
                      useAppStore.getState().setIsNavigating({
                        is_product: true,
                        name: product.name[0],
                        images: [],
                        cardPhoto: product.colors[colorIndex]?.images[0],
                      });
                      router.push(href);
                    });
                  },
                  add: (_, colorIndex) => setBuying({ card: plain, colorIndex }),
                }}
                t={t}
              />
            </div>
          );
        })}
        {tail}
      </div>
      {colors && (
        <ListingColorSheet
          open={colorsOpen}
          onClose={() => setColorsOpen(false)}
          product={colors.product}
          onPick={colors.pick}
          onAdd={(colorIndex) => {
            setColorsOpen(false);
            setBuying({ card: colors.product, colorIndex });
          }}
          t={t}
        />
      )}
      {buying && (
        <AppCardBuy
          key={buying.card.id}
          lang={lang}
          card={buying.card}
          colorIndex={buying.colorIndex}
          onClosed={() => setBuying(null)}
        />
      )}
    </>
  );
}

/** The old row's rule: this many pages with nothing new in them, and it stops. */
const MAX_EMPTY_PAGES = 5;

/** The products like this one. */
export function RelatedRow({
  first,
  head,
  productId,
  lang,
  currency,
  t,
}: {
  first: Promise<RelatedFirst | null>;
  head: Head;
  productId: string;
  lang: string;
  currency: ListingCurrency;
  t: T;
}) {
  const seed = use(first);
  const [country, language] = lang.split("-");
  const [added, setAdded] = useState<StoreCard[]>([]);
  const [done, setDone] = useState(false);
  const page = useRef({ busy: false, empty: 0, offset: seed?.offset, pit: seed?.pitId ?? null });
  const list = useRef<HTMLDivElement>(null);
  if (!seed || seed.cards.length === 0) return null;
  const cards = [...seed.cards, ...added];

  const more = async () => {
    const now = page.current;
    if (now.busy || done || pageOnItsWay()) return;
    now.busy = true;
    try {
      const answer = await GetRelatedProducts({
        country,
        language,
        currency: currency as any,
        offset: now.offset,
        productId,
        pit_id: now.pit as any,
      });
      const products = answer?.products ?? [];
      const stuck = JSON.stringify(answer?.offset) === JSON.stringify(now.offset);
      const at = new Date();
      const fresh = products
        .map((product) => toStoreCard(product, lang, currency, at))
        .filter((card, i, all) => !cards.some((old) => old.id === card.id) && all.findIndex((c) => c.id === card.id) === i);
      now.offset = answer?.offset;
      now.pit = answer?.pit_id ?? now.pit;
      now.empty = fresh.length === 0 ? now.empty + 1 : 0;
      setAdded((old) => [...old, ...fresh]);
      if (products.length === 0 || stuck || now.empty >= MAX_EMPTY_PAGES) setDone(true);
    } catch (error) {
      LogError({ error, scenario: "Error In reading more related products in RelatedRow" });
      setDone(true);
    } finally {
      now.busy = false;
    }
  };

  return (
    <section data-pw="demo-product-related" className="flex flex-col shrink-0">
      {head}
      <CardStrip
        cards={cards}
        lang={lang}
        list={list}
        t={t}
        tail={
          !done && (
            <span className="flex shrink-0">
              <PageEdge onReach={() => void more()} count={cards.length} root={list} testId="demo-product-related-more" />
              <CardSkeleton />
            </span>
          )
        }
      />
    </section>
  );
}

export function CardSkeleton() {
  return <Skeleton width={PHOTO.w} height={PHOTO.h} borderRadius={0} />;
}

/** The people's stories with this product in them. */
export function StoriesRow({
  first,
  head,
  productId,
}: {
  first: Promise<{ data: any[]; has_more?: boolean } | null>;
  head: Head;
  productId: string;
}) {
  const seed = use(first);
  const viewer = useAppStore((s) => s.userStories?.id);
  const [people, setPeople] = useState<any[]>(seed?.data ?? []);
  const [more, setMore] = useState(Boolean(seed?.has_more));
  const page = useRef({ busy: false, next: 2 });
  const list = useRef<HTMLDivElement>(null);
  const mouse = useMouseDrag<HTMLDivElement>();
  // The story viewer reads the shared list, so this row lends it its own
  // people. Home may still be mounted under this page: it gets its list back.
  const before = useRef<any[] | null>(null);
  useEffect(
    () => () => {
      if (before.current) useAppStore.getState().setStoryData(before.current);
    },
    [],
  );
  const cards = people.map((person) => toHomeStory(person, viewer)).filter((card): card is HomeStory => card !== null);
  if (cards.length === 0) return null;

  const open = (id: string) => {
    const store = useAppStore.getState();
    before.current ??= store.storiesData ?? [];
    store.setStoryData(people);
    const person = people.find((p) => String(p?.id) === id);
    if (person) SelectStory(StoryServiceClass.configureStory(person));
  };
  const load = async () => {
    if (page.current.busy || pageOnItsWay()) return;
    page.current.busy = true;
    try {
      const answer: any = await GetProductStoriesData({ page: page.current.next, productId });
      page.current.next += 1;
      setPeople((now) => [...now, ...(answer?.data ?? [])]);
      setMore(Boolean(answer?.has_more));
    } catch (error) {
      LogError({ error, scenario: "Error In reading more product stories in StoriesRow" });
      setMore(false);
    } finally {
      page.current.busy = false;
    }
  };
  return (
    <section data-pw="demo-product-stories" className="flex flex-col shrink-0">
      {head}
      <div ref={list} {...mouse} className={ROW} style={{ marginTop: 2, gap: 10, padding: "6px 16px 10px" }}>
        {cards.map((card) => (
          <StoryCard key={card.id} story={card} onOpen={open} />
        ))}
        {more && (
          <span className="flex shrink-0">
            <PageEdge onReach={() => void load()} count={people.length} root={list} testId="demo-product-stories-more" />
            <Skeleton width={121} height={170} borderRadius={20} />
          </span>
        )}
      </div>
    </section>
  );
}
