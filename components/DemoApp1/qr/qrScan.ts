import { QrLoginError, type ScannedQr } from "services/qrLogin";

/*
  The rules of the QR screens of the new design (item 8.10 of
  UI-MIGRATION-MISSING-FEATURES.md). No drawing here, so a test can read them.

  Two directions (services/qrLogin):
   - A: a signed-out browser shows a `web` code, a signed-in phone scans it
     and approves.
   - B: a signed-in device shows an `app` code, a signed-out phone scans it,
     and the signed-in device approves the phone.
*/

/**
 * What the scanner shows after the camera found a code.
 *
 * - 'scanning'  the camera looks for a Trydos code
 * - 'working'   a call is running
 * - 'confirm'   A: where the browser is, with Approve and Deny
 * - 'waiting'   B: claimed, the other device must approve
 * - 'approved'  A: the browser is signed in
 * - 'denied'    the sign-in was denied
 * - 'failed'    the code is of no use here: why, with "Scan again"
 */
export type ScanStep = "scanning" | "working" | "confirm" | "waiting" | "approved" | "denied" | "failed";

/**
 * What the code sheet of a signed-in device shows (direction B).
 *
 * - 'loading'   a code is being made
 * - 'pending'   the code is on show, no phone claimed it yet
 * - 'claimed'   a phone claimed it: its details, with Approve and Deny
 * - 'approved'  the phone is signed in
 * - 'denied'    the shopper said no
 * - 'stopped'   too many codes ran out in a row: wait for "Show a new code"
 * - 'error'     a call failed
 */
export type CodeStep = "loading" | "pending" | "claimed" | "approved" | "denied" | "stopped" | "error";

/** How long "signed in" or "denied" stays before the sheet closes, in ms. */
export const DONE_CLOSE_MS = 1500;

/**
 * A signed-in phone approves a browser (`web`). A signed-out phone signs
 * itself in (`app`). Any other pair calls nothing.
 */
export const codeFitsScreen = (qr: ScannedQr, signedIn: boolean) =>
  qr.kind === (signedIn ? "web" : "app");

/** The words for a code that does not fit this screen, as an English key. */
export const WRONG_SCREEN_KEY = "This code is not for this screen";

/**
 * The words for a refused call, as an English key. The backend's own message
 * is never shown.
 */
export function scanFailKey(error: unknown): string {
  const status = error instanceof QrLoginError ? error.status : 0;
  if (status === 409) return "This code was used on another device";
  if (status === 410 || status === 404) return "This code expired";
  return "Something went wrong";
}

/**
 * True when asking again cannot change the answer: this phone no longer holds
 * the secret (403), or the code is already decided (409).
 */
export function waitingIsOver(error: unknown): boolean {
  const status = error instanceof QrLoginError ? error.status : 0;
  return status === 403 || status === 409;
}

/** What an approve sheet knows about the other device. Every field may be missing. */
export type QrDevice = {
  browser?: string | null;
  os?: string | null;
  city?: string | null;
  region?: string | null;
  /** A 2-letter country code, such as "SY". */
  country?: string | null;
  /** The device name of an app claim, such as "Alaa's iPhone" or "Chrome, iOS". */
  name?: string | null;
  /** The platform of an app claim: "ios", "android" or "web". */
  platform?: string | null;
};

const COUNTRY_CODE = /^[A-Za-z]{2}$/;

/**
 * The parts of a device the approve sheet draws: the country code for the
 * flag, the town, the browser and the system, or the name of an app.
 *
 * A web claim is named "<browser>, <system>" (app/api/qr-login/scan/claim),
 * and the core backend does not answer the two apart yet, so the name is
 * split.
 */
export function deviceParts(device: QrDevice) {
  let browser = device.browser || null;
  let os = device.os || null;
  if (!browser && !os && device.platform === "web" && device.name?.includes(", ")) {
    [browser, os] = device.name.split(", ");
  }
  return {
    country: device.country && COUNTRY_CODE.test(device.country) ? device.country.toLowerCase() : null,
    town: device.city || device.region || null,
    browser,
    os,
    // A native app claim has only a name and a platform.
    name: !browser && !os ? device.name || null : null,
  };
}
