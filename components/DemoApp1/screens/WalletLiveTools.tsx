"use client";

import React, { useEffect, useRef, useState } from "react";
import { useDemoNav } from "../Demo1Shell";
import { C, fill } from "../demo1Layout";
import { MenuRow, Txt } from "../ui";
import type { XdIconName } from "../../DemoApp/xdIcons";
import type { DemoKey } from "../../DemoApp/demoKeys";
import type { WalletCurrency } from "../../DemoApp/demoWallet";
import { SheetButton, Tab, WithBank } from "./WalletCashOutSheet";
import {
  Actions,
  Boxes,
  CASH_OUT_WORDS,
  FlowSheet,
  Heading,
  InfoRow,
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
 * history (`include_legacy`), then the menu of the wallet's own pages.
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
      <div
        className="flex shrink-0 items-center"
        style={{ marginTop: 12, marginInline: 12, gap: 8 }}
      >
        {live.hasMore(currency) && (
          <SmallButton
            label={t("Load more")}
            onClick={busy ? undefined : more}
            testId="wallet-statement-more"
          />
        )}
        <SmallButton
          label={t(live.legacy ? "Hide old history" : "Show old history")}
          onClick={() => live.setLegacy(!live.legacy)}
          testId="wallet-statement-legacy"
        />
      </div>

      <Txt size={11} weight="medium" ml={24} mt={24}>
        {t("Wallet settings")}
      </Txt>
      {MENU.map((row, i) => (
        <MenuRow
          key={row.tool}
          mt={i === 0 ? 12 : 4}
          icon={row.icon}
          iconSize={row.size}
          label={bank(row.label)}
          textX={66}
          testId={`wallet-menu-${row.tool}`}
          onClick={() =>
            row.tool === "link" ? live.openLink() : live.openTool(row.tool)
          }
        />
      ))}
      <div className="shrink-0" style={{ height: 40 }} />
    </div>
  );
}

/** A small grey button, 32 tall: "Load more", "Show old history". */
function SmallButton({
  label,
  onClick,
  testId,
}: {
  label: string;
  onClick?: () => void;
  testId: string;
}) {
  return (
    <button
      type="button"
      data-pw={testId}
      onClick={onClick}
      className="shrink-0 cursor-pointer"
      style={{
        height: 32,
        padding: "0 14px",
        borderRadius: 10,
        background: C.field,
        border: `1px solid ${C.line}`,
        fontSize: 12,
        color: onClick ? C.ink : C.hint,
      }}
    >
      {label}
    </button>
  );
}

/** A grey box 12 px from both edges, as a statement line. */
function Card({
  children,
  mt = 8,
  onClick,
  muted = false,
  testId,
}: {
  children: React.ReactNode;
  mt?: number;
  onClick?: () => void;
  muted?: boolean;
  testId: string;
}) {
  return (
    <div
      data-pw={testId}
      role={onClick ? "button" : undefined}
      tabIndex={onClick ? 0 : undefined}
      onClick={onClick}
      onKeyDown={(e) => {
        if (onClick && (e.key === "Enter" || e.key === " ")) onClick();
      }}
      className={`flex flex-col shrink-0 ${onClick ? "cursor-pointer" : ""}`}
      style={{
        marginTop: mt,
        marginInline: 20,
        borderRadius: 15,
        background: C.card,
        border: `1px solid ${C.line}`,
        padding: "10px 12px",
        opacity: muted ? 0.55 : 1,
      }}
    >
      {children}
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

/**
 * The ways to cash in and to cash out, as the backend lists them: each tile
 * with its words and its state, and each of its channels with its limits,
 * its fee, and whether it can be used now (`usable`).
 */
function MethodsSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useDemoNav();
  const [direction, setDirection] = useState<MethodDirection>("cash_in");
  const [tiles, setTiles] = useState<WalletMethod[] | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    let gone = false;
    setTiles(null);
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

  const fee = (channel: WalletChannel) =>
    channel.fee_type === "none" || !channel.fee
      ? t("No fee")
      : channel.fee_type === "percent"
        ? `${t("Fee")} ${formatAmount(channel.fee)}%`
        : `${t("Fee")} ${formatAmount(channel.fee)} ${METHODS_CURRENCY}`;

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
          ml={4}
          onClick={() => setDirection("cash_out")}
          testId="wallet-tool-methods-out"
        >
          {t("Cash Out")}
        </Tab>
      </div>
      <Problem text={problem} />
      {tiles === null && !problem && <Para mt={24}>{t("Please wait…")}</Para>}
      {tiles?.map((tile) => (
        <Card key={tile.code} mt={12} testId={`wallet-tool-method-${tile.code}`}>
          <div className="flex items-center">
            <Txt size={14} weight="medium">
              {tile.name}
            </Txt>
            {tile.status === "coming_soon" ? (
              <Tag text={t("Soon available")} color={C.grey} />
            ) : tile.badge ? (
              <Tag text={tile.badge} color={C.purple} />
            ) : null}
          </div>
          {(tile.tagline || tile.description) && (
            <Txt size={12} color={C.grey} mt={4}>
              {tile.tagline || tile.description}
            </Txt>
          )}
          {tile.channels?.map((channel) => (
            <div
              key={channel.code}
              data-pw={`wallet-tool-channel-${channel.code}`}
              data-usable={channel.usable ? "true" : "false"}
              className="flex flex-col"
              style={{
                marginTop: 8,
                paddingTop: 8,
                borderTop: `1px solid ${C.line}`,
                opacity: channel.usable ? 1 : 0.5,
              }}
            >
              <div className="flex items-center">
                <Txt size={13} weight="medium">
                  {channel.code.split("_").join(" ")}
                </Txt>
                {!channel.usable && <Tag text={t("Not available")} color={C.grey} />}
              </div>
              <Txt size={12} color={C.grey} mt={2}>
                {[
                  limits(channel) && `${limits(channel)} ${METHODS_CURRENCY}`,
                  fee(channel),
                  channel.whole_units_only ? t("Whole amounts only") : "",
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </Txt>
            </div>
          ))}
        </Card>
      ))}
      <div className="shrink-0" style={{ height: 24 }} />
    </FlowSheet>
  );
}

/** A small tag after a title. */
function Tag({ text, color }: { text: string; color: string }) {
  return (
    <span
      className="shrink-0"
      style={{
        marginInlineStart: 8,
        padding: "1px 8px",
        borderRadius: 8,
        border: `1px solid ${color}`,
        color,
        fontSize: 10,
      }}
    >
      {text}
    </span>
  );
}

// ---------- The cash-out history (`GET wallet/cash-out`) ----------

/** Every cash-out, newest first, page by page. A tap opens its state. */
function HistorySheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t, locale } = useDemoNav();
  const live = useWalletLive();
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
        <Card
          key={item.reference}
          mt={i === 0 ? 24 : 8}
          onClick={() => live?.showCashOut(item)}
          testId={`wallet-tool-history-${item.reference}`}
        >
          <div className="flex items-center">
            <Txt size={14} style={{ whiteSpace: "pre" }}>
              <span className="font-bold">{formatAmount(item.amount)}</span>
              {` ${item.currency_code}`}
            </Txt>
            <Txt size={11} color={C.grey} className="ml-auto">
              {whenText(item.created_at, locale)}
            </Txt>
          </div>
          <Txt
            size={12}
            mt={4}
            color={item.status === "paid" ? C.purple : C.grey}
          >
            <WithBank text={t(CASH_OUT_WORDS[item.status] ?? "Processing…")} />
          </Txt>
          <Txt size={11} color={C.grey} mt={2}>
            {`${t("Reference")} ${item.reference}`}
          </Txt>
        </Card>
      ))}
      <Actions>
        {items && items.length < total && (
          <SheetButton
            label={t("Load more")}
            fill={busy ? C.hint : C.inkSoft}
            onClick={busy ? undefined : () => load(page + 1)}
            testId="wallet-tool-history-more"
          />
        )}
      </Actions>
    </FlowSheet>
  );
}

// ---------- The trusted devices (`GET` / `DELETE wallet/devices`) ----------

/**
 * Every device, newest first: this browser marked, the 72 h cash-out wait of
 * a new one, "Remove" on an active one, and "Trust this device" when this
 * browser is not one yet.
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
          <Card
            key={device.id}
            mt={i === 0 ? 24 : 8}
            muted={!active}
            testId={`wallet-tool-device-${device.id}`}
          >
            <div className="flex items-center">
              <Txt size={14} weight="medium">
                {device.label || device.platform}
              </Txt>
              {mine && <Tag text={t("This device")} color={C.purple} />}
              {!active && <Tag text={t("Removed")} color={C.grey} />}
              {active && (
                <button
                  type="button"
                  data-pw={`wallet-tool-device-remove-${device.id}`}
                  disabled={busy}
                  onClick={() => remove(device.id)}
                  className="shrink-0 cursor-pointer"
                  style={{ marginInlineStart: "auto", color: C.red, fontSize: 13 }}
                >
                  {t("Remove")}
                </button>
              )}
            </div>
            <Txt size={11} color={C.grey} mt={4}>
              {`${device.platform} · ${whenText(device.registered_at, locale)}`}
            </Txt>
            {waiting && (
              <Txt size={11} color={C.orange} mt={2}>
                {t("For your safety, cash out opens on {date}.").replace(
                  "{date}",
                  whenText(device.cooling_until, locale),
                )}
              </Txt>
            )}
          </Card>
        );
      })}
      <Actions>
        {live && !live.trusted && (
          <SheetButton
            label={t("Trust this device")}
            fill={C.purple}
            onClick={() => {
              onClose();
              live.ready(() => undefined);
            }}
            testId="wallet-tool-devices-trust"
          />
        )}
      </Actions>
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
          <Heading>{t("verification !")}</Heading>
          <Txt size={16} weight="medium" ml={40} mt={12}>
            {t(words[step])}
          </Txt>
          {(step === "new" || step === "resetPin") && (
            <Para mt={8} color={C.grey}>
              {t("6 digits that are not easy to guess.")}
            </Para>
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
              className="shrink-0 self-center cursor-pointer"
              style={{ marginTop: 20, fontSize: 14, color: C.blue }}
            >
              {t("Forgot your PIN?")}
            </button>
          )}
        </>
      )}
      {step === "done" && (
        <>
          <Heading>{t("Your PIN is changed")}</Heading>
          <Actions>
            <SheetButton
              label={t("Done")}
              fill={C.inkSoft}
              onClick={onClose}
              testId="wallet-tool-pin-done"
            />
          </Actions>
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
      <InfoRow mt={24} label={t("Full name (Exact ID)")} testId="wallet-tool-name-value">
        {full ?? profile?.legal_name_masked ?? "—"}
      </InfoRow>
      <InfoRow label={t("Status")} testId="wallet-tool-name-status">
        {t(NAME_STATUS[profile?.legal_name_status ?? "none"] ?? "Not set")}
      </InfoRow>
      {profile?.legal_name_script && (
        <InfoRow label={t("Script")} testId="wallet-tool-name-script">
          {t(profile.legal_name_script === "arabic" ? "Arabic letters" : "Latin letters")}
        </InfoRow>
      )}
      <InfoRow label={t("Trydos client ID")} testId="wallet-tool-name-client">
        {profile?.client_number_display ?? "—"}
      </InfoRow>
      <Problem text={problem} />
      <Actions>
        {profile?.legal_name_locked ? (
          full === null && (
            <SheetButton
              label={t("Show full name")}
              fill={busy ? C.hint : C.inkSoft}
              onClick={busy ? undefined : reveal}
              testId="wallet-tool-name-reveal"
            />
          )
        ) : (
          <SheetButton
            label={t("Add your legal name")}
            fill={C.purple}
            onClick={() => {
              onClose();
              live?.setupName();
            }}
            testId="wallet-tool-name-add"
          />
        )}
      </Actions>
    </FlowSheet>
  );
}
