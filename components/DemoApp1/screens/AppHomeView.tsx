import { Suspense } from "react";
import { lang as langParam } from "next/root-params";
import { connection } from "next/server";
import Home from "components/Home";
import { getCachedCurrency } from "serverRequests/cached/currency";
import {
  getCachedBoutiques,
  getCachedCategories,
  getCachedFeatured,
  getCachedFlashDeals,
} from "serverRequests/cached/home";
import { LogServerError } from "utils/serverErrorReporter";
import { Skeleton } from "components/Server/Skeleton";
import { translateFunction } from "utils/server";
import { earlyStoriesScript } from "utils/earlyStories";
import { buildProxyGetUrl } from "utils/proxyGetUrl";
import type { DemoDictionary, DemoKey } from "../../DemoApp/demoKeys";
import {
  HOME_FIRST_READ,
  HOME_STORIES_PATH,
  splitHomeStores,
  toHomeChips,
  toHomeStores,
  toStoreOffers,
} from "../homeData";
import { toStoreCard, type ListingCurrency } from "../listingData";
import { HomeProductRow, RecommendedRow, StoreOffers } from "./HomeRows";
import AppHome from "./AppHome";

/** The design keys the new home shows (header and body). */
const HOME_KEYS: DemoKey[] = [
  "Search",
  "Trydos Stories",
  "Watch. Shop. Share. See it. Tag It !",
  "Brand Stores",
  "all {name} collection now !",
  "Turkish brands",
  "Stores",
  "Shop {brand} collection now !",
  // The rows under the stores (HomeRows).
  "Flash Deals",
  "Featured Products",
  "Recommended Products",
  "Store Collections",
  "See all",
  "Colors",
  "Photo",
  "{n} of {m}",
  "Close",
  "Flash Deal",
  "{n}d",
  // The luck label of a card (ListingParts).
  "<b>Luck!</b> Add to bag within <m>{seconds}</m> seconds",
  "{count} item {size} in your bag",
  "Add to cart",
  "Found by meaning",
];

/** One row's place while its products are on the way. */
function RowsSkeleton() {
  return (
    <div aria-busy="true" className="flex shrink-0 overflow-hidden" style={{ marginTop: 78, gap: 2, paddingInline: 14 }}>
      {[0, 1, 2].map((i) => (
        <span key={i} className="block shrink-0">
          <Skeleton width={214} height={397} borderRadius={0} />
        </span>
      ))}
    </div>
  );
}

/**
 * An empty part that waits for the request. The home's metadata
 * (GetHomeMetaData) reads Redis at request time. Next allows that only on a
 * page with some request-time content; the old home had one (the recommended
 * row reads a cookie), the new one has none, and Next then stops with
 * "uncached data in generateMetadata()". This part, in its own Suspense, keeps
 * the page as it was: the content prerenders, the metadata is built per
 * request. See node_modules/next/dist/docs/01-app/03-api-reference/
 * 04-functions/generate-metadata.md (the DynamicMarker example).
 */
async function RequestTime() {
  await connection();
  return null;
}

/**
 * The rows that show prices. A card reads the clock (does the deal still
 * run?), so they are made for each request, in their own Suspense: the page
 * above them stays one shared copy and never waits for them. The products
 * come from the shared cache. A row that fails is left out.
 */
async function ProductRows({
  lang,
  slug,
  dictionary,
}: {
  lang: string;
  slug: string | null;
  dictionary: DemoDictionary;
}) {
  await connection();
  const [country, language] = lang.split("-");
  const left = (row: string) => (error: unknown) => {
    LogServerError({ error, scenario: `Error In AppHomeView: the ${row} was left out` });
    return null;
  };
  const [flash, featured, currencyData] = await Promise.all([
    getCachedFlashDeals(country, language, slug).catch(left("flash deals row")),
    getCachedFeatured(country, language, slug).catch(left("featured row")),
    getCachedCurrency(country, language).catch(left("currency of the rows")),
  ]);
  // No currency, no prices: a card must not show a price in the wrong money.
  if (!currencyData) return null;
  const currency: ListingCurrency = {
    exchange_rate: currencyData.exchange_rate,
    decimal_digits: currencyData.decimal_digits,
    symbol: currencyData.symbol,
  };
  const now = new Date();
  const cards = (products: typeof flash) =>
    (products ?? []).map((product) => toStoreCard(product, lang, currency, now));
  const words = { lang, dictionary };
  return (
    <>
      {(flash?.length ?? 0) > 0 && <HomeProductRow kind="flash" cards={cards(flash)} {...words} />}
      {(featured?.length ?? 0) > 0 && <HomeProductRow kind="featured" cards={cards(featured)} {...words} />}
      {slug === null && <RecommendedRow currency={currency} {...words} />}
    </>
  );
}

/**
 * The new home, on the server: `/[lang]` (slug null) and
 * `/[lang]/categories/<slug>` (Stage 7, S7-1, S7-4).
 *
 * Both reads are cached (`cacheLife("homepage")` and their tags), so nothing
 * here reads a cookie, a header or the clock, and the page stays a shared
 * cache entry. The stories are read in the browser (useHomeStories).
 *
 * The cards are real links to the boutique pages in the server's HTML, for
 * search engines (D-42). Under the design's blocks come the stores' photos,
 * flash deals, featured and recommended (HomeRows; the file has none).
 */
export default async function AppHomeView({ slug }: { slug: string | null }) {
  const lang = await langParam();
  const [country, language] = lang.split("-");

  const [categories, boutiques] = await Promise.all([
    getCachedCategories(country, language),
    getCachedBoutiques(country, language, slug, HOME_FIRST_READ),
  ]);
  const { brands, stores } = splitHomeStores(
    toHomeStores(boutiques.boutiques, lang),
  );

  // English does not use the dictionary: the screen writes the keys in
  // Apple's title style itself (D-4).
  const dictionary: DemoDictionary =
    language === "en"
      ? {}
      : Object.fromEntries(
          HOME_KEYS.map((key) => [key, translateFunction(key, language)]),
        );

  const offers = toStoreOffers(boutiques.boutiques, lang);
  const chips = toHomeChips(categories, lang, slug);
  // The page's one h1 (D-42, owner's answer 2026-11-04: a hidden h1). The
  // design draws no title, so screen readers and search engines read it, and
  // nobody sees it. On a category page it is the category's name.
  const heading =
    chips.find((c) => c.picked)?.name ?? translateFunction("Trydos", language);

  return (
    <>
      <h1 className="sr-only">{heading}</h1>
      {/* Starts the first story photos before the app is here. The address has
          no shopper in it, so the page stays one shared cache entry. */}
      <script
        id="early-stories"
        dangerouslySetInnerHTML={{
          __html: earlyStoriesScript(
            buildProxyGetUrl({
              server: "stories",
              url: HOME_STORIES_PATH,
              country,
              language,
            }),
          ),
        }}
      />
      <AppHome
        lang={lang}
        category={slug}
        chips={chips}
        brands={brands}
        stores={stores}
        storesOffset={boutiques.offset}
        rows={
          <>
            {offers.length > 0 && <StoreOffers offers={offers} lang={lang} dictionary={dictionary} />}
            <Suspense fallback={<RowsSkeleton />}>
              <ProductRows lang={lang} slug={slug} dictionary={dictionary} />
            </Suspense>
          </>
        }
        words={{
          dictionary,
          addStory: translateFunction("Add Story", language),
        }}
      />
      {/* The `?message=` toasts (a dead product or boutique sends the shopper
          home with one) and the name prompt. It reads useSearchParams, so it
          has its own Suspense: an unwrapped read would make the whole route
          dynamic. */}
      <Suspense fallback={null} key={`Home ${lang}`}>
        <Home />
      </Suspense>
      <Suspense fallback={null}>
        <RequestTime />
      </Suspense>
    </>
  );
}
