"use client";

import React, { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import SheetSkeleton from "components/skeleton/SheetSkeleton";
import { openPage } from "components/ModalRoute/pageSlide";
import { getProductDataForAddToCart } from "serverRequests";
import { showErrorNotification } from "store/notifications/reducer";
import { LogError, translateFunction } from "utils/functions";
import { appBarShrink } from "../appBarShrink";
import { appHrefFor } from "../appScreenPaths";
import type { StoreCard } from "../listingData";
import type { ProductView } from "../productData";
import { NavCtx, type DemoNav } from "../screenNav";
import { useDemoCase } from "../demoCase";
import AppProductBuy from "./AppProductBuy";

/** The bar and the sheet slide out before they leave the page. */
const LEAVE_MS = 500;

/**
 * The add button of a product card (S7b-1): the product page's size sheet, over
 * the list. The product is read by its slug at the tap, as the old add sheet
 * did; until it is here, the sheet's skeleton shows. The buy bar comes with
 * the sheet and leaves with it. Nothing on the list moves.
 */
export default function AppCardBuy({
  lang,
  card,
  colorIndex,
  onClosed,
}: {
  lang: string;
  card: StoreCard;
  /** The colour the card shows. */
  colorIndex: number;
  /** The sheet is gone: the caller takes this away. */
  onClosed: () => void;
}) {
  const router = useRouter();
  const [country, language] = lang.split("-");
  const [product, setProduct] = useState<any>(null);
  useEffect(() => {
    let left = false;
    getProductDataForAddToCart({ language, country, slug: card.slug })
      .then((data: any) => {
        if (left) return;
        if (!data?.id) throw new Error("the product read for the size sheet came back empty");
        setProduct(data);
      })
      .catch((error) => {
        if (left) return;
        LogError({ error, scenario: "Error In reading the product for a card's add button - AppCardBuy", slug: card.slug });
        showErrorNotification(translateFunction("Something went wrong", language));
        onClosed();
      });
    return () => {
      left = true;
    };
  }, []);

  const nav: DemoNav = {
    shown: null,
    navigate: (to) => {
      const href = appHrefFor(lang, to);
      openPage(href, () => router.push(href));
    },
    back: onClosed,
    locale: lang,
    t: (key) => translateFunction(key, language),
    barShrink: appBarShrink,
  };
  // On <body>: a list inside a page that moves would hold a fixed box.
  return createPortal(
    product ? (
      <NavCtx.Provider value={nav}>
        <CardBuy lang={lang} card={card} colorIndex={colorIndex} product={product} onClosed={onClosed} />
      </NavCtx.Provider>
    ) : (
      <SheetSkeleton />
    ),
    document.body,
  );
}

function CardBuy({
  lang,
  card,
  colorIndex,
  product,
  onClosed,
}: {
  lang: string;
  card: StoreCard;
  colorIndex: number;
  product: any;
  onClosed: () => void;
}) {
  const { t } = useDemoCase();
  const [picked, setPicked] = useState(colorIndex);
  const [away, setAway] = useState(false);
  useEffect(() => {
    if (!away) return;
    const wait = setTimeout(onClosed, LEAVE_MS);
    return () => clearTimeout(wait);
  }, [away]);
  const flash = card.labels.find((label) => label.kind === "flash" && "ends" in label);
  const view = {
    id: card.id,
    colors: card.colors.map((color) => ({
      name: color.name,
      key: color.key,
      keys: color.key ? [color.key] : [],
      tile: color.swatch,
      photos: color.images.map((src) => ({ src })),
    })),
    words: card.name,
    mark: card.mark,
    flashEnds: flash && "ends" in flash ? flash.ends : null,
  } as unknown as ProductView;
  return (
    <AppProductBuy
      lang={lang}
      slug={card.slug ?? ""}
      product={product}
      view={view}
      picked={picked}
      onPick={setPicked}
      startOpen
      onClosed={() => setAway(true)}
      away={away}
      // The marks show only with the sheet closed, and then this whole part leaves.
      heart={{ liked: false, burst: 0, toggle: () => {}, likes: 0 }}
      counts={{ comments: 0, shares: 0 }}
      onComments={() => {}}
      onShare={() => {}}
      onSoon={() => showErrorNotification(t("Soon available"))}
      t={t}
    />
  );
}
