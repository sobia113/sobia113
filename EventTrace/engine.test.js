import test from "node:test";
import assert from "node:assert/strict";
import { simulate, transition } from "./engine.js";
import { storage } from "./store.js";
test("downstream spans skipped on timeout", () =>
  assert.equal(simulate(0, true).spans[4].state, "Skipped"));
test("no replay of successful events", () =>
  assert.equal(transition(simulate(1, false), "queue"), null));
test("history retains original failure", () => {
  const a = simulate(0, true),
    b = transition(a, "queue", "provider restored", "operator"),
    c = transition(b, "complete", "ok", "worker");
  assert.equal(c.history.length, 2);
  assert.equal(c.error, a.error);
  assert.equal(a.history.length, 0);
  assert.equal(transition(c, "complete"), null);
});
test("only one concurrent replay wins", async () => {
  const db = await storage(),
    row = simulate(0, true);
  await db.add(row);
  const results = await Promise.all(
    Array.from({ length: 25 }, () =>
      db.update(row.id, "queue", "test retry", "operator"),
    ),
  );
  assert.equal(results.filter(Boolean).length, 1);
});
test("unknown actions cannot acknowledge a retry", () => {
  const queued = transition(simulate(0, true), "queue", "manual", "operator");
  assert.equal(transition(queued, "unexpected", "reason", "actor"), null);
});
