// What a shopper does with their own details.
//
// Follows the rules in `nav.ts`: `page` first then one options object, an
// action asserts its own success, an action returns what the spec needs, and no
// spec ever sees a raw selector.
//
// ---------------------------------------------------------------------------
// Nothing here returns the account's name, phone or e-mail
//
// They are not credentials, but this repository is public and a failure message
// is published, so a helper that hands a name back to a spec is one careless
// `expect(name).toBe(other)` away from printing it. Every comparison therefore
// happens **inside** this module (or inside the browser) and comes back as a
// boolean. The one exception is `readName`, which a spec needs so it can put the
// original back afterwards — it is held in a variable and never asserted on.

import { expect, type Locator, type Page, type Response } from "@playwright/test";

import { auth, profile } from "../selectors";
import { chooseRegionIfAsked, localePrefix } from "./nav";
import { openPage } from "../harness/pageOpen";
import { waitForRenewalSettled } from "../harness/renewalGate";
import { watchCommentCall } from "./productComments";

/** Open a settings screen under the locale prefix, and wait for it to settle.
 *
 *  Exported because the checklist is a settings screen too (`actions/wishlist.ts`)
 *  and needs this exact settle, not a second one written to look like it. */
export const gotoUnderLocale = async (
  page: Page,
  path: string,
): Promise<void> => {
  const prefix = localePrefix(page);
  expect(
    prefix,
    "no country-and-language prefix in the address yet — open a storefront page first",
  ).not.toBe("");

  // Every caller is a signed-in page, and leaving one while it renews its
  // credential spends the session (`harness/renewalGate.ts`). CI run
  // 36395039292 lost Shopper B that way on the way into the seller dashboard.
  await waitForRenewalSettled(page);
  await openPage(page, `/${prefix}${path}`);
  await chooseRegionIfAsked(page);

  // Wait for the page to stop fetching, and this is not tidiness — it replaces
  // something that used to happen by accident.
  //
  // `chooseRegionIfAsked` above waited a flat 10 seconds for a country picker
  // that cannot appear on a path already carrying its locale prefix. That wait
  // was dead as a *picker* wait and every settings screen paid it, so it was
  // removed. It turned out to be alive as a **settle**: the callers below return
  // as soon as their first marker is visible, while the screen's own data — the
  // address list, for one — is still in the air. `PROF-07` read that list before
  // it arrived and reported "the address list did not grow" for an account whose
  // list had simply not loaded.
  //
  // So this waits for the real signal instead of a number that happened to be
  // long enough. `networkidle` is not it: Playwright calls the page idle after
  // 500 ms with no connections, and what is wanted is a quiet *window*.
  //
  // **This does not fix the chat layer, and no wait here can.** Four cases in
  // `profile.scripted.spec.ts` also went red when the ten seconds went, and it
  // looked like the same fault. It is not: `services/chat.ts` refetches the
  // channel list from inside a Firebase realtime listener, so that call answers
  // to a push with no deadline rather than to anything this navigation did.
  // Three attempts here failed before that was understood — a quiet window, a
  // longer one, then a longer cap. It is handled in `actions/mock.ts` now, where
  // the guard simply stops counting the chat layer's own traffic against a case
  // that did not cause it.
  await waitForPageQuiet(page);
};

/** Wait until the page has made no request for a while.
 *
 *  Playwright has no primitive for this. `networkidle` resolves on the first
 *  500 ms gap, which a late burst sits right after — see the caller above.
 *
 *  1 second of silence, and the timer restarts on every new request, so a burst
 *  that begins during the wait extends it rather than slipping past. Hitting the
 *  cap is not a failure — the caller has already asserted its own marker, and
 *  this only decides how settled the page is underneath.
 *
 *  **The cap is 4 seconds, and it is deliberately modest.** It was briefly 6,
 *  then 12, on a theory that the chat layer woke late and a long enough window
 *  would clear it. That theory was wrong: `services/chat.ts` refetches the
 *  channel list from inside a Firebase realtime listener, so a push has no
 *  deadline and there is no window that clears it. That race is handled where it
 *  belongs now, in `actions/mock.ts`.
 *
 *  What is left for this helper is the job it actually does: `PROF-07` read the
 *  address list before it arrived, and one quiet second fixes that. The cap only
 *  bites on a screen that never falls quiet, and there is no longer any reason
 *  to sit on one. */
const waitForPageQuiet = async (
  page: Page,
  options: { quietMs?: number; timeoutMs?: number } = {},
): Promise<void> => {
  const quietMs = options.quietMs ?? 1_000;
  const timeoutMs = options.timeoutMs ?? 4_000;

  const deadline = Date.now() + timeoutMs;
  let lastRequestAt = Date.now();

  const seen = (): void => {
    lastRequestAt = Date.now();
  };

  page.on("request", seen);
  try {
    while (Date.now() < deadline) {
      if (Date.now() - lastRequestAt >= quietMs) return;
      await page.waitForTimeout(100);
    }
  } finally {
    // Always removed. A listener left on the page fires for every later request
    // in the case, and this helper is called on nearly every settings screen.
    page.off("request", seen);
  }
};

/** Open the shopper's profile page (`/settings`), where their card sits.
 *
 *  The app serves this page to a signed-in shopper only and sends a guest to
 *  the login, so arriving is already an answer about the session. */
export const gotoSettings = async (page: Page): Promise<void> => {
  await gotoUnderLocale(page, "/settings");
  await expect(
    profile.page(page),
    "the settings page did not render. The app sends a guest from here to the login, so this also means it holds no signed-in shopper",
  ).toBeVisible();
};

/** How long the shopper's own data may take to fill a screen that is drawn. */
const FILLED_MS = 15_000;

/** Give a field time to be filled from the account. Never fails: an empty
 *  field is a real answer, and the caller judges it. */
const waitUntilFilled = async (field: Locator): Promise<void> => {
  await expect(field)
    .not.toHaveValue("", { timeout: FILLED_MS })
    .catch(() => undefined);
};

/** Open the personal-info form.
 *
 *  Waits for the name to arrive: the screen draws its fields first and fills
 *  them from the account after. */
export const gotoPersonalInfo = async (page: Page): Promise<void> => {
  await gotoUnderLocale(page, "/settings/profile/info");
  await expect(
    profile.nameField(page),
    "the personal-info form did not render",
  ).toBeVisible();
  await waitUntilFilled(profile.nameField(page));
};

/** Open the client-information screen, where the account's phone is. */
export const gotoClientInfo = async (page: Page): Promise<void> => {
  await gotoUnderLocale(page, "/settings/profile/client-info");
  await expect(
    profile.clientInfoScreen(page),
    "the client-information screen did not render",
  ).toBeVisible();
};

/** Make a form screen editable, the way a shopper does: with its Edit button.
 *
 *  Every form opens to read, with its fields read-only. Pressed more than
 *  once, because a press before the page is ready does nothing. */
const startEditing = async (
  screen: Locator,
  field: Locator,
  what: string,
): Promise<void> => {
  const readOnly = async (): Promise<boolean> =>
    (await field.getAttribute("readonly")) !== null;

  for (let press = 0; press < 3 && (await readOnly()); press += 1) {
    await profile.editButton(screen).click();
    await expect(field)
      .toBeEditable({ timeout: 3_000 })
      .catch(() => undefined);
  }
  await expect(
    field,
    `Edit was pressed three times and ${what} stayed read-only`,
  ).toBeEditable({ timeout: 3_000 });
};

const editPersonalInfo = (page: Page): Promise<void> =>
  startEditing(
    profile.infoScreen(page),
    profile.nameField(page),
    "the personal-info form",
  );

const editSize = (page: Page): Promise<void> =>
  startEditing(
    profile.sizeScreen(page),
    profile.heightField(page),
    "the size form",
  );

/** What the profile page says about the visitor. Booleans only. */
export const readProfileCard = async (
  page: Page,
): Promise<{ shown: boolean; unverified: boolean }> => ({
  shown: await profile.card(page).isVisible(),
  // Waited for: until the account's data arrives, the page treats everybody as
  // unverified. Counted, not "visible": the card sits in a slider.
  unverified: await expect(profile.unverifiedMark(page))
    .toHaveCount(0, { timeout: FILLED_MS })
    .then(() => false)
    .catch(() => true),
});

/** Press the photo on the card, and say whether the picture screen opened.
 *
 *  Pressed more than once, because a press before the page is ready does
 *  nothing. */
export const openPictureFromCard = async (page: Page): Promise<boolean> => {
  const arrived = profile.changePhotoMenu(page);
  for (let press = 0; press < 3 && !(await arrived.isVisible()); press += 1) {
    await profile
      .photoOnCard(page)
      .click({ timeout: 10_000 })
      .catch(() => undefined);
    await arrived
      .waitFor({ state: "visible", timeout: 10_000 })
      .catch(() => undefined);
  }
  return await arrived.isVisible();
};

/** Does the client-information screen mark the account as verified?
 *
 *  Its value is empty for an account with no usable phone. The word is
 *  translated, so only "there is a word" is asked. */
export const accountIsMarkedVerified = async (page: Page): Promise<boolean> =>
  await expect(profile.verifiedMark(page))
    .not.toBeEmpty({ timeout: FILLED_MS })
    .then(() => true)
    .catch(() => false);

/** Does the page show the name the app itself holds for this account?
 *
 *  Both values are read and compared **in the browser**, so neither reaches
 *  Node and neither can be printed. An empty stored name answers `false` rather
 *  than matching an empty card. Asked again for a while, because the page draws
 *  first and fills the card after. */
export const cardShowsAccountName = async (page: Page): Promise<boolean> =>
  await expect
    .poll(
      () =>
        page.evaluate(async () => {
          const stored = await fetch("/api/auth/me", {
            method: "POST",
            credentials: "include",
          })
            .then((response) => response.json())
            .then((body) => String(body?.user?.name ?? "").trim())
            .catch(() => "");

          if (!stored) return false;

          return (document.body.innerText ?? "").includes(stored);
        }),
      { timeout: FILLED_MS, intervals: [500, 2_000, 4_000] },
    )
    .toBe(true)
    .then(() => true)
    .catch(() => false);

/** The name currently in the form.
 *
 *  Held by a spec so it can be put back. Never assert on it — see the note at
 *  the top of this file. */
export const readName = async (page: Page): Promise<string> =>
  (await profile.nameField(page).inputValue()).trim();

/** Is the form showing this exact name? Compared here so the value stays here. */
export const nameFieldIs = async (
  page: Page,
  options: { name: string },
): Promise<boolean> => (await readName(page)) === options.name;

/** Does the client-information screen show the account's own number?
 *
 *  Compared in the browser against what the app holds, so the number never
 *  reaches Node. Digits only on both sides: the screen draws the number with
 *  spaces in it. */
export const shownPhoneMatchesAccount = async (page: Page): Promise<boolean> => {
  await expect(profile.accountPhone(page))
    .not.toBeEmpty({ timeout: FILLED_MS })
    .catch(() => undefined);

  return page.evaluate(async () => {
    const digits = (value: unknown) => String(value ?? "").replace(/\D/g, "");

    const stored = await fetch("/api/auth/me", {
      method: "POST",
      credentials: "include",
    })
      .then((response) => response.json())
      .then((body) => digits(body?.user?.phone))
      .catch(() => "");

    if (!stored) return false;

    const shown = document.querySelector('[data-pw="demo-client-info-phone"]');
    return digits(shown?.textContent) === stored;
  });
};

/** What the form says under the field it refused, or `null`.
 *
 *  A save that never reaches a backend is nearly always one of these, and
 *  saying which one turns "nothing was sent" into a finished answer. */
export const visibleValidationMessage = async (
  page: Page,
): Promise<string | null> => {
  const error = profile.fieldErrors(page).first();
  if (!(await error.isVisible())) return null;
  return (await error.textContent())?.trim() || null;
};

/** Put a name in the form. Does not save. */
export const typeName = async (
  page: Page,
  options: { name: string },
): Promise<void> => {
  await editPersonalInfo(page);
  const field = profile.nameField(page);
  await field.fill(options.name);
  await expect(
    field,
    "the name field did not take what was typed into it",
  ).toHaveValue(options.name);
};

/** What a save came to. An outcome and not an assertion, because "the form
 *  refused it" is a real answer a spec may want to judge itself (rule 5 in
 *  `nav.ts`). */
export type SaveOutcome = {
  saved: boolean;
  /** What the screen said when it refused, when it said something. */
  refusedWith: string | null;
};

/** How long a refusal's messages get to reach the screen before a caller
 *  counts them. */
const REFUSAL_SETTLE_MS = 1_000;

/** Press a form's Save and wait for the form's own signal that it went through.
 *
 *  **The new screens do not leave after a save.** They stay, and their fields
 *  become read-only again. That happens only after every backend took the
 *  change, so it is the app saying it saved.
 *
 *  A refused save keeps the form open. Its Save goes away while the save is
 *  sent and comes back after a refusal, so "gone, then back" is a refusal and
 *  there is no need to wait out the whole time. */
const pressSaveAndJudge = async (
  page: Page,
  options: {
    button: Locator;
    field: Locator;
    said: () => Promise<string | null>;
    timeoutMs?: number;
  },
): Promise<SaveOutcome> => {
  const { button, field, said } = options;
  await expect(
    button,
    "there is no Save control on the form. It is drawn only while something is changed",
  ).toBeVisible();
  await button.click();

  const deadline = Date.now() + (options.timeoutMs ?? 45_000);
  let sending = false;
  while (Date.now() < deadline) {
    if ((await field.getAttribute("readonly")) !== null) {
      return { saved: true, refusedWith: null };
    }
    const message = await said();
    if (message !== null) return { saved: false, refusedWith: message };

    const offered = await button.isVisible();
    if (!offered) sending = true;
    else if (sending) {
      await page.waitForTimeout(REFUSAL_SETTLE_MS);
      return { saved: false, refusedWith: await said() };
    }
    await page.waitForTimeout(200);
  }
  return { saved: false, refusedWith: await said() };
};

/** Save the personal-info form. */
export const attemptSave = async (
  page: Page,
  options: { timeoutMs?: number } = {},
): Promise<SaveOutcome> =>
  pressSaveAndJudge(page, {
    button: profile.saveButton(page),
    field: profile.nameField(page),
    said: () => visibleValidationMessage(page),
    timeoutMs: options.timeoutMs,
  });

/** Is a gender set on the account?
 *
 *  Worth its own question: the form refuses **every** save until one is, so an
 *  account without one makes a name change impossible and no backend is ever
 *  asked. A spec that does not check this first reports a missing write and
 *  blames a backend that was never called. */
export const hasGenderSet = async (page: Page): Promise<boolean> =>
  profile.chosenGender(page).isVisible();

// ---------------------------------------------------------------------------
// The rest of the personal-info form: gender, e-mail, alternative phone
//
// All three ride the same Save as the name, so there is no second save path to
// cover — only three more fields to set and read back. `buildChangedFields`
// sends **only** what changed, so a case that touches one field does not
// silently resend the others.

/** Which gender is chosen, as a position: 0 Man, 1 Woman, 2 Other.
 *
 *  `-1` when none is — which is worth knowing, because the form refuses every
 *  save until one is set. A position and not a label: the labels are
 *  translated, the order is not. */
export const readGender = async (page: Page): Promise<number> => {
  const pressed = await profile
    .genderChoices(page)
    .evaluateAll((all) =>
      all.map((choice) => choice.getAttribute("aria-pressed")),
    );
  return pressed.indexOf("true");
};

/** Choose a gender by position. Does not save. */
export const chooseGender = async (
  page: Page,
  options: { index: number },
): Promise<void> => {
  await editPersonalInfo(page);
  await profile.genderChoices(page).nth(options.index).click();

  await expect
    .poll(() => readGender(page), {
      message: `the form did not take gender ${options.index}`,
    })
    .toBe(options.index);
};

/** Whichever gender is **not** the one on the account, so a case can change it
 *  to something and change it back. Never Man-to-Man. */
export const otherGenderThan = (index: number): number =>
  index === 0 ? 1 : 0;

export const readEmail = async (page: Page): Promise<string> =>
  (await profile.emailField(page).inputValue()).trim();

export const typeEmail = async (
  page: Page,
  options: { email: string },
): Promise<void> => {
  await editPersonalInfo(page);
  const field = profile.emailField(page);
  await field.fill(options.email);
  await expect(
    field,
    "the e-mail field did not take what was typed into it",
  ).toHaveValue(options.email);
};

/** Ask to change the account's number, and reach the screen that takes the new
 *  one. The number is changed on the client-information screen, through the
 *  sign-in's own phone screens. */
export const openPhoneChange = async (page: Page): Promise<void> => {
  // Before the account's data arrives, the button only says "sign in first".
  await expect(
    profile.accountPhone(page),
    "the client-information screen never showed the account's phone, so its number cannot be changed from here",
  ).not.toBeEmpty({ timeout: FILLED_MS });
  await profile.changePhoneButton(page).click();
  await expect(
    auth.phoneInput(page),
    "pressing Change my Phone Number did not open the screen that takes the new number",
  ).toBeVisible();
};

// ---------------------------------------------------------------------------
// The size screen
//
// Its own page and its own Save, but the same fan-out underneath: it calls
// `auth.UpdateProfile` too, so a height change writes to stories and chat as
// well as to the core backend — with the name and phone unchanged.

export const gotoSize = async (page: Page): Promise<void> => {
  await gotoUnderLocale(page, "/settings/profile/size");
  await expect(
    profile.heightField(page),
    "the size form did not render",
  ).toBeVisible();
  await waitUntilFilled(profile.heightField(page));
};

/** Height and weight as the form holds them, digits only.
 *
 *  Digits because the form renders Arabic numerals in Arabic, and a run that
 *  reads them raw would compare "١٧٥" with "175". */
export const readSize = async (
  page: Page,
): Promise<{ height: string; weight: string }> => ({
  height: (await profile.heightField(page).inputValue()).replace(/\D/g, ""),
  weight: (await profile.weightField(page).inputValue()).replace(/\D/g, ""),
});

export const typeSize = async (
  page: Page,
  options: { height: string; weight: string },
): Promise<void> => {
  await editSize(page);
  await profile.heightField(page).fill(options.height);
  await profile.weightField(page).fill(options.weight);
};

export const sizeIs = async (
  page: Page,
  options: { height: string; weight: string },
): Promise<boolean> => {
  const current = await readSize(page);
  return current.height === options.height && current.weight === options.weight;
};

/** What the screen's own small message says, or `null`. It goes by itself after
 *  about two seconds, so it is read **while** a save is waited for. */
const toastMessage = async (page: Page): Promise<string | null> => {
  const toast = profile.toast(page).first();
  if (!(await toast.isVisible().catch(() => false))) return null;
  return (await toast.textContent().catch(() => null))?.trim() || null;
};

/** Save the size form. It says why it refuses in a small message. */
export const attemptSizeSave = async (
  page: Page,
  options: { timeoutMs?: number } = {},
): Promise<SaveOutcome> =>
  pressSaveAndJudge(page, {
    button: profile.sizeSaveButton(page),
    field: profile.heightField(page),
    said: () => toastMessage(page),
    timeoutMs: options.timeoutMs,
  });

// ---------------------------------------------------------------------------
// The picture screen
//
// The account's picture is read back by whether the screen offers to remove
// one. That is not a trick: the screen initialises its state from the stored
// image and renders the remove control only when there is one, so on a freshly
// loaded screen the two say the same thing. Reading it this way needs no new
// marker in application markup, which this ticket does not change.

/** Open the picture screen. */
export const gotoPicture = async (page: Page): Promise<void> => {
  await gotoUnderLocale(page, "/settings/profile/picture");
  // "Choose", not Save: Save is drawn only while a chosen picture waits.
  await expect(
    profile.changePhotoMenu(page),
    "the picture screen did not render",
  ).toBeVisible();

  // The screen opens empty and shows the account's picture once the account's
  // data arrives. So when the app holds one, give the screen time to show it.
  // Never fails here: `hasPicture` is the answer.
  if ((await storedPictureFile(page)) !== null) {
    await profile
      .removePictureButton(page)
      .waitFor({ state: "visible", timeout: FILLED_MS })
      .catch(() => undefined);
  }
};

/** Does the account have a picture, as this screen understands it? */
export const hasPicture = async (page: Page): Promise<boolean> =>
  profile.removePictureButton(page).isVisible();

/** The file name of the picture the app currently holds for this account.
 *
 *  `null` when it holds none. The **file name**, not the path: the same picture
 *  is stored as a bare name by the core backend and under `/customers/profile/`
 *  by stories and chat (`ConfigurePhoto` in `services/auth.ts`), so the name is
 *  the only part all three agree on.
 *
 *  Read from `/api/auth/me`, which is the app's own copy — that is exactly what
 *  a caller wants here. The point of this value is to be the thing a later,
 *  independent read from the backends is compared **against**.
 *
 *  Reduced in the browser, like every other read in this file, so the rest of
 *  the answer — the account's phone and e-mail — never crosses into Node. */
export const storedPictureFile = async (page: Page): Promise<string | null> =>
  page.evaluate(async () => {
    const stored = await fetch("/api/auth/me", {
      method: "POST",
      credentials: "include",
    })
      .then((response) => response.json())
      .then((body) => body?.user?.image)
      // Caught in the browser so no parser message — which quotes the input it
      // choked on — can reach a Node failure line.
      .catch(() => null);

    if (typeof stored !== "string" || stored.trim() === "") return null;
    const file = stored.split("/").filter(Boolean).pop() ?? "";
    return file === "" ? null : file;
  });

/** The picture the profile cases upload: a grey 64x64 PNG, made here rather than
 *  kept as a fixture file. Not 1x1: the screen cuts the picture to the shape of
 *  its box, and one pixel leaves nothing to cut. The name is marked, so an
 *  orphan left on the media store by a dead run can be recognised. */
export const PROBE_PICTURE = {
  name: "trydos-e2e-probe-picture.png",
  mimeType: "image/png",
  buffer: Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAEAAAABACAAAAACPAi4CAAAAKklEQVR42u3MQREAAAwCIIvav4Yh9ttBANKjCAQCgUAgEAgEAoFAIPgeDNTE0Ez2t9s6AAAAAElFTkSuQmCC",
    "base64",
  ),
};

/** Choose a picture from the device.
 *
 *  The input is hidden on purpose, so this sets it directly rather than opening
 *  the computer's own file window. What is under test is the upload. */
export const choosePicture = async (
  page: Page,
  file: { name: string; mimeType: string; buffer: Buffer },
): Promise<void> => {
  await profile.pictureFilePicker(page).setInputFiles(file);
  await expect(
    profile.pictureSaveButton(page),
    "the screen did not take the chosen picture",
  ).toBeVisible();
};

/** What the app's notification strip says, or `null`. */
const noticeMessage = async (page: Page): Promise<string | null> => {
  const strip = page.getByTestId("notification-text").first();
  if (!(await strip.isVisible().catch(() => false))) return null;
  return (await strip.textContent().catch(() => null))?.trim() || null;
};

/** Save the chosen picture, and say whether it landed.
 *
 *  A saved picture stays on the screen and gets a Remove control: the account
 *  has it now. A refusal goes back to the preview and says so in a small
 *  message that lasts about two seconds, so both are watched together and the
 *  first one is the answer. */
export const attemptPictureSave = async (
  page: Page,
  options: { timeoutMs?: number } = {},
): Promise<SaveOutcome> => {
  const button = profile.pictureSaveButton(page);
  await expect(button, "there is no Save control on the picture screen").toBeVisible();
  await expect(
    button,
    "the chosen picture was never ready to be cut, so Save stayed off",
  ).not.toHaveAttribute("aria-disabled", "true", { timeout: FILLED_MS });
  await button.click();

  const deadline = Date.now() + (options.timeoutMs ?? 45_000);
  while (Date.now() < deadline) {
    if (await profile.removePictureButton(page).isVisible()) {
      return { saved: true, refusedWith: null };
    }
    const refusedWith = await toastMessage(page);
    if (refusedWith !== null) return { saved: false, refusedWith };
    await page.waitForTimeout(200);
  }
  return { saved: false, refusedWith: await noticeMessage(page) };
};

/** Remove the account's picture, and say whether it landed.
 *
 *  Remove saves at once, with no Save after it. The control goes away only
 *  when every backend took the change. */
export const attemptPictureRemoval = async (page: Page): Promise<SaveOutcome> => {
  const button = profile.removePictureButton(page);
  await button.click();
  const saved = await button
    .waitFor({ state: "hidden", timeout: 45_000 })
    .then(() => true)
    .catch(() => false);
  return { saved, refusedWith: saved ? null : await noticeMessage(page) };
};

// ---------------------------------------------------------------------------
// The address screen

/** Open the address screen. */
export const gotoAddresses = async (page: Page): Promise<void> => {
  await gotoUnderLocale(page, "/settings/profile/address");
  await expect(
    profile.addAddressButton(page),
    "the address screen did not render",
  ).toBeVisible();
  // The screen is drawn before the core backend has answered with the list, and
  // a list counted before that is always empty.
  await expect(
    profile.addressCards(page).first().or(profile.noAddresses(page)),
    "the core backend's address list never reached the screen: it shows neither an address nor its empty state",
  ).toBeVisible({ timeout: 45_000 });
};

/** How many addresses the account lists. A count, used only to compare a
 *  before with an after — never asserted as a fixed number. */
export const addressCount = async (page: Page): Promise<number> =>
  profile.addressCards(page).count();

/** Is an address carrying this text listed?
 *
 *  A boolean, so the account's real addresses never reach a message. The text
 *  passed in is the case's own probe value. */
export const addressIsListed = async (
  page: Page,
  text: string,
): Promise<boolean> =>
  (await profile.addressCards(page).filter({ hasText: text }).count()) > 0;

/** Start counting how many notifications the app shows at once.
 *
 *  Returns a reader for the **peak** number on screen together — which is what
 *  "the shopper is told once" means: one message for one save, not one per
 *  backend that refused.
 *
 *  Peak rather than "how many are visible now", because the strip dismisses
 *  itself after about five seconds. A count taken after a save has finished
 *  waiting finds nothing and reports that the shopper was never told, about a
 *  screen that told them and moved on. */
export const watchNotifications = async (
  page: Page,
): Promise<() => Promise<number>> => {
  await page.evaluate(() => {
    const w = window as unknown as { __e2ePeakNotices?: number };
    const count = () =>
      document.querySelectorAll('[data-pw="notification-text"]').length;
    w.__e2ePeakNotices = count();
    new MutationObserver(() => {
      const now = count();
      if (now > (w.__e2ePeakNotices ?? 0)) w.__e2ePeakNotices = now;
    }).observe(document.body, { childList: true, subtree: true });
  });

  return () =>
    page.evaluate(
      () => (window as unknown as { __e2ePeakNotices?: number }).__e2ePeakNotices ?? 0,
    );
};

/** Is the page on the checkout? The address form is there too, in a sheet. */
const onCheckout = (page: Page): boolean =>
  /\/cart\/checkout\/?$/.test(new URL(page.url()).pathname);

/** Open the empty address form from the page the shopper is on, and return
 *  that form with its own Save.
 *
 *  The settings and the checkout draw the same fields in two frames: a screen
 *  of its own, and a sheet over the checkout. */
const openAddressForm = async (
  page: Page,
): Promise<{ form: Locator; save: Locator }> => {
  if (!onCheckout(page)) {
    const form = profile.addressForm(page);
    await profile.addAddressButton(page).click();
    await expect(form, "the add-address form did not open").toBeVisible();
    return { form, save: profile.saveAddressButton(page) };
  }

  const sheet = profile.checkoutAddressSheet(page);
  if (!(await sheet.isVisible())) {
    await profile.checkoutOpenAddresses(page).click();
    await expect(
      sheet,
      "the checkout's address box was pressed and its address sheet did not open",
    ).toBeVisible();
  }
  await profile.checkoutAddAddress(page).click();
  const form = profile.checkoutAddressForm(page);
  await expect(
    form,
    "Add Shipping Address in the checkout's sheet did not open the form",
  ).toBeVisible();
  return { form, save: profile.checkoutSaveAddressButton(page) };
};

/** Pick a region: the first province offered, then the first place in it.
 *
 *  Fails when no province is offered, and quotes the backend. Answers `false`
 *  when no place is. Both lists come from the address search backend. */
const chooseFirstRegion = async (page: Page): Promise<boolean> => {
  // With no provinces in hand, the opening picker asks for them again, so the
  // backend's own answer can be quoted.
  let answer = "gave no answer while the picker was open";
  const listen = async (response: Response): Promise<void> => {
    const url = new URL(response.url());
    if (!url.searchParams.get("u")?.includes("get-provinces-by-iso")) return;
    const body = await response.json().catch(() => null);
    const rows = Array.isArray(body?.data) ? body.data.length : "no list of";
    answer = `answered ${response.status()} with ${rows} provinces for "${url.searchParams.get("c")}"`;
  };
  page.on("response", listen);
  await profile.selectRegionButton(page).click();

  const offered = (row: Locator): Promise<boolean> =>
    row
      .waitFor({ state: "visible", timeout: 20_000 })
      .then(() => true)
      .catch(() => false);

  const province = profile.provinceChoices(page).first();
  const hasProvince = await offered(province);
  page.off("response", listen);
  expect(
    hasProvince,
    `the region picker offered no province, so no address can be added: the address search backend ${answer}`,
  ).toBe(true);
  await province.click();

  const place = profile.regionChoices(page).first();
  if (!(await offered(place))) return false;
  await place.click();

  return await profile
    .regionPicker(page)
    .waitFor({ state: "hidden", timeout: 20_000 })
    .then(() => true)
    .catch(() => false);
};

/** Add an address, filling everything the form insists on.
 *
 *  Works on the settings' address list and on the checkout: each opens the
 *  same fields its own way and saves with its own button.
 *
 *  The form's Save stays off until it has a **region**, the detail line, the
 *  title, and a contact name and phone. The region is the one that is not a
 *  text field: it comes from a picker.
 *
 *  Answers whether a region could be chosen, so a caller can tell "the form
 *  would not take it" from "the backend refused it". */
export const addAddress = async (
  page: Page,
  options: { address: string; detail: string; recipient: string; phone: string },
): Promise<boolean> => {
  const { form, save } = await openAddressForm(page);

  // Region first: the picker covers the form's Save while it is open.
  if (!(await chooseFirstRegion(page))) return false;

  await profile.addressTitleField(page).fill(options.address);
  await profile.addressDetailField(page).fill(options.detail);

  // Contact details are usually seeded from the account; filled only when the
  // form left them empty, so this never overwrites what the account holds.
  const recipient = profile.addressRecipientField(page);
  if ((await recipient.inputValue()) === "") {
    await recipient.fill(options.recipient);
  }
  const phone = profile.addressPhoneField(page);
  if ((await phone.inputValue()) === "") {
    await phone.fill(options.phone);
  }

  await expect(
    save,
    "every field of the address form is filled and its Save is still off",
  ).not.toHaveAttribute("aria-disabled", "true");

  // **Wait for the save to land before handing the page back.** The caller's
  // next step is often a navigation, and a navigation cancels whatever is
  // still in flight. On CI run 35831625227 the save answered 401 (the
  // 60-second access token had just run out), and PROF-07 left before the app
  // could renew the token and send the save again.
  //
  // Judged on the first answer that is **not** a 401: a 401 here is the first
  // half of the app's own renewal, not a refusal.
  const saved = watchCommentCall(page, {
    endpoint: "/customer/address/add",
    backend: "the core backend",
  });
  await save.click();
  const outcome = await saved;
  expect(
    outcome.refusedByProxy,
    `saving the address did not land: ${outcome.said}`,
  ).toBe(false);
  expect(
    outcome.status < 400,
    `saving the address did not land: ${outcome.said}`,
  ).toBe(true);

  // The form closes by itself once the address is stored.
  await expect(
    form,
    "the core backend stored the address and the form stayed open",
  ).toBeHidden({ timeout: 20_000 });
  return true;
};

/** Remove every address carrying this text. Answers whether none is left.
 *
 *  **Every** copy, not the first: a run that failed to clean up leaves one
 *  behind. Removing them all means one green run also clears whatever earlier
 *  runs left on the shared account.
 *
 *  Deleting is two steps: the icon opens a question, and only its answer
 *  deletes. The card then goes at once, before the backend answered, so each
 *  delete is judged on the core backend's answer and not on the card. */
export const removeAddress = async (
  page: Page,
  text: string,
): Promise<boolean> => {
  const cards = profile.addressCards(page).filter({ hasText: text });

  for (let attempt = 0; attempt < 5; attempt += 1) {
    const before = await cards.count();
    if (before === 0) return true;

    await profile.deleteAddressIcon(cards.first()).click();
    const confirm = profile.confirmDeleteAddress(page);
    const asked = await confirm
      .waitFor({ state: "visible", timeout: 10_000 })
      .then(() => true)
      .catch(() => false);
    if (!asked) return false;

    const deleted = watchCommentCall(page, {
      endpoint: "/customer/address/delete",
      backend: "the core backend",
    });
    await confirm.click();
    const outcome = await deleted;
    if (outcome.status < 200 || outcome.status >= 400) return false;

    await expect
      .poll(() => cards.count(), { timeout: 20_000 })
      .toBeLessThan(before)
      .catch(() => undefined);
  }
  return (await cards.count()) === 0;
};
