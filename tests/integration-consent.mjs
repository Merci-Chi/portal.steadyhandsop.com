import { stripTypeScriptTypes } from "node:module";
import fs from "node:fs";
import assert from "node:assert/strict";
const projectId = "98765432-0000-1111-1111-000000000000";
const origin = "https://portal.steadyhandsop.com";
const functions = {},
  notices = {},
  receipts = [];
let connection = null,
  pending = null;
let owner = true,
  role = "ADMIN",
  relayCalls = 0;
const db = {
  auth: { getUser: async () => ({ data: { user: { id: "owner" } } }) },
  from(table) {
    const opts = {};
    const q = {
      select() {
        return q;
      },
      eq() {
        return q;
      },
      is() {
        return q;
      },
      order() {
        return q;
      },
      range() {
        return q;
      },
      gt() {
        return q;
      },
      lt() {
        return q;
      },
      or() {
        return q;
      },
      delete() {
        return q;
      },
      update() {
        return q;
      },
      insert(v) {
        opts.v = v;
        if (table === "portal_square_oauth_states") pending = v;
        if (table === "portal_integration_acceptances") receipts.push(v);
        return q;
      },
      async single() {
        return { data: { id: "receipt" } };
      },
      async maybeSingle() {
        if (table === "portal_square_merchant_connections")
          return { data: connection };
        return {
          data:
            table === "portal_website_projects" && owner
              ? { id: projectId }
              : table === "team_permissions"
                ? { role, active: true }
                : null,
        };
      },
      then(f) {
        f({ data: [] });
      },
    };
    return q;
  },
};
for (const [n, file] of [
  [1, "email-account-connect"],
  [1, "square-merchant-connect"],
]) {
  let src = fs
    .readFileSync("supabase/functions/" + file + "/index.ts", "utf8")
    .replace(/^import [^\n]+/m, "");
  const deno = {
    env: {
      get: (k) =>
        k === "EMAIL_RELAY_URL"
          ? "https://relay.example.com"
          : k === "EMAIL_ALLOWED_MAIL_HOSTS"
            ? "mail.example.com"
            : k.endsWith("_KEY")
              ? Buffer.alloc(32).toString("base64")
              : "fake",
    },
    serve: (h) => (functions[file] = h),
  };
  new Function("Deno", "createClient", "fetch", stripTypeScriptTypes(src))(
    deno,
    () => db,
    async () => {
      relayCalls++;
      return Response.json({ smtpVerified: true, imapVerified: true });
    },
  );
}
async function post(provider, action, extra = {}, status = 200) {
  const file =
    provider === "square"
      ? "square-merchant-connect"
      : provider === "admin"
        ? "admin-email-integrations"
        : "email-account-connect";
  let r = await functions[file](
    new Request("https://example.org", {
      method: "POST",
      headers: {
        origin:
          provider === "admin" ? "https://admin.steadyhandsop.com" : origin,
        authorization: "Bearer test",
      },
      body: JSON.stringify({ provider, projectId, action, ...extra }),
    }),
  );
  let body = await r.json();
  assert.equal(r.status, status, JSON.stringify([provider, action, body]));
  return body;
}
for (const choice of ["gmail", "workspace", "microsoft", "custom", "square"]) {
  let provider = ["gmail", "workspace"].includes(choice) ? "google" : choice;
  let { notice } = await post(provider, "review", { choice });
  notices[choice] = notice;
  assert.equal(choice, notice.provider);
  const action = choice === "custom" ? "connect-custom" : "start";
  const consent = {
    version: "1.0",
    provider: choice,
    projectId,
    terms: true,
    privacy: true,
    authority: true,
  };
  if (choice === "square") consent.payments = true;
  const settings =
    choice === "custom"
      ? {
          email: "name@example.com",
          username: "user",
          password: "test-only",
          smtpHost: "mail.example.com",
          imapHost: "mail.example.com",
          smtpPort: 465,
          imapPort: 993,
        }
      : {};
  await post(provider, action, settings, 428);
  for (const patch of [
    { terms: false },
    { privacy: "true" },
    { authority: false },
    { version: "0.9" },
    { projectId: "other" },
    { provider: "wrong" },
    ...(choice === "square" ? [{ payments: false }] : []),
  ]) {
    await post(
      provider,
      action,
      { ...settings, consent: { ...consent, ...patch } },
      428,
    );
  }
  owner = false;
  await post(
    provider,
    action,
    { ...settings, consent },
    provider === "square" ? 404 : 403,
  );
  owner = true;
  const response = await post(provider, action, { ...settings, consent });
  if (choice !== "custom")
    assert.equal(
      new URL(response.authorizationUrl).searchParams.get("scope"),
      notice.scopes,
    );
  assert.equal(receipts.at(-1).choice, choice);
}
assert.equal(receipts.length, 5);
assert.equal(relayCalls, 1);
assert(!JSON.stringify(receipts).includes("test-only"));
console.log("Consent, provider, scope, owner, version and relay checks passed");

connection = {
  merchant_id: "test",
  user_id: "owner",
  environment: "production",
  connected_at: "2026-12-01T00:00:00Z",
};
const consent = {
  provider: "square",
  version: "1.0",
  projectId,
  terms: true,
  authority: true,
  privacy: true,
  payments: true,
};
await post("square", "reauthorize", {}, 428);
await post(
  "square",
  "reauthorize",
  { consent: { ...consent, payments: false } },
  428,
);
assert.equal(receipts.length, 5);
const checkout = await post("square", "reauthorize", { consent });
assert.equal(pending.expected_merchant_id, connection.merchant_id);
assert.equal(pending.expected_connected_at, connection.connected_at);
assert.equal(pending.acceptance_id, "receipt");
assert.equal(
  new URL(checkout.authorizationUrl).searchParams.get("scope"),
  "MERCHANT_PROFILE_READ PAYMENTS_READ PAYMENTS_WRITE ORDERS_READ ORDERS_WRITE",
);
assert.match(receipts.at(-1).disclosure.permissions.join(" "), /update orders/);
console.log(
  "Square reauthorization requires fresh consent and preserves the original merchant.",
);
