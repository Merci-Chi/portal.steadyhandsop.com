# Steady Hands purchase receipts

Deploy only in glonbvrcudwuzjundrii. This optional integration runs separately from existing checkout and fulfillment handlers. No browser changes. Each new completed USD Square payment at the configured merchant and location is eligible, including recurring payments, in-person purchases and separate add-ons. Use a dedicated location if any unrelated payments use this seller. Split tenders may generate multiple confirmations. No automatic refund or zero-dollar notices. Check Square's existing email receipt settings to avoid sending two different receipts.

1. Uses the owner's Hostinger mailbox directly: kiara@steadyhandsop.com, smtp.hostinger.com, port 465 (implicit TLS, certificate verification enabled). No business profile, Gmail, OAuth, or Resend configuration required. Reuse the mailbox password already in your Supabase Edge Function secrets. Do not use the Hostinger dashboard password. A real sandbox send is required to verify credentials and SMTP connectivity. No IMAP access; SMTP acceptance does not guarantee placement in the Sent folder.
2. Run the latest supabase/receipt-setup.sql even if you previously installed the Resend version in the portal SQL editor. Requires Vault, pg_cron and pg_net. Copy the returned value privately into Edge secret RECEIPT_WORKER_KEY. Keep the SQL results private. No new public tables. The scheduled job wakes the worker approximately once per minute when needed.
3. Create a separate Square webhook subscription on the Steady Hands app for payment.created and payment.updated at exactly https://glonbvrcudwuzjundrii.supabase.co/functions/v1/purchase-receipts with no trailing slash. Leave existing payment webhooks in place. Use the subscription's own signature key. Match test/production environments.
4. In Supabase Edge Function secrets, configure:
   - Password: existing SMTP_PASSWORD, SMTP_PASS, HOSTINGER_SMTP_PASSWORD, HOSTINGER_EMAIL_PASSWORD or HOSTINGER_PASSWORD. If your existing secret has a different name, set RECEIPT_SMTP_PASSWORD privately to the mailbox password or adapt the function to the existing name.
   - Optional RECEIPT_SMTP_USERNAME (defaults to kiara@steadyhandsop.com). If SMTP_USERNAME or SMTP_USER is configured, it must match the sender or set RECEIPT_SMTP_USERNAME explicitly.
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

Accepted means the connected mail provider accepted the request. Check delivery and bounces in the mailbox. Review missing_email manually using the payment reference and verified contact information. Never guess an address. Inspect retry_limit in Square and Hostinger delivery records before any manual resend. Unverified payments, refunded payments and mismatches are withheld. The ledger reserves a single send per payment. Failures before sending can retry for up to 20 hours. Check delivery with Hostinger before manually handling any ambiguous send; direct SMTP may not save a copy in Sent. If no rows appear, check the Square event log, merchant, location, start date and function logs. To pause delivery, run select cron.unschedule('sh-receipt-worker'); and disable only this webhook. Do not delete the ledger.

Recipient order is Square payment email, matching setup or resource account email, then optional Square customer email. Setup and resource lookups depend on existing portal schema. Generic Square descriptions may produce general instructions. No identity documents or form answers are included. Estimated timelines are initial responses, not completion guarantees.

Run node tests/purchase-receipts.mjs under Node 24 for offline checks. SQL requires validation against your portal database.
