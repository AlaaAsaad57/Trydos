"use client";

import React, { useEffect, useRef, useState } from "react";
import RdbPinInputs from "components/Login/Enhanced/ui/RdbPinInputs";
import { useDemoNav } from "../Demo1Shell";
import { NATIVE_WALLET_KEYBOARD } from "../../DemoApp/demoKeyboard";
import { C, SHEET, UNDER_BAR, fill, gapTo, lineBox } from "../demo1Layout";
import { Field, FieldInput, Sheet, Txt, Under, fromCentre, useCanvasEnd } from "../ui";
import type { XdIconName } from "../../DemoApp/xdIcons";
import type { DemoKey } from "../../DemoApp/demoKeys";
import { Brand, SheetTitle, WithBank } from "./WalletCashOutSheet";
import * as api from "services/wallet/core/api";
import WalletReceipt from "./WalletReceipt";
import { receiptFromCashIn, receiptFromCashOut } from "../walletView";
import {
  AgreeButtons,
  BackButton,
  Bottom,
  CodeHead,
  CodePicture,
  CodeSkeleton,
  DarkButton,
  DepositCaption,
  FieldPair,
  GreyField,
  IconActions,
  Notice,
  OrangeNote,
  PictureSkeleton,
  OrangeText,
  RemoveDevice,
  Rules,
  SmallAction,
  SmallLine,
  StateBlock,
  TimeLeft,
} from "./walletLiveParts";
import { formatAmount } from "services/wallet/core/money";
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
 * The XD file draws none of these steps. Owner's rule (2026-12-11): they use
 * the design's parts first (walletLiveParts.tsx): the sheet from y 90 with
 * its 50 px corners, the title row and the brand, the rules and "I Agree" of
 * `Home Page – 39`, the code page of `– 101`, the QR and the notes of `– 24`
 * and `– 26`, the time left and the orange words of `– 37`, the grey fields
 * and small actions of `– 25`, the states of `– 30`, and the receipt of
 * `– 18`. They open over the Cash In and Cash Out sheets (`Z`).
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

/** A refusal, in the orange words of `Home Page – 37`. */
export function Problem({ text }: { text: string | null }) {
  if (!text) return null;
  // A `<bdi>`: an Arabic refusal with a Latin word in it keeps its word order.
  return (
    <OrangeText testId="wallet-flow-problem">
      <bdi>{text}</bdi>
    </OrangeText>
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
      // A code is typed left to right, also in an RTL wallet.
      dir="ltr"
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

/**
 * Opens the RDB app's link. A web link opens in a new tab, so this sheet stays
 * open and sees the payment or the approval. An `rdb://` link starts the app
 * and never leaves this page; a new tab would only stay empty.
 */
const openRdbApp = (link: string) => {
  if (/^https?:\/\//i.test(link)) window.open(link, "_blank", "noopener,noreferrer");
  else window.location.href = link;
};

/** "Within 29:59 minutes" (`Home Page – 37`). */
const withinText = (t: (key: DemoKey) => string, seconds: number) =>
  t("Within {time} minutes").replace("{time}", clock(seconds));

/** The line a tab shows in place of a way that is not open yet. */
export function SoonLine({ testId }: { testId: string }) {
  const { t } = useDemoNav();
  return (
    <Txt center size={14} mt={60} color={C.grey} data-pw={testId}>
      {t("Soon available")}
    </Txt>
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
      {/* A `<bdi>`: an Arabic message with "rdb" in it keeps its word order. */}
      <StateBlock title={<bdi>{text}</bdi>} testId="wallet-flow-message-text" />
      <Bottom>
        <BackButton label={t("Close")} onClick={onClose} testId="wallet-flow-message-close" />
      </Bottom>
    </FlowSheet>
  );
}

// ---------- First use: the legal name and this device ----------

type SetupStep = "rules" | "name" | "device" | "code" | "devices" | "trusted";

/**
 * The first use, before an action that needs it (a link, a cash-out): the
 * rules of `Home Page – 39` (what comes and why), then the legal name, then
 * this browser as a trusted device (a code on WhatsApp). The name and the
 * device show only when they are missing. `onDone` runs when both are there.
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
  const [step, setStep] = useState<SetupStep>("rules");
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
    setStep("rules");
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
      {step === "rules" && (
        <>
          <Rules
            title={t("Your transactions are safe")}
            testId="wallet-flow-setup-rules"
            rules={[
              {
                text: t("Your legal name"),
                ok: true,
                notes: [{ text: t("Write it exactly as on your ID. It locks once saved."), ok: false }],
              },
              {
                text: t("Trust this device"),
                ok: true,
                notes: [
                  { text: t("We send a code to your WhatsApp."), ok: true },
                  { text: t("You can trust 2 devices."), ok: true },
                ],
              },
              {
                text: t("Cash-out opens 72 hours later"),
                ok: false,
                notes: [{ text: t("A new device waits 72 hours before its first cash-out."), ok: false }],
              },
            ]}
          />
          <AgreeButtons
            agree={t("I agree")}
            cancel={t("I disagree & cancel")}
            onAgree={() => setStep(first)}
            onCancel={onClose}
            testId="wallet-flow-setup-agree"
          />
        </>
      )}

      {step === "name" && (
        <>
          <CodeHead title={t("Your legal name")} />
          {/* The field in use of `Home Page – 25`. */}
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
          {/* The orange note of `Home Page – 27`. */}
          <OrangeNote>
            {t("Write your full name exactly as it is on your ID. You cannot change it later.")}
          </OrangeNote>
          <Problem text={problem} />
          <Bottom>
            <DarkButton
              label={t("Save")}
              disabled={busy || name.trim().split(/\s+/).length < 2}
              onClick={saveName}
              testId="wallet-flow-legal-name-save"
            />
          </Bottom>
        </>
      )}

      {step === "device" && (
        <>
          <CodeHead
            title={t("Trust this device")}
            under={t("To keep your money safe, we send a code to your WhatsApp to trust this device.")}
          />
          <Problem text={problem} />
          <Bottom>
            <DarkButton
              label={t("Send code")}
              disabled={busy}
              onClick={sendCode}
              testId="wallet-flow-device-send"
            />
          </Bottom>
        </>
      )}

      {step === "code" && (
        <>
          <CodeHead
            over={t("Trust this device")}
            title={t("verification !")}
            under={t("enter verification code sent to your WhatsApp")}
          />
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
          <CodeHead title={t("Your devices")} />
          {problem && <OrangeNote testId="wallet-flow-problem">{problem}</OrangeNote>}
          {list
            .filter((d) => d.status === "active")
            .map((d, i) => (
              <div
                key={d.id}
                data-pw={`wallet-flow-device-${d.id}`}
                className="flex flex-col shrink-0"
                style={{ marginTop: i === 0 ? 16 : 12 }}
              >
                <GreyField mt={0} label={d.label || d.platform}>
                  {whenText(d.registered_at, locale)}
                </GreyField>
                <RemoveDevice
                  busy={busy}
                  onRemove={() => remove(d.id)}
                  testId={`wallet-flow-device-remove-${d.id}`}
                  confirmTestId={`wallet-flow-device-confirm-${d.id}`}
                />
              </div>
            ))}
        </>
      )}

      {step === "trusted" && (
        <>
          <StateBlock
            icon="shieldSafe"
            title={t("This device is trusted")}
            value={cooling ? whenText(cooling, locale) : undefined}
            testId={cooling ? "wallet-flow-device-cooling" : undefined}
          >
            {cooling &&
              t("For your safety, cash out opens on {date}.").replace(
                "{date}",
                whenText(cooling, locale),
              )}
          </StateBlock>
          <Bottom>
            <DarkButton
              label={t("Continue")}
              onClick={() => onDone(cooling)}
              testId="wallet-flow-device-continue"
            />
          </Bottom>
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
      {step === "starting" && <CodeSkeleton testId="wallet-flow-approve-loading" />}

      {words[step] && (
        <>
          {/* The code page of `Home Page – 101`. */}
          <CodeHead
            over={request ? t(request.title) : undefined}
            title={t("verification !")}
            under={t(words[step])}
          />
          {(step === "create" || step === "resetPin") && (
            <SmallLine color={C.grey}>{t("6 digits that are not easy to guess.")}</SmallLine>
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
              className="shrink-0 self-start cursor-pointer"
              style={{ marginTop: 20, marginInlineStart: 40, fontSize: 12, color: C.blue }}
            >
              {t("Forgot your PIN?")}
            </button>
          )}
        </>
      )}

      {step === "failed" && (
        <>
          <Problem text={problem ?? fallback} />
          <Bottom>
            <DarkButton
              label={t("Try again")}
              onClick={() => {
                setProblem(null);
                start();
              }}
              testId="wallet-flow-approve-retry"
            />
          </Bottom>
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
 * A top-up from RDB, after it is made, drawn as the deposit code of `Home
 * Page – 26`: the QR with "trydos Deposit 5 USD" under it, the time left
 * (`– 37`), the code to type in the RDB app and the state as grey fields, the
 * note, the dark button of `– 32` that opens the RDB app, and "copy". The sheet
 * reads the top-up every 4 s while it waits for the payment. An added top-up is
 * shown on the design's receipt (`– 18`); one that ended without it, in the orange
 * words of `– 37`.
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
  const language = locale.split("-")[1] || "en";
  const credited = cashIn?.status === "credited";
  const open = cashIn !== null && !credited;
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
  const state = cashIn ? t(CASH_IN_WORDS[cashIn.status] ?? "Waiting for payment…") : "";

  return (
    <>
      <WalletReceipt
        open={credited}
        onClose={onClose}
        view={credited && cashIn ? receiptFromCashIn(cashIn, t, language) : undefined}
      />
      <FlowSheet
        open={open}
        onClose={onClose}
        icon="cashInBig"
        title={t("Cash In")}
        testId="wallet-flow-topup"
      >
        {cashIn && (
          <>
            {waiting && !payload && <PictureSkeleton testId="wallet-flow-topup-loading" />}
            {waiting && payload && (
              <>
                <CodePicture
                  value={payload.qr_payload}
                  caption={
                    <DepositCaption
                      text={`${t("Deposit")} ${formatAmount(cashIn.amount)} ${cashIn.currency_code}`}
                    />
                  }
                  testId="wallet-flow-topup-qr"
                />
                <TimeLeft text={withinText(t, left)} testId="wallet-flow-topup-left" />
                <GreyField mt={16} label={t("Request code")} valueTestId="wallet-flow-topup-code">
                  {payload.short_code}
                </GreyField>
              </>
            )}
            <FieldPair>
              <GreyField half label={t("amount")}>
                {`${formatAmount(cashIn.amount)} ${cashIn.currency_code}`}
              </GreyField>
              <GreyField half label={t("Status")} valueTestId="wallet-flow-topup-status">
                {state}
              </GreyField>
            </FieldPair>
            {waiting && payload && (
              <>
                <Notice>
                  <WithBank text={t("Type this code in the {bank} app, or scan it.")} />
                </Notice>
                {/* Over "copy", so a 402 pt iPhone shows it with no scroll. */}
                {payload.deep_link && (
                  <div className="flex flex-col shrink-0" style={{ marginTop: 16 }}>
                    <DarkButton
                      label={<WithBank text={t("Open the {bank} app")} />}
                      onClick={() => openRdbApp(payload.deep_link)}
                      testId="wallet-flow-topup-open-app"
                    />
                  </div>
                )}
                <IconActions
                  actions={[
                    {
                      icon: "infoCopy",
                      label: t("copy"),
                      onClick: () => {
                        navigator.clipboard?.writeText(payload.short_code).catch(() => undefined);
                      },
                      testId: "wallet-flow-topup-copy",
                    },
                    // The link opens this payment in RDB, so it can be sent to
                    // the phone. Only an https link: a chat cannot open rdb://.
                    ...(/^https:\/\//i.test(payload.deep_link ?? "")
                      ? [
                          {
                            icon: "infoCopy" as const,
                            label: t("copy link"),
                            onClick: () => {
                              navigator.clipboard?.writeText(payload.deep_link).catch(() => undefined);
                            },
                            testId: "wallet-flow-topup-copy-link",
                          },
                        ]
                      : []),
                  ]}
                />
              </>
            )}
            {!waiting && (
              <OrangeText>
                {cashIn.status === "failed" && cashIn.failure_reason
                  ? `${state}. ${cashIn.failure_reason}`
                  : state}
              </OrangeText>
            )}
            <Problem text={problem} />

            <Bottom>
              {waiting ? (
                <BackButton
                  label={t("Cancel")}
                  disabled={busy}
                  onClick={cancel}
                  testId="wallet-flow-topup-cancel"
                />
              ) : (
                <BackButton label={t("Done")} onClick={onClose} testId="wallet-flow-topup-done" />
              )}
            </Bottom>
          </>
        )}
      </FlowSheet>
    </>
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

  /** The guide: open `web_url` exactly as given, and only when it is set. */
  const webUrl = link?.web_url && /^https:\/\//i.test(link.web_url) ? link.web_url : null;

  const opensLater =
    link?.status === "active" &&
    link.first_payout_allowed_at &&
    new Date(link.first_payout_allowed_at).getTime() > Date.now();

  return (
    <FlowSheet
      open={open}
      onClose={onClose}
      icon="cashInBig"
      title={t("Wallet")}
      testId="wallet-flow-link"
    >
      {!link && (
        <>
          <Rules
            title={<WithBank text={t("Link your {bank} account")} />}
            testId="wallet-flow-link-rules"
            rules={[
              {
                text: <WithBank text={t("Scan the code or open the link in the {bank} app.")} />,
                ok: true,
                notes: [{ text: t("The code works for 10 minutes."), ok: false }],
              },
              {
                text: <WithBank text={t("Approve in the {bank} app")} />,
                ok: true,
                notes: [
                  {
                    text: (
                      <WithBank
                        text={t(
                          "You approve the link in the {bank} app with your {bank} passcode. Use the same phone number in Trydos and {bank}.",
                        )}
                      />
                    ),
                    ok: true,
                  },
                ],
              },
            ]}
          />
          {ended && <OrangeText>{t("The request ended. Please try again.")}</OrangeText>}
          <Problem text={problem} />
          <AgreeButtons
            agree={<WithBank text={t("Link my {bank} account")} />}
            cancel={t("Cancel")}
            onAgree={onStart}
            onCancel={onClose}
            testId="wallet-flow-link-start"
          />
        </>
      )}

      {pending && (
        <>
          {link.qr_payload && (
            <CodePicture value={link.qr_payload} caption={t("Link code")} testId="wallet-flow-link-qr" />
          )}
          <TimeLeft text={withinText(t, secondsTo(link.expires_at, now))} />
          {link.link_code && (
            <GreyField mt={16} label={t("Link code")} valueTestId="wallet-flow-link-code">
              {link.link_code}
            </GreyField>
          )}
          <Notice>
            <WithBank text={t("Open the {bank} app on this phone, or scan the code with it.")} />
          </Notice>
          <Problem text={problem} />
          {(link.deep_link || webUrl) && (
            <Bottom>
              <Txt center size={12}>
                {t("Or try direct link to")}
              </Txt>
              {link.deep_link && (
                <DarkButton
                  label={<WithBank text={t("Open the {bank} app")} />}
                  onClick={() => openRdbApp(link.deep_link)}
                  testId="wallet-flow-link-open-app"
                />
              )}
              {/* A new tab keeps this sheet open, so it still sees the approval. */}
              {webUrl && (
                <BackButton
                  label={<WithBank text={t("Open the {bank} website")} />}
                  onClick={() => {
                    window.open(webUrl, "_blank", "noopener,noreferrer");
                  }}
                  testId="wallet-flow-link-open-web"
                />
              )}
            </Bottom>
          )}
        </>
      )}

      {link?.status === "active" && (
        <>
          {/* The grey fields of `Home Page – 25`. The backend sends no rdb client ID. */}
          <GreyField mt={24} label={t("Account name")} testId="wallet-flow-link-name">
            {link.masked_name ?? ""}
          </GreyField>
          <GreyField label={<WithBank text={t("{bank} client ID")} />} />
          {opensLater && (
            <OrangeNote testId="wallet-flow-link-opens">
              <WithBank
                text={t("Cash out to {bank} opens on {date}").replace(
                  "{date}",
                  whenText(link.first_payout_allowed_at, locale),
                )}
              />
            </OrangeNote>
          )}
          <Notice title={<WithBank text={t("Your {bank} account is linked")} />} />
          <Problem text={problem} />
          <SmallAction
            mt={12}
            label={`- ${t("Remove link")}`}
            disabled={busy}
            onClick={remove}
            testId="wallet-flow-link-remove"
          />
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
  link,
  onChange,
  onClose,
}: {
  cashOut: CashOut | null;
  /** The linked rdb account: the receiver on the receipt of a paid cash-out. */
  link: RdbLink | null;
  onChange: (next: CashOut) => void;
  onClose: () => void;
}) {
  const { t, locale } = useDemoNav();
  const language = locale.split("-")[1] || "en";
  /** A paid cash-out is shown on the design's receipt (`Home Page – 18`). */
  const paid = cashOut?.status === "paid";
  const open = cashOut !== null && !paid;
  const final = cashOut ? CASH_OUT_FINAL.has(cashOut.status) : true;
  const now = useNow(open && cashOut?.status === "pending_approval");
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
    <>
    <WalletReceipt
      open={paid}
      onClose={onClose}
      view={paid && cashOut ? receiptFromCashOut(cashOut, link, t, language) : undefined}
    />
    <FlowSheet
      open={open}
      onClose={onClose}
      icon="cashOutBig"
      title={t("Cash Out")}
      testId="wallet-flow-cash-out"
    >
      {cashOut && (
        <>
          {/* The request of `Home Page – 24`: its grey fields, then its note. */}
          <GreyField mt={24} label={t("Account name")}>
            {link?.masked_name ?? ""}
          </GreyField>
          <FieldPair>
            <GreyField half label={t("amount")}>
              {`${formatAmount(cashOut.amount)} ${cashOut.currency_code}`}
            </GreyField>
            <GreyField half label={t("Reference")} testId="wallet-flow-cash-out-reference">
              {cashOut.reference}
            </GreyField>
          </FieldPair>
          {cashOut.receipt_number && (
            <GreyField label={t("Receipt")} testId="wallet-flow-cash-out-receipt">
              {cashOut.receipt_number}
            </GreyField>
          )}
          {cashOut.status === "pending_approval" && cashOut.expires_at && (
            <TimeLeft mt={12} text={withinText(t, secondsTo(cashOut.expires_at, now))} />
          )}
          {final ? (
            <OrangeText testId="wallet-flow-cash-out-status">
              <WithBank text={t(CASH_OUT_WORDS[cashOut.status] ?? "Processing…")} />
            </OrangeText>
          ) : (
            <Notice testId="wallet-flow-cash-out-status">
              <WithBank text={t(CASH_OUT_WORDS[cashOut.status] ?? "Processing…")} />
            </Notice>
          )}
          <Problem text={problem} />
          <Bottom>
            {cashOut.status === "pending_approval" && (
              <BackButton
                label={t("Cancel")}
                disabled={busy}
                onClick={cancel}
                testId="wallet-flow-cash-out-cancel"
              />
            )}
            {final && (
              <BackButton label={t("Done")} onClick={onClose} testId="wallet-flow-cash-out-done" />
            )}
          </Bottom>
        </>
      )}
    </FlowSheet>
    </>
  );
}
