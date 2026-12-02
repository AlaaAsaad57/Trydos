"use client";
import { useState } from "react";
import ProductLoader from "components/skeleton/loaders/ProductLoader";
import { useAppStore } from "store";

/**
 * What the product page shows while its first reads are still running.
 *
 * It is the same drawing as the tap loader (InFlowPageLoader -> ProductLoader),
 * fed with the same card data the tap carried, so the moment the loader gives
 * way to the page nothing on screen moves. The card data is taken ONCE, at
 * mount: NavigationLoaderSafetyNet clears `isNavigating` 800 ms after the URL
 * changes, and a live read would then drop the photo and the name mid-wait.
 * A direct landing has no tap data and draws the plain skeleton.
 */
export default function ProductTapSkeleton() {
  const [tapData] = useState(() => {
    const nav = useAppStore.getState().isNavigating;
    return nav && typeof nav === "object" && nav.is_product ? nav : null;
  });
  return <ProductLoader product={tapData} />;
}
