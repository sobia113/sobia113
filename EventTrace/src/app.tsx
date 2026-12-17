import { useState, useEffect, useRef } from "react";
import { createRoot } from "react-dom/client";
import {
  Activity,
  Layers3,
  History,
  Search,
  Plus,
  RotateCw,
  Check,
  X,
  Clock3,
  CircleAlert,
  ArrowUpRight,
  Server,
  Workflow,
} from "lucide-react";
import { type Row, time, duration } from "./model";
import { TraceDetail } from "./TraceDetail";
const hosted = document.documentElement.dataset.runtime === "edge";
function App() {
  const [rows, set] = useState<Row[]>([]),
    [selected, select] = useState(""),
    [filter, filterBy] = useState("All"),
    [query, search] = useState(""),
    [tab, view] = useState("Explorer"),
    [modal, show] = useState(""),
    [error, warn] = useState(""),
    [mode, configure] = useState(""),
    [live, connect] = useState(false),
    [pending, lock] = useState(false);
  const [offline, markOffline] = useState(false);
  const generation = useRef(0);
  async function refresh() {
    const request = ++generation.current;
    try {
      const d = await (
        await fetch("/api/traces", { cache: "no-store" })
      ).json();
      if (request !== generation.current) return;
      markOffline(false);
      set(d.rows);
      configure(d.mode + " · " + d.transport);
    } catch {
      if (request === generation.current) markOffline(true);
    }
  }
  useEffect(() => {
    refresh();
    if (hosted) {
      const timer = setInterval(refresh, 5000);
      return () => clearInterval(timer);
    }
    function open() {
      const socket = new WebSocket(location.origin.replace(/^http/, "ws"));
      socket.onopen = () => {
        connect(true);
        refresh();
      };
      socket.onmessage = refresh;
      socket.onclose = () => {
        connect(false);
        setTimeout(open, 3000);
      };
    }
    open();
  }, []);
  const visible = rows.filter(
    (r) =>
      (filter === "All" || r.status === filter) &&
      (r.id + r.order + r.error).toLowerCase().includes(query.toLowerCase()),
  );
  const row = visible.find((r) => r.id === selected) || visible[0];
  const failed = rows.filter((r) => r.status === "Failed");
  const latency = rows.map(duration).sort((a, b) => a - b);
  function reset() {
    filterBy("All");
    search("");
    select("");
    view("Explorer");
  }
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    lock(true);
    warn("");
    const data = new FormData(e.currentTarget);
    try {
      let authorization = "";
      if (!hosted) {
        const session = await fetch("/api/session", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ key: data.get("key") }),
        });
        if (!session.ok) throw Error("Check the operator key.");
        authorization = "Bearer " + (await session.json()).token;
      }
      const replay = modal === "Replay";
      const response = await fetch(
        "/api/" + (replay ? "replay/" + modalId : "simulate"),
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: authorization,
          },
          body: JSON.stringify({
            reason: data.get("reason"),
            fail: data.get("outcome") === "Failed",
          }),
        },
      );
      if (!response.ok)
        throw Error(
          response.status === 409
            ? "This trace is no longer eligible."
            : "Check the request and try again.",
        );
      reset();
      select(replay ? modalId : (await response.json()).id);
      show("");
      await refresh();
    } catch (e) {
      warn((e as Error).message);
    } finally {
      lock(false);
    }
  }
  const [modalId, target] = useState("");
  const now = rows[0]?.at || 0;
  const bins = Array.from({ length: 48 }, (_, i) =>
    rows.filter((r) => Math.floor((now - r.at) / 75000) === 47 - i),
  );
  const max = Math.max(1, ...bins.map((b) => b.length));
  return (
    <>
      <header>
        <div className="wrap flex items-center gap-8">
          <strong className="flex items-center gap-2">
            <Workflow size={26} />
            EventTrace
          </strong>
          <nav>
            {["Explorer", "Services", "Audit log"].map((t, i) => {
              const Icon = [Layers3, Server, History][i];
              return (
                <button
                  key={t}
                  aria-pressed={tab === t}
                  className={tab === t ? "active" : ""}
                  onClick={() => view(t)}
                >
                  <Icon />
                  {t}
                </button>
              );
            })}
          </nav>
          <small className="ml-auto">{mode}</small>
        </div>
      </header>
      <main className="wrap">
        <div className="flex justify-between items-center gap-3 flex-wrap">
          <div>
            <div className="eyebrow">
              CHECKOUT PIPELINE &nbsp; / &nbsp; SIMULATED DATA
            </div>
            <h1>{tab === "Explorer" ? "Trace explorer" : tab}</h1>
          </div>
          <div className="flex items-center gap-5">
            <small>
              {offline
                ? "Offline"
                : hosted
                  ? "Auto-refresh · 5s"
                  : live
                    ? "Connected"
                    : "Reconnecting…"}
            </small>
            <button
              className="primary"
              onClick={() => {
                warn("");
                show("Simulate");
              }}
            >
              <Plus />
              Simulate event
            </button>
          </div>
        </div>
        {offline && (
          <p role="alert">
            Snapshot unavailable. <button onClick={refresh}>Retry</button>
          </p>
        )}
        {error && !modal && <p role="alert">{error}</p>}
        {tab === "Explorer" ? (
          <>
            <section className="stats">
              {[
                "Total traces",
                "Open failures",
                "Recovered",
                "P95 duration",
              ].map((t, i) => {
                const Icon = [Layers3, CircleAlert, RotateCw, Clock3][i];
                return (
                  <article key={t}>
                    <small>
                      <Icon />
                      {t}
                    </small>
                    <h2>
                      {
                        [
                          rows.length,
                          failed.length,
                          rows.filter((r) => r.status === "Recovered").length,
                          (latency[Math.ceil(rows.length * 0.95) - 1] || 0) +
                            " ms",
                        ][i]
                      }
                    </h2>
                  </article>
                );
              })}
              <article>
                <small>
                  <Activity />
                  Trace volume · 60 min to latest
                </small>
                <div className="bars">
                  {bins.map((b, i) => (
                    <div
                      key={i}
                      title={b.length + " traces"}
                      style={{ height: (b.length / max) * 100 + "%" }}
                    >
                      <div
                        style={{
                          height:
                            (b.filter((r) => r.status === "Failed").length /
                              (b.length || 1)) *
                              100 +
                            "%",
                        }}
                      />
                    </div>
                  ))}
                </div>
              </article>
            </section>
            <div className="layout">
              <section>
                <div className="tools flex gap-2 flex-wrap">
                  <label className="flex items-center gap-2 grow">
                    <Search />
                    <input
                      aria-label="Search traces"
                      placeholder="Find trace, order or error"
                      value={query}
                      onChange={(e) => search(e.target.value)}
                    />
                  </label>
                  <select
                    aria-label="Status"
                    value={filter}
                    onChange={(e) => filterBy(e.target.value)}
                  >
                    {["All", "Failed", "Queued", "Passed", "Recovered"].map(
                      (s) => (
                        <option key={s} value={s}>
                          {s === "All" ? "All statuses" : s}
                        </option>
                      ),
                    )}
                  </select>
                </div>
                <div className="list">
                  <div className="gridrow labels">
                    <span>TIME · UTC</span>
                    <span>ORDER / TRACE</span>
                    <span>STATUS</span>
                    <span>DURATION</span>
                  </div>
                  {visible.map((r) => (
                    <button
                      key={r.id}
                      className={"gridrow " + (r === row ? "picked" : "")}
                      onClick={() => select(r.id)}
                    >
                      <code>{time(r.at)}</code>
                      <div>
                        <b>{r.order}</b>
                        <code>{r.id}</code>
                      </div>
                      <em className={r.status}>{r.status}</em>
                      <code>{duration(r)} ms</code>
                    </button>
                  ))}
                  {!visible.length && (
                    <button onClick={reset}>No matches · Clear filters</button>
                  )}
                </div>
              </section>
              {row && (
                <TraceDetail
                  row={row}
                  onRetry={() => {
                    target(row.id);
                    warn("");
                    show("Replay");
                  }}
                />
              )}
            </div>
          </>
        ) : (
          <section className="panel">
            {tab === "Services" ? (
              rows[0]?.spans.map((s, i) => {
                const count = rows.filter(
                  (r) => r.spans[i].state === "Failed",
                ).length;
                return (
                  <button
                    key={s.name}
                    onClick={() => {
                      reset();
                      search(s.name + " timed out");
                    }}
                  >
                    <Server />
                    {s.name}
                    <small className="ml-auto">{count} original timeouts</small>
                  </button>
                );
              })
            ) : (
              <>
                {!rows.some((r) => r.history.length) &&
                  "No retries yet. Replay a failed trace to record a decision."}
                {rows
                  .flatMap((r) => r.history.map((h) => ({ ...h, row: r })))
                  .sort((a, b) => b.at - a.at)
                  .map((h) => (
                    <button
                      key={h.row.id + h.status}
                      onClick={() => {
                        reset();
                        select(h.row.id);
                      }}
                    >
                      <code>{new Date(h.at).toISOString()}</code>
                      {h.row.order}
                      <em className={h.status}>{h.status}</em>
                      {h.actor} · {h.reason}
                    </button>
                  ))}
              </>
            )}
          </section>
        )}
        <footer>
          Latest 500 traces · Original durations exclude retries · Sandbox
          events never move funds
        </footer>
      </main>
      {modal && (
        <div className="overlay">
          <form
            role="dialog"
            aria-modal="true"
            aria-label={modal + " event"}
            onKeyDown={(e) => {
              if (e.key === "Escape") show("");
            }}
            onSubmit={submit}
          >
            <h3>{modal} event</h3>
            {modal === "Replay" ? (
              <>
                <small>
                  {modalId} · Retry in the sandbox. The original failure stays
                  visible.
                </small>
                <label>
                  Reason for replay
                  <input
                    autoFocus
                    name="reason"
                    required
                    minLength={5}
                    maxLength={140}
                    placeholder="What changed since the failure?"
                  />
                </label>
              </>
            ) : (
              <label>
                Simulated outcome
                <select autoFocus name="outcome">
                  <option>Failed</option>
                  <option>Passed</option>
                </select>
              </label>
            )}
            {mode.startsWith("Locked") && (
              <label>
                Operator key
                <input type="password" name="key" required />
              </label>
            )}
            {error && <p role="alert">{error}</p>}
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  show("");
                  warn("");
                }}
              >
                Cancel
              </button>
              <button disabled={pending} className="primary">
                Confirm {modal.toLowerCase()}
              </button>
            </div>
          </form>
        </div>
      )}
    </>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
