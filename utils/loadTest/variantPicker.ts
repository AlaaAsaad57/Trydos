import { resolveShowedPrice, toShowedPrice } from "utils/cart/pricing";
import type { SelectedProductSummary, VariantKind } from "./types";

/**
 * Extract a clean product slug from either a raw slug or a full Trydos product URL.
 * e.g. "https://example.com/sy-en/products/my-shoe-123?color=red" -> "my-shoe-123"
 */
export function extractProductSlug(input: string): string {
  const trimmed = (input || "").trim();
  if (!trimmed) return "";

  try {
    if (trimmed.startsWith("http://") || trimmed.startsWith("https://")) {
      const u = new URL(trimmed);
      const parts = u.pathname.split("/").filter(Boolean);
      const prodIdx = parts.indexOf("products");
      if (prodIdx >= 0 && parts[prodIdx + 1]) {
        return decodeURIComponent(parts[prodIdx + 1]);
      }
      return decodeURIComponent(parts[parts.length - 1] || "");
    }
  } catch {
    // Fall through to path parsing
  }

  const withoutQuery = trimmed.split("?")[0].split("#")[0];
  const segments = withoutQuery.split("/").filter(Boolean);
  const prodIdx = segments.indexOf("products");
  if (prodIdx >= 0 && segments[prodIdx + 1]) {
    return decodeURIComponent(segments[prodIdx + 1]);
  }
  return decodeURIComponent(segments[segments.length - 1] || trimmed);
}

function extractImageFilename(img: any): string | null {
  if (!img) return null;
  const raw =
    typeof img === "string"
      ? img
      : img.file_path || img.path || img.url || img.image || null;
  if (!raw || typeof raw !== "string") return null;
  const clean = raw.split("?")[0];
  const parts = clean.split("/").filter(Boolean);
  return parts[parts.length - 1] || null;
}

function parseQty(val: unknown): number | null {
  if (val === null || val === undefined || val === "") return null;
  const n = Number(val);
  return Number.isFinite(n) ? n : null;
}

export interface ResolvedAddToCartSelection {
  summary: SelectedProductSummary;
  payload: {
    product_id: number | string;
    id: number | string;
    image?: string;
    quantity: number;
    product_variation_id: number | string | null;
    is_luck: boolean;
    showed_price?: number;
  };
  hasStock: boolean;
  isActive: boolean;
  isCountryRestricted: boolean;
  totalVariations: number;
  inStockVariations: number;
}

/**
 * Resolves an active Trydos product across ALL 4 variant shapes:
 *   1. Color + Size
 *   2. Color only
 *   3. Size only
 *   4. Simple (no color, no size -> product_variation_id: null)
 *
 * Mirrors components/Cart/AddToCart/AddToCartComponent.tsx + Button.tsx + services/cart.ts.
 */
export function pickVariantForAddToCart(
  productData: any,
  fallbackSlug = "",
): ResolvedAddToCartSelection | null {
  const productId = productData?.id ?? productData?.product_id;
  if (!productId) return null;

  const slug = productData?.slug || fallbackSlug || String(productId);
  const name = productData?.name || productData?.title || slug;
  const packedAfterOrdering = Number(productData?.packed_after_ordering) === 1;
  const isActive = productData?.is_active !== false;
  const isCountryRestricted = Boolean(productData?.is_country_restricted);

  const variations: any[] = Array.isArray(productData?.variation)
    ? productData.variation
    : Array.isArray(productData?.variations)
      ? productData.variations
      : [];

  const syncColorImages: any[] = Array.isArray(productData?.sync_color_images)
    ? productData.sync_color_images
    : [];

  const choiceSizes: any[] = Array.isArray(
    productData?.choice_options?.[0]?.options,
  )
    ? productData.choice_options[0].options
    : [];

  const directSizes: any[] = Array.isArray(productData?.sizes)
    ? productData.sizes
    : [];

  const variationColors = variations
    .map(
      (v) =>
        v?.color?.name ||
        v?.color_name ||
        (typeof v?.color === "string" ? v.color : null),
    )
    .filter(Boolean);

  const variationSizes = variations
    .map((v) => v?.size || v?.choice_1)
    .filter((s) => s !== null && s !== undefined && String(s).trim() !== "");

  const hasColors = syncColorImages.length > 0 || variationColors.length > 0;
  const hasSizes =
    choiceSizes.length > 0 ||
    directSizes.length > 0 ||
    variationSizes.length > 0;

  let variantKind: VariantKind = "simple";
  if (hasColors && hasSizes) variantKind = "color_and_size";
  else if (hasColors) variantKind = "color_only";
  else if (hasSizes) variantKind = "size_only";
  else variantKind = "simple";

  // Helper to check whether a variation has stock
  const variantQty = (v: any): number | null =>
    parseQty(v?.qty ?? v?.quantity ?? v?.available_quantity ?? v?.current_stock);

  const isVariantInStock = (v: any): boolean => {
    if (packedAfterOrdering) return true;
    const q = variantQty(v);
    return q !== null ? q > 0 : true;
  };

  let selectedVariant: any = null;
  let inStockVariations = 0;

  if (variations.length > 0) {
    const inStockList = variations.filter(isVariantInStock);
    inStockVariations = inStockList.length;
    // Prefer an in-stock variation; if all are 0 (e.g. testing 0-stock refusal), still pick the first one
    selectedVariant = inStockList[0] ?? variations[0];
  }

  // Real Trydos ProductData (AddToCartComponent.tsx + serverRequests/products.ts)
  // uses `available_quantity` as the live stock field for simple products.
  const productStock = parseQty(
    productData?.available_quantity ??
      productData?.current_stock ??
      productData?.qty ??
      productData?.quantity,
  );

  const stockBeforeAdd = selectedVariant
    ? variantQty(selectedVariant)
    : productStock;

  // Match AddToCartComponent.tsx:591 — inactive or country-restricted products
  // show NotifyButton and cannot be added to cart.
  const hasStock =
    !isActive || isCountryRestricted
      ? false
      : packedAfterOrdering
        ? true
        : selectedVariant
          ? isVariantInStock(selectedVariant)
          : productStock !== null
            ? productStock > 0
            : true;

  const variationId = selectedVariant
    ? (selectedVariant.product_variation_id ??
        selectedVariant.id ??
        selectedVariant.variation_id ??
        null)
    : null;

  const colorName: string | null =
    selectedVariant?.color?.name ??
    selectedVariant?.color_name ??
    (typeof selectedVariant?.color === "string"
      ? selectedVariant.color
      : null) ??
    syncColorImages[0]?.color_name ??
    syncColorImages[0]?.color_option ??
    null;

  const sizeName: string | null =
    selectedVariant?.size != null && String(selectedVariant.size).trim() !== ""
      ? String(selectedVariant.size)
      : null;

  // Match color image if available, otherwise fallback to primary product image
  const matchedColorObj = colorName
    ? syncColorImages.find(
        (c) =>
          (c?.color_name || "").toLowerCase() === colorName.toLowerCase() ||
          (c?.color_option || "").toLowerCase() === colorName.toLowerCase(),
      )
    : syncColorImages[0];

  const rawImage =
    matchedColorObj?.images?.[0] ??
    syncColorImages[0]?.images?.[0] ??
    productData?.images?.[0] ??
    productData?.image ??
    productData?.thumbnail ??
    null;
  const image = extractImageFilename(rawImage);

  // Never claim is_luck in load test unless explicitly safe; use standard offer/normal price
  const isLuck = false;
  const rawPrice = resolveShowedPrice({
    product: productData,
    selectedVariant,
    isLuck,
  });
  const showedPrice = toShowedPrice(rawPrice);

  const payload: ResolvedAddToCartSelection["payload"] = {
    product_id: productId,
    id: productId,
    ...(image ? { image } : {}),
    quantity: 1,
    product_variation_id: variationId,
    is_luck: isLuck,
    ...(showedPrice !== null ? { showed_price: showedPrice } : {}),
  };

  return {
    summary: {
      id: productId,
      slug,
      name,
      variantKind,
      colorName,
      sizeName,
      variationId,
      stockBeforeAdd,
      packedAfterOrdering,
      price: showedPrice,
      isLuck,
      image,
    },
    payload,
    hasStock,
    isActive,
    isCountryRestricted,
    totalVariations: variations.length,
    inStockVariations,
  };
}
