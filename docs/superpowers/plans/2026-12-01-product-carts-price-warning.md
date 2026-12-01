# Product in customers' carts — Implementation Plan

> **For agentic workers:** this account allows no subagents. Use
> superpowers:executing-plans (inline). Steps use checkbox (`- [ ]`) syntax.

**Goal:** The seller sees, before saving a new price, how many customers' carts
hold the product (they keep the old price). The product list gets an
"in carts" filter, card counts, and old-price marks in the product carts window.

**Architecture:** Front end only, built against the backend contract R1–R3.
One request per screen: R2 `summary` at save time, R3 counts/filter on the
product list, R1 fields on cart lines. Missing fields hide the UI. They never
break it.

**Tech Stack:** Next.js 16, React 19, TypeScript, Vitest + Testing Library.

**Spec:** `docs/superpowers/specs/2026-12-01-product-carts-price-warning-design.md`
**Contract:** `docs/api-requirements/shop-products-in-carts.md`

## Global Constraints

- Branch `ticket/product-carts-price-warning`. No merge until the backend has R1–R3.
- Every user-visible string goes into `public/translations/translations.{ar,tr,ku}.js`
  first (check with `grep -F '"<key>":'`). `pnpm lint:i18n-parity` stays green.
- Every assertion has a plain message. No count assertions.
- `null` / missing count = hide. `0` = in no cart.
- A failed or missing cart check never blocks a save.
- Commit explicit paths only. Never `git add -A`.

## Review Focus

1. Seller without `READ_CARTS`: no filter, no counts, no check call, no warning.
2. Filter on page 2: the next page keeps `in_cart`.
3. Filter with no match: a filter empty state, not "Add your first product", and
   the filter stays visible so the seller can go back to "All".
4. Save with only a non-price change: no cart check call.
5. Check still running: Confirm is disabled; check answer without `summary` →
   "Could not check customers' carts." and Confirm works.

---

### Task 1: Cart line helpers and types

**Files:**
- Modify: `components/SellerDashboard/carts/types.ts`
- Test: `tests/components/SellerDashboard/carts/types.test.ts` (new)

**Interfaces — Produces:**
- `CartLine` gets optional `is_old_price?: boolean | null`,
  `current_unit_price?`, `current_offer_price?` (`number | null`, USD only).
- `interface ProductCartsSummary { carts_count: number; old_price_carts_count: number }`
- `ProductCartsResponse` data gets `summary?: ProductCartsSummary | null`.
- `getCartLineCurrentPrice(item: CartLine, shopCurrency?: string): { effectivePrice: number; currencyCode: string } | null`
  — `null` when `is_old_price !== true` or no `current_unit_price`. Shop rate =
  `unit_price_in_currency / unit_price` of the same line; no rate → USD.
- `readProductCartsSummary(res: any): ProductCartsSummary | null` — `null`
  unless `success`, `isSuccessful !== false`, and both counts are finite
  numbers ≥ 0.

- [ ] Tests: shop-currency price from the line rate (25 USD = 1062.5 TRY → 30 USD
  now = 1275 TRY; offer 26 → 1105); USD when the line has no shop price or a
  saved price of 0; `null` for
  `is_old_price: false`; `null` when no current price. Summary: reads both
  counts; `null` for missing summary, failed call, a string count.
- [ ] Run `pnpm vitest run tests/components/SellerDashboard/carts/types.test.ts` → FAIL.
- [ ] Implement. Run → PASS. Commit.

### Task 2: Old-price marks in the product carts window

**Files:**
- Modify: `components/SellerDashboard/carts/CartLineItem.tsx`,
  `components/SellerDashboard/carts/ProductCartsModal.tsx`, translations
- Test: `tests/components/SellerDashboard/carts/ProductCartsModal.test.tsx`

**Interfaces — Consumes:** `getCartLineCurrentPrice`, `ProductCartsSummary`.

- CartLineItem: when `getCartLineCurrentPrice` is not null, show a tag
  `data-pw="cart-line-old-price"` with "Old price" and a line
  `data-pw="cart-line-current-price"` "Now: 30.00 USD"
  (`` `${t("Now:")} ${price.toFixed(2)} ${code}` ``).
- Modal: when `data.summary` is a valid summary, a line
  `data-pw="product-carts-summary"` under the title:
  `` `${n} ${t("customers' carts")}` `` and, when old > 0,
  `` ` · ${old} ${t("at the old price")}` ``.

- [ ] Tests: old-price line shows tag + "Now: 30.00 USD"; a line with
  `is_old_price: false` shows no tag; summary text shows "37" and "12"; no
  summary → no summary line.
- [ ] Run → FAIL. Implement + translations. Run → PASS. Commit.

### Task 3: Product list filter in the service

**Files:**
- Modify: `services/sellerDashboard/index.ts` (`getSellerProducts`)
- Test: `tests/services/sellerDashboard/productsInCart.test.ts` (new)

**Interfaces — Produces:**
- `type ProductsCartFilter = "all" | "any" | "old_price"` (exported from the service file).
- `getSellerProducts(sellerId: string, page = 1, inCart: ProductsCartFilter = "all")`
  → URL `/shop/products`, plus `?in_cart=<v>` when not `"all"`, plus `page`
  when > 1, built with `URLSearchParams` (order: `in_cart`, `page`).

- [ ] Tests (mock `utils/fetchData`): `"all"` page 1 → `/shop/products`;
  `"any"` page 2 → `/shop/products?in_cart=any&page=2`; `"old_price"` →
  `/shop/products?in_cart=old_price`.
- [ ] Run → FAIL. Implement. Run → PASS. Commit.

### Task 4: Filter and counts on the products section

**Files:**
- Modify: `app/(client)/[lang]/sellerProfile/sellerDashboard/[sellerId]/page.tsx`
  (`getSellerProducts` ~600, `renderProducts` ~1340–1640), translations
- Test: `tests/app/sellerProfile/sellerDashboard/productsInCarts.test.tsx` (new,
  setup copied from `listRefresh.test.tsx`)

**Interfaces — Consumes:** `ProductsCartFilter`, `getSellerProducts(sellerId, page, inCart)`.

- State `productsCartFilter` (default `"all"`). `getSellerProducts(page, filter = productsCartFilter)`
  passes `filter` to the service. Pagination passes the current filter.
- `Segmented` with `data-pw="seller-products-cart-filter"`, options
  "All" / "In customers' carts" / "Old price in carts", shown only when
  `canViewCarts`. Change → set state, `getSellerProducts(1, value)`.
- Empty list while filter ≠ `"all"`: header + filter + `EmptyState`
  "No products in customers' carts" (no create buttons).
- Card: Carts button label `Carts · {n}` when `carts_count` is a number > 0.
  Orange pill `data-pw="seller-product-old-price-carts"` `{old} {t("at old price")}`
  when `old_price_carts_count` > 0.

- [ ] Tests: filter hidden without `READ_CARTS`; picking "In customers' carts"
  calls the service with `"any"`; next page keeps `"any"`; empty filtered list
  shows the filter empty state and the filter; card shows "Carts · 37" and
  "12 at old price"; `null` counts show neither.
- [ ] Run → FAIL. Implement + translations. Run → PASS. Commit.

### Task 5: Cart check before saving a new price

**Files:**
- Modify: `components/SellerDashboard/productEdit/helpers.ts`,
  `components/SellerDashboard/productEdit/ProductEditor.tsx` (save handler ~520,
  `ConfirmDialog` ~1379), translations
- Test: `tests/components/SellerDashboard/productEdit/helpers.test.ts`,
  `tests/components/SellerDashboard/productEdit/ProductEditor.test.tsx`

**Interfaces:**
- Produces `sellingPriceChanged(initial: ProductForm, current: ProductForm): boolean`
  — compares `unit_price`, `discount_price`, `luck_price`,
  `extra_price_for_country` (country + `extra_price`), and every variation's
  `price` / `discount` / `luck`. Ignores `purchase_price` and tax.
- Consumes `getSellerProductCarts(sellerId, productId, 1)` and `readProductCartsSummary`.
- `type CartsCheck = { state: "checking" } | { state: "done"; summary: ProductCartsSummary } | { state: "failed" }`
- Editor runs the check only when: edit mode, not `pricesLocked`,
  `hasPermission("READ_CARTS")`, and `sellingPriceChanged`. A newer save drops
  an older check answer.
- `ConfirmDialog` gets `cartsCheck?: CartsCheck | null`:
  - `checking` → "Checking customers' carts…", Confirm disabled.
  - `done` with `carts_count > 0` → warning `data-pw="price-change-carts-warning"`:
    `` `${t("This product is in")} ${n} ${t("customers' carts.")} ${t("They keep the old price.")}` ``
  - `failed` → "Could not check customers' carts." Confirm enabled.

- [ ] Helper tests: each price field changes → true; only `purchase_price` or
  name changes → false; a variation discount changes → true.
- [ ] Editor tests: price change + READ_CARTS + summary 37 → warning with 37;
  Confirm disabled while the check runs; no READ_CARTS → no call; only name
  changes → no call; answer without summary → "Could not check…" and Confirm
  still saves.
- [ ] Run → FAIL. Implement + translations. Run → PASS. Commit.

### Task 6: Whole-branch check

- [ ] `pnpm vitest run tests/components/SellerDashboard tests/services/sellerDashboard tests/app/sellerProfile`
- [ ] `pnpm lint:i18n-parity`, `pnpm lint`, `npx tsc --noEmit` (after `pnpm next typegen`)
- [ ] Self-review of the diff against the spec.
