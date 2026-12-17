import { type Row, time, duration } from "./model";
import { CircleAlert, Check, X, RotateCw } from "lucide-react";
export function TraceDetail({
  row,
  onRetry,
}: {
  row: Row;
  onRetry: () => void;
}) {
  return (
    <section className="detail">
      <div className="flex items-center justify-between">
        <h3>{row.order}</h3>
        <em className={row.status}>{row.status}</em>
      </div>
      <code>
        {row.id} &nbsp; / &nbsp; PKR {row.amount.toLocaleString("en-US")}
      </code>
      {row.error && (
        <p>
          <CircleAlert /> {row.error}
        </p>
      )}
      <button
        className="download"
        onClick={() => {
          const a = document.createElement("a");
          a.href = URL.createObjectURL(
            new Blob([JSON.stringify(row, null, 2)], {
              type: "application/json",
            }),
          );
          a.download = row.id + ".json";
          a.click();
          setTimeout(() => URL.revokeObjectURL(a.href), 1000);
        }}
      >
        Download trace JSON
      </button>
      <h4>Original service path</h4>
      {row.spans.map((s, i) => (
        <div className={"span " + s.state} key={s.name}>
          <i>
            {s.state === "Failed" ? (
              <X />
            ) : s.state === "Passed" ? (
              <Check />
            ) : (
              "–"
            )}
          </i>
          {s.name}
          <div className="track">
            <div
              style={{
                marginLeft:
                  (row.spans
                    .slice(0, i)
                    .reduce(
                      (n, x) => n + (x.state === "Skipped" ? 0 : x.ms),
                      0,
                    ) /
                    duration(row)) *
                    100 +
                  "%",
                width:
                  s.state === "Skipped"
                    ? 0
                    : (s.ms / duration(row)) * 100 + "%",
              }}
            />
          </div>
          <code>{s.state === "Skipped" ? "Skipped" : s.ms + " ms"}</code>
        </div>
      ))}
      {row.status === "Failed" && (
        <button
          className="primary w-full mt-5"
          onClick={() => {
            onRetry();
          }}
        >
          <RotateCw />
          Replay event
        </button>
      )}
      {row.history.map((h) => (
        <div className="entry" key={h.status}>
          <b>{h.status}</b> · {time(h.at)} UTC
          <br />
          {h.reason}
        </div>
      ))}
      <details>
        <summary>Event payload</summary>
        <pre>
          {JSON.stringify(
            {
              order: row.order,
              amount: row.amount,
              currency: "PKR",
            },
            null,
            2,
          )}
        </pre>
      </details>
    </section>
  );
}
