# Plan: payment with metal, model files of jewelry requests, metal weight from a model

Status: backend and frontend done on 21 December 2026.
Migration `0022_metal_payment_model_files` is not applied yet. The owner
accepted the [decisions](#decisions) on the same day. Final behavior is
described in the module documentation: [pricing](modules/pricing.md),
[payments](modules/payments.md), and
[custom requests](modules/custom.requests.md).

The owner asked for three things:

1. Some customers pay with their own metal, for the work and for the piece.
2. A customer who orders custom jewelry can add an STL file.
3. The calculator measures the volume of a model and says how much metal the
   piece needs.

## What exists now

| Need                     | Already there                                                                          | Missing                                                       |
| ------------------------ | -------------------------------------------------------------------------------------- | ------------------------------------------------------------- |
| Metal of the customer    | `clientMetal` in the calculator: the piece is made **from** the customer's metal       | Metal as money: a value that lowers what is left to pay       |
| Recording it in an order | `POST /api/orders/:orderId/payments` with an amount and a note                         | What the metal was, how much it weighed, how it was valued    |
| STL from a customer      | Signed uploads, measuring, downloads for staff; used by Gripr Lab                      | Gripr requests do not take files                              |
| Volume of a model        | `volumeMl` (1 ml = 1 cm³), size, and warnings of every uploaded STL, OBJ, 3MF, and ZIP | Upload from the calculator, metal density, weight from volume |

The upload and the parsers are reused. No second parser or bucket is needed.

## Decisions

| #   | Question                                       | Answer                                                                                                              | State    |
| --- | ---------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- | -------- |
| 1   | Does paying with metal change the price?       | No. The price, margin, and tax are calculated as always; the metal covers a part of it                              | accepted |
| 2   | How is the metal valued?                       | Weight × fineness × market price of the pure metal, minus a deduction for refining and risk                         | accepted |
| 3   | How big is the deduction?                      | 10%, in the pricing settings                                                                                        | accepted |
| 4   | Can staff set another value?                   | Yes, by hand for every row; the automatic value stays visible                                                       | accepted |
| 5   | When is it recorded in the order?              | After staff have weighed and tested the metal. What the customer writes is only an estimate                         | accepted |
| 6   | What if the metal is worth more than the debt? | The order takes only what is left to pay. The calculator shows the excess; staff agree with the customer what to do | accepted |
| 7   | How many files can a jewelry request have?     | Up to 5, STL, OBJ, 3MF, ZIP, or STEP, 50 MB each                                                                    | accepted |
| 8   | Is the weight from the model the finished one? | Yes. The loss (10%) is then added by the existing calculation to get the metal to buy                               | accepted |

Accounting is outside this plan: the owner should ask the accountant how to
document metal taken from customers and which receipt such an order needs. The
API does not issue fiscal receipts for it, as for other manual payments.

## Two different uses of the customer's metal

They must not be mixed for the same grams, or the customer is credited twice.

| Case                                        | Calculator             | Effect                                                        |
| ------------------------------------------- | ---------------------- | ------------------------------------------------------------- |
| The piece is cast from the customer's metal | `clientMetal` (exists) | No metal purchase and no metal margin: the **price** is lower |
| The customer gives metal instead of money   | `metalPayments` (new)  | The price is the same; the **amount left to pay** is lower    |
| The customer brings more than is needed     | both                   | `clientMetal`, and only the surplus goes to `metalPayments`   |

Example of the last case: the customer brings 10 g and the piece needs
4.44 g, so 5.56 g can pay for the work.

## B1. Value of the metal

New pure file `src/modules/pricing/pricing.metal.value.ts` with unit tests:

```text
pureGrams = weightGrams × fineness / 1000
market    = pureGrams × purePricePerGram(family)
automatic = round(market × (1 − metalPaymentDeduction))
value     = manualValue ?? automatic
```

Example with gold at 5,315 UAH per pure gram (NBU, 21 December 2026):

| Step                    | How           |        UAH |
| ----------------------- | ------------- | ---------: |
| Pure gold in 5 g of 585 | 5 × 0.585     |    2.925 g |
| Market value            | 2.925 × 5,315 |     15,546 |
| Value after 10%         | 15,546 × 0.9  | **13,992** |

A ring for 50,600 then leaves 36,608 to pay.

- `metalPaymentDeduction` (fraction, 0 to 0.9, default 0.1) goes to
  `PricingSettings`, its DTO, and the defaults. Stored settings without it get
  the default through `mergeSettings`.
- A row is `{ family, fineness, weightGrams, manualValue? }`. The fineness is a
  number (1 to 1000), not a `metalId`: customers bring old alloys, such as 583
  or 500, that the catalog does not have.
- `other` has no market price and neither does a family without a rate. Such
  a row needs `manualValue`; without it the value is `null` with a reason, never 0.
- Do not use `alloyPricePerGram`: it includes the supplier markup, so the shop
  would overpay.

## B2. Payment with metal in the calculator

`CalculatePriceDto` gets `metalPayments` (0 to 10 rows, default empty). The
answer gets `metalPayment`, `null` without rows:

- `rows`: the input, `pureGrams`, `marketValue`, `automaticValue`, `value`,
  and `manual`;
- `total`: the sum of the values, `null` while a row has none;
- `applied`: at most `project.totalPrice` (the piece and the 3D model);
- `remaining`: `project.totalPrice − applied`;
- `excess`: `total − applied`;
- `stages`: the payments of the project with the metal taken off in order,
  first the 3D model prepayment. This is how orders count payments too;
- `steps`: `metalPaymentValue` (one per row) and `metalPaymentRemaining`, in
  the same form as the other calculation steps.

`item`, `model`, and `project` do not change, so all margins stay as they are.
Add a unit test that proves it.

`POST /api/pricing/metal-value` (admin) values rows without a full
calculation. The order page uses it for a preview.

## B3. Payment with metal in an order

- `PAYMENT_TYPES` gets `metal`; `payments` gets a nullable `jsonb` column
  `metal`: the valued rows, `deduction`, and the pure prices used. It is a
  snapshot: later rates or settings do not change it.
- `POST /api/orders/:orderId/payments/metal` (admin, `201`) with
  `{ "rows", "amount"?, "note"? }`. The server values the rows itself and
  never trusts a value from the browser, except the explicit `manualValue`.
  `amount` is the part to use and defaults to the smaller of the value and the
  debt.
- `409`: the order is cancelled or refunded, nothing is left to pay, or
  `amount` is above the debt. `400`: a row has no value, or `amount` is above
  the value of the metal. Check these after `orders.lock`, in the same transaction.
- Then it follows `recordManual`: insert a `success` payment without a
  provider and call `applyPayment`. Prepayment stages, order statuses, and
  `nextPayment` work without changes, because they only read `paidAmount`.
- Only Gripr orders take metal; a Gripr Lab order answers `400`.
- Customer order responses show the payment with its type, amount, family,
  fineness, and weight. The market price, the deduction, and the note stay in
  the admin response.
- Dashboard (`dashboard.service.ts`): revenue sums every successful payment,
  so metal would look like money in the bank. Keep the total and add
  `metal` (all time and last 30 days) next to it.
- An online payment page opened before the metal was recorded still asks for
  the old amount. The same is true of manual payments today; document it.

A metal payment cannot be undone, like a manual payment today. That is
why it is recorded only after weighing.

## B4. Payment with metal in a request

`custom_requests` gets a nullable `jsonb` column `metal_offer`, sent as
`metalOffer` by the customer for the Gripr store (`400` for the Lab):

- `use`: `payment` (instead of money), `piece` (make the piece from it), or
  `advice` (the customer does not know);
- `items` (1 to 5): `family`, `fineness` (or `null` when unknown),
  `weightGrams` (or `null`), and `description`, up to 200 characters.

It is only information for staff. It gives no price to the customer, so no
rate or deduction is visible before the metal is tested. Staff take the rows
into the calculator and the proposal.

## B5. Model files of a jewelry request

- `custom_requests` gets `model_files`, a `jsonb` list of
  `{ id, name }`, default `[]`. The body takes `modelFileIds` (up to 5,
  unique). Each must be the customer's own file and not `uploading` or
  `failed` (`400`). A Lab request keeps `labSpecification.sourceFileId`, and
  `modelFileIds` answers `400` there.
- The upload is the existing one: `POST /api/customers/me/print-files`, the
  signed `PUT`, and `complete`. Guests can use it like the Lab form.
- Admin responses add the state of each file: `status`, `volumeMl`, `sizeMm`,
  `isWatertight`, `warnings`, and `sizeBytes`, read in one query for the whole
  page. A deleted file stays in the list with `status: null`. Staff download it
  with the existing `GET /api/print-files/:id/download`.
- The proposal does not get files; it already has images.

Three places know only the Lab file today. Each one loses the customer's STL
if it is forgotten:

1. `customRequestUses` in `print.files.service.ts` protects files from the
   nightly cleanup (30 days) and from deletion by the customer. Add
   `modelFiles @> [{"id": …}]`.
2. `customer.merge.ts`, claiming a guest order: moves only
   `labSpecification.sourceFile`. Add the ids of `modelFiles`.
3. The documentation of both rules in `prints.md` and `orders.md`.

`exceeds_build_volume` is about the resin printer of the Lab. Leave it out of
jewelry responses.

## B6. Metal weight from the model

### Density

`MetalPricingProfile` gets `densityGPerCm3: number | null` (0.5 to 25).
`null` calculates it from the family and the fineness:

```text
density = 1 / (f / pure + (1 − f) / other),   f = fineness / 1000
```

| Family    | Pure metal | Other part of the alloy | Result                    |
| --------- | ---------: | ----------------------: | ------------------------- |
| gold      |      19.30 |                    9.50 | 585: 13.5; 750: 15.3      |
| silver    |      10.49 |                    8.96 | 925: 10.4                 |
| platinum  |      21.45 |                   12.40 | 950: 20.7                 |
| palladium |      12.02 |                   12.40 | 950: 12.0                 |
| other     |            |                         | unknown: enter it by hand |

These are estimates: the real density depends on the recipe, and white and
yellow gold of one fineness differ. Staff should enter the value of their
casting supplier in the metal's profile.

### Calculation

New pure file `src/modules/pricing/pricing.volume.ts` with unit tests:

```text
weight   = volumeCm3 × density
purchase = weight / (1 − lossRate)
```

Example: a 0.3 cm³ ring in gold 585 weighs 0.3 × 13.5 = 4.05 g, and
4.05 / 0.9 = 4.5 g must be bought.

- `CalculatePriceDto` gets `modelVolumeCm3` (above 0, up to 1,000,
  optional), and `weightGrams` becomes optional. An entered weight always wins.
  Without it the weight comes from the volume. Neither, or a volume without a
  density (no metal, or an unknown one), answers `400`.
- The answer gets `volumeWeight`, `null` without a volume: `volumeCm3`,
  `densityGPerCm3`, `densityIsDefault`, `weightGrams`, and
  `purchaseWeightGrams`. With an entered weight it still comes back, so staff
  can compare the two.
- A step `volumeWeight` goes before `purchaseWeight` when the weight comes from
  the volume.
- `GET /api/pricing/metals` returns the density and whether it is the default.
- `waxPrintCost` already uses the volume in cm³. The frontend fills the
  quantity of the wax print with the same number; the API does not change.

### Upload from the calculator

- `POST /api/print-files` requires a `productId` of a Lab product today. Make
  it optional: without it the file is a temporary staff file without an owner,
  stored under `calculator/<id>.<ext>`.
- The cleanup deletes files without an owner every night, including one
  uploaded a minute before 03:30. Require 24 hours since `createdAt` for them.
- Files from requests and products are used through the existing
  `GET /api/print-files/:id`.
- STEP files cannot be measured: staff enter the volume by hand.

### When the volume is wrong

The frontend must show these next to the result, so the fields must be there:

- `not_watertight`: the volume is rough;
- `small_model`: the file may be in centimetres or inches, which makes the
  volume wrong by 1,000 or 16,387 times. `sizeMm` lets staff check it;
- models drawn with stones, supports, or sprues weigh more than the piece. The
  API cannot see that; write it as a hint.

## Migration

One migration, `npm run db:generate`, after `0021_stone_multiplier`:
`metal` in `payment_type`, `payments.metal`, `custom_requests.metal_offer`,
and `custom_requests.model_files`. A new enum value cannot be used in the
transaction that adds it, so the migration must not write rows with it.

## Tests

- Unit: metal value (every family, a manual value, no rate, rounding), its use
  in the calculator (margins unchanged, order of the stages, excess), density
  (the table above, a saved value, `other`), weight from volume, and steps.
- e2e payments: a metal payment covers a stage and moves the order; partial and
  full; more than the debt; a closed order; a Lab order; a customer gets `403`;
  the customer response has no market price or deduction.
- e2e requests: files are stored and returned; another customer's file, a
  sixth file, and an unfinished upload answer `400`; the cleanup keeps the
  files of an open request and removes them 30 days after its order closed;
  claiming a guest order moves them; the metal offer.
- e2e pricing: a volume without a weight, an entered weight with a volume, no
  density, and the metal value route.
- e2e print files: an upload without a product, and its cleanup after 24
  hours but not before.
- e2e dashboard: metal is shown next to the total.

## Documentation

`docs/modules/pricing.md`, `payments.md`, `orders.md`, `custom.requests.md`,
`prints.md`, the dashboard section, and `docs/frontend.md`. Swagger comes from
the DTOs. Set the status at the top of this file when the backend is done.

## What the frontend will show

Detailed instructions come after the backend. In short:

- **Calculator**: "Model" (upload an STL or enter cm³; size, warnings, weight,
  and metal to buy) and "Payment with metal" (rows, value, left to pay). With
  "customer's metal" switched on it offers only the surplus.
- **Pricing settings and metals**: the deduction, and the density per metal.
- **Order page (staff)**: "Payment with metal" next to the manual payment, with a
  preview. The customer sees it in the list of payments.
- **Custom request form**: files with the existing uploader of the Lab, and the
  question about the customer's own metal.
- **Request page (staff)**: files with volume and download, a button that opens
  the calculator with the file, and the metal offer.
