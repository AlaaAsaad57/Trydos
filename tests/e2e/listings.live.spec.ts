// Listing pages, as a guest: a category, the featured products and the flash
// deals (GUEST-47 to 49), and filter, sort and paging on the full listing
// (GUEST-44 to 46, LIST-01 to 06).
//
// Guest-only: nothing is signed in, nothing is ordered, no account changes. That
// is why the file sits in the solo lane. A page load registers a guest, as in
// every guest test. LIST-05 also leaves a few searches in the shared log: up to
// 3 words, and the page's own. Each one is marked as a test search, so "Popular
// searches" does not count it.
//
// **Before you read a red filter, sort or paging case:** the brand, colour, price
// card and word come from the index at run time (`actions/listing.ts`). The
// message names them, so you can open the same page on staging yourself.
//
// **Featured and flash deals ask the index first.** A listing with no cards can
// be a broken page or an empty catalogue, and only the index can tell which. So
// each case asks the app's own route that runs the same query as the page (see
// `actions/listing.ts`). A good answer with no products skips the case, and says
// so; any other answer fails it. Staging had no flash deal at all on
// 2026-09-24, so GUEST-49 skips there until one is added.

import { expect, test } from "./fixtures";
import {
  allFit,
  allKnown,
  askIndexFor,
  basePrices,
  brandChoice,
  categoriesInBar,
  categoryLeadsTo,
  clearFilters,
  expectListingAddress,
  expectRight,
  factsFor,
  firstProblem,
  FULL_LISTING,
  fullListing,
  gotoFlaggedListing,
  indexList,
  inOrder,
  listedSlugs,
  noneMissing,
  noRepeat,
  openListing,
  pickBandFromZero,
  pickBrand,
  pickForPaging,
  pickPriceCard,
  pricesGo,
  someCard,
  sortByPrice,
  startClock,
  tapCategory,
  tapChip,
  visibleSlugs,
  waitForNewCard,
  waitUntilRight,
  watchCards,
  type FlaggedListing,
  type Judge,
} from "./actions/listing";
import { DEFAULT_TEST_COUNTRY, gotoHome, localePrefix } from "./actions/nav";
import { askListingWord, chooseListingWord } from "./actions/search";
import { listing as listingPage } from "./selectors";

test("GUEST-47 a category in the bar opens its own page, marked open, and leads back home", async ({
  page,
}) => {
  await gotoHome(page);
  const prefix = localePrefix(page);
  const slugs = await categoriesInBar(page);
  // The second entry when there is one, so "the open category moves to the
  // front" is a real move and not the entry that was first already.
  const slug = slugs[1] ?? slugs[0];
  expect(slug, "the category bar holds no entry with a slug").toBeTruthy();

  await test.step(`tapping "${slug}" opens its category page`, async () => {
    const tap = await tapCategory(page, {
      slug,
      expectPath: `/${prefix}/categories/${slug}`,
    });
    expect(
      tap.markedOpen,
      `the category page opened, but the "${slug}" entry is not marked as the open one`,
    ).toBe(true);
    expect(
      tap.firstInBar,
      `the open category "${slug}" did not move to the front of the bar`,
    ).toBe(slug);
  });

  await test.step(`the open "${slug}" entry now leads back to the home page`, async () => {
    // Read rather than tapped — see `categoryLeadsTo` for why.
    expect(
      await categoryLeadsTo(page, { slug }),
      `the open category "${slug}" does not lead back to the home page, so a second tap cannot close it`,
    ).toBe(`/${prefix}`);
  });
});

const FLAGGED: Array<{ id: string; listing: FlaggedListing; name: string }> = [
  { id: "GUEST-48", listing: "featured", name: "featured" },
  { id: "GUEST-49", listing: "flash-deals", name: "flash-deal" },
];

for (const { id, listing, name } of FLAGGED) {
  test(`${id} the ${name} page shows products the index holds for it`, async ({
    page,
  }) => {
    const country = DEFAULT_TEST_COUNTRY;

    const index = await askIndexFor(page, { listing, country });
    expect(
      index.status,
      `the route that runs the ${name} query answered ${index.status}, so this case cannot tell an empty catalogue from a broken one`,
    ).toBe(200);
    expect(
      index.productsWithoutSlug,
      `the index returned ${index.productsWithoutSlug} ${name} product(s) with no slug, which no card can link to`,
    ).toBe(0);
    test.skip(
      index.slugs.length === 0,
      `staging holds no ${name} product for "${country}" today — the index answered 200 with none`,
    );

    await gotoFlaggedListing(page, { listing, country });
    const shown = await listedSlugs(page);

    // Every card must be one of the products the index returned for this
    // listing. A card from outside it means the page ran a different query —
    // the wrong flag, or none.
    const strangers = [...new Set(shown.filter((slug) => !index.slugs.includes(slug)))];
    expect(
      strangers,
      `the ${name} page shows products the ${name} query did not return: ${strangers.slice(0, 5).join(", ")}`,
    ).toEqual([]);
  });
}

/** The part of a list that is on page 1, 2 or 3. */
const pageOf = (slugs: string[], page: number): string[] =>
  slugs.slice((page - 1) * 10, page * 10);

test("GUEST-44 a brand filter shows only that brand", async ({ page, request }) => {
  const clock = startClock();
  const all = await fullListing(request, clock);
  const { choice, numbers } = pickBrand(all);
  test.skip(!choice, `no brand on staging can prove the filter today: ${numbers}`);
  if (!choice) return;
  const facts = factsFor(request, all, choice);
  let stranger = "";

  await test.step("the full listing shows other brands too", async () => {
    await openListing(page, clock);
    const shown = await visibleSlugs(page);
    stranger =
      all.products.find(
        (product) => shown.includes(product.slug) && !choice.fits(product),
      )?.slug ?? "";
    expect(
      stranger,
      `every product on the full listing already belongs to ${choice.label}, so the filter would change nothing on screen`,
    ).toBeTruthy();
  });

  await test.step(`after a tap on ${choice.label}, every product is of that brand`, async () => {
    await tapChip(page, clock, choice);
    await waitUntilRight(page, clock, {
      judge: (shown) => allFit(choice, facts.products)(shown),
      refresh: facts.refresh,
      what: `the products of ${choice.label}`,
    });
  });

  await test.step("a product of another brand is gone", async () => {
    expect(
      await visibleSlugs(page),
      `"${stranger}" is of another brand, and it is still on screen after the filter`,
    ).not.toContain(stranger);
  });

  await test.step("the address holds the brand", async () => {
    await expectListingAddress(page, clock, { path: choice.path });
  });
});

const PRICE_SORTS = [
  {
    id: "GUEST-45",
    name: "low to high",
    label: "Low to High",
    sort: "price_asc",
    direction: "up",
  },
  {
    id: "LIST-01",
    name: "high to low",
    label: "High to Low",
    sort: "price_desc",
    direction: "down",
  },
] as const;

for (const { id, name, label, sort, direction } of PRICE_SORTS) {
  test(`${id} ${name} follows the sort prices`, async ({ page, request }) => {
    const clock = startClock();
    const all = await fullListing(request, clock);
    const prices = await basePrices(request, clock);
    const pricesAreSorted = pricesGo(direction, prices);
    // The unsorted list must be out of order, or a sort that does nothing would
    // pass.
    const unsorted = all.products
      .slice(0, 20)
      .map((product) => product.slug)
      .filter((slug) => prices.has(slug));
    test.skip(
      pricesAreSorted(unsorted) === null,
      `the first ${unsorted.length} products of the unsorted list already go ${direction} in price, so the sort would change nothing`,
    );
    const about = `the index's list "${name}"`;
    const sorted = await indexList(request, clock, { question: { sort }, about });
    const slugs = (): string[] => sorted.products.map((product) => product.slug);
    const follows: Judge = (shown) =>
      firstProblem(allKnown(slugs(), about), noRepeat, inOrder(slugs(), about))(shown);

    await test.step(`after "${label}" and Confirm, the products follow the index's order`, async () => {
      await openListing(page, clock);
      await sortByPrice(page, clock, label);
      await waitUntilRight(page, clock, {
        judge: follows,
        refresh: sorted.refresh,
        what: `the products sorted "${label}"`,
      });
    });

    await test.step("page 2 follows the same order", async () => {
      await waitForNewCard(page, clock, {
        before: await visibleSlugs(page),
        scroll: true,
        what: "page 2 of the sorted list",
      });
      await expectRight(page, clock, { judge: follows, refresh: sorted.refresh });
    });

    await test.step(`the base prices only go ${direction}`, async () => {
      const problem = pricesAreSorted(await visibleSlugs(page));
      expect(problem, problem ?? `the base prices go ${direction}`).toBeNull();
    });

    await test.step("the address holds the sort", async () => {
      await expectListingAddress(page, clock, { sort });
    });
  });
}

test("GUEST-46 a scroll loads more products, and none repeats or is lost", async ({
  page,
  request,
}) => {
  const clock = startClock();
  const about = "the index's list";
  const list = await indexList(request, clock, {
    question: {},
    about: "the full listing",
  });
  const slugs = (): string[] => list.products.map((product) => product.slug);
  test.skip(
    slugs().length <= 20,
    `the index holds ${slugs().length} products, so there is no third page to scroll to`,
  );

  await test.step("page 2 loads by itself", async () => {
    await openListing(page, clock);
    const shown = await waitForNewCard(page, clock, {
      before: pageOf(slugs(), 1),
      scroll: false,
      what: "page 2, which loads with no scroll,",
    });
    expect(
      shown.some((slug) => pageOf(slugs(), 2).includes(slug)),
      `new products came with no scroll, but none of them is on page 2 of ${about}: ${shown.slice(10).join(", ")}`,
    ).toBe(true);
  });

  await test.step("page 3 loads after a scroll", async () => {
    const third = pageOf(slugs(), 3);
    // A wait for something that must not come. Page 2 is there already, so an
    // app that loads page 3 by itself has the time to show it.
    const early = await watchCards(page, {
      timeout: clock.uncut(10_000, "the proof that page 3 stays away before a scroll"),
      done: (shown) => shown.some((slug) => third.includes(slug)),
    });
    expect(
      early.done,
      "page 3 is on screen before any scroll, so this case cannot prove that a scroll loads it",
    ).toBe(false);

    const shown = await waitForNewCard(page, clock, {
      before: early.shown,
      scroll: true,
      what: "page 3, which loads after a scroll,",
    });
    expect(
      shown.some((slug) => third.includes(slug)),
      `new products came after the scroll, but none of them is on page 3 of ${about}`,
    ).toBe(true);
  });

  await test.step("no product repeats and none is missing", async () => {
    await expectRight(page, clock, {
      judge: (shown) =>
        firstProblem(
          allKnown(slugs(), about),
          noRepeat,
          noneMissing(slugs().slice(0, 30), about),
        )(shown),
      refresh: list.refresh,
    });
  });
});

test("LIST-02 a price band shows only products inside it", async ({ page, request }) => {
  const clock = startClock();
  const all = await fullListing(request, clock);
  const fromZero = pickBandFromZero(all);
  const card = pickPriceCard(all);
  test.skip(
    !fromZero.choice,
    `no price band from 0 can prove the filter today: ${fromZero.numbers}`,
  );

  const { choice: band } = fromZero;
  if (band) {
    await test.step(`a band from 0: ${band.label}, opened by its address`, async () => {
      const facts = factsFor(request, all, band);
      await openListing(page, clock, { path: band.path });
      await waitUntilRight(page, clock, {
        judge: (shown) => allFit(band, facts.products)(shown),
        refresh: facts.refresh,
        what: `the products of ${band.label}`,
      });
    });
  }

  // After the band from 0, and for the whole case: the nightly report shows a
  // reason only when the whole test skips.
  test.skip(
    !card.choice,
    `the band from 0 is right, but no price card can prove the filter today: ${card.numbers}`,
  );

  const { choice } = card;
  if (choice) {
    await test.step(`a tapped price card: ${choice.label}`, async () => {
      const facts = factsFor(request, all, choice);
      await openListing(page, clock);
      await tapChip(page, clock, choice);
      await waitUntilRight(page, clock, {
        judge: (shown) => allFit(choice, facts.products)(shown),
        refresh: facts.refresh,
        what: `the products of ${choice.label}`,
      });
      await expectListingAddress(page, clock, { path: choice.path });
    });
  }
});

test('LIST-03 "Clear filters" brings a hidden product back', async ({ page, request }) => {
  const clock = startClock();
  const all = await fullListing(request, clock);
  const { choice, numbers } = pickBrand(all);
  test.skip(!choice, `no brand on staging hides a product today: ${numbers}`);
  if (!choice) return;
  const facts = factsFor(request, all, choice);
  let hidden = "";

  await test.step(`${choice.label} hides a product of another brand`, async () => {
    await openListing(page, clock);
    const shown = await visibleSlugs(page);
    hidden =
      all.products.find(
        (product) => shown.includes(product.slug) && !choice.fits(product),
      )?.slug ?? "";
    expect(
      hidden,
      `every product on the full listing already belongs to ${choice.label}, so the filter hides nothing`,
    ).toBeTruthy();
    await tapChip(page, clock, choice);
    await waitUntilRight(page, clock, {
      judge: (now) => allFit(choice, facts.products)(now),
      refresh: facts.refresh,
      what: `the products of ${choice.label}`,
    });
  });

  await test.step(`"Clear filters" brings "${hidden}" back`, async () => {
    await clearFilters(page, clock, "bar");
    const { done } = await watchCards(page, {
      timeout: clock.limit(30_000, "the full listing after Clear filters"),
      done: (shown) => shown.includes(hidden),
    });
    expect(
      done,
      `"${hidden}" was on the full listing, the filter hid it, and "Clear filters" did not bring it back`,
    ).toBe(true);
  });

  await test.step("the address holds no filter", async () => {
    await expectListingAddress(page, clock);
  });
});

test("LIST-04 filter, sort and page 2 work together", async ({ page, request }) => {
  const clock = startClock();
  const all = await fullListing(request, clock);
  const sortedAll = await indexList(request, clock, {
    question: { sort: "price_asc" },
    about: "the full listing, low to high",
  });
  const { choice, numbers } = pickForPaging(all, sortedAll.products);
  test.skip(
    !choice,
    `no brand and no colour on staging has a second page that can prove this today: ${numbers}`,
  );
  if (!choice) return;

  const about = `the index's list of ${choice.label}, low to high`;
  const list = await indexList(request, clock, {
    question: { ...choice.question, sort: "price_asc" },
    about,
  });
  const slugs = (): string[] => list.products.map((product) => product.slug);
  const facts = factsFor(request, all, choice);
  const right: Judge = (shown) =>
    firstProblem(
      allFit(choice, [...list.products, ...all.products]),
      noRepeat,
      inOrder(slugs(), about),
    )(shown);

  await test.step(`the guest filters by ${choice.label}`, async () => {
    await openListing(page, clock);
    await tapChip(page, clock, choice);
    await waitUntilRight(page, clock, {
      judge: (shown) => allFit(choice, facts.products)(shown),
      refresh: facts.refresh,
      what: `the products of ${choice.label}`,
    });
  });

  await test.step('after "Low to High", the products still fit and follow the order', async () => {
    await sortByPrice(page, clock, "Low to High");
    await waitUntilRight(page, clock, {
      judge: right,
      refresh: list.refresh,
      what: `the products of ${choice.label}, sorted "Low to High"`,
    });
  });

  await test.step("the address holds the filter and the sort", async () => {
    await expectListingAddress(page, clock, { path: choice.path, sort: "price_asc" });
  });

  await test.step("page 2 keeps the filter and the sort", async () => {
    await waitForNewCard(page, clock, {
      before: await visibleSlugs(page),
      scroll: true,
      what: "page 2 of the filtered and sorted list",
    });
    await expectRight(page, clock, { judge: right, refresh: list.refresh });
  });
});

test("LIST-05 page 2 keeps the searched word", async ({ page, request }) => {
  const clock = startClock();
  const all = await fullListing(request, clock);
  const found = await chooseListingWord(request, {
    products: all.products,
    timeout: clock.indexLimit,
  });
  test.skip(
    found.kind === "busy",
    `the AI step of search is busy (${found.kind === "busy" ? found.value : ""}), so the index's list for a word is not complete`,
  );
  test.skip(
    found.kind === "none",
    `no word has a second page that can prove this today: ${found.kind === "none" ? found.tried.join("; ") : ""}`,
  );
  if (found.kind !== "word") return;

  const { word } = found;
  let { slugs } = found;

  await test.step(`the results page of "${word}" shows more than its first page`, async () => {
    await openListing(page, clock, {
      path: `${FULL_LISTING}?search=${encodeURIComponent(word)}`,
    });
    // Page 2 loads by itself.
    await waitForNewCard(page, clock, {
      before: slugs.slice(0, 10),
      scroll: false,
      what: `page 2 of the results for "${word}"`,
    });
  });

  await test.step(`every product belongs to "${word}"`, async () => {
    await expectRight(page, clock, {
      judge: (shown) =>
        firstProblem(
          someCard,
          allKnown(slugs, `the index's answer for "${word}"`),
          noRepeat,
        )(shown),
      refresh: async (timeout) => {
        const again = await askListingWord(request, { word, timeout });
        slugs = again.products.map((product) => product.slug);
      },
    });
  });
});

test("LIST-06 an empty listing says so and leads back to products", async ({
  page,
  request,
}) => {
  const clock = startClock();
  const nothing = brandChoice("trydos-e2e-no-such-brand");
  const list = await indexList(request, clock, {
    question: nothing.question,
    about: nothing.label,
  });
  expect(
    list.products.map((product) => product.slug),
    `the index holds products for ${nothing.label}, which must not exist`,
  ).toEqual([]);

  await test.step('the page says "No products found"', async () => {
    await openListing(page, clock, {
      path: nothing.path,
      until: listingPage.empty(page),
      untilWhat: '"No products found"',
    });
  });

  await test.step("no product and no loading sign is on screen", async () => {
    expect(
      await visibleSlugs(page),
      "the empty listing says that nothing was found, and shows a product too",
    ).toEqual([]);
    await expect(
      listingPage.loadingCard(page),
      "the empty listing still shows the grey boxes of a list that loads",
    ).toHaveCount(0, { timeout: clock.limit(15_000, "the end of the loading") });
  });

  await test.step('"Clear filters" leads to a listing with products', async () => {
    await clearFilters(page, clock, "empty listing");
    const { done } = await watchCards(page, {
      timeout: clock.limit(30_000, "a product after Clear filters"),
      done: (shown) => shown.length > 0,
    });
    expect(done, '"Clear filters" in the empty listing did not lead to any product').toBe(
      true,
    );
    await expectListingAddress(page, clock);
  });
});
