# Customers module

Keeps the customer profile that belongs to a Supabase user. The profile row is
created automatically the first time the customer uses a feature that needs it
(profile, checkout, custom request); its id is the Supabase user id and its
phone comes from the verified Supabase user.

## Guests

A visitor can order and send requests without an account. The Next.js server
creates an anonymous Supabase user for them; it has a real id, so every
ownership check works as for customers. `isGuest` in the profile comes from the
`is_anonymous` claim. A guest who adds a phone to the same user becomes a
customer; an older token never turns them back into a guest.

| Routes | Guest |
| --- | --- |
| cart, orders, payments, model approval, order files | own only |
| custom requests, print requests, model files, uploads, messages | own only |
| `/delivery/*`, `GET /customers/me` | yes |
| favorites, `PATCH /customers/me`, `merge-guest`, `claim-order` | `403` |
| admin routes | `403` |

`RegisteredCustomerGuard` (`src/shared/guards`) answers the customer-only
routes. A guest has no account phone, so checkout, accepting a proposal, and
sending a custom or print request answer `400` without a valid
`contactPhone`. That phone is not verified. A cart, a draft print request, and
uploads need no phone.

### Moving a guest to an account

`POST /api/customers/me/merge-guest` with `{ "guestAccessToken" }` moves the
cart, orders, requests, files, and conversations of a guest session to the
signed-in customer in one transaction and answers with the profile:

- the token must be valid, anonymous, and not the caller's own (`400`
  otherwise); an id is never accepted;
- equal cart lines are added together, at most 10 pieces a line;
- the remembered contact and the address are copied only into empty fields;
- repeating the call changes nothing; a guest already moved to another account
  answers `409`. The old guest token then gets `409` wherever it would save
  something (`CustomersService.ensure`).

Images uploaded as a guest stay in the guest's folder and are accepted from
the account (`customerUploadFolders`).

An order made on another device is added with
[`claim-order`](orders.md#guest-orders).

### Cleanup

Every night at 03:15 (Europe/Kyiv) `GuestCleanupService` removes guests 30 days
after their last activity: the profile, the cart, and draft print requests.
Guests with an order or a sent request are never removed, and those moved to an
account are removed 30 days after the move. Their Cloudinary images go too,
unless a request, message, or order still uses them; their model files are
removed by the [file cleanup](prints.md#model-files) after it. With
`SUPABASE_SECRET_KEY` the job also deletes the Supabase users, and anonymous
users older than 30 days without any data here.

## Routes

Private:

- `GET /api/customers/me`: the profile, with `isGuest`.
- `POST /api/customers/me/merge-guest`: see
  [above](#moving-a-guest-to-an-account).
- `PATCH /api/customers/me`: update first and last name, email, ring size, and
  the default Nova Poshta delivery (city and branch refs and names) used to
  prefill checkout. `contactMethod` and `contactValue` change the remembered
  [contact](#preferred-contact); `contactMethod: null` clears it.

Admin:

- `GET /api/customers?q=&page=&pageSize=`: customers with `orderCount` and
  `totalPaid` (kopiykas), and `isGuest`. Guests moved to an account are not
  listed. `q` searches phone, name, and email.
- `GET /api/customers/:id`: a customer with their orders of both
  [stores](../architecture.md#stores), each with `store` and `reference`.

## Preferred contact

Customers choose how staff reach them: `contactMethod` is `phone`,
`telegram`, or `viber`, and `contactValue` the number or Telegram username.
Checkout, accepting a proposal, creating a custom request, sending a print
request, and the profile accept both fields (`src/shared/contact`):

- `phone` and `viber` take a Ukrainian number, saved as `380XXXXXXXXX`;
- `telegram` takes such a number or a username (5 to 32 letters, digits, and
  `_`, starting with a letter), saved without `@`; a pasted `t.me` link is
  cleaned;
- without a value the contact phone is used, then the account phone;
- a wrong value, a value without a method, or a method without any known phone
  answers `400`; neither field is fine and means a phone call.

Each order and request keeps its own copy. The last method a customer sent is
remembered on the profile to fill in the next form.

The phone number cannot be changed here; it always matches the phone used to
sign in.
