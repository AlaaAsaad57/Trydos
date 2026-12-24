// Signing a second device in with a QR code.
//
// Two browsers play the two devices. The **shopper** is signed in and approves.
// The **guest** waits to be signed in. Which of them is the phone depends on the
// direction:
//
//   A  the guest is a computer and shows the code; the shopper's phone scans it.
//   B  the shopper is a computer and shows the code; the guest's phone scans it.
//
// ---------------------------------------------------------------------------
// The QR link must never reach the output
//
// The job log is public. The code's picture holds the link in its `aria-label`
// and "Open in app" holds it in its `href`, and Playwright prints the element it
// was working on when a step fails. So nothing here touches either element, and
// every click goes through `safely`, which throws a **new** error with redacted
// text. The old error would not do: the reporter prints its stack.

import { expect, type Locator, type Page } from "@playwright/test";

import { qrLogin, prompt } from "../selectors";
import { gotoAbout, gotoHome } from "./nav";
import { gotoSettings } from "./profile";
import {
  attemptAuth,
  openCartAndProveBackendAnswered,
  proveSignInLanded,
  requireSignedInShopper,
  signedInSession,
  whoAmIWhenReady,
} from "./auth";
import { envValue } from "../harness/env";
import { showToCamera } from "../harness/fakeCamera";
import { redact } from "../harness/redact";
import { waitForRenewalSettled } from "../harness/renewalGate";
import {
  ACCESS_COOKIE,
  credentialsChangedSince,
  credentialsHeld,
  snapshotCredentials,
  spoilCredentials,
  type QrCallRecorder,
  type SignInOutcomeRecorder,
} from "../harness/session";

/** The shop's country for these cases. */
const COUNTRY = "sy";

/** What the app reads to show the phone buttons (`isTouchPhone`). */
export const PHONE_USER_AGENT =
  "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36";

/** Two cookies written by one round trip to the gateway. The same limit as a
 *  guest's first visit has in `actions/auth.ts`, for the same reason. */
const GUEST_READY_MS = 45_000;
/** A call to core plus the drawing. */
const CODE_DRAWN_MS = 20_000;
/** The camera, the reader, and one call to core. */
const SCAN_READ_MS = 20_000;
/** One call to core, or the other device's next 2-second question. */
const ANSWER_SHOWN_MS = 20_000;
/** The next question (2 s), the collect call (up to 10 s), then the sign-in to
 *  chat, stories and comments (up to 10 s). Doubled for a slow night. */
const NEW_DEVICE_MS = 45_000;
const RENEWED_MS = 15_000;

/** Run one step; when it fails, throw a new error that says which step it was
 *  and holds no secret. */
const safely = async <T>(step: string, act: () => Promise<T>): Promise<T> => {
  try {
    return await act();
  } catch (error) {
    throw new Error(`${step}. ${redact(error)}`);
  }
};

/** Sign Shopper A in with a phone code, and leave the login widget shut. */
export const signShopperIn = async (page: Page): Promise<void> => {
  await gotoAbout(page, { country: COUNTRY });

  const outcome = await safely(
    "Shopper A's sign-in with a phone code did not finish, so the QR login was never reached",
    () =>
      attemptAuth(page, {
        intent: "login",
        phone: envValue("TEST_ACCOUNT_PHONE"),
        method: "whatsapp",
        otp: envValue("TEST_ACCOUNT_OTP"),
      }),
  );
  await requireSignedInShopper(page, { outcome, who: "Shopper A" });

  await page.keyboard.press("Escape").catch(() => {});
  await expect(
    prompt.phoneEntry(page),
    "the login widget stayed open after Shopper A signed in",
  ).toBeHidden();
};

/** Open the shop as a new guest, and return the guest's id.
 *
 *  Waits for both passes. The QR screen asks core for a code as soon as it
 *  opens; without a pass that call is refused, and the screen never asks again. */
export const arriveAsWaitingGuest = async (page: Page): Promise<number> => {
  await gotoAbout(page, { country: COUNTRY });

  await expect
    .poll(async () => (await credentialsHeld(page)).length, {
      timeout: GUEST_READY_MS,
      message:
        "the waiting device never got its guest passes from the GATEWAY, so the QR login could not start",
    })
    .toBe(2);

  return (await whoAmIWhenReady(page))!;
};

/** Is this device still the guest it was?
 *
 *  Three questions, because one is not enough: `signedInSession` also answers
 *  "not verified" when it could read nothing at all. */
export const expectSameGuest = async (
  page: Page,
  guestId: number,
  when: string,
): Promise<void> => {
  const session = await signedInSession(page);
  expect(
    session.accountId,
    `the app did not say who the waiting device is ${when}, so nothing proves that it is still a guest`,
  ).not.toBeNull();
  expect(
    session.accountId,
    `the waiting device changed to another account ${when}`,
  ).toBe(guestId);
  expect(
    session.phoneVerified,
    `the waiting device is signed in ${when}, and nobody approved it`,
  ).toBe(false);
};

/** Wait until the code is on this device's screen.
 *
 *  The box is there while the code loads, so the picture inside it is counted.
 *  A count never prints the picture's label. */
const waitForCode = async (page: Page, calls: QrCallRecorder): Promise<void> => {
  await expect
    .poll(() => qrLogin.drawnCodes(page).count(), { timeout: CODE_DRAWN_MS })
    .toBe(1)
    .catch(() => {
      throw new Error(
        `the QR code was never drawn, so there was nothing to scan. ${calls.story()}`,
      );
    });
};

const DEAD_SESSION =
  "CORE no longer accepts Shopper A's saved session, so this case never reached the QR login";

/** Press "Web" on the shopper's profile page until `opened` is on screen.
 *
 *  Pressed more than once: the button does nothing until the page holds the
 *  shopper's own data, which arrives after the page is drawn. */
const pressWebOnProfile = async (page: Page, opened: Locator): Promise<void> => {
  await gotoSettings(page);
  for (let press = 0; press < 3 && !(await opened.isVisible()); press += 1) {
    await safely("the Web button on the profile page could not be pressed", () =>
      qrLogin.openSheet(page).click(),
    );
    await opened
      .waitFor({ state: "visible", timeout: 5_000 })
      .catch(() => undefined);
  }
  if (await opened.isVisible()) return;

  const { phoneVerified } = await signedInSession(page);
  throw new Error(
    phoneVerified
      ? "the Web button on the profile page was pressed three times and opened nothing for a signed-in shopper"
      : `${DEAD_SESSION}: the app now shows a guest`,
  );
};

/** Show the QR code on the shopper's computer, and prove core still accepts the
 *  session.
 *
 *  The sheet asks core for a code as soon as it opens, so its answer is the
 *  proof. A first 401 is normal: a saved pass is often older than 60 seconds. */
export const openShopperSheet = async (
  page: Page,
  calls: QrCallRecorder,
): Promise<void> => {
  await pressWebOnProfile(page, qrLogin.code(page));

  const answer = (): number | undefined =>
    calls.statuses("device/create").find((status) => status !== 401);
  await expect
    .poll(answer, { timeout: CODE_DRAWN_MS })
    .not.toBeUndefined()
    .catch(() => {
      throw new Error(
        calls.statuses("device/create").length > 0
          ? `${DEAD_SESSION}: it answered 401, also after a renewal`
          : "the profile page never asked CORE for a QR code",
      );
    });
  expect(
    answer(),
    answer() === 403
      ? DEAD_SESSION
      : `CORE did not make a QR code for Shopper A: it answered ${answer()}`,
  ).toBe(200);

  await waitForCode(page, calls);
};

/** Open the camera of the shopper's signed-in phone, and prove that it waits.
 *
 *  On a phone, "Web" opens the camera at once, with no code first. So core is
 *  asked nothing here: the first call that shows it still accepts this session
 *  is the scan itself, and `expectQuestion` prints that answer. */
export const openShopperScanner = async (
  page: Page,
  calls: QrCallRecorder,
): Promise<void> => {
  await pressWebOnProfile(page, qrLogin.scannerClose(page));
  await expectScannerWaits(page, calls);
};

/** Open the camera from the login's QR sheet on a guest's phone, and prove that
 *  it waits.
 *
 *  Nothing is in front of the camera yet, so the scanner must stay open and
 *  report no code. */
export const openGuestScanner = async (
  page: Page,
  calls: QrCallRecorder,
): Promise<void> => {
  await safely('"Scan a code" could not be pressed on the phone', () =>
    qrLogin.scanACode(page).click(),
  );
  await expect(
    qrLogin.scannerClose(page),
    "the phone's camera view did not open",
  ).toBeVisible();
  await expectScannerWaits(page, calls);
};

/** The scanner is still looking, and it told core about no code. */
export const expectScannerWaits = async (
  page: Page,
  calls: QrCallRecorder,
): Promise<void> => {
  await expect(
    qrLogin.scannerClose(page),
    "the scanner closed before it was shown a code",
  ).toBeVisible();
  expect(
    [...calls.statuses("scan/scanned"), ...calls.statuses("scan/claim")],
    "the scanner reported a code before it was shown one",
  ).toEqual([]);
};

/** Show the QR code on the login widget, already open on its first screen. */
export const showLoginCode = async (
  page: Page,
  calls: QrCallRecorder,
): Promise<void> => {
  await safely("the QR button on the login widget could not be pressed", () =>
    qrLogin.showCode(page).click(),
  );
  await waitForCode(page, calls);
};

/** Hold the code on one device's screen in front of the phone's camera. */
export const scanCodeOf = async (
  options: { from: Page; phone: Page },
): Promise<void> => {
  const picture = await safely(
    "the code on the other device's screen could not be photographed",
    () => qrLogin.code(options.from).screenshot(),
  );
  await safely("the picture could not be shown to the phone's camera", () =>
    showToCamera(options.phone, picture),
  );
};

/** "Log in on this device?" is on the shopper's screen, with its warning. */
export const expectQuestion = async (
  page: Page,
  calls: QrCallRecorder,
): Promise<void> => {
  const shown = await qrLogin
    .approve(page)
    .waitFor({ state: "visible", timeout: SCAN_READ_MS })
    .then(() => true)
    .catch(() => false);
  expect(
    shown,
    `the scan never led to the question "Log in on this device?" on the shopper's screen. ${calls.story()}`,
  ).toBe(true);
  await expect(
    qrLogin.deny(page),
    "the question offers no way to say no",
  ).toBeVisible();
  await expect(
    qrLogin.warning(page),
    'the question is shown without its warning "Approve only if you started this sign-in yourself"',
  ).toBeVisible();
};

/** Tap Approve or Deny, and see each device say so.
 *
 *  The lines stay for 1.5 seconds, so every watcher starts before the tap. */
export const answerQuestion = async (options: {
  shopper: Page;
  answer: "approve" | "deny";
  says: { what: string; line: ReturnType<typeof qrLogin.approve> }[];
  calls: QrCallRecorder;
}): Promise<void> => {
  const { shopper, answer, says, calls } = options;
  const watchers = says.map(async ({ what, line }) => {
    const seen = await line
      .waitFor({ state: "visible", timeout: ANSWER_SHOWN_MS })
      .then(() => true)
      .catch(() => false);
    return seen ? null : what;
  });

  await safely(`"${answer}" could not be pressed`, () =>
    qrLogin[answer](shopper).click(),
  );
  const missing = (await Promise.all(watchers)).filter((what) => what !== null);
  expect(missing, `after "${answer}", these never showed. ${calls.story()}`).toEqual([]);
};

/** The new device is signed in: to the same account, and to every service.
 *
 *  Soft, so one missing service hides neither the others nor the check on the
 *  first device that follows. */
export const expectNewDeviceSignedIn = async (options: {
  page: Page;
  outcome: SignInOutcomeRecorder;
  shopperId: number;
  calls: QrCallRecorder;
}): Promise<void> => {
  const { page, outcome, shopperId, calls } = options;

  // First the answer, then the session. Read too early, a healthy sign-in still
  // shows a guest.
  const answered = await outcome.waitForOutcome(NEW_DEVICE_MS);
  expect(
    answered,
    `the new device never got its sign-in answer. ${calls.story()}`,
  ).toBe(true);

  const session = await signedInSession(page);
  expect
    .soft(
      session.accountId,
      "the QR login signed the new device in to a DIFFERENT account than the one that approved it",
    )
    .toBe(shopperId);

  await proveSignInLanded(page, outcome, session);

  // The app can store data from a refused answer (`utils/server/finishLogin.ts`),
  // so "there is data" is not enough for these two.
  for (const service of ["CHAT", "STORIES"] as const) {
    expect
      .soft(
        outcome.named(service),
        `the app reported that ${service} refused the QR sign-in`,
      )
      .toBe(false);
  }
};

/** The device that approved is still signed in, also after its pass is renewed. */
export const expectFirstDeviceStillSignedIn = async (
  page: Page,
  shopperId: number,
): Promise<void> => {
  // The home page, because the cart control is not clickable on Settings.
  await gotoHome(page);
  await waitForRenewalSettled(page);

  // Break the pass, and only then remember the pair. Remembered before, the
  // breaking itself would count as a change.
  await spoilCredentials(page, [ACCESS_COOKIE]);
  const broken = await snapshotCredentials(page);

  await openCartAndProveBackendAnswered(page);
  await expect
    .poll(
      async () => {
        const changed = await credentialsChangedSince(page, broken);
        return changed.access && changed.refresh;
      },
      {
        timeout: RENEWED_MS,
        message:
          "CORE did not renew the first device's passes after the QR login, so nothing proves that its session is still alive",
      },
    )
    .toBe(true);

  const session = await signedInSession(page);
  expect(
    session.accountId,
    "the device that approved the QR login now belongs to another account",
  ).toBe(shopperId);
  expect(
    session.phoneVerified,
    "the device that approved the QR login is a guest now: the QR login ended its session",
  ).toBe(true);
};
