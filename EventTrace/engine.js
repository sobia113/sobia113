export const services = [
  "Gateway",
  "Orders",
  "Inventory",
  "Payments",
  "Dispatch",
];
export function simulate(i, fail, at = Date.now()) {
  const stop = fail ? [3, 2, 4][i % 3] : -1;
  const spans = services.map((name, k) => ({
    name,
    ms: k === stop ? 1200 : 12 + ((i * 37 + k * 13) % 89),
    state: k === stop ? "Failed" : stop >= 0 && k > stop ? "Skipped" : "Passed",
  }));
  return {
    id: "tr_" + crypto.randomUUID().replaceAll("-", "").slice(0, 20),
    at,
    spans,
    status: fail ? "Failed" : "Passed",
    order: "ORD-" + (42000 + i),
    amount: 500 + (i % 100) * 75,
    error: fail ? services[stop] + " timed out after 1200 ms" : null,
    history: [],
  };
}
export function transition(row, action, reason, actor) {
  if (!["queue", "complete"].includes(action)) return null;
  if (!row || row.status !== (action === "queue" ? "Failed" : "Queued"))
    return null;
  const status = action === "queue" ? "Queued" : "Recovered";
  return {
    ...row,
    status,
    history: [...row.history, { status, reason, actor, at: Date.now() }],
  };
}
