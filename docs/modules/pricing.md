# Pricing module

The workshop price calculator, based on the owner's pricing sheet
(КАЛЬКУЛЯТОР_ПРОФІ). It calculates one-off items and 3D models for staff,
keeps NBU metal rates, and keeps auto-priced catalog products and metal
prices in sync. All routes are admin-only. Money is in kopiykas, rates are
fractions (`0.06` = 6%).

## Calculation

`src/modules/pricing/pricing.engine.ts` is a pure implementation of the
sheet. Every price line has a protected cost, a customer price, and a
discount base, so a discount reduces only margins, never the metal purchase,
the metal buffer, casting, delivery, the pay of the people doing the work, or
the minimum price of a stone.

Metal and stones use a **sliding margin** (`pricing.sliding.ts`): every part of
the cost has its own multiplier, like the brackets of a progressive tax. Cheap
items get a high multiplier, expensive ones a low one, and a higher cost never
gives a lower price. For example, a stone bought for 15,000 UAH is sold for
50 × 30 + 450 × 5 + 14,500 × 2 = 32,750 UAH.

- Metal: purchased weight = finished weight / (1 − loss). Alloy price per
  gram = pure metal price × fineness / 1000 (+ ligature for the rest) × (1 +
  supplier markup). The scenario adds a metal buffer. The metal margin per
  finished gram is the override of the calculation, else the fixed margin of
  the metal, else the sliding margin on the alloy price per gram
  (`metalTiers`). It depends on the price per gram and not on the weight,
  because the storefront charges size changes per gram.
- Casting: tariff per gram = pure metal price × spot share + fixed part; the
  customer price is the tariff × (1 + casting markup), rounded up to 5 UAH,
  × purchased weight × (1 + scenario external markup).
- Services (wax print by volume tiers in USD per cm³, rubber moulds,
  coatings, engraving, other) use presets from the settings or entered
  amounts; outside contractors get the external markup.
- Stones: the sliding margin (`stoneTiers`) on the cost of the whole row
  (quantity × purchase price), so pavé does not get the top multiplier for
  every stone. The price is at least cost × `stoneMinMultiplier` (2, for the
  risk of damage), also after a discount. A hand-entered `stoneMultiplier` of
  the row replaces the result and may be below the minimum. Setting per stone = rate by
  setting type and metal family × cut factor × size factor, and 20% more
  (`clientStoneRisk`) for a customer's own stone; the setter's pay
  is the protected cost and the owner keeps the rest as pay.
- Fittings: cost × (1 + fittings markup) unless a price is entered.
- Jewelry work: hours × the owner's rate (by metal, basic or complex work)
  or the hired jeweler's rate plus the business share per hour, × (1 +
  markup), at least the metal's minimum work price.
- Delivery, packaging, consumables; overhead (share of direct costs) and risk
  reserve (share of material costs) by scenario; extra profit; a top-up to
  the minimum business profit.
- Final price = (sum × (1 + urgency)) / (1 − tax − payment fee), rounded up
  to the rounding step (100 UAH). Business profit = final − tax − fee − costs
  − the owner's pay; the margin status is `critical` (< 20%), `acceptable`
  (< 30%), `good` (< 40%), or `strong`.
- 3D model: hours × the designer's rate (+ business share for hired
  designers) × (1 + markup), at least the minimum price, plus paid revisions
  beyond the free ones, grossed up for tax and fee.
- The project combines both into four payments: model prepayment and
  remainder, item prepayment and remainder.

Scenarios (`minimal`, `recommended`, `safe`) set the metal buffer, external
markup, overhead, and risk. Item overrides replace the alloy price per gram,
margin per gram, loss, scenario rates, rounding step, or minimum profit for
one calculation.

### Metal weight from a model

`pricing.volume.ts` turns the volume of a 3D model into metal: weight =
volume in cm³ × density, and the metal to buy adds the loss. The density is
`densityGPerCm3` of the metal's profile, else an estimate from the fineness
(gold 585: 13.5, gold 750: 15.3, silver 925: 10.4, platinum 950: 20.7). `other`
metals have no estimate. The real density depends on the recipe, so staff
should enter the one of their casting supplier.

The calculator takes `modelVolumeCm3` next to `weightGrams`. An entered weight
always wins; without it the weight comes from the volume. `400` when there is
neither, or when the density is unknown. `volumeWeight` returns the volume,
the density (`densityIsDefault` marks the estimate), and both weights, also
next to an entered weight, to compare them. Volumes of files come from
[model files](prints.md#model-files), where `volumeMl` equals cm³. A model drawn
with stones, supports, or sprues weighs more than the piece.

### Payment with the customer's metal

`pricing.metal.value.ts` values metal that a customer gives instead of money:

```text
market = weight × fineness / 1000 × market price of the pure metal
value  = manualValue ?? market × (1 − metalPaymentDeduction)
```

- 5 g of gold 585 at 5,315 UAH per pure gram is worth 15,546 UAH, credited as
  13,992 UAH with the default deduction of 10%.
- Rows take any fineness, so old alloys such as 583 work. A metal without a
  market rate has `value: null` until staff enter `manualValue`.
- `metalPayments` of the calculator never change the price, the margins, or
  `project`. `metalPayment` returns the valued rows, `applied`, `remaining`,
  `excess` (metal worth more than the price), the payment `stages` after the
  metal, which covers the first ones first, and its own `steps`. The amounts
  are `null` while a row has no value.

This is different from `clientMetal`, where the piece itself is made from the
customer's metal and the price has no metal in it. The same grams must not be
used for both; when a customer brings more than the piece needs, only the rest
is a payment. Orders record it as a [metal payment](payments.md#payment-with-metal).

### Margins and steps

`ItemResult` explains the price to staff:

- `parts`: cost, price after the discount, the owner's pay, profit, margin
  (profit / price), and multiplier (price / cost) of every part. The three
  metal lines are one part; `urgency` and `rounding` are parts without a
  cost. These amounts are before tax and the payment fee, so compare them with
  `marginBeforeTax` and not with `margin`, which is a share of the final
  price. The profits add up to `businessProfit`.
- `stoneRows`: the same for every row of stones without setting, with
  `automaticPrice`, `manual`, and `belowMinimum`.
- `steps` (`pricing.steps.ts`, also in `ModelResult`): every step in order
  with its `inputs`, `result`, the used `tiers` of a sliding margin, the
  `reason` (`calculated`, `sliding`, `fixed`, `override`, `minimum`,
  `notNeeded`, `clientOwned`), and the `automatic` value that a fixed or
  hand-entered one replaced. The steps of one `line` add up to its price. The
  engine records them from the values it calculates with; they carry keys and
  numbers, and the frontend holds the texts.

Two places where the sheet itself is inconsistent are resolved on purpose:
the platinum casting fixed part is 80 UAH/g (the sheet converts a UAH amount
as USD), and outside services use the scenario external markup (the sheet
references an empty cell).

## Settings

- `GET /api/pricing/settings`
- `PUT /api/pricing/settings` replaces them and reprices auto-priced products.

One row (`pricing_settings.id = 'default'`) stores tax and fee rates, loss,
rounding, minimum profit, the default scenario and scenario rates, markups,
`stoneTiers`, `stoneMinMultiplier`, `metalTiers`, `metalPaymentDeduction` (0 to
0.9; 0.1 when omitted),
jeweler and 3D modeling rates, delivery/packaging/consumables defaults,
setting rates, cut and size factors, wax print tiers, and service presets.
Stored values are merged over the defaults from the sheet
(`pricing.settings.ts`), so new parameters get a value.

Tiers are 1 to 10 rows of `{ upTo, multiplier }`: `upTo` in kopiykas grows
from row to row and is `null` only in the last one, and `multiplier` is from
1 to 100.

## Market rates

- `GET /api/pricing/market-rates` lists `USD`, `XAU`, `XAG`, `XPT`, `XPD`.
- `POST /api/pricing/market-rates/refresh` fetches NBU rates now (`502` when
  NBU is unavailable).
- `PUT /api/pricing/market-rates/:code` with `{ "manualRate": number | null }`
  sets or clears a manual rate.

Rates are UAH per troy ounce for metals and UAH per dollar. The effective
rate is the manual rate, else the last NBU rate; the settings `usdRate` is the
fallback for USD. A job at 06:00 Europe/Kyiv fetches NBU rates and reprices.
Every rate change reprices auto-priced products and refreshes the card
prices of print-priced Lab products.

`readUsdRate` (`usd.rate.ts`, also `ProductPricingService.usdRate`) returns
the effective USD rate (manual, else NBU, else the settings `usdRate`); the
[prints](prints.md) module uses it to convert printer prices bought in USD.

## Metals

- `GET /api/pricing/metals`
- `PUT /api/pricing/metals/:id/profile` saves the metal's tariffs.
- `DELETE /api/pricing/metals/:id/profile` returns to the family defaults.

A metal profile holds an optional fixed margin per gram (`marginPerGram`;
`null`, the default, uses the sliding margin), supplier markup, ligature price,
casting spot share and fixed part, owner work rates, minimum work prices,
`densityGPerCm3` (0.5 to 25; `null` estimates it), and `autoPricePerGram`. Without a saved profile the family defaults apply
(fineness is read from the purity, for example `585`). Responses include the
pure and alloy prices per gram, the margin per gram in use, the casting
tariff, the density in use, and
`suggestedPricePerGram`: the customer price of one more finished gram in the
default scenario. With `autoPricePerGram` on, the metal's catalog
`pricePerGram` follows that value on every reprice; it is off by default, so
hand-entered prices stay unchanged. Profiles are never exposed by storefront
endpoints.

## Calculator

- `POST /api/pricing/calculate` calculates an item (metal, client metal,
  weight or model volume, work, scenario, urgency, discount, services, stones,
  fittings, overrides), an optional 3D model, and payment with metal, and returns every line, the margins
  and [steps](#margins-and-steps), the effective parameters, profit
  analytics, and the payment plan.
- `POST /api/pricing/metal-value` with `{ "rows" }` values the customer's metal
  without a calculation, for example before recording it in an order.
- `POST /api/pricing/product-preview` prices an unsaved product editor state
  (`pricing`, `weightGrams`, `stones`, `optionGroups`) and returns the stored
  prices it would produce plus the full calculation per metal option.

## Auto-priced products

A product's `pricing` (see [catalog](catalog.md#automatic-pricing)) holds the
calculator inputs. In `auto` mode `product.price.plan.ts` splits the
calculated price into the parts the storefront quote adds up:

- each stone with a purchase price or setting type gets a unit price (its
  share of the row's sliding price or manual multiplier, setting, their overhead and risk share, urgency, tax, and fee); other stones
  keep their entered price;
- `basePrice` = the default metal's calculated price − its price per gram ×
  the default weight − calculated stones;
- each metal option value gets `priceDelta` = its own calculated price − its
  price per gram × weight − calculated stones − `basePrice`;
- each value of a `stone` group with a purchase price or setting type gets
  `priceDelta` = `stoneQuantity` × the stone unit price above (size from
  `stoneSizeMm`, setting price for the default metal's family), so the
  customer's choice of diamond, cubic zirconia, and so on changes the price
  by the cost of that stone; other stone choices keep their entered surcharge.

The default configuration then costs exactly the calculated price plus the
default stone choice of a required stone group, other metals cost their own
calculation, size weight changes are charged through the price per gram, and
other option surcharges stay on top. The preview returns stone choice
surcharges as `optionPrices` (`groupIndex`, `valueIndex`, `priceDelta`, and
`stone` with the margin of the stones). A metal without
a market price keeps being charged by its entered price per gram on top of
the calculated work (warning `missing_market_price`). Metal surcharges are
always planned with the metal's own price per gram, so a product-level
`pricePerGram` on a metal value changes that metal's price by the difference
× weight.

Auto-priced products are repriced on every product or option save, metal
change, settings change, rate change, and nightly with the rate refresh.
`manual` or `null` keeps hand-entered prices.
