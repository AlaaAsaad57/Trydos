"use client";

import { useEffect, useState } from "react";
import {
  showErrorNotification,
  showSuccessNotification,
} from "@/store/notifications/reducer";
import auth from "services/auth";
import { wishlistService } from "services/wishlist";
import { getCookie } from "utils/cookies/cookie-manager";
import {
  addToCompare,
  COMPARE_CHANGED_EVENT,
  LogError,
  removeFromCompare,
  translateFunction,
} from "utils/functions";
import { GA_EVENT_NAMES } from "utils/GAEvents";
import { GAevent } from "utils/gtag";

/**
 * A product's place in the shopper's checklist (wishlist) and in compare. The
 * old "More" panel and the new product page's more sheet both use it.
 */
export function useProductMarks(product: any, lang: string) {
  const translate = (key: string) => translateFunction(key, lang.split("-")[1]);
  const [inCompare, setInCompare] = useState(
    getCookie<string>("f_p") === product?.slug ||
      getCookie<string>("s_p") === product?.slug,
  );
  const [inWishlist, setInWishlist] = useState(false);
  const [wishlistLoading, setWishlistLoading] = useState(false);

  useEffect(() => {
    const checkWishlistStatus = async () => {
      if (!product?.id) return;
      try {
        setInWishlist(await wishlistService.isInWishlist(String(product.id)));
      } catch (error) {
        LogError({ scenario: "useProductMarks: reading the wishlist state failed", error });
      }
    };
    void checkWishlistStatus();
  }, [product?.id]);

  const toggleWishlist = async () => {
    if (wishlistLoading || !product?.id) return;
    setWishlistLoading(true);
    try {
      const productId = String(product.id);
      if (await wishlistService.isInWishlist(productId)) {
        await wishlistService.removeFromWishlist(productId);
        setInWishlist(false);
        showSuccessNotification(translate("Removed from checklist"));
      } else {
        await wishlistService.addToWishlist(Number(productId));
        setInWishlist(true);
        showSuccessNotification(translate("Added to checklist"));
        // Only the "add" is a favourite event — firing on remove inflated the metric.
        GAevent({
          action: GA_EVENT_NAMES.ADD_TO_FAV,
          params: {
            user_id_custom: auth.UserID(),
            item_id: product?.id,
            item_name: product?.name,
            brand: product?.brand?.name,
            brand_id: product?.brand?.id,
            category: product?.category?.name,
            category_id: product?.category?.id,
            price: product?.price,
          },
        });
      }
    } catch (error) {
      showErrorNotification(translate("Failed to update checklist"));
    } finally {
      setWishlistLoading(false);
    }
  };

  useEffect(() => {
    const checkCompareStatus = () => {
      setInCompare(
        getCookie<string>("f_p") === product?.slug ||
          getCookie<string>("s_p") === product?.slug,
      );
    };
    checkCompareStatus();
    // Cookies don't emit change events, so sync on the compare-changed event
    // (fired by add/removeFromCompare) and on window focus — no timer polling.
    window.addEventListener(COMPARE_CHANGED_EVENT, checkCompareStatus);
    window.addEventListener("focus", checkCompareStatus);
    return () => {
      window.removeEventListener(COMPARE_CHANGED_EVENT, checkCompareStatus);
      window.removeEventListener("focus", checkCompareStatus);
    };
  }, [product?.slug]);

  const toggleCompare = () => {
    if (inCompare) {
      removeFromCompare(product?.slug);
      setInCompare(false);
      showSuccessNotification(translate("Removed From Compare"));
      return;
    }
    const f_p = getCookie<string>("f_p");
    const s_p = getCookie<string>("s_p");
    // Both slots are taken by other products → addToCompare replaces the first
    // one. Tell the shopper instead of overwriting silently.
    const willReplaceFirst =
      !!f_p && !!s_p && f_p !== product?.slug && s_p !== product?.slug;
    setInCompare(true);
    addToCompare(product?.slug);
    showSuccessNotification(
      translate(
        willReplaceFirst
          ? "Compare was full — replaced the first product. Click To Go To Compare Page"
          : "Added To Compare! Click To Go To Compare Page",
      ),
      5000,
      `/${lang}/compare`,
    );
  };

  return { inWishlist, wishlistLoading, toggleWishlist, inCompare, toggleCompare };
}
