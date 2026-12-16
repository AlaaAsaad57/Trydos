"use client";

import React, { useEffect, useRef, useState } from "react";
import { MARKET_NOTIFICATION_RECEIVED_EVENT } from "utils/notificationEvents";
import { useDemoNav } from "./screenNav";
import { WALLET_BRAND, type WalletCurrency } from "../DemoApp/demoWallet";
import * as api from "services/wallet/core/api";
import {
  isRefusal,
  type CashIn,
  type CashOut,
  type WalletResult,
} from "services/wallet/core/types";
import { useWalletData } from "./useWalletData";
import { WalletLiveCtx, type WalletLive } from "./walletLiveContext";
import { WalletTools, type WalletTool } from "./screens/WalletLiveTools";
import {
  ApproveSheet,
  CashOutStatusSheet,
  LinkSheet,
  MessageSheet,
  SetupSheet,
  TopUpSheet,
  whenText,
  type ApproveRequest,
} from "./screens/WalletLiveSheets";

/**
 * The real wallet behind the wallet screens.
 *
 * On /demo there is no provider, `useWalletLive()` is null, and the screens
 * show the design's own values (demoWallet.ts). Inside the provider they show
 * the shopper's wallet from the core backend, and their buttons start the
 * real flows:
 *
 *   - `topUp`: a top-up from RDB (S2). With an active RDB link it is paid by
 *     that account only (`pay_mode: linked`), so the money can be cashed out
 *     at once; with none, any RDB account can pay its code.
 *   - `cashOut`: a cash-out to the linked RDB account (S5). It needs the
 *     link, then the setup (legal name, this device), then the PIN.
 *   - `openLink`: the RDB link screen.
 *
 * The flows' sheets are drawn here, over the screen.
 */

const pause = (ms: number) => new Promise((done) => setTimeout(done, ms));

/**
 * Sends a write once, and once more with the same key when the backend asks
 * for a retry (`try_again`): the key makes the second send the same action.
 */
async function sendOnce<T>(send: () => Promise<WalletResult<T>>) {
  const first = await send();
  if (isRefusal(first) && first.reason === "try_again") {
    await pause(1500);
    return send();
  }
  return first;
}

type Setup = {
  needName: boolean;
  needDevice: boolean;
  then: () => void;
};

type Approval = {
  request: ApproveRequest;
  then: (stepUpId: string) => void;
};

export function WalletLiveProvider({ children }: { children: React.ReactNode }) {
  const { t, locale } = useDemoNav();
  const language = locale.split("-")[1] || "en";
  const data = useWalletData(
    language,
    t("The wallet is not available right now"),
    t,
  );
  const [message, setMessage] = useState<string | null>(null);
  const [setup, setSetup] = useState<Setup | null>(null);
  const [approval, setApproval] = useState<Approval | null>(null);
  const [cashIn, setCashIn] = useState<CashIn | null>(null);
  const [cashOut, setCashOut] = useState<CashOut | null>(null);
  const [linkOpen, setLinkOpen] = useState(false);
  const [tool, setTool] = useState<WalletTool | null>(null);
  const [busy, setBusy] = useState(false);
  /** The last state of the open top-up and cash-out, to reload once when it ends. */
  const lastIn = useRef<string | null>(null);
  const lastOut = useRef<string | null>(null);
  const fallback = t("Something went wrong");
  const bank = (text: string) => text.split("{bank}").join(WALLET_BRAND.bank);

  // A push of the market service may be a wallet one (a credit, a debit, the
  // RDB link): read the wallet again so the screen shows it.
  const { reload } = data;
  useEffect(() => {
    const again = () => reload();
    window.addEventListener(MARKET_NOTIFICATION_RECEIVED_EVENT, again);
    return () => window.removeEventListener(MARKET_NOTIFICATION_RECEIVED_EVENT, again);
  }, [reload]);

  /** Runs `then` once the legal name and this device are there. */
  const ready = (then: () => void) => {
    const needName = !data.profile?.legal_name_locked;
    const needDevice = !data.trusted;
    if (!needName && !needDevice) return then();
    setSetup({ needName, needDevice, then });
  };

  const topUp = async (amount: string, currency: WalletCurrency) => {
    if (busy) return;
    setBusy(true);
    const key = api.newIdempotencyKey();
    const linked = data.link?.status === "active";
    const res = await sendOnce(() =>
      api.createCashIn(
        { amount, currency: currency.toUpperCase(), payMode: linked ? "linked" : "code" },
        key,
      ),
    );
    setBusy(false);
    if (isRefusal(res)) return setMessage(res.message || fallback);
    lastIn.current = res.data.status;
    setCashIn(res.data);
  };

  const startLink = () =>
    ready(() =>
      setApproval({
        request: { action: "link_rdb", title: "Wallet" },
        then: async (stepUpId) => {
          setApproval(null);
          const res = await sendOnce(() => api.createRdbLink(stepUpId));
          if (isRefusal(res)) {
            if (res.extra.cause === "legal_name_required") return ready(startLink);
            return setMessage(res.message || fallback);
          }
          await data.reloadLink();
        },
      }),
    );

  const cashOutTo = (amount: string, currency: WalletCurrency) => {
    const link = data.link;
    if (!link || link.status !== "active") {
      setLinkOpen(true);
      return;
    }
    if (
      link.first_payout_allowed_at &&
      new Date(link.first_payout_allowed_at).getTime() > Date.now()
    ) {
      setMessage(
        bank(t("Cash out to {bank} opens on {date}")).replace(
          "{date}",
          whenText(link.first_payout_allowed_at, locale),
        ),
      );
      return;
    }
    const code = currency.toUpperCase();
    ready(() =>
      setApproval({
        request: {
          action: "cash_out",
          title: "Cash Out",
          payload: {
            amount,
            currency_code: code,
            channel: "rdb_to_account",
            destination: link.link_id,
          },
        },
        then: async (stepUpId) => {
          setApproval(null);
          setBusy(true);
          const key = api.newIdempotencyKey();
          const res = await sendOnce(() =>
            api.createRdbCashOut({ amount, currency: code, stepUpId }, key),
          );
          setBusy(false);
          if (isRefusal(res)) return setMessage(res.message || fallback);
          lastOut.current = res.data.status;
          setCashOut(res.data);
          data.reload();
        },
      }),
    );
  };

  const live: WalletLive = {
    ...data,
    topUp,
    cashOut: cashOutTo,
    openLink: () => setLinkOpen(true),
    busy,
    // The PIN change signs with this device: the setup comes first.
    openTool: (next) =>
      next === "pin" ? ready(() => setTool("pin")) : setTool(next),
    ready,
    setupName: () => setSetup({ needName: true, needDevice: false, then: () => undefined }),
    showCashOut: (next) => {
      setTool(null);
      lastOut.current = next.status;
      setCashOut(next);
    },
    say: setMessage,
  };

  return (
    <WalletLiveCtx.Provider value={live}>
      {children}

      <SetupSheet
        open={setup !== null}
        needName={!!setup?.needName}
        needDevice={!!setup?.needDevice}
        devices={data.devices}
        onProfile={data.setProfile}
        onDone={async () => {
          const then = setup?.then;
          setSetup(null);
          await data.reload();
          then?.();
        }}
        onClose={() => setSetup(null)}
      />
      <ApproveSheet
        request={approval?.request ?? null}
        onApproved={(id) => approval?.then(id)}
        onClose={() => setApproval(null)}
      />
      <TopUpSheet
        cashIn={cashIn}
        onChange={(next) => {
          setCashIn(next);
          if (lastIn.current === "awaiting_payment" && next.status !== "awaiting_payment")
            data.reload();
          lastIn.current = next.status;
        }}
        onClose={() => setCashIn(null)}
      />
      <LinkSheet
        open={linkOpen}
        link={data.link}
        onStart={startLink}
        onPoll={data.reloadLink}
        onRemoved={() => data.reloadLink()}
        onClose={() => setLinkOpen(false)}
      />
      <CashOutStatusSheet
        cashOut={cashOut}
        link={data.link}
        onChange={(next) => {
          setCashOut(next);
          if (next.status !== lastOut.current) data.reload();
          lastOut.current = next.status;
        }}
        onClose={() => setCashOut(null)}
      />
      <WalletTools tool={tool} onClose={() => setTool(null)} />
      <MessageSheet
        open={message !== null}
        text={message ?? ""}
        onClose={() => setMessage(null)}
      />
    </WalletLiveCtx.Provider>
  );
}
