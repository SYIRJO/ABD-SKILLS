---
name: abd-design
description: "Enterprise System Design & ERP Architecture playbook for establishing new projects with a qualified architecture blueprint and auditing or refactoring existing codebases against production system design principles. Covers NFR & capacity math, Modular Monolith vs Microservices, DDD Bounded Contexts, Double-Entry General Ledger, Inventory Ledger & Reservations (FIFO/WAC), Document Lifecycles (Draft -> Posted -> Reversed), Fiscal Period Locks, Multi-Currency FX Rounding, SoD/ABAC, Hybrid JSONB vs EAV, Transactional Outbox, Sagas, Idempotency, Concurrency (FOR UPDATE/OCC), CQRS/OLTP-OLAP split, Resilience, and ADRs. Use whenever the user mentions ABD-DESIGN, system design, software or ERP architecture, architecture review/audit, new project architecture plan, modular monolith, bounded contexts, ledger/inventory modeling, outbox/saga/CQRS, or scalability refactoring."
---

# ABD-DESIGN

**CRUD tables plus REST controllers do not make a system architecture.** Under real concurrency, financial audits, custom-field requests, and multi-department workflows, naive CRUD apps drift into negative inventory, unbalanced money columns, silent in-place edits on posted invoices, lost dual-write events, and cross-module database spaghetti. `ABD-DESIGN` enforces invariant-driven system design—establishing decision-complete blueprints for new projects and diagnosing or remediating structural flaws in existing codebases.

---

## Operating Modes & Reference Routing

Select the mode matching the request (combine `blueprint` + `erp` when establishing a new ERP or transactional B2B platform, or `audit` + `apply` when upgrading an existing repo):

| Mode | Trigger | Focus & Deliverable | Reference |
|---|---|---|---|
| **`blueprint`** | Starting/planning a new project, system, or major subsystem | **8-Phase System Design Plan**: Quantified NFRs & capacity math, Topology choice, Bounded Context Map, Data/Ledger invariants, Outbox/Async contracts, Security/SoD, Observability, ADRs & vertical-slice build order | [greenfield-blueprint-and-plan.md](references/greenfield-blueprint-and-plan.md) |
| **`audit`** | Checking/reviewing an existing project's architecture or PR | Map actual module/DB/async boundaries and score against the **15-Point System Design Qualification Gate** with `file:line` evidence, failure modes, and ranked fixes | [audit-gate-and-remediation.md](references/audit-gate-and-remediation.md) |
| **`apply`** | Applying system design principles or refactoring an existing codebase | Incremental **Strangler & Expand-Contract** execution: enforce module boundaries in CI, retrofit append-only ledgers, wrap dual-writes in an Outbox, lock TOCTOU races, split OLAP from OLTP | [audit-gate-and-remediation.md](references/audit-gate-and-remediation.md), [distributed-scale-and-resilience.md](references/distributed-scale-and-resilience.md) |
| **`erp`** | Designing or fixing Finance, Inventory, Orders, Procurement, Manufacturing, HR, or Approvals | Double-Entry GL ($\sum \text{Dr} = \sum \text{Cr}$), Inventory Ledger & ATP Reservations, FIFO/WAC Costing, `Draft -> Posted -> Reversed` lifecycle, Fiscal Period Locks, Multi-Currency FX Rounding, SoD/ABAC, Hybrid `JSONB`, Temporal Master Data | [erp-core-and-domain-patterns.md](references/erp-core-and-domain-patterns.md) |
| **`scale`** | Fixing concurrency bugs, lost events, slow reports, third-party outages, or zero-downtime migrations | Transactional Outbox + Idempotent Inbox, Orchestrated vs Choreographed Sagas, `SELECT ... FOR UPDATE` vs OCC, `Idempotency-Key`, Cursor Pagination, CQRS/OLAP split, Bulkheads, Circuit Breakers, Retries + Jitter | [distributed-scale-and-resilience.md](references/distributed-scale-and-resilience.md) |

---

## Core Invariants (10 Non-Negotiable Laws)

1. **Bound Every Box With Math First:** Quantify traffic (avg/peak QPS, Read:Write ratio), p95/p99 latency budgets, 1–5 year data growth, Availability SLO, and **RPO / RTO** before choosing databases, queues, or topologies.
2. **Modular Monolith First; Distribute Only by Earned Threshold:** Start as a single deployable **Bounded-Context Modular Monolith** sharing one ACID database engine with logically isolated module schemas/tables. Extract a microservice only when independent scaling, fault isolation, or team autonomy demonstrably requires paying network/saga tax.
3. **Strict Bounded-Context Data Ownership:** Every table has **exactly one owning module**. Cross-module `JOIN`s and direct foreign-key mutations across domains are prohibited; modules collaborate exclusively through explicit in-process public interfaces and domain events.
4. **Money, Stock & Entitlements Are Append-Only Ledgers:** Never model account balances, wallet funds, inventory quantities, or leave/credit balances as a single mutable `UPDATE ... SET balance = ?` column. Persist immutable ledger entries as the source of truth and maintain materialized balance tables purely as verified projections.
5. **Posted Business Documents Never Mutate In-Place:** Enforce a strict state machine (`DRAFT -> SUBMITTED -> APPROVED -> POSTED -> REVERSED`). Once `POSTED`, headers, financial/stock lines, and captured snapshots (party tax ID, item price, tax rate, UoM factor) are immutable; corrections emit linked contra-entry **Reversal Documents** within an open fiscal period.
6. **ACID Inside a Boundary; Transactional Outbox Across Boundaries:** Never dual-write to a database and a message broker, webhook, email, or external API inside one request handler. Commit domain state and an `outbox_events` row in the **same local DB transaction**, then relay asynchronously with `FOR UPDATE SKIP LOCKED` or CDC.
7. **Idempotency Is Mandatory at Every Edge & Consumer:** Require `Idempotency-Key` (scoped by tenant/actor + payload hash) on every state-mutating POST/command endpoint, and track `processed_events(consumer, event_id)` in every async worker so retries never double-charge, double-ship, or double-post.
8. **Hybrid Typed Schema + `JSONB` Over EAV; Temporal Master Data:** Keep core query/accounting columns strictly typed (`NUMERIC` / minor-unit `BIGINT` for money—never IEEE-754 `FLOAT`) and store tenant/industry custom fields in validated `JSONB` with `GIN`/expression indexes. Use effective-dated temporal ranges (`valid_from`, `valid_to`) for price lists, tax rules, and BOM revisions.
9. **Isolate Heavy OLAP Reads From Live OLTP Writes:** Never run multi-million-row trial balances, aging reports, dashboards, or bulk CSV exports directly against hot transactional lock paths. Offload to read replicas, concurrent materialized views, or CDC-fed analytical marts, and enforce **Keyset/Cursor Pagination** on list APIs.
10. **Enforce Architecture Mechanically (DB + CI, Never Tribal Memory):** Guard module imports in CI (`dependency-cruiser`, `ArchUnit`, custom AST check), enforce invariants with DB constraints/triggers (`sum(debit) = sum(credit)`, `available >= 0`, `FORCE ROW LEVEL SECURITY`), and run scheduled invariant reconciliation jobs.

---

## Topology Selection Matrix

| Topology | Deployment & Data Boundary | Operational Tax | Choose When |
|---|---|---|---|
| **Bounded-Context Modular Monolith** *(Default)* | Single deployable + 1 background worker binary; 1 Postgres cluster with strict per-module table ownership | Lowest (1 CI/CD pipeline, local ACID transactions, zero network serialization) | New ERPs, B2B SaaS, teams `1–40` engineers, `< 5k` write QPS, complex multi-domain workflows |
| **Modular Core + Extracted Heavy Workers** | Monolith handles core OLTP; isolated worker pools handle OCR/AI, MRP runs, PDF/EDI batching, or OLAP sync | Low-Moderate (shared event/outbox contract, bulkheaded CPU/RAM pools) | CPU/memory-heavy background workloads risking noisy-neighbor starvation of interactive APIs |
| **Domain Services / Microservices** | Independent deployables, each owning its physical DB cluster; async Outbox/Broker + Orchestrated Sagas | Highest (distributed tracing, contract testing, eventual consistency, per-service SRE) | `40+` engineers across autonomous org units, heterogeneous runtime/compliance zones, or extreme asymmetric scale |

---

## Reference Enterprise & ERP Execution Pipeline

```
Client / EDI / Webhook Request (Idempotency-Key + W3C traceparent)
  │
  ▼
[1. Edge & Context Gate] ──▶ AuthN -> Resolve Tenant/Company Context -> Per-Tenant Rate Limit
  │
  ▼
[2. Governance & Policy Gate] ──▶ RBAC + Dimensional ABAC (Entity/Branch/Warehouse/Limit)
  │                               Segregation of Duties (Maker != Approver != Payer)
  │                               Fiscal Period Guard (Reject writes into HARD_CLOSED period)
  ▼
[3. Idempotency & Concurrency Gate] ──▶ Dedupe (tenant_id, idempotency_key)
  │                                     Acquire ordered row lock (FOR UPDATE) or OCC version check
  ▼
[4. Local ACID Domain Transaction]
  ├──▶ Validate state machine transition (e.g. APPROVED -> POSTED) & snapshot master-data attributes
  ├──▶ Append immutable Double-Entry GL / Inventory Ledger rows + update materialized balance projection
  └──▶ Insert domain event into `outbox_events` (zero dual-write) ──▶ COMMIT
          │
          ▼
[5. Async Outbox Relay] ──▶ Broker / Queue (Interactive vs Bulk Bulkheads)
          ├──▶ Idempotent Downstream Domain Consumers / Orchestrated Saga Steps
          ├──▶ Signed Outbound Webhooks / External ERP & Bank Connectors (Circuit Breaker + Jitter)
          └──▶ CQRS Read Projections / Materialized Views / OLAP Financial & BI Marts
```

---

## Mode Execution & Deliverable Contracts

### A. Establishing a New Project (`blueprint` mode)
Before writing application code, load [greenfield-blueprint-and-plan.md](references/greenfield-blueprint-and-plan.md) (plus [erp-core-and-domain-patterns.md](references/erp-core-and-domain-patterns.md) for ERP/financial domains) and produce a **Qualified System Design Plan** containing all 8 required sections:
1. **Quantified NFR & Capacity Budget** (QPS, storage Year 1/3/5, p95/p99 latency, SLO, RPO/RTO).
2. **Bounded Context Map & Module Ownership Rules** (owning tables, public contracts, CI boundary rule).
3. **Topology & Technology Justification** (backed by concise **ADRs** listing rejected alternatives and trade-offs).
4. **Core Data, Ledger & Document Lifecycle Schemas** (PK strategy, money/UoM precision, immutable ledgers, state machines, custom-field strategy, composite indexes).
5. **Consistency, Concurrency & Async Architecture** (ACID vs Outbox boundaries, locking strategy, Saga/compensation table, `Idempotency-Key` & cursor pagination rules).
6. **Governance, Access & Compliance Model** (Tenant/Company isolation, RBAC + ABAC, SoD matrix, fiscal period & immutable audit controls).
7. **Resilience, OLTP/OLAP Split & Observability Plan** (bulkheads, timeouts/circuit breakers, read models, W3C tracing, nightly ledger/projection reconciliation checks).
8. **Phased Vertical-Slice Execution Plan** (strictly ordered milestones where every slice passes the **15-Point Qualification Gate** before advancing).

### B. Checking or Refactoring an Existing Project (`audit` / `apply` modes)
Load [audit-gate-and-remediation.md](references/audit-gate-and-remediation.md), inspect the repository's module structure, DB migrations/schemas, transaction boundaries, state transitions, queue workers, and reporting queries, and deliver:
1. **15-Point System Design Qualification Scorecard** (`PASS` / `WARN` / `FAIL` per control).
2. **Prioritized Architectural Findings** ordered **Critical (Financial/Stock Corruption, Lost Money/Events, Broken Posted Immutability) → High (Cross-Module DB Coupling, TOCTOU Races, Dual-Writes, Missing Idempotency) → Medium (OLTP/OLAP Lock Contention, EAV/`N+1`/Offset Bloat, Missing Timeouts/Bulkheads) → Low (Missing ADRs, Reconciliation, or CI Boundary Checks)** with exact `file:line`, violated law, concrete failure scenario, and **Expand-Contract** fix.
3. **When `apply` is requested:** Implement structural fixes incrementally behind verified invariant and parallel concurrency tests—never propose risky big-bang rewrites.

### Cross-Skill Coordination (`ABD-*` Suite)
- Pair multi-tenant data-plane, `FORCE ROW LEVEL SECURITY`, and noisy-neighbor isolation details with **`ABD-TENANTS`**.
- Pair concurrency (`x50` parallel TOCTOU), contract, and stepped `k6` load verification with **`ABD-TEST`**.
- Pair pre-launch security hardening, OWASP boundary verification, and Do-Not-Deploy release gating with **`ABD-PUBLISH`**.
- Pair public marketing/catalog SSR, Core Web Vitals, and structured data surfaces with **`ABD-SEO`**.
