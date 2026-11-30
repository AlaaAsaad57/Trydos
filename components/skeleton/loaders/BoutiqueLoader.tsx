import { useParams } from "next/navigation";

import ListingSkeleton from "../listing";
import BoutiqueSlidersSkeleton from "./BoutiqueSlidersSkeleton";
import FilterListingBackButton from "components/Listing/FilterListingBackButton";
import ListingHeaderCollapse from "components/Listing/ListingHeaderCollapse";

/**
 * The loader shown after a tap on a boutique, until the store page arrives.
 *
 * It is built from the store page's own parts (FiltersPageContent): the same
 * frame (ListingHeaderCollapse), the same bar with the same back arrow, the
 * same header, and the same row skeletons the page shows while it streams. The
 * page replaces this loader in one frame, so every part must already be where
 * the page will draw it. Otherwise the shopper sees the page jump.
 */
function BoutiqueLoader({ boutique }) {
  const { lang } = useParams<{ lang: string }>();
  const language = lang?.split("-")[1];
  const isRtl = language === "ar" || language === "ku";

  return (
    <ListingHeaderCollapse
      isRtl={isRtl}
      filterBar={
        <div
          data-pw="filter_listing_bar"
          // The page's bar is `position: sticky`. Here it stays in the flow:
          // a sticky bar in a loader can float over the rows under it.
          style={{ position: "relative", top: "auto", zIndex: 1 }}
          className={`filter-listing-bar ${
            isRtl ? "flex-row-reverse flex" : "flex-row flex"
          } align-center left-0 right-0 mx-auto w-full h-[50px] pl-[15px] max-w-[1365px] pr-[20px] justify-between bg-white`}
        >
          <div
            className={`align-center ${
              isRtl ? "flex-row-reverse flex" : "flex-row flex"
            } items-center gap-[8px]`}
          >
            <FilterListingBackButton lang={lang} isRtl={isRtl} />
          </div>
          {/* Nothing on the right, as on the page while it loads: its search,
              sort, filter and share icons wait for the products. The page can
              be shown before them (NavigationLoaderSafetyNet), so placeholders
              here would vanish at the swap and the icons come later. */}
        </div>
      }
      banner={
        boutique?.name ? <BoutiqueSlidersSkeleton boutique={boutique} /> : null
      }
      categoryFilters={<ListingSkeleton justFilters />}
      productList={<ListingSkeleton forProducts={true} />}
    />
  );
}

export default BoutiqueLoader;
