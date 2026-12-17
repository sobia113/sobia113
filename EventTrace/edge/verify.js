import { local } from "./local.js";
import { route } from "../out/index.mjs";
import { readFileSync } from "node:fs";
import test from "node:test";
import assert from "node:assert/strict";
const db = local(readFileSync("edge/0001.sql", "utf8"));
const origin = "https://example.test";
const get = async () =>
  (await route(new Request(origin + "/api/traces"), db)).json();
const post = (path, body, site = origin) =>
  route(
    new Request(origin + "/api/" + path, {
      method: "POST",
      body: JSON.stringify(body),
      headers: { origin: site, "content-type": "application/json" },
    }),
    db,
  );
test("stable seed across reads", async () => {
  const a = await get();
  assert.equal(a.rows.length, 96);
  assert.deepEqual(a, await get());
});
test("cross-origin mutation blocked", async () =>
  assert.equal(
    (await post("simulate", { fail: true }, "https://other.test")).status,
    403,
  ));
test("invalid event rejected", async () =>
  assert.equal((await post("simulate", { fail: "yes" })).status, 400));
test("passed events cannot replay", async () => {
  const r = await (await post("simulate", { fail: false })).json();
  assert.equal(
    (await post("replay/" + r.id, { reason: "check status" })).status,
    409,
  );
});
test("SQL conditional write admits one of 25 retries and saves both audit entries", async () => {
  const row = await (await post("simulate", { fail: true })).json();
  const path = "replay/" + row.id;
  assert.equal((await post(path, { reason: "    " })).status, 400);
  const requests = await Promise.all(
    Array.from({ length: 25 }, () =>
      post(path, { reason: "network restored" }),
    ),
  );
  assert.equal(requests.filter((r) => r.status === 200).length, 1);
  assert.equal(requests.filter((r) => r.status === 409).length, 24);
  const saved = (await get()).rows.find((r) => r.id === row.id);
  assert.equal(saved.status, "Recovered");
  assert.equal(saved.history.length, 2);
  assert.deepEqual(saved.spans, row.spans);
});
