"use client";

import React, { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import order from "services/order";
import { ORDER_EVENTS, trackOrder } from "utils/orderFunnel";
import {
  addressChosen,
  agreeToTerms,
  payWayChosen,
  payWaysOf,
  placeOrder,
  retryBag,
  sayWhatIsMissing,
  type CheckoutNeeds,
  type PayWay,
} from "components/Cart/bagActions";
import SheetSkeleton from "components/skeleton/SheetSkeleton";
import { useAppStore } from "store";
import { useDemoNav } from "../screenNav";
import { useDemoCase } from "../demoCase";
import { C, SHEET } from "../demo1Layout";
import { Sheet, useCanvasEnd } from "../ui";
import { useBagData } from "../useBagData";
import { useProfileData } from "../useProfileData";
import { checkoutAddress, dayAndMonth, deliveryPlace, photosOf } from "../checkoutData";
import { BagSkeleton } from "../ScreenSkeleton";
import CartAddressSheet from "./CartAddressSheet";
import CheckoutVerify from "./CheckoutVerify";
import CouponCard from "./CouponCard";
import DeliveryMethodSheet, { SHEET_Z } from "./DeliveryMethodSheet";
import PaymentMethodSheet from "./PaymentMethodSheet";
import { CheckoutPage, type CheckoutPayment } from "./CheckoutPage";
import { RULES_TOP, Safe } from "./WalletCashInSheet";

// Opens only when the shopper pays with rdb: its own chunk.
const RdbPaymentModal = dynamic(() => import("components/Cart/RdbPaymentModal"), {
  ssr: false,
  loading: () => <SheetSkeleton />,
});

/** The way each choice of the payment sheet is placed. Both rdb choices open one payment screen. */
const WAY_OF: Record<CheckoutPayment, PayWay> = { wallet: "wallet", cod: "cod", invoice: "rdb", app: "rdb" };

/**
 * The checkout on the real app: `/[lang]/cart/checkout` (Stage 7d). The page
 * sends a guest to the login first (A-27), so the shopper here is signed in.
 *
 * The design is CheckoutPage (XD `Home Page – 56` to `– 86`), with real data:
 *  - the bag card: the real sum and photos (useBagData);
 *  - the address: the shopper's default address, the one the order goes to
 *    (as the old checkout). "Change" on its card opens the address sheet,
 *    which lists the real addresses and adds one with the real form; a
 *    chosen one becomes the default;
 *  - the delivery: "Delivery to address" (S7d-2; pickup is "Soon available");
 *  - the payment: the ways the core backend offers for this bag: the Trydos
 *    wallet (its balance is "Soon available", so the card is `– 80`; the core
 *    backend checks the balance), rdb, and cash on delivery. With cash the
 *    sum is the cash sum (`total_cash`);
 *  - the discount coupon, under the payment (CouponCard);
 *  - the terms (S7d-6), with the two real texts to read and the old
 *    agreement call;
 *  - "Checkout / Complete": purple once the terms are agreed. It runs the
 *    old checks and places the order (bagActions.placeOrder), then opens the
 *    purchase done. With rdb it opens the payment screen, which creates the
 *    order. Tapped too early, it says what is missing. A phone that is not
 *    verified is verified over this page, and the order then goes on.
 */
export default function AppCheckout() {
  const { t, body } = useDemoCase();
  const { navigate, locale } = useDemoNav();
  const bag = useBagData();
  const profile = useProfileData();
  const agreed = useAppStore((s) => s.orderData?.agree === true);
  const placing = useAppStore((s) => s.orderData?.loading === true);
  const [choosing, setChoosing] = useState(false);
  const [choosingMethod, setChoosingMethod] = useState(false);
  const [choosingPayment, setChoosingPayment] = useState(false);
  const [reading, setReading] = useState(false);
  const [delivered, setDelivered] = useState(false);
  const [payment, setPayment] = useState<CheckoutPayment | null>(null);
  const [verifying, setVerifying] = useState(false);
  const [paying, setPaying] = useState(false);
  const end = useCanvasEnd(reading);
  const language = locale.split("-")[1] ?? "en";

  useEffect(() => {
    // A reload on this path: the store has no cart yet, so it is read again.
    if (useAppStore.getState().cart.length === 0) void retryBag();
    trackOrder(ORDER_EVENTS.CHECKOUT_ADDRESS_SCREEN_VIEWED, {
      has_saved_address: profile.defaultAddress !== null,
    });
    // The agreement is for this checkout only.
    useAppStore.getState().setOrderData({ agree: false });
  }, []);

  const address = profile.defaultAddress;
  // A new address: the delivery, the payment and the terms are chosen again.
  const [addressId, setAddressId] = useState<number | null>(address?.id ?? null);
  if ((address?.id ?? null) !== addressId) {
    setAddressId(address?.id ?? null);
    setDelivered(false);
    setPayment(null);
  }

  useEffect(() => {
    if (address) addressChosen(address.id);
  }, [address?.id]);

  const empty = bag.view.items.length === 0;
  if (empty && (bag.loading || !profile.addressesLoaded)) return <BagSkeleton />;

  const needs: CheckoutNeeds | null =
    address === null ? "address" : !delivered ? "delivery" : !payment ? "payment" : !agreed ? "terms" : null;
  const ready = needs === null && !placing && !empty;

  const complete = async () => {
    if (!ready || !payment) return;
    const outcome = await placeOrder(WAY_OF[payment]);
    if (outcome === "done") navigate("cart/done");
    else if (outcome === "verify") setVerifying(true);
    else if (outcome === "pay") setPaying(true);
    else if (outcome === "bag") navigate("cart");
  };

  const openAddresses = () => {
    trackOrder(ORDER_EVENTS.ADDRESS_LIST_OPENED, { address_count: profile.addresses.length });
    setChoosing(true);
  };

  return (
    <CheckoutPage
      sums={payment === "cod" ? bag.cashSums : bag.view.sums}
      photos={photosOf(bag.view)}
      address={address ? checkoutAddress(address, language) : null}
      pickup={null}
      delivered={delivered}
      payment={payment}
      wallet={{ balance: null, currency: bag.view.sums.currency, covered: true }}
      showTerms
      agreed={agreed}
      ready={ready}
      onChooseAddress={openAddresses}
      onChangeAddress={openAddresses}
      arrives={bag.arrives ? dayAndMonth(bag.arrives, language) : null}
      coupon={<CouponCard applied={bag.coupon} currency={bag.view.sums.currency} t={t} />}
      onChooseMethod={() => setChoosingMethod(true)}
      onChoosePayment={() => setChoosingPayment(true)}
      onTopUp={() => navigate("settings/wallet")}
      onReadTerms={() => setReading(true)}
      onComplete={() => void complete()}
      onBlocked={() => needs && !placing && sayWhatIsMissing(needs)}
      t={t}
      body={body}
      sheets={
        <>
          <Sheet
            open={reading}
            onClose={() => setReading(false)}
            y={RULES_TOP}
            radius={SHEET.radiusWallet}
            fit
            outline={C.sheetEdge}
            z={SHEET_Z}
            testId="demo-checkout-policies-sheet"
          >
            <Safe
              policies
              texts={[
                { label: "Privacy Policy", href: `/${locale}/privacy-policy#privacy-policy`, icon: "menuLegal" },
                { label: "Terms of Service", href: `/${locale}/privacy-policy#terms-of-service`, icon: "menuTerms" },
              ]}
              end={end}
              testId="demo-checkout-policies"
              onAgree={() => {
                setReading(false);
                void agreeToTerms(true);
              }}
              onCancel={() => {
                setReading(false);
                void agreeToTerms(false);
              }}
            />
          </Sheet>
          {address && (
            <DeliveryMethodSheet
              open={choosingMethod}
              place={deliveryPlace(address, language)}
              real
              onClose={() => setChoosingMethod(false)}
              onDone={(choice) => {
                if (choice.kind === "address") setDelivered(true);
                setChoosingMethod(false);
              }}
            />
          )}
          <CartAddressSheet
            open={choosing}
            onClose={() => setChoosing(false)}
            onChosen={(id) => {
              setChoosing(false);
              void chooseAddress(id);
            }}
          />
          <PaymentMethodSheet
            open={choosingPayment}
            balance={null}
            ways={payWaysOf(bag.payMethods)}
            onClose={() => setChoosingPayment(false)}
            onDone={(chosen) => {
              setPayment(chosen);
              payWayChosen(WAY_OF[chosen]);
              setChoosingPayment(false);
            }}
          />
          {verifying && (
            <CheckoutVerify
              language={language}
              onClose={() => setVerifying(false)}
              onVerified={() => {
                setVerifying(false);
                void complete();
              }}
            />
          )}
          {paying && (
            <RdbPaymentModal
              onSuccess={() => {
                // The payment landed, also when the orders could not be read back.
                useAppStore.getState().setOrderData({ success: true });
                navigate("cart/done");
              }}
              onClose={() => setPaying(false)}
            />
          )}
        </>
      }
    />
  );
}

/**
 * An address was chosen (or added) in the sheet: it becomes the default, the
 * address the order goes to (`order.SetDefault`, as the old address list),
 * and the list is read again. An added address with no id in the answer is
 * already in the list the form read again.
 */
async function chooseAddress(id: number | undefined) {
  if (id !== undefined) await order.SetDefault({ id });
  await order.GetAddressList();
}
