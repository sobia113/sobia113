import { DatabaseSync } from "node:sqlite";
export function local(schema) {
  const db = new DatabaseSync(":memory:");
  db.exec(schema);
  return {
    prepare(sql) {
      const s = db.prepare(sql);
      const bind = (...args) => ({
        bind,
        all: () => ({ results: s.all(...args) }),
        first: () => s.get(...args),
        run: () => ({ meta: s.run(...args) }),
      });
      return bind();
    },
    batch: (items) => items.map((i) => i.run()),
  };
}
