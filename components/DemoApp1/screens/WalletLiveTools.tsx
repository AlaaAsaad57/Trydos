"use client";

import React, { useEffect, useRef, useState } from "react";
import { motion } from "framer-motion";
import { useDemoNav } from "../Demo1Shell";
import { C, fill, gapTo, textBottom } from "../demo1Layout";
import { Icon, Txt } from "../ui";
import { lineDate, lineLook } from "../walletView";
import type { XdIconName } from "../../DemoApp/xdIcons";
import type { DemoKey } from "../../DemoApp/demoKeys";
import type { WalletCurrency } from "../../DemoApp/demoWallet";
import { Tab, WithBank } from "./WalletCashOutSheet";
import {
  BackButton,
  Bottom,
  CodeHead,
  DarkButton,
  GreyField,
  OrangeNote,
  RowTag,
  SmallAction,
  SmallLine,
  StateBlock,
  WayCard,
  WayInfo,
  WayRow,
  WayTile,
} from "./walletLiveParts";
import {
  Boxes,
  CASH_OUT_WORDS,
  FlowSheet,
  Para,
  Problem,
  whenText,
} from "./WalletLiveSheets";
import { useWalletLive } from "../walletLiveContext";
import * as api from "services/wallet/core/api";
import { formatAmount } from "services/wallet/core/money";
import { changePin, resetPin } from "services/wallet/core/stepUp";
import {
  isRefusal,
  type CashOut,
  type LegalNameStatus,
  type MethodDirection,
  type StepUp,
  type TrustedDevice,
  type WalletChannel,
  type WalletMethod,
  type WalletRefusal,
} from "services/wallet/core/types";

/**
 * The real wallet's own pages that the XD file does not draw
 * (trydos-wallet-app-integration.md, sections 4, 5 and 8): the ways to pay
 * (`wallet/methods`), the cash-out history, the trusted devices, the PIN
 * change and the legal name. Each is a sheet, built from the wallet sheets'
 * own parts (WalletLiveSheets.tsx), and opens from the wallet menu under the
 * statement (`WalletMenu`).
 */

export type WalletTool = "methods" | "history" | "devices" | "pin" | "name";

// ---------- The menu under the statement ----------

const MENU: { tool: WalletTool | "link"; icon: XdIconName; size: 18 | 30; label: DemoKey }[] = [
  { tool: "methods", icon: "wallet", size: 30, label: "Ways to pay" },
  { tool: "history", icon: "menuHistory", size: 18, label: "Cash-out history" },
  { tool: "link", icon: "menuShare", size: 18, label: "My {bank} account" },
  { tool: "devices", icon: "menuSettings", size: 18, label: "My devices" },
  { tool: "pin", icon: "menuLegal", size: 18, label: "Change PIN" },
  { tool: "name", icon: "rowPersonal", size: 30, label: "My legal name" },
];

/**
 * Under the statement of the real wallet: "Load more" and the old wallet's
 * history (`include_legacy`) as the small actions of `Home Page – 25`, then
 * the wallet's own pages as a row of actions with a picture over a label, as
 * Wallet Info draws its actions (`Home Page – 23`).
 */
export function WalletMenu({ currency }: { currency: WalletCurrency | null }) {
  const { t } = useDemoNav();
  const live = useWalletLive();
  const [busy, setBusy] = useState(false);
  if (!live) return null;
  const bank = (key: DemoKey) => t(key).split("{bank}").join("rdb");

  const more = async () => {
    setBusy(true);
    await live.loadMore(currency);
    setBusy(false);
  };

  return (
    <div className="flex flex-col shrink-0" data-pw="wallet-menu">
      {live.hasMore(currency) && (
        <SmallAction
          mt={12}
          label={t("Load more")}
          disabled={busy}
          onClick={more}
          testId="wallet-statement-more"
        />
      )}
      <SmallAction
        mt={8}
        label={t(live.legacy ? "Hide old history" : "Show old history")}
        onClick={() => live.setLegacy(!live.legacy)}
        testId="wallet-statement-legacy"
      />

      <Txt size={11} weight="medium" ml={24} mt={24}>
        {t("Wallet settings")}
      </Txt>
      <div
        className="grid shrink-0"
        style={{ gridTemplateColumns: "repeat(3, 1fr)", rowGap: 20, marginTop: 16, marginInline: 20 }}
      >
        {MENU.map((row) => (
          <motion.button
            key={row.tool}
            type="button"
            data-pw={`wallet-menu-${row.tool}`}
            onClick={() =>
              row.tool === "link" ? live.openLink() : live.openTool(row.tool)
            }
            whileTap={{ scale: 0.96 }}
            className="flex flex-col items-center shrink-0 cursor-pointer"
          >
            <div className="flex items-center justify-center" style={{ height: 30 }}>
              <Icon name={row.icon} />
            </div>
            <Txt center size={11} mt={8} style={{ whiteSpace: "normal" }}>
              {/* A `<bdi>`: "حسابي في rdb" keeps its word order. */}
              <bdi>{bank(row.label)}</bdi>
            </Txt>
          </motion.button>
        ))}
      </div>
      <div className="shrink-0" style={{ height: 40 }} />
    </div>
  );
}

// ---------- The tools' sheets ----------

/** The five sheets; the one named by `tool` is open. */
export function WalletTools({
  tool,
  onClose,
}: {
  tool: WalletTool | null;
  onClose: () => void;
}) {
  return (
    <>
      <MethodsSheet open={tool === "methods"} onClose={onClose} />
      <HistorySheet open={tool === "history"} onClose={onClose} />
      <DevicesSheet open={tool === "devices"} onClose={onClose} />
      <ChangePinSheet open={tool === "pin"} onClose={onClose} />
      <LegalNameSheet open={tool === "name"} onClose={onClose} />
    </>
  );
}

// ---------- The ways to pay (`wallet/methods`) ----------

/** "1 – 2,000", the limits of a channel. */
const limits = (channel: WalletChannel) =>
  channel.min || channel.max
    ? `${channel.min ? formatAmount(channel.min, 0) : "0"} – ${
        channel.max ? formatAmount(channel.max, 0) : "∞"
      }`
    : "";

/**
 * The currency the sheet asks `wallet/methods` for. The backend answers `min`,
 * `max`, `fee` and `usable` for this currency only, even when a channel lists
 * more `currencies`. So every amount on the sheet is labelled with it. To show
 * another currency, ask again with that currency.
 */
const METHODS_CURRENCY = "USD";

/** The way the design draws as the trydos | rdb card; the other ways are tiles. */
const BRAND_WAY = "rdb";

/** The channel a way's card speaks for: the first usable one, else the first. */
const mainChannel = (way: WalletMethod) =>
  way.channels?.find((channel) => channel.usable) ?? way.channels?.[0] ?? null;

/**
 * The ways to cash in and to cash out, drawn with the parts of `Home Page –
 * 22` (owner's rule, 2026-12-11: the design's parts first):
 *   - the rdb way is the trydos | rdb card: "Recommended" when the backend
 *     recommends it (`is_recommended`), and the pill under the brand reads
 *     badge . limits . commission (a fee of 0 is "No commission");
 *   - every other way is a 125 px tile, "Soon available" when it is not open;
 *   - the grey card under them shows the chosen way: its name, its
 *     `info_text` (empty when the backend sends none), one 366 x 38 row per
 *     channel, and "More Info" (`more_info_url`).
 */
function MethodsSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useDemoNav();
  const [direction, setDirection] = useState<MethodDirection>("cash_in");
  const [tiles, setTiles] = useState<WalletMethod[] | null>(null);
  const [chosen, setChosen] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    let gone = false;
    setTiles(null);
    setChosen(null);
    setProblem(null);
    api.getMethods(direction, METHODS_CURRENCY).then((res) => {
      if (gone) return;
      if (isRefusal(res)) return setProblem(res.message || t("Something went wrong"));
      setTiles(Array.isArray(res.data) ? res.data : []);
    });
    return () => {
      gone = true;
    };
  }, [open, direction]);

  /** "No commission" (no fee, or 0), "1.50% Commission", "0.50 USD Commission". */
  const commission = (channel: WalletChannel) =>
    channel.fee_type === "none" || !channel.fee || Number(channel.fee) === 0
      ? t("No commission")
      : channel.fee_type === "percent"
        ? `${formatAmount(channel.fee)}% ${t("Commission")}`
        : `${formatAmount(channel.fee)} ${METHODS_CURRENCY} ${t("Commission")}`;

  /** Limits . commission of a channel, with the currency asked for. */
  const terms = (channel: WalletChannel) =>
    [limits(channel) && `${limits(channel)} ${METHODS_CURRENCY}`, commission(channel)]
      .filter(Boolean)
      .join(" . ");

  const brand = tiles?.find((way) => way.code === BRAND_WAY) ?? null;
  const others = tiles?.filter((way) => way.code !== BRAND_WAY) ?? [];
  const shown =
    tiles?.find((way) => way.code === chosen) ?? brand ?? others[0] ?? null;

  return (
    <FlowSheet
      open={open}
      onClose={onClose}
      icon="qrDark"
      title={t("Ways to pay")}
      testId="wallet-tool-methods"
    >
      <div
        className="flex shrink-0"
        style={{ marginTop: 24, marginLeft: 20, width: fill(20) }}
      >
        <Tab
          chosen={direction === "cash_in"}
          fill={C.card}
          chosenFill={C.yellow}
          onClick={() => setDirection("cash_in")}
          testId="wallet-tool-methods-in"
        >
          {t("Cash In")}
        </Tab>
        <Tab
          chosen={direction === "cash_out"}
          fill={C.card}
          chosenFill={C.yellow}
          ml={4}
          onClick={() => setDirection("cash_out")}
          testId="wallet-tool-methods-out"
        >
          {t("Cash Out")}
        </Tab>
      </div>
      <Problem text={problem} />
      {tiles === null && !problem && <Para mt={24}>{t("Please wait…")}</Para>}

      {brand && (
        <WayCard
          recommended={!!brand.is_recommended}
          pill={[brand.badge, mainChannel(brand) && terms(mainChannel(brand)!)]
            .filter(Boolean)
            .join(" . ")}
          onClick={() => setChosen(brand.code)}
          testId={`wallet-tool-method-${brand.code}`}
        />
      )}

      {others.length > 0 && (
        <div
          className="flex shrink-0 overflow-x-auto overflow-y-hidden overscroll-x-contain"
          style={{ marginTop: 8, paddingTop: 1, paddingInline: 20, gap: 8, scrollbarWidth: "none" }}
        >
          {others.map((way) => (
            <WayTile
              key={way.code}
              code={way.code}
              name={way.name}
              icon={way.icon}
              soon={way.status !== "active"}
              chosen={shown?.code === way.code}
              onClick={() => setChosen(way.code)}
              testId={`wallet-tool-method-${way.code}`}
            />
          ))}
        </div>
      )}

      {shown && (
        <WayInfo
          title={shown.name}
          text={shown.info_text ?? ""}
          testId="wallet-tool-method-info"
        >
          {shown.channels?.map((channel) => (
            <WayRow
              key={channel.code}
              muted={!channel.usable}
              testId={`wallet-tool-channel-${channel.code}`}
              data={{ "data-usable": channel.usable ? "true" : "false" }}
            >
              {`${channel.code.split("_").join(" ")} . ${terms(channel)}`}
              {!channel.usable && <RowTag>{t("Soon available")}</RowTag>}
            </WayRow>
          ))}
          <WayRow
            testId="wallet-tool-method-more"
            onClick={
              shown.more_info_url && /^https:\/\//i.test(shown.more_info_url)
                ? () => window.open(shown.more_info_url!, "_blank", "noopener,noreferrer")
                : undefined
            }
          >
            {t("More Info")}
          </WayRow>
        </WayInfo>
      )}
      <div className="shrink-0" style={{ height: 24 }} />
    </FlowSheet>
  );
}

// ---------- The cash-out history (`GET wallet/cash-out`) ----------

/**
 * Every cash-out, newest first, page by page, as the statement's lines
 * (`Home Page – 17`): the picture and arrow, "Cash Out" with its date and
 * reference, the amount and its state. A tap opens its state.
 */
function HistorySheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t, locale } = useDemoNav();
  const live = useWalletLive();
  const language = locale.split("-")[1] || "en";
  const [items, setItems] = useState<CashOut[] | null>(null);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const load = async (next: number) => {
    setBusy(true);
    const res = await api.getCashOuts({ page: next });
    setBusy(false);
    if (isRefusal(res)) return setProblem(res.message || t("Something went wrong"));
    setProblem(null);
    setPage(next);
    setTotal(res.data?.total ?? 0);
    setItems((now) => [...(next === 1 ? [] : (now ?? [])), ...(res.data?.items ?? [])]);
  };

  useEffect(() => {
    if (!open) return;
    setItems(null);
    load(1);
  }, [open]);

  return (
    <FlowSheet
      open={open}
      onClose={onClose}
      icon="cashOutBig"
      title={t("Cash-out history")}
      testId="wallet-tool-history"
    >
      <Problem text={problem} />
      {items === null && !problem && <Para mt={24}>{t("Please wait…")}</Para>}
      {items?.length === 0 && (
        <Para mt={24} color={C.grey} testId="wallet-tool-history-empty">
          {t("No cash-outs yet")}
        </Para>
      )}
      {items?.map((item, i) => (
        <div
          key={item.reference}
          data-pw={`wallet-tool-history-${item.reference}`}
          role="button"
          tabIndex={0}
          onClick={() => live?.showCashOut(item)}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") live?.showCashOut(item);
          }}
          className="flex items-start shrink-0 cursor-pointer"
          style={{
            marginTop: i === 0 ? 24 : 6,
            marginInline: 12,
            height: 50,
            borderRadius: 15,
            background: C.card,
          }}
        >
          <div className="flex flex-col shrink-0" style={{ marginLeft: 12 }}>
            <Icon name={lineLook("cash_out").icon} mt={8} />
            <Icon name="arrowUp" mt={28 - (8 + 16)} ml={1} />
          </div>
          <div className="flex flex-col shrink-0" style={{ marginLeft: 8 }}>
            <Txt size={13} weight="medium" mt={gapTo(0, 21, 13)}>
              {t(lineLook("cash_out").title)}
            </Txt>
            <Txt size={11} mt={gapTo(textBottom(21, 13), 39, 11)} style={{ whiteSpace: "pre" }}>
              <span className="font-light">{lineDate(item.created_at, language)}</span>
              {` | ${item.reference}`}
            </Txt>
          </div>
          <div className="flex flex-col items-end shrink-0 ml-auto" style={{ marginRight: 12 }}>
            <Txt size={13} weight="light" mt={gapTo(0, 21, 13)} style={{ whiteSpace: "pre" }}>
              <span className="font-medium">{formatAmount(item.amount)}</span>
              {` ${item.currency_code === "USD" ? "$" : item.currency_code}`}
            </Txt>
            <Txt size={11} weight="light" mt={gapTo(textBottom(21, 13), 39, 11)} style={{ whiteSpace: "pre" }}>
              <WithBank text={t(CASH_OUT_WORDS[item.status] ?? "Processing…")} />
            </Txt>
          </div>
        </div>
      ))}
      {items && items.length < total && (
        <SmallAction
          mt={12}
          label={t("Load more")}
          disabled={busy}
          onClick={() => load(page + 1)}
          testId="wallet-tool-history-more"
        />
      )}
      <div className="shrink-0" style={{ height: 35 }} />
    </FlowSheet>
  );
}

// ---------- The trusted devices (`GET` / `DELETE wallet/devices`) ----------

/**
 * Every device, newest first, as the grey fields of `Home Page – 25`: the
 * device and when it was trusted, "This device" or "Removed" as a tag, the
 * 72 h cash-out wait of a new one as the orange note of `– 27`, and
 * "- Remove" (the small action of `– 25`) on an active one. "Trust this
 * device" when this browser is not one yet.
 */
function DevicesSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t, locale } = useDemoNav();
  const live = useWalletLive();
  const [devices, setDevices] = useState<TrustedDevice[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const load = async () => {
    const res = await api.getDevices();
    if (isRefusal(res)) return setProblem(res.message || t("Something went wrong"));
    setProblem(null);
    setDevices(Array.isArray(res.data) ? res.data : []);
  };

  useEffect(() => {
    if (!open) return;
    setDevices(null);
    load();
  }, [open]);

  const remove = async (id: string) => {
    setBusy(true);
    const res = await api.removeDevice(id);
    setBusy(false);
    if (isRefusal(res)) return setProblem(res.message || t("Something went wrong"));
    await load();
    live?.reload();
  };

  return (
    <FlowSheet
      open={open}
      onClose={onClose}
      icon="qrDark"
      title={t("My devices")}
      testId="wallet-tool-devices"
    >
      <Problem text={problem} />
      {devices === null && !problem && <Para mt={24}>{t("Please wait…")}</Para>}
      {devices?.map((device, i) => {
        const mine = device.device_id === live?.deviceId;
        const active = device.status === "active";
        const waiting =
          active &&
          device.cooling_until &&
          new Date(device.cooling_until).getTime() > Date.now();
        return (
          <div
            key={device.id}
            data-pw={`wallet-tool-device-${device.id}`}
            className="flex flex-col shrink-0"
            style={{ marginTop: i === 0 ? 24 : 16, opacity: active ? 1 : 0.55 }}
          >
            <GreyField
              mt={0}
              label={
                <>
                  {device.label || device.platform}
                  {mine && <RowTag>{t("This device")}</RowTag>}
                  {!active && <RowTag>{t("Removed")}</RowTag>}
                </>
              }
            >
              {`${device.platform} · ${whenText(device.registered_at, locale)}`}
            </GreyField>
            {waiting && (
              <OrangeNote mt={8}>
                {t("For your safety, cash out opens on {date}.").replace(
                  "{date}",
                  whenText(device.cooling_until, locale),
                )}
              </OrangeNote>
            )}
            {active && (
              <SmallAction
                label={`- ${t("Remove")}`}
                disabled={busy}
                onClick={() => remove(device.id)}
                testId={`wallet-tool-device-remove-${device.id}`}
              />
            )}
          </div>
        );
      })}
      <Bottom>
        {live && !live.trusted && (
          <DarkButton
            label={t("Trust this device")}
            onClick={() => {
              onClose();
              live.ready(() => undefined);
            }}
            testId="wallet-tool-devices-trust"
          />
        )}
      </Bottom>
    </FlowSheet>
  );
}

// ---------- Change the PIN (`change_pin` step-up, `POST wallet/pin/change`) ----------

type PinStep = "old" | "new" | "again" | "resetCode" | "resetPin" | "done";

/**
 * Changes the PIN: the current one, then the new one twice. The current PIN
 * verifies a `change_pin` step-up and goes with the change. "Forgot your
 * PIN?" resets it with a WhatsApp code.
 */
function ChangePinSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useDemoNav();
  const [step, setStep] = useState<PinStep>("old");
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [resetUp, setResetUp] = useState<StepUp | null>(null);
  const oldPin = useRef("");
  const newPin = useRef("");
  const code = useRef("");
  const fallback = t("Something went wrong");

  useEffect(() => {
    if (!open) return;
    setStep("old");
    setValue("");
    setProblem(null);
  }, [open]);

  const fail = (refusal: WalletRefusal, back: PinStep) => {
    setProblem(refusal.message || fallback);
    setValue("");
    setStep(back);
  };

  const onOld = (typed: string) => {
    oldPin.current = typed;
    setProblem(null);
    setValue("");
    setStep("new");
  };
  const onNew = (typed: string) => {
    newPin.current = typed;
    setProblem(null);
    setValue("");
    setStep("again");
  };
  const onAgain = async (typed: string) => {
    if (typed !== newPin.current) {
      setProblem(t("The two PINs are not the same"));
      setValue("");
      return setStep("new");
    }
    setBusy(true);
    const res = await changePin(oldPin.current, typed);
    setBusy(false);
    if (isRefusal(res)) {
      if (res.reason === "pin_too_simple") return fail(res, "new");
      return fail(res, "old");
    }
    setStep("done");
  };
  const forgot = async () => {
    setBusy(true);
    const res = await api.startPinReset();
    setBusy(false);
    if (isRefusal(res)) return fail(res, "old");
    setResetUp(res.data);
    setProblem(null);
    setValue("");
    setStep("resetCode");
  };
  const onResetCode = (typed: string) => {
    code.current = typed;
    setValue("");
    setStep("resetPin");
  };
  const onResetPin = async (typed: string) => {
    if (!resetUp) return;
    setBusy(true);
    const res = await resetPin(resetUp, code.current, typed);
    setBusy(false);
    if (isRefusal(res))
      return fail(res, res.reason === "otp_invalid" ? "resetCode" : "resetPin");
    setStep("done");
  };

  const words: Partial<Record<PinStep, DemoKey>> = {
    old: "Enter your current PIN",
    new: "Enter a new PIN",
    again: "Enter your PIN again",
    resetCode: "enter verification code sent to your WhatsApp",
    resetPin: "Enter a new PIN",
  };
  const done: Partial<Record<PinStep, (v: string) => void>> = {
    old: onOld,
    new: onNew,
    again: onAgain,
    resetCode: onResetCode,
    resetPin: onResetPin,
  };

  return (
    <FlowSheet
      open={open}
      onClose={onClose}
      icon="qrDark"
      title={t("Change PIN")}
      testId="wallet-tool-pin"
    >
      {words[step] && (
        <>
          <CodeHead title={t("verification !")} under={t(words[step])} />
          {(step === "new" || step === "resetPin") && (
            <SmallLine color={C.grey}>{t("6 digits that are not easy to guess.")}</SmallLine>
          )}
          <Boxes
            id={`pin-${step}`}
            value={value}
            onChange={setValue}
            onComplete={done[step]}
            busy={busy}
            wrong={!!problem}
          />
          <Problem text={problem} />
          {step === "old" && (
            <button
              type="button"
              data-pw="wallet-tool-pin-forgot"
              disabled={busy}
              onClick={forgot}
              className="shrink-0 self-start cursor-pointer"
              style={{ marginTop: 20, marginLeft: 40, fontSize: 12, color: C.blue }}
            >
              {t("Forgot your PIN?")}
            </button>
          )}
        </>
      )}
      {step === "done" && (
        <>
          <StateBlock icon="shieldSafe" title={t("Your PIN is changed")} />
          <Bottom>
            <BackButton label={t("Done")} onClick={onClose} testId="wallet-tool-pin-done" />
          </Bottom>
        </>
      )}
    </FlowSheet>
  );
}

// ---------- The legal name (`GET wallet/profile`, `GET wallet/profile/legal-name`) ----------

const NAME_STATUS: Record<LegalNameStatus, DemoKey> = {
  none: "Not set",
  self_declared: "Written by you",
  counter_verified: "Checked at a counter",
  admin_verified: "Checked by Trydos",
};

/**
 * The legal name: masked, with its state and its script. "Show full name"
 * reads the full name (the server logs each time). With no name yet, "Add
 * your legal name" opens the setup's name step.
 */
function LegalNameSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useDemoNav();
  const live = useWalletLive();
  const [full, setFull] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const profile = live?.profile;

  useEffect(() => {
    if (!open) return;
    setFull(null);
    setProblem(null);
  }, [open]);

  const reveal = async () => {
    setBusy(true);
    const res = await api.revealLegalName();
    setBusy(false);
    if (isRefusal(res)) return setProblem(res.message || t("Something went wrong"));
    setFull(res.data.legal_name);
  };

  return (
    <FlowSheet
      open={open}
      onClose={onClose}
      icon="qrDark"
      title={t("My legal name")}
      testId="wallet-tool-name"
    >
      {/* The name field of Wallet Info (`Home Page – 23`): its eye shows the full name. */}
      <GreyField
        mt={24}
        label={t("Full name (Exact ID)")}
        mark={
          profile?.legal_name_locked && full === null
            ? { onClick: busy ? undefined : reveal, testId: "wallet-tool-name-reveal" }
            : undefined
        }
        testId="wallet-tool-name-value"
      >
        {full ?? profile?.legal_name_masked ?? ""}
      </GreyField>
      <GreyField label={t("Status")} testId="wallet-tool-name-status">
        {/* A `<bdi>`: "تم التحقق منه من Trydos" keeps its word order. */}
        <bdi>{t(NAME_STATUS[profile?.legal_name_status ?? "none"] ?? "Not set")}</bdi>
      </GreyField>
      {profile?.legal_name_script && (
        <GreyField label={t("Script")} testId="wallet-tool-name-script">
          {t(profile.legal_name_script === "arabic" ? "Arabic letters" : "Latin letters")}
        </GreyField>
      )}
      <GreyField label={t("Trydos client ID")} testId="wallet-tool-name-client">
        {profile?.client_number_display ?? ""}
      </GreyField>
      <Problem text={problem} />
      <Bottom>
        {!profile?.legal_name_locked && (
          <DarkButton
            label={t("Add your legal name")}
            onClick={() => {
              onClose();
              live?.setupName();
            }}
            testId="wallet-tool-name-add"
          />
        )}
      </Bottom>
    </FlowSheet>
  );
}
