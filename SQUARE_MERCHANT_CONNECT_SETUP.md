# Square merchant connect — sandbox only

This is a separate integration from existing Steady Hands invoice, development and hosting payments. It adds a website-specific connection UI in My Websites, and an OAuth backend scaffold. No customer payment API, checkout charging, or production authorization is enabled.

## Setup in the portal Supabase project

Project: glonbvrcudwuzjundrii (not the Vacation Destinations reservation project).

1. Create a **separate** Square developer application (e.g. Steady Hands Merchant Connect) at https://developer.squareup.com/apps.
2. Select Sandbox and configure the OAuth redirect URL exactly:
   https://glonbvrcudwuzjundrii.supabase.co/functions/v1/square-merchant-connect
3. Run supabase/migrations/202612080001_square_merchant_connect.sql in the portal project's SQL Editor. Verify portal_website_projects.id is UUID and owner is user_id before running. The migration uses RLS and restricts both token and state tables to service_role.
4. Set these Edge Function secrets in the portal Supabase Dashboard (never GitHub or chat):
   - MERCHANT_SQUARE_SANDBOX_APP_ID — sandbox Application ID.
   - MERCHANT_SQUARE_SANDBOX_SECRET — sandbox OAuth application secret.
   - MERCHANT_SQUARE_TOKEN_KEY — independent base64 encoded 32 random bytes (generate locally with openssl rand -base64 32).
   Keep the encryption key secure and backed up; don't reuse billing secrets.
5. Deploy the function from the repository with Supabase CLI:
   supabase functions deploy square-merchant-connect --project-ref glonbvrcudwuzjundrii --no-verify-jwt
   The callback must be publicly reachable; authenticated POST actions explicitly validate the Supabase user JWT and project ownership. Do not deploy other functions with this flag.
6. In Square Developer Dashboard open a Sandbox test seller dashboard before attempting OAuth (Sandbox session requirement). Sign in to the portal as the owner of a website project, open My Websites > Manage integration > Connect Square. Complete authorization, check status, test disconnect, and test a second portal user cannot read or manage the first user's project. Confirm state replay, expiration, declined consent, and archived projects fail closed.

## Deliberate limitations

This code is sandbox-only and has not been deployed or tested against real Square/Supabase. Each sandbox merchant can be associated with at most one project, because revocation applies to the application/merchant pair. The status is a stored authorization record, not proof that the token is still valid. Expired tokens require disconnect/reconnect; automated renewal, token validity checks and revocation webhooks are not implemented. A denied or interrupted authorization may require waiting ten minutes before retrying. No Square credentials or merchant tokens enter browser storage or the public repo. Tokens are encrypted with AES-GCM, with the project ID as associated data. The Square application must not be shared with existing billing.

Before production: implement scheduled token refresh and revocation webhooks, safe merchant sharing if needed, seller location selection, server-owned site/project mapping, approved authoritative charges and idempotency, authenticated reservation verification, transaction records and reconciliation, and a separate customer-facing payment endpoint. Vacation Destinations uses its own Supabase project; establish authenticated server-to-server communication, not a public token lookup. Test all sandbox workflows and obtain merchant authorization before accepting live payments. Do not repurpose the existing square-subscriptions function.

References:
- https://developer.squareup.com/docs/oauth-api/overview
- https://developer.squareup.com/docs/oauth-api/receive-and-manage-tokens
- https://developer.squareup.com/docs/oauth-api/movetoprod
