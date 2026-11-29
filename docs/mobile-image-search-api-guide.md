# Photo search — guide for the mobile app

The mobile app must move from the old photo search route to the new one.

- **Old route:** turns a photo into a few words. Then the app runs a text search
  with those words.
- **New route:** finds products by the photo itself (vector search). The answer
  already holds the products.



## 1. Change the URL

| | Route | Answer |
|---|---|---|
| Old | `POST /api/image-search` | `{ "success": true, "response": "black t-shirt" }`, then a second text search call |
| New | `POST /api/image-search/similar` | the products and the chips, in one call |

The web app no longer calls the old route. We will remove the old route after
the mobile app moves. Please tell us when the mobile app no longer calls it.

## 2. Request

`multipart/form-data` with these fields:

| Field | Required | Value |
|---|---|---|
| `file` | yes | the photo, max **4 MB** |
| `language` | yes | `en`, `ar`, `tr` or `ku` (`ku` is new) |
| `country` | **yes, new** | 2 letters, for example `sy` |
| `filters` | no | a JSON **string**, see below |

`filters` example:

```json
{
  "categories": ["..."],
  "brands": ["..."],
  "boutiques": ["..."],
  "colors": ["000000"],
  "sizes": ["XL"],
  "priceRange": [10, 50]
}
```

- Every key is optional. The server drops any other key.
- `priceRange` is `[lowest, highest]` in the shopper's country. Both numbers
  must be 0 or more, and the first must not be bigger than the second.
- The values mean the same as in text search.

### Session

- Send the `MARKET-TOKEN` cookie. The old route needed it too.
- With no cookie, the route answers **401**.

### Photo

- Allowed types: `image/jpeg`, `image/png`, `image/webp`, `image/bmp`,
  `image/heic`, `image/heif`, `image/avif`, `image/gif`.
- **Advice:** resize the photo to about 1024 px on the long side and send it as
  JPEG, quality 0.85. The web app does the same. The upload is smaller and the
  answer comes faster.

## 3. Response

```json
{
  "success": true,
  "products": [
    {
      "product_id": 12,
      "name": "...",
      "slug": "...",
      "categroy": "...",
      "images": [{ "file_path": "/product/abc.jpg" }],
      "color": "Black",
      "price": 10,
      "offer_price": 8,
      "brand": "...",
      "similarity": 0.93
    }
  ],
  "brands": [],
  "categories": [],
  "boutiques": [],
  "related_categories": []
}
```

- The route returns at most **20** products, nearest first.
- `images[0]` is the product photo that matched the shopper's photo.
- `color` is the colour of that matched photo. Open the product page on that
  colour.
- `similarity` is a number from -1 to 1. A bigger number means a closer match.
- The key is spelled **`categroy`** (a typo in the code). Read it with that
  spelling.
- `brands`, `categories`, `boutiques` and `related_categories` are the chips of
  these results. They have the same shape as the text search chips. Show at most
  10 chips per list. Photo mode has no "Load More".

## 4. When the shopper changes a filter

Send the **same photo bytes** again, with the new `filters`.

- The server keeps the photo's vector for 10 minutes. The server finds the
  vector by a hash of the photo bytes.
- So a filter change costs only a search, not a new paid AI call.
- **Do not resize or compress the photo again.** New bytes give a new hash, and
  then the server pays for the AI call again. Keep the first JPEG in memory and
  send that one.

## 5. Errors

| Status | Meaning | What the app shows |
|---|---|---|
| 200 with `products: []` | no product is near the photo | "No products found" |
| 400 | a missing field, a wrong file type, or a photo the server cannot read | the matching message |
| 401 | no `MARKET-TOKEN` cookie | ask the shopper to try again (the session is missing) |
| 413 | the photo is over 4 MB | "The file is too large" |
| 429 | too many calls | "Too many requests. Please try again in a moment." |
| 503 | the AI service is busy | "The AI service is busy right now. Please try again in a moment." |
| 500 / 502 | the search failed | "failed to search with image" |

Notes:

- **Change from the old route:** "no product found" was a **400** before. Now
  it is a **200** with an empty `products` list.
- The `error` field is an English text. The web app uses it as a translation
  key. The mobile app should show its own translated text for each status.

## 6. Rate limit — one risk

- The limit is **10 calls per minute per IP address**.
- Mobile users on the same carrier network can share one IP address. Then they
  also share this limit.
- If the mobile team sees many 429 answers, tell the web team. We can then count
  the limit per session instead of per IP address.
