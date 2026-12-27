// Listing pages a guest reaches from the home page: a category, the featured
// products, and the flash deals.
//
// Follows the rules in `nav.ts`: `page` first then one options object, an action
// asserts its own success, an action returns what the spec needs, and no spec
// ever sees a raw selector or builds an address.
//
// ---------------------------------------------------------------------------
// Asking the index before judging the page
//
// The featured and flash-deal pages are server-rendered from Elasticsearch. A
// page with no cards can mean two very different things: the app is broken, or
// the catalogue simply has nothing of that kind today. Staging, for one, has no
// flash deal at all (2026-09-24).
//
// So a case asks the index first, through the app's own route that runs **the
// same query** as the page:
//
//   featured page    → /api/products/featured          (featured: true)
//   flash-deal page  → /api/products/searchInCatalog?flash-deal=true
//                                                      (flashdeal: true)
//
// Both reach `getProductsAndFiltersFromElastic` with the same filter the page
// passes, and both hide QA data the same way. A good `200` with no products is a
// real "nothing to show" and the case may skip. Any other answer is a failure —
// a broken route must never turn into a quiet skip.
// ---------------------------------------------------------------------------

import {
  expect,
  type APIRequestContext,
  type Locator,
  type Page,
} from "@playwright/test";

import { LIVE_ORIGIN } from "../harness/env";
import { listing } from "../selectors";
import { seedLocale } from "./nav";

/** The two listing pages that are built from a flag on the product. */
export type FlaggedListing = "featured" | "flash-deals";

/** What the index holds for one listing, asked the same way the page asks. */
export type IndexAnswer = {
  /** The HTTP status of the route. */
  status: number;
  /** The slug of every product in the answer, in the order the index gave. */
  slugs: string[];
  /** A product came back with no slug, so no card could link to it. */
  productsWithoutSlug: number;
};

/** The route that runs the same query as each page. */
const INDEX_ROUTE: Record<FlaggedListing, string> = {
  featured: "/api/products/featured?limit=50",
  "flash-deals": "/api/products/searchInCatalog?flash-deal=true&limit=50",
};

/** The page each listing lives on, under the locale prefix. */
const PAGE_PATH: Record<FlaggedListing, string> = {
  featured: "/featured",
  "flash-deals": "/flashDeals",
};

/** Ask the index what a listing page should show, for one country.
 *
 *  From Node, not the page: the route needs no credential, and the question is
 *  about the catalogue, not about this visitor. */
export const askIndexFor = async (
  page: Page,
  options: { listing: FlaggedListing; country: string; language?: string },
): Promise<IndexAnswer> => {
  const response = await page.request.get(
    `${LIVE_ORIGIN}${INDEX_ROUTE[options.listing]}`,
    {
      headers: {
        country: options.country,
        language: options.language ?? "en",
      },
      // The first query of a run can be slow: it waited over 20 seconds on a
      // local run, while the same query a minute later took under one.
      timeout: 60_000,
    },
  );

  const body = (await response.json().catch(() => null)) as {
    data?: { products?: Array<{ slug?: unknown }> };
  } | null;
  const products = body?.data?.products ?? [];
  const slugs = products
    .map((product) => (typeof product?.slug === "string" ? product.slug : ""))
    .filter(Boolean);

  return {
    status: response.status(),
    slugs,
    productsWithoutSlug: products.length - slugs.length,
  };
};

/** Open a flagged listing page by its address, in one country, and wait for
 *  the first real product card.
 *
 *  Opened by address and not from the home page's "see all": the home page
 *  builds every section from the search backend, and the case is about the
 *  listing page, not about the row that links to it. The country is saved
 *  first so the region picker never opens over the page. */
export const gotoFlaggedListing = async (
  page: Page,
  options: { listing: FlaggedListing; country: string },
): Promise<void> => {
  await seedLocale(page, options.country);
  await page.goto(`/${options.country}-en${PAGE_PATH[options.listing]}`, {
    waitUntil: "domcontentloaded",
  });
  await expect(
    listing.cardLink(page).first(),
    `the ${options.listing} page drew no product card, although the index holds products for it`,
  ).toBeVisible({ timeout: 30_000 });
};

/** The product slug behind every real card on the page, in screen order.
 *
 *  Read from the card's own link, `/{locale}/products/{slug}?color=…`. */
export const listedSlugs = async (page: Page): Promise<string[]> =>
  (
    await listing
      .cardLink(page)
      .evaluateAll((links) =>
        links.map((link) => link.getAttribute("href") ?? ""),
      )
  )
    .map((href) => /\/products\/([^/?#]+)/.exec(href)?.[1] ?? "")
    .map((slug) => decodeURIComponent(slug))
    .filter(Boolean);

/** The slugs in the home page's category bar, in the order they are drawn. */
export const categoriesInBar = async (page: Page): Promise<string[]> => {
  await expect(
    listing.categoryLinks(page).first(),
    "the home page drew no category bar",
  ).toBeVisible();
  return (
    await listing
      .categoryLinks(page)
      .evaluateAll((links) =>
        links.map((link) => link.getAttribute("data-id") ?? ""),
      )
  ).filter(Boolean);
};

/** Where a tap on a category-bar entry ended, and what the bar said then. */
export type CategoryTap = {
  /** The path after the tap, e.g. `/iq-en/categories/women`. */
  path: string;
  /** The tapped entry carries the "open" mark. */
  markedOpen: boolean;
  /** The first entry in the bar after the tap. The open one moves to the
   *  front. */
  firstInBar: string;
};

/** Tap one entry in the category bar and wait for the address to follow.
 *
 *  Tapping a closed entry opens `/categories/{slug}`; tapping the open one goes
 *  back to the plain home page. `expectPath` is which of the two is expected, so
 *  the wait is on the change itself. */
export const tapCategory = async (
  page: Page,
  options: { slug: string; expectPath: string },
): Promise<CategoryTap> => {
  const entry = listing.categoryLink(page, options.slug);
  await expect(
    entry,
    `the category bar has no entry for "${options.slug}"`,
  ).toBeVisible();

  const opening = options.expectPath.includes("/categories/");

  await entry.click();
  // `commit`, not the default `load`: the address is what this waits for. The
  // page below the bar streams its rows from the search backend, and on a slow
  // search it never reaches `load` inside the budget — measured, while the
  // address and the bar had long since changed.
  await page.waitForURL((url) => url.pathname === options.expectPath, {
    timeout: 30_000,
    waitUntil: "commit",
  });

  // The bar is server-rendered for the new address, so the mark is waited for
  // rather than read at once: straight after the address changes, the bar on
  // screen can still be the old one.
  const after = listing.categoryLink(page, options.slug);
  await expect(
    after,
    `the category bar lost the "${options.slug}" entry after the tap`,
  ).toBeVisible({ timeout: 30_000 });
  const markedOpen = await expect
    .poll(async () => (await listing.activeCategoryMark(after).count()) > 0, {
      timeout: 30_000,
    })
    .toBe(opening)
    .then(() => opening)
    .catch(() => !opening);

  return {
    path: new URL(page.url()).pathname,
    markedOpen,
    firstInBar: (await categoriesInBar(page))[0] ?? "",
  };
};

/** Where one visible entry in the category bar leads, as a path.
 *
 *  Read, not tapped. The open category moves to the front of the bar, where the
 *  nav bar's search box sits over the middle of it: a browser test's tap there
 *  lands on the search box (measured on 2026-09-25). Reading the link keeps the
 *  case about the bar, not about that overlap. */
export const categoryLeadsTo = async (
  page: Page,
  options: { slug: string },
): Promise<string> => {
  const entry = listing.categoryLink(page, options.slug);
  await expect(
    entry,
    `the category bar has no visible entry for "${options.slug}"`,
  ).toBeVisible();
  return new URL((await entry.getAttribute("href")) ?? "", LIVE_ORIGIN).pathname;
};

// ---------------------------------------------------------------------------
// Filter, sort and paging (GUEST-44 to 46, LIST-01 to 06)
//
// **Ask the index, act like a shopper, compare by slug.** The page and the route
// `searchInCatalog` share one query. If the query breaks, both are wrong in the
// same way. So a case also reads a fact that the query cannot change: the
// product's own brand, colour, country price or base price.
//
// **A choice must be able to show the fault.** A brand, colour or price card is
// used only when at least one of the first 10 products of the full listing does
// not fit it. If the page ignores the choice, that product shows. On 2026-12-26
// one price card held 125 of 126 products: an ignored filter would look right.
//
// **A judge returns a sentence, or null when all is right.** The same judge
// ends the wait, and writes the message of the failure.
// ---------------------------------------------------------------------------

/** The page size of the grid. */
const PAGE = 10;
/** Syria, not the suite's Iraq: the search helpers ask in Syria too, and LIST-05
 *  uses both. */
const COUNTRY = "sy";
export const FULL_LISTING = `/${COUNTRY}-en/filters`;

/** The time of one case. The suite stops a case after 120 seconds with a bare
 *  "timeout". So the steps get 90 seconds, and the last 15 are only for asking
 *  the index again before a failure. */
const STEPS_MS = 90_000;
const RECHECK_MS = 15_000;

export type CaseClock = {
  /** A wait gets the smaller of its own limit and the time that is left. With
   *  no time left this throws. It never gives 0: Playwright reads 0 as "wait
   *  forever". */
  limit: (own: number, waitingFor: string) => number;
  /** A wait that proves that something does **not** come. It is never cut. */
  uncut: (own: number, waitingFor: string) => number;
  /** The time for asking the index again, or null when there is none. */
  recheck: () => number | null;
  /** The limit of one answer of the index. The first one can be slow. */
  indexLimit: (waitingFor: string) => number;
};

export const startClock = (): CaseClock => {
  const started = Date.now();
  let asked = false;
  const left = (): number => started + STEPS_MS - Date.now();
  const outOfTime = (waitingFor: string): Error =>
    new Error(
      `no time left in this case after ${Math.round((Date.now() - started) / 1000)} seconds; it still had to wait for ${waitingFor}`,
    );
  const limit = (own: number, waitingFor: string): number => {
    if (left() <= 0) throw outOfTime(waitingFor);
    return Math.min(own, left());
  };
  return {
    limit,
    uncut: (own, waitingFor) => {
      if (left() <= own) throw outOfTime(waitingFor);
      return own;
    },
    recheck: () => {
      const rest = started + STEPS_MS + RECHECK_MS - Date.now();
      return rest > 1_000 ? Math.min(rest, RECHECK_MS) : null;
    },
    indexLimit: (waitingFor) => {
      const own = asked ? 25_000 : 45_000;
      asked = true;
      return limit(own, waitingFor);
    },
  };
};

/** One product as the index describes it. */
export type CatalogProduct = {
  slug: string;
  name: string;
  brand: string;
  /** With the `#`, like `#000000`. */
  colours: string[];
  /** The price for the country of the question. */
  price: number;
};

export type CatalogAnswer = {
  total: number;
  products: CatalogProduct[];
  /** What the chip row offers. */
  brands: string[];
  colours: string[];
  priceCards: { min: number; max: number }[];
};

export type CatalogQuestion = {
  brand?: string;
  colour?: string;
  /** `min-max`, as in the address. */
  band?: string;
  sort?: "price_asc" | "price_desc";
};

/** Ask the index, through the app's own route. It carries no guest cookie, and
 *  the message never prints the answer: the job log is public. */
export const askCatalog = async (
  request: APIRequestContext,
  options: {
    question?: CatalogQuestion;
    timeout: number;
    /** For the message, like "the full listing". */
    about: string;
    country?: string;
  },
): Promise<CatalogAnswer> => {
  const { brand, colour, band, sort } = options.question ?? {};
  const query = new URLSearchParams({ limit: "200" });
  if (brand) query.set("brand_slugs", JSON.stringify([brand]));
  if (colour) query.set("colors", JSON.stringify([colour]));
  if (band) query.set("price", band);
  if (sort) query.set("sort", sort);

  const response = await request
    .get(`${LIVE_ORIGIN}/api/products/searchInCatalog?${query}`, {
      headers: {
        country: options.country ?? COUNTRY,
        language: "en",
        "user-agent": "trydos-qa-route",
      },
      timeout: options.timeout,
    })
    .catch((error: unknown) => {
      throw new Error(
        `the search backend gave no answer for ${options.about} in ${Math.round(options.timeout / 1000)} seconds: ${String(error).split("\n")[0]}`,
      );
    });
  expect(
    response.status(),
    `the search backend refused the question for ${options.about}: ${response.status()}`,
  ).toBe(200);

  const data = (await response.json().catch(() => null))?.data;
  expect(
    Array.isArray(data?.products),
    `the search backend answered 200 for ${options.about}, but with no product list`,
  ).toBe(true);
  return {
    total: Number(data.total_size ?? data.products.length),
    products: data.products.map((product: any) => ({
      slug: String(product?.slug ?? ""),
      name: String(product?.name ?? "").trim(),
      brand: String(product?.brand?.slug ?? ""),
      colours: (product?.colors ?? []).map((colour: any) => String(colour?.color)),
      price: Number(product?.offer_price),
    })),
    brands: (data.brands ?? []).map((brand: any) => String(brand?.slug)),
    colours: (data.colors ?? []).map(String),
    priceCards: (data.prices?.priceRanges ?? []).map((card: any) => ({
      min: Number(card?.min_price),
      max: Number(card?.max_price),
    })),
  };
};

let savedListing: CatalogAnswer | null = null;

/** The full listing, in the order of the page. Asked once for the whole file;
 *  after a red case Playwright starts a new process, which asks once more. */
export const fullListing = async (
  request: APIRequestContext,
  clock: CaseClock,
): Promise<CatalogAnswer> =>
  (savedListing ??= await askCatalog(request, {
    timeout: clock.indexLimit("the search backend's answer for the full listing"),
    about: "the full listing",
  }));

let savedBasePrices: Map<string, number> | null = null;

/** The base price of every product: the number that the app sorts by.
 *
 *  The card shows the **country** price, and 12 of 126 products had another one
 *  on 2026-12-26. No product has a price for the country `zz`, which does not
 *  exist, so the route answers with the base price. */
export const basePrices = async (
  request: APIRequestContext,
  clock: CaseClock,
): Promise<Map<string, number>> => {
  if (savedBasePrices) return savedBasePrices;
  const answer = await askCatalog(request, {
    country: "zz",
    timeout: clock.indexLimit("the search backend's answer for the base prices"),
    about: "the base prices",
  });
  return (savedBasePrices = new Map(
    answer.products.map((product) => [product.slug, product.price]),
  ));
};

/** A list of the index that can be asked for again. */
export type LiveList = {
  products: CatalogProduct[];
  refresh: (timeout: number) => Promise<void>;
};

/** What the index holds for one question, asked now. */
export const indexList = async (
  request: APIRequestContext,
  clock: CaseClock,
  options: { question: CatalogQuestion; about: string },
): Promise<LiveList> => {
  const ask = async (timeout: number): Promise<CatalogProduct[]> =>
    (await askCatalog(request, { ...options, timeout })).products;
  const list: LiveList = {
    products: await ask(
      clock.indexLimit(`the search backend's answer for ${options.about}`),
    ),
    refresh: async (timeout) => {
      list.products = await ask(timeout);
    },
  };
  return list;
};

/** The products of the full listing, to look up a product's own brand, colour
 *  and price. The second question asks for the choice itself: a new product, or
 *  one after the first 200, is in that answer. */
export const factsFor = (
  request: APIRequestContext,
  all: CatalogAnswer,
  choice: Choice,
): LiveList => {
  const list: LiveList = {
    products: all.products,
    refresh: async (timeout) => {
      const { products } = await askCatalog(request, {
        question: choice.question,
        about: choice.label,
        timeout,
      });
      list.products = [...products, ...all.products];
    },
  };
  return list;
};

// --- Choosing --------------------------------------------------------------

/** One way to narrow the listing, and which products belong to it. */
export type Choice = {
  /** For messages, like `the brand "nike-7"`. */
  label: string;
  question: CatalogQuestion;
  /** The address of the filtered listing. */
  path: string;
  fits: (product: CatalogProduct) => boolean;
  /** What to say about a product that does not fit. */
  own: (product: CatalogProduct) => string;
};

export const brandChoice = (slug: string): Choice => ({
  label: `the brand "${slug}"`,
  question: { brand: slug },
  path: `${FULL_LISTING}/brands/${slug}`,
  fits: (product) => product.brand === slug,
  own: (product) => `its brand is "${product.brand}"`,
});

const colourChoice = (hex: string): Choice => ({
  label: `the colour ${hex}`,
  question: { colour: hex },
  path: `${FULL_LISTING}/colors/${hex.replace("#", "")}`,
  fits: (product) => product.colours.includes(hex),
  own: (product) => `its colours are ${product.colours.join(", ") || "none"}`,
});

const bandChoice = (min: number, max: number): Choice => ({
  label: `the price band ${min}-${max}`,
  question: { band: `${min}-${max}` },
  path: `${FULL_LISTING}/prices/${min}-${max}`,
  fits: (product) => product.price >= min && product.price <= max,
  own: (product) => `its price is ${product.price}`,
});

const held = (products: CatalogProduct[], choice: Choice): number =>
  products.filter(choice.fits).length;

/** If the page ignored this choice, would a wrong product show? */
const canShowFault = (products: CatalogProduct[], choice: Choice): boolean =>
  products.slice(0, PAGE).some((product) => !choice.fits(product));

/** The good choices, the one with the most products first. */
const goodChoices = (products: CatalogProduct[], choices: Choice[]): Choice[] =>
  choices
    .filter(
      (choice) => held(products, choice) > 0 && canShowFault(products, choice),
    )
    .sort((a, b) => held(products, b) - held(products, a));

/** The numbers of a skip reason. */
const describeChoices = (products: CatalogProduct[], choices: Choice[]): string =>
  choices
    .map((choice) => {
      const outside = products
        .slice(0, PAGE)
        .filter((product) => !choice.fits(product)).length;
      return `${choice.label} holds ${held(products, choice)} of ${products.length} products, and ${outside} of the first ${PAGE} are outside it`;
    })
    .join("; ") || "the chip row offers none";

export type Picked = { choice: Choice | null; numbers: string };

export const pickBrand = ({ products, brands }: CatalogAnswer): Picked => {
  const choices = brands.map(brandChoice);
  return {
    choice: goodChoices(products, choices)[0] ?? null,
    numbers: describeChoices(products, choices),
  };
};

export const pickPriceCard = ({ products, priceCards }: CatalogAnswer): Picked => {
  const choices = priceCards.map(({ min, max }) => bandChoice(min, max));
  return {
    choice: goodChoices(products, choices)[0] ?? null,
    numbers: describeChoices(products, choices),
  };
};

/** The band from 0 to the middle price, so about half of the products are
 *  outside it. */
export const pickBandFromZero = ({ products }: CatalogAnswer): Picked => {
  const prices = products.map((product) => product.price).sort((a, b) => a - b);
  const choices = prices.length
    ? [bandChoice(0, prices[Math.floor((prices.length - 1) / 2)])]
    : [];
  return {
    choice: goodChoices(products, choices)[0] ?? null,
    numbers: describeChoices(products, choices),
  };
};

/** A brand or a colour with a second page, for the case that filters, sorts and
 *  scrolls. `sorted` is the full listing, low to high. If page 2 forgot the
 *  filter, it would show the 10 products after the last card of page 1. At least
 *  one of them must not fit. */
export const pickForPaging = (
  { products, brands, colours }: CatalogAnswer,
  sorted: CatalogProduct[],
): Picked => {
  const choices = [...brands.map(brandChoice), ...colours.map(colourChoice)];
  const choice = goodChoices(products, choices).find((candidate) => {
    if (held(products, candidate) <= PAGE) return false;
    const lastOfPage1 = sorted.filter(candidate.fits)[PAGE - 1];
    const next = sorted.indexOf(lastOfPage1) + 1;
    return sorted
      .slice(next, next + PAGE)
      .some((product) => !candidate.fits(product));
  });
  return {
    choice: choice ?? null,
    numbers: describeChoices(products, choices),
  };
};

// --- What the guest sees ---------------------------------------------------

/** The slug behind every card on screen, in order. */
export const visibleSlugs = async (page: Page): Promise<string[]> =>
  (
    await listing
      .visibleCards(page)
      .evaluateAll((links) => links.map((link) => link.getAttribute("href") ?? ""))
  )
    .map((href) => /\/products\/([^/?#]+)/.exec(href)?.[1] ?? "")
    .map((slug) => decodeURIComponent(slug))
    .filter(Boolean);

/** Look at the cards again and again until `done` says yes, or the time is over.
 *  Returns what is on screen at the end. */
export const watchCards = async (
  page: Page,
  options: {
    timeout: number;
    done: (shown: string[]) => boolean;
    /** Runs before each new look, for example a scroll. */
    between?: () => Promise<void>;
  },
): Promise<{ done: boolean; shown: string[] }> => {
  const end = Date.now() + options.timeout;
  for (;;) {
    const shown = await visibleSlugs(page);
    if (options.done(shown)) return { done: true, shown };
    if (Date.now() >= end) return { done: false, shown };
    await options.between?.();
    await page.waitForTimeout(400);
  }
};

/** One turn of the wheel at the end of the list. */
const scrollOnce = async (page: Page, timeout: number): Promise<void> => {
  // A card can leave the page between the look and the scroll. The next look
  // finds the new last card, and the wait itself reports a list that stopped.
  await listing
    .visibleCards(page)
    .last()
    .scrollIntoViewIfNeeded({ timeout: Math.min(timeout, 3_000) })
    .catch(() => undefined);
  await page.mouse.wheel(0, 2_000);
};

/** Wait for a card that was not on screen before. **Any** card: a wait for the
 *  right one would turn a wrong product into a bare timeout. */
export const waitForNewCard = async (
  page: Page,
  clock: CaseClock,
  options: { before: string[]; scroll: boolean; what: string },
): Promise<string[]> => {
  const timeout = clock.limit(30_000, options.what);
  const { done, shown } = await watchCards(page, {
    timeout,
    done: (now) => now.length > options.before.length,
    between: options.scroll ? () => scrollOnce(page, timeout) : undefined,
  });
  expect(
    done,
    `${options.what} did not come in ${Math.round(timeout / 1000)} seconds; ${shown.length} products are on screen`,
  ).toBe(true);
  return shown;
};

// --- Judges ----------------------------------------------------------------

/** What is wrong with the cards on screen, in one sentence. */
export type Judge = (shown: string[]) => string | null;

/** The first judge that finds something wins, so their order is the order of the
 *  messages: a wrong product, a repeated one, a missing one, the order. */
export const firstProblem =
  (...judges: Judge[]): Judge =>
  (shown) => {
    for (const judge of judges) {
      const problem = judge(shown);
      if (problem) return problem;
    }
    return null;
  };

export const someCard: Judge = (shown) =>
  shown.length > 0 ? null : "no product card is on screen";

/** Every product fits the choice, by its own data. */
export const allFit =
  (choice: Choice, facts: CatalogProduct[]): Judge =>
  (shown) => {
    for (const slug of shown) {
      const product = facts.find((fact) => fact.slug === slug);
      if (!product) return `"${slug}" is on screen, but the index does not list it`;
      if (!choice.fits(product)) {
        return `"${slug}" does not belong to ${choice.label}: ${choice.own(product)}`;
      }
    }
    return null;
  };

/** Every product is one of the index's list. */
export const allKnown =
  (expected: string[], list: string): Judge =>
  (shown) => {
    const stranger = shown.find((slug) => !expected.includes(slug));
    return stranger ? `"${stranger}" is on screen, but it is not in ${list}` : null;
  };

export const noRepeat: Judge = (shown) => {
  const twice = shown.find((slug, place) => shown.indexOf(slug) !== place);
  return twice ? `"${twice}" shows twice` : null;
};

/** None of the index's first products is lost. */
export const noneMissing =
  (expected: string[], list: string): Judge =>
  (shown) => {
    const missing = expected.filter((slug) => !shown.includes(slug));
    return missing.length
      ? `missing from the page, although ${list} has them: ${missing.join(", ")}`
      : null;
  };

/** The cards follow the index's list, from its first product. */
export const inOrder =
  (expected: string[], list: string): Judge =>
  (shown) => {
    const place = shown.findIndex((slug, index) => slug !== expected[index]);
    return place < 0
      ? null
      : `card ${place + 1} is "${shown[place]}", but ${list} has "${expected[place] ?? "nothing"}" there`;
  };

/** The base prices go only up, or only down. */
export const pricesGo =
  (direction: "up" | "down", prices: Map<string, number>): Judge =>
  (shown) => {
    for (const [index, slug] of shown.entries()) {
      const price = prices.get(slug);
      if (price === undefined) {
        return `the search backend gave no base price for "${slug}", so the order of the prices cannot be proved`;
      }
      const before = prices.get(shown[index - 1] ?? "");
      if (before === undefined) continue;
      if (direction === "up" ? price < before : price > before) {
        return `the base price goes ${direction === "up" ? "down" : "up"}: "${shown[index - 1]}" has ${before}, and "${slug}" after it has ${price}`;
      }
    }
    return null;
  };

/** Judge the cards. Before a failure, ask the index again: its list can change
 *  during a test. `refresh` puts the new answer in the place of the old one. */
export const expectRight = async (
  page: Page,
  clock: CaseClock,
  options: {
    judge: Judge;
    refresh: (timeout: number) => Promise<void>;
  },
): Promise<void> => {
  let problem = options.judge(await visibleSlugs(page));
  if (problem) {
    const timeout = clock.recheck();
    const asked = timeout
      ? await options.refresh(timeout).then(
          () => true,
          () => false,
        )
      : false;
    problem = asked
      ? options.judge(await visibleSlugs(page))
      : `${problem} (the index was not asked again)`;
  }
  expect(problem, problem ?? "the cards are right").toBeNull();
};

/** After a tap: wait until at least one card is on screen and every card is
 *  right. A broken filter can leave the same cards there, so a wait for a new
 *  card could last forever. Right after the tap the page shows only grey boxes,
 *  and "every card is right" alone would be true for no card at all. */
export const waitUntilRight = async (
  page: Page,
  clock: CaseClock,
  options: {
    judge: Judge;
    refresh: (timeout: number) => Promise<void>;
    what: string;
  },
): Promise<void> => {
  const judge: Judge = (shown) => firstProblem(someCard, options.judge)(shown);
  const { done } = await watchCards(page, {
    timeout: clock.limit(30_000, options.what),
    done: (shown) => judge(shown) === null,
  });
  if (!done) await expectRight(page, clock, { judge, refresh: options.refresh });
};

// --- What the guest does ---------------------------------------------------

/** Open a listing address as a guest, and wait for its first card or for
 *  `until`. */
export const openListing = async (
  page: Page,
  clock: CaseClock,
  options: { path?: string; until?: Locator; untilWhat?: string } = {},
): Promise<void> => {
  const path = options.path ?? FULL_LISTING;
  await seedLocale(page, COUNTRY);
  const timeout = clock.limit(45_000, `the page ${path}`);
  await page
    .goto(path, { waitUntil: "domcontentloaded", timeout })
    .catch((error: unknown) => {
      throw new Error(
        `the page ${path} did not open in ${Math.round(timeout / 1000)} seconds: ${String(error).split("\n")[0]}`,
      );
    });
  const what = options.untilWhat ?? "any product card";
  await expect(
    options.until ?? listing.visibleCards(page).first(),
    `the page ${path} opened, but the guest does not see ${what}; the search backend answers this page`,
  ).toBeVisible({ timeout: clock.limit(30_000, `${what} on ${path}`) });
};

const tap = async (
  target: Locator,
  clock: CaseClock,
  what: string,
): Promise<void> => {
  await expect(target.first(), `${what} is not on screen`).toBeVisible({
    timeout: clock.limit(15_000, what),
  });
  await target
    .first()
    .click({ timeout: clock.limit(15_000, `a tap on ${what}`) })
    .catch((error: unknown) => {
      throw new Error(
        `${what} is on screen, but a tap on it does not work: ${String(error).split("\n")[0]}`,
      );
    });
};

/** Tap the chip of a choice in the filter row. */
export const tapChip = async (
  page: Page,
  clock: CaseClock,
  choice: Choice,
): Promise<void> => {
  const { brand, colour, band } = choice.question;
  const chip = brand
    ? listing.brandChip(page, brand)
    : colour
      ? listing.colourChip(page, colour.replace("#", ""))
      : listing.priceChip(page, band ?? "");
  await tap(chip, clock, `the chip of ${choice.label}`);
};

/** Pick a price order in the sort sheet, and confirm. */
export const sortByPrice = async (
  page: Page,
  clock: CaseClock,
  label: "Low to High" | "High to Low",
): Promise<void> => {
  await tap(listing.sortButton(page), clock, "the sort button");
  await tap(listing.sortByPrice(page, label), clock, `the choice "${label}"`);
  await tap(listing.sortConfirm(page), clock, 'the "Confirm" button of the sort sheet');
};

/** Tap "Clear filters" above the grid, or in the empty listing. */
export const clearFilters = async (
  page: Page,
  clock: CaseClock,
  where: "bar" | "empty listing",
): Promise<void> =>
  tap(
    where === "bar" ? listing.clearFilters(page) : listing.emptyClear(page),
    clock,
    `"Clear filters" in the ${where}`,
  );

/** The address holds exactly this filter and this sort. */
export const expectListingAddress = async (
  page: Page,
  clock: CaseClock,
  options: { path?: string; sort?: string } = {},
): Promise<void> => {
  const path = options.path ?? FULL_LISTING;
  await expect(
    page,
    `the address is not ${path}${options.sort ? `?sort=${options.sort}` : " with no sort"}`,
  ).toHaveURL(
    (url) =>
      decodeURIComponent(url.pathname) === path &&
      (url.searchParams.get("sort") ?? "") === (options.sort ?? ""),
    { timeout: clock.limit(15_000, "the new address") },
  );
};
