# Auth module

Delivers phone sign-in codes for Supabase phone OTP. Supabase generates and
verifies the code; the Next.js BFF calls `signInWithOtp` and `verifyOtp`.
NestJS only delivers the code.

## Routes

- `POST /api/auth/sms-hook` (public): the Supabase **Send SMS** auth hook.

## Behavior

- The request must carry a valid Standard Webhooks signature
  (`webhook-id`, `webhook-timestamp`, `webhook-signature`) made with
  `SUPABASE_SMS_HOOK_SECRET`, at most five minutes old. Otherwise the hook
  answers `401`.
- The phone must be Ukrainian (`+380`); otherwise `400` with the message
  "Only Ukrainian phone numbers (+380) are supported", which Supabase returns
  to the BFF.
- Delivery order:
  1. Telegram Gateway (`TELEGRAM_GATEWAY_TOKEN`): checks whether the number can
     receive a code, then sends it with the code lifetime as TTL.
  2. TurboSMS (`TURBOSMS_TOKEN`, `TURBOSMS_SENDER`): a Viber message with an
     SMS fallback that is only sent while the code is still valid.
- If no channel delivers the code, the hook answers `503` and logs the reason
  as an error with a masked phone (`380*******33`). The code and the full phone
  are never logged.
- When neither channel is configured, the API starts but logs a warning.
- A successful delivery answers `200 {}`.

Errors use the Supabase hook format:
`{ "error": { "http_code": 400, "message": "..." } }`.

## Setup

In the Supabase dashboard, enable the phone provider, then add an HTTPS
**Send SMS hook** pointing to `https://<api>/api/auth/sms-hook` and copy its
secret (`v1,whsec_...`) into `SUPABASE_SMS_HOOK_SECRET`. The OTP expiry
configured in Supabase should be 300 seconds, the code lifetime used for the
delivery TTL.

Supabase cannot call `localhost`. For local work add **Test phone numbers and
OTPs** in Supabase (Authentication, Sign In / Providers, Phone): no message is
sent for such a number and this API is not called.

## Troubleshooting

"Error sending confirmation OTP to provider" (Twilio error 20003) comes from
Supabase, not from this API: the Send SMS hook is missing or turned off, so
Supabase uses its built-in Twilio provider. Turn the hook on, or sign in with a
test phone number whose "valid until" date has not passed.
