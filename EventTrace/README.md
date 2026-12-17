# EventTrace

A checkout incident simulator for practicing failure investigation and safe replay. Follow an order through five service spans, inspect the timeout and record why a retry was requested.

![Trace explorer with an interrupted payment and skipped dispatch](docs/explorer.png)

## Run locally

Use Node.js 24. From the repository root:

```sh
cd EventTrace
npm ci
npm test
npm run build
npm start
```

Visit http://127.0.0.1:3030. The default sandbox starts with 96 synthetic traces in memory. Restarting clears changes. No external credentials are required.

1. Search for **ORD-42000**. Payments timed out after 1,200 ms. Dispatch was skipped.
2. Expand the payload, then choose **Replay event**. Enter a reason such as “Payment service restored”.
3. Open **Audit log** to see both the operator decision and worker acknowledgement. Select the entry to return to the original failure. A second browser tab receives the update over WebSocket.
4. Use **Simulate event** to generate another success or timeout.

![Operator confirming a sandbox replay](docs/replay.png)

## How replay works

The React and TypeScript client reads the latest 500 traces from Express. A WebSocket notification triggers a fresh snapshot. The volume histogram covers the hour ending at the latest trace. P95 uses the nearest rank of original durations.

```mermaid
flowchart TD
 A[Failed trace] --> B{Operator token and reason valid?}
 B -->|No| C[Reject request]
 B -->|Yes| D{Atomic update from Failed}
 D -->|Conflict| E[409 Duplicate or ineligible]
 D -->|Success| F[Queued with audit entry]
 F --> G[Polling worker]
 G --> H[Local handler]
 G --> I[Redis lease and Kafka topic]
 I --> J[Kafka consumer]
 J --> K[Conditional recovery update]
 H --> K
 K --> L[Notify connected clients]
```

The queued record doubles as a retry queue. In MongoDB the status predicate and history update apply to one document. Redis limits repeated publication for ten seconds. If a publish fails, a later poll can try again. Duplicate Kafka delivery is possible. The conditional recovery update accepts only the first acknowledgement. Real external side effects would require provider-level idempotency and reconciliation.

## Optional infrastructure

With Docker Compose installed, stop the local server, set OPERATOR_KEY in your shell to a private value and run `docker compose up --build`. This starts MongoDB, Redis and single-broker Kafka. Check the connection label, replay a failure, then restart the app container to check persistence. This configuration needs separate integration validation.

| Endpoint | Access | Result |
| --- | --- | --- |
| GET /api/traces | Viewer | Snapshot and mode |
| POST /api/session | JSON key | One-hour operator JWT |
| POST /api/simulate | Operator | 201, synthetic trace. Set fail to true for a timeout |
| POST /api/replay/:id | Operator | 202 queued, 400 invalid reason, 409 ineligible |

Use a Bearer token on operator requests. The reason must contain at least five non-padding characters and fit in 140 characters. With no OPERATOR_KEY the local demo issues operator tokens freely. Read access is public. Do not expose this sandbox to the internet or enter real customer data.

## Verification and boundaries

Run `npm test` for workflow, access checks and a 25-request race. The five service spans are simulated in process. Recovery acknowledges a synthetic retry and never charges a card. There is no production telemetry ingestion, individual user identity or immutable audit storage. The audit view is limited to the current snapshot. A production deployment would need those controls plus authentication for reads, retention rules and broker monitoring.

Built with AI assistance as a portfolio sandbox.

An optional GitHub Actions template is included in ci.example.yml. To activate it, place it in the repository root under .github/workflows/eventtrace.yml.

## Edge deployment and verification

The hosted edition uses the same React client and state machine with a separate Worker API. It uses the hosting platform’s private access boundary. Anyone with site access can run simulations. It does not use the Express operator key. The UI polls every five seconds. Synthetic events persist in D1, so avoid private information in retry reasons.

In this edition one conditional SQL write stores both the replay decision and simulated acknowledgement. There is no Kafka consumer on the edge. The JSON download contains the original spans and the complete retry history for the selected trace.

After the normal build, run:

```sh
node edge/build.js
node --test edge/verify.js
```

The build embeds the browser bundle and CSS into out/index.mjs. Deploy it as a Worker with a D1 binding named DB and apply edge/0001.sql as a migration before use. Run only behind private access controls. The SQL tests use Node SQLite to exercise the same statements locally, including 25 competing requests for a single failure. They do not test the remote D1 service.

The Express edition limits unsuccessful operator logins per IP within a one-minute window. Counters are process-local. Use a trusted identity provider and shared limits before exposing any API publicly.
