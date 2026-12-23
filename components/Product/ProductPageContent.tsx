import "styles/productDetails.css";
import "styles/product-body.css";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import NotFoundRedirect from "components/global/NotFoundRedirect";
import {
  GetGlobalProduct,
  GetProductGeneralData,
  GetProductPriceQtyDetails,
  GetProductStoriesData,
  GetSocialInfoForProduct,
} from "serverRequests/product";
import { getCurrency, GetStarttingSetting } from "serverRequests";
import { GetRelatedProducts } from "serverRequests/listing";
import { toStoreCard } from "components/DemoApp1/listingData";
import ProductStructuredData from "serverRequests/meta/StructuredData/ProductStructuredData";
import { getColorImageGroups } from "components/Server/product/colorImageGroups";
import AppProduct from "components/DemoApp1/screens/AppProduct";
import { PRODUCT_DICTIONARY_KEYS } from "components/DemoApp/demoKeys";
import type { DemoDictionary } from "components/DemoApp/demoKeys";
import { COOKIE_NAMES } from "utils/cookies/cookie-manager";
import { getCookieServer } from "utils/cookies/server-cookie-manager";
import {
  GetFQACommentsForProduct,
  GetRatingCommentsForProduct,
} from "utils/pagesDataRequests/ProductPageData";
import {
  countryNameFromIso,
  formatTime,
  GetImageUrl,
  madeInText,
  ShowDayStr,
  translateFunction,
} from "utils/server";
import { LogServerError } from "utils/serverErrorReporter";
import { VALID_ISO } from "utils/tinyUtils";
import ProductPageSkeleton from "./ProductPageSkeleton";
import { toInfoRows, toProductView } from "./productView";

interface ProductPageContentProps {
  params: { lang: string; productId: string };
  searchParams: { color?: string; size?: string };
  /** The meta read, already running. It says when the product does not exist. */
  meta?: Promise<any>;
  /**
   * True in the `@modal` slot, where a server redirect() cannot move the browser
   * (see NotFoundRedirect).
   */
  intercepted?: boolean;
}

/**
 * An optional block. A search error here must not reach the page's error
 * boundary and take the whole product with it: the block is left out.
 */
async function optional<T>(
  read: Promise<T>,
  id: unknown,
  block: string,
): Promise<T | null> {
  try {
    return await read;
  } catch (error) {
    LogServerError({
      id,
      error,
      scenario: `Error In ProductPageContent: the ${block} block was left out`,
    });
    return null;
  }
}

/**
 * Every product's page and its `@modal` copy (Stage 7c): it reads the product
 * and the design draws it (`AppProduct`, XD `Home Page – 49`).
 *
 * The product's stories and the products like it are slow reads under the
 * page: they start here and stream in (`StoriesRow`, `RelatedRow`), so the
 * product never waits for them.
 *
 * The parts with no place in the design are not read and not drawn. Their code
 * stays (A-33): try-on, and the old footer with the price and "add to cart"
 * (S7c-1).
 */
export default function ProductPageContent({
  params,
  searchParams,
  meta,
  intercepted = false,
}: ProductPageContentProps) {
  return (
    <Suspense fallback={<ProductPageSkeleton back={!intercepted} />}>
      <ProductBody
        params={params}
        searchParams={searchParams || {}}
        meta={meta}
        intercepted={intercepted}
      />
    </Suspense>
  );
}

/**
 * The buy bar's product (Stage 7d): the fields of the old add sheet's
 * `ProductData` the bar reads, from the search record and the prices and
 * stock (`qtyPriceDetails`). Only these go to the browser.
 */
function buyProduct(global: any, qty: any) {
  const pick = (key: string) => qty?.[key] ?? global?.[key] ?? null;
  return {
    id: global?.id ?? qty?.id,
    slug: global?.slug,
    name: global?.name,
    brand: global?.brand,
    categories: global?.categories,
    category: global?.categories?.[0],
    images: global?.images,
    sync_color_images: global?.sync_color_images,
    colors: pick("colors"),
    choice_options: pick("choice_options"),
    sizes: pick("sizes"),
    variation: qty?.variations ?? qty?.variation ?? [],
    price: pick("price"),
    offer_price: pick("offer_price"),
    max_allowed_qty: pick("max_allowed_qty"),
    flash_deal_max_allowed_quantity: pick("flash_deal_max_allowed_quantity"),
    flash_deal_end_date: pick("flash_deal_end_date"),
    flash_deal_details: pick("flash_deal_details"),
    packed_after_ordering: pick("packed_after_ordering"),
    available_quantity: pick("available_quantity"),
    is_active: pick("is_active"),
    is_country_restricted: pick("is_country_restricted"),
    is_product_notify_for_user: false,
    is_luck: pick("is_luck"),
    luck_price: pick("luck_price"),
  };
}

async function ProductBody({
  params,
  searchParams,
  meta,
  intercepted,
}: ProductPageContentProps) {
  // The delivery date below reads the clock: this part renders per request.
  await connection();
  const [country, language] = params.lang.split("-");
  const slug = params.productId;
  const { color, size } = searchParams;

  const [metaData, global, qty, setting, currency, user] = await Promise.all([
    meta,
    GetGlobalProduct({ slug, language, country }) as Promise<any>,
    GetProductPriceQtyDetails({ slug, language, country }) as Promise<any>,
    GetStarttingSetting({ language, country }) as Promise<any>,
    getCurrency(country, language),
    getCookieServer<{ id: string }>(COOKIE_NAMES.USER_DATA),
  ]);

  // Only a definitive 404 leaves. A transient failure returns undefined and must
  // still render the product. The product record is checked too: the metadata is
  // cached under its own key, so it can still say "found" for a product just
  // deleted.
  if (metaData?.productNotFound || global?.productNotFound) {
    const target = `/${country}-${language}?message=product_not_found`;
    if (intercepted) return <NotFoundRedirect href={target} />;
    redirect(target);
  }
  const id = global?.id;

  const [social, general, reviews, questions] = await Promise.all([
    GetSocialInfoForProduct({ productId: id, userId: user?.id }) as Promise<any>,
    GetProductGeneralData({ id }) as Promise<any>,
    optional(
      GetRatingCommentsForProduct({
        product_id: id,
        user_id: user?.id,
        language,
        pageSize: 5,
      }),
      id,
      "reviews",
    ),
    optional(
      GetFQACommentsForProduct({
        product_id: id,
        user_id: user?.id,
        language,
        pageSize: 5,
      }),
      id,
      "questions",
    ),
  ]);

  // Not awaited: each row waits for its own in the browser.
  const related = optional(
    GetRelatedProducts({
      language,
      country,
      productId: id,
      offset: [],
      currency: currency as any,
    }).then((answer) => ({
      cards: (answer?.products ?? []).map((product) =>
        toStoreCard(product, params.lang, currency as any, new Date()),
      ),
      offset: answer?.offset,
      pitId: answer?.pit_id ?? null,
    })),
    id,
    "related products",
  );
  const stories = optional(
    GetProductStoriesData({ page: 1, productId: id }) as Promise<any>,
    id,
    "stories",
  );

  // The old banner's rule: the product's days plus the country's shipping days.
  const shippingDays = Number(global?.shipping_days) || 0;
  const days = Number(setting?.shipping_duration_days || 0) + shippingDays;
  const arrives = new Date(Date.now() + days * 24 * 60 * 60 * 1000);
  const originIso = global?.origin_country_iso?.toUpperCase();
  const dictionary: DemoDictionary = Object.fromEntries(
    PRODUCT_DICTIONARY_KEYS.map((key) => [
      key,
      translateFunction(key, language),
    ]),
  );
  const price = qty?.offer_price ?? qty?.price;

  return (
    <>
      <ProductStructuredData
        color={color}
        currency={currency}
        local={params.lang}
        product={{ ...global, ...qty }}
        rating={general?.final_rating}
        reviewCount={general?.total_buyers}
        size={size}
      />
      <AppProduct
        key={id}
        lang={params.lang}
        view={toProductView({
          global,
          qty,
          general,
          reviews: reviews?.buyers_comments ?? [],
          questions: questions?.fqa_comments ?? [],
          language,
        })}
        reviewsOffset={reviews?.searchAfter}
        questionsOffset={questions?.searchAfter}
        info={toInfoRows(qty)}
        origin={
          originIso && VALID_ISO.includes(originIso)
            ? { iso: originIso, text: madeInText(originIso, language) }
            : null
        }
        days={{
          day: ShowDayStr(arrives.getDay(), language),
          date: formatTime(arrives.toISOString(), language),
          days,
          country: countryNameFromIso(country, language),
        }}
        dictionary={dictionary}
        videos={global?.videos ?? []}
        analytics={{
          item_id: id,
          item_name: global?.name,
          brand: global?.brand?.name,
          brand_id: global?.brand?.id,
          category: global?.categories?.[0]?.name,
          category_id: global?.categories?.[0]?.id,
          price,
          interaction_type: "view",
          likes_count: social?.total_likes,
          boutique_id: global?.boutique_id,
        }}
        light={{
          id,
          image: GetImageUrl(
            global?.sync_color_images?.[0]?.images?.[0] ?? global?.images?.[0],
          ),
          slug: global?.slug,
          name: global?.name,
          brand: global?.brand,
          category: global?.categories?.[0],
          price: qty?.price,
          offer_price: qty?.offer_price,
          // The old footer's share button writes these in its chat message.
          details: global?.details,
          boutique_id: global?.boutique_id,
        }}
        imagesByColor={getColorImageGroups(global)}
        social={{
          likes: social?.total_likes || 0,
          liked: Boolean(social?.is_liked),
          // The buy bar's comment mark counts the reviews and the questions, as the old footer did.
          reviews: (Number(reviews?.total) || 0) + (Number(questions?.total) || 0),
          shares: Number(social?.total_shares) || 0,
        }}
        buy={buyProduct(global, qty)}
        related={related}
        stories={stories}
        currency={currency as any}
        cardFilters={{
          reviews: reviews?.filters_key ?? [],
          questions: questions?.filters_key ?? [],
        }}
        serverColor={color}
        serverSize={size}
        ownerId={qty?.owner_id}
        ownerType={qty?.owner_type}
      />
    </>
  );
}
