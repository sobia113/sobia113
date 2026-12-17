import http from "node:http";
import express from "express";
import { WebSocketServer } from "ws";
import { randomUUID, timingSafeEqual } from "node:crypto";
import jwt from "jsonwebtoken";
import { simulate } from "./engine.js";
import { storage } from "./store.js";
const db = await storage(),
  app = express(),
  secret = randomUUID();
const key = process.env.OPERATOR_KEY;
app.disable("x-powered-by");
app.use((req, res, next) => {
  res.set("X-Content-Type-Options", "nosniff");
  res.set("Cache-Control", "no-store");
  next();
});
const attempts = new Map();
setInterval(() => attempts.clear(), 60000).unref();
app.use(express.static("public"), express.json({ limit: "4kb" }));
const server = http.createServer(app);
const ws = new WebSocketServer({ server, maxPayload: 256 });
function notify() {
  for (const c of ws.clients) if (c.readyState === 1) c.send("refresh");
}
app.get("/api/traces", async (req, res) =>
  res.json({
    rows: await db.list(),
    mode: key ? "Locked" : "Sandbox",
    transport: process.env.BROKER ? "Kafka" : "Local",
  }),
);
app.post("/api/session", (req, res) => {
  if (!req.is("json")) return res.sendStatus(415);
  const count = (attempts.get(req.ip) || 0) + 1;
  if (key && count > 10) return res.sendStatus(429);
  attempts.set(req.ip, count);
  const input = Buffer.from(String(req.body?.key || ""));
  if (
    key &&
    (Buffer.byteLength(key) !== input.length ||
      !timingSafeEqual(input, Buffer.from(key)))
  )
    return res.sendStatus(403);
  attempts.delete(req.ip);
  res.json({
    token: jwt.sign({ role: "operator" }, secret, { expiresIn: "1h" }),
  });
});
app.use("/api", (req, res, next) => {
  if (!req.headers.authorization?.startsWith("Bearer "))
    return res.sendStatus(401);
  try {
    if (
      jwt.verify(req.headers.authorization?.slice(7), secret).role ===
      "operator"
    )
      return next();
  } catch {}
  res.sendStatus(401);
});
app.post("/api/simulate", async (req, res) => {
  const row = simulate(Date.now() % 1000000, req.body?.fail === true);
  await db.add(row);
  notify();
  res.status(201).json(row);
});
app.post("/api/replay/:id", async (req, res) => {
  const reason = req.body?.reason;
  if (
    typeof reason !== "string" ||
    reason.trim().length < 5 ||
    reason.length > 140
  )
    return res.sendStatus(400);
  if (!(await db.update(req.params.id, "queue", reason.trim(), "operator")))
    return res.sendStatus(409);
  notify();
  res.sendStatus(202);
});
async function consume(id) {
  // Simulate a successful retry. Never call a real payment provider.
  if (await db.update(id, "complete", "Sandbox retry acknowledged", "worker"))
    notify();
}
let publish = consume,
  cache;
if (process.env.BROKER) {
  const { Kafka } = await import("kafkajs");
  const kafka = new Kafka({
    clientId: "eventtrace",
    brokers: [process.env.BROKER],
  });
  const topic = "eventtrace.sandbox.retry",
    producer = kafka.producer(),
    consumer = kafka.consumer({ groupId: "eventtrace-workers" });
  await producer.connect();
  await consumer.connect();
  await consumer.subscribe({ topic, fromBeginning: true });
  await consumer.run({
    eachMessage: async ({ message }) => consume(message.value.toString()),
  });
  publish = (id) =>
    producer.send({ topic, messages: [{ key: id, value: id }] });
}
if (process.env.REDIS_URL) {
  const { createClient } = await import("redis");
  cache = createClient({ url: process.env.REDIS_URL });
  cache.on("error", (e) => console.error(e.message));
  await cache.connect();
}
let busy = false;
setInterval(async () => {
  if (busy) return;
  busy = true;
  try {
    for (const row of await db.pending()) {
      if (
        cache &&
        !(await cache.set("eventtrace:" + row.id, "1", { NX: true, EX: 10 }))
      )
        continue;
      await publish(row.id);
    }
  } catch (e) {
    console.error(e.message);
  } finally {
    busy = false;
  }
}, 1200);
server.listen(
  Number(process.env.PORT || 3030),
  process.env.CONTAINER ? "0.0.0.0" : "127.0.0.1",
);
app.use((error, req, res, next) => {
  const status =
    error.status === 400 || error.status === 413 ? error.status : 500;
  console.error(
    JSON.stringify({
      at: new Date().toISOString(),
      status,
      method: req.method,
      type: error.name,
    }),
  );
  res.status(status).json({
    error: status === 500 ? "Service unavailable" : "Invalid request",
  });
});
