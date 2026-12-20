<p align="center">
  <a href="http://nestjs.com/" target="blank"><img src="https://nestjs.com/img/logo-small.svg" width="120" alt="Nest Logo" /></a>
</p>

[circleci-image]: https://img.shields.io/circleci/build/github/nestjs/nest/master?token=abc123def456
[circleci-url]: https://circleci.com/gh/nestjs/nest

  <p align="center">A progressive <a href="http://nodejs.org" target="_blank">Node.js</a> framework for building efficient and scalable server-side applications.</p>
    <p align="center">
<a href="https://www.npmjs.com/~nestjscore" target="_blank"><img src="https://img.shields.io/npm/v/@nestjs/core.svg" alt="NPM Version" /></a>
<a href="https://www.npmjs.com/~nestjscore" target="_blank"><img src="https://img.shields.io/npm/l/@nestjs/core.svg" alt="Package License" /></a>
<a href="https://www.npmjs.com/~nestjscore" target="_blank"><img src="https://img.shields.io/npm/dm/@nestjs/common.svg" alt="NPM Downloads" /></a>
<a href="https://circleci.com/gh/nestjs/nest" target="_blank"><img src="https://img.shields.io/circleci/build/github/nestjs/nest/master" alt="CircleCI" /></a>
<a href="https://discord.gg/G7Qnnhy" target="_blank"><img src="https://img.shields.io/badge/discord-online-brightgreen.svg" alt="Discord"/></a>
<a href="https://opencollective.com/nest#backer" target="_blank"><img src="https://opencollective.com/nest/backers/badge.svg" alt="Backers on Open Collective" /></a>
<a href="https://opencollective.com/nest#sponsor" target="_blank"><img src="https://opencollective.com/nest/sponsors/badge.svg" alt="Sponsors on Open Collective" /></a>
  <a href="https://paypal.me/kamilmysliwiec" target="_blank"><img src="https://img.shields.io/badge/Donate-PayPal-ff3f59.svg" alt="Donate us"/></a>
    <a href="https://opencollective.com/nest#sponsor"  target="_blank"><img src="https://img.shields.io/badge/Support%20us-Open%20Collective-41B883.svg" alt="Support us"></a>
  <a href="https://twitter.com/nestframework" target="_blank"><img src="https://img.shields.io/twitter/follow/nestframework.svg?style=social&label=Follow" alt="Follow us on Twitter"></a>
</p>
  <!--[![Backers on Open Collective](https://opencollective.com/nest/backers/badge.svg)](https://opencollective.com/nest#backer)
  [![Sponsors on Open Collective](https://opencollective.com/nest/sponsors/badge.svg)](https://opencollective.com/nest#sponsor)-->

## Description

NestJS API for the jewelry application. The Next.js frontend is maintained in
the sibling `../Gripr_frontend` repository and exposes a same-origin BFF; browser code
does not call this API origin directly.

## Project setup

```bash
$ npm install
```

Copy `.env.example` to `.env` and configure the Supabase URL and publishable key
before starting locally. NestJS uses them only to verify access tokens for API
operations; it does not own sign-up, sign-in, refresh, sign-out, or browser
cookies.

The sibling Next.js BFF owns the complete authentication lifecycle and forwards
only the access cookie to this API. The global `AuthGuard` independently verifies
that token with Supabase for every protected operation. Administrative
controllers must additionally use `AdminGuard`; a role check performed by
Next.js for page rendering never grants permission to a NestJS operation.

Normal browser traffic must reach NestJS through the BFF. `FRONTEND_URL` remains
the credentialed CORS allowlist for trusted operational clients and local tools;
it is not the application authorization boundary.

The frontend integration guide is [`docs/frontend.md`](docs/frontend.md).

### Database

Business data lives in the `app` schema of the Supabase Postgres database and
is accessed with Drizzle ORM. Set `DATABASE_URL` to the Supabase pooler
connection string, then apply the migrations and seed the reference data
(metals, gemstones, the production stages of Gripr and Gripr Lab, and the
default Lab resin and printer):

```bash
$ npm run db:migrate
$ npm run db:seed
```

Product photos uploaded before their sizes were stored have none. Fill them in
from Cloudinary once; the command can be run again:

```bash
$ npm run db:image-sizes
```

After changing `src/integrations/database/schema/*.schema.ts`, generate a new
migration with `npm run db:generate` and commit the files in `drizzle/`.

### Phone sign-in codes

1. In Supabase Auth, enable the phone provider.
2. Add a **Send SMS hook** (HTTPS) pointing to
   `https://<api-host>/api/auth/sms-hook` and copy its secret into
   `SUPABASE_SMS_HOOK_SECRET`.
3. Configure at least one delivery channel: `TELEGRAM_GATEWAY_TOKEN` (Telegram
   Gateway API) and/or `TURBOSMS_TOKEN` with an approved `TURBOSMS_SENDER`
   (Viber with SMS fallback; the sender defaults to `TurboSMS`). Telegram is
   tried first. Without a channel the API logs a warning at start.
4. Set the code lifetime in Supabase to 300 seconds.

Supabase cannot reach `localhost`, so use test numbers for local work:
Authentication → Sign In / Providers → Phone → **Test phone numbers and OTPs**,
for example `380501112233=123456` with a "valid until" date. No message is sent
for them. Remove them before launch: anyone who knows the code can sign in.

"Error sending confirmation OTP to provider" means the Send SMS hook is missing
or turned off, or the date of the test number has passed; see
[`docs/modules/auth.md`](docs/modules/auth.md#troubleshooting).

### Ordering without signing in

Guests are anonymous Supabase users that the Next.js server creates. In the
Supabase dashboard:

1. Allow anonymous sign-ins.
2. Turn on IP forwarding and give the Next.js server a secret key. Supabase
   allows 30 anonymous sign-ins an hour for one IP address by default; without
   forwarding all visitors share the address of the server.
3. Create a Cloudflare Turnstile key against bots.
4. Check that no policy gives the `authenticated` role direct access to tables
   or Storage: guests have that role.

Set `SUPABASE_SECRET_KEY` for this API, so the nightly cleanup can delete the
users of old guests (see
[`docs/modules/customers.md`](docs/modules/customers.md#cleanup)).

### Administrators

Grant the admin role by setting `app_metadata.role` to `admin` on the Supabase
user (dashboard or service-role script). Sign in with that phone number to use
the admin endpoints.

### Integrations

- Cloudinary: `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`,
  `CLOUDINARY_API_SECRET`.
- LiqPay: `LIQPAY_PUBLIC_KEY`, `LIQPAY_PRIVATE_KEY`, `LIQPAY_SANDBOX`,
  `LIQPAY_SIGNATURE_ALGORITHM`, `LIQPAY_RESULT_URL`, and `PUBLIC_API_URL`. The
  callback URL `${PUBLIC_API_URL}/api/payments/liqpay/callback` must be
  reachable from the internet (use a tunnel for local testing).
- Gripr Lab LiqPay shop (optional): `LIQPAY_LAB_PUBLIC_KEY` and
  `LIQPAY_LAB_PRIVATE_KEY` (both or neither; empty disables online payment of
  Lab orders) and `LIQPAY_LAB_RRO_GOOD_ID`. It shares the sandbox flag,
  signature algorithm, result URL, and callback URL with the Gripr shop.
- Fiscal receipts (required in production): set up the ПРРО in the LiqPay
  dashboard and set `LIQPAY_RRO_GOOD_ID` (and `LIQPAY_LAB_RRO_GOOD_ID`); see
  [`docs/modules/payments.md`](docs/modules/payments.md#fiscal-receipts).
- Gripr Lab model files and the removal of old guests (optional):
  `SUPABASE_SECRET_KEY`, the server-only
  Supabase secret key (Project Settings → API keys). The API creates the
  private `lab-models` bucket (50 MB per file) on the first upload; without
  the key, model uploads answer `503`. The Free plan allows 1 GB of storage,
  which the nightly cleanup keeps in check.
- Nova Poshta: `NOVAPOSHTA_API_KEY`.
- Open-license design import (optional): `SKETCHFAB_API_TOKEN` raises
  Sketchfab rate limits; `THINGIVERSE_API_TOKEN` (an app token from
  thingiverse.com/apps/create) turns on the Thingiverse import for Gripr Lab;
  `DESIGN_IMPORT_ENABLED=false` turns off the nightly import at 02:00 Kyiv
  time. Staff can also start an import from the design review queue; see
  [`docs/modules/designs.md`](docs/modules/designs.md).
- NBU metal and USD rates need no configuration; they are fetched daily at
  06:00 Kyiv time and on demand from the admin pricing page; see
  [`docs/modules/pricing.md`](docs/modules/pricing.md).

All variables are listed in `.env.example`; the application refuses to start
when a required one is missing.

## Compile and run the project

```bash
# development
$ npm run start

# watch mode
$ npm run start:dev

# production mode
$ npm run start:prod
```

### Windows launcher

`start-gripr.bat` starts this API (`start:dev`) and the storefront from
`../Gripr_frontend` (`dev`) in two windows. It checks for Node.js and both
`.env` files, runs `npm ci` where `node_modules` is missing, and passes the
detected public IP to the storefront as `ALLOWED_DEV_ORIGINS` so visitors can
reach the dev server through router port forwarding of TCP 3000. Run it once as
administrator to add the Windows Firewall rule for port 3000.

Development mode compiles every page on its first visit and serves large
unminified scripts, so it is slow for real use. `start-gripr-prod.bat` builds
both apps (`npm run build`) and starts them in production mode
(`start:prod` and `next start`); run it again after code changes. The site is
reached over plain HTTP by IP, so it starts the storefront with
`ACCOUNT_COOKIE_SECURE=false` (browsers drop `Secure` cookies on HTTP); remove
that once the site is served over HTTPS.

## Run tests

```bash
# unit tests
$ npm run test

# end-to-end tests
$ npm run test:e2e

# test coverage
$ npm run test:cov
```

End-to-end tests run the whole application against an in-process PGlite
database with the real migrations and seed. They need no Docker, database, or
network access; external providers are replaced with test doubles. The
`test:e2e` script enables Node's `--experimental-vm-modules` flag, which PGlite
requires.

## Deployment

When you're ready to deploy your NestJS application to production, there are some key steps you can take to ensure it runs as efficiently as possible. Check out the [deployment documentation](https://docs.nestjs.com/deployment) for more information.

If you are looking for a cloud-based platform to deploy your NestJS application, check out [Mau](https://mau.nestjs.com), our official platform for deploying NestJS applications on AWS. Mau makes deployment straightforward and fast, requiring just a few simple steps:

```bash
$ npm install -g @nestjs/mau
$ mau deploy
```

With Mau, you can deploy your application in just a few clicks, allowing you to focus on building features rather than managing infrastructure.

## Resources

Check out a few resources that may come in handy when working with NestJS:

- Visit the [NestJS Documentation](https://docs.nestjs.com) to learn more about the framework.
- For questions and support, please visit our [Discord channel](https://discord.gg/G7Qnnhy).
- To dive deeper and get more hands-on experience, check out our official video [courses](https://courses.nestjs.com/).
- Deploy your application to AWS with the help of [NestJS Mau](https://mau.nestjs.com) in just a few clicks.
- Visualize your application graph and interact with the NestJS application in real-time using [NestJS Devtools](https://devtools.nestjs.com).
- Need help with your project (part-time to full-time)? Check out our official [enterprise support](https://enterprise.nestjs.com).
- To stay in the loop and get updates, follow us on [X](https://x.com/nestframework) and [LinkedIn](https://linkedin.com/company/nestjs).
- Looking for a job, or have a job to offer? Check out our official [Jobs board](https://jobs.nestjs.com).

## Support

Nest is an MIT-licensed open source project. It can grow thanks to the sponsors and support by the amazing backers. If you'd like to join them, please [read more here](https://docs.nestjs.com/support).

## Stay in touch

- Author - [Kamil Myśliwiec](https://twitter.com/kammysliwiec)
- Website - [https://nestjs.com](https://nestjs.com/)
- Twitter - [@nestframework](https://twitter.com/nestframework)

## License

Nest is [MIT licensed](https://github.com/nestjs/nest/blob/master/LICENSE).
