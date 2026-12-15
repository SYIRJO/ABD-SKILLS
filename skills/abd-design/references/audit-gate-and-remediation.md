# Existing Project Architecture Audit & Safe Remediation (`audit` & `apply` Modes)

Use this playbook when inspecting an existing codebase to check compliance with system design principles (`audit`) or when refactoring a live project to enforce them (`apply`).

---

## 1. 4-Step Architectural Reconnaissance Protocol

Before scoring or proposing changes, trace the codebase systematically across four planes:

1. **Module & Dependency Plane:**
   - Map top-level directories/packages and trace cross-module imports.
   - Check whether business domains own distinct schemas/tables or whether controllers/services reach directly into foreign ORM models and shared "god tables".
2. **Data, Precision & Concurrency Plane:**
   - Scan migrations/schemas for `FLOAT`/`DOUBLE` on money/qty, standalone mutable `balance`/`wallet`/`stock` columns without append-only ledgers, EAV attribute tables, missing `(tenant_id, ...)` leading composite indexes, and destructive `DELETE` / in-place `UPDATE` handlers on posted financial or operational documents.
   - Trace every read-check-write sequence (`SELECT ... -> if (...) -> UPDATE/INSERT`) for missing `FOR UPDATE` row locks, atomic conditional `UPDATE`s, or OCC `version` guards.
3. **Async, Integration & Consistency Plane:**
   - Hunt **dual-writes**: request handlers or service methods committing to the DB and directly calling message brokers, webhooks, emails, or external HTTP APIs without a Transactional Outbox.
   - Check mutating endpoints for `Idempotency-Key` enforcement, queue workers for `processed_events` deduplication, and HTTP clients for explicit timeouts, circuit breakers, and jittered retries.
4. **Scale, Reporting & Operability Plane:**
   - Inspect list and export routes for `N+1` ORM loops, unbounded `SELECT *`, and deep `OFFSET` pagination.
   - Check whether heavy aggregate/reporting queries execute against primary OLTP tables without statement timeouts, replicas, or materialized projections.
   - Verify W3C trace correlation, structured logs, zero-downtime migration hygiene, and automated reconciliation jobs.

---

## 2. The 15-Point System Design Qualification Gate

Score every new project blueprint (`blueprint` sign-off) and every existing project (`audit` scorecard) against all 15 controls (`PASS` / `WARN` / `FAIL`):

| # | Pillar | Qualification Control | Failure Red Flag |
|---|---|---|---|
| **01** | **Foundations** | Quantified NFRs (QPS, storage growth, p95/p99, SLO, RPO/RTO) & ADRs recorded | Architecture picked by hype with zero traffic/storage math or trade-off record |
| **02** | **Topology** | Right-sized topology (Modular Monolith default; microservices justified by hard thresholds) | Distributed microservices for a 4-person CRUD app, or an unmodularized spaghetti monolith |
| **03** | **Boundaries** | Strict Bounded-Context table ownership + mechanical CI import enforcement | Cross-domain SQL joins, circular service imports, zero CI boundary checks |
| **04** | **Precision** | Exact `NUMERIC` / minor-unit `BIGINT` + explicit currency/Base-UoM everywhere | `FLOAT`/`DOUBLE`/`Number` float math on money, tax, FX, or stock quantities |
| **05** | **Ledgers** | Append-only immutable ledgers for money, stock, and credits (+ DB zero-sum constraint for GL) | `UPDATE accounts SET balance = balance - ?` or `UPDATE products SET stock = ?` with no ledger |
| **06** | **Lifecycles** | Deterministic `Draft -> Submitted -> Approved -> Posted -> Reversed` + master-data snapshots + gapless numbering on `POSTED` | Editing or deleting `POSTED` invoices in-place; joining mutable customer/tax tables on old invoices |
| **07** | **Governance** | Multi-tenant/entity isolation (`FORCE RLS`), RBAC + dimensional ABAC, Maker-Checker SoD, Fiscal Period Locks | Creator can approve own PO/journal; back-dated postings mutate closed fiscal months |
| **08** | **Concurrency** | Atomic conditional `UPDATE`, ordered `SELECT ... FOR UPDATE`, or OCC `version` on contested state | Read-then-write TOCTOU in app memory allowing negative stock or double coupon/wallet spend |
| **09** | **Outbox** | Transactional Outbox for cross-module/external events (zero dual-writes) | `await db.save(); await kafka.send();` or `await sendWebhook()` inside request flow |
| **10** | **Idempotency** | `Idempotency-Key` on mutating APIs + `processed_events` dedupe in async consumers + Saga compensations | Retrying a timed-out POST or redelivered queue job creates duplicate invoices or charges |
| **11** | **Extensibility** | Hybrid typed columns + schema-validated `JSONB` + temporal `DATERANGE` master data | EAV `attribute_values` 10-way joins, or overwriting historical tax/price rates in-place |
| **12** | **Query Scale** | Leading composite indexes, zero `N+1` loops, bounded Cursor/Keyset pagination | Unbounded `SELECT *` exports (`OOM`), `OFFSET 50000`, or missing `(tenant_id, ...)` indexes |
| **13** | **OLTP / OLAP** | Heavy analytics, financial statements, and exports isolated from hot OLTP write locks | Multi-join dashboard/aging queries blocking live checkout/warehouse transactions |
| **14** | **Resilience** | Explicit outbound timeouts, retries + jitter, circuit breakers, and interactive-vs-bulk queue bulkheads | Default infinite HTTP timeouts; one tenant's 50k CSV import stalls all interactive jobs |
| **15** | **Operability** | Expand-Contract zero-downtime migrations, W3C tracing, and scheduled ledger/projection reconciliation | Table-locking `ALTER` migrations in prod; zero automated checks detecting balance drift |

**Qualification Rule:** Any `FAIL` on controls **`04`, `05`, `06`, `07`, `08`, `09`, or `10`** disqualifies an ERP or financial/transactional system from production sign-off until remediated.

---

## 3. High-Frequency Anti-Patterns (Kill on Sight)

| Codebase Smell | Real Production Consequence | Minimal Structural Replacement |
|---|---|---|
| `UPDATE wallets SET balance = balance - 100` | Unauditable balance drift; race conditions under parallel requests | Append-only `wallet_ledger` + atomic locked projection update + nightly reconciliation |
| Editing or hard-deleting an issued Invoice | Broken tax audit trail, sub-ledger/GL mismatch, illegal sequence gap | Lock `POSTED` rows via DB trigger; issue linked `Credit Note` / contra-entry `Reversal` |
| `SERIAL` invoice number assigned on `DRAFT` save | Abandoned drafts or rolled-back transactions leave illegal sequence gaps | Assign number atomically from `document_sequences` row only during `-> POSTED` commit |
| `OrderService` joining `gl_accounts` + `warehouse_bins` directly | Impossible to change or test any domain independently; schema lock-in | Public module facade commands/queries + Outbox domain events + CI import rule |
| EAV tables (`custom_field_values`) for tenant extensions | Queries slow by `10x–50x` once line items exceed 100k rows | Validated `custom_fields JSONB` column + `GIN` / targeted expression indexes |
| Calling Stripe / e-Invoicing HTTP API inside `BEGIN ... COMMIT` | External 4s latency holds DB row/connection locks -> pool exhaustion (`503`) | Persist `PENDING_CAPTURE` + Outbox row -> commit fast -> call external API in worker with `Idempotency-Key` |

---

## 4. Safe Incremental Remediation Playbook (`apply` Mode)

When applying system design fixes to an existing project, **never freeze feature delivery for a multi-month big-bang rewrite**. Execute narrow, verifiable **Strangler & Expand-Contract** patches:

### Recipe A: Carve Module Boundaries Into a Tangled Monolith
1. Create `modules/<domain>/{public,internal}` and move the highest-churn domain (e.g., `inventory` or `billing`) behind an explicit `public/` facade first.
2. Replace cross-domain direct ORM reads with `public/` query methods; replace direct cross-domain writes with local Outbox events.
3. Add a CI dependency rule locking the newly cleaned module **immediately** so entanglement cannot creep back while remaining modules are migrated one by one.

### Recipe B: Retrofit an Immutable Ledger Behind a Mutable Balance/Stock Column
1. **Expand:** Create the append-only `*_ledger` table alongside the existing `balance` / `qty_on_hand` column.
2. **Seed & Dual-Write:** Inside a single transaction per entity, insert one `OPENING_BALANCE` ledger row matching the current column value, and update every mutation path to both append a ledger entry **and** update the column atomically (wrapped in `SELECT ... FOR UPDATE`).
3. **Verify:** Run a reconciliation check for 1–2 release cycles asserting `SUM(ledger.delta) == entity.balance` across `100%` of records.
4. **Lock:** Revoke ad-hoc `UPDATE` pathways so **only** the ledger posting repository updates the materialized balance projection.

### Recipe C: Eliminate Dual-Writes With an Outbox Seam
1. Introduce `outbox_events` and a background `SKIP LOCKED` relay worker.
2. Replace inline `broker.publish(...)` / `webhook.send(...)` calls inside DB transactions with `outboxRepo.enqueue(tx, event)`—keeping downstream payload schemas identical so consumers require zero breaking changes other than adding `processed_events` deduplication.

---

## 5. Required Audit & Remediation Deliverable Format

Structure `audit` (and pre-`apply`) reports strictly as follows:

1. **Architecture Snapshot & Qualification Verdict:** Current topology, detected bounded contexts (or coupling hotspots), and overall verdict (`QUALIFIED`, `CONDITIONALLY QUALIFIED`, or `DISQUALIFIED — BLOCKING INTEGRITY RISKS`).
2. **15-Point Qualification Scorecard:** Compact table scoring controls `01..15` (`PASS` / `WARN` / `FAIL`) with 1-line evidence per row.
3. **Prioritized Findings (`Critical -> High -> Medium -> Low`):**
   - **Location:** Exact `file:line` / migration / schema object.
   - **Violated Invariant:** Which Core Law / Gate Control fails.
   - **Failure Scenario:** Concrete concurrency, crash, audit, or scale trigger that corrupts data or drops availability.
   - **Expand-Contract Fix:** Minimal, non-breaking code/SQL remediation + verification test (pair parallel concurrency/load proofs with **`ABD-TEST`** and security boundaries with **`ABD-PUBLISH`**).
