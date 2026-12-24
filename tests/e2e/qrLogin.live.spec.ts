// QR-01 to QR-04 — signing a second device in with a QR code, on real staging.
//
//   QR-01  a phone approves a computer      QR-02  a phone denies a computer
//   QR-03  a computer approves a phone      QR-04  a computer denies a phone
//
// Two browsers, one real QR picture, no faked answer. Only the camera is fake
// (`harness/fakeCamera.ts`).
//
// **One phone code for the whole file.** QR-01 signs Shopper A in and saves the
// session; the others open it. The sign-in is its own, and does not borrow
// AUTH-01's session: if a QR login ever ends the first device's session, AUTH-03
// would go red for a fault that is not its own.
//
// **QR-01 and QR-03 are red until the comments service has QR sign-in.** They
// then fail on the comments line only. Any other red line is a new fault.

import type { Browser, BrowserContext, Page } from "@playwright/test";

import { expect, test } from "./fixtures";
import { openLoginWidget, requireSignedInShopper } from "./actions/auth";
import { gotoAbout } from "./actions/nav";
import {
  answerQuestion,
  arriveAsWaitingGuest,
  expectFirstDeviceStillSignedIn,
  expectNewDeviceSignedIn,
  expectQuestion,
  expectSameGuest,
  expectScannerWaits,
  openScanner,
  openShopperSheet,
  PHONE_USER_AGENT,
  scanCodeOf,
  showLoginCode,
  signShopperIn,
} from "./actions/qrLogin";
import { hasShopperA } from "./harness/env";
import { installFakeCamera } from "./harness/fakeCamera";
import {
  SESSION_STATE,
  forgetSavedSession,
  handOnSession,
  newLiveContext,
  openSignedInSession,
  saveSession,
} from "./harness/liveSession";
import { recordQrCalls, recordSignInOutcome } from "./harness/session";
import { qrLogin } from "./selectors";

const STATE = SESSION_STATE.qrLogin;

/** QR-01 is the only case that signs in with a phone code.
 *
 *  **Measured on 2026-12-24, on a PC through a tunnel to staging:** QR-01 took
 *  54 and 52 seconds, 25 of them for the phone code. QR-02 took 17, QR-03 31 and
 *  QR-04 14, so those three keep the suite's 120 seconds. */
const QR_01_BUDGET_MS = 150_000;

type Device = { context: BrowserContext; page: Page };

/** The devices of the running case, for the clean-up below. */
let shopper: Device | null = null;
let guest: Device | null = null;

test.beforeEach(() => {
  test.skip(
    !hasShopperA(),
    "TEST_ACCOUNT_PHONE or TEST_ACCOUNT_OTP is not configured — see tests/e2e/README.md.",
  );
});

// Here and not at the end of each case: a case that runs out of time never
// reaches its own last lines, and the next one would open a spent session. The
// guest's session is never saved.
test.afterEach(async () => {
  const [approver, waiter] = [shopper, guest];
  shopper = null;
  guest = null;
  if (approver) await handOnSession(approver.context, approver.page, STATE);
  await approver?.context.close().catch(() => {});
  await waiter?.context.close().catch(() => {});
});

const pageOf = async (
  context: BrowserContext,
  options: { camera: boolean },
): Promise<Device> => {
  if (options.camera) await installFakeCamera(context);
  return { context, page: await context.newPage() };
};

/** Direction A, up to the question: the shopper's phone has scanned the guest's
 *  computer. */
const scanComputerWithPhone = async (computer: Page, phone: Page) => {
  const calls = recordQrCalls([computer, phone], "web");
  const outcome = recordSignInOutcome(computer);

  const guestId = await test.step("a guest opens the shop on a computer", () =>
    arriveAsWaitingGuest(computer));
  await openLoginWidget(computer);

  await test.step("the phone opens its scanner, and the scanner waits", async () => {
    await openShopperSheet(phone, calls);
    await openScanner(phone, calls);
  });
  await test.step("the computer shows a QR code", () =>
    showLoginCode(computer, calls));
  await test.step("the scanner waits, then reads the code on the other screen", async () => {
    await expectScannerWaits(phone, calls);
    await scanCodeOf({ from: computer, phone });
  });
  await test.step("the question and its warning are on screen, and nobody is signed in yet", async () => {
    await expectQuestion(phone, calls);
    await expectSameGuest(computer, guestId, "after the scan and before the tap");
  });

  return { calls, outcome, guestId };
};

/** Direction B, up to the question: the guest's phone has scanned the shopper's
 *  computer. */
const scanComputerWithGuestPhone = async (computer: Page, phone: Page) => {
  const calls = recordQrCalls([computer, phone], "app");
  const outcome = recordSignInOutcome(phone);

  const guestId = await test.step("a guest opens the shop on a phone", () =>
    arriveAsWaitingGuest(phone));

  await test.step("the phone opens its scanner, and the scanner waits", async () => {
    await openLoginWidget(phone);
    // The phone's own code is drawn first: the "Scan a code" button moves down
    // when it appears.
    await showLoginCode(phone, calls);
    await openScanner(phone, calls);
  });
  await test.step("the computer shows a QR code", () =>
    openShopperSheet(computer, calls));
  await test.step("the scanner waits, then reads the code on the other screen", async () => {
    await expectScannerWaits(phone, calls);
    await scanCodeOf({ from: computer, phone });
  });
  await test.step("the question and its warning are on screen, and nobody is signed in yet", async () => {
    await expectQuestion(computer, calls);
    await expectSameGuest(phone, guestId, "after the scan and before the tap");
  });

  return { calls, outcome, guestId };
};

/** Open the session QR-01 saved, on a phone or on a computer. */
const openSavedShopper = async (
  browser: Browser,
  options: { phone: boolean },
): Promise<{ device: Device; shopperId: number }> => {
  const context = await openSignedInSession(browser, STATE, "QR-01", {
    ...(options.phone ? { userAgent: PHONE_USER_AGENT } : {}),
  });
  const device = await pageOf(context, { camera: options.phone });
  shopper = device;
  await gotoAbout(device.page, { country: "sy" });
  const { accountId } = await requireSignedInShopper(device.page, {
    who: "Shopper A, whose session QR-01 saved,",
  });
  expect(accountId, "the app could not name Shopper A").not.toBeNull();
  return { device, shopperId: accountId! };
};

test("QR-01 a signed-in phone approves a computer, and the computer is signed in", async ({
  browser,
}) => {
  test.setTimeout(QR_01_BUDGET_MS);
  forgetSavedSession(STATE);

  const phone = await pageOf(
    await newLiveContext(browser, { userAgent: PHONE_USER_AGENT }),
    { camera: true },
  );
  shopper = phone;
  const computer = await pageOf(await newLiveContext(browser), { camera: false });
  guest = computer;

  const shopperId = await test.step("Shopper A signs in on the phone", async () => {
    await signShopperIn(phone.page);
    const { accountId } = await requireSignedInShopper(phone.page);
    // Before any QR check, so a red line below does not take the other cases
    // with it.
    await saveSession(phone.context, STATE);
    expect(accountId, "the app could not name Shopper A").not.toBeNull();
    return accountId!;
  });

  const { calls, outcome } = await scanComputerWithPhone(computer.page, phone.page);

  await test.step("the phone approves, and says so", () =>
    answerQuestion({
      shopper: phone.page,
      answer: "approve",
      says: [
        {
          what: 'the phone never said "The browser is now signed in"',
          line: qrLogin.scanApproved(phone.page),
        },
      ],
      calls,
    }));
  await test.step("every service signed the new device in", () =>
    expectNewDeviceSignedIn({ page: computer.page, outcome, shopperId, calls }));
  await test.step("the first device is still signed in after its pass is renewed", () =>
    expectFirstDeviceStillSignedIn(phone.page, shopperId));
});

test("QR-02 a phone denies a computer, and the computer stays a guest", async ({
  browser,
}) => {
  const { device: phone } = await openSavedShopper(browser, { phone: true });
  const computer = await pageOf(await newLiveContext(browser), { camera: false });
  guest = computer;

  const { calls, guestId } = await scanComputerWithPhone(computer.page, phone.page);

  await test.step("the phone denies, and both devices say so", () =>
    answerQuestion({
      shopper: phone.page,
      answer: "deny",
      says: [
        {
          what: 'the phone never said "The sign-in was denied"',
          line: qrLogin.scanDenied(phone.page),
        },
        {
          what: 'the computer never said "Login was declined on your phone"',
          line: qrLogin.declined(computer.page),
        },
      ],
      calls,
    }));
  await test.step("the computer is still a guest", () =>
    expectSameGuest(computer.page, guestId, "after the phone denied it"));
});

test("QR-03 a signed-in computer approves a phone, and the phone is signed in", async ({
  browser,
}) => {
  const { device: computer, shopperId } = await openSavedShopper(browser, {
    phone: false,
  });
  const phone = await pageOf(
    await newLiveContext(browser, { userAgent: PHONE_USER_AGENT }),
    { camera: true },
  );
  guest = phone;

  const { calls, outcome } = await scanComputerWithGuestPhone(
    computer.page,
    phone.page,
  );

  await test.step("the computer approves, and says so", () =>
    answerQuestion({
      shopper: computer.page,
      answer: "approve",
      says: [
        {
          what: 'the computer never said "Your phone is now signed in"',
          line: qrLogin.deviceApproved(computer.page),
        },
      ],
      calls,
    }));
  await test.step("every service signed the new device in", () =>
    expectNewDeviceSignedIn({ page: phone.page, outcome, shopperId, calls }));
  await test.step("the first device is still signed in after its pass is renewed", () =>
    expectFirstDeviceStillSignedIn(computer.page, shopperId));
});

test("QR-04 a computer denies a phone, and the phone stays a guest", async ({
  browser,
}) => {
  const { device: computer } = await openSavedShopper(browser, { phone: false });
  const phone = await pageOf(
    await newLiveContext(browser, { userAgent: PHONE_USER_AGENT }),
    { camera: true },
  );
  guest = phone;

  const { calls, guestId } = await scanComputerWithGuestPhone(
    computer.page,
    phone.page,
  );

  await test.step("the computer denies, and both devices say so", () =>
    answerQuestion({
      shopper: computer.page,
      answer: "deny",
      says: [
        {
          what: 'the computer never said "The sign-in was denied"',
          line: qrLogin.deviceDenied(computer.page),
        },
        {
          what: 'the phone never said "The sign-in was denied"',
          line: qrLogin.scanDenied(phone.page),
        },
      ],
      calls,
    }));
  await test.step("the phone is still a guest", () =>
    expectSameGuest(phone.page, guestId, "after the computer denied it"));
});
