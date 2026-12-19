import { PGlite } from "@electric-sql/pglite";
import fs from "node:fs";
import assert from "node:assert/strict";
let db = new PGlite();
await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
create table portal_website_projects(id uuid primary key,user_id uuid);
create table portal_email_connections(project_id uuid, provider text);
create table portal_square_merchant_connections(project_id uuid);
create table portal_email_oauth_states(id uuid);
create table portal_square_oauth_states(id uuid);
grant all on all tables in schema public to service_role;
insert into portal_website_projects values(gen_random_uuid(),gen_random_uuid());`);
const setup = fs.readFileSync("sql/integration-consent.sql", "utf8");
await db.exec(setup);
console.log((await db.exec(setup)).at(-1).rows);
await db.exec("set role service_role;");
for (const [provider, choice] of [
  ["google", "gmail"],
  ["google", "workspace"],
  ["microsoft", "microsoft"],
  ["custom", "custom"],
  ["square", "square"],
]) {
  let base =
    "insert into public.portal_" +
    (choice === "square" ? "square_merchant" : "email") +
    "_connections (project_id,acceptance_id" +
    (choice === "square" ? "" : ",provider") +
    ") select id,";
  const insert = (id) =>
    base +
    id +
    (choice === "square" ? "" : ",'" + provider + "'") +
    " from portal_website_projects";
  await assert.rejects(db.exec(insert("null")), /acceptance is required/);
  let {
    rows: [{ id }],
  } = await db.query(
    "insert into portal_integration_acceptances(user_id,project_id,provider,choice,version,disclosure) select user_id,id,$1,$2,'1.0','{}' from portal_website_projects returning id",
    [provider, choice],
  );
  let query = insert("'" + id + "'");
  await db.exec(query);
  await assert.rejects(db.exec(query), /acceptance is required/);
  await db.exec(
    "delete from portal_" +
      (choice === "square" ? "square_merchant" : "email") +
      "_connections",
  );
}
let rows = await db.query(
  "select choice,connected_at is not null as connected,disconnected_at is not null as disconnected from portal_integration_acceptances",
);
console.log(rows.rows);
assert(
  rows.rows.length === 5 &&
    rows.rows.every((r) => r.connected && r.disconnected),
);
await db.exec("reset role;set role authenticated");
await assert.rejects(
  db.query("select * from portal_integration_acceptances"),
  /permission denied/,
);
await db.close();
