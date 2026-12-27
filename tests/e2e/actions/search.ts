// Search from the home page: the route, the search box, the listing it leads to,
// and the shopper's search history.
//
// Follows the rules in `nav.ts`: `page` (or `request`) first then one options
// object, and no spec ever sees a raw selector.
//
// ---------------------------------------------------------------------------
// Where the search words come from
//
// Staging stock changes every day, so no word here is fixed. The index is asked
// for products first. One of them becomes the **anchor**: the product a search
// must find. The words come from its name.
//
// **A text is proved, not guessed.** The box shows 20 products at most, and the
// first 19 can be products that are close in meaning. So a case that needs the
// anchor's own row in the box uses a text only when the route's answer proves
// that the row will be there (`provesBoxRow`).
//
// **Each text goes to the route once.** After a busy answer the app remembers
// the failure for 60 seconds, and a second call would then report another
// reason. So every answer is kept in one small file in the run's output folder,
// and the next case reads it from there. A variable is not enough: after a red
// case Playwright starts a new process. The file holds product names and header
// values only.
//
// **What a run costs.** 15 new texts at most: 5 words, 5 full names, 3 word
// pairs and 2 random words. The app allows 20 new texts a minute per caller.
// ---------------------------------------------------------------------------

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";

import {
  expect,
  type APIRequestContext,
  type Page,
  type Response,
} from "@playwright/test";

import {
  isMeaningBusy,
  MEANING_HEADER,
  MEANING_OUTCOMES,
} from "services/elastic/meaningOutcome";

import {
  describeRenewal,
  sendWithRenewal,
  type Renewal,
} from "../harness/credentialRetry";
import { LIVE_ORIGIN } from "../harness/env";
import { waitForRenewalSettled, watchRenewals } from "../harness/renewalGate";
import { listing, meaningMark, search } from "../selectors";
import { gotoHome, seedLocale } from "./nav";

/** The country and address of this file (`docs/testing/e2e-home-backlog.md`). */
const COUNTRY = "sy";
export const HOME_PATH = `/${COUNTRY}-en`;

const SEARCH_ROUTE = "/api/products/searchInCatalog";
const FEATURED_ROUTE = "/api/products/featured";
const HISTORY_ROUTE = "/api/search/history";
const POPULAR_ROUTE = "/api/products/popular-search";

/** The box takes no longer text (`maxLength` in `SearchIcon.tsx`). */
const LONGEST_TEXT = 90;
/** How many products the box shows at most, and the route's own page here. */
const BOX_ROWS = 20;

// ---------------------------------------------------------------------------
// The route
// ---------------------------------------------------------------------------

type RouteProduct = {
  slug: string;
  name: string;
  category: string;
  /** The route says that search by meaning found it. */
  marked: boolean;
};

export type RouteAnswer = {
  text: string;
  status: number;
  /** `x-search-meaning`, or null when the header is missing. */
  meaning: string | null;
  total: number;
  products: RouteProduct[];
  /** Each category chip: its own slug first, then every slug below it. */
  branches: string[][];
  /** Every colour and size word in the answer, in small letters. */
  colourAndSizeWords: string[];
  /** The text analyser (it reads colour and size) gave an error. */
  analyserFailed: boolean;
};

const slugsBelow = (category: any): string[] => [
  category?.slug,
  ...(category?.childes ?? []).flatMap(slugsBelow),
];

/** "AliceBlue" -> alice, blue. */
const plainWords = (value: unknown): string[] =>
  String(value ?? "")
    .replace(/(\p{Ll})(\p{Lu})/gu, "$1 $2")
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);

/** Send one call to a product search route. From Node, not from a page: the
 *  route needs no credential. The browser name is this file's own, so the log
 *  never takes this call for a guest's. */
const callRoute = async (
  request: APIRequestContext,
  options: { route: string; text: string; limit?: number; timeout?: number },
): Promise<RouteAnswer> => {
  const query = new URLSearchParams({ limit: String(options.limit ?? BOX_ROWS) });
  if (options.text) query.set("search_text", options.text);

  const response = await request.get(`${LIVE_ORIGIN}${options.route}?${query}`, {
    headers: {
      country: COUNTRY,
      language: "en",
      "user-agent": "trydos-qa-route",
    },
    // The first query of a run can take over 20 seconds.
    timeout: options.timeout ?? 60_000,
  });
  const body = await response.json().catch(() => null);
  const data = body?.data ?? {};
  const products: any[] = data.products ?? [];

  return {
    text: options.text,
    status: response.status(),
    meaning: response.headers()[MEANING_HEADER] ?? null,
    total: Number(data.total_size ?? products.length),
    products: products.map((product) => ({
      slug: String(product?.slug ?? ""),
      name: String(product?.name ?? "").trim(),
      category: String(product?.category?.slug ?? ""),
      marked: product?.found_by_meaning === true,
    })),
    branches: (data.categories ?? []).map((category: any) =>
      slugsBelow(category).filter(Boolean),
    ),
    colourAndSizeWords: [
      ...products.flatMap((product) => [
        ...(product?.colors ?? []).map((colour: any) => colour?.name),
        ...(product?.sync_color_images ?? []).map(
          (colour: any) => colour?.color_name,
        ),
      ]),
      ...(data.attributes ?? []).flatMap((attribute: any) => attribute?.options ?? []),
    ].flatMap(plainWords),
    analyserFailed: typeof data.isAnalyzed === "string",
  };
};

/** Every route answer must be good, and must say what the meaning step did.
 *
 *  A busy AI is a normal night. Everything else that stops the meaning step is
 *  a real break, and the message carries the exact value. */
const expectGoodAnswer = (answer: RouteAnswer): void => {
  const about = answer.text ? `for "${answer.text}"` : "with no search text";
  expect(
    answer.status,
    `the search backend refused the product search ${about}: ${answer.status}`,
  ).toBe(200);
  expect(
    answer.meaning,
    `the product search ${about} sent no ${MEANING_HEADER} header, so nobody can tell what the AI step did`,
  ).not.toBeNull();
  expect(
    MEANING_OUTCOMES as readonly string[],
    `the product search (search backend) ${about} sent an unknown ${MEANING_HEADER} value: ${answer.meaning}`,
  ).toContain(answer.meaning);

  const healthy =
    answer.meaning === "used" ||
    answer.meaning === "used-none-close" ||
    isMeaningBusy(answer.meaning) ||
    (!answer.text && answer.meaning === "skipped-no-text");
  expect(
    healthy,
    `the AI step of search is broken, not busy: ${MEANING_HEADER} is "${answer.meaning}" ${about}`,
  ).toBe(true);
};

// ---------------------------------------------------------------------------
// What the file remembers between its cases
// ---------------------------------------------------------------------------

const MEMORY_FILE = resolve(
  process.cwd(),
  "tests/e2e/.artifacts/search-texts.json",
);

type Memory = Record<string, RouteAnswer>;

const readMemory = (): Memory => {
  try {
    return JSON.parse(readFileSync(MEMORY_FILE, "utf8"));
  } catch {
    // The first case of a run: Playwright empties the output folder at start.
    return {};
  }
};

/** Ask the search route for one text, once per run.
 *
 *  The answer is saved **before** it is judged: a case that goes red here must
 *  not make the next one ask again. */
const askOnce = async (
  request: APIRequestContext,
  options: { text: string; limit?: number },
): Promise<RouteAnswer> => {
  const saved = readMemory()[options.text];
  if (saved) return saved;

  const answer = await callRoute(request, { route: SEARCH_ROUTE, ...options });
  mkdirSync(dirname(MEMORY_FILE), { recursive: true });
  writeFileSync(
    MEMORY_FILE,
    JSON.stringify({ ...readMemory(), [options.text]: answer }),
  );
  expectGoodAnswer(answer);
  return answer;
};

// ---------------------------------------------------------------------------
// Choosing the words
// ---------------------------------------------------------------------------

/** What a search must find, and the text to find it with. */
export type SearchText = {
  text: string;
  anchor: RouteProduct;
  answer: RouteAnswer;
};

export type TextChoice =
  | ({ kind: "text" } & SearchText)
  /** The index answered 200 with no products: nothing to search for. */
  | { kind: "empty" }
  /** Only the busy AI stopped a text. The value is the header's. */
  | { kind: "busy"; value: string }
  /** No text works, and the AI is not the reason. */
  | { kind: "none"; tried: string[] };

const wordsOf = (name: string): string[] => [
  ...new Set(name.match(/\p{L}{4,}/gu) ?? []),
];

const placeOf = (answer: RouteAnswer, slug: string): number =>
  answer.products.findIndex((product) => product.slug === slug);

/** The anchor's row is sure to be in the box.
 *
 *  Either every product fits in the box and the AI had its say, or the anchor
 *  is the first product: then it is card 20 at the latest, also when meaning
 *  comes back later and puts 19 products before it. */
const provesBoxRow = (answer: RouteAnswer, slug: string): boolean => {
  const place = placeOf(answer, slug);
  if (place === 0) return true;
  return place > 0 && answer.total <= BOX_ROWS && !isMeaningBusy(answer.meaning);
};

/** The busy AI is the only reason why this text proves nothing. */
const stoppedByBusyAi = (answer: RouteAnswer, slug: string): boolean =>
  placeOf(answer, slug) > 0 &&
  answer.total <= BOX_ROWS &&
  isMeaningBusy(answer.meaning);

/** The products a text can be made from: a name the box can hold, and no other
 *  product with the same name. */
const nameable = <T extends { slug: string; name: string }>(products: T[]): T[] =>
  products.filter(
    (product) =>
      product.slug &&
      product.name &&
      product.name.length <= LONGEST_TEXT &&
      products.filter((other) => other.name === product.name).length === 1,
  );

const nameableProducts = async (
  request: APIRequestContext,
): Promise<{ first: RouteAnswer; products: RouteProduct[] }> => {
  const first = await askOnce(request, { text: "" });
  return { first, products: nameable(first.products) };
};

/** The anchor, and 5 other products whose full names can be searched. */
const anchorAndNames = <T extends { name: string }>(products: T[]) => {
  const anchor = products.find((product) => wordsOf(product.name).length > 0);
  return {
    anchor,
    named: products.filter((product) => product !== anchor).slice(0, 5),
  };
};

/** One line for the report: what a text found. */
const describeTry = (answer: RouteAnswer, slug: string): string => {
  const place = placeOf(answer, slug);
  return (
    `"${answer.text}" found ${answer.total} products, ` +
    (place < 0
      ? `and its product is not in the first ${answer.products.length}`
      : `and its product is number ${place + 1}`) +
    ` (${MEANING_HEADER}: ${answer.meaning}` +
    `${answer.analyserFailed ? ", the text analyser failed" : ""})`
  );
};

/** Find a text for a case.
 *
 *  `boxRow`: the case looks for the anchor's row in the box, so the text needs
 *  the full proof. Other cases look on the listing, where products close in
 *  meaning never push a word match down. For them any text that finds its
 *  product will do, on a busy night too.
 *
 *  Single words first: the text analyser never sees them. */
export const chooseText = async (
  request: APIRequestContext,
  options: { boxRow: boolean },
): Promise<TextChoice> => {
  const { first, products } = await nameableProducts(request);
  if (first.products.length === 0) return { kind: "empty" };

  const { anchor, named } = anchorAndNames(products);
  const tries = [
    ...(anchor
      ? wordsOf(anchor.name)
          .slice(0, 5)
          .map((text) => ({ text, product: anchor }))
      : []),
    ...named.map((product) => ({ text: product.name, product })),
  ];

  const tried: string[] = [];
  let busy: string | null = null;
  for (const { text, product } of tries) {
    const answer = await askOnce(request, { text });
    const works = options.boxRow
      ? provesBoxRow(answer, product.slug)
      : placeOf(answer, product.slug) >= 0;
    if (works) return { kind: "text", text, anchor: product, answer };
    if (stoppedByBusyAi(answer, product.slug)) busy ??= answer.meaning;
    tried.push(describeTry(answer, product.slug));
  }
  return busy ? { kind: "busy", value: busy } : { kind: "none", tried };
};

/** The chip in the box that holds the anchor's category, or null. */
export const chipOf = ({ anchor, answer }: SearchText): string | null =>
  answer.branches.find((branch) => branch.includes(anchor.category))?.[0] ?? null;

export type PairChoice =
  | ({ kind: "text"; boxRow: boolean } & SearchText)
  | { kind: "empty" }
  /** No product name has two words that are no colour and no size. */
  | { kind: "no-pair" }
  | { kind: "none"; tried: string[] };

/** Two words of one product's name that find that product.
 *
 *  Colour and size words are left out: the text analyser takes them out of the
 *  text and asks for a stored colour, which some products miss. */
export const chooseWordPair = async (
  request: APIRequestContext,
): Promise<PairChoice> => {
  const { first, products } = await nameableProducts(request);
  if (first.products.length === 0) return { kind: "empty" };

  const taken = new Set(first.colourAndSizeWords);
  const usable = products
    .map((product) => ({
      product,
      words: wordsOf(product.name).filter((word) => !taken.has(word.toLowerCase())),
    }))
    .filter(({ words }) => words.length >= 2);
  if (usable.length === 0) return { kind: "no-pair" };

  const pairs = [0, 1, 2]
    .flatMap((start) =>
      usable
        .filter(({ words }) => words.length >= start + 2)
        .map(({ product, words }) => ({
          product,
          text: `${words[start]} ${words[start + 1]}`,
        })),
    )
    .slice(0, 3);

  const tried: string[] = [];
  for (const { product, text } of pairs) {
    // 100 products from the start, so the same text never has to go twice.
    const answer = await askOnce(request, { text, limit: 100 });
    if (placeOf(answer, product.slug) >= 0) {
      return {
        kind: "text",
        text,
        anchor: product,
        answer,
        boxRow: provesBoxRow(answer, product.slug),
      };
    }
    tried.push(describeTry(answer, product.slug));
  }
  return { kind: "none", tried };
};

export type MeaningChoice =
  | ({ kind: "text" } & SearchText)
  | { kind: "empty" }
  | { kind: "busy"; value: string }
  /** Meaning ran for every name and nothing was close enough to any of them. */
  | { kind: "none-close" }
  /** Meaning ran and found products, but never the one that was named. */
  | { kind: "not-marked"; tried: string[] };

/** A full product name that finds its own product **by meaning**.
 *
 *  Up to 5 names: about 1 product in 4 has no vector yet. */
export const chooseMeaningText = async (
  request: APIRequestContext,
): Promise<MeaningChoice> => {
  const { first, products } = await nameableProducts(request);
  if (first.products.length === 0) return { kind: "empty" };

  const tried: string[] = [];
  let busy: string | null = null;
  for (const product of anchorAndNames(products).named) {
    const answer = await askOnce(request, { text: product.name });
    if (answer.meaning === "used") {
      if (answer.products.some((p) => p.slug === product.slug && p.marked)) {
        return { kind: "text", text: product.name, anchor: product, answer };
      }
      tried.push(describeTry(answer, product.slug));
    }
    if (isMeaningBusy(answer.meaning)) {
      expect(
        answer.products,
        `the AI was busy (${answer.meaning}), and the search backend gave no word results for the product name "${product.name}"`,
      ).not.toEqual([]);
      busy ??= answer.meaning;
    }
  }
  if (tried.length > 0) return { kind: "not-marked", tried };
  return busy ? { kind: "busy", value: busy } : { kind: "none-close" };
};

// ---------------------------------------------------------------------------
// A word for the paging case (LIST-05, `listings.live.spec.ts`)
//
// That case can run beside the search cases, and the app remembers a failed AI
// call for 60 seconds, for everybody. The same word in both files would then
// look like a broken AI in the second one. So this word is never one that the
// search cases can send, it goes to the route once, and its answer is not put
// in the saved file above.
// ---------------------------------------------------------------------------

export type ListingWord =
  | {
      kind: "word";
      word: string;
      /** Every product the index finds for the word. */
      slugs: string[];
    }
  /** The AI was busy. The value is the header's. */
  | { kind: "busy"; value: string }
  | { kind: "none"; tried: string[] };

/** Ask the route for everything it finds for one word. */
export const askListingWord = async (
  request: APIRequestContext,
  options: { word: string; timeout: number },
): Promise<RouteAnswer> => {
  const answer = await callRoute(request, {
    route: SEARCH_ROUTE,
    text: options.word,
    limit: 200,
    timeout: options.timeout,
  }).catch((error: unknown) => {
    throw new Error(
      `the search backend gave no answer for the word "${options.word}" in ${Math.round(options.timeout / 1000)} seconds: ${String(error).split("\n")[0]}`,
    );
  });
  expectGoodAnswer(answer);
  return answer;
};

/** Find a word with a second page of results.
 *
 *  `products` is the full listing, in the order of the page. A good word finds
 *  more than 10 products without the AI mark, so the page has a second page also
 *  when its own AI step is too slow. And one of the first 10 products of the full
 *  listing is not among them: if the page forgets the word, that product shows. */
export const chooseListingWord = async (
  request: APIRequestContext,
  options: {
    products: { slug: string; name: string }[];
    /** The time limit of one call, from the clock of the case. */
    timeout: (waitingFor: string) => number;
  },
): Promise<ListingWord> => {
  const { anchor, named } = anchorAndNames(
    nameable(options.products.slice(0, BOX_ROWS)),
  );
  const taken = new Set(
    [
      ...(anchor ? wordsOf(anchor.name) : []),
      ...named.map((product) => product.name),
    ].map((text) => text.toLowerCase()),
  );

  const inNames = new Map<string, number>();
  for (const product of options.products) {
    const words = new Set(wordsOf(product.name).map((word) => word.toLowerCase()));
    for (const word of words) inNames.set(word, (inNames.get(word) ?? 0) + 1);
  }
  const words = [...inNames]
    .filter(([word]) => !taken.has(word))
    .sort(([, a], [, b]) => b - a)
    .slice(0, 3)
    .map(([word]) => word);

  const tried: string[] = [];
  const started = Date.now();
  for (const word of words) {
    const seconds = Math.round((Date.now() - started) / 1000);
    if (seconds >= 50) {
      throw new Error(
        `the search backend is too slow: ${tried.length} word(s) took ${seconds} seconds, and none was a good choice yet:\n${tried.join("\n")}`,
      );
    }
    const answer = await askListingWord(request, {
      word,
      timeout: options.timeout(`the search backend's answer for the word "${word}"`),
    });
    if (isMeaningBusy(answer.meaning)) {
      return { kind: "busy", value: `${answer.meaning}, for the word "${word}"` };
    }
    const slugs = answer.products.map((product) => product.slug);
    const unmarked = answer.products.filter((product) => !product.marked).length;
    const outside = options.products
      .slice(0, 10)
      .filter((product) => !slugs.includes(product.slug)).length;
    if (unmarked > 10 && outside > 0) return { kind: "word", word, slugs };
    tried.push(
      `"${word}" finds ${slugs.length} products, ${unmarked} of them with no AI mark; ${outside} of the first 10 products of the full listing are not among them`,
    );
  }
  return { kind: "none", tried };
};

/** Ask the route again for a text that got `used`. The AI is not asked again:
 *  the first answer saved the vector. */
export const askAgain = async (
  request: APIRequestContext,
  options: { text: string },
): Promise<RouteAnswer> => {
  const answer = await callRoute(request, { route: SEARCH_ROUTE, ...options });
  expectGoodAnswer(answer);
  return answer;
};

/** Red when the search backend does not answer right now. A new call every time:
 *  a saved answer says nothing about this moment. */
export const expectSearchBackendUp = async (
  request: APIRequestContext,
): Promise<void> => {
  expectGoodAnswer(await callRoute(request, { route: SEARCH_ROUTE, text: "" }));
};

/** What both product routes say when there is no search text. */
export const askWithNoText = async (
  request: APIRequestContext,
): Promise<{ search: RouteAnswer; featured: RouteAnswer }> => {
  const search = await askOnce(request, { text: "" });
  const featured = await callRoute(request, { route: FEATURED_ROUTE, text: "" });
  expectGoodAnswer(featured);
  return { search, featured };
};

/** A random word that finds nothing. Two tries: products can be close in
 *  meaning to any text. */
export const chooseWordWithNoResults = async (
  request: APIRequestContext,
): Promise<{ text: string } | { tried: string[] }> => {
  const tried: string[] = [];
  for (let i = 0; i < 2; i++) {
    const letters = Array.from({ length: 10 }, () =>
      "bcdfghjklmnpqrstvwxz".charAt(Math.floor(Math.random() * 20)),
    ).join("");
    const answer = await askOnce(request, { text: `zqxj${letters}` });
    if (answer.total === 0) return { text: answer.text };
    tried.push(`"${answer.text}" found ${answer.total} products (${answer.meaning})`);
  }
  return { tried };
};

// ---------------------------------------------------------------------------
// The search box
// ---------------------------------------------------------------------------

/** Open the home page as a new guest in the file's country. */
export const openHome = async (page: Page): Promise<void> => {
  watchRenewals(page.context());
  await seedLocale(page, COUNTRY);
  await gotoHome(page);
  expect(
    new URL(page.url()).pathname,
    "the home page opened for another country or language",
  ).toBe(HOME_PATH);
};

/** Open the home page again, as the same guest. A full page load. */
export const reopenHome = async (page: Page): Promise<void> => {
  await waitForRenewalSettled(page);
  await gotoHome(page);
};

/** The box's own search for exactly this text (and chip).
 *
 *  The box searches with a Server Action: a POST to the page's own address.
 *  Its answer is not readable, but its moment is: rows on screen before it
 *  belong to the text before. */
const boxAnswer = (
  page: Page,
  options: { text: string; category?: string },
): Promise<Response> =>
  page.waitForResponse(
    (response) => {
      const request = response.request();
      if (request.method() !== "POST" || !request.headers()["next-action"]) return false;
      const body = request.postData() ?? "";
      return (
        body.includes('"noProducts":false') &&
        body.includes(`"search_text":${JSON.stringify(options.text)}`) &&
        (!options.category ||
          body.includes(`"categories":[${JSON.stringify(options.category)}]`))
      );
    },
    { timeout: 45_000 },
  );

const expectBoxAnswered = async (
  answer: Promise<Response>,
  text: string,
): Promise<void> => {
  const status = (await answer).status();
  expect(
    status,
    `the search box got ${status} from its own search for "${text}" (the search backend answers it)`,
  ).toBe(200);
};

/** Type in the open box, and wait until its results belong to this text. */
export const typeInBox = async (
  page: Page,
  options: { text: string },
): Promise<void> => {
  const answer = boxAnswer(page, options);
  await search.input(page).fill(options.text);
  await expectBoxAnswered(answer, options.text);
};

/** Tap a category chip, and wait until the results are narrowed by it. */
export const pickCategoryChip = async (
  page: Page,
  options: { text: string; category: string },
): Promise<void> => {
  // A chip does nothing while a search is loading. The "Search" button is a
  // link only when it is not.
  await expect(
    search.submit(page),
    `the search box never finished its search for "${options.text}" (the search backend answers it)`,
  ).toBeVisible({ timeout: 30_000 });
  const chip = search.categoryChip(page, options.category).first();
  await expect(
    chip,
    `the box shows no "${options.category}" chip, although the search backend's answer for "${options.text}" has that category`,
  ).toBeVisible();

  const answer = boxAnswer(page, options);
  await chip.click();
  await expectBoxAnswered(answer, options.text);
};

/** The rows in the box, top to bottom. */
export const boxRows = async (
  page: Page,
): Promise<{ slug: string; marked: boolean }[]> =>
  await search.resultLink(page).evaluateAll((rows) =>
    rows.map((row) => ({
      slug: decodeURIComponent(
        /\/products\/([^/?#]+)/.exec(row.getAttribute("href") ?? "")?.[1] ?? "",
      ),
      marked: row.querySelector('[data-pw="found-by-meaning"]') !== null,
    })),
  );

/** The words `/api/products/popular-search` gave this page. Call it before the
 *  box opens; the list can change between two calls, so it is not asked again. */
export const watchPopularWords = (
  page: Page,
): Promise<{ status: number; words: string[] }> =>
  page
    .waitForResponse(
      (response) => new URL(response.url()).pathname === POPULAR_ROUTE,
      { timeout: 45_000 },
    )
    .then(async (response) => ({
      status: response.status(),
      words: ((await response.json().catch(() => null))?.popular_search_terms ?? []).map(
        (row: any) => String(row?.term ?? "").trim(),
      ),
    }));

// ---------------------------------------------------------------------------
// The listing page a search leads to
// ---------------------------------------------------------------------------

/** Wait for `/sy-en/filters…?search=<text>`. */
export const expectResultsAddress = async (
  page: Page,
  options: { text: string; category?: string },
): Promise<void> => {
  const path = `${HOME_PATH}/filters${
    options.category ? `/categories/${options.category}` : ""
  }`;
  await expect(
    page,
    `the search did not lead to ${path}?search=${options.text}`,
  ).toHaveURL(
    (url) =>
      decodeURIComponent(url.pathname) === path &&
      url.searchParams.get("search") === options.text,
    { timeout: 45_000 },
  );
};

/** Is the product's card on the results page? The page shows 10 products and
 *  loads more on scroll, so this scrolls until the card shows or no new card
 *  comes. */
export const cardOnListing = async (
  page: Page,
  options: { slug: string },
): Promise<boolean> => {
  const cards = listing.cardLink(page).filter({ visible: true });
  await expect(
    cards.first(),
    "the results page drew no product card at all; the search backend answers this page",
  ).toBeVisible({ timeout: 45_000 });

  const card = listing.cardOf(page, options.slug).first();
  let seen = 0;
  // Quiet for 3 looks of 2 seconds: the list has ended.
  for (let quiet = 0; quiet < 3; ) {
    if (await card.isVisible()) return true;
    const now = await cards.count();
    quiet = now > seen ? 0 : quiet + 1;
    seen = now;
    await cards.last().scrollIntoViewIfNeeded();
    await page.mouse.wheel(0, 2_000);
    await page.waitForTimeout(2_000);
  }
  return await card.isVisible();
};

/** The AI mark of every visible card, by product slug. */
export const listingMarks = async (page: Page): Promise<Map<string, boolean>> => {
  const cards = await listing.cardLink(page).filter({ visible: true }).all();
  const marks = new Map<string, boolean>();
  for (const card of cards) {
    const slug = /\/products\/([^/?#]+)/.exec((await card.getAttribute("href")) ?? "")?.[1];
    if (slug) marks.set(decodeURIComponent(slug), (await meaningMark(card).count()) > 0);
  }
  return marks;
};

// ---------------------------------------------------------------------------
// The search history
// ---------------------------------------------------------------------------

/** One call to the history route, from inside the page.
 *
 *  Not from Node: the credential is a `Secure` cookie, and Node does not send
 *  one over plain http. */
const callHistory = async (
  page: Page,
  options: { method: "GET" | "POST"; body?: Record<string, unknown> },
): Promise<{ status: number; terms: string[]; renewal: Renewal | null }> => {
  const { answer, renewal } = await sendWithRenewal(
    page,
    { url: HISTORY_ROUTE, server: "market" },
    () =>
      page.evaluate(
        async ({ route, method, body }) => {
          const response = await fetch(route, {
            method,
            credentials: "include",
            headers: { "content-type": "application/json" },
            body: body ? JSON.stringify(body) : undefined,
          });
          const answer = await response.json().catch(() => null);
          return {
            status: response.status,
            terms: (answer?.data?.terms ?? []) as string[],
          };
        },
        { route: HISTORY_ROUTE, ...options },
      ),
  );
  return { ...answer, renewal };
};

/** The words the history route holds for this guest. */
export const historyWords = async (page: Page): Promise<string[]> => {
  const { status, terms, renewal } = await callHistory(page, { method: "GET" });
  expect(
    status,
    `the history route answered ${status} instead of this guest's words (the core backend checks the guest, the search backend holds the words). ${describeRenewal(renewal)}`,
  ).toBe(200);
  return terms;
};

/** Wait until the history route agrees. The log is a copy in the search index
 *  and lags for some seconds, so one read proves nothing. */
export const expectHistory = async (
  page: Page,
  options: { holds?: string[]; misses?: string[] },
): Promise<void> => {
  const { holds = [], misses = [] } = options;
  await expect
    .poll(
      async () => {
        const words = await historyWords(page);
        return {
          missing: holds.filter((word) => !words.includes(word)),
          stillThere: misses.filter((word) => words.includes(word)),
        };
      },
      {
        timeout: 60_000,
        intervals: [1_000, 2_000, 5_000, 10_000],
        message: "the history route (search backend) never held the right words",
      },
    )
    .toEqual({ missing: [], stillThere: [] });
};

/** Put words in this guest's history through the app's own route, as the box
 *  does. For cases about the history, not about how a word gets there. */
export const seedHistory = async (
  page: Page,
  options: { words: string[] },
): Promise<void> => {
  for (const word of options.words) {
    const { status, renewal } = await callHistory(page, {
      method: "POST",
      body: { term: word, products_count: 1 },
    });
    expect(
      status,
      `the history route refused to save "${word}": ${status} (the core backend checks the guest, the search backend holds the words). ${describeRenewal(renewal)}`,
    ).toBe(200);
  }
  await expectHistory(page, { holds: options.words });
};

/** The page's own next history call, once it is settled. A 401 is not an
 *  answer: the app renews its credential and sends the call again. */
export const watchHistoryCall = (
  page: Page,
  options: { method: "POST" | "DELETE" },
): Promise<number> =>
  page
    .waitForResponse(
      (response) =>
        new URL(response.url()).pathname === HISTORY_ROUTE &&
        response.request().method() === options.method &&
        response.status() !== 401,
      { timeout: 45_000 },
    )
    .then((response) => response.status());
