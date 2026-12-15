# Distributed Consistency, High-Scale Data & Resilience (`scale` Mode)

Apply these patterns to eliminate dual-write data loss, concurrency races, cascading third-party failures, slow reporting queries, and risky schema migrations across ERPs, B2B SaaS, and high-throughput APIs.

---

## 1. Transactional Outbox & Idempotent Consumer Inbox

**The Dual-Write Bug:** Updating PostgreSQL and calling `broker.publish()` / `stripe.charges.create()` / `sendWebhook()` in one request handler guarantees permanent state drift whenever the process crashes or times out between the two network calls.

### Producer: Atomic Local Transaction (`outbox_events`)
```sql
CREATE TABLE outbox_events (
  id              UUID PRIMARY KEY, -- UUIDv7 (monotonically ordered)
  tenant_id       UUID NOT NULL,
  aggregate_type  TEXT NOT NULL,    -- e.g. 'SALES_INVOICE'
  aggregate_id    UUID NOT NULL,
  event_type      TEXT NOT NULL,    -- e.g. 'sales.invoice.posted.v1'
  payload         JSONB NOT NULL,
  traceparent     TEXT,
  status          TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'PUBLISHED', 'DEAD')),
  attempts        INT  NOT NULL DEFAULT 0,
  next_attempt_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  published_at    TIMESTAMPTZ
);

CREATE INDEX idx_outbox_poll ON outbox_events (next_attempt_at, id) WHERE status = 'PENDING';
```

### Relay Worker Pattern (`FOR UPDATE SKIP LOCKED`)
Poll in bounded batches (`100` rows) across multiple stateless worker replicas without duplicate lock contention:
```sql
WITH batch AS (
  SELECT id FROM outbox_events
   WHERE status = 'PENDING' AND next_attempt_at <= NOW()
   ORDER BY next_attempt_at ASC, id ASC
   LIMIT 100
   FOR UPDATE SKIP LOCKED
)
SELECT o.* FROM outbox_events o JOIN batch b ON b.id = o.id;
```
On broker ack -> `UPDATE outbox_events SET status = 'PUBLISHED', published_at = NOW()`. On failure -> increment `attempts`, compute `next_attempt_at = NOW() + backoff_with_jitter(attempts)`, and move to `status = 'DEAD'` + alert after max retries (`e.g., 10`).

### Consumer: Idempotent Inbox (`processed_events`)
Outbox delivery is **at-least-once**. Every consumer wraps its business side effects and an insert into `processed_events(consumer_name, event_id, processed_at)` inside **one local DB transaction** (`INSERT ... ON CONFLICT DO NOTHING` -> if `0` rows inserted, acknowledge and skip).

---

## 2. Sagas: Orchestration vs. Choreography

Never use distributed Two-Phase Commit (`2PC` / `XA`) across network services or external APIs. Use **Sagas** composed of local ACID transactions plus explicit **Compensating Actions**:

| Pattern | Mechanism | Best Fit | Failure Trap to Avoid |
|---|---|---|---|
| **Choreography** | Services react directly to domain events (`InvoicePosted` -> Email + Analytics projection) | `2–3` loosely coupled, non-cyclic side effects / read projections | "Pinball architecture" when `4+` services form hidden event cycles with no single owner of workflow state |
| **Orchestration** *(ERP Default)* | Persistent **Saga State Machine** sends explicit commands (`ReserveStock` -> `CapturePayment` -> `PostInvoice`) and drives reverse compensations on failure (`RefundPayment` -> `ReleaseStock`) | Multi-step commercial flows (Order-to-Cash, Intercompany settlement, Tenant provisioning) | Making the orchestrator hold business invariants instead of coordinating domain modules |

**Compensation Rule:** Every forward Saga step must document its exact compensating command, and compensating commands must themselves be **idempotent** and retriable until convergence.

---

## 3. Concurrency Control Selection Matrix

Choose the narrowest mechanism that preserves the business invariant under parallel load:

| Scenario | Recommended Mechanism | Implementation Rule |
|---|---|---|
| **Single-row quota, ticket, or balance decrement** | **Atomic Conditional `UPDATE`** | `UPDATE quotas SET used = used + $1 WHERE tenant_id = $2 AND used + $1 <= max_limit RETURNING used;` (`0` rows = limit reached) |
| **Multi-line inventory reservation or sequence allocation** | **Pessimistic Row Lock (`SELECT ... FOR UPDATE`)** | Keep transaction `< 20ms` (zero external HTTP calls while holding lock!); **always sort target IDs ascending** before locking to prevent AB/BA deadlocks |
| **Collaborative form editing (Draft Order, Item Master, PO)** | **Optimistic Concurrency Control (`version INT`)** | `UPDATE orders SET ..., version = version + 1 WHERE id = $1 AND version = $2;` -> return HTTP `409 Conflict` with fresh state if `0` rows match |
| **Preventing overlapping date/time bookings or tax schedules** | **PostgreSQL `EXCLUDE USING gist`** | Enforced natively in the storage engine over `DATERANGE` / `TSTZRANGE` |
| **Single-flight external job (cron close, bank feed sync)** | **Transactional Advisory Lock (`pg_try_advisory_xact_lock`)** | Auto-releases on transaction end; avoids orphaned Redis locks if a worker OOMs |

---

## 4. API Idempotency & High-Scale Pagination Contracts

### HTTP Command Idempotency (`Idempotency-Key`)
Require `Idempotency-Key` on every state-mutating `POST` / `PATCH` command:
1. Key storage on `(tenant_id, actor_id, endpoint, idempotency_key)` storing `request_sha256`, `status` (`IN_PROGRESS` | `COMPLETED`), `http_status`, `response_body`, and `expires_at` (`24h–72h`).
2. If key exists with a **different** `request_sha256` -> reject with `422 Unprocessable Entity` (key reuse bug).
3. If key exists with `IN_PROGRESS` -> return `409 Conflict` (`Retry-After: 1`).
4. If key exists with `COMPLETED` -> replay exact `http_status` and `response_body` without re-executing domain logic.

### Cursor (Keyset) Pagination Over Deep `OFFSET`
`OFFSET 100000 LIMIT 50` forces the database to scan and discard `100,000` rows on every request.
- Allow bounded `OFFSET` (`page <= 100`, `per_page <= 100`) only on small master-data admin tables.
- Require **Keyset / Cursor Pagination** on ledgers, audit logs, orders, and feeds backed by a matching composite index:
  ```sql
  -- Index: (tenant_id, posting_date DESC, id DESC)
  SELECT * FROM journal_entries
   WHERE tenant_id = $1
     AND (posting_date, id) < ($2::date, $3::uuid)
   ORDER BY posting_date DESC, id DESC
   LIMIT 50;
  ```

---

## 5. CQRS & OLTP-vs-OLAP Reporting Isolation

ERP and B2B platforms die at month-end when executives run 5-year P&L, General Ledger drilldowns, and AR Aging reports on the same primary connection pool handling live warehouse barcode scans and checkout writes.

1. **Tier 1 (Up to ~5M Ledger Rows):** Route read-only reports to a **Read Replica** + maintain **Materialized Balance Summaries** (`account_period_balances(tenant_id, company_id, fiscal_period_id, account_id, cost_center_id, debit_sum, credit_sum)`) updated incrementally via triggers or outbox projections, plus PostgreSQL `REFRESH MATERIALIZED VIEW CONCURRENTLY` (requires a `UNIQUE` index).
2. **Tier 2 (5M–500M+ Rows / Heavy Multi-Dimensional BI):** Stream OLTP changes via CDC / Outbox into a dedicated columnar analytical store (**ClickHouse**, **DuckDB/Parquet**, **BigQuery**, or **Snowflake** modeled with `dbt`). Enforce strict query timeouts (`statement_timeout = '3s'` on OLTP app roles; `'30s'` on reporting replica roles).

---

## 6. Resilience: Timeouts, Retries + Jitter, Circuit Breakers & Bulkheads

Assume every external dependency (payment PSP, tax authority e-invoicing API, SMTP, LLM provider, shipping carrier) will stall or return `503` during peak hours:

1. **Explicit Timeout Budgets:** Never use infinite default HTTP client timeouts. Set `connect_timeout <= 2s` and `read_timeout <= 5s` (always strictly less than the upstream caller/gateway timeout). Never hold a DB transaction open across an outbound network call.
2. **Bounded Retries With Full Jitter:** Retry **only** transient errors (`408`, `429`, `502`, `503`, `504`, network reset) and **only** when the downstream call carries an idempotency key. Use exponential backoff with full jitter (`sleep = random(0, min(cap, base * 2^attempt))`) capped at `3` inline retries—push longer recovery to the async Outbox/Queue.
3. **Circuit Breakers:** Trip open when failure rate exceeds threshold (e.g., `>= 50%` over `20` requests in `30s`), failing fast or queueing gracefully (e.g., accept order into `PENDING_TAX_STAMP` queue if government e-invoicing API is down) rather than exhausting all web worker threads.
4. **Workload Bulkheads:** Isolate connection pools and worker queues by criticality:
   - `q:critical` — Interactive auth, checkout, stock reservation, payment webhooks.
   - `q:standard` — Transactional emails, outbox projections.
   - `q:bulk` — 100k-row CSV imports, batch PDF generation, nightly MRP/revaluation runs (with per-tenant concurrency caps—see **`ABD-TENANTS`**).

---

## 7. Zero-Downtime Migrations & Automated Invariant Reconciliation

### Expand -> Backfill -> Verify -> Cutover -> Contract
Never run lock-heavy or breaking DDL (`ALTER TABLE ... RENAME COLUMN`, `DROP COLUMN`, un-concurrent `CREATE INDEX`, or `NOT NULL` with volatile rewrite) directly in a single deploy while old application containers are still serving traffic:
1. **Expand:** Add nullable column / new table; build indexes with `CREATE INDEX CONCURRENTLY`; add constraints `NOT VALID` then `VALIDATE CONSTRAINT`.
2. **Dual-Write & Backfill:** Deploy code writing to both old and new structures; backfill historical rows in throttled batches (`1,000–5,000` rows per tx).
3. **Verify & Cutover:** Assert `0` discrepancy between old and new columns; switch reads to new column.
4. **Contract:** Remove old writes in next release, then drop retired column/table.

### Continuous Business Invariant Reconciliation
Observability requires verifying **data truth**, not just CPU and HTTP `200`s. Schedule automated reconciliation assertions emitting high-severity alerts if any query returns rows:
- **GL Equilibrium:** Any `POSTED` `journal_entry` where `SUM(debit_minor) <> SUM(credit_minor)`.
- **Ledger-to-Projection Parity:** Any account or warehouse item where `SUM(ledger_entries) <> materialized_balance`.
- **Reservation Bounds:** Any `stock_balances` row where `qty_reserved < 0` or `qty_on_hand < 0` (when negative stock policy is disabled).
- **Outbox Liveness:** Any `outbox_events` row stuck in `PENDING` older than `5 minutes` or entering `DEAD`.
