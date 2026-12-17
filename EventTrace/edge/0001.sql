CREATE TABLE traces (id TEXT PRIMARY KEY, stamp INTEGER NOT NULL, state TEXT NOT NULL, body TEXT NOT NULL);
--> statement-breakpoint
CREATE INDEX latest ON traces(stamp DESC);
