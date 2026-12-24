"use client";

import React from "react";
import { getLocalizedCountryName } from "utils/countryData";
import { BrowserIcon, SystemIcon, browserKind, systemKind } from "components/Login/QrDeviceIcons";
import { C, SHEET, lineBox, textTop } from "../demo1Layout";
import { Sheet } from "../ui";
import { MainAnswer, type AskAnswer } from "../screens/AskSheet";
import { deviceParts, type QrDevice } from "./qrScan";

/*
  The parts the QR sheets share (item 8.10). The file has no board for them,
  so they are built from the design's own parts, as AskSheet is: the bottom
  sheet with its handle and the wallet sheet's corners, the centred title and
  grey line, the dark main answer with a word under it, and the grey pills.
*/

/** The highest a QR sheet's top goes; each sheet is as tall as its content. */
const SHEET_TOP = 120;

const LINE_13 = { fontSize: 13, lineHeight: `${lineBox(13)}px` } as const;
const LINE_12 = { fontSize: 12, lineHeight: `${lineBox(12)}px` } as const;

/** The design's small ring that turns while a call runs (the home's "add story" card). */
export function Ring({ testId, size = 24 }: { testId?: string; size?: number }) {
  return (
    <span
      aria-hidden="true"
      data-pw={testId}
      className="block shrink-0 animate-spin rounded-full"
      style={{ width: size, height: size, border: `2px solid ${C.line}`, borderTopColor: C.ink }}
    />
  );
}

/**
 * One QR sheet: the title, the line under it, what the step shows, then the
 * main answer and the other answer. A tap on the dimmed page, or Escape,
 * closes it, but not while an answer is on its way.
 */
export function QrSheet({
  open,
  onClose,
  title,
  text,
  main,
  other,
  children,
  testId,
  z,
}: {
  open: boolean;
  onClose: () => void;
  title?: string;
  text?: string;
  main?: AskAnswer;
  other?: AskAnswer;
  children?: React.ReactNode;
  testId: string;
  z?: number;
}) {
  const waiting = Boolean(main?.busy || other?.busy);
  React.useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !waiting) onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, waiting, onClose]);
  return (
    <Sheet
      open={open}
      onClose={() => !waiting && onClose()}
      y={SHEET_TOP}
      keepHeight
      radius={SHEET.radiusWallet}
      z={z}
      testId={testId}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="flex flex-col items-center w-full min-h-0"
        style={{ paddingInline: 30, paddingBottom: 24 }}
      >
        {title && (
          <h2
            data-pw={`${testId}-title`}
            className="text-center font-bold"
            style={{
              margin: `${textTop(70, 18) - 20}px 0 0`,
              fontSize: 18,
              lineHeight: `${lineBox(18)}px`,
              color: C.ink,
            }}
          >
            {title}
          </h2>
        )}
        {text && (
          <p className="text-center font-normal" style={{ margin: "10px 0 0", color: C.grey, ...LINE_13 }}>
            {text}
          </p>
        )}
        {children}
        {main && <MainAnswer answer={main} waiting={waiting} mt={28} />}
        {other && (
          <button
            type="button"
            data-pw={other.testId}
            disabled={waiting}
            onClick={other.onPress}
            className="shrink-0 font-normal whitespace-nowrap bg-transparent [-webkit-tap-highlight-color:transparent] enabled:cursor-pointer enabled:active:opacity-60"
            style={{
              marginTop: 18,
              padding: "6px 20px",
              color: other.danger ? C.red : C.grey,
              opacity: other.busy ? 0.5 : 1,
              transition: "opacity 0.2s",
              ...LINE_13,
            }}
          >
            {other.label}
          </button>
        )}
      </div>
    </Sheet>
  );
}

/** A blue word that does something (the sheets' links: "Show a new code", "Scan a code"). */
export function QrLink({
  label,
  onPress,
  href,
  testId,
  mt = 16,
}: {
  label: string;
  onPress?: () => void;
  /** With it, the word is a link (the app's own `trydos://` link). */
  href?: string;
  testId: string;
  mt?: number;
}) {
  const style = { marginTop: mt, padding: "6px 12px", color: C.blue, fontSize: 14, lineHeight: `${lineBox(14)}px` };
  const className = "shrink-0 font-medium underline bg-transparent cursor-pointer active:opacity-60";
  return href ? (
    <a href={href} data-pw={testId} className={className} style={style}>
      {label}
    </a>
  ) : (
    <button type="button" data-pw={testId} onClick={onPress} className={className} style={style}>
      {label}
    </button>
  );
}

/** One grey pill: a small mark and a name. */
function Pill({ icon, label, testId }: { icon: React.ReactNode; label: string; testId: string }) {
  return (
    <span
      data-pw={testId}
      className="flex items-center shrink-0 font-normal [&>svg]:block [&>svg]:shrink-0 [&>svg]:w-[16px] [&>svg]:h-[16px]"
      style={{ height: 30, gap: 6, paddingInline: 12, borderRadius: 15, background: C.field, color: C.ink, ...LINE_12 }}
    >
      {icon}
      <bdi>{label}</bdi>
    </span>
  );
}

/**
 * The other device on an approve sheet: the flag with the town and the
 * country, then the browser and the system, each in a grey pill. The names
 * come from the user agent, so they are not translated; the country's name is
 * in the page's language.
 */
export function QrDeviceCard({
  device,
  language,
  t,
}: {
  device: QrDevice;
  language: string;
  t: (key: string) => string;
}) {
  const { country, town, browser, os, name } = deviceParts(device);
  const place = [town, country ? getLocalizedCountryName(country, language) : null].filter(
    (part): part is string => Boolean(part),
  );
  if (!place.length && !browser && !os && !name) {
    return (
      <p data-pw="qr-device" className="text-center font-normal" style={{ margin: "16px 0 0", color: C.grey, ...LINE_13 }}>
        {t("a device")}
      </p>
    );
  }
  return (
    <div
      data-pw="qr-device"
      className="flex flex-col items-center w-full shrink-0"
      style={{ marginTop: 20, padding: "16px 12px", borderRadius: 15, background: C.card }}
    >
      {place.length > 0 && (
        <div className="flex items-center justify-center" style={{ gap: 8 }}>
          {country && (
            <img
              data-pw="qr-device-flag"
              src={`/icons/flag/${country}.svg`}
              alt=""
              width={24}
              height={16}
              className="shrink-0"
              // An unknown code has no flag file. The name still shows.
              onError={(e) => {
                e.currentTarget.style.display = "none";
              }}
            />
          )}
          <span data-pw="qr-device-place" className="font-medium" style={{ color: C.ink, fontSize: 14, lineHeight: `${lineBox(14)}px` }}>
            {place.map((part, i) => (
              <bdi key={i}>
                {i > 0 && ", "}
                {part}
              </bdi>
            ))}
          </span>
        </div>
      )}
      {(browser || os || name) && (
        <div className="flex flex-wrap items-center justify-center" style={{ marginTop: place.length ? 12 : 0, gap: 6 }}>
          {browser && <Pill testId="qr-device-browser" icon={<BrowserIcon kind={browserKind(browser)} />} label={browser} />}
          {os && <Pill testId="qr-device-os" icon={<SystemIcon kind={systemKind(os)} />} label={os} />}
          {name && (
            <Pill
              testId="qr-device-name"
              icon={<SystemIcon kind={systemKind(`${device.platform || ""} ${name}`)} />}
              label={name}
            />
          )}
        </div>
      )}
    </div>
  );
}

/**
 * The line under the device: someone can show the shopper their own code, or
 * send its link. If the shopper approves, that person's device signs in to
 * the shopper's account.
 */
export function ApproveWarning({ t }: { t: (key: string) => string }) {
  return (
    <p
      data-pw="qr-approve-warning"
      className="text-center font-normal"
      style={{ margin: "14px 0 0", color: C.expiry, ...LINE_13 }}
    >
      {t("Approve only if you started this sign-in yourself.")}
    </p>
  );
}
