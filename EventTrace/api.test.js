import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { setTimeout as wait } from "node:timers/promises";
test("viewer access, operator authentication and duplicate retry", async (t) => {
  const child = spawn(process.execPath, ["server.js"], {
    env: { PORT: "3097", OPERATOR_KEY: "test-only" },
  });
  t.after(() => child.kill());
  const base = "http://127.0.0.1:3097/api/";
  let data;
  for (let i = 0; i < 50 && !data; i++) {
    try {
      data = await (await fetch(base + "traces")).json();
    } catch {
      await wait(100);
    }
  }
  const route = "replay/" + data.rows.find((r) => r.status === "Failed").id;
  const post = (path, body, token = "") =>
    fetch(base + path, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: "Bearer " + token,
      },
      body: JSON.stringify(body),
    });
  assert.equal((await post(route, {})).status, 401);
  assert.equal((await post("session", { key: "wrong" })).status, 403);
  const { token } = await (await post("session", { key: "test-only" })).json();
  assert.equal((await post(route, { reason: " " }, token)).status, 400);
  const retry = () => post(route, { reason: "reset test" }, token);
  assert.equal((await retry()).status, 202);
  assert.equal((await retry()).status, 409);
  for (let i = 0; i < 10; i++)
    assert.equal((await post("session", { key: "wrong" })).status, 403);
  assert.equal((await post("session", { key: "wrong" })).status, 429);
});
