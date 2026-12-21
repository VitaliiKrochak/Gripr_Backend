# Pricing plan: sliding margins and visible calculation steps

Status: backend and frontend done on 21 December 2026. Migration `0021_stone_multiplier` is not applied yet. "Now" in
this file means before the change. The owner accepted the sliding margin on 21 December 2026, with
at least ×2 on stones, manual changes, and a visible margin for every part;
see [decisions](#decisions). The final description of the backend is in
[pricing](modules/pricing.md).

Numbers were calculated on 21 December 2026 with the present engine, the NBU
rates of that day, and the built-in default settings. The test database has no
saved pricing settings or metal profiles, so the defaults are what works now.
All amounts are in UAH.

## The problem

1. The margin on metal is a fixed amount per gram, entered by hand for each
   metal. It does not follow the metal price.
2. One percentage for everything does not work either. ×30 is right for a
   10 UAH stone (300 UAH) and absurd for a 15,000 UAH diamond (450,000 UAH).
3. The calculator shows amounts, but not how or why they were calculated.

## How the price is calculated now

Example used below: a ring in yellow gold 585, 4 g, one round 2 mm diamond
bought for 15,000, prong setting, 2 hours of complex work by the owner,
"recommended" scenario.

| #   | Step                                  | How                                                   | Example                      | To the price |
| --- | ------------------------------------- | ----------------------------------------------------- | ---------------------------- | -----------: |
| 1   | Pure gold per gram                    | NBU ounce rate / 31.1035                              | 165,316 / 31.1035 = 5,315    |              |
| 2   | Alloy per gram                        | pure × fineness × (1 + 5% supplier)                   | 5,315 × 0.585 × 1.05 = 3,265 |              |
| 3   | Weight to buy                         | finished weight / (1 − 10% loss)                      | 4 / 0.9 = 4.44 g             |              |
| 4   | Metal                                 | weight to buy × alloy                                 | 4.44 × 3,265                 |       14,510 |
| 5   | Metal buffer                          | 2% of the metal                                       | 14,510 × 0.02                |          290 |
| 6   | **Metal margin**                      | **finished weight × fixed amount**                    | **4 × 1,500**                |    **6,000** |
| 7   | Casting                               | tariff + 25%, rounded up to 5, × weight to buy × 1.05 | 4.44 × 235 × 1.05            |        1,097 |
| 8   | **Stone**                             | **purchase price + 25%**                              | **15,000 × 1.25**            |   **18,750** |
| 9   | Setting                               | rate × cut × size                                     | 300 × 1 × 1                  |          300 |
| 10  | Work                                  | hours × rate × 1.7, not below the minimum             | 2 × 1,000 × 1.7              |        3,400 |
| 11  | Delivery, packaging, consumables      | fixed amounts                                         | 200 + 20 + 200               |          420 |
| 12  | Overhead                              | 2% of the costs except metal                          | 16,248 × 0.02                |          325 |
| 13  | Risk                                  | 3% of the material costs                              | 30,628 × 0.03                |          919 |
| 14  | Top-up to the minimum profit of 1,000 | not needed here                                       |                              |            0 |
| 15  | Sum                                   |                                                       |                              |       46,011 |
| 16  | Tax 6% and payment fee 3%             | sum / 0.91                                            | 50,561                       |              |
| 17  | Rounding                              | up to 100                                             |                              |   **50,600** |

Tax and the payment fee are taken from the final price, therefore the sum is
divided by 0.91 and not multiplied by 1.09.

### Where the fixed margin fails

| Metal        | Cost per gram | Fixed margin | Price is cost × |
| ------------ | ------------: | -----------: | --------------: |
| Silver 925   |            60 |          350 |            6.82 |
| Platinum 950 |         1,899 |        1,600 |            1.84 |
| Gold 585     |         3,265 |        1,500 |            1.46 |
| Gold 750     |         4,186 |        1,500 |            1.36 |

- The fixed amounts already imitate what the owner wants: cheap metal has a
  high multiplier, expensive metal a low one. But they are kept by hand.
- If gold rises by 50%, the multiplier for gold 585 falls from 1.46 to 1.31
  unless somebody edits the amount.
- Stones have one markup of 25%. A 10 UAH zirconia is sold for 12.50. The
  settings accept at most +1000% (×11), so ×30 cannot be entered at all.

## Options

"×N" below means price = cost × N. It is clearer than a percentage: ×2 is a
100% markup but a 50% margin, and ×30 is a 2,900% markup.

| Option                                                               | Cheap items | Expensive items   | Verdict                                                                                                                    |
| -------------------------------------------------------------------- | ----------- | ----------------- | -------------------------------------------------------------------------------------------------------------------------- |
| A. One multiplier                                                    | good        | far too expensive | no: this is the present problem                                                                                            |
| B. Price bands, one multiplier for the whole cost                    | good        | good              | no: the price falls at a band edge. With ×5 up to 1,000 and ×3 above, cost 1,000 sells for 5,000, but cost 1,001 for 3,003 |
| **C. Sliding margin: every part of the cost has its own multiplier** | good        | good              | **recommended**                                                                                                            |
| D. Smooth formula (a power curve)                                    | good        | good              | no: works, but is hard to explain and to adjust for one price range                                                        |
| E. One target margin for the whole piece                             | weak        | weak              | no: also marks up work and delivery, and has the same problem as A                                                         |

### Recommended: C, sliding margin

It works like a progressive tax. The first 50 UAH of the cost are multiplied
by 30, the next part by 5, the rest by 2. A higher cost always gives a higher
price, there are no jumps, and every step can be shown in the calculator.

Starting values:

| Stones: part of the cost |   × |     | Metal: part of the cost per gram |    × |
| ------------------------ | --: | --- | -------------------------------- | ---: |
| 0 to 50                  |  30 |     | 0 to 50                          |    8 |
| 50 to 500                |   5 |     | 50 to 500                        |    2 |
| above 500                |   2 |     | above 500                        | 1.25 |

**Stones are never sold below ×2**, because the risk of damaging one is high.
The last multiplier is 2, and a separate setting, "minimum stone multiplier"
(2), protects the price if somebody lowers the table later.

Example, a stone bought for 15,000:
50 × 30 + 450 × 5 + 14,500 × 2 = 1,500 + 2,250 + 29,000 = **32,750** (×2.18
overall).

| Stone cost | Now (×1.25) | ×30 for all | Sliding | Overall × |
| ---------: | ----------: | ----------: | ------: | --------: |
|         10 |       12.50 |         300 |     300 |        30 |
|        100 |         125 |       3,000 |   1,750 |      17.5 |
|        500 |         625 |      15,000 |   3,750 |       7.5 |
|      1,000 |       1,250 |      30,000 |   4,750 |      4.75 |
|      5,000 |       6,250 |     150,000 |  12,750 |      2.55 |
|     15,000 |      18,750 |     450,000 |  32,750 |      2.18 |
|     50,000 |      62,500 |   1,500,000 | 102,750 |      2.06 |
|    100,000 |     125,000 |   3,000,000 | 202,750 |      2.03 |

The metal values are chosen to keep today's prices for gold and silver:

| Metal        | Cost per gram | Now with margin | Sliding |
| ------------ | ------------: | --------------: | ------: |
| Silver 925   |            60 |             410 |     420 |
| Platinum 950 |         1,899 |           3,499 |   3,049 |
| Gold 585     |         3,265 |           4,765 |   4,756 |
| Gold 750     |         4,186 |           5,686 |   5,907 |

Platinum becomes 13% cheaper per gram. If that is not wanted, enter a fixed
margin for it.

Final prices of whole pieces, with work, tax, and fee:

| Piece                               |     Now | Sliding | Profit now | Profit sliding |
| ----------------------------------- | ------: | ------: | ---------: | -------------: |
| Silver 3 g, one zirconia for 10     |   2,800 |   3,200 |      1,339 |          1,703 |
| Silver 4 g, 30 zirconias for 5 each |  13,000 |  15,000 |      1,917 |          3,737 |
| Gold 585 3 g, no stones             |  21,600 |  21,600 |      5,742 |          5,742 |
| Gold 585 4 g, diamond for 15,000    |  50,600 |  66,000 |     11,454 |         25,468 |
| Gold 750 5 g, diamond for 100,000   | 186,100 | 272,800 |     34,989 |        113,886 |

Profit is after costs, tax, fee, and the owner's pay for work. It does not
subtract a stone that was really broken. The ×2 minimum makes pieces with an
expensive stone much dearer: the ring with the 100,000 diamond costs 47% more
than now. A manual multiplier is the way to lower one such piece.

### What the multiplier is applied to

- **Metal: the alloy cost per gram, not the whole metal cost of the piece.**
  The storefront charges a size change as price per gram × weight, so the
  price per gram must not depend on the weight. A 2 g and a 20 g gold piece
  therefore have the same multiplier.
- **Stones: the cost of the whole row (quantity × purchase price), not one
  stone.** Otherwise pavé becomes too expensive: 60 stones at 10 UAH would
  cost 60 × 300 = 18,000; by row they cost 3,950. Stones of different kinds
  are separate rows, each starting from the first part.

### Manual changes

Every automatic value can be replaced by hand. An empty field means automatic.

| Where                  | What                                                                               | Applies to                    |
| ---------------------- | ---------------------------------------------------------------------------------- | ----------------------------- |
| Settings               | both tables and the minimum stone multiplier                                       | everything                    |
| Metal                  | fixed margin per gram (exists)                                                     | one metal                     |
| Calculator and product | margin per gram (exists)                                                           | one piece                     |
| Calculator and product | **new:** multiplier of a stone row; the field also accepts a price and converts it | one stone row or stone choice |

A manual stone multiplier may be below ×2, because the owner enters it on
purpose; the calculator then shows a warning. The steps mark every manual
value and also show what the automatic one would be.

## Decisions

1. **Model: decided.** C, sliding margin.
2. **Stones: decided.** At least ×2. The first two parts (×30 to 50 UAH, ×5 to
   500 UAH) are starting values and can be changed in the settings.
3. **Manual changes: decided.** As in the table above.
4. **Margin of every part: decided.** The calculator shows cost, price,
   profit, margin, and multiplier for metal, every stone row, setting, work,
   casting, and the rest. These are before tax and the payment fee.
5. **Platinum.** Sliding like the other metals unless the owner objects.
6. **Customer's own stones: decided.** The ×2 covers only stones we sell. For a
   customer's stone we earn only the setting, and `clientStoneRisk` adds 20% to
   it for the risk (prong in gold: 300 UAH becomes 360 UAH). It is a share of
   the setting price, not of the stone's value. Migration
   `0023_client_stone_risk` changes saved settings that still have 0.

## Backend instructions

Follow [AGENTS.md](../AGENTS.md), [conventions.md](conventions.md), and the
rules in [update.backend.md](update.backend.md). Never commit. Settings and
metal profiles are JSON; only the manual stone multiplier needs a migration.

### B1. Sliding margin

1. `pricing.settings.ts`: add
   `MarginTier { upTo: number | null; multiplier: number }` (kopiykas, `null`
   is the last, open part), and `stoneTiers` and `metalTiers` to
   `PricingSettings` with the values above, and `stoneMinMultiplier: 2`. Remove
   `stoneMarkup`.
   `fittingsMarkup` and `castingMarkup` do not change.
2. `MetalPricingProfile.marginPerGram` becomes `number | null`: `null` (the new
   default for every family) uses `metalTiers`, a number keeps a fixed margin.
   Already saved profiles contain a number and so stay fixed.
3. `pricing.engine.ts`: add a pure `slidingPrice(cost, tiers)` that returns
   the total and the used parts (`from`, `upTo`, `multiplier`, `cost`,
   `price`). Zero cost gives zero.
4. Metal margin per finished gram = override, else the profile's fixed margin,
   else `slidingPrice(alloy) − alloy`, where `alloy` already includes an alloy
   price override. Use one helper in `calculateItem` and
   `marginalPricePerGram`, otherwise size changes are priced differently from
   the piece.
5. Stones, per row, with cost = quantity × purchase price: a manual
   `multiplier` gives cost × multiplier; otherwise the price is the larger of
   `slidingPrice(cost)` and cost × `stoneMinMultiplier`. Customer stones stay
   zero. The discount must not take a row below the minimum: its discount base
   is price − cost × `stoneMinMultiplier`, at least zero.
6. `product.price.plan.ts`: `stoneUnitPrice` must use the same row rule through
   one shared helper: the price of the row divided by its quantity. This covers stone choices
   too, through `stoneQuantity`.
7. Manual multiplier: a nullable `stoneMultiplier` (double precision, 0 to
   1000, `null` is automatic) on product stones and on option values, next to
   `settingCost` in `catalog.schema.ts`, with a generated migration. Carry it
   through the product DTOs, `product.structure.ts`, `PlanStone`,
   `PlanValue`, `CalculatorStoneDto`, and `previewProduct`. It is staff data
   and must not appear in storefront responses.
8. `pricing.settings.dto.ts`: validate 1 to 10 parts, `multiplier` from 1 to
   100, `upTo` strictly growing, and exactly one `null`, in last place. `stoneMinMultiplier` is from 1 to 100. Allow
   `null` for `marginPerGram` in the profile DTO. Update Swagger.
9. The present frontend sends `stoneMarkup` and no tiers, so saving the
   pricing settings fails with `400` until part 4. Release both together.

### B2. Calculation steps

The engine returns the steps, so the frontend never repeats a formula.

1. Add `steps: CalculationStep[]` to `ItemResult` and `ModelResult`:

   ```ts
   interface CalculationStep {
     key: StepKey; // 'purePrice', 'alloyPrice', 'purchaseWeight', 'metal', …
     line: ItemLineKey | null; // the price line it explains
     index: number | null; // the stone, service, or fitting row
     inputs: Array<{ key: string; value: number; unit: StepUnit }>;
     tiers: SlidingPart[] | null;
     reason: StepReason;
     result: number;
     automatic: number | null; // the automatic result when reason is 'override'
     unit: StepUnit;
   }
   type StepUnit = 'money' | 'rate' | 'grams' | 'hours' | 'factor' | 'count';
   type StepReason =
     'calculated' | 'sliding' | 'fixed' | 'override' | 'minimum' | 'notNeeded';
   ```

2. Cover all 17 rows of the table above in that order, and also services,
   fittings, extra profit, discount, urgency, and the profit check (final
   price − tax − fee − costs − owner's pay). For the model: pay, business
   share, markup, minimum, revisions, discount, tax and fee, rounding.
3. `reason` answers "why": the minimum work price was used, the value was
   entered by hand, the top-up was not needed, and so on.
4. Build steps from the same variables as the lines, never by calculating
   again.
5. The backend sends keys and numbers only; texts belong to the frontend
   dictionaries. `calculate` and `product-preview` both return steps because
   they share `ItemResult`. Storefront responses must not contain them.

### Tests

- `slidingPrice`: every value in the stone table; a cost exactly on an edge; a
  higher cost never gives a lower price.
- Gold 585 at the rates above: 4,756 per gram with the margin. A fixed profile
  margin and an override replace it.
- 60 stones at 10 UAH cost 3,950, both in `calculateItem` and through
  `stoneUnitPrice` before overhead, risk, tax, and fee.
- Stones: never below ×2 automatically, also with a lowered table and with a
  100% discount; a manual multiplier wins, also below ×2, and is really saved
  on a product stone and on a stone choice.
- The auto-priced default configuration still costs the calculated price.
- For every line, the results of its final steps equal the line's price; the
  last step equals `finalPrice`.
- The sheet's worked example keeps passing when the metal has a fixed margin
  of 1,500. The test "prices stones, setting, and fittings" gets new values.
- Settings with unordered parts or without the open last part return `400`.
- `stoneTiers`, `metalTiers`, `stoneMultiplier`, and `steps` never appear in storefront responses.

### Documentation

Update `docs/modules/pricing.md` (metal, stones, settings, response) and
`docs/frontend.md`.

## What the frontend will show

Detailed instructions are part 3. The expected result:

- **Calculator:** under the result, a "How it was calculated" section with
  numbered steps: name, formula with real numbers, result, and one sentence on
  why the step exists. Sliding margins open into their parts, for example
  "50 × 30 = 1,500". The same block appears in the product editor.
- **Margins:** the result table gets profit, margin, and multiplier columns
  for every part, with the total before tax, and the same for each stone row.
- **Settings:** two editable tables, for stones and for metal, with a test
  field: enter a cost and see the price and the overall multiplier.
- **Stones:** in the calculator and the product editor, a multiplier field
  for each row that shows the automatic value when empty, accepts a price
  instead, and warns below the minimum.
- **Metals:** a choice between "sliding" and "fixed per gram".
