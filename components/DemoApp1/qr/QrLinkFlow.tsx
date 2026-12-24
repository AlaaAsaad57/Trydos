"use client";

import React, { useEffect, useRef, useState } from "react";
import CustomQRCode from "components/Login/Enhanced/ui/CustomQRCode";
import { Skeleton } from "components/Server/Skeleton";
import { translateFunction } from "utils/functions";
import {
  approveDevice,
  approveWebQr,
  claimAppQr,
  createDeviceQrSession,
  denyDevice,
  denyWebQr,
  getClaimStatus,
  getDeviceQrStatus,
  isTouchPhone,
  markWebQrScanned,
  MAX_QR_CODES,
  QR_POLL_MS,
  type QrSession,
  type ScannedQr,
} from "services/qrLogin";
import { C, lineBox } from "../demo1Layout";
import QrCameraPage from "./QrCameraPage";
import { ApproveWarning, QrDeviceCard, QrLink, QrSheet, Ring } from "./QrParts";
import {
  DONE_CLOSE_MS,
  WRONG_SCREEN_KEY,
  codeFitsScreen,
  scanFailKey,
  waitingIsOver,
  type CodeStep,
  type QrDevice,
  type ScanStep,
} from "./qrScan";

/*
  QR login in the new design (item 8.10 of UI-MIGRATION-MISSING-FEATURES.md).
  What it does is what `development` does (components/Login/QrScanFlow and
  QrDeviceSheet); only the look is this design's. Every call goes to our own
  routes under /api/qr-login (services/qrLogin); the core backend is behind
  them, and no token reaches this code.

  Two hosts:
   - the signed-in profile (the "Web" switch): on a phone the camera opens
     and the shopper approves a browser that shows a code (direction A). On a
     computer this device shows its own code, a phone claims it, and the
     shopper approves the phone here (direction B). Each has a word that
     leads to the other.
   - the login's QR sheet, "Scan a code", on a signed-out phone: the camera
     reads the code of a signed-in device, and this phone signs in once that
     device approves (direction B, the phone's side).
*/

type Words = (key: string) => string;

/** The code's size, as on the login's QR sheet (`Registration - 1`). */
const CODE = 250;

/** The size of the code's box, for the words that take the code's place. */
const codeBox = { width: CODE, minHeight: CODE } as const;

/** The camera, then what its code leads to. */
function ScanSteps({
  open,
  signedIn,
  language,
  t,
  z,
  onSignIn,
  onClose,
  onShowCode,
}: {
  open: boolean;
  signedIn: boolean;
  language: string;
  t: Words;
  z?: number;
  onSignIn?: (requestId: string) => Promise<void>;
  onClose: () => void;
  onShowCode?: () => void;
}) {
  const [step, setStep] = useState<ScanStep>("scanning");
  const [requestId, setRequestId] = useState("");
  const [device, setDevice] = useState<QrDevice>({});
  const [failKey, setFailKey] = useState("");
  const [busy, setBusy] = useState<"approve" | "deny" | null>(null);
  const signIn = useRef(onSignIn);
  const leave = useRef(onClose);

  useEffect(() => {
    signIn.current = onSignIn;
    leave.current = onClose;
  }, [onSignIn, onClose]);

  const fail = (key: string) => {
    setFailKey(key);
    setStep("failed");
  };

  const onDetected = async (qr: ScannedQr) => {
    if (!codeFitsScreen(qr, signedIn)) return fail(WRONG_SCREEN_KEY);
    setRequestId(qr.requestId);
    setStep("working");
    try {
      if (signedIn) {
        // Core backend, through POST /api/qr-login/scan/scanned.
        const where = await markWebQrScanned(qr.requestId);
        setDevice({
          browser: where.browser,
          os: where.os,
          city: where.city,
          region: where.region,
          country: where.country,
        });
        setStep("confirm");
      } else {
        // Core backend, through POST /api/qr-login/scan/claim.
        await claimAppQr(qr.requestId);
        setStep("waiting");
      }
    } catch (e) {
      fail(scanFailKey(e));
    }
  };

  // Direction B: ask every 2 seconds if the other device approved. The next
  // call starts after the last one answered, so only one call waits.
  useEffect(() => {
    if (!open || step !== "waiting" || !requestId) return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    const poll = async () => {
      try {
        const res = await getClaimStatus(requestId);
        if (stopped) return;
        if (res.status === "approved") {
          setStep("working");
          try {
            await signIn.current?.(requestId);
          } catch {
            fail("Something went wrong");
          }
          return;
        }
        if (res.status === "denied") return setStep("denied");
        if (res.status === "expired") return fail("This code expired");
      } catch (e) {
        if (stopped) return;
        if (waitingIsOver(e)) return fail(scanFailKey(e));
        // Anything else, such as a network cut: keep asking.
      }
      if (!stopped) timer = setTimeout(poll, QR_POLL_MS);
    };
    timer = setTimeout(poll, QR_POLL_MS);
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [open, step, requestId]);

  useEffect(() => {
    if (step !== "approved" && step !== "denied") return;
    const timer = setTimeout(() => leave.current(), DONE_CLOSE_MS);
    return () => clearTimeout(timer);
  }, [step]);

  const decide = async (answer: "approve" | "deny") => {
    if (busy) return;
    setBusy(answer);
    try {
      const res = answer === "approve" ? await approveWebQr(requestId) : await denyWebQr(requestId);
      setStep(res.status === "approved" ? "approved" : "denied");
    } catch (e) {
      fail(scanFailKey(e));
    } finally {
      setBusy(null);
    }
  };

  // Leaving while the browser waits for an answer denies it, so the browser
  // stops waiting at once.
  const close = () => {
    if (step === "confirm" && requestId) denyWebQr(requestId).catch(() => {});
    onClose();
  };

  const title =
    step === "confirm"
      ? t("Log in on this device?")
      : step === "waiting"
        ? t("Approve on your other device")
        : step === "approved"
          ? t("The browser is now signed in")
          : step === "denied"
            ? t("The sign-in was denied")
            : step === "failed"
              ? t(failKey)
              : undefined;

  return (
    <>
      {open && step === "scanning" && (
        <QrCameraPage
          t={t}
          z={z}
          onDetected={onDetected}
          onClose={onClose}
          link={
            onShowCode
              ? { label: t("Sign in on your phone"), onPress: onShowCode, testId: "qr-show-my-code" }
              : undefined
          }
        />
      )}
      <QrSheet
        open={open && step !== "scanning"}
        onClose={close}
        title={title}
        testId="qr-scan-sheet"
        z={z}
        main={
          step === "confirm"
            ? { label: t("Approve"), onPress: () => void decide("approve"), busy: busy === "approve", testId: "qr-approve" }
            : step === "failed"
              ? { label: t("Scan again"), onPress: () => setStep("scanning"), testId: "qr-scan-again" }
              : undefined
        }
        other={
          step === "confirm"
            ? { label: t("Deny"), onPress: () => void decide("deny"), busy: busy === "deny", danger: true, testId: "qr-deny" }
            : step === "failed"
              ? { label: t("Close"), onPress: onClose, testId: "qr-scan-close" }
              : undefined
        }
      >
        {step === "confirm" && (
          <>
            <QrDeviceCard device={device} language={language} t={t} />
            <ApproveWarning t={t} />
          </>
        )}
        {(step === "working" || step === "waiting") && (
          <span
            data-pw={step === "waiting" ? "qr-scan-waiting" : "qr-scan-working"}
            className="flex items-center justify-center shrink-0"
            style={{ height: 96 }}
          >
            <Ring />
          </span>
        )}
        {(step === "approved" || step === "denied") && (
          <span data-pw={`qr-scan-${step}`} className="block shrink-0 self-stretch" style={{ height: 24 }} />
        )}
      </QrSheet>
    </>
  );
}

/**
 * Direction B, the signed-in device: it shows its own code, a phone's app
 * claims it, and the shopper approves the phone here.
 *
 * Calls (our routes; the core backend is behind them):
 *   POST /api/qr-login/device/create       → the code
 *   GET  /api/qr-login/device/status?id=…  → every QR_POLL_MS, one at a time
 *   POST /api/qr-login/device/approve | deny
 */
function CodeSheet({
  open,
  language,
  t,
  z,
  onClose,
  onScan,
}: {
  open: boolean;
  language: string;
  t: Words;
  z?: number;
  onClose: () => void;
  /** Phones only: leave the code and open the camera. */
  onScan?: () => void;
}) {
  const [step, setStep] = useState<CodeStep>("loading");
  const [session, setSession] = useState<QrSession | null>(null);
  const [device, setDevice] = useState<QrDevice>({});
  const [busy, setBusy] = useState<"approve" | "deny" | null>(null);
  // Codes made in a row with no claim. "Show a new code" starts it again.
  const codes = useRef(0);
  const started = useRef(false);
  const gone = useRef(false);
  const leave = useRef(onClose);

  useEffect(() => {
    leave.current = onClose;
  }, [onClose]);

  const start = async () => {
    if (codes.current >= MAX_QR_CODES) return setStep("stopped");
    codes.current += 1;
    setStep("loading");
    try {
      const made = await createDeviceQrSession();
      if (gone.current) return;
      setSession(made);
      setStep("pending");
    } catch {
      if (gone.current) return;
      setSession(null);
      setStep("error");
    }
  };

  const showNewCode = () => {
    codes.current = 0;
    void start();
  };

  // React StrictMode mounts twice; make only one code.
  useEffect(() => {
    gone.current = false;
    if (!started.current) {
      started.current = true;
      void start();
    }
    return () => {
      gone.current = true;
    };
  }, []);

  // Ask every 2 seconds while a phone may still claim the code, or while the
  // shopper decides: a claim can still run out while the sheet is open.
  useEffect(() => {
    if (!open || !session) return;
    if (step !== "pending" && step !== "claimed") return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    const poll = async () => {
      try {
        const res = await getDeviceQrStatus(session.requestId);
        if (stopped) return;
        if (res.status === "expired") {
          void start();
          return;
        }
        if (res.status === "claimed" && step === "pending") {
          codes.current = 0;
          setDevice({
            name: res.deviceName,
            platform: res.platform,
            browser: res.browser,
            os: res.os,
            city: res.city,
            region: res.region,
            country: res.country,
          });
          setStep("claimed");
        } else if (res.status === "approved" || res.status === "denied") {
          // Decided in another tab of the same account.
          setStep(res.status);
          return;
        }
      } catch {
        // A network cut: keep asking.
      }
      if (!stopped) timer = setTimeout(poll, QR_POLL_MS);
    };
    timer = setTimeout(poll, QR_POLL_MS);
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [open, step, session]);

  useEffect(() => {
    if (step !== "approved" && step !== "denied") return;
    const timer = setTimeout(() => leave.current(), DONE_CLOSE_MS);
    return () => clearTimeout(timer);
  }, [step]);

  const decide = async (answer: "approve" | "deny") => {
    if (busy || !session) return;
    setBusy(answer);
    try {
      const res =
        answer === "approve" ? await approveDevice(session.requestId) : await denyDevice(session.requestId);
      setStep(res.status === "approved" ? "approved" : "denied");
    } catch {
      setStep("error");
    } finally {
      setBusy(null);
    }
  };

  // Leaving while a phone waits for an answer denies it, so the phone stops
  // waiting at once.
  const close = () => {
    if (step === "claimed" && session) denyDevice(session.requestId).catch(() => {});
    onClose();
  };

  const claimed = step === "claimed";
  const words = { color: C.ink, fontSize: 14, lineHeight: `${lineBox(14)}px` } as const;
  return (
    <QrSheet
      open={open}
      onClose={close}
      title={t(claimed ? "Log in on this device?" : "Sign in on your phone")}
      text={claimed ? undefined : t("In the Trydos app, tap Sign in with QR, then scan this code.")}
      testId="qr-device-sheet"
      z={z}
      main={
        claimed
          ? { label: t("Approve"), onPress: () => void decide("approve"), busy: busy === "approve", testId: "qr-approve" }
          : undefined
      }
      other={
        claimed
          ? { label: t("Deny"), onPress: () => void decide("deny"), busy: busy === "deny", danger: true, testId: "qr-deny" }
          : undefined
      }
    >
      {claimed ? (
        <>
          <QrDeviceCard device={device} language={language} t={t} />
          <ApproveWarning t={t} />
        </>
      ) : (
        <>
          <div
            data-pw="qr-code-card"
            className="flex flex-col items-center justify-center shrink-0"
            style={{ ...codeBox, marginTop: 24 }}
          >
            {step === "pending" && session && (
              <span data-pw="qr-device-code" className="block">
                <CustomQRCode value={session.qrPayload} size={CODE} bg={C.white} />
              </span>
            )}
            {/* The code is not here yet: its own shape, as a skeleton. */}
            {step === "loading" && (
              <span data-pw="qr-device-code-loading" className="block" style={{ width: CODE, height: CODE }}>
                <Skeleton width={CODE} height={CODE} borderRadius={16} />
              </span>
            )}
            {step === "approved" && (
              <p data-pw="qr-device-approved" className="text-center font-medium" style={{ margin: 0, ...words }}>
                {t("Your phone is now signed in")}
              </p>
            )}
            {step === "denied" && (
              <p data-pw="qr-device-denied" className="text-center font-medium" style={{ margin: 0, ...words }}>
                {t("The sign-in was denied")}
              </p>
            )}
            {(step === "stopped" || step === "error") && (
              <>
                {step === "error" && (
                  <p className="text-center font-medium" style={{ margin: 0, ...words }}>
                    {t("Something went wrong")}
                  </p>
                )}
                <QrLink label={t("Show a new code")} onPress={showNewCode} testId="qr-show-new-code" mt={step === "error" ? 8 : 0} />
              </>
            )}
          </div>
          {/* A phone cannot scan its own screen: the same link opens the app. */}
          {step === "pending" && session && isTouchPhone() && (
            <QrLink label={t("Open in app")} href={session.qrPayload} testId="qr-open-in-app" />
          )}
          {/* The phone's camera, for a browser that shows a code. */}
          {onScan && (step === "pending" || step === "loading") && (
            <QrLink label={t("Scan a code")} onPress={onScan} testId="qr-scan-a-code" mt={8} />
          )}
        </>
      )}
    </QrSheet>
  );
}

/**
 * The QR screens of one host. `open` goes false to close them (a sheet then
 * slides out); the host gives the flow a new `key` for each opening, so every
 * opening starts from the camera or a new code.
 */
export default function QrLinkFlow({
  open,
  signedIn,
  language,
  onSignIn,
  onClose,
  z,
}: {
  open: boolean;
  /**
   * - true: the shopper is signed in on this device (the profile).
   * - false: this phone is signed out and scans the code of a signed-in
   *   device, to sign in here (the login).
   */
  signedIn: boolean;
  language: string;
  /** Signed out only: the other device approved. Collect the tokens and sign in. */
  onSignIn?: (requestId: string) => Promise<void>;
  onClose: () => void;
  /** The layers' z. The login page is over every usual layer, so it gives a higher one. */
  z?: number;
}) {
  const t: Words = (key) => translateFunction(key, language);
  // A computer has no camera to hold to a screen: it starts with its own code.
  const [phone] = useState(isTouchPhone);
  const [view, setView] = useState<"scan" | "code">(signedIn && !phone ? "code" : "scan");
  if (view === "code") {
    return (
      <CodeSheet
        open={open}
        language={language}
        t={t}
        z={z}
        onClose={onClose}
        onScan={phone ? () => setView("scan") : undefined}
      />
    );
  }
  return (
    <ScanSteps
      open={open}
      signedIn={signedIn}
      language={language}
      t={t}
      z={z}
      onSignIn={onSignIn}
      onClose={onClose}
      onShowCode={signedIn ? () => setView("code") : undefined}
    />
  );
}
