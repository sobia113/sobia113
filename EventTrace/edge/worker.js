import { simulate, transition } from "../engine.js";
import { assets } from "./assets.js";
const json = (value, status = 200) =>
  Response.json(value, { status, headers: { "Cache-Control": "no-store" } });
const insert = "INSERT OR IGNORE INTO traces VALUES(?,?,?,?)";
function put(db, r) {
  return db.prepare(insert).bind(r.id, r.at, r.status, JSON.stringify(r));
}
async function snapshot(db) {
  const select = () =>
    db.prepare("SELECT body FROM traces ORDER BY stamp DESC LIMIT 500").all();
  let { results } = await select();
  if (!results.length) {
    const base = Date.now();
    await db.batch(
      Array.from({ length: 96 }, (_, i) => {
        const row = simulate(
          i,
          [0, 4, 11, 17, 28, 35, 47, 63, 74, 85].includes(i),
          base -
            Math.floor(i / 6) * 222000 -
            [0, 5000, 12000, 25000, 91000, 152000][i % 6],
        );
        return put(db, { ...row, id: "tr_seed_" + i });
      }),
    );
    results = (await select()).results;
  }
  return json({
    rows: results.map((r) => JSON.parse(r.body)),
    mode: "Private",
    transport: "D1",
  });
}
export async function route(req, db) {
  const { pathname: path, origin } = new URL(req.url);
  if (req.method === "GET") {
    if (Object.hasOwn(assets, path)) {
      const [mime, body] = assets[path];
      return new Response(body, {
        headers: {
          "Content-Type": mime + "; charset=utf-8",
          "Cache-Control": "no-cache",
          "X-Content-Type-Options": "nosniff",
          "Content-Security-Policy":
            "default-src 'self'; style-src 'self' 'unsafe-inline'; object-src 'none'; base-uri 'none'",
        },
      });
    }
    if (path === "/api/traces") return snapshot(db);
    return json({ error: "Not found" }, 404);
  }
  if (req.method !== "POST") return json({}, 405);
  if (req.headers.get("origin") !== origin) return json({}, 403);
  if (req.headers.get("content-type") !== "application/json")
    return json({}, 415);
  if (+req.headers.get("content-length") > 4096) return json({}, 413);
  const input = await req.json().catch(() => null);
  if (!input || typeof input !== "object") return json({}, 400);
  if (path === "/api/simulate") {
    if (typeof input.fail !== "boolean") return json({}, 400);
    const row = simulate(Date.now() % 1000000, input.fail);
    await put(db, row).run();
    return json(row, 201);
  }
  const match = path.match(/^\/api\/replay\/(tr_\w+)$/);
  if (!match) return json({}, 404);
  const reason = input.reason;
  if (
    typeof reason !== "string" ||
    reason.trim().length < 5 ||
    reason.length > 140
  )
    return json({}, 400);
  const current = await db
    .prepare("SELECT body FROM traces WHERE id=? AND state='Failed'")
    .bind(match[1])
    .first();
  if (!current) return json({}, 409);
  const queued = transition(
    JSON.parse(current.body),
    "queue",
    reason.trim(),
    "operator",
  );
  const done = transition(
    queued,
    "complete",
    "Sandbox retry acknowledged",
    "worker",
  );
  const result = await db
    .prepare(
      "UPDATE traces SET state='Recovered', body=? WHERE id=? AND state='Failed'",
    )
    .bind(JSON.stringify(done), done.id)
    .run();
  return result.meta.changes === 1 ? json({ id: done.id }, 200) : json({}, 409);
}
export default {
  async fetch(req, env) {
    try {
      return await route(req, env.DB);
    } catch (error) {
      console.error(JSON.stringify({ kind: error.name, method: req.method }));
      return json({ error: "Service unavailable" }, 503);
    }
  },
};
