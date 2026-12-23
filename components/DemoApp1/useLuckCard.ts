"use client";

import { useEffect, useState } from "react";
import { useLuckTimer } from "hooks/useLuckTimer";
import { useAppStore } from "store";
import type { StoreCard } from "./listingData";

/** The luck offer's photo line: the luck label's orange. */
const BADGE_LUCK_LINE = "#FF6201";

/**
 * The card with its luck (redeem) price on it: while the offer is open to
 * this shopper, the price is the luck price and the first label counts the
 * seconds down. The clock is the product's own (useLuckTimer), so the card,
 * the colour sheet and the product page show the same time. With `node`, the
 * clock waits while the card is out of view, as on the old card.
 */
export function useLuckCard(card: StoreCard, node?: React.RefObject<HTMLElement | null>): StoreCard {
  const isLuck = card.luckPrice !== undefined;
  const [seen, setSeen] = useState(true);
  useEffect(() => {
    const el = node?.current;
    if (!isLuck || !el || typeof IntersectionObserver === "undefined") return;
    const watch = new IntersectionObserver(([entry]) => setSeen(entry.isIntersecting), { threshold: 0.1 });
    watch.observe(el);
    return () => watch.disconnect();
  }, [isLuck, node]);
  const { luckActive, secondsLeft } = useLuckTimer(card.id, { isLuck, visible: seen });
  // The server draws the card for every shopper, so it cannot know who has
  // used the offer. The browser knows once it has started the product's clock
  // (a used offer starts as an expired one). Until then the card keeps its
  // normal price: a luck price that shows and then goes is a false promise.
  const started = useAppStore((s) => Boolean(s.luckByProduct?.[String(card.id)]));
  if (!started || !luckActive || card.luckPrice === undefined) return card;
  return {
    ...card,
    price: card.luckPrice,
    // The price the shopper pays without the luck.
    was: card.price !== card.luckPrice ? card.price : undefined,
    lucky: true,
    line: BADGE_LUCK_LINE,
    labels: [{ kind: "luck", seconds: secondsLeft }, ...card.labels],
  };
}
