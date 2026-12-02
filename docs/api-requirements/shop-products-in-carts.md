# Shop API — Products in customers' carts (FE → BE)

> **From:** Front-end (seller dashboard)
> **To:** Back-end team
> **Date:** 2026-12-01
> **Builds on:** `docs/shop-seller-carts-apis.md` (the five seller cart endpoints)

## Why we need this

A seller changes the price of a product. Some shoppers already have that
product in their open cart. The business rule is: **those carts keep the old
price.** We do not change them, and we do not ask the shopper.

So the seller must know about these carts:

1. **Before saving a new price**, the seller sees "This product is in 37
   customers' carts. They keep the old price." Then the seller saves or
   cancels.
2. **In the product list**, the seller can filter to "In customers' carts" or
   "Old price in carts".
3. **On each product card**, the seller sees how many carts hold it.
4. **In the product carts window**, each cart line shows if it is at the old
   price, and what the price is now.

A shop can have thousands of products and thousands of open carts. The front
end cannot count carts one product at a time (one call per product). So the
counting and the filter must happen on the backend.

## What does not change

- No cart is changed. No shopper is told.
- Old carts (`old_carts`, expired lines) are **not** counted anywhere below.
  Only open carts (`carts`) count.
- The tenant rule stays: only lines where `seller_is = 'seller'` and
  `seller_id = X-Seller-ID`.

---

## Definitions

Use these words the same way in every endpoint below.

- **Open cart:** one `cart_group_id` in `carts`. One customer has one open
  cart, so "carts" and "customers" are the same number.
- **Saved price of a line:** the price per piece stored on the cart row when
  the shopper added it (`unit_price` and `offer_price` in the cart line today).
- **Current price of a line:** the price per piece the **same variation** sells
  at now (for a product with no variations: the product).
- **Old-price line:** a line whose saved price is not the current price. The
  price that counts is the one the shopper pays: `offer_price` when it is above
  0, else `unit_price` (the rule in `shop-seller-carts-apis.md` §3).

Edge cases. Please tell us the rule you choose for each one:

- **Luck line:** compare the line with the current luck price, not the normal
  price.
- **Country extra price:** compare without the extra price, or with the same
  country on both sides. A seller who only changes a country extra price should
  not mark every line as old.
- **Rounding:** compare in USD, rounded to the shop's decimal digits, so
  `9.999` and `10` are the same price.

**Question 1:** please confirm that `unit_price` and `offer_price` on a seller
cart line are the **saved** values from the cart row, not the product's current
prices. If they are the current prices today, please say so. Then the new
`current_*` fields below carry the current prices, and the existing fields must
carry the saved ones.

---

## R1 — New fields on every cart line

Applies to the cart line shape in `shop-seller-carts-apis.md` §3. That means
`GET /products/{productId}/carts` and `GET /carts/{cartGroupId}`. On
`GET /old-carts/{customerId}` the fields may be `null`.

| Field | Type | Meaning |
| --- | --- | --- |
| `is_old_price` | bool | `true` when the line is an old-price line (see Definitions). |
| `current_unit_price` | number | Current normal price per piece, in USD. |
| `current_offer_price` | number | Current offer price per piece, in USD. `0` when there is no offer. |
The current prices are needed **in USD only**. The front end works out the
shop-currency price itself:

- Each line already has its saved price in USD (`unit_price`) and in the shop
  currency (`unit_price_in_currency`).
- So the shop rate is `unit_price_in_currency / unit_price` (in the example
  below: 1062.5 / 25 = 42.5).
- The price now in the shop currency is `current_* × that rate`.

For this to work, `unit_price_in_currency` must be `unit_price` converted
with **today's** shop rate (not a rate saved when the line was added). See
Question 2.

Example:

```json
{
  "id": 88231,
  "product_id": 2310,
  "quantity": 2,
  "unit_price": 25,
  "offer_price": 20,
  "unit_price_in_currency": 1062.5,
  "offer_price_in_currency": 850,
  "is_old_price": true,
  "current_unit_price": 30,
  "current_offer_price": 0
}
```

The shopper pays 20 per piece (the saved offer price). The product sells at 30
now. So the line is at the old price. The front end shows the price now as
30 × 42.5 = 1275 in the shop currency.

---

## R2 — A summary on `GET /products/{productId}/carts`

Add `summary` next to `items` and `meta`. It counts **all pages**, not only the
page that is returned.

```json
"data": {
  "items": [ { "...": "cart line" } ],
  "meta": { },
  "summary": {
    "carts_count": 37,
    "old_price_carts_count": 12
  }
}
```

| Field | Type | Meaning |
| --- | --- | --- |
| `carts_count` | int | Open carts that hold at least one line of this product. |
| `old_price_carts_count` | int | Open carts that hold at least one **old-price** line of this product. |

The product editor calls this endpoint once, when the seller presses Save after
a price change. It reads only `summary`. So please make sure the summary does
not need the items to be loaded.

---

## R3 — Cart counts and a filter on `GET /products`

The seller's product list (`GET /shop/products`, `READ_PRODUCTS`).

### New fields on each product

| Field | Type | Meaning |
| --- | --- | --- |
| `carts_count` | int\|null | Same meaning as in R2. |
| `old_price_carts_count` | int\|null | Same meaning as in R2. |

When the caller does **not** have `READ_CARTS` (or `SUPER_ADMIN`), send `null`
for both. Do not leave them out, and do not send `0`. `0` means "in no cart".
`null` means "you may not see this". The front end hides the counts on `null`.

### New query parameter

| Query | Values | Rule |
| --- | --- | --- |
| `in_cart` | `any` | Only products with `carts_count > 0`. |
| | `old_price` | Only products with `old_price_carts_count > 0`. |

- The filter runs **before** paging. `meta.total` and `meta.last_page` count the
  filtered products.
- `page` works with the filter: `?in_cart=any&page=2`.
- The sort order stays the same as today.
- `in_cart` without `READ_CARTS` → **403** with the usual
  `"You do not have permission to access."`.
- Any other value → **422**.

### Speed

- Please count with one grouped query for the whole page (or a stored counter
  that the cart updates). Do **not** run one query per product.
- The list with `in_cart=any` should answer about as fast as the list without
  it, on a shop with 10,000 products and 50,000 open cart lines.

---

## How the front end uses each item

| Item | Screen | When it is called |
| --- | --- | --- |
| R1 | Product carts window: an "Old price" tag and "Now: 30.00 USD" on each old-price line | When the window opens |
| R2 | Product editor: the warning inside the "Confirm changes" window | Once, when the seller presses Save and a selling price changed |
| R3 fields | Product card: "Carts · 37" and "12 at old price" | With the product list |
| R3 filter | Product list: "All", "In customers' carts", "Old price in carts" | When the seller picks a filter |

The front end is built against this document on the branch
`ticket/product-carts-price-warning`. The backend shipped R1–R3 (see "Backend
answer" below).

## Not in this request

- Excel bulk price updates. The upload is processed later on the server, so
  the front end cannot warn before it. Tell us if you want a warning there too.
- Notifying shoppers, or moving carts to the new price. The business chose to
  keep the old price.

## Questions for you

1. Are `unit_price` / `offer_price` on a seller cart line the saved values?
   (See Definitions.)
2. Is `unit_price_in_currency` converted with today's shop rate when you send
   it? (See R1. The front end uses it to work out the rate.)
3. Which rule did you choose for luck lines, country extra prices and rounding?
4. When can staging have R1–R3?

## Backend answer

The backend built R1 and R2 in inventory-backend PR #754, and R3 in PR #756.
PR #756 builds on #754, so #754 is merged first. Neither PR needs a migration
or a new setting.

The shipped API is the API in this document. No field was removed or renamed.
The front end needed no change.

- **R1:** each line on `GET /products/{productId}/carts` and
  `GET /carts/{cartGroupId}` has `is_old_price`, `current_unit_price` (USD) and
  `current_offer_price` (USD, `0` with no offer). On
  `GET /old-carts/{customerId}` the three fields are always `null`.
- **R2:** `summary: { carts_count, old_price_carts_count }` next to `items` and
  `meta`. It counts all pages.
- **R3:** `carts_count` and `old_price_carts_count` on each product, both
  `null` without the "read carts" permission. `in_cart=any|old_price` filters
  before paging. Without "read carts" the filter answers 403; any other value
  answers 422. `in_cart=old_price` can take about 1 second on a shop with
  50,000 cart lines.

Answers to the questions:

1. **Saved values: yes.** A cart line keeps the price of the moment the
   customer added it. A price change never changes a cart.
2. **Shop rate:** not answered. The front end still works out the shop rate as
   `unit_price_in_currency / unit_price`.
3. **Rules:**
   - The price that counts is the price the customer pays: the offer price, or
     the normal price when there is no offer, of the same colour and size.
   - A luck-price line is compared with the luck price now.
   - A change to one country's extra price marks only the lines of that
     country as old.
   - Prices are compared in USD, rounded to 2 decimals (not to the shop's
     decimal digits).
4. **Staging:** after the two PRs are merged and deployed.

Still open, for the backend:

- Question 2 above.
- A luck-price line at an old price: do `current_unit_price` and
  `current_offer_price` carry the luck price now? If they carry the normal
  prices, the "Now:" price in the product carts window is not the luck price.
- A line with a country extra price: do the `current_*` prices include that
  country's extra price, the same way the saved prices do?
- The editor warning counts every open cart with the product. After a change to
  one country's extra price, it still says all of them; only that country's
  lines become old-price lines.
