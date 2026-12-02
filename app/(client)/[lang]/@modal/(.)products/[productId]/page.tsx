import { lang as langParam } from "next/root-params";
import ProductPageContent from "components/Product/ProductPageContent";
import {
  GetGlobalProduct,
  GetProductMeta,
  GetProductPriceQtyDetails,
} from "serverRequests/product";


// TODO: Cache Components adoption. Refactor this route so this opt-out can be removed.
// See: https://nextjs.org/docs/app/guides/migrating-to-cache-components
export const instant = false;


export default async function InterceptedProductPage({ params, searchParams }) {
  const [Params, SearchParams] = await Promise.all([params, searchParams]);
  const lang = await langParam();
  const [country, language] = lang.split("-");

  // Nothing is awaited here. A tap used to wait for the meta read before any
  // of this page existed, and only then start the product reads: three server
  // round trips in a row before the URL could change. Now the three start
  // together, the frame goes out at once, and the content checks the meta
  // read before drawing, so a missing product still never paints the empty
  // shell (NaN prices, blank slider). The full-page route does the same check
  // and redirects on the server; this slot cannot — see NotFoundRedirect — so
  // the content hands the redirect to the client.
  const meta = GetProductMeta({
    country,
    language,
    slug: Params.productId,
    searchParams: SearchParams || {},
  });
  const globalPromise = GetGlobalProduct({
    slug: Params.productId,
    language,
    country,
  });
  const qtyPromise = GetProductPriceQtyDetails({
    slug: Params.productId,
    language,
    country,
  });

  return (
    // @ts-ignore
    <ProductPageContent
      params={Params}
      searchParams={SearchParams || {}}
      meta={meta}
      globalPromise={globalPromise}
      qtyPromise={qtyPromise}
      intercepted
    />
  );
}
