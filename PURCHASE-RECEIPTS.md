# Steady Hands purchase receipts

Deploy only in glonbvrcudwuzjundrii. This optional integration runs separately from existing checkout and fulfillment handlers. No browser changes. Each new completed USD Square payment at the configured merchant and location is eligible, including recurring payments, in-person purchases and separate add-ons. Use a dedicated location if any unrelated payments use this seller. Split tenders may generate multiple confirmations. No automatic refund or zero-dollar notices. Check Square's existing email receipt settings to avoid sending two different receipts.

1. Direct Gmail / Google Workspace (recommended for the owner's mailbox): use the existing OAuth client ID, client secret, and refresh token for kiara@steadyhandsop.com with gmail.send and openid email permissions. No business profile link or RECEIPT_MAIL_PROJECT_ID required. The worker verifies the actual account identity before sending. An address, OAuth client ID/secret alone, one-time authorization code, access token alone, or app password cannot substitute for this refresh token. Keep credentials in Edge Function secrets. Optional alternative: an existing linked Google or Microsoft business profile can still be used by setting RECEIPT_MAIL_PROJECT_ID to its Admin Email Integration project ID. Custom SMTP is not supported by this worker.
2. Run the latest supabase/receipt-setup.sql even if you previously installed the Resend version in the portal SQL editor. Requires Vault, pg_cron and pg_net. Copy the returned value privately into Edge secret RECEIPT_WORKER_KEY. Keep the SQL results private. No new public tables. The scheduled job wakes the worker approximately once per minute when needed.
3. Create a separate Square webhook subscription on the Steady Hands app for payment.created and payment.updated at exactly https://glonbvrcudwuzjundrii.supabase.co/functions/v1/purchase-receipts with no trailing slash. Leave existing payment webhooks in place. Use the subscription's own signature key. Match test/production environments.
4. In Supabase Edge Function secrets, configure:
   - Direct Gmail: existing EMAIL_GOOGLE_CLIENT_ID and EMAIL_GOOGLE_CLIENT_SECRET (also recognizes GMAIL_CLIENT_ID / GMAIL_CLIENT_SECRET and GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET).
   - Direct Gmail: existing EMAIL_GOOGLE_REFRESH_TOKEN, GMAIL_REFRESH_TOKEN or GOOGLE_REFRESH_TOKEN, or set RECEIPT_GOOGLE_REFRESH_TOKEN privately. Leave RECEIPT_MAIL_PROJECT_ID unset.
   - Linked mailbox alternative only: RECEIPT_MAIL_PROJECT_ID and existing EMAIL_CONNECTION_KEY plus matching Google or Microsoft OAuth secrets.
   - RECEIPT_SIGNATURE_KEY
   - RECEIPT_MERCHANT_ID (Steady Hands seller)
   - RECEIPT_LOCATION_ID (Steady Hands only)
   - RECEIPT_SQUARE_TOKEN (Payments Read and Orders Read, optional Customers Read if enabling customer profile lookup). Existing SQUARE_ACCESS_TOKEN and SQUARE_LOCATION_ID are used as fallbacks, then SETUP_SQUARE_ACCESS_TOKEN and SETUP_SQUARE_LOCATION_ID.
   - RECEIPT_WORKER_KEY from SQL
   - RECEIPT_START_UTC in ISO format, e.g. 2026-12-19T07:00:00Z. Set to activation time. Earlier payments are skipped.
   - RECEIPT_ENV=sandbox for sandbox tests, production for real purchases
   - RECEIPT_MODE=test routes new emails only to Kiara. Set live for production. Sandbox always sends to Kiara. Test jobs marked accepted will not be resent.
   - Optional RECEIPT_USE_CUSTOMER_EMAIL=yes allows a Square customer profile as a last resort. Default off to avoid sending to an outdated profile.
5. Deploy supabase/functions/purchase-receipts/index.ts as purchase-receipts, Verify JWT OFF. The handler checks the Square signature or a separate worker secret. CLI alternative from the repository root:
   supabase functions deploy purchase-receipts --project-ref glonbvrcudwuzjundrii --no-verify-jwt
6. Test with an actual Square sandbox checkout using sandbox settings in an isolated test project or before live activation. A sample webhook with a fake payment ID cannot pass the Square API lookup. Confirm receipt, reply address and timing. Before enabling production, drain test jobs, use matching production credentials, update start time and switch mode to live. Never use a real buyer as a test. Do not mix live and sandbox subscriptions on the same endpoint.
7. Check results in the SQL editor:

```sql
select payment_id, state, attempts, reason, provider_id, accepted_at
from sh_receipts.jobs order by queued_at desc limit 50;
```

Accepted means the connected mail provider accepted the request. Check delivery and bounces in the mailbox. Review missing_email manually using the payment reference and verified contact information. Never guess an address. Inspect retry_limit in Square and Sent mail before any manual resend. Unverified payments, refunded payments and mismatches are withheld. The ledger reserves a single send per payment. Failures before sending can retry for up to 20 hours. Check the Sent folder before manually handling any ambiguous delivery. If no rows appear, check the Square event log, merchant, location, start date and function logs. To pause delivery, run select cron.unschedule('sh-receipt-worker'); and disable only this webhook. Do not delete the ledger.

Recipient order is Square payment email, matching setup or resource account email, then optional Square customer email. Setup and resource lookups depend on existing portal schema. Generic Square descriptions may produce general instructions. No identity documents or form answers are included. Estimated timelines are initial responses, not completion guarantees.

Run node tests/purchase-receipts.mjs under Node 24 for offline checks. SQL requires validation against your portal database.
