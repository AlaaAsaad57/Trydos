import "styles/productDetails.css";
import "styles/product-body.css";
import {
  GetGlobalProduct,
  GetProductPriceQtyDetails,
} from "serverRequests/product";
import ProductBackButton from "components/products/ProductBackButton";
import ProductPhotoSliderWrapper from "components/Server/product/ProductPhotoSliderWrapper";
import ProductExtendedSliderWrapper from "components/Server/product/ProductExtendedSliderWrapper";
import ProductNameAndBrand from "components/Server/product/ProductNameAndBrand";
import ProductPackInfoWrapper from "components/Server/product/ProductPackInfoWrapper";
import ProductDetailsTextWrapper from "components/Server/product/ProductDetailsTextWrapper";
import ProductGeneralPropertiesWrapper from "components/Server/product/ProductGeneralPropertiesWrapper";
import ProductFeaturesWrapper from "components/Server/product/ProductFeaturesWrapper";
import ProductDescriptorsWrapper from "components/Server/product/ProductDescriptorsWrapper";
import ProductColorsWrapper from "components/Server/product/ProductColorsWrapper";
import ProductExpectedDeleiveryWrapper from "components/Server/product/ProductExpectedDeleiveryWrapper";
import FreeShippingOption from "components/products/FreeShippingOption";
import FreeReturnBadge from "components/products/FreeReturnBadge";
import { getCurrency, GetStarttingSetting } from "serverRequests";
import ProductStoriesWrapper from "components/Server/product/ProductStoriesWrapper";
import ProductBuyersCommentsWrapper from "components/Server/product/ProductBuyersComment/ProductBuyersCommentsWrapper";
import ProductSizesWrapper from "components/Server/product/ProductSizesWrapper";
import ProductSizeReviews from "components/Server/product/ProductSizeReviews";
import ProductFaqSectionWrapper from "components/Server/product/ProductFAQSection/ProductFaqSectionWrapper";

import { Suspense } from "react";
import { redirect } from "next/navigation";
import NotFoundRedirect from "components/global/NotFoundRedirect";
import ProductTapSkeleton from "./ProductTapSkeleton";
import ProductNameAndBrandSkeleton from "components/skeleton/product/ProductNameAndBrandSkeleton";
import Skeleton from "react-loading-skeleton";
import ProductFooter from "./ProductFooter";
import RelatedProductsSection from "components/Server/product/RelatedProductsSection";

interface ProductPageContentProps {
  params: { lang: string; productId: string };
  searchParams: { color?: string; size?: string };
  /**
   * The meta read, already running. It says when the product does not exist.
   * When it is given, the page frame goes out at once and the check streams
   * in behind it; when it is not, the caller checked the product itself.
   */
  meta?: Promise<any>;
  /**
   * True when rendered from the `@modal/(.)products` slot, where a server
   * redirect() cannot move the browser (see NotFoundRedirect).
   */
  intercepted?: boolean;
  /** The product reads the page already started, so they run beside the meta read. */
  globalPromise?: Promise<any>;
  qtyPromise?: Promise<any>;
}

export default async function ProductPageContent(props: ProductPageContentProps) {
  if (!props.meta) return ProductBody(props);
  return (
    <Suspense fallback={<ProductTapSkeleton />}>
      <ProductGate {...props} />
    </Suspense>
  );
}

/**
 * Holds the body back until the product is known to exist. A product that does
 * not exist leaves through the client (overlay) or a streamed redirect (page),
 * and never paints an empty shell (NaN prices, blank slider).
 */
async function ProductGate({ meta, intercepted, params, ...rest }: ProductPageContentProps) {
  // The product record is checked too: the metadata is cached under its own
  // key, so it can still say "found" for a product just deleted. The catch
  // is only for this check; the body still gets the original promise.
  const [metaData, globalData]: any[] = await Promise.all([
    meta,
    rest.globalPromise?.catch(() => null),
  ]);
  if (metaData?.productNotFound || globalData?.productNotFound) {
    const [country, language] = params.lang.split("-");
    const target = `/${country}-${language}?message=product_not_found`;
    if (intercepted) return <NotFoundRedirect href={target} />;
    redirect(target);
  }
  return <ProductBody params={params} {...rest} />;
}

async function ProductBody({
  params,
  searchParams,
  globalPromise,
  qtyPromise,
}: ProductPageContentProps) {
  const Params = params;
  const SearchParams = searchParams || {};
  const [country, language] = Params.lang.split("-");
  // The page may have started these already, beside its meta read, so a tap
  // does not pay for the three in a row.
  const GlobalData =
    globalPromise ??
    GetGlobalProduct({
      slug: Params.productId,
      language,
      country,
    });
  const QtyPricesData =
    qtyPromise ??
    GetProductPriceQtyDetails({
      slug: Params.productId,
      language,
      country,
    });
  const StarttingSettingPromise = GetStarttingSetting({ language, country });
  const currency = getCurrency(country, language);
  const color = SearchParams.color;
  const Size = SearchParams?.size;
  const slug = Params.productId;
  const isRtl = language === "ar" || language === "ku";

  return (
    <>
      <div className="product-details-container w-full relative bg-[#ffffff]">
        <ProductBackButton lang={Params.lang} />
        <div
          className="product-details-slider mt-[12px] relative h-[474px] max-h-[474px]"
          key={`key-${color ?? slug}`}
        >
          <ProductPhotoSliderWrapper
            key={color}
            color={color}
            qtyPromise={QtyPricesData}
            globalPromise={GlobalData}
            language={language}
          />
        </div>

        <Suspense fallback={<></>}>
          <ProductExtendedSliderWrapper
            key={color}
            color={color}
            language={language}
            globalPromise={GlobalData}
            qtyPricePromise={QtyPricesData}
          />
        </Suspense>
        <div className="product-details-body bg-[#ffffff] flex-row relative mt-[3px] pb-[50px]">
          <div
            className={`${isRtl ? "pr-[10px]" : "pl-[10px]"
              } product-info-section bg-[#ffffff] flex-col align-start`}
          >
            <div className="flex-col px-[10px] max-w-full w-full">
              <Suspense
                fallback={<ProductNameAndBrandSkeleton isRtl={isRtl} />}
              >
                <ProductNameAndBrand
                  color={color}
                  globalPromise={GlobalData}
                  isRtl={isRtl}
                />
              </Suspense>
              <Suspense fallback={<></>}>
                <ProductPackInfoWrapper
                  qtyPricePromise={QtyPricesData}
                  language={language}
                  isRtl={isRtl}
                />
              </Suspense>
              <Suspense
                fallback={
                  <div
                    className={`${isRtl ? "dir-rtl" : ""} product-details-text`}
                  >
                    <div id="details" className="have-arabic ">
                      <Skeleton width={200} height={13} borderRadius={4} />
                    </div>
                  </div>
                }
              >
                <ProductDetailsTextWrapper
                  globalPromise={GlobalData}
                  isRtl={isRtl}
                />
              </Suspense>
              <Suspense
                fallback={
                  <div
                    className={`${isRtl ? "dir-rtl" : ""} product-details-text`}
                  >
                    <div id="details" className="have-arabic ">
                      <Skeleton width={200} height={13} borderRadius={4} />
                    </div>
                  </div>
                }
              >
                <ProductGeneralPropertiesWrapper
                  globalData={GlobalData}
                  qtyPricePromise={QtyPricesData}
                  language={language}
                />
                <ProductFeaturesWrapper
                  isRtl={isRtl}
                  globalPromise={GlobalData}
                />
              </Suspense>
            </div>
            <Suspense
              fallback={
                <div
                  className={`${isRtl ? "dir-rtl" : ""} product-details-text`}
                >
                  <div id="details" className="have-arabic ">
                    <Skeleton width={200} height={13} borderRadius={4} />
                  </div>
                </div>
              }
            >
              <ProductDescriptorsWrapper
                isRtl={isRtl}
                priceQtyPromise={QtyPricesData}
              />
            </Suspense>
            <Suspense fallback={<></>}>
              <ProductColorsWrapper
                country={country}
                slug={slug}
                activeColor={color}
                globalPromise={GlobalData}
                isRtl={isRtl}
                language={language}
              />
            </Suspense>

            <div className="flex-col w-full h-auto rounded-[15px] bg-[#FCFCFC] mt-[12px] px-[10px]">
              <Suspense fallback={<></>}>
                <ProductExpectedDeleiveryWrapper
                  StarttingSettingPromise={StarttingSettingPromise}
                  country={country}
                  language={language}
                  globalPromise={QtyPricesData}
                />
                <FreeShippingOption
                  qtyPricePromise={QtyPricesData}
                  lang={Params.lang}
                />
              </Suspense>

              <Suspense fallback={<></>}>
                <FreeReturnBadge
                  qtyPricePromise={QtyPricesData}
                  language={language}
                  isRtl={isRtl}
                />
              </Suspense>
              <Suspense fallback={<></>}>
                <ProductStoriesWrapper
                  globalPromise={GlobalData}
                  language={language}
                />
              </Suspense>
              <Suspense
                fallback={
                  <div className="w-full h-[228px] flex-row gap-[8px]">
                    {[1, 1, 1].map((s) => (
                      <Skeleton
                        key={s}
                        borderRadius={12}
                        width="85%"
                        height="100%"
                      />
                    ))}
                  </div>
                }
              >
                <ProductBuyersCommentsWrapper
                  globalPromise={GlobalData}
                  language={language}
                />
                <ProductFaqSectionWrapper
                  color={color}
                  size={Size}
                  qtyPricePromise={QtyPricesData}
                  language={language}
                />
                <ProductSizesWrapper
                  activeSize={Size}
                  language={language}
                  qtyPricePromise={QtyPricesData}
                  isRtl={isRtl}
                />
                <ProductSizeReviews
                  qtyPricePromise={QtyPricesData}
                  isRtl={isRtl}
                  language={language}
                />
              </Suspense>
            </div>

            <Suspense fallback={<></>}>
              <RelatedProductsSection
                globalPromise={GlobalData}
                language={language}
                country={country}
                currency={currency}
              />
            </Suspense>
          </div>
        </div>

        <Suspense fallback={<></>}>
          <ProductFooter
            GlobalData={GlobalData}
            StarttingSettingPromise={StarttingSettingPromise}
            Params={Params}
            QtyPricesData={QtyPricesData}
            Size={Size}
            language={language}
            currency={currency}
            isRtl={isRtl}
            color={color}
          />
        </Suspense>
      </div>
    </>
  );
}
