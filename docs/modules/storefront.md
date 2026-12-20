# Storefront module

The public, read-only view of the published catalog, the configurator quote,
and recommendations. All routes are public. Only published products and
collections are returned; drafts and archived records answer `404`.

Every route takes `?store=` (`gripr` by default, or `lab`) and shows only
that [store](../architecture.md#stores): products, collections, tags, types,
and the price range of the other store are left out, and its product and
collection pages answer `404`. Product details and cards include `store`.
Lab filters have no metals or gemstones, because Lab products have none.

## Routes

- `GET /api/storefront/home`: featured collections, hot, new, and featured
  product cards.
- `GET /api/storefront/filters`: product types, tags, active metals and
  gemstones, collections, and the price range available for filtering. Only
  values that at least one published product of the store has are returned, by
  the same rules as the product search: option values count only while they are
  available, and gemstones also count as fixed stones of a product.
  `ringSizes` lists the sizes that published rings offer, ascending; it is
  empty for Gripr Lab.
- `GET /api/storefront/reference`: active metals, gemstones, and finishing
  options (engraving, coating, processing) for the custom request form.
- `GET /api/storefront/products`: paginated product cards. Filters:
  `collection` (slug), `tags`, `metals`, `gemstones` (codes, comma-separated
  or repeated; any match; gemstones also find fixed stones), `ringSizes`
  (numbers, up to 20, any match; only rings are returned, because lengths in
  centimeters of chains and bracelets are kept in the same field), `type`, `priceMin`, `priceMax` (kopiykas, against
  the "price from"), `inStock` (has a ready piece; together with `ringSizes`,
  `metals`, or `gemstones` one ready piece must match all of them), `hot`, `new`, `q` (name and short
  description), and `sort` (`featured`, `newest`, `price_asc`,
  `price_desc`).
- `GET /api/storefront/products/:slug`: product details with images (with
  `width` and `height` in pixels, `null` when unknown), tags,
  specifications, available option values, `priceFrom`, `defaultQuote` for
  the default configuration, `characteristics` (see below), and
  `designCredit` (see below). Lab values also carry `heightMm`,
  `scaleFactor`, `printFinish`, and `resin` (`code`, `name`, `kind`,
  `colour`, `description`; no price). `pricedPerSelection` is `true` for
  [print-priced](catalog.md#print-pricing) Lab products: their `basePrice`
  and value `priceDelta` are 0, `priceFrom` is the cheapest combination, and
  the client requests a quote for every selection. `readySelections` lists the
  value ids of every choice with a [ready piece](catalog.md#ready-pieces),
  engraving left out (`[[]]` for a ready product without options); `inStock`
  is `true` when there is any. Quantities are not published.
- `POST /api/storefront/products/:slug/quote` with
  `{ "optionValueIds": [...], "engravingText"? }`: price, price `breakdown`
  (manufacturing, metal, stones, options, weight), and production time for a
  configuration, `fromStock` (a ready piece of this choice exists; the
  production time is then only that of the engraving), and `canOrder`
  (`false` when the product is sold only ready and this choice is not).
  Invalid selections answer `400` with a message.
- `GET /api/storefront/products/:slug/recommendations?limit=`: related
  products, own products first, then ranked by same collection, shared tags,
  same type, and hot items.
- `GET /api/storefront/collections`: published collections with
  `productCount`.
- `GET /api/storefront/collections/:slug`: collection story, gallery, and
  product cards. For sets, `setPrice` and `setPriceDiscounted` show the price
  of the whole set with default options.

## Ordering

Products made from open-license [designs](designs.md) always come after our
own products, in every listing (catalog, home sections, collections, and
recommendations) and for every sort. The rule lives in
`src/modules/catalog/product.order.ts`:

- `featured` (default): own products by `isFeatured` then manual position;
  open models by `isFeatured`, then popularity score, then position.
- Home sections use the same position order: open models by popularity, own
  products by `sortOrder` and publication date.
- Collection pages keep the order chosen by staff in the collection editor.
- `newest`, `price_asc`, `price_desc`: the requested order within each group.

The popularity score is used for sorting only and is never returned to
customers.

## Design credit

`designCredit` is `null` for our own products. For products made from an
open-license design it contains the model `title`, `author`, `authorUrl`,
`sourceName` (Sketchfab, Thingiverse, Printables, or MyMiniFactory),
`sourceUrl`, `license` (`cc0`, `cc_by`, `cc_by_sa`, or `cc_by_nd`),
`licenseName`, `licenseUrl`, and `attributionRequired`. The frontend must show
it publicly on the product page.

## Characteristics

`characteristics` is generated from product data so it never goes stale:
offered `metals`, `weightGrams` (of the default configuration), `widthMm`,
`heightMm`, `stones` (name, variation, size, carat, quantity), `stoneCount`,
and `coatings`. Manual `specifications` rows are still returned for extra
facts.

## Product cards

A card contains the slug, name, type, flags, `priceFrom` (the price with
default options, in kopiykas), `inStock`, up to two images, the available
metals (`code`, `name`, and the display `color` for swatches, or `null`), and
the collection summary.
