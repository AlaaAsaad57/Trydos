# Product in customers' carts — price warning and filter (design)

Branch: `ticket/product-carts-price-warning` (from `development` at `9637c646a`).
Backend contract: `docs/api-requirements/shop-products-in-carts.md` (R1–R3).
The branch is merged only when the backend has R1–R3 on staging.

## Why

A seller changes the price of a product that shoppers already have in their
open carts. The business decided that **those carts keep the old price**. So
the seller must know about these carts before saving the change, and must be
able to find the products that are in carts.

## Goals

- Before a save that changes a selling price, the "Confirm changes" window says
  how many customers' carts hold the product, and that they keep the old price.
  The seller then saves or cancels.
- The product list has a filter: All / In customers' carts / Old price in carts.
- Each product card shows how many carts hold it, and how many hold it at the
  old price.
- The product carts window marks each old-price line and shows the price now.

## Non-goals

- Changing shoppers' carts, or telling shoppers. (Business decision: option 1.)
- A warning for Excel bulk updates.
- Counting expired carts (`old_carts`).

## Anti-goals

- One request per product. Shops have thousands of products and carts.
- Blocking a save because the cart check failed.

## Approaches considered

1. **Front end only** — call `GET /shop/products/{id}/carts` once per product.
   Rejected: 25 calls per page, and the filter works only on the open page.
2. **Backend counts + filter (picked)** — the backend adds counts, a summary
   and an `in_cart` filter. The front end makes one call per screen.
3. **Backend moves carts to the new price** — rejected by the business.

## Decided

- Carts keep the old price (owner, option 1).
- Backend work is needed and is written in the contract doc.
- The front end is built now against the contract, on its own branch.

## My calls (the owner can change these)

- **Which changes count as a price change:** unit price, discount price, luck
  price, per-country extra price, and the variant price / discount / luck cells.
  Purchase price and tax do not count: the shopper's cart price does not use
  the purchase price, and the cart line stores tax on its own.
- **No check on create**, and no check when prices are locked
  (`pricesLocked`): the seller cannot change a selling price there.
- **No check without `READ_CARTS`**: the seller may not see carts.
- **While the check runs**, the Confirm button is disabled and the window says
  "Checking customers' carts…". The check is one request.
- **If the check fails**, the window says "Could not check customers' carts."
  and the seller can still save. A failed check never blocks a save.
- **When the count is 0**, the window shows no warning.
- **Filter control:** a `Segmented` control above the product grid, shown only
  with `READ_CARTS`. Changing it loads page 1 of the filtered list.
- **Card:** the existing "Carts" button shows the count ("Carts · 37"). An
  orange pill ("12 at old price") appears when the old-price count is above 0.
  `null` counts show nothing.
- **Product carts window:** a summary line under the title ("37 customers' carts
  · 12 at the old price"). Each old-price line gets an "Old price" tag and
  "Now: 30.00 USD".

## Left to the builder

- Exact styles, inside the seller dashboard tokens (`#5d5d5d`, `#388CFF`,
  `#f85555`, tint `#f0f0f0`) and the existing orange warning colour.
