import { NextRequest, NextResponse } from "next/server";
import { getProductsAndFiltersFromElastic } from "services/elastic/elasticSearch";
import { getProductDataForAddToCart } from "serverRequests/products";
import {
  extractProductSlug,
  pickVariantForAddToCart,
} from "utils/loadTest/variantPicker";

interface CachedProductList {
  expiresAt: number;
  products: Array<{
    id: number | string;
    slug: string;
    name: string;
    price: number | null;
    hasColors: boolean;
    hasSizes: boolean;
  }>;
}

// Short 30s in-memory cache for auto-mode catalog listing so 30 simultaneous
// employees don't hammer Elasticsearch with 30 identical list queries at the
// exact same millisecond. Specific-product `?slug=` inspection is NEVER cached.
const AUTO_LIST_CACHE_TTL_MS = 30_000;
const autoListCache = new Map<string, CachedProductList>();

export async function GET(request: NextRequest) {
  const searchParams = request.nextUrl.searchParams;
  const country = (searchParams.get("country") || "sy").trim().toLowerCase();
  const language = (searchParams.get("language") || "en").trim().toLowerCase();
  const rawSlug = searchParams.get("slug");

  try {
    // 1) Inspect a specific product slug (always live, never cached)
    if (rawSlug) {
      const slug = extractProductSlug(rawSlug);
      if (!slug) {
        return NextResponse.json(
          { ok: false, error: "الرابط أو الـ Slug غير صالح" },
          { status: 400, headers: { "Cache-Control": "no-store" } },
        );
      }

      const productData = await getProductDataForAddToCart({
        language,
        country,
        slug,
      });

      const resolved = pickVariantForAddToCart(productData, slug);
      if (!resolved) {
        return NextResponse.json(
          {
            ok: false,
            error: `لم يتم العثور على منتج فعّال للـ Slug: ${slug}`,
          },
          { status: 404, headers: { "Cache-Control": "no-store" } },
        );
      }

      return NextResponse.json(
        {
          ok: true,
          product: resolved.summary,
          hasStock: resolved.hasStock,
          isActive: resolved.isActive,
          isCountryRestricted: resolved.isCountryRestricted,
          totalVariations: resolved.totalVariations,
          inStockVariations: resolved.inStockVariations,
          payloadPreview: resolved.payload,
        },
        { status: 200, headers: { "Cache-Control": "no-store" } },
      );
    }

    // 2) List active products from Elasticsearch catalog (cached 30s per locale)
    const cacheKey = `${country}:${language}`;
    const cached = autoListCache.get(cacheKey);
    if (cached && Date.now() < cached.expiresAt && cached.products.length > 0) {
      return NextResponse.json(
        {
          ok: true,
          count: cached.products.length,
          products: cached.products,
          cached: true,
        },
        { status: 200, headers: { "Cache-Control": "no-store" } },
      );
    }

    const result = await getProductsAndFiltersFromElastic({
      limit: 40,
      search_after: [],
      filters: { featured: true },
      filters_offset: 1,
      country,
      language_code: language,
      fullSource: true,
    });

    let rawProducts: any[] = result?.products || [];
    if (rawProducts.length < 10) {
      const fallback = await getProductsAndFiltersFromElastic({
        limit: 40,
        search_after: [],
        filters: {},
        filters_offset: 1,
        country,
        language_code: language,
        fullSource: true,
      });
      rawProducts = fallback?.products || rawProducts;
    }

    const products = rawProducts
      .filter(
        (p) =>
          p &&
          (p.slug || p.id) &&
          p.is_active !== false &&
          !p.is_country_restricted,
      )
      .map((p) => ({
        id: p.id ?? p.product_id,
        slug: p.slug,
        name: p.name || p.title || p.slug,
        price: p.offer_price ?? p.price ?? null,
        hasColors:
          Array.isArray(p.sync_color_images) && p.sync_color_images.length > 0,
        hasSizes:
          (Array.isArray(p.sizes) && p.sizes.length > 0) ||
          (Array.isArray(p.choice_options?.[0]?.options) &&
            p.choice_options[0].options.length > 0),
      }));

    if (products.length > 0) {
      autoListCache.set(cacheKey, {
        expiresAt: Date.now() + AUTO_LIST_CACHE_TTL_MS,
        products,
      });
    }

    return NextResponse.json(
      { ok: true, count: products.length, products, cached: false },
      { status: 200, headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return NextResponse.json(
      {
        ok: false,
        error:
          error instanceof Error ? error.message : "Failed to inspect products",
      },
      { status: 500, headers: { "Cache-Control": "no-store" } },
    );
  }
}
