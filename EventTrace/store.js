import { simulate, transition } from "./engine.js";
export async function storage() {
  let coll;
  const local = new Map();
  if (process.env.MONGO_URI) {
    const { MongoClient } = await import("mongodb");
    const client = await new MongoClient(process.env.MONGO_URI).connect();
    coll = client.db("eventtrace").collection("traces");
    await coll.createIndex({ at: -1 });
  }
  const add = async (row) =>
    coll ? coll.insertOne({ ...row, _id: row.id }) : local.set(row.id, row);
  const list = async () =>
    coll
      ? coll.find().sort({ at: -1 }).limit(500).toArray()
      : Array.from(local.values())
          .sort((a, b) => b.at - a.at)
          .slice(0, 500);
  if (!(await list()).length)
    for (let i = 0; i < 96; i++)
      await add(
        simulate(
          i,
          [0, 4, 11, 17, 28, 35, 47, 63, 74, 85].includes(i),
          Date.now() -
            Math.floor(i / 6) * 222000 -
            [0, 5000, 12000, 25000, 91000, 152000][i % 6],
        ),
      );
  async function update(id, action, reason, actor) {
    const old = coll ? await coll.findOne({ _id: id }) : local.get(id);
    const next = transition(old, action, reason, actor);
    if (!next) return false;
    if (coll)
      return (
        (await coll.replaceOne({ _id: id, status: old.status }, next))
          .modifiedCount === 1
      );
    local.set(id, next);
    return true;
  }
  const pending = async () =>
    coll
      ? coll.find({ status: "Queued" }).toArray()
      : [...local.values()].filter((r) => r.status === "Queued");
  return { add, list, update, pending };
}
