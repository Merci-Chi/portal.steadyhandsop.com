# Google Business Profile integration

Client Portal → Integrations → Google Business Profile. Admin → Integrations → Google Business Profile (also linked from Client Integrations).

## Available now
A client can open Google's Business Profile manager, request help with a listing, and report that a manager invitation was sent. An active ADMIN can create a request for a registered portal client and manually confirm manager access after checking Google. These are workflow records, not verification performed by Google. The client should remain primary owner. No password should be shared. One active manual request per portal account; multiple selected Google locations are supported.

## Enable direct Google OAuth
1. Apply for Google Business Profile API access using the Google Cloud project: https://developers.google.com/my-business/content/prereqs
2. Once approved, enable My Business Account Management API and My Business Business Information API.
3. Configure a dedicated OAuth Web application client with https://glonbvrcudwuzjundrii.supabase.co/functions/v1/google-business-connect as an authorized redirect URI. Configure the consent screen, production publishing/verification as required by Google, and test users when in testing. The requested scope is https://www.googleapis.com/auth/business.manage.
4. In Supabase Edge Function Secrets, configure GBP_GOOGLE_CLIENT_ID, GBP_GOOGLE_CLIENT_SECRET, GBP_TOKEN_KEY (a random 32-byte base64 AES key; never place it in Git or the browser), and then GBP_API_ENABLED=true once approved and ready.
5. The client consents, signs in to Google, then selects the business locations to link. Access tokens are never returned to either UI. The refresh token is encrypted server-side. Disconnect revokes the dedicated Google grant and removes saved selections; separately granted manager invitations are controlled in Google.
6. OAuth callback does not require a Supabase JWT because Google redirects without it; it requires one-use, expiring, hashed OAuth state + PKCE. All POST actions perform Supabase user authentication, origin checks, and administrator role checks where appropriate.

The initial OAuth workflow lists Google profiles and stores the client-selected locations. It does not yet implement editing business information, review replies, posts, photos, or analytics inside Steady Hands; use Google's management interface for those tasks.
