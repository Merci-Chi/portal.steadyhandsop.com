
# Email integrations — deployment and setup

Portal: https://portal.steadyhandsop.com/#integrations
Supabase project: glonbvrcudwuzjundrii
OAuth callback (Google and Microsoft):
https://glonbvrcudwuzjundrii.supabase.co/functions/v1/email-account-connect

The Integrations panel provides Gmail, Google Workspace (same underlying Google authorization), Outlook / Microsoft 365, and other SMTP / IMAP providers. Authorization is per client-owned, non-archived business profile. One mailbox per provider per profile; connecting Gmail and Workspace uses the same Google slot.

## Portal database and Edge Function

1. Confirm the portal_website_projects table has UUID id/user_id columns. In the portal project's SQL editor, run supabase/email-account-connect-setup.sql. Verify both email tables are inaccessible to anon/authenticated roles.
2. In Edge Function Secrets, set EMAIL_CONNECTION_KEY to a unique base64-encoded 32-byte random secret (openssl rand -base64 32). Never put this secret or account credentials in the repository or frontend. Back it up safely.
3. Deploy:
   supabase functions deploy email-account-connect --project-ref glonbvrcudwuzjundrii --no-verify-jwt
   The public GET callback uses a single-use, expiring OAuth state and PKCE; every POST independently authenticates the portal user and checks project ownership.
4. Set the appropriate provider credentials below. Unconfigured providers display Setup required. No mailbox credentials are stored in the browser.

## Gmail / Google Workspace

- Google Cloud Console: https://console.cloud.google.com/apis/credentials
- Enable Gmail API: https://console.cloud.google.com/apis/library/gmail.googleapis.com
- Create a Web application OAuth client ID under Google Auth Platform. Set the callback URL above exactly.
- Configure a consent screen, authorized domains and test users; complete Google's applicable OAuth verification before external production use.
- Set EMAIL_GOOGLE_CLIENT_ID and EMAIL_GOOGLE_CLIENT_SECRET in Supabase Edge Function Secrets.
- The app requests email identity and Gmail send permission, not full mailbox read access. Offline consent grants a refresh token.

## Outlook / Microsoft 365

- Microsoft Entra app registrations: https://entra.microsoft.com/#view/Microsoft_AAD_RegisteredApps/ApplicationsListBlade
- Register a web application supporting personal Microsoft accounts and organizational accounts for the /common authorization endpoint.
- Add the exact Web redirect URI above, create a client secret, and configure delegated Microsoft Graph User.Read and Mail.Send permissions. Tenant consent restrictions may apply.
- Set EMAIL_MICROSOFT_CLIENT_ID and EMAIL_MICROSOFT_CLIENT_SECRET in Supabase Edge Function Secrets.
- Offline access is requested so the server can renew authorization later.

## Other SMTP / IMAP providers

Supabase can call an HTTPS mail verification relay rather than directly connecting to arbitrary mail servers. The included email-relay server checks both authenticated SMTP and IMAP over certificate-validated TLS. Do not run it without a trusted HTTPS reverse proxy, firewall/egress restrictions, and explicit host allowlist; never allow private, link-local, reserved, or attacker-controlled destinations. Use known provider-operated public endpoints only.

1. Deploy email-relay to a Node-compatible server with trusted HTTPS (not GitHub Pages). Install dependencies, generate and review a lockfile, audit dependencies, and run npm start. The server listens on PORT (default 8080); expose only the authenticated /verify HTTPS endpoint.
2. Configure EMAIL_RELAY_SECRET with at least 32 random characters in both the relay and Edge Function, and EMAIL_ALLOWED_MAIL_HOSTS with comma-separated exact trusted provider hostnames in both.
3. Configure EMAIL_RELAY_URL in the Edge Function, e.g. https://mail-relay.your-domain.com/verify. Use the actual HTTPS endpoint.
4. The user selects a business profile and enters the authorized mailbox credentials (prefer app-specific passwords), SMTP port 465 (TLS) or 587 (required STARTTLS) and IMAP 993 (TLS). The relay verifies both; only then are encrypted settings saved. The relay must not log requests or retain mailbox credentials.

## Testing and limitations

- Verify the live deployment, then connect a test Gmail and Outlook mailbox using consent screens. Verify incorrect/expired/replayed state and denied consent do not authorize a mailbox. Confirm owner A cannot query, connect, or disconnect owner B's projects. Confirm archived profiles cannot be connected. Test custom correct/incorrect credentials, certificate failures, and host allowlist rejections.
- Status is stored authorization, not a continuous live-token or mailbox health check. Disconnect deletes the stored authorization from the portal; users can also revoke access in their provider account settings. No message sending or inbox synchronization jobs are implemented in this patch.
- Next step: implement a server-only worker for automatic responses with token refresh/rotation, send idempotency, retry, audit, and provider rate limits; add inbox read permissions and sync only if explicitly needed. The Vacation Destinations checkout lives in a separate Supabase project. Connect it by authenticated server-to-server events with an explicit server-owned website-to-profile mapping, not a browser-accessible token endpoint.
- Do not reuse the portal authentication provider app or change the existing Square integration unless intentionally authorized.
