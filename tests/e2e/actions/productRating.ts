// What a shopper does after a parcel arrives: rate the product, then find that
// rating on the product page and change or remove it.
//
// This is the **review** half of comments. `productComments.ts` is the question
// half — a shopper asking the shop something. The two look alike on screen and
// share a backend, but they are different objects: a review carries stars and
// is written from an order, a question carries neither and is written from the
// product page. This file only ever touches reviews.
//
// ---------------------------------------------------------------------------
// Three things the screen will not tell you
//
// **1. The stars are drawn only for a delivered order.** The order page
// renders them only for a line that is delivered and was not returned. On any other status there is nothing
// to press — not a slow render, an answer. So `openRatingSheet` reports that
// case by name instead of waiting for a control that is never coming.
//
// **2. The review appears on the product page only after it is indexed.** The
// Buyers Comment section is server-rendered from the comments backend, which
// indexes into Elasticsearch after the write returns. So "it is not there" and
// "it is not there yet" are different answers, and `waitForBuyersComment`
// reloads, bounded, before it says either.
//
// **3. A refused write is quiet.** The page only changes the review once the
// server confirms (`cardActions.ts`).
// A review that failed to save looks exactly like one that saved and did not
// re-render. So every write here watches the network through
// `watchCommentCall`, the same way the question journey does.
//
// Nothing in this file prints a shopper's name, a review's text or a response
// body. What reaches a message is the endpoint and the status.

import { expect, type Page } from "@playwright/test";

import { pressClearOfBuyBar } from "./nav";
import { orders, productComments, productReviews } from "../selectors";
import {
  COMMENT_ENDPOINT,
  requireAccepted,
  watchCommentCall,
} from "./productComments";

/** How long a storefront screen has to come back from staging. */
const SCREEN_MS = 45_000;

/** The bound on waiting for the comments index. Six reloads, ten seconds
 *  apart — the same shape `checkpoint` in `productComments.ts` uses, and for
 *  the same reason: a slow index and a lost write have to read differently. */
const INDEX_RELOADS = 6;
const INDEX_GAP_MS = 10_000;

// ---------------------------------------------------------------------------
// The order page
// ---------------------------------------------------------------------------

/** Open the review form for the first line of this order.
 *
 *  The order page must already be open. Its own stars save at once and without
 *  words, so the form is reached through "Add Comment…" beside them. A missing
 *  row is reported as the order not being delivered, because that is the only
 *  reason the app leaves it out. */
const openReviewForm = async (page: Page): Promise<void> => {
  const row = orders.rateRow(page).first();
  const shown = await row
    .waitFor({ state: "visible", timeout: SCREEN_MS })
    .then(() => true)
    .catch(() => false);

  expect(
    shown,
    "this order page offers nothing to rate. The app draws the stars only for an order the shop has marked delivered and a line that was not returned, so either the delivery never landed or this line came back",
  ).toBe(true);

  await orders.addComment(row).click();

  await expect(
    orders.reviewText(page),
    "pressing Add Comment on the order did not open the review form, so there is nowhere to write a review",
  ).toBeVisible({ timeout: SCREEN_MS });
};

/** Rate one delivered line, and prove the comments backend took it. The app
 *  closes the form and reads the order again itself once the write lands. */
export const rateOrderedProduct = async (
  page: Page,
  options: { stars: number; comment: string },
): Promise<void> => {
  await openReviewForm(page);

  await orders.reviewStar(page, options.stars).click();
  await orders.reviewText(page).fill(options.comment);

  const answered = watchCommentCall(page, { endpoint: COMMENT_ENDPOINT.create });
  await orders.reviewSubmit(page).click();
  await requireAccepted(page, await answered, "the review was not saved");

  await expect(
    orders.reviewText(page),
    "the comments backend accepted the review but its form is still on screen, so the app did not finish the write it reported as done",
  ).toBeHidden({ timeout: SCREEN_MS });
};

/** How many stars the order page now shows for its first line.
 *
 *  Two different answers, and they must not be confused:
 *
 *    `0`   the page has drawn its stars and none of them is filled;
 *    `-1`  the page has not drawn them yet.
 *
 *  The order page reads the order after it is drawn and shows skeletons until
 *  then. The wait here is short because every caller polls. */
export const starsShownOnOrder = async (page: Page): Promise<number> => {
  const row = orders.rateRow(page).first();
  const drawn = await row
    .waitFor({ state: "visible", timeout: 10_000 })
    .then(() => true)
    .catch(() => false);
  if (!drawn) return -1;

  return await orders.filledStars(row).count();
};

/** Open the product page from the order, the way a shopper does: the line's own
 *  menu, then "Open product". Never by building the address, because a line
 *  that does not lead to its product is a real fault. */
export const openProductFromOrder = async (page: Page): Promise<void> => {
  const line = orders.lines(page).first();
  await expect(
    line,
    "the order page draws no product line, so a shopper cannot reach the product from their order",
  ).toBeVisible({ timeout: SCREEN_MS });
  await line.click();

  const open = orders.openProductOption(page);
  await expect(
    open,
    "the line's menu offers no way to open the product that was bought",
  ).toBeVisible({ timeout: SCREEN_MS });
  await open.click();

  await expect(
    page,
    "pressing the product on the order did not open that product's page",
  ).toHaveURL(/\/products\//, { timeout: SCREEN_MS });
};

// ---------------------------------------------------------------------------
// The Buyers Comment section on the product page
// ---------------------------------------------------------------------------

/** One review on the product page, found by its own words. Its id is read off
 *  the card, and every later step acts on that id. */
export const findBuyersComment = async (
  page: Page,
  options: { text: string },
): Promise<{ id: string } | null> => {
  const card = productReviews.withText(page, options.text).first();
  if (!(await card.isVisible().catch(() => false))) return null;

  const id = await card.getAttribute("data-comment-id");
  return id ? { id } : null;
};

/** Wait for a review to reach the product page, reloading a bounded number of
 *  times.
 *
 *  The section is server-rendered and is left out entirely while the product
 *  has no reviews, so an absent section and an absent review look the same from
 *  the outside. Both are covered by the one message. */
export const waitForBuyersComment = async (
  page: Page,
  options: { text: string },
): Promise<{ id: string }> => {
  let found = await findBuyersComment(page, { text: options.text });

  for (let round = 0; round < INDEX_RELOADS && !found; round += 1) {
    await page.waitForTimeout(INDEX_GAP_MS);
    await page.reload({ waitUntil: "domcontentloaded" }).catch(() => undefined);
    found = await findBuyersComment(page, { text: options.text });
  }

  expect(
    found,
    `the review this run wrote is not in the product's Buyers Comment section after ${INDEX_RELOADS} reloads over ${Math.round(
      (INDEX_RELOADS * INDEX_GAP_MS) / 1000,
    )} seconds. The comments backend accepted it, so either it was never indexed for this product or the section does not show the writer their own review`,
  ).not.toBeNull();

  return found as { id: string };
};

/** The words one review is showing right now. */
export const buyersCommentText = async (
  page: Page,
  options: { id: string },
): Promise<string> =>
  (
    (await productReviews
      .text(productReviews.card(page, options.id))
      .textContent()
      .catch(() => "")) ?? ""
  ).trim();

/** Open one review's three-dot menu. */
const openCommentMenu = async (
  page: Page,
  options: { id: string },
): Promise<void> => {
  const card = productReviews.card(page, options.id);
  await expect(
    card,
    "the review this run wrote is no longer on the product page, so its menu cannot be opened",
  ).toBeVisible({ timeout: SCREEN_MS });

  const trigger = productComments.menuButton(card);
  await expect(
    trigger,
    "the review has no options control, so a shopper cannot change or remove their own review from here",
  ).toBeVisible({ timeout: SCREEN_MS });
  await pressClearOfBuyBar(trigger, "the options control of the review");
};

/** Change the stars and words of one review, and prove the backend took it.
 *
 *  **Edit is offered only while the shop has not replied**, and only to the
 *  writer, so a missing Edit is reported by name rather than waited out. */
export const editBuyersComment = async (
  page: Page,
  options: { id: string; stars: number; newText: string },
): Promise<void> => {
  await openCommentMenu(page, { id: options.id });

  const edit = productComments.editItem(page);
  await expect(
    edit,
    "the review's menu offers no Edit. The app hides it once the shop has replied to the review, and for anyone who is not its writer — so either the shop answered it, or the app does not think this shopper wrote it",
  ).toBeVisible({ timeout: 10_000 });
  await edit.click();

  const words = productComments.editInput(page);
  await expect(
    words,
    "pressing Edit did not open the review sheet, so there is nothing to change",
  ).toBeVisible({ timeout: SCREEN_MS });
  await productReviews.editStar(page, options.stars).click();
  await words.fill(options.newText);

  const save = productComments.editSubmit(page);
  await expect(
    save,
    "the review sheet will not send this change. It needs both a star count and some words, and it stays shut while nothing has changed",
  ).toBeEnabled({ timeout: SCREEN_MS });

  const answered = watchCommentCall(page, { endpoint: COMMENT_ENDPOINT.update });
  await save.click();
  await requireAccepted(page, await answered, "the review's new words were not saved");
};

/** Remove one review through the confirmation the app shows a shopper. */
export const deleteBuyersComment = async (
  page: Page,
  options: { id: string },
): Promise<void> => {
  await openCommentMenu(page, { id: options.id });

  const remove = productComments.deleteItem(page);
  await expect(
    remove,
    "the review's menu offers no Delete, so the app does not think this shopper wrote it",
  ).toBeVisible({ timeout: 10_000 });
  await remove.click();

  // Its own sheet, and only this one sends. A run that stopped at the menu
  // would have removed nothing while looking like it had.
  const confirm = productComments.deleteConfirm(page);
  await expect(
    confirm,
    "pressing Delete did not open the confirmation, and nothing is removed until that is pressed",
  ).toBeVisible({ timeout: SCREEN_MS });

  const answered = watchCommentCall(page, { endpoint: COMMENT_ENDPOINT.remove });
  await confirm.click();
  await requireAccepted(page, await answered, "the review was not removed");

  await expect(
    productReviews.card(page, options.id),
    "the comments backend accepted the removal but the review is still drawn on the product page, so the app kept showing something the shop no longer holds",
  ).toBeHidden({ timeout: SCREEN_MS });
};
