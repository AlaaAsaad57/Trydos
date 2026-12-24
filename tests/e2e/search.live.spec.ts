// SRCH-01 to SRCH-16 — search from the home page, as a new guest in `sy`.
//
//   SRCH-01..03  where a search leads: Enter, the "Search" button, a result
//   SRCH-04..08  the words under the box: the guest's history, popular searches
//   SRCH-09..12  nothing found, Reset and the X, a chip, two words
//   SRCH-13..16  search by meaning: the header, and the AI mark
//
// SRCH-17 has no case of its own. It is the header check in `actions/search.ts`,
// and it runs on every call to a product search route.
//
// ---------------------------------------------------------------------------
// Before you read a failure
//
// **The words come from the index at run time** (`actions/search.ts`). A message
// names the word, so you can type it on staging yourself.
//
// **A busy AI gives a skip, never a red.** The skip reason holds the exact value
// of `x-search-meaning`. The same value many nights in a row means that the AI
// hangs. Every other value that stops the meaning step is a real break: red.
//
// **The first case that asks for a text makes the calls.** The others read the
// saved answers. So one broken AI step gives one red case, not sixteen.
//
// **Every search is marked as a test search** in the shared log, so "Popular
// searches" does not count it (`SEARCH_LOG_TEST_MARK`, `harness/server.ts`).

import { randomBytes } from "node:crypto";

import type { APIRequestContext, Page } from "@playwright/test";

import { isMeaningBusy } from "services/elastic/meaningOutcome";

import { test as base, expect } from "./fixtures";
import { openSearchBox } from "./actions/nav";
import {
  askAgain,
  askWithNoText,
  boxRows,
  cardOnListing,
  chipOf,
  chooseMeaningText,
  chooseText,
  chooseWordPair,
  chooseWordWithNoResults,
  expectHistory,
  expectResultsAddress,
  expectSearchBackendUp,
  historyWords,
  HOME_PATH,
  listingMarks,
  openHome,
  pickCategoryChip,
  reopenHome,
  seedHistory,
  typeInBox,
  watchHistoryCall,
  watchPopularWords,
  type SearchText,
} from "./actions/search";
import { waitForShopCredential } from "./actions/wishlist";
import { listing, meaningMark, product, search, shell } from "./selectors";

/** Each guest gets its own browser name. The search log skips a word when two
 *  of user, address and browser match, and all guests here share one address. */
const test = base.extend({
  userAgent: async ({ browser }, provide) => {
    const page = await browser.newPage();
    const name = await page.evaluate(() => navigator.userAgent);
    await page.close();
    await provide(`${name} trydos-qa-${randomBytes(4).toString("hex")}`);
  },
});

const EMPTY_INDEX = "the search index holds no product for this country, so there is nothing to search for";
const busyReason = (value: string) =>
  `the AI model was busy (x-search-meaning: ${value}), so the meaning part is not proved in this run`;

/** A text for this case, or a skip with its reason, or a failure that lists
 *  what each text found. */
const textFor = async (
  request: APIRequestContext,
  needs: { boxRow: boolean },
): Promise<SearchText> => {
  const choice = await chooseText(request, needs);
  test.skip(choice.kind === "empty", EMPTY_INDEX);
  test.skip(choice.kind === "busy", choice.kind === "busy" ? busyReason(choice.value) : "");
  if (choice.kind !== "text") {
    throw new Error(
      "no text finds its own product well enough. Either the search backend is broken, or the product names are too wide:\n" +
        (choice.kind === "none" ? choice.tried.join("\n") : ""),
    );
  }
  return choice;
};

/** A full name that finds its product by meaning, or a skip, or a failure. */
const meaningTextFor = async (request: APIRequestContext): Promise<SearchText> => {
  const choice = await chooseMeaningText(request);
  test.skip(choice.kind === "empty", EMPTY_INDEX);
  test.skip(choice.kind === "busy", choice.kind === "busy" ? busyReason(choice.value) : "");
  test.skip(
    choice.kind === "none-close",
    "x-search-meaning was used-none-close for every product name tried, so no product could carry the AI mark",
  );
  if (choice.kind !== "text") {
    throw new Error(
      "search by meaning ran, and never found the product whose full name was searched:\n" +
        (choice.kind === "not-marked" ? choice.tried.join("\n") : ""),
    );
  }
  return choice;
};

const expectOnListing = async (page: Page, { text, anchor }: SearchText) =>
  expect(
    await cardOnListing(page, { slug: anchor.slug }),
    `the results page for "${text}" does not show "${anchor.name}", although the search backend finds it`,
  ).toBe(true);

const expectRowInBox = async (page: Page, { text, anchor }: SearchText) =>
  await expect(
    search.resultRow(page, anchor.slug),
    `the search box does not show "${anchor.name}" for "${text}", although the search backend finds it`,
  ).toBeVisible({ timeout: 30_000 });

test.describe("where a search from home leads", () => {
  test("SRCH-01 Enter opens the results page with the word and the product", async ({
    page,
    request,
  }) => {
    const found = await textFor(request, { boxRow: false });

    await test.step("the guest types a word on home and presses Enter", async () => {
      await openHome(page);
      const input = await openSearchBox(page);
      await input.fill(found.text);
      await input.press("Enter");
    });
    await test.step("the address holds the word", async () => {
      await expectResultsAddress(page, { text: found.text });
    });
    await test.step("the results page's own search box holds the word", async () => {
      await expect(
        listing.searchInput(page),
        "the results page shows no search box with the word; the search backend answers this page",
      ).toHaveValue(found.text, { timeout: 30_000 });
    });
    await test.step("the product is on the results page", async () => {
      await expectOnListing(page, found);
    });
  });

  test("SRCH-02 the Search button closes the box and opens the same results", async ({
    page,
    request,
  }) => {
    const found = await textFor(request, { boxRow: false });

    await test.step("the guest types a word and taps the Search button", async () => {
      await openHome(page);
      await openSearchBox(page);
      await typeInBox(page, { text: found.text });
      await expect(
        search.submit(page),
        `the box shows no Search button for "${found.text}", although the search backend finds products`,
      ).toBeVisible({ timeout: 30_000 });
      await search.submit(page).click();
    });
    await test.step("the box closes", async () => {
      await expect(
        search.box(page),
        "the search box stayed open after the Search button",
      ).toBeHidden({ timeout: 30_000 });
    });
    await test.step("the address is the one Enter leads to", async () => {
      await expectResultsAddress(page, { text: found.text });
    });
    await test.step("the product is on the results page", async () => {
      await expectOnListing(page, found);
    });
  });

  test("SRCH-03 a tap on a result opens that product", async ({ page, request }) => {
    const found = await textFor(request, { boxRow: true });

    await openHome(page);
    await openSearchBox(page);
    await typeInBox(page, { text: found.text });

    let rowName = "";
    await test.step("the product has a row in the box", async () => {
      await expectRowInBox(page, found);
      rowName = (await search.resultName(page, found.anchor.slug).innerText()).trim();
    });
    await test.step("the tap opens its product page", async () => {
      await search.resultRow(page, found.anchor.slug).click();
      await expect(
        page,
        `the row "${rowName}" did not lead to its product page`,
      ).toHaveURL(
        (url) =>
          decodeURIComponent(url.pathname) ===
          `${HOME_PATH}/products/${found.anchor.slug}`,
        { timeout: 45_000 },
      );
    });
    await test.step("the product page shows the name of the row", async () => {
      // The title is "name . category . …", and a name can hold a dot itself.
      await expect
        .poll(
          async () => {
            const title = (
              (await product.name(page).first().textContent().catch(() => "")) ?? ""
            ).trim();
            return title.startsWith(`${rowName} . `) ? rowName : title;
          },
          { timeout: 45_000, message: "the product page shows another name than the row (the search backend gives both)" },
        )
        .toBe(rowName);
    });
    await test.step("the search box is closed", async () => {
      await expect(
        search.box(page),
        "the search box still covers the product page",
      ).toBeHidden();
    });
  });
});

test.describe("the words under the search box", () => {
  test("SRCH-04 a search is saved in the history, once", async ({ page, request }) => {
    const { text } = await textFor(request, { boxRow: false });
    const word = text.toLowerCase();

    await openHome(page);
    await waitForShopCredential(page);

    await test.step("the box saves the word the guest settled on", async () => {
      await openSearchBox(page);
      const saved = watchHistoryCall(page, { method: "POST" });
      await typeInBox(page, { text });
      const status = await saved;
      expect(
        status,
        `the history route (search backend) did not save the word: ${status}`,
      ).toBe(200);
    });
    await test.step("the results page logs the same word again", async () => {
      await search.input(page).press("Enter");
      await expectResultsAddress(page, { text });
      await expect(
        listing.cardLink(page).filter({ visible: true }).first(),
        "the results page drew no product card; the search backend answers this page",
      ).toBeVisible({ timeout: 45_000 });
    });
    await test.step("the history route holds the word, one time", async () => {
      await expectHistory(page, { holds: [word] });
      expect(
        (await historyWords(page)).filter((saved) => saved === word),
        "the search backend holds one search in the history more than once",
      ).toEqual([word]);
    });
    await test.step("the word is first in the row, in small letters", async () => {
      await reopenHome(page);
      await openSearchBox(page);
      await expect(
        search.historyWord(page).first(),
        "the last search is not the first word of the history row (the search backend holds the words)",
      ).toHaveText(word, { timeout: 30_000 });
    });
  });

  test("SRCH-05 a tap on a history word searches it again", async ({ page, request }) => {
    const { text } = await textFor(request, { boxRow: false });
    const word = text.toLowerCase();

    await openHome(page);
    await waitForShopCredential(page);
    await seedHistory(page, { words: [word] });
    await openSearchBox(page);

    await test.step("the tap puts the word in the box", async () => {
      await search.historyWord(page).filter({ hasText: word }).first().click();
      await expect(
        search.input(page),
        "the tapped history word is not in the box",
      ).toHaveValue(word);
    });
    await test.step("results show", async () => {
      await expect(
        search.resultLink(page).first(),
        `the search box shows no result for the history word "${word}" (the search backend answers it)`,
      ).toBeVisible({ timeout: 45_000 });
    });
  });

  test("SRCH-06 a removed history word stays removed", async ({ page, request }) => {
    const { text } = await textFor(request, { boxRow: false });
    const removed = text.toLowerCase();
    // A second word proves two things: only one word goes, and the row had
    // loaded when the first one was not in it.
    const kept = "trydos qa kept word";
    const wordInRow = (word: string) =>
      search.historyWord(page).filter({ hasText: word });

    await openHome(page);
    await waitForShopCredential(page);
    await seedHistory(page, { words: [removed, kept] });
    await openSearchBox(page);

    await test.step("the X takes the word off the row at once", async () => {
      const deleted = watchHistoryCall(page, { method: "DELETE" });
      await search.historyWordRemove(wordInRow(removed).first()).click();
      await expect(
        wordInRow(removed),
        "the removed word is still in the row",
      ).toHaveCount(0);
      const status = await deleted;
      expect(
        status,
        `the history route (search backend) did not remove the word: ${status}`,
      ).toBe(200);
    });
    await test.step("the history route no longer holds it", async () => {
      await expectHistory(page, { holds: [kept], misses: [removed] });
    });
    await test.step("after a reload it is still gone", async () => {
      await reopenHome(page);
      await openSearchBox(page);
      await expect(
        wordInRow(kept).first(),
        "the other history word is gone too, or the search backend never gave the history",
      ).toBeVisible({ timeout: 30_000 });
      await expect(
        wordInRow(removed),
        "the search backend gave the removed word again after a reload",
      ).toHaveCount(0);
    });
  });

  test("SRCH-07 Clear All empties the history", async ({ page, request }) => {
    const { text } = await textFor(request, { boxRow: false });
    const words = [text.toLowerCase(), "trydos qa second word"];

    await openHome(page);
    await waitForShopCredential(page);
    await seedHistory(page, { words });
    await openSearchBox(page);

    await test.step("the full list shows the words", async () => {
      await search.historyOpen(page).click();
      for (const word of words) {
        await expect(
          search.historyRow(page).filter({ hasText: word }).first(),
          `the full history list does not show "${word}", which the search backend holds`,
        ).toBeVisible({ timeout: 30_000 });
      }
    });
    await test.step("Clear All empties the list at once", async () => {
      const deleted = watchHistoryCall(page, { method: "DELETE" });
      await search.historyClear(page).click();
      await expect(
        search.historyRow(page),
        "history words are still in the list after Clear All",
      ).toHaveCount(0);
      const status = await deleted;
      expect(
        status,
        `the history route (search backend) did not clear the words: ${status}`,
      ).toBe(200);
    });
    await test.step("the history route holds none of them", async () => {
      await expectHistory(page, { misses: words });
    });
    await test.step("after a reload the history is still empty", async () => {
      await reopenHome(page);
      const loaded = page.waitForResponse(
        (response) =>
          new URL(response.url()).pathname === "/api/search/history" &&
          response.request().method() === "GET" &&
          response.status() === 200,
        { timeout: 45_000 },
      );
      await openSearchBox(page);
      // Without this the check below would pass on a list that never loaded.
      await loaded;
      expect(
        await historyWords(page),
        "the history route (search backend) gives words again after Clear All",
      ).toEqual([]);
      await expect(
        search.historyWord(page),
        "the search backend gave history words again after a reload",
      ).toHaveCount(0);
    });
  });

  test("SRCH-08 the popular words come from the route, and a tap searches one", async ({
    page,
    request,
  }) => {
    await openHome(page);
    const answer = watchPopularWords(page);
    await openSearchBox(page);
    const { status, words } = await answer;

    expect(
      status,
      `the popular words route (search backend) answered ${status}`,
    ).toBe(200);
    if (words.length === 0) {
      // The route gives an empty list, with a 200, when the search backend is
      // down too. So ask it before this counts as "no words yet".
      await expectSearchBackendUp(request);
      test.skip(true, "the search log holds no popular word yet");
    }

    await test.step("the row shows the words of the route", async () => {
      await expect(
        search.popularWord(page),
        "the popular row does not show the words the search backend gave this page",
      ).toHaveText(words, { timeout: 30_000 });
    });
    await test.step("a tap puts the word in the box", async () => {
      await search.popularWord(page).first().click();
      await expect(
        search.input(page),
        "the tapped popular word is not in the box",
      ).toHaveValue(words[0]);
    });
  });
});

test.describe("nothing found, clearing, and narrowing", () => {
  test("SRCH-09 a word that finds nothing offers Reset, not Search", async ({
    page,
    request,
  }) => {
    const word = await chooseWordWithNoResults(request);
    if (!("text" in word)) {
      throw new Error(
        `the search backend finds products for random letters:\n${word.tried.join("\n")}`,
      );
    }

    await openHome(page);
    await openSearchBox(page);
    await typeInBox(page, { text: word.text });

    await expect(
      search.reset(page),
      "the box offers no Reset for a word that finds nothing in the search backend",
    ).toBeVisible({ timeout: 30_000 });
    await expect(
      search.submitAny(page),
      "the box still offers the Search button for a word that finds nothing in the search backend",
    ).toBeHidden();
  });

  test("SRCH-10 Reset and the X clear the box", async ({ page, request }) => {
    const found = await textFor(request, { boxRow: false });
    const category = found.answer.branches[0]?.[0];
    if (!category) {
      throw new Error(
        `the search backend gave no category for "${found.text}", so there is no chip to pick`,
      );
    }

    await openHome(page);
    const input = await openSearchBox(page);
    await typeInBox(page, { text: found.text });
    await pickCategoryChip(page, { text: found.text, category });
    await expect(
      search.pickedChips(page).first(),
      "the picked category does not show above the buttons",
    ).toBeVisible();

    await test.step("Reset empties the word and the chips", async () => {
      await search.reset(page).click();
      await expect(input, "Reset left the word in the box").toHaveValue("");
      await expect(
        search.pickedChips(page),
        "Reset left a picked category",
      ).toHaveCount(0);
    });
    await test.step("the X empties the word and keeps the box open", async () => {
      await input.fill(found.text);
      await search.clear(page).click();
      await expect(input, "the X left the word in the box").toHaveValue("");
      await expect(
        search.box(page),
        "the X closed the search instead of only emptying the word",
      ).toBeVisible();
    });
    await test.step("an empty box has no X, and the Home tab closes it", async () => {
      await expect(
        search.clear(page),
        "the X is still there although the box is empty",
      ).toBeHidden();
      await shell.tab(page, "home").click();
      await expect(
        search.box(page),
        "the Home tab did not close the search",
      ).toBeHidden({ timeout: 30_000 });
    });
  });

  test("SRCH-11 a category chip keeps the product and goes into the address", async ({
    page,
    request,
  }) => {
    const found = await textFor(request, { boxRow: true });
    const category = chipOf(found);
    if (!category) {
      throw new Error(
        `the search backend finds "${found.anchor.name}" for "${found.text}", but no category of its answer holds that product's category "${found.anchor.category}"`,
      );
    }

    await openHome(page);
    const input = await openSearchBox(page);
    await typeInBox(page, { text: found.text });
    await expectRowInBox(page, found);

    await test.step("the product is still there after its own category is picked", async () => {
      await pickCategoryChip(page, { text: found.text, category });
      await expect(
        search.resultRow(page, found.anchor.slug),
        `the "${category}" chip hides "${found.anchor.name}", which the search backend has in that category`,
      ).toBeVisible({ timeout: 30_000 });
    });
    await test.step("Enter puts the word and the chip in the address", async () => {
      await input.press("Enter");
      await expectResultsAddress(page, { text: found.text, category });
    });
  });

  test("SRCH-12 two words of a name find the product", async ({ page, request }) => {
    const found = await chooseWordPair(request);
    test.skip(found.kind === "empty", EMPTY_INDEX);
    if (found.kind === "no-pair") {
      throw new Error(
        "the test data is the reason: no product name in the first answer has two words that are not a colour or a size",
      );
    }
    if (found.kind !== "text") {
      throw new Error(
        "the search backend finds no product by two words of its own name:\n" +
          (found.kind === "none" ? found.tried.join("\n") : ""),
      );
    }
    if (found.answer.analyserFailed) {
      test.info().annotations.push({
        type: "text analyser",
        description: `it failed for "${found.text}" on the route; the search ran on the raw words`,
      });
    }

    await test.step("the search box finds it too", async () => {
      if (!found.boxRow) {
        test.info().annotations.push({
          type: "box not checked",
          description: `"${found.text}" finds ${found.answer.total} products, so nothing proves that the box has room for this one`,
        });
        return;
      }
      await openHome(page);
      await openSearchBox(page);
      await typeInBox(page, { text: found.text });
      await expectRowInBox(page, found);

      // The box asks the analyser itself, so it can fail here and not on the
      // route. The box shows its message together with the rows.
      const told = await search
        .analyserMessage(page)
        .first()
        .waitFor({ state: "visible", timeout: 1_000 })
        .then(() => true, () => false);
      if (told) {
        test.info().annotations.push({
          type: "text analyser",
          description: `it failed for "${found.text}" in the search box, and the box told the shopper; the search ran on the raw words`,
        });
      }
    });
  });
});

test.describe("search by meaning", () => {
  test("SRCH-13 the search answer says what the meaning step did", async ({ request }) => {
    const { search: plain, featured } = await askWithNoText(request);
    expect(
      plain.meaning,
      "the product search route (search backend) with no search text must say skipped-no-text",
    ).toBe("skipped-no-text");
    expect(
      featured.meaning,
      "the featured products route (search backend) with no search text must say skipped-no-text",
    ).toBe("skipped-no-text");

    // The header itself is checked on the call (SRCH-17), so a missing, unknown
    // or broken value never reaches this line.
    const { text, answer } = await textFor(request, { boxRow: false });
    test.skip(isMeaningBusy(answer.meaning), busyReason(answer.meaning ?? ""));
    expect(
      ["used", "used-none-close"],
      `the AI step of search did not run for "${text}": ${answer.meaning}`,
    ).toContain(answer.meaning);
  });

  test("SRCH-14 a full product name finds that product by meaning", async ({ request }) => {
    const { text, anchor, answer } = await meaningTextFor(request);
    expect(
      answer.products.filter((found) => found.marked).map((found) => found.slug),
      `the search backend did not mark "${text}" as found by meaning`,
    ).toContain(anchor.slug);
  });

  test("SRCH-15 the AI mark shows on the results page", async ({ page, request }) => {
    const { text, anchor } = await meaningTextFor(request);

    const answer = await askAgain(request, { text });
    test.skip(isMeaningBusy(answer.meaning), busyReason(answer.meaning ?? ""));
    expect(
      answer.meaning,
      `the same text gave "used" before, so the AI step has its vector saved and must say "used" again`,
    ).toBe("used");

    await openHome(page);
    const input = await openSearchBox(page);
    await input.fill(text);
    await input.press("Enter");
    await expectResultsAddress(page, { text });

    await test.step("the product's card has the mark", async () => {
      expect(
        await cardOnListing(page, { slug: anchor.slug }),
        `the results page for "${text}" does not show that product, although the search backend finds it`,
      ).toBe(true);
      // The page runs its own AI step, with 1.5 seconds for it. When that is too
      // short, the page shows word results with no mark at all, by design, and
      // does not say so. A reload is a new search. A page that never marks its
      // products stays red.
      if (![...(await listingMarks(page)).values()].some(Boolean)) {
        test.info().annotations.push({
          type: "page loaded twice",
          description: "the results page showed no AI mark at all the first time, so its own AI step may have been too slow",
        });
        await page.reload();
        await cardOnListing(page, { slug: anchor.slug });
      }
      await expect(
        meaningMark(listing.cardOf(page, anchor.slug).first()),
        `the card of "${anchor.name}" has no AI mark, although the search backend says it was found by meaning`,
      ).toBeVisible();
    });
    await test.step("a card has the mark only when the route marked the product", async () => {
      const marks = await listingMarks(page);
      expect(
        answer.products
          .filter(({ slug, marked }) => !marked && marks.get(slug))
          .map(({ slug }) => slug),
        "these cards show the AI mark, but the search backend found them by words only",
      ).toEqual([]);
    });
  });

  test("SRCH-16 the search box shows products found by meaning first, with the mark", async ({
    page,
    request,
  }) => {
    const { text, anchor } = await meaningTextFor(request);

    await openHome(page);
    await openSearchBox(page);
    await typeInBox(page, { text });
    await expectRowInBox(page, { text, anchor } as SearchText);

    // The vector is saved, but the box may still have to ask the AI once more.
    // When the AI is busy then, word results and the red note are right.
    if (await search.meaningNote(page).isVisible()) {
      test.info().annotations.push({
        type: "AI busy in the box",
        description: "the box showed word results and its red note, so the mark was not checked",
      });
      return;
    }

    await test.step("the product's row has the mark", async () => {
      await expect(
        meaningMark(search.resultRow(page, anchor.slug)),
        `the row of "${anchor.name}" has no AI mark in the search box, although the search backend found it by meaning`,
      ).toBeVisible();
    });
    await test.step("marked rows come before unmarked rows", async () => {
      const rows = await boxRows(page);
      const firstPlain = rows.findIndex((row) => !row.marked);
      expect(
        firstPlain < 0
          ? []
          : rows.slice(firstPlain).filter((row) => row.marked).map((row) => row.slug),
        "the search backend found these rows by meaning, but they stand below a row found by words only",
      ).toEqual([]);
    });
  });
});
