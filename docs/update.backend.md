# Backend instructions for the update plan

Part 1 of the workflow in [update.plan.md](update.plan.md): what to build in
this repository, issue by issue, in the plan's order. The plan stays the source
of the decisions; this file says how to carry them out in the present code.

Checked against the code on 19 December 2026 (last migration
`0014_design_sources`; 292 unit and 110 e2e tests passed). Names in
backticks exist today unless the text says **new**.

## Rules for the implementation

- Never commit or push. The present database is a test one.
- Follow [AGENTS.md](../AGENTS.md) and [conventions.md](conventions.md).
- Finish one issue completely (code, migration, tests, Swagger, docs) before
  the next. Later issues use fields added by earlier ones.
- Generate migrations with `npm run db:generate`, and add a data copy to the
  same migration by hand. Never edit an applied one.
- `ValidationPipe` removes unknown fields without an error. A field missing
  from a DTO is therefore ignored, not rejected: test that each new field is
  really saved.
- Some responses are raw rows: `toCustomerDto` in `orders.service.ts` spreads
  the order and its items, and `GET /customers/me` returns the whole customer
  row. Every new column appears there by itself. Declare it in the DTO or
  remove it from the response.
- Pass `tx` to every helper called inside a transaction.
- After each issue run `npm run build`, `npm run lint`, `npm run test`, and
  `npm run test:e2e`. Note that `lint` runs with `--fix`.
- When an issue's backend is done, put the final description into the module
  docs. Remove the issue from the plan only when its frontend is done too;
  until then set its status to "backend done".
- Do not change `../Gripr_frontend` in this part. Update `docs/frontend.md`,
  because the frontend instructions are written from it.

## Order

| # | Issue | Work | Migration | Uses | Status |
| - | ----- | ---- | --------- | ---- | ------ |
| 1 | [U20](#u20-sign-in-codes-are-not-sent) | logging, docs | - | - | done |
| 2 | [U16](#u16-gripr-lab-types-in-the-jewelry-request-form) | one test | - | - | done |
| 3 | [U11](#u11-filters-that-find-products) | storefront filters | - | - | done |
| 4 | [U13](#u13-ring-size-filter) | storefront filter | - | U11 | done |
| 5 | [U23](#u23-stock-of-ready-pieces-by-size) | stock, cart, checkout | 0015, 0016 | U13 | done |
| 6 | [U21](#u21-image-sizes) | image fields, script | 0017 | - | done |
| 7 | [U17](#u17-image-topics-and-stone-cut) | request JSON fields | - | - | done |
| 8 | [U18](#u18-preferred-contact) | contact fields | 0018 | - | done |
| 9 | [U19](#u19-ordering-without-signing-in) | guests, merge, cleanup | 0019 | U18, U23 | done |
| 10 | [U14](#u14-proposal-images) | proposal images | 0020 | U17 | done |

Migration numbers assume this order. No backend work: U7, U8, U10, U2, U15,
U22, U3, U9, U12, U4, U5, U6, U1, and the plan's "Found during the code
review" list. The legal texts of U7 need none either, but three of their
topics depend on this work: ready pieces ship in 1-2 working days (U23), the
contact method (U18), and guest data (U19).

---

## U20. Sign-in codes are not sent

**Status: done.**

**Goal.** A missing or failing delivery channel is visible in the log. The
Supabase setup itself is the owner's.

**Now.** `OtpDeliveryService.deliver()` tries Telegram, then TurboSMS, then
throws. `SmsHookService.send()` catches everything with a bare `catch {` and
answers `503` without logging.

**Steps**

1. `src/shared/phone/ukrainian.phone.ts`: **new** `maskPhone(phone)`, which
   keeps the country code and the last two digits: `380501112233` becomes
   `380*******33`. Anything shorter than 6 characters becomes `***`.
2. `otp.delivery.service.ts`: implement `OnModuleInit`. When neither
   `telegram.isConfigured()` nor `turboSms.isConfigured()`, log one `warn`:
   sign-in codes cannot be delivered, set `TELEGRAM_GATEWAY_TOKEN` or
   `TURBOSMS_TOKEN`. The app must still start.
3. `sms.hook.service.ts`: add a `Logger` and log an `error` in the catch:
   `Sign-in code for 380*******33 was not delivered: <error message>`. Never
   log the code, the full phone, or the request body.
4. Keep both hook messages (`The verification code could not be delivered`,
   `Only Ukrainian phone numbers (+380) are supported`) unchanged: the
   frontend will map them to its own texts.

**Tests**

- `ukrainian.phone.spec.ts`: masking, including a short value.
- `otp.delivery.service.spec.ts`: a warning with no channel, none with one.
- **New** `sms.hook.service.spec.ts`: the failure is logged, and the logged
  text contains neither the code nor the full phone.
- `test/auth.e2e.spec.ts`: both channels reject, the answer is `503` in the
  Supabase format. `context.telegram` and `context.turboSms` are mocks already.

**Docs**

- `docs/modules/auth.md`: the warning, the log line, and this error: Supabase
  answers "Error sending confirmation OTP to provider" (Twilio 20003) when its
  Send SMS hook is off, so the request never reaches this API.
- README, "Phone sign-in codes": the owner's setup steps from the plan,
  including test phone numbers (remove before launch), the 300-second code
  lifetime, and that `TURBOSMS_SENDER` defaults to `TurboSMS`.
- `docs/frontend.md`, "Sign-in", step 1: show our own text for a hook error,
  not the message itself.

---

## U16. Gripr Lab types in the jewelry request form

**Status: done.**

No code change. `CustomRequestsService.create()` compares
`storeOfType(productType)` with the store.

**Test.** The test "validates Gripr Lab requests and proposals" in
`test/lab.modeling.e2e.spec.ts` covers a jewelry type in a Lab request, but not
the reverse. Add `create({ productType: 'miniature' })` without a `store` and
with `store: 'gripr'`: both answer `400` with
`A miniature cannot be requested from this store`.

---

## U11. Filters that find products

**Status: done.**

**Goal.** `GET /storefront/filters` offers only values that find at least one
product.

**Now.** `StorefrontService.filters()` returns all tags of the store, all
active metals and gemstones, and all published collections. The product search
(`productFilters`, `hasOption`) looks only at available option values, so fixed
stones (`product_stones`) are not found.

**Steps**, all in `src/modules/storefront/storefront.service.ts`

1. Replace the four lists in `filters()`. "Used" always means used by a
   product that `isPublished` and is in the requested store:

   | List | Condition |
   | ---- | --------- |
   | tags | tag of the store, linked in `product_tags` to such a product |
   | metals | active, used by an option value with `is_available = true` |
   | gemstones | active, used by such an option value **or** in `product_stones` |
   | collections | published, of the store, contains such a product |

   Write them as `inArray(metals.id, subquery)`. These subqueries need no
   correlation, which avoids the `qualified()` problem of single-table
   selects.
2. Keep the sorting (`sort_order`, then name) and the returned columns. Select
   the same metal columns as `ReferenceDataService.listMetals`, so the response
   does not change.
3. Remove the `store === 'gripr'` special case: Lab products have no metals or
   stones, so the lists are empty by themselves.
4. `productFilters`, `gemstones`: `or(hasOption(...), exists(...))`, where the
   second part joins `product_stones` with `gemstones` by code.
5. Leave `reference()`, `types`, and `priceRange` alone.

**Tests.** Extend `test/catalog.e2e.spec.ts` (the storefront block) and
`test/stores.e2e.spec.ts`: an unused metal, stone, tag, and collection; a value
used only by a draft; a value used only by an unavailable option value; a fixed
stone, both offered and found by `?gemstones=`; Gripr Lab. Add one test that
requests every offered value and expects `total > 0`.

**Docs.** Swagger summary of the endpoint, `docs/modules/storefront.md`,
`docs/frontend.md`. The response shape does not change.

---

## U13. Ring size filter

**Status: done.**

**Contract**

- `GET /storefront/products?ringSizes=16,17.5` (or repeated): rings with an
  available value of a `size` group equal to one of the sizes. At most 20.
- `GET /storefront/filters`: **new** `ringSizes: number[]`, ascending,
  distinct, `[]` for Gripr Lab.

**Steps**

1. `storefront.dto.ts`, `StorefrontProductQueryDto.ringSizes?: number[]`: a
   transform that calls `toArray` and then `Number` on each item;
   `@IsArray()`, `@ArrayMaxSize(20)`, `@IsNumber({}, { each: true })`. `abc`
   becomes `NaN` and answers `400`.
2. `productFilters`: `products.type = 'ring'` and `exists` an option value with
   `is_available`, group `kind = 'size'`, and `size_value` in the list. Cast
   every size in SQL: `` sql`${size}::real` ``. The column is `real`, and a
   comparison as double precision does not find 16.3 (checked on PGlite).
   The `ring` condition is required: chain and bracelet lengths are kept in
   the same column in centimeters.
3. `filters()`: distinct `size_value` with the same conditions for published
   rings of the store, without `null`.

**Tests.** A whole and a fractional size (add a ring with 16.3), two sizes, a
size no ring has (empty list, `200`), an unavailable size (neither offered nor
found), a bracelet with size 16, a size with a metal, `ringSizes=abc` and 21
sizes (`400`), Gripr Lab.

**Docs.** Swagger, `docs/modules/storefront.md`, `docs/frontend.md`.

---

## U23. Stock of ready pieces by size

**Status: done.**

The largest catalog change. It replaces `products.stock_quantity` with rows per
chosen options.

### Rules

- **Availability.** `in_stock`: sold only while a ready piece exists.
  `made_to_order`: can also be made. Stock rows work for both. Today the stock
  of a made-to-order product is ignored.
- **Identity of a piece**: the product and the ids of its selected option
  values, except values of `engraving` groups. An optional group that is not
  chosen is simply absent. Ids are lowercase and sorted.
- **A ready choice**: a row with `quantity > 0` whose values all exist and are
  available.
- **`inStock`** of a product or card: it has at least one ready choice.
- **Production time from stock**: 0 days plus the `productionDaysDelta` of the
  chosen engraving value. Today an in-stock line still shows the product's
  production days.
- A line is never split. If the remaining pieces do not cover its quantity, the
  whole line is made to order, or unavailable for an `in_stock` product.

### Schema

In `catalog.schema.ts`, **new** `productStock` (`product_stock`):

| Column | Type |
| ------ | ---- |
| `id` | uuid, primary key |
| `product_id` | uuid, not null, references `products`, `on delete cascade` |
| `option_value_ids` | `uuid[]`, not null, default `'{}'`, sorted |
| `quantity` | integer, not null, default 0, check `>= 0` |
| timestamps | the shared `timestamps` |

Unique on `(product_id, option_value_ids)`; it also serves lookups by product.
Add the relation in `relations.schema.ts`. In `orders.schema.ts` add a nullable
`order_items.product_stock_id`, references `product_stock`,
`on delete set null`.

**Migration 0015**: the table, the new column, and the copy below. The copy
was run on PGlite after the present migrations, on sample products. Adjust it
if the generated names differ.

```sql
INSERT INTO "app"."product_stock" ("product_id", "option_value_ids", "quantity")
SELECT p."id",
  coalesce((
    SELECT array_agg(v."id" ORDER BY v."id")
    FROM "app"."option_groups" g
    CROSS JOIN LATERAL (
      SELECT ov."id" FROM "app"."option_values" ov
      WHERE ov."group_id" = g."id"
      ORDER BY (ov."is_default" AND ov."is_available") DESC,
        ov."is_available" DESC, ov."sort_order", ov."created_at"
      LIMIT 1
    ) v
    WHERE g."product_id" = p."id" AND g."is_required"
      AND g."kind" <> 'engraving'
  ), '{}'::uuid[]),
  p."stock_quantity"
FROM "app"."products" p
WHERE p."stock_quantity" > 0 AND p."availability" = 'in_stock';
```

The `availability` condition is deliberate: a number left on a made-to-order
product was never used, and copying it would suddenly offer pieces that may not
exist. Postgres sorts uuids in the same order as JavaScript sorts their
lowercase text, so keys built in both places match.

**Migration 0016**: drop `products.stock_quantity`, after the code no longer
uses it.

### Shared logic

**New** `src/modules/catalog/product.stock.ts`, with a spec:

- `stockValueIds(selectedOptions)`: ids without `engraving`, sorted. It takes
  the `kind` from each selected option, so it also works on stored order items.
- `findStock(product, selectedOptions)`: the matching row or `null`.
- `readySelections(product)`: the rows that are ready by the rule above.
- `applyStock(configuration, product, remaining, quantity)`: returns
  `{ fromStock, stockId, canOrder, productionDaysMin, productionDaysMax }`.
- The SQL condition `hasReadyStock(conditions?)`: `exists` a row of the outer
  product with `quantity > 0` and no missing or unavailable value:

  ```sql
  not exists (
    select 1 from unnest(s.option_value_ids) as u(id)
    left join app.option_values v on v.id = u.id
    where v.id is null or not v.is_available
  )
  ```

Use it everywhere; the rule must not be written twice. Load the `stock`
relation in both `findConfigurable` (`product.catalog.service.ts`) and
`loadProductDetails` (`products.service.ts`).

### Editing stock

1. `dto/product.dto.ts`: in `CreateProductDto` replace `stockQuantity` with
   `stock?: ProductStockInputDto[]` (**new**: `optionValueIds`, a uuid list up
   to 20, and `quantity`, an integer 0-10 000; at most 500 rows). Check that
   `UpdateProductDto` accepts it too.
2. `AdminProductDto` returns `stock: [{ id, optionValueIds, quantity }]` and
   keeps `stockQuantity` as the computed sum. The product list keeps
   `stockQuantity` as a sum subquery (use `qualified()`).
3. `product.structure.ts`, **new** `saveStock`, called after
   `saveOptionGroups`, so ids generated by the editor can be used in the same
   request. An omitted list changes nothing; in a sent list, a missing
   combination is deleted. Match rows by combination, not by id: an existing
   combination keeps its row id, which order items point to. Answer `400` for a
   repeated combination, a value of another product, two values of one group,
   an engraving value, or a required group without a value.
4. **New** `assertStockMatchesOptions(tx, productId)`: rows with quantity 0
   that no longer fit the options are deleted; if a row with pieces no longer
   fits, answer `409` `Ready pieces no longer match the options; update the
   stock first`. Call it at the end of `saveProductStructure`, and in
   `createGroup`, `updateGroup`, `deleteGroup`, and `deleteValue` of
   `ProductOptionsService`. A new required group also makes every stock row
   incomplete, so `createGroup`, which has no transaction today, needs one.
   Making a value unavailable is allowed; it only hides the piece.
5. Take `stock` out of `fields` in `ProductsService.create` and `update`, like
   `images`, because it is not a column of `products`. Include it in the
   `touchProduct` condition.

Quantities are absolute, so saving an old form can overwrite a sale made in the
meantime. Note in `docs/frontend.md` that the editor sends `stock` only when
staff changed it.

### Cart

`cart.pricing.ts`:

1. `CartProduct`: replace `stockQuantity` with the stock rows.
2. `PricedCartLine`: add `stockId: string | null`.
3. In `priceCart`, configure the line first, then allocate stock in the given
   order (the service sorts by `created_at`). Keep a map of remaining pieces by
   row id across lines: two lines may differ only in engraving.
4. No ready piece and `in_stock`: unavailable with `Only N left in stock`
   (N = what remains for this line), or `This choice is out of stock` for 0.
   Otherwise `fromStock: false` with the usual time.
5. Use the production days from `applyStock` in the line, the cart totals
   (`combineProductionDays`), and the order item.

Saved carts need no migration: lines are priced on every read.

### Checkout and cancelling

`orders.service.ts`:

1. `checkout`: sum quantities by `stockId`, go through the rows **sorted by
   id** (two checkouts then lock in the same order), and update with
   `quantity >= n`. If no row was updated, answer the present `409`
   `Stock has changed; review the cart`. Do not silently switch to made to
   order here, because the customer agreed to another delivery time.
2. Save `productStockId` in the order item.
3. `restock`: for items with `fromStock`, return the pieces to
   `productStockId`. If it is `null` (an order from before this change, or the
   row was deleted), take `stockValueIds(item.selectedOptions)` and insert or
   add with `onConflictDoUpdate` on the unique key, when the product and all
   values still exist and still make a complete combination. Otherwise log a
   `warn` with the order number and do not fail the cancellation. Go through
   the rows in sorted order.
4. `productStockId` is internal: remove it from customer responses and declare
   it in `AdminOrderItemDto`.

### Storefront and dashboard

1. `QuoteDto`: **new** `fromStock: boolean` and `canOrder: boolean` (`false`
   only for an `in_stock` product without the chosen ready piece). The quote
   still answers `200`. Set them for the public quote, the admin preview quote,
   and `defaultQuote`.
2. `StorefrontProductDto`: **new** `readySelections: string[][]`, the option
   value ids of each ready choice. Do not return quantities. `inStock` follows
   the new rule.
3. `product.catalog.service.ts`, `cardColumns().inStock`: `hasReadyStock()`.
4. `productFilters`: with `inStock`, the ring sizes, metals, and option
   gemstones must be met by the **same** ready row: pass them as conditions on
   values with `v.id = any(s.option_value_ids)`. A gemstone also matches
   through the fixed stones of the product. Without `inStock` nothing changes.
5. `dashboard.service.ts`: keep `lowStockProducts` (published `in_stock`
   products with at most 1 ready piece in total) and add `lowStock`: up to 20
   rows with quantity 0 or 1 of published products, each with product id, name,
   option labels, and quantity, lowest first. Rows of both availabilities
   count, because staff entered them on purpose.

### Tests

Unit: `product.stock.spec.ts`; `cart.pricing.spec.ts` with two lines of one
row, lines that differ in engraving, running out for both availabilities, and
production days.

E2e (`catalog`, `commerce`, `stores`, `delivery.dashboard`):

- a ring ready in two sizes, one of them in platinum only; `inStock` with a
  size, and with a size and a metal that are ready only in different pieces;
- every `400` and `409` of editing, an unchanged list when `stock` is omitted,
  and client-generated value ids in one request;
- the last piece ordered by two customers: run both checkouts with
  `Promise.all`; exactly one gets `201`. PGlite has one connection, so this
  does not prove the behavior under real concurrency. The `quantity >= n`
  condition does, so also test that it answers `409`;
- cancelling returns to the exact row; an old item without a row id; a deleted
  row; a removed option;
- engraving on a ready piece; set discounts; a saved cart after the last piece
  is sold; a product without options; a Lab product.

Change `test/support/catalog.fixtures.ts`: `stockQuantity: 2` becomes
`stock: [{ optionValueIds: [], quantity: 2 }]`.

Also test the migration copy: apply the migrations up to 0014, insert products
with old stock, apply 0015, and compare the rows. Without this test nothing
checks the copy, because e2e databases start empty.

**Docs.** Swagger, `docs/modules/catalog.md`, `cart.md`, `orders.md`,
`storefront.md`, `dashboard.md`, `docs/frontend.md`.

**Until the frontend part.** The present product editor sends `stockQuantity`,
which will be ignored without an error. Staff cannot change stock there until
the frontend is updated; say so when reporting the issue as done.

---

## U21. Image sizes

**Status: done.**

**Steps**

1. `product_images`: nullable integers `width` and `height` (migration 0017).
2. `CreateProductImageDto`: optional `width` and `height`, `@IsInt()`,
   1-20 000. `ProductImageInputDto` must accept them too. Leave them out of
   `UpdateProductImageDto`: the picture itself cannot change there. One without
   the other is `400`, in both the single and the whole-list save.
3. `saveImages` (`product.structure.ts`) loads only the ids of present images.
   Load `publicId`, `width`, and `height` too. No sizes sent and the same
   `publicId`: keep the stored ones. A different `publicId`: the sent ones or
   `null`. Otherwise an older editor would erase them on every save.
4. Return them in `ProductImageDto`, `StorefrontImageDto`, and in the
   field-by-field image mapping of `toStorefrontProduct`. The preview uses the
   same mapping. Cards do not need them.
5. `CloudinaryService.uploadFromUrl`: also return `width` and `height` from the
   upload answer when both are there. `attachPreview` in
   `design.candidates.service.ts` spreads the result into
   `imagesService.add`, so they are then saved without another change.
6. One-time script, **new**
   `src/integrations/database/database.image.sizes.command.ts`, built like
   `database.seed.command.ts`, with the npm script `db:image-sizes`. It takes
   rows without sizes, asks Cloudinary for each `public_id`, and saves the
   sizes. It can be run again, continues after a missing image, waits and
   retries when the request limit is reached, and prints how many were filled,
   missing, and failed. Check the Cloudinary Admin API documentation for the
   endpoint and the hourly limit first; neither was verified here. Run it only
   when the owner asks.

**Tests.** `cloudinary.service.spec.ts`, `test/designs.e2e.spec.ts` (it mocks
the upload), `test/catalog.e2e.spec.ts`: with and without sizes, one missing, 0
and 20 001, kept on a save without sizes, cleared for a new picture, and
returned by the storefront and preview. A unit test for the script with a fake
Cloudinary.

**Docs.** Swagger, `docs/modules/catalog.md`, `media.md`, `docs/frontend.md`
(send `width` and `height` from the Cloudinary answer; `null` means 4:5),
README (the script).

---

## U17. Image topics and stone cut

**Status: done.**

No migration: both live in JSON columns.

**Topics**

1. `common.schema.ts`: **new** `REQUEST_IMAGE_TOPICS` (`piece`, `stone`,
   `finish`, `other`) and a `RequestImage` type: `ImageAsset` with an optional
   `topic`. Use it as the type of `custom_requests.reference_images`.
2. `custom.request.dto.ts`: **new** `RequestImageInputDto extends
   ImageAssetDto` with an optional `topic`, and `RequestImageDto` for the
   response, where `topic` is always set. `referenceImages`:
   `@ArrayMaxSize(20)`. The caption is the existing `alt`. Do not change
   `ImageAssetDto` itself.
3. Save `topic ?? 'piece'` on creation, and fill in `piece` in `toDto` for
   older requests.
4. The limits per step (10, 4, 3, 3) are the form's; the API checks only the
   total of 20. Gripr Lab accepts the same topics.

**Cover**

1. **New** pure function `requestCover(images)` in
   `src/modules/custom.requests/custom.request.images.ts`: the first `piece`
   image (a missing topic counts), else the first image, else `null`.
2. Use it in `accept()` instead of `referenceImages[0]`.
3. Return it as **new** `coverImage: { url, alt } | null` in
   `CustomRequestDto`, so all lists use the same rule.

**Cut**

1. `STONE_CUTS` is in `src/modules/pricing/pricing.settings.ts`, and
   `src/shared` imports nothing from modules. Move the list and the type to
   `common.schema.ts` and re-export both from `pricing.settings.ts`, so other
   imports stay.
2. `SpecificationStone.cut: StoneCut | null`; `SpecificationStoneDto.cut`
   optional with `@IsIn(STONE_CUTS)`; `resolveSpecification` saves
   `stone.cut ?? null`.
3. Older JSON has no `cut`. Add **new** `withStoneCuts(specification)`, which
   fills in `null`, and use it wherever a specification is returned: the
   request, its proposals, and order items (customer and admin).

**Tests.** Unit: the cover (topics, no topics, none) and older
specifications. E2e: each topic, none, a wrong one (`400`), 20 and 21 images,
an image of another customer (`400`), a Lab request with topics; a cut, none,
and a wrong one in a request and a proposal; the cut and the cover in the order
made from it.

**Docs.** Swagger, `docs/modules/custom.requests.md`, `docs/frontend.md`.

---

## U18. Preferred contact

**Status: done.**

### Schema (migration 0018)

**New** enum `contact_method` (`phone`, `telegram`, `viber`) in
`common.schema.ts`.

| Table | New nullable columns |
| ----- | -------------------- |
| `orders` | `contact_method`, `contact_value` |
| `custom_requests` | `contact_method`, `contact_value`, `contact_phone` |
| `print_requests` | `contact_method`, `contact_value`, `contact_phone` |
| `customers` | `contact_method`, `contact_value` (the remembered choice) |

`contact_phone` on requests is not in the plan's list of columns, but U19 needs
it: a guest has no account phone and may give only a Telegram username.
`orders` has one already. Old rows stay `null`, which is shown as a phone call.

### Checking the value

**New** `src/shared/contact/contact.ts`, pure, with a spec:
`normalizeContact(method, value, fallbackPhone)`.

- `phone`, `viber`: `normalizeUkrainianPhone`, saved as `380XXXXXXXXX`.
- `telegram`: trim; remove `https://`, `http://`, `t.me/`, `telegram.me/`, a
  leading `@`, and anything after `?` or `/`. Then either a Ukrainian number or
  a username matching `^[A-Za-z][A-Za-z0-9_]{4,31}$`, saved without `@`.
- Treat the text as a number only if it consists of digits, `+`, spaces,
  brackets, and dashes. `normalizeUkrainianPhone` drops every other character,
  so without this check the username `ivan380501234567` would become a phone
  number, and a wrong phone value with letters would be accepted.
- A method without a value uses the contact phone, then the account phone; with
  neither, `400`.
- A value without a method is `400`. Neither is `null`/`null`.

**New** `ContactChoiceDto` in the same folder with optional `contactMethod`
and `contactValue` (at most 100 characters), reused by every DTO below.

### Routes

| Route | Change |
| ----- | ------ |
| `POST /customers/me/orders` | both fields, through `OrderContactDto` |
| `POST /customers/me/custom-requests/:id/accept` | both; when neither is sent, copy the request's contact |
| `POST /customers/me/custom-requests` | both, and optional `contactPhone` |
| `POST /customers/me/print-requests/:id/submit` | **new** optional body: both, and `contactPhone` |
| `PATCH /customers/me` | both; `contactMethod: null` clears the choice |

- `submit` has no body today and the present frontend sends none. The call
  without a body must keep working: `ValidationPipe` turns a missing body into
  an empty DTO. Sending again after requested changes without a contact keeps
  the saved one.
- `contactPhone` of a request defaults to the account phone and is checked with
  `normalizeUkrainianPhone`. For a signed-in customer without a phone it stays
  `null`.
- `CustomRequestsService.create` spreads the DTO into the insert (`...values`).
  Take the contact fields out and add the normalized ones.
- When a method is sent, save the choice on the customer in the same
  transaction. `saveAsDefault` stays only about the address.
- `OrdersService.contactColumns` and `createCustomOrder` pass the normalized
  contact on.
- `accept` uses the request's `contactPhone` before the account phone when the
  body has none. `accept` computes the phone before it loads the request, so
  move that step into the transaction.

### Responses

- Customer: their own fields in orders, requests, print requests, and
  `GET /customers/me`.
- Admin: the order list and details, custom requests, print requests, and
  customers. `AdminPrintRequestDto` also gets `customer { id, phone,
  firstName, lastName }`; keep `customerId`. Join the customer in `page` and
  `load` of `print.requests.service.ts`, not in a query per row.
- The order search `q` also looks in `contact_value`, with a leading `@`
  removed from the search text.

### Tests

Unit: every rule above, including `@name`, `https://t.me/name?x=1`,
`t.me/+380501112233`, names of 4, 5, 32, and 33 characters, and the username
with digits. E2e: every route with every method; a wrong value; a value without
a method; `submit` without a body; the copy from the request and its
replacement; a later profile change does not change the order; old rows with
`null`; search by username; another customer gets `404`.

**Docs.** Swagger, `docs/modules/orders.md`, `custom.requests.md`, `prints.md`,
`customers.md`, `docs/frontend.md` (link formats from the plan's table; the
value is saved without `@` and `+`).

---

## U19. Ordering without signing in

**Status: done.**

A guest is an anonymous Supabase user with a real id, created by the Next.js
server. `SupabaseService.getUser()` already returns `is_anonymous`, and
`AuthGuard` lets guests in, so all present ownership checks work.

### Schema (migration 0019)

`customers`:

- `is_guest` boolean, not null, default `false`;
- `merged_into_id` uuid, nullable, references `customers`,
  `on delete set null`;
- `merged_at` timestamp, nullable;
- `claim_failures` integer, not null, default 0, and `claim_failures_since`
  timestamp, nullable.

`GET /customers/me` returns the raw row: add `isGuest` to `CustomerDto` and
leave the other four out of every response. The admin list and details use
`getTableColumns(customers)` and need the same care.

### Who may do what

`CustomersService.ensure()`: insert `is_guest` from `user.is_anonymous ===
true`. On conflict set it to `customers.is_guest and excluded.is_guest`, so a
guest who adds a phone to the same user becomes a customer, and an older token
cannot turn a customer back into a guest. If `merged_into_id` is set, answer
`409` `This guest session was moved to an account; sign in again`. Otherwise a
guest token, which stays valid for a while, could add data nobody sees. Cart
`update` and `remove` and the request edits do not call `ensure`; after a merge
they find no rows and answer `404`.

**New** `src/shared/guards/registered.customer.guard.ts`, like `AdminGuard`:
`403` `Sign in to use this feature` for `is_anonymous`.

| Routes | Guest |
| ------ | ----- |
| cart, orders, payments, model approval, order files | own only |
| custom requests, print requests, print files, uploads, messages | own only |
| `/delivery/*`, `GET /customers/me` | yes |
| `/customers/me/favorites` (all three routes) | `403` |
| `PATCH /customers/me` | `403` |
| `POST /customers/me/merge-guest`, `.../claim-order` | `403` |
| admin routes | `403` already, guests have no role |

Go through every controller once more when adding the guard, and test each row.
Files and uploads need no policy change: the API checks ownership and uses
signed addresses. The owner should still confirm that the Supabase project has
no policies that give `authenticated` users direct access, because guests have
that role too.

### Phone of a guest

`OrdersService.contactPhone()` already answers `400` without a valid phone,
which covers checkout and accepting a proposal. Do the same for a guest when
creating a custom request and in `submit` of a print request. A draft print
request, a cart, and an upload need no phone.

### Merging: `POST /customers/me/merge-guest`

Body `{ guestAccessToken: string }`. The answer is the same as
`GET /customers/me`.

1. Verify the token with `SupabaseService.getUser`. A token that is invalid,
   expired, not anonymous, or the caller's own is `400` with one message.
   Never accept an id, and never log the token.
2. In one transaction: `ensure` the account, then lock both customer rows
   `for('update')` in the order of their ids. A guest without a row has nothing
   to move: answer normally.
3. Already merged into this account: answer normally. Into another: `409`.
4. Move to the account:

   | Table | Column |
   | ----- | ------ |
   | `orders`, `custom_requests`, `print_requests`, `print_files` | `customer_id` |
   | `messages` | `author_id` |
   | `order_status_history` | `changed_by` |
   | `cart_items` | `customer_id`, see below |

5. Cart lines with the same product, options (in any order), and engraving are
   added together, up to `MAX_LINE_QUANTITY`. Move `sameIds` out of
   `cart.service.ts` to share it. Other lines are moved.
6. Copy the remembered contact and the address only into empty fields of the
   account.
7. Set `merged_into_id` and `merged_at` on the guest row and keep the row.

**Uploads.** Images sent as a guest are in `custom-requests/<guest id>/`. A form
filled in before signing in and sent after it would be rejected by
`isOwnedAsset`. **New** `customerUploadFolders(...)` returns the customer's own
folder and those of guests merged into them. Use it in both places that check
customer images: `custom.requests.service.ts` and `messages.service.ts`. New
uploads go only to the own folder.

### Claiming: `POST /customers/me/claim-order`

Body `{ number: string }`, for example `GR-1042` or `1042`. The answer is the
order.

1. Read it with `parseOrderReference`; another format is `400`.
2. The order must belong to a customer with `is_guest`, and its
   `contactPhone` must equal the account phone from the token. A store prefix
   must match the store. Otherwise one `404` `Order not found` for every
   reason, so that order numbers cannot be explored. An order that already
   belongs to the caller is returned.
3. Five failures within an hour lead to `429`, also for a correct number. Count
   in the new columns with the customer row locked. **The failure must be saved
   before the `404`**: an exception thrown inside the transaction would roll
   the counter back. Return the result from the transaction and throw after it.
   A success resets the counter.
4. Move the order; the custom and print requests with this `order_id`; their
   files (`print_request_items.file_id` and `labSpecification.sourceFile.id`);
   and the guest's `messages.author_id` and `order_status_history.changed_by`
   for exactly these conversations and this order. Everything else stays with
   the guest.

Write step 4 of both routes as helpers in a **new**
`src/modules/customers/customer.merge.ts`. Put the claim controller and its
service method into the orders module, under the same address: `OrdersModule`
imports `CustomersModule`, so the other way round would be a circular import.

### Staff

- `isGuest` in the customer of orders, custom requests, and print requests, in
  the order list, and in the customer list and details. The order list query
  does not join customers yet.
- Guests merged into an account are hidden from the customer list. The
  dashboard's `customers` counts only customers that are not guests.
- `GET /orders?holdsStock=true`: `pending_payment`, `paid_amount = 0`, and
  an item with `from_stock`. `createdAt` gives the age. Staff cancel with the
  present status route, which returns the piece. Nothing cancels orders
  automatically.

### Nightly cleanup

**New** `src/modules/customers/guest.cleanup.service.ts` with a daily `@Cron`
at 03:15 (`guest-cleanup`, `Europe/Kyiv`): before the print file cleanup at
03:30, which then removes files left without an owner. The method is
`cleanup(now = new Date())`, like the other jobs, and takes at most 500 guests
a run.

1. Choose guests whose last activity is more than 30 days ago: the newest of
   `customers.updated_at` and the dates of their cart lines, print requests,
   and print files. Do not use only the creation date, or a guest who came back
   yesterday would lose the cart.
2. Only without orders, custom requests, and print requests other than
   `draft`. A merged guest has none and is removed 30 days after `merged_at`.
3. Repeat these conditions in the `DELETE ... RETURNING` itself. Several
   running copies and an order made at that moment are then safe. The cart and
   drafts are deleted by the database.
4. For each deleted guest that was **not** merged (`merged_at` is null), delete
   the Cloudinary folder `custom-requests/<id>`, but only if no
   `custom_requests.reference_images`, `messages.attachments`, or
   `order_items.image_url` still uses it. After a claim the request belongs to
   an account, while its images are still in the guest's folder; without this
   check they would be lost. For merged guests keep the images.
5. Delete the Supabase user with the admin API (`auth.admin.deleteUser`) in a
   **new** `SupabaseAdminService` with `SUPABASE_SECRET_KEY`; "not found"
   counts as done. Without the key, log once and skip. Then go through
   `auth.admin.listUsers` page by page and delete anonymous users older than 30
   days without a `customers` row: guests who saved nothing, and those whose
   deletion failed before.
6. One failed guest must not stop the others. Log counts, not ids or phones.

How Cloudinary deletes by folder must be checked in its documentation; it was
not verified here.

### Tests

Add to `USERS` in `test/support/test.app.ts` a `guest` and an `otherGuest`
with `is_anonymous: true` and no phone (the `user()` helper requires one), and
replace `SupabaseAdminService` with a fake there. **New**
`test/guests.e2e.spec.ts`:

- every row of the table above, and another guest's data (`404`);
- checkout and each request with and without a phone;
- merging: each moved table, equal and different cart lines, the limit of 10, a
  second call, a customer's token, the own token, an invalid one, an image
  uploaded before and sent after, and a write with the old token;
- claiming: correct, another phone, an unknown number, a customer's order, the
  sixth attempt, after an hour, and moved files and messages;
- cleanup with a given `now`: 29 and 31 days, recent activity in an old cart, a
  draft, an order, a merged guest, and the images of a claimed request;
- the stock filter and `isGuest` in every admin answer.

Unit: merging cart lines, and `ensure` (a guest becomes a customer, not back).

**Docs.** Swagger; `docs/modules/customers.md`, `orders.md`, `favorites.md`,
`custom.requests.md`, `prints.md`; `docs/architecture.md` (sign-in, jobs, who
may call what); README (the owner's Supabase steps from the plan).
`docs/frontend.md`: "Ask them to sign in when they add to the cart" is no
longer true; describe when a guest is created, that the guest's token must be
kept through signing in and sent to `merge-guest` right after, and the `403`,
`409`, and `429` answers.

**For the owner.** The offer (section 3) and the privacy page of U7 must
mention guests and the 30 days.

---

## U14. Proposal images

**Status: done.**

1. `custom_proposals.images`: jsonb `ImageAsset[]`, not null, default `[]`
   (migration 0020).
2. `CreateProposalDto.images?: ImageAssetDto[]`, at most 5, for both stores.
   `CustomProposalDto.images`, always a list, set in `toProposalDto`.
3. Add `proposals` to `ADMIN_UPLOAD_FOLDERS` in `upload.signature.dto.ts`.
4. In `createProposal` accept an image only if it is in that folder
   (`isOwnedAsset(image, cloudinary.folder('proposals'))`) or is one of this
   request's `referenceImages`, compared by `publicId` and `url`; otherwise
   `400`. The second case is for staff who add a picture from the request.
5. Each version keeps its own images. A new version without `images` has none;
   nothing is copied. Never delete the uploads of an earlier version.
6. In `accept()`, the image of the order item is the request's cover (U17),
   and if the request has no images, the first image of the proposal.

**Tests.** With and without images, for both stores; 5 and 6; an image from
another folder and from another request; one from this request; a second version
(the first one unchanged); the customer sees them, another customer gets `404`;
the order item image in both cases; the upload signature for `proposals`.

**Docs.** Swagger, `docs/modules/custom.requests.md`, `media.md`,
`docs/frontend.md`.

---

## Decisions beyond the plan

The plan leaves these open. The instructions above use the following; the owner
can change any of them before the issue is started.

| Issue | Decision |
| ----- | -------- |
| U23 | `made_to_order` products can also have ready pieces; `in_stock` products are sold only while they last |
| U23 | Old stock numbers of made-to-order products are not moved, because they were never used |
| U23 | A ready piece shows 0 production days, plus the engraving time |
| U23 | An option used by a ready piece cannot be removed until the stock is changed |
| U17 | The cover is returned as `coverImage`, so the frontend does not repeat the rule |
| U18 | Requests also save `contactPhone`; U19 requires it |
| U19 | Guests are removed 30 days after their last activity, not after they were created |
| U19 | Claiming: five failed attempts an hour |
| U19 | The dashboard customer count leaves guests out |
| U14 | Without request images, the order shows the proposal's first image |

The Cloudinary endpoints and limits (U21, U19) were checked in its
documentation: sizes are read for up to 100 images a call, a folder is deleted
by prefix up to 1 000 images a call, and the free plan allows 500 calls an hour.

Still not verified, because the Supabase documentation does not settle it:
whether guests count toward the paid monthly users, and whether the Turnstile
check also covers requests for a phone code (U19, the owner's setup).
