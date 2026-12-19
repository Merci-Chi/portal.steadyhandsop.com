# Steady Hands integration agreements

## Release order

1. Review the disclosures against production settings and obtain legal review before launch. Publish the [public website change](https://github.com/Merci-Chi/Steadyhandsop/pull/31) first. Check both /privacy-policy.html and /terms-and-conditions.html on steadyhandsop.com, including #email, #square and the six /legal/v1 PDF downloads.
2. Use a short maintenance window for new connections. In the [portal SQL Editor](https://supabase.com/dashboard/project/glonbvrcudwuzjundrii/sql/new) run [integration-consent.sql](sql/integration-consent.sql) after the original email and Square setup. Check that the verification row reports true, false, false. The script is transactional and requires the existing project, connection and OAuth state tables. Confirm only trusted server roles can write state and connection rows. A new connection cannot be saved until the functions below are updated.
3. In [Edge Functions](https://supabase.com/dashboard/project/glonbvrcudwuzjundrii/functions) replace the two named functions with their full single-file sources and deploy. Preserve existing secrets and callback URLs. Keep gateway JWT verification off only on these two OAuth functions because providers return by GET. The handlers validate one-time state, expiry, acceptance and ownership. All POST actions authenticate the portal session themselves.
   - [email-account-connect](supabase/functions/email-account-connect/index.ts)
   - [square-merchant-connect](supabase/functions/square-merchant-connect/index.ts)
4. Release this portal branch. Refresh any open portal tabs. Users partway through OAuth during the change should start again. A previous pending Square attempt can take ten minutes to expire.
5. For administrator history, deploy the updated admin-email-integrations function from the companion admin branch to the same project and release the admin page. Preserve the admin function’s existing authorization settings and active ADMIN check. It has no public OAuth callback.

## Verification

From the portal repository root, run `node --experimental-strip-types tests/integration-consent.mjs` on Node 24 with mocked providers. For a local database test, install `@electric-sql/pglite@0.3.14` in an isolated test copy and run `node tests/integration-consent-db.mjs`. The database test creates disposable fixture tables in memory.

On a controlled profile, verify each configured provider displays the correct permissions. Cancel and reopen to check that consent resets. Check the Square payment acknowledgment separately. Test a declined provider request and a successful connection followed by disconnect. Verify the two histories differ. Do not submit a live charge or send client mail as a setup test.

Old connections keep their existing status. No one is marked as having accepted retroactively. Status, token renewal and disconnection do not request acceptance. A receipt records an authenticated user's declarations, not proof of reading. Only a service role can create records. The disclosure contains the scope text and SHA-256 digests of the terms and policy documents. Do not overwrite published PDFs. For material changes, create a new version folder, update version and file digests in both functions as applicable, obtain new permission before enabling expanded access and retain prior versions.

Connecting alone does not publish a Google OAuth app, activate automatic sending or enable Square checkout.
