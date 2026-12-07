"use client";

import React, { useEffect, useRef, useState } from "react";
import RdbPinInputs from "components/Login/Enhanced/ui/RdbPinInputs";
import CustomQRCode from "components/Login/Enhanced/ui/CustomQRCode";
import { useDemoNav } from "../Demo1Shell";
import { NATIVE_WALLET_KEYBOARD } from "../../DemoApp/demoKeyboard";
import { C, SHEET, UNDER_BAR, fill, gapTo, lineBox, textBottom } from "../demo1Layout";
import { Field, FieldInput, Sheet, Txt, Under, fromCentre, useCanvasEnd } from "../ui";
import type { XdIconName } from "../../DemoApp/xdIcons";
import type { DemoKey } from "../../DemoApp/demoKeys";
import {
  Brand,
  Recipient,
  SheetButton,
  SheetTitle,
  Tab,
  WithBank,
} from "./WalletCashOutSheet";
import { WALLET_BRAND, type WalletBalance } from "../../DemoApp/demoWallet";
import { moreThan } from "../useWalletData";
import { useWalletLive } from "../walletLiveContext";
import * as api from "services/wallet/core/api";
import { formatAmount, isAmount } from "services/wallet/core/money";
import {
  registerThisDevice,
  resetPin,
  setFirstPin,
  verifyStepUp,
} from "services/wallet/core/stepUp";
import {
  isRefusal,
  type CashIn,
  type CashOut,
  type CashOutStepUpPayload,
  type CodeSent,
  type RdbLink,
  type StepUp,
  type StepUpAction,
  type TrustedDevice,
  type WalletProfile,
  type WalletRefusal,
} from "services/wallet/core/types";

/**
 * The sheets of the wallet's real flows (trydos-wallet-app-integration.md):
 * the first-use setup, the approval of one action with the PIN (a step-up),
 * the top-up code from RDB (S2), the RDB link, and a cash-out to RDB (S5).
 *
 * The XD file draws none of these steps, so they are built from the wallet
 * sheets' own parts: the sheet from y 90 with its 50 px corners, the title
 * row and the brand, the code boxes of the withdrawal request
 * (`RdbPinInputs`), the 60 px buttons and the grey fields. They open over the
 * Cash In and Cash Out sheets (`Z`).
 */

/** The sheets' top, as every wallet step after the first. */
const TOP = 90;
/** Over the Cash In and Cash Out sheets. */
const Z = 45;
/** The message sheet lies over every other one. */
const Z_MESSAGE = 50;

/** The end of the head: the brand's line under the title. */
const HEAD_END = 180 + 6;

/** Seconds left until `iso`, never under 0. */
const secondsTo = (iso: string | null | undefined, now: number) =>
  iso ? Math.max(0, Math.floor((new Date(iso).getTime() - now) / 1000)) : 0;

/** "29:59". */
const clock = (seconds: number) =>
  `${String(Math.floor(seconds / 60)).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`;

/** A date and time in the page's language, for "on …" lines. */
export const whenText = (iso: string | null | undefined, locale: string) => {
  if (!iso) return "";
  const language = locale.split("-")[1] || "en";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleString(language, {
    day: "numeric",
    month: "long",
    hour: "2-digit",
    minute: "2-digit",
  });
};

/** The time now, once a second while `on`. */
function useNow(on: boolean) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!on) return;
    // The sheets are mounted with the page: start from the time they open.
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [on]);
  return now;
}

/**
 * Runs `step` every `ms` while `on`. `step` answers true to stop. One run at
 * a time: the next waits for the last answer.
 */
function usePoll(step: () => Promise<boolean>, ms: number, on: boolean) {
  const latest = useRef(step);
  latest.current = step;
  useEffect(() => {
    if (!on) return;
    let stop = false;
    let timer: ReturnType<typeof setTimeout>;
    const tick = async () => {
      if (stop) return;
      const done = await latest.current().catch(() => false);
      if (!stop && !done) timer = setTimeout(tick, ms);
    };
    timer = setTimeout(tick, ms);
    return () => {
      stop = true;
      clearTimeout(timer);
    };
  }, [on, ms]);
}

/** One of the flows' sheets: the title row, the brand, and the part that scrolls. */
export function FlowSheet({
  open,
  onClose,
  icon,
  title,
  testId,
  children,
  z = Z,
}: {
  open: boolean;
  onClose: () => void;
  icon: XdIconName;
  title: string;
  testId: string;
  children: React.ReactNode;
  z?: number;
}) {
  const end = useCanvasEnd(open);
  return (
    <Sheet
      open={open}
      onClose={onClose}
      y={TOP}
      radius={SHEET.radiusWallet}
      fit
      z={z}
      testId={testId}
    >
      <div
        className="flex flex-col shrink-0"
        style={{ height: Math.min(930, end) - (TOP + 13) + UNDER_BAR }}
      >
        <SheetTitle top={TOP} icon={icon} mark="dollarDark" label={title} />
        <Brand size={24} mt={gapTo(TOP + 24 + lineBox(24), 180, 24)} />
        <Under testId={`${testId}-under`}>{children}</Under>
      </div>
    </Sheet>
  );
}

/** A 14 px paragraph, 40 px from both edges. */
export function Para({
  children,
  mt = 16,
  color = C.ink,
  testId,
}: {
  children: React.ReactNode;
  mt?: number;
  color?: string;
  testId?: string;
}) {
  return (
    <p
      data-pw={testId}
      className="shrink-0 font-normal"
      style={{
        marginTop: mt,
        marginInline: 40,
        fontSize: 14,
        lineHeight: "20px",
        color,
      }}
    >
      {children}
    </p>
  );
}

/** A 30 px Bold title, as "verification !" on the withdrawal request. */
export function Heading({ children, mt = 32 }: { children: React.ReactNode; mt?: number }) {
  return (
    <Txt size={30} weight="bold" ml={40} mt={mt} as="h2">
      {children}
    </Txt>
  );
}

/** The red line under the code boxes, for a refusal. */
export function Problem({ text }: { text: string | null }) {
  if (!text) return null;
  return (
    <Para mt={12} color={C.red} testId="wallet-flow-problem">
      {text}
    </Para>
  );
}

/** The six code boxes, centred as on the withdrawal request. */
export function Boxes({
  id,
  value,
  onChange,
  onComplete,
  busy,
  wrong,
}: {
  id: string;
  value: string;
  onChange: (v: string) => void;
  onComplete: (v: string) => void;
  busy: boolean;
  wrong: boolean;
}) {
  return (
    <div
      key={id}
      data-pw={`wallet-flow-boxes-${id}`}
      className="shrink-0"
      style={{ marginLeft: fromCentre(20, 430), marginTop: 28 }}
    >
      <RdbPinInputs
        value={value}
        disableCustomKeypad={NATIVE_WALLET_KEYBOARD}
        onChange={onChange}
        onComplete={onComplete}
        disabled={busy}
        isValidPin={wrong ? "notvalid" : ""}
      />
    </div>
  );
}

/** The buttons at the end of a step, 35 px above the board's end. */
export function Actions({ children }: { children: React.ReactNode }) {
  return (
    <div
      className="flex flex-col shrink-0 mt-auto"
      style={{ paddingTop: 24, paddingBottom: 35, gap: 8 }}
    >
      {children}
    </div>
  );
}

/** A grey field with a label and a value, as the recipient fields. */
export function InfoRow({
  label,
  children,
  mt = 8,
  testId,
}: {
  label: string;
  children: React.ReactNode;
  mt?: number;
  testId: string;
}) {
  return (
    <div
      data-pw={testId}
      className="flex flex-col shrink-0"
      style={{
        marginTop: mt,
        marginInline: 20,
        minHeight: 55,
        borderRadius: 15,
        background: C.card,
        padding: "8px 12px 8px",
      }}
    >
      <Txt size={12} color={C.grey}>
        {label}
      </Txt>
      <Txt size={14} mt={4} style={{ overflowWrap: "anywhere" }}>
        {children}
      </Txt>
    </div>
  );
}

/** A big code, spaced, centred: the top-up's and the link's. */
function BigCode({ code, testId }: { code: string; testId: string }) {
  return (
    <Txt
      center
      size={30}
      weight="bold"
      mt={24}
      data-pw={testId}
      style={{ letterSpacing: 4, direction: "ltr" }}
    >
      {code}
    </Txt>
  );
}

/** A QR code, 232 px, centred. */
function Qr({ value, testId }: { value: string; testId: string }) {
  return (
    <div
      data-pw={testId}
      className="flex justify-center shrink-0"
      style={{ marginTop: 20 }}
    >
      <CustomQRCode value={value} size={232} />
    </div>
  );
}

// ---------- The account rows of "From My rdb" and "To My rdb" ----------

/**
 * The three rows of the "From My rdb" and "To My rdb" tabs, with the real
 * values: the RDB link (a tap opens the link screen), the shopper's phone,
 * and the name (the RDB account's, or the legal name). In the places the
 * file draws the client ID, phone and name fields (y 245, 304 and 363).
 */
export function LiveBankRows({ testId }: { testId: string }) {
  const live = useWalletLive();
  const { t } = useDemoNav();
  if (!live) return null;
  const link = live.link;
  const state =
    link?.status === "active"
      ? link.masked_name || t("Linked")
      : link?.status === "pending"
        ? t("Waiting for approval")
        : t("Not linked");
  return (
    <>
      <div
        role="button"
        tabIndex={0}
        onClick={live.openLink}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") live.openLink();
        }}
        className="flex flex-col shrink-0 cursor-pointer"
        data-pw={`${testId}-link`}
      >
        <Recipient
          mt={245 - (213 + 28)}
          label={<WithBank text={t("{bank} account")} />}
          testId={`${testId}-account`}
        >
          <span className="font-medium" style={{ color: link ? C.ink : C.blue }}>
            {state}
          </span>
        </Recipient>
      </div>
      <Recipient
        mt={304 - (245 + 55)}
        label={<WithBank text={t("{bank} client phone number")} />}
        testId={`${testId}-phone`}
      >
        <bdi dir="ltr">{live.profile?.phone_masked ?? ""}</bdi>
      </Recipient>
      <Recipient
        mt={4}
        label={<WithBank text={t("{bank} client Full name (Exact ID)")} />}
        testId={`${testId}-name`}
      >
        {link?.masked_name ?? live.profile?.legal_name_masked ?? ""}
      </Recipient>
    </>
  );
}

/** The line a tab shows in place of a way that is not open yet. */
export function SoonLine({ testId }: { testId: string }) {
  const { t } = useDemoNav();
  return (
    <Txt center size={14} mt={60} color={C.grey} data-pw={testId}>
      {t("Soon available")}
    </Txt>
  );
}

// ---------- The cash-out form of the real wallet ----------

/** The sheet's top on the form step, as `Home Page – 35`. */
const FORM_TOP = 90;

/**
 * The Cash Out form of the real wallet (`Home Page – 35`, `– 36`): the two
 * tabs, and on "To My rdb" the account rows, the amount and "Withdrawal To
 * rdb". The amount may not be more than `available_for_cash_out`. "Cash
 * Withdrawal" (at a counter) is not open yet.
 *
 * The amount is typed with the phone's own keyboard (`inputMode`), as the
 * profile forms do.
 */
export function LiveCashOutForm({ balance }: { balance: WalletBalance }) {
  const { t } = useDemoNav();
  const live = useWalletLive();
  const [tab, setTab] = useState<"cash" | "bank">("bank");
  const [amount, setAmount] = useState("");
  if (!live) return null;
  const max = live.cashOutMax(balance.currency);
  const typed = isAmount(amount);
  const short = typed && moreThan(amount, max);
  const ready = typed && !short && !live.busy;
  const withBank = (key: DemoKey) => t(key).split("{bank}").join(WALLET_BRAND.bank);

  return (
    <>
      <SheetTitle
        top={FORM_TOP}
        icon="cashOutBig"
        mark={balance.mark}
        label={t("Cash Out")}
      />
      <Brand size={24} mt={gapTo(FORM_TOP + 24 + lineBox(24), 180, 24)} />
      <div
        className="flex shrink-0"
        style={{
          marginTop: 213 - textBottom(180, 24),
          marginLeft: 20,
          width: fill(20),
        }}
      >
        <Tab
          chosen={tab === "cash"}
          fill={C.field}
          onClick={() => setTab("cash")}
          testId="wallet-cash-out-tab-cash"
        >
          {t("Cash Withdrawal")}
        </Tab>
        <Tab
          chosen={tab === "bank"}
          fill={C.card}
          ml={4}
          onClick={() => setTab("bank")}
          testId="wallet-cash-out-tab-bank"
        >
          <WithBank text={t("To My {bank}")} />
        </Tab>
      </div>
      <Under testId="wallet-cash-out-form-under" minHeight={930 - (213 + 28)}>
        {tab === "bank" ? (
          <>
            <LiveBankRows testId="wallet-cash-out-bank" />
            <Field
              mt={422 - (363 + 55)}
              ml={20}
              w={fill(20)}
              label={
                short
                  ? t("Your Balance is insufficient")
                  : withBank("Enter withdrawal amount to your {bank}")
              }
              editing
              testId="wallet-cash-out-amount"
            >
              <FieldInput
                value={amount}
                placeholder="0"
                inputMode="decimal"
                onChange={(v) => setAmount(v.replace(/[^0-9.]/g, ""))}
                editing
                color={short ? C.orange : C.ink}
                testId="wallet-cash-out-amount-input"
              />
            </Field>
            <Txt
              size={12}
              ml={32}
              mt={8}
              color={short ? C.orange : C.grey}
              data-pw="wallet-cash-out-available"
              style={{ whiteSpace: "pre" }}
            >
              {`${t("Available")} `}
              <span className="font-medium">{formatAmount(max)}</span>
              {` ${balance.code}`}
            </Txt>
            <div
              className="flex flex-col shrink-0 mt-auto"
              style={{ paddingTop: 8, paddingBottom: 930 - 895 }}
            >
              <SheetButton
                label={<WithBank text={t("Withdrawal To {bank}")} />}
                fill={ready ? C.inkSoft : C.hint}
                onClick={
                  ready ? () => live.cashOut(amount, balance.currency) : undefined
                }
                testId="wallet-cash-out-send"
              />
            </div>
          </>
        ) : (
          <SoonLine testId="wallet-cash-out-cash-soon" />
        )}
      </Under>
    </>
  );
}

// ---------- A message ----------

/** A short sheet with one message and "Close". */
export function MessageSheet({
  open,
  text,
  onClose,
}: {
  open: boolean;
  text: string;
  onClose: () => void;
}) {
  const { t } = useDemoNav();
  return (
    <FlowSheet
      open={open}
      onClose={onClose}
      icon="qrDark"
      title={t("Wallet")}
      testId="wallet-flow-message"
      z={Z_MESSAGE}
    >
      <Para mt={40} testId="wallet-flow-message-text">
        {text}
      </Para>
      <Actions>
        <SheetButton
          label={t("Close")}
          fill={C.inkSoft}
          onClick={onClose}
          testId="wallet-flow-message-close"
        />
      </Actions>
    </FlowSheet>
  );
}

// ---------- First use: the legal name and this device ----------

type SetupStep = "name" | "device" | "code" | "devices" | "trusted";

/**
 * The first use, before an action that needs it (a link, a cash-out): the
 * legal name, then this browser as a trusted device (a code on WhatsApp).
 * Each step shows only when it is missing. `onDone` runs when both are there.
 */
export function SetupSheet({
  open,
  needName,
  needDevice,
  devices,
  onProfile,
  onDone,
  onClose,
}: {
  open: boolean;
  needName: boolean;
  needDevice: boolean;
  devices: TrustedDevice[];
  onProfile: (profile: WalletProfile) => void;
  /** Both steps are done; `coolingUntil` when a device was just added. */
  onDone: (coolingUntil: string | null) => void;
  onClose: () => void;
}) {
  const { t, locale } = useDemoNav();
  const first: SetupStep = needName ? "name" : "device";
  const [step, setStep] = useState<SetupStep>(first);
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [sent, setSent] = useState<CodeSent | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [cooling, setCooling] = useState<string | null>(null);
  const [list, setList] = useState<TrustedDevice[]>(devices);
  const fallback = t("Something went wrong");

  useEffect(() => {
    if (!open) return;
    setStep(first);
    setName("");
    setCode("");
    setSent(null);
    setProblem(null);
    setCooling(null);
    setList(devices);
    // Once per opening.
  }, [open]);

  const say = (refusal: WalletRefusal) => setProblem(refusal.message || fallback);

  const saveName = async () => {
    setBusy(true);
    setProblem(null);
    const res = await api.setLegalName(name.trim());
    setBusy(false);
    if (isRefusal(res)) return say(res);
    onProfile(res.data);
    if (needDevice) setStep("device");
    else onDone(null);
  };

  const sendCode = async () => {
    setBusy(true);
    setProblem(null);
    const res = await api.startDeviceRegistration();
    setBusy(false);
    if (isRefusal(res)) {
      if (res.reason === "device_limit") {
        const all = await api.getDevices();
        if (all.ok) setList(all.data);
        setStep("devices");
      }
      return say(res);
    }
    setSent(res.data);
    setCode("");
    setStep("code");
  };

  const register = async (otp: string) => {
    if (!sent) return;
    setBusy(true);
    setProblem(null);
    const res = await registerThisDevice(sent, otp);
    setBusy(false);
    if (isRefusal(res)) {
      setCode("");
      if (res.reason === "step_up_invalid" || res.reason === "step_up_expired")
        setStep("device");
      return say(res);
    }
    setCooling(res.data.cooling_until);
    setStep("trusted");
  };

  const remove = async (id: string) => {
    setBusy(true);
    const res = await api.removeDevice(id);
    setBusy(false);
    if (isRefusal(res)) return say(res);
    setList((now) => now.filter((d) => d.id !== id));
    setProblem(null);
    setStep("device");
  };

  return (
    <FlowSheet
      open={open}
      onClose={onClose}
      icon="qrDark"
      title={t("Wallet")}
      testId="wallet-flow-setup"
    >
      {step === "name" && (
        <>
          <Heading>{t("Your legal name")}</Heading>
          <Para>
            {t("Write your full name exactly as it is on your ID. You cannot change it later.")}
          </Para>
          <Field
            mt={20}
            ml={20}
            label={t("Full name (Exact ID)")}
            editing
            testId="wallet-flow-legal-name"
          >
            <FieldInput
              value={name}
              placeholder={t("Full name (Exact ID)")}
              onChange={setName}
              editing
              testId="wallet-flow-legal-name-input"
            />
          </Field>
          <Problem text={problem} />
          <Actions>
            <SheetButton
              label={t("Save")}
              fill={busy || name.trim().split(/\s+/).length < 2 ? C.hint : C.purple}
              onClick={
                busy || name.trim().split(/\s+/).length < 2 ? undefined : saveName
              }
              testId="wallet-flow-legal-name-save"
            />
          </Actions>
        </>
      )}

      {step === "device" && (
        <>
          <Heading>{t("Trust this device")}</Heading>
          <Para>
            {t("To keep your money safe, we send a code to your WhatsApp to trust this device.")}
          </Para>
          <Problem text={problem} />
          <Actions>
            <SheetButton
              label={t("Send code")}
              fill={busy ? C.hint : C.purple}
              onClick={busy ? undefined : sendCode}
              testId="wallet-flow-device-send"
            />
          </Actions>
        </>
      )}

      {step === "code" && (
        <>
          <Heading>{t("verification !")}</Heading>
          <Para>{t("enter verification code sent to your WhatsApp")}</Para>
          <Boxes
            id="device-code"
            value={code}
            onChange={setCode}
            onComplete={register}
            busy={busy}
            wrong={!!problem}
          />
          <Problem text={problem} />
        </>
      )}

      {step === "devices" && (
        <>
          <Heading>{t("Your devices")}</Heading>
          <Problem text={problem} />
          {list
            .filter((d) => d.status === "active")
            .map((d) => (
              <div
                key={d.id}
                data-pw={`wallet-flow-device-${d.id}`}
                className="flex items-center shrink-0"
                style={{
                  marginTop: 8,
                  marginInline: 20,
                  minHeight: 55,
                  borderRadius: 15,
                  background: C.card,
                  padding: "0 12px",
                }}
              >
                <div className="flex flex-col">
                  <Txt size={14} weight="medium">
                    {d.label || d.platform}
                  </Txt>
                  <Txt size={11} color={C.grey}>
                    {whenText(d.registered_at, locale)}
                  </Txt>
                </div>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => remove(d.id)}
                  className="shrink-0 cursor-pointer"
                  style={{ marginInlineStart: "auto", color: C.red, fontSize: 14 }}
                >
                  {t("Remove")}
                </button>
              </div>
            ))}
        </>
      )}

      {step === "trusted" && (
        <>
          <Heading>{t("This device is trusted")}</Heading>
          {cooling && (
            <Para testId="wallet-flow-device-cooling">
              {t("For your safety, cash out opens on {date}.").replace(
                "{date}",
                whenText(cooling, locale),
              )}
            </Para>
          )}
          <Actions>
            <SheetButton
              label={t("Continue")}
              fill={C.purple}
              onClick={() => onDone(cooling)}
              testId="wallet-flow-device-continue"
            />
          </Actions>
        </>
      )}
    </FlowSheet>
  );
}

// ---------- The approval of one action (a step-up) ----------

type ApproveStep =
  | "starting"
  | "pin"
  | "otp"
  | "create"
  | "confirm"
  | "resetCode"
  | "resetPin"
  | "failed";

export type ApproveRequest = {
  action: StepUpAction;
  payload?: CashOutStepUpPayload;
  /** The sheet's title. */
  title: DemoKey;
};

/**
 * Approves one exact action: starts the step-up, asks for the PIN (and the
 * WhatsApp code when the step-up asks for one), signs with this browser's
 * key and verifies. `onApproved` gets the verified `step_up_id`.
 *
 * With no PIN yet (`pin_not_set`) it asks for a new PIN twice, sets it, and
 * approves with it. "Forgot your PIN?" resets it with a WhatsApp code.
 */
export function ApproveSheet({
  request,
  onApproved,
  onClose,
}: {
  request: ApproveRequest | null;
  onApproved: (stepUpId: string) => void;
  onClose: () => void;
}) {
  const { t } = useDemoNav();
  const open = request !== null;
  const [step, setStep] = useState<ApproveStep>("starting");
  const [stepUp, setStepUp] = useState<StepUp | null>(null);
  const [resetUp, setResetUp] = useState<StepUp | null>(null);
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  /** The PIN typed or just made, for the step after it. */
  const pin = useRef("");
  const otp = useRef("");
  const fallback = t("Something went wrong");

  const fail = (refusal: WalletRefusal, back: ApproveStep) => {
    setProblem(refusal.message || fallback);
    setValue("");
    setStep(back);
  };

  /** Starts a new step-up; with `withPin`, verifies it with that PIN at once. */
  const start = async (withPin?: string) => {
    if (!request) return;
    setBusy(true);
    setStep("starting");
    const res = await api.startStepUp(request.action, request.payload);
    setBusy(false);
    if (isRefusal(res)) return fail(res, "failed");
    setStepUp(res.data);
    setValue("");
    if (withPin) {
      pin.current = withPin;
      if (res.data.requires.includes("otp")) setStep("otp");
      else await verify(res.data, withPin, "");
      return;
    }
    setStep("pin");
  };

  useEffect(() => {
    if (!open) return;
    setProblem(null);
    pin.current = "";
    otp.current = "";
    start();
    // Once per request.
  }, [request]);

  const verify = async (up: StepUp, withPin: string, withOtp: string) => {
    setBusy(true);
    const res = await verifyStepUp(up, {
      pin: withPin,
      ...(withOtp ? { otp: withOtp } : {}),
    });
    setBusy(false);
    if (!isRefusal(res)) {
      onApproved(up.step_up_id);
      return;
    }
    switch (res.reason) {
      case "pin_invalid":
      case "pin_locked":
        return fail(res, "pin");
      case "otp_invalid":
        return fail(res, "otp");
      case "pin_not_set":
        setProblem(null);
        setValue("");
        return setStep("create");
      case "step_up_expired":
      case "step_up_invalid":
        setProblem(res.message || fallback);
        return start();
      default:
        return fail(res, "failed");
    }
  };

  const onPin = (typed: string) => {
    if (!stepUp) return;
    setProblem(null);
    pin.current = typed;
    if (stepUp.requires.includes("otp")) {
      setValue("");
      setStep("otp");
    } else verify(stepUp, typed, "");
  };

  const onOtp = (typed: string) => {
    if (!stepUp) return;
    setProblem(null);
    otp.current = typed;
    verify(stepUp, pin.current, typed);
  };

  const onCreate = (typed: string) => {
    setProblem(null);
    pin.current = typed;
    setValue("");
    setStep("confirm");
  };

  const onConfirm = async (typed: string) => {
    if (typed !== pin.current) {
      setProblem(t("The two PINs are not the same"));
      setValue("");
      setStep("create");
      return;
    }
    setBusy(true);
    const res = await setFirstPin(typed);
    setBusy(false);
    if (isRefusal(res) && res.reason !== "pin_already_set")
      return fail(res, "create");
    await start(typed);
  };

  const forgot = async () => {
    setBusy(true);
    setProblem(null);
    const res = await api.startPinReset();
    setBusy(false);
    if (isRefusal(res)) return fail(res, "pin");
    setResetUp(res.data);
    setValue("");
    setStep("resetCode");
  };

  const onResetCode = (typed: string) => {
    otp.current = typed;
    setValue("");
    setStep("resetPin");
  };

  const onResetPin = async (typed: string) => {
    if (!resetUp) return;
    setBusy(true);
    const res = await resetPin(resetUp, otp.current, typed);
    setBusy(false);
    if (isRefusal(res)) {
      if (res.reason === "otp_invalid") return fail(res, "resetCode");
      return fail(res, "resetPin");
    }
    await start(typed);
  };

  const words: Partial<Record<ApproveStep, DemoKey>> = {
    pin: "Enter your PIN",
    otp: "enter verification code sent to your WhatsApp",
    create: "Create your PIN",
    confirm: "Enter your PIN again",
    resetCode: "enter verification code sent to your WhatsApp",
    resetPin: "Enter a new PIN",
  };
  const done: Partial<Record<ApproveStep, (v: string) => void>> = {
    pin: onPin,
    otp: onOtp,
    create: onCreate,
    confirm: onConfirm,
    resetCode: onResetCode,
    resetPin: onResetPin,
  };

  return (
    <FlowSheet
      open={open}
      onClose={onClose}
      icon="cashOutBig"
      title={request ? t(request.title) : ""}
      testId="wallet-flow-approve"
    >
      {step === "starting" && <Para mt={40}>{t("Please wait…")}</Para>}

      {words[step] && (
        <>
          <Heading>{t("verification !")}</Heading>
          <Txt size={16} weight="medium" ml={40} mt={12}>
            {t(words[step])}
          </Txt>
          {(step === "create" || step === "resetPin") && (
            <Para mt={8} color={C.grey}>
              {t("6 digits that are not easy to guess.")}
            </Para>
          )}
          <Boxes
            id={step}
            value={value}
            onChange={setValue}
            onComplete={done[step]}
            busy={busy}
            wrong={!!problem}
          />
          <Problem text={problem} />
          {step === "pin" && (
            <button
              type="button"
              data-pw="wallet-flow-forgot-pin"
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

      {step === "failed" && (
        <>
          <Problem text={problem ?? fallback} />
          <Actions>
            <SheetButton
              label={t("Try again")}
              fill={C.purple}
              onClick={() => {
                setProblem(null);
                start();
              }}
              testId="wallet-flow-approve-retry"
            />
          </Actions>
        </>
      )}
    </FlowSheet>
  );
}

// ---------- Top-up from RDB (S2) ----------

const CASH_IN_WORDS: Record<string, DemoKey> = {
  awaiting_payment: "Waiting for payment…",
  credited: "Added to your wallet",
  expired: "Expired, not paid",
  cancelled: "Cancelled",
  failed: "Not added",
  reversed: "Reversed",
};

/**
 * A top-up from RDB, after it is made: the 10-digit code to type in the RDB
 * app, its QR, a button that opens the RDB app on this phone, and the time
 * left. The sheet reads the top-up every 4 s while it waits for the payment.
 */
export function TopUpSheet({
  cashIn,
  onChange,
  onClose,
}: {
  cashIn: CashIn | null;
  /** A newer state of the top-up (the wallet reads its balance again when it ends). */
  onChange: (next: CashIn) => void;
  onClose: () => void;
}) {
  const { t, locale } = useDemoNav();
  const open = cashIn !== null;
  const waiting = cashIn?.status === "awaiting_payment";
  const now = useNow(open && waiting);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const fallback = t("Something went wrong");

  usePoll(
    async () => {
      if (!cashIn) return true;
      const res = await api.getCashIn(cashIn.reference);
      if (res.ok) onChange(res.data);
      return res.ok && res.data.status !== "awaiting_payment" && !!res.data.client_payload;
    },
    4000,
    open && (waiting || !cashIn?.client_payload),
  );

  useEffect(() => {
    if (open) setProblem(null);
  }, [open]);

  const cancel = async () => {
    if (!cashIn) return;
    setBusy(true);
    const res = await api.cancelCashIn(cashIn.reference);
    setBusy(false);
    if (isRefusal(res)) return setProblem(res.message || fallback);
    onChange(res.data);
  };

  const payload = cashIn?.client_payload;
  const left = secondsTo(cashIn?.expires_at, now);
  const credited = cashIn?.status === "credited";
  const clearsLater =
    credited && cashIn?.clearing_at && new Date(cashIn.clearing_at).getTime() > now;

  return (
    <FlowSheet
      open={open}
      onClose={onClose}
      icon="cashInBig"
      title={t("Cash In")}
      testId="wallet-flow-topup"
    >
      {cashIn && (
        <>
          <Txt size={16} ml={40} mt={32} style={{ whiteSpace: "pre" }}>
            <span className="font-bold">{formatAmount(cashIn.amount)}</span>
            {` ${cashIn.currency_code}`}
          </Txt>
          <Txt
            size={16}
            weight="medium"
            ml={40}
            mt={8}
            color={waiting ? C.ink : credited ? C.purple : C.grey}
            data-pw="wallet-flow-topup-status"
          >
            {t(CASH_IN_WORDS[cashIn.status] ?? "Waiting for payment…")}
          </Txt>
          {clearsLater && (
            <Para mt={8} color={C.grey}>
              {t("Available for cash out on {date}").replace(
                "{date}",
                whenText(cashIn.clearing_at, locale),
              )}
            </Para>
          )}
          {cashIn.status === "failed" && cashIn.failure_reason && (
            <Para mt={8} color={C.grey}>
              {cashIn.failure_reason}
            </Para>
          )}

          {waiting && payload && (
            <>
              <Para>
                <WithBank text={t("Type this code in the {bank} app, or scan it.")} />
              </Para>
              <BigCode code={payload.short_code} testId="wallet-flow-topup-code" />
              <Qr value={payload.qr_payload} testId="wallet-flow-topup-qr" />
              <Txt center size={14} mt={16} color={C.grey}>
                {`${t("Code expires in")} ${clock(left)}`}
              </Txt>
            </>
          )}
          {waiting && !payload && <Para>{t("Please wait…")}</Para>}
          <Problem text={problem} />

          <Actions>
            {waiting && payload && (
              <SheetButton
                label={<WithBank text={t("Open the {bank} app")} />}
                fill={C.purple}
                onClick={() => {
                  window.location.href = payload.deep_link;
                }}
                testId="wallet-flow-topup-open-app"
              />
            )}
            {waiting ? (
              <SheetButton
                label={t("Cancel")}
                fill={busy ? C.hint : C.inkSoft}
                onClick={busy ? undefined : cancel}
                testId="wallet-flow-topup-cancel"
              />
            ) : (
              <SheetButton
                label={t("Done")}
                fill={C.inkSoft}
                onClick={onClose}
                testId="wallet-flow-topup-done"
              />
            )}
          </Actions>
        </>
      )}
    </FlowSheet>
  );
}

// ---------- The RDB link ----------

/**
 * The shopper's RDB account. No link: why and how, and "Link my rdb
 * account". Pending: the link to approve in the RDB app (button, QR, code)
 * with its 10 minutes; the sheet reads the link every 4 s until it is active
 * or gone. Active: the account's masked name, when the first cash-out to it
 * opens, and "Remove link".
 */
export function LinkSheet({
  open,
  link,
  onStart,
  onPoll,
  onRemoved,
  onClose,
}: {
  open: boolean;
  link: RdbLink | null;
  /** "Link my rdb account": the setup and the approval come first. */
  onStart: () => void;
  /** Reads the link again; null when the request has ended. */
  onPoll: () => Promise<RdbLink | null>;
  onRemoved: () => void;
  onClose: () => void;
}) {
  const { t, locale } = useDemoNav();
  const pending = link?.status === "pending";
  const now = useNow(open && pending);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [ended, setEnded] = useState(false);
  const fallback = t("Something went wrong");

  useEffect(() => {
    if (open) {
      setProblem(null);
      setEnded(false);
    }
  }, [open]);

  usePoll(
    async () => {
      const next = await onPoll();
      if (!next) {
        setEnded(true);
        return true;
      }
      return next.status === "active";
    },
    4000,
    open && pending,
  );

  const remove = async () => {
    setBusy(true);
    const res = await api.removeRdbLink();
    setBusy(false);
    if (isRefusal(res)) return setProblem(res.message || fallback);
    onRemoved();
  };

  const opensLater =
    link?.status === "active" &&
    link.first_payout_allowed_at &&
    new Date(link.first_payout_allowed_at).getTime() > Date.now();

  return (
    <FlowSheet
      open={open}
      onClose={onClose}
      icon="qrDark"
      title={t("Wallet")}
      testId="wallet-flow-link"
    >
      {!link && (
        <>
          <Heading>
            <WithBank text={t("Link your {bank} account")} />
          </Heading>
          <Para>
            <WithBank
              text={t(
                "You approve the link in the {bank} app with your {bank} passcode. Use the same phone number in Trydos and {bank}.",
              )}
            />
          </Para>
          {ended && (
            <Para color={C.red}>{t("The request ended. Please try again.")}</Para>
          )}
          <Problem text={problem} />
          <Actions>
            <SheetButton
              label={<WithBank text={t("Link my {bank} account")} />}
              fill={C.purple}
              onClick={onStart}
              testId="wallet-flow-link-start"
            />
          </Actions>
        </>
      )}

      {pending && (
        <>
          <Heading>
            <WithBank text={t("Approve in the {bank} app")} />
          </Heading>
          <Para>
            <WithBank text={t("Open the {bank} app on this phone, or scan the code with it.")} />
          </Para>
          {link.qr_payload && <Qr value={link.qr_payload} testId="wallet-flow-link-qr" />}
          {link.link_code && <BigCode code={link.link_code} testId="wallet-flow-link-code" />}
          <Txt center size={14} mt={16} color={C.grey}>
            {`${t("Code expires in")} ${clock(secondsTo(link.expires_at, now))}`}
          </Txt>
          <Problem text={problem} />
          <Actions>
            {link.deep_link && (
              <SheetButton
                label={<WithBank text={t("Open the {bank} app")} />}
                fill={C.purple}
                onClick={() => {
                  window.location.href = link.deep_link;
                }}
                testId="wallet-flow-link-open-app"
              />
            )}
            {/* The guide: open `web_url` exactly as given, and only when it is set.
                A new tab keeps this sheet open, so it still sees the approval. */}
            {link.web_url && /^https:\/\//i.test(link.web_url) && (
              <SheetButton
                label={<WithBank text={t("Open the {bank} website")} />}
                fill={C.inkSoft}
                onClick={() => {
                  window.open(link.web_url,"_blank", "noopener,noreferrer");
                }}
                testId="wallet-flow-link-open-web"
              />
            )}
          </Actions>
        </>
      )}

      {link?.status === "active" && (
        <>
          <Heading>
            <WithBank text={t("Your {bank} account is linked")} />
          </Heading>
          <InfoRow
            mt={20}
            label={t("Account name")}
            testId="wallet-flow-link-name"
          >
            {link.masked_name || "—"}
          </InfoRow>
          {opensLater && (
            <Para testId="wallet-flow-link-opens">
              <WithBank
                text={t("Cash out to {bank} opens on {date}").replace(
                  "{date}",
                  whenText(link.first_payout_allowed_at, locale),
                )}
              />
            </Para>
          )}
          <Problem text={problem} />
          <Actions>
            <SheetButton
              label={t("Remove link")}
              fill={busy ? C.hint : C.inkSoft}
              onClick={busy ? undefined : remove}
              testId="wallet-flow-link-remove"
            />
          </Actions>
        </>
      )}
    </FlowSheet>
  );
}

// ---------- Cash-out to RDB (S5) ----------

export const CASH_OUT_WORDS: Record<string, DemoKey> = {
  pending_approval: "Waiting for approval",
  submitting: "Sending…",
  outcome_unknown: "Processing…",
  paid: "Sent to your {bank} account",
  rejected: "Not sent, the money is back in your wallet",
  expired: "Not sent, the money is back in your wallet",
  cancelled: "Not sent, the money is back in your wallet",
  not_created: "Not sent, the money is back in your wallet",
};

const CASH_OUT_FINAL = new Set(["paid", "rejected", "expired", "cancelled", "not_created"]);

/**
 * A cash-out to RDB, after it is sent: its state, read every 2.5 s until it
 * is final. `outcome_unknown` keeps the money held and keeps reading: the
 * shopper must not send it again.
 */
export function CashOutStatusSheet({
  cashOut,
  onChange,
  onClose,
}: {
  cashOut: CashOut | null;
  onChange: (next: CashOut) => void;
  onClose: () => void;
}) {
  const { t } = useDemoNav();
  const open = cashOut !== null;
  const final = cashOut ? CASH_OUT_FINAL.has(cashOut.status) : true;
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  usePoll(
    async () => {
      if (!cashOut) return true;
      const res = await api.getCashOut(cashOut.reference);
      if (res.ok) onChange(res.data);
      return res.ok && CASH_OUT_FINAL.has(res.data.status);
    },
    2500,
    open && !final,
  );

  useEffect(() => {
    if (open) setProblem(null);
  }, [open]);

  const cancel = async () => {
    if (!cashOut) return;
    setBusy(true);
    const res = await api.cancelCashOut(cashOut.reference);
    setBusy(false);
    if (isRefusal(res))
      return setProblem(res.message || t("Something went wrong"));
    onChange(res.data);
  };

  return (
    <FlowSheet
      open={open}
      onClose={onClose}
      icon="cashOutBig"
      title={t("Cash Out")}
      testId="wallet-flow-cash-out"
    >
      {cashOut && (
        <>
          <Txt size={16} ml={40} mt={32} style={{ whiteSpace: "pre" }}>
            <span className="font-bold">{formatAmount(cashOut.amount)}</span>
            {` ${cashOut.currency_code}`}
          </Txt>
          <Txt
            size={16}
            weight="medium"
            ml={40}
            mt={8}
            color={cashOut.status === "paid" ? C.purple : final ? C.grey : C.ink}
            data-pw="wallet-flow-cash-out-status"
          >
            <WithBank
              text={t(CASH_OUT_WORDS[cashOut.status] ?? "Processing…")}
            />
          </Txt>
          {cashOut.receipt_number && (
            <InfoRow mt={20} label={t("Receipt")} testId="wallet-flow-cash-out-receipt">
              {cashOut.receipt_number}
            </InfoRow>
          )}
          <InfoRow label={t("Reference")} testId="wallet-flow-cash-out-reference">
            {cashOut.reference}
          </InfoRow>
          <Problem text={problem} />
          <Actions>
            {cashOut.status === "pending_approval" && (
              <SheetButton
                label={t("Cancel")}
                fill={busy ? C.hint : C.inkSoft}
                onClick={busy ? undefined : cancel}
                testId="wallet-flow-cash-out-cancel"
              />
            )}
            {final && (
              <SheetButton
                label={t("Done")}
                fill={C.inkSoft}
                onClick={onClose}
                testId="wallet-flow-cash-out-done"
              />
            )}
          </Actions>
        </>
      )}
    </FlowSheet>
  );
}
