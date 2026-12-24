// The shopper's own orders: finding one, reading its state, and cancelling it.
//
// The rules every action in this folder follows are at the top of
// `actions/nav.ts`. Three things specific to this file:
//
// **A status is read from `data-status`, never from what it says.** The label
// next to it arrives from the backend already translated, so matching the words
// would tie a case to one language and to the backend's current wording. The
// attribute carries the machine value the app itself branches on.
//
// **Cancelling is four screens, and stopping early cancels nothing.** Options
// menu, "Cancel This Pack", a reason, then a confirmation with its own terms
// tick. Only the last screen posts. Each is a separate step here so a failure
// names the one that did not open.
//
// **The backend decides whether an order may be cancelled at all.** The option
// is drawn only when the order answers `can_cancele_order` (`packActions` in
// `components/DemoApp1/orderActions.ts`). Its absence is an answer, not a slow
// render, so it comes back as an outcome instead of a timeout.

import { expect, type Locator, type Page } from "@playwright/test";

import { orders } from "../selectors";
import { type CallOutcome, watchCommentCall } from "./productComments";

/** How long an orders screen has to come back from staging.
 *
 *  The list is fetched client-side after the route renders, and the details
 *  screen fetches again on arrival. Both are ordinary staging calls, so this
 *  matches the navigation allowance the rest of the suite uses. */
const ORDERS_ANSWER_MS = 45_000;

/** How long the cancel call itself has. It is one write, then a full re-read of
 *  the order. */
const CANCEL_MS = 60_000;

/** A value made safe to put inside a regular expression. Group ids are digits
 *  today; escaping costs nothing and stops a stray character changing the
 *  match. */
const escapeForRegExp = (value: string): string =>
  value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** This order's own page address, anchored so `…/orders/12` never matches
 *  `…/orders/1234`. */
export const orderPageAddress = (groupId: string): RegExp =>
  new RegExp(`/settings/orders/${escapeForRegExp(groupId)}(?:[/?#]|$)`);

/** Is the browser on this order's own page? Every write below asks first. */
export const onOrderPage = (page: Page, groupId: string): boolean =>
  orderPageAddress(groupId).test(page.url());

/** Open the shopper's order list from the settings page.
 *
 *  Through the card a shopper presses rather than by address, so a card that
 *  leads nowhere is seen. */
export const gotoOrdersFromSettings = async (page: Page): Promise<void> => {
  const card = orders.settingsCard(page);
  await expect(
    card,
    "the profile page shows no Orders card, so this visitor is not signed in",
  ).toBeVisible({ timeout: ORDERS_ANSWER_MS });
  // Pressed more than once: a press before the page is ready does nothing.
  const onList = /\/settings\/orders/;
  for (let press = 0; press < 3 && !onList.test(page.url()); press += 1) {
    await card.click({ timeout: 10_000 }).catch(() => undefined);
    await page
      .waitForURL(onList, { timeout: 15_000, waitUntil: "commit" })
      .catch(() => undefined);
  }
  await expect(page, "the Orders card did not open the order list").toHaveURL(
    onList,
  );
};

/** Is this order group in the list, and what state does the list show for it?
 *
 *  The list pages as it scrolls, so this looks through what is loaded and asks
 *  for more while there is more to load. A run's own order is the newest, so it
 *  is normally on the first page — the paging is there so a busy shared account
 *  does not make this answer "not listed" for an order that is simply further
 *  down.
 *
 *  Returns the status by its machine value. `listed: true` with a `null` status
 *  is a real and separate answer: the row is there but says nothing about the
 *  order's state, which is a partial success and therefore a failure. */
export const findOrderInList = async (
  page: Page,
  options: { groupId: string; maxScrolls?: number },
): Promise<{ listed: boolean; status: string | null }> => {
  const rows = orders.listCards(page);
  const card = orders.listCard(page, options.groupId);

  await rows
    .first()
    .waitFor({ state: "visible", timeout: ORDERS_ANSWER_MS })
    .catch(() => undefined);

  const scrolls = options.maxScrolls ?? 5;
  for (let round = 0; round <= scrolls; round += 1) {
    if (await card.isVisible().catch(() => false)) {
      const value = await card.getAttribute("data-status").catch(() => null);
      return { listed: true, status: value };
    }

    const before = await rows.count();
    if (before === 0 || round === scrolls) break;

    // The next page loads when the end of the list comes into view. The mark
    // there has no height, so the browser is asked to scroll to it directly.
    const more = orders.nextPage(page);
    if ((await more.count()) === 0) break;
    await more
      .first()
      .evaluate((mark) => mark.scrollIntoView({ block: "end" }))
      .catch(() => undefined);

    const grew = await expect
      .poll(async () => await rows.count(), { timeout: 8_000 })
      .toBeGreaterThan(before)
      .then(() => true)
      .catch(() => false);
    if (!grew) break;
  }

  return { listed: false, status: null };
};

/** Open one order from the list.
 *
 *  By its row, not by building the address: a row that does not link where it
 *  says it does is a real fault, and a case that navigates by hand can never see
 *  it. */
export const openOrderFromList = async (
  page: Page,
  options: { groupId: string },
): Promise<void> => {
  const row = orders.listCard(page, options.groupId);
  await expect(
    row,
    `order ${options.groupId} is not in the list, so there is nothing to open`,
  ).toBeVisible({ timeout: ORDERS_ANSWER_MS });
  await row.click();

  await expect(
    page,
    `pressing order ${options.groupId} did not open its own page`,
  ).toHaveURL(orderPageAddress(options.groupId), {
    timeout: ORDERS_ANSWER_MS,
  });

  await expect(
    orders.status(page).first(),
    "the order page opened without drawing the order's state",
  ).toBeVisible({ timeout: ORDERS_ANSWER_MS });
};

/** The state the order page shows, by its machine value. */
export const readOrderStatus = async (page: Page): Promise<string | null> =>
  await orders
    .status(page)
    .first()
    .getAttribute("data-status")
    .catch(() => null);

/** Wait for the order page to show another state than `before`, and return the
 *  state it shows.
 *
 *  The app closes its windows as soon as the write is answered, and reads the
 *  order again after that. So a state read right away is still the old one. */
const statusOnceChanged = async (
  page: Page,
  before: string | null,
): Promise<string | null> => {
  await expect
    .poll(() => readOrderStatus(page), { timeout: ORDERS_ANSWER_MS })
    .not.toBe(before)
    .catch(() => undefined);
  return await readOrderStatus(page);
};

/** How long an open menu gets to draw an option. Its rows are all drawn
 *  together, so one that is not there by now is not offered. */
const OPTION_MS = 5_000;

/** Open the menu of the order this page shows.
 *
 *  An order of several packs asks which pack first; the first one is taken.
 *  Pressed more than once, because the three dots do nothing until the order
 *  has been read. */
const openPackMenu = async (page: Page): Promise<void> => {
  const dots = orders.optionsButton(orders.detail(page));
  await expect(
    dots,
    "the order page drew no options control, so a shopper cannot reach its menu at all",
  ).toBeVisible({ timeout: ORDERS_ANSWER_MS });

  const menu = orders.packMenu(page);
  const choice = orders.packChoices(page).first();
  for (let press = 0; press < 3 && !(await menu.isVisible()); press += 1) {
    await dots.click();
    await menu
      .or(choice)
      .first()
      .waitFor({ state: "visible", timeout: 10_000 })
      .catch(() => undefined);
    if (await choice.isVisible()) {
      await choice.click();
      await menu
        .waitFor({ state: "visible", timeout: 10_000 })
        .catch(() => undefined);
    }
  }
  await expect(
    menu,
    "the order's three dots were pressed three times and its menu never opened",
  ).toBeVisible();
};

/** Does the open menu offer this option? */
const isOffered = (option: Locator): Promise<boolean> =>
  option
    .waitFor({ state: "visible", timeout: OPTION_MS })
    .then(() => true)
    .catch(() => false);

/** Tick the terms on the confirmation that is open.
 *
 *  Its button is off until this is ticked. The tick box is pressed, not the
 *  row: the row also holds the terms link, which opens a tab and ticks
 *  nothing. */
const tickTerms = async (page: Page): Promise<void> => {
  const row = orders.termsAgree(page);
  await orders.agreeTick(row).click();
  await expect(
    row,
    "the terms were pressed and stayed unticked, so the confirmation cannot be sent",
  ).toHaveAttribute("aria-checked", "true");
};

/** What a cancel attempt did, step by step.
 *
 *  Separate flags rather than one boolean, because each is a different next
 *  move for whoever reads the failure: an option that was never offered is the
 *  backend refusing, a confirmation that never opened is the app, and a status
 *  that never changed is the cancel call itself. */
export type CancelAttempt = {
  /** Did the order's own menu offer to cancel it? */
  offered: boolean;
  /** Did the confirmation screen open after a reason was picked? */
  confirmationShown: boolean;
  /** Did the order's state change after confirming? */
  statusAfter: string | null;
};

/** Cancel the order this page is showing, the way a shopper does.
 *
 *  Never throws on a refusal. Each step reports what it found so the case can
 *  name the step that stopped — a cancel that silently did nothing is exactly
 *  the failure this journey exists to catch. */
export const attemptCancelOrder = async (
  page: Page,
): Promise<CancelAttempt> => {
  const result: CancelAttempt = {
    offered: false,
    confirmationShown: false,
    statusAfter: null,
  };

  const statusBefore = await readOrderStatus(page);
  await openPackMenu(page);

  const cancelOption = orders.cancelOption(page);
  result.offered = await isOffered(cancelOption);

  if (!result.offered) {
    result.statusAfter = await readOrderStatus(page);
    return result;
  }

  await cancelOption.click();

  // A reason is compulsory: with none picked the submit shows an error and
  // posts nothing (`CancelReasonsSheet` in `OrderActionSheets.tsx`).
  const reason = orders.cancelReason(page).first();
  await expect(
    reason,
    "the cancel screen offered no reason to pick, and it will not submit without one",
  ).toBeVisible({ timeout: ORDERS_ANSWER_MS });
  await reason.click();

  await orders.cancelSubmit(page).click();

  const confirm = orders.cancelConfirm(page);
  result.confirmationShown = await confirm
    .waitFor({ state: "visible", timeout: ORDERS_ANSWER_MS })
    .then(() => true)
    .catch(() => false);

  if (!result.confirmationShown) {
    result.statusAfter = await readOrderStatus(page);
    return result;
  }

  await tickTerms(page);
  await confirm.click();

  // The window closes once the cancel has been answered. The order is read
  // again after that, so the new state is waited for.
  await confirm
    .waitFor({ state: "hidden", timeout: CANCEL_MS })
    .catch(() => undefined);

  result.statusAfter = await statusOnceChanged(page, statusBefore);
  return result;
};

// ---------------------------------------------------------------------------
// Changing an order after it is placed (ORD-01)
//
// The same rules as the cancel above, and three more:
//
// **Every write checks it is on its own order first.** The shopper account is
// shared, and a write that lands on another order is worse than a failure. So
// each action below takes the run's group id and refuses to press anything when
// the page is not that order's own page.
//
// **Nothing here reads or returns address text.** Playwright prints the value it
// received when an assertion fails, and the run's output is public. So an
// address row is matched inside the page and only its index comes back, and a
// shown recipient is compared inside this file and only `true` / `false` leaves.
//
// **Each write is judged on its first answer that is not a 401**, through
// `watchCommentCall`, which also carries the proxy's own backend label.

/** How long a write has to be answered, including one token renewal. */
const WRITE_MS = 60_000;

/** An empty outcome for a write that was never sent, so a caller can always
 *  quote `write.said`. */
const notSent = (endpoint: string): CallOutcome => ({
  status: 0,
  refusedByProxy: false,
  label: "",
  said: `no call to ${endpoint} was made, because an earlier screen did not open`,
});

/** Does the list show at least one order that is not this one?
 *
 *  "This order is not listed" means nothing on a list that never loaded:
 *  `findOrderInList` answers `listed: false` for an empty page too. The shared
 *  account always holds earlier orders, so another row being drawn is the proof
 *  that the list is really there. Reads ids only — never row content. */
export const listShowsOtherOrders = async (
  page: Page,
  options: { groupId: string },
): Promise<boolean> => {
  const cards = orders.listCards(page);
  await cards
    .first()
    .waitFor({ state: "visible", timeout: ORDERS_ANSWER_MS })
    .catch(() => undefined);
  const others = await cards.count();
  const own = await orders.listCard(page, options.groupId).count();
  return others > own;
};

/** What a change of delivery address did, step by step. */
export type AddressChangeAttempt = {
  onOwnOrder: boolean;
  /** Did the order's menu offer the change? `can_update_address` decides. */
  offered: boolean;
  /** Was the probe's row found in the sheet and pressed? */
  picked: boolean;
  /** Did the confirmation open after "Change Request"? */
  confirmationShown: boolean;
  write: CallOutcome;
};

/** Move the order this page shows to the saved address whose recipient is
 *  `recipient`, the way a shopper does.
 *
 *  The row is found **inside the page** and only its index comes back, so no
 *  address of the account can reach a failure line. */
export const attemptChangeAddress = async (
  page: Page,
  options: { groupId: string; recipient: string },
): Promise<AddressChangeAttempt> => {
  const endpoint = "/customer/order/change-address";
  const result: AddressChangeAttempt = {
    onOwnOrder: onOrderPage(page, options.groupId),
    offered: false,
    picked: false,
    confirmationShown: false,
    write: notSent(endpoint),
  };
  if (!result.onOwnOrder) return result;

  await openPackMenu(page);
  result.offered = await isOffered(orders.changeAddressOption(page));
  if (!result.offered) return result;

  await orders.changeAddressOption(page).click();
  await orders.changeAddressPick(page).click();

  // The sheet fetches the address list on arrival, so the probe's row may not
  // be drawn yet. Asked again until it is, or until the wait runs out.
  const rows = orders.changeAddressRow(page);
  const findRow = (): Promise<number> =>
    rows.evaluateAll(
      (all, wanted) =>
        all.findIndex((row) => (row.textContent ?? "").includes(wanted)),
      options.recipient,
    );
  const index = await expect
    .poll(findRow, { timeout: ORDERS_ANSWER_MS })
    .toBeGreaterThanOrEqual(0)
    .then(findRow)
    .catch(() => -1);
  if (index < 0) return result;

  // Pressed by position, and a failure is caught here: a click error can print
  // the element it hit, and every row here is one of the account's addresses.
  result.picked = await rows
    .nth(index)
    .click({ position: { x: 20, y: 40 }, timeout: 15_000 })
    .then(() => true)
    .catch(() => false);
  if (!result.picked) return result;

  await orders.changeAddressSubmit(page).click();

  result.confirmationShown = await orders
    .changeAddressConfirm(page)
    .waitFor({ state: "visible", timeout: ORDERS_ANSWER_MS })
    .then(() => true)
    .catch(() => false);
  if (!result.confirmationShown) return result;

  await tickTerms(page);

  const answered = watchCommentCall(page, {
    endpoint,
    backend: "the market backend",
    timeout: WRITE_MS,
  });
  await orders.changeAddressConfirm(page).click();
  result.write = await answered;

  // The sheets close themselves once the change is answered.
  await orders
    .changeAddressSubmit(page)
    .waitFor({ state: "hidden", timeout: WRITE_MS })
    .catch(() => undefined);

  return result;
};

/** Does the order page show `recipient` as the delivery recipient?
 *
 *  A boolean on purpose: the card's text belongs to the account, so it is
 *  compared here and never handed to an assertion that could print it. Asked
 *  again for a while: the app reads the order again after a change, and the
 *  old recipient is on the page until that answer is in. */
export const pageShowsRecipient = async (
  page: Page,
  recipient: string,
): Promise<boolean> => {
  const isShown = async (): Promise<boolean> =>
    ((await orders.addressRecipient(page).first().textContent()) ?? "").trim() ===
    recipient;
  return await expect
    .poll(() => isShown().catch(() => false), { timeout: ORDERS_ANSWER_MS })
    .toBe(true)
    .then(() => true)
    .catch(() => false);
};

/** What hiding an order did. */
export type HideAttempt = {
  onOwnOrder: boolean;
  offered: boolean;
  confirmationShown: boolean;
  write: CallOutcome;
  /** Did the app leave the order page for the list, as it does after a hide? */
  leftForList: boolean;
};

/** Hide the order this page shows, the way a shopper does.
 *
 *  `packId` names the one visibility call to watch — the full path with the
 *  pack id, never `visibility` alone, which a line's hide call also ends in.
 *  The order page hides the pack it is showing, and this journey's order has
 *  one. */
export const attemptHideOrder = async (
  page: Page,
  options: { groupId: string; packId: number | string },
): Promise<HideAttempt> => {
  const endpoint = `/customer/order/${options.packId}/visibility`;
  const result: HideAttempt = {
    onOwnOrder: onOrderPage(page, options.groupId),
    offered: false,
    confirmationShown: false,
    write: notSent(endpoint),
    leftForList: false,
  };
  if (!result.onOwnOrder) return result;

  await openPackMenu(page);
  result.offered = await isOffered(orders.hideOption(page));
  if (!result.offered) return result;

  await orders.hideOption(page).click();
  result.confirmationShown = await orders
    .hideConfirm(page)
    .waitFor({ state: "visible", timeout: ORDERS_ANSWER_MS })
    .then(() => true)
    .catch(() => false);
  if (!result.confirmationShown) return result;

  const answered = watchCommentCall(page, {
    endpoint,
    backend: "the market backend",
    timeout: WRITE_MS,
  });
  await orders.hideConfirm(page).click();
  result.write = await answered;

  result.leftForList = await page
    .waitForURL(
      (url) =>
        /\/settings\/orders\/?$/.test(url.pathname) &&
        !orderPageAddress(options.groupId).test(url.href),
      { timeout: ORDERS_ANSWER_MS },
    )
    .then(() => true)
    .catch(() => false);

  return result;
};

/** Open the hidden orders from the order list, the way a shopper does. They are
 *  a sheet over the list. Returns whether that sheet is really showing. */
export const openHiddenOrders = async (page: Page): Promise<boolean> => {
  await orders.optionsButton(orders.list(page)).click();
  if (!(await isOffered(orders.openHidden(page)))) return false;

  await orders.openHidden(page).click();
  return await orders
    .hiddenSheet(page)
    .waitFor({ state: "visible", timeout: ORDERS_ANSWER_MS })
    .then(() => true)
    .catch(() => false);
};

/** Is this order in the hidden sheet, and is it hidden as a whole?
 *
 *  `fullyHidden` is exactly one order-level eye on its card. A card with
 *  per-product eyes instead is a partly hidden order, which this journey never
 *  makes. */
export const findHiddenOrder = async (
  page: Page,
  options: { groupId: string },
): Promise<{ listed: boolean; fullyHidden: boolean }> => {
  const card = orders.hiddenCard(page, options.groupId).first();
  const listed = await card
    .waitFor({ state: "visible", timeout: ORDERS_ANSWER_MS })
    .then(() => true)
    .catch(() => false);
  if (!listed) return { listed, fullyHidden: false };

  return { listed, fullyHidden: (await orders.restoreOrder(card).count()) === 1 };
};

/** Restore this whole hidden order from the hidden sheet. */
export const attemptRestoreOrder = async (
  page: Page,
  options: { groupId: string; packId: number | string },
): Promise<{
  offered: boolean;
  confirmationShown: boolean;
  write: CallOutcome;
}> => {
  const endpoint = `/customer/order/${options.packId}/visibility`;
  const eye = orders.restoreOrder(orders.hiddenCard(page, options.groupId));

  const result = {
    offered: (await eye.count()) === 1,
    confirmationShown: false,
    write: notSent(endpoint),
  };
  if (!result.offered) return result;

  await eye.click();
  result.confirmationShown = await orders
    .restoreConfirm(page)
    .waitFor({ state: "visible", timeout: ORDERS_ANSWER_MS })
    .then(() => true)
    .catch(() => false);
  if (!result.confirmationShown) return result;

  const answered = watchCommentCall(page, {
    endpoint,
    backend: "the market backend",
    timeout: WRITE_MS,
  });
  await orders.restoreConfirm(page).click();
  result.write = await answered;
  return result;
};

/** Leave the hidden orders for the list behind them.
 *
 *  The sheet has no back arrow: a tap on the dimmed page above it closes it.
 *  Returns whether it is gone and the list is showing. */
export const leaveHiddenOrders = async (page: Page): Promise<boolean> => {
  await orders
    .restoreConfirm(page)
    .waitFor({ state: "hidden", timeout: WRITE_MS })
    .catch(() => undefined);
  await page.mouse.click(20, 20);
  const closed = await orders
    .hiddenSheet(page)
    .waitFor({ state: "hidden", timeout: ORDERS_ANSWER_MS })
    .then(() => true)
    .catch(() => false);
  return closed && (await orders.list(page).isVisible());
};

/** What cancelling the only line did. */
export type LineCancelAttempt = {
  onOwnOrder: boolean;
  /** Did the line's menu offer "Cancel This Product"? `can_cancele_order` and a
   *  quantity above zero decide. */
  offered: boolean;
  confirmationShown: boolean;
  write: CallOutcome;
  statusAfter: string | null;
};

/** Cancel the one product line of the order this page shows, the way a shopper
 *  does: the line's menu, "Cancel This Product", a reason, "Cancel Request",
 *  then a confirmation with its own terms tick. Only the last screen posts. */
export const attemptCancelLine = async (
  page: Page,
  options: { groupId: string },
): Promise<LineCancelAttempt> => {
  const endpoint = "/customer/order/cancel-item";
  const result: LineCancelAttempt = {
    onOwnOrder: onOrderPage(page, options.groupId),
    offered: false,
    confirmationShown: false,
    write: notSent(endpoint),
    statusAfter: null,
  };
  if (!result.onOwnOrder) return result;

  const statusBefore = await readOrderStatus(page);

  // Pressing a product line opens its own menu.
  const line = orders.lines(page).first();
  await expect(
    line,
    "the order page drew no product line, so a shopper cannot reach cancelling a line at all",
  ).toBeVisible({ timeout: ORDERS_ANSWER_MS });
  await line.click();

  result.offered = await orders
    .cancelLineOption(page)
    .waitFor({ state: "visible", timeout: ORDERS_ANSWER_MS })
    .then(() => true)
    .catch(() => false);
  if (!result.offered) {
    result.statusAfter = await readOrderStatus(page);
    return result;
  }

  await orders.cancelLineOption(page).click();

  // A reason is compulsory: with none picked the button closes the screen and
  // posts nothing (`CancelReasonsSheet` in `OrderActionSheets.tsx`).
  const reason = orders.cancelLineReason(page).first();
  await expect(
    reason,
    "the cancel-line screen offered no reason to pick, and it will not post without one",
  ).toBeVisible({ timeout: ORDERS_ANSWER_MS });
  await reason.click();
  await orders.cancelLineSubmit(page).click();

  const confirm = orders.cancelConfirm(page);
  result.confirmationShown = await confirm
    .waitFor({ state: "visible", timeout: ORDERS_ANSWER_MS })
    .then(() => true)
    .catch(() => false);
  if (!result.confirmationShown) {
    result.statusAfter = await readOrderStatus(page);
    return result;
  }

  await tickTerms(page);

  const answered = watchCommentCall(page, {
    endpoint,
    backend: "the market backend",
    timeout: WRITE_MS,
  });
  await confirm.click();
  result.write = await answered;

  await confirm
    .waitFor({ state: "hidden", timeout: WRITE_MS })
    .catch(() => undefined);

  result.statusAfter = await statusOnceChanged(page, statusBefore);
  return result;
};
