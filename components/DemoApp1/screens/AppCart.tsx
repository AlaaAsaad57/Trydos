"use client";

import React, { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import { usePathname, useRouter } from "next/navigation";
import { rememberBaseScroll } from "components/ModalRoute/overlayScroll";
import { slidePage } from "components/ModalRoute/pageSlide";
import SheetSkeleton from "components/skeleton/SheetSkeleton";
import { useAppStore } from "store";
import { translateFunction } from "utils/functions";
import {
  addOldLineAgain,
  beginCheckout,
  checkBag,
  discountShown,
  hideAllOldLines,
  hideOldLine,
  lowerLine,
  moveLineOut,
  openBag,
  raiseLine,
  removeLine,
  retryBag,
} from "components/Cart/bagActions";
import { useDemoNav } from "../screenNav";
import { useDemoCase } from "../demoCase";
import { useBagData } from "../useBagData";
import type { BagItemView } from "../bagView";
import { BagSkeleton } from "../ScreenSkeleton";
import { BagPage } from "./BagPage";
import CheckoutVerify from "./CheckoutVerify";
import EmptyTabScreen from "./EmptyTabScreen";

// Opens only when the core backend refuses a raise on stock: its own chunk.
const BagNotifySheet = dynamic(() => import("./BagNotifySheet"), { ssr: false });
// Opens on a tap on a row's three dots: its own chunk.
const BagItemSheet = dynamic(() => import("./BagItemSheet"), {
  ssr: false,
  loading: () => <SheetSkeleton />,
});

/**
 * The bag on the real app: `/[lang]/cart` (Stage 7d).
 *
 * The design is BagPage (XD `Home Page – 50`). The data is the shopper's
 * real cart (useBagData), and each tap is the old bag's own action
 * (components/Cart/bagActions), with its requests and its events.
 *
 *  - The bin takes one away; on the last one it takes the line out.
 *  - The plus adds one, up to the line's cap. When the core backend refuses
 *    on stock, the bag offers "Notify Me" (the old prompt in the new
 *    design's style, S7d-11).
 *  - "ADD AGAIN" puts an Out of Bag line back into the bag.
 *  - A tap on a row opens the product, on the item's colour and size.
 *  - The three dots of a row: take the whole line out, "Reschedule" (move it
 *    to Out of Bag), or for an Out of Bag item, hide it. "Hide All" hides
 *    them all.
 *  - "Confirm & continue" checks the bag first (bagActions.checkBag): the
 *    phone screens come over the bag when the phone is not verified, and an
 *    item that cannot be bought keeps the shopper here. Then it sends the old
 *    checkout events and opens the checkout.
 *
 * While the cart is read for the first time the screen shows the bag's
 * skeleton. A failed read shows the old error's words and its retry, drawn as
 * the empty bag is (the design has no board for it).
 */
export default function AppCart() {
  const { navigate, locale } = useDemoNav();
  const { t, body } = useDemoCase();
  const router = useRouter();
  const pathname = usePathname();
  const bag = useBagData();
  /** The lines with a request on its way: their buttons wait. */
  const [busy, setBusy] = useState<ReadonlySet<string>>(new Set());
  /** The line the core backend refused to raise: the "Notify Me" prompt is open for it. */
  const [notifyFor, setNotifyFor] = useState<any>(null);
  /** True once the first read answered, so a later read keeps the rows on show. */
  const [read, setRead] = useState(false);
  /** The row whose three dots were tapped. It stays while its sheet slides out. */
  const [menu, setMenu] = useState<{ item: BagItemView; out: boolean } | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const discount = useAppStore((s) => Number(s.total_discount) || 0);

  useEffect(() => {
    if (discount > 0) discountShown();
  }, [discount]);

  useEffect(() => {
    void openBag().finally(() => setRead(true));
  }, []);

  const run = async (id: string, job: () => Promise<void>) => {
    if (busy.has(id)) return;
    setBusy((now) => new Set(now).add(id));
    try {
      await job();
    } finally {
      setBusy((now) => {
        const next = new Set(now);
        next.delete(id);
        return next;
      });
    }
  };

  const confirm = async () => {
    if (confirming) return;
    setConfirming(true);
    try {
      const next = await checkBag();
      if (next === "verify") setVerifying(true);
      if (next !== "open") return;
      beginCheckout();
      navigate("cart/checkout");
    } finally {
      setConfirming(false);
    }
  };

  /** Opens an item's product page, as the listing's cards do: the page loader shows the photo at once. */
  const openProduct = (id: string) => {
    const line = bag.line(id) ?? bag.oldLine(id);
    const href = [...bag.view.items, ...bag.view.out].find((item) => item.id === id)?.href;
    if (!line || !href) return;
    rememberBaseScroll(href);
    const store = useAppStore.getState();
    store.setLastPathname(pathname);
    slidePage(href, () => {
      store.setIsNavigating({
        is_product: true,
        name: line.name,
        images: [line.image],
        price: line.price,
        offer_price: line.offer_price,
        href,
      });
      router.push(href);
    });
  };

  /** An action of the three dots' sheet: the sheet closes, then the action runs on the row. */
  const fromMenu = (job: (id: string) => void) => () => {
    setMenuOpen(false);
    if (menu) job(menu.item.id);
  };

  const empty = bag.view.items.length === 0 && bag.view.out.length === 0;
  if (!read && empty) return <BagSkeleton />;
  // The error stays on show while "Try Again" reads the cart again: the
  // button waits, so the screen does not jump to an empty bag and back.
  if (bag.error)
    return (
      <EmptyTabScreen
        testId="app-cart-error"
        title="Cart"
        message="Cart Loading Error"
        hint="We encountered an error while loading your cart. Don't worry, we'll fix this issue for you."
        note={bag.error}
        action={{
          label: t("Try Again"),
          onPress: () => void retryBag(),
          busy: bag.loading,
          testId: "app-cart-error-retry",
        }}
      />
    );

  const view = {
    ...bag.view,
    items: bag.view.items.map((item) => (busy.has(item.id) ? { ...item, busy: true } : item)),
    out: bag.view.out.map((item) => (busy.has(item.id) ? { ...item, busy: true } : item)),
  };
  const language = locale.split("-")[1] ?? "en";

  return (
    <>
      <BagPage
        bag={view}
        onTake={(id) => void run(id, () => lowerLine(bag.line(id)))}
        onAdd={(id) => {
          const line = bag.line(id);
          void run(id, () => raiseLine(line, () => setNotifyFor(line)));
        }}
        onAddAgain={(id) => void run(id, () => addOldLineAgain(bag.oldLine(id)))}
        onConfirm={() => void confirm()}
        confirming={confirming}
        onOpen={openProduct}
        onMore={(id) => {
          const item = bag.view.items.find((row) => row.id === id);
          const old = bag.view.out.find((row) => row.id === id);
          const row = item ?? old;
          if (!row) return;
          setMenu({ item: row, out: !item });
          setMenuOpen(true);
        }}
        onHideAll={() => void hideAllOldLines(bag.view.out.length)}
        t={t}
      />
      {menu && (
        <BagItemSheet
          open={menuOpen}
          item={menu.item}
          out={menu.out}
          onClose={() => setMenuOpen(false)}
          onOpen={fromMenu(openProduct)}
          onReschedule={fromMenu((id) => void run(id, () => moveLineOut(bag.line(id))))}
          onRemove={fromMenu((id) => void run(id, () => removeLine(bag.line(id))))}
          onAddAgain={fromMenu((id) => void run(id, () => addOldLineAgain(bag.oldLine(id))))}
          onHide={fromMenu((id) => void hideOldLine(bag.oldLine(id)))}
          t={t}
          body={body}
        />
      )}
      {verifying && (
        <CheckoutVerify
          language={language}
          onClose={() => setVerifying(false)}
          onVerified={() => {
            setVerifying(false);
            void confirm();
          }}
        />
      )}
      {notifyFor && (
        <BagNotifySheet
          line={notifyFor}
          translate={(key: string) => translateFunction(key, language)}
          onClose={() => setNotifyFor(null)}
        />
      )}
    </>
  );
}
