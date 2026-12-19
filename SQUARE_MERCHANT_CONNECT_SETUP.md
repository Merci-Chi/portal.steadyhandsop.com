# Square merchant connect — production

This website-specific integration is separate from Steady Hands invoice, development and hosting payments. The portal requests the five scopes required to read the merchant profile and payments and create Square-hosted checkout links:

- MERCHANT_PROFILE_READ
- PAYMENTS_READ
- PAYMENTS_WRITE
- ORDERS_READ
- ORDERS_WRITE

The portal verifies actual scopes via Square's token-status API. This authorization does not itself enable customer-facing checkout: that requires a separately secured payment endpoint and authoritative website/merchant assignment.

## Setup in the portal Supabase project

Project: glonbvrcudwuzjundrii (not the Vacation Destinations reservation project).

1. Use the existing production Square merchant-connect application at https://developer.squareup.com/apps. Keep its existing live redirect URL:
   https://glonbvrcudwuzjundrii.supabase.co/functions/v1/square-merchant-connect
2. Preserve existing production connection records. For existing installations, ensure the state and lock columns in the following idempotent SQL are present:

   ```sql
   begin;
   alter table public.portal_square_oauth_states
     add column if not exists expected_merchant_id text,
     add column if not exists expected_connected_at timestamptz;
   alter table public.portal_square_merchant_connections
     add column if not exists vd_refresh_lock_id uuid,
     add column if not exists vd_refresh_lock_until timestamptz;
   commit;
   ```

   For fresh installations, first install the original merchant-connect and production schema migrations. The token and state tables remain service-role only.
3. Keep the existing Edge Function secrets (never paste values into GitHub or chat):
   - MERCHANT_SQUARE_PRODUCTION_APP_ID
   - MERCHANT_SQUARE_PRODUCTION_SECRET
   - MERCHANT_SQUARE_TOKEN_KEY (existing 32-byte base64 encryption key; do not rotate for this change)
   - VACATION_DESTINATIONS_FL_PROJECT_ID and VACATION_DESTINATIONS_FL_MERCHANT_ID (keep existing pinned routing values for that project).
4. Deploy the updated function without gateway JWT verification (the OAuth callback is public; POST actions validate the user JWT and project ownership themselves):
   ```sh
   supabase functions deploy square-merchant-connect --project-ref glonbvrcudwuzjundrii --no-verify-jwt
   ```
5. Existing sellers: Portal > Integrations > Square > Manage connection > Authorize additional permissions (or Reconnect Square if expired). Sign into the same merchant and approve all five permissions. Do not disconnect first. Check the connection for verified grants. New sellers approve all five permissions when first connecting.
6. Verify an unrelated portal user cannot manage the project; a different merchant, declined consent, missing scope, expired/replayed state or concurrent connection change cannot overwrite the stored connection.

## Security and limitations

The existing merchant is pinned during reauthorization. Vacation Destinations FL retains its specific merchant pin. OAuth state is single-use and short-lived. Tokens are encrypted with AES-GCM using the project ID as associated data. The portal exposes scope names, never tokens. A status failure is not treated as granting permissions. No new app, webhook, or separate secret is required for adding scopes. Existing encrypted tokens are not migrated or deleted by the SQL. Do not repurpose square-subscriptions or expose merchant tokens to the website. For payment creation, keep amounts, site ownership, merchant/location, idempotency, reconciliation, and token refresh server-side.

References:
- https://developer.squareup.com/docs/oauth-api/overview
- https://developer.squareup.com/reference/square/checkout-api/create-payment-link
- https://developer.squareup.com/reference/square/oauth-api/retrieve-token-status

## Reconnecting or retrying

Every newly accepted authorization replaces the previous pending OAuth state for that business profile. Old authorization pages will no longer work. A canceled or expired attempt can be retried immediately; reauthorization keeps the existing connection until all permissions are verified and the new credentials are saved. The callback returns only a fixed non-sensitive reason code; logs never contain OAuth codes or tokens. A pinned merchant mismatch must be corrected by verifying the assigned merchant with the account owner, not by bypassing the pin.

If an older deployment is blocking Vacation Destinations FL, first inspect the website profile by exact ID and verify the selected profile. Clear only its pending OAuth state (not its connection, orders, consent records, or tokens). The updated deployment does this automatically when the seller starts a new authorization. Keep the Square app's registered redirect URL and secrets unchanged. The merchant must personally sign in and approve the new permissions.
