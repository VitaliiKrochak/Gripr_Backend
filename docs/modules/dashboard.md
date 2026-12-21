# Dashboard module

Key numbers for the admin home screen.

## Routes

- `GET /api/dashboard/summary?store=` (admin): the numbers of one
  [store](../architecture.md#stores) (`gripr` by default):
  - `ordersByStatus`: order count for every status.
  - `revenue.total` and `revenue.last30Days`: successful, non-reversed
    payments of the store's orders in kopiykas. `revenue.metal` and
    `revenue.metalLast30Days` are the part of them received as the customers'
    [metal](payments.md#payment-with-metal), not money.
  - `newCustomRequests`: requests waiting for a first response.
  - `publishedProducts`.
  - `lowStockProducts`: published in-stock products with at most one piece
    left in total.
  - `lowStock`: up to 20 choices of published products with no or one
    [ready piece](catalog.md#ready-pieces): `productId`, `productName`,
    `options` (labels), and `quantity`, lowest first. Choices that staff never
    entered are not listed.
  - `customers`: customer profile count without guests, shared by both stores.
