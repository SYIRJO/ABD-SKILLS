# Greenfield System Design Blueprint & Qualification Plan (`blueprint` Mode)

Use this playbook whenever establishing a **new project, ERP platform, SaaS backend, or major subsystem**. Never allow code generation to start from ad-hoc CRUD prompts—produce a decision-complete **Qualified System Design Plan** across all 8 phases below first.

---

## Phase 1: Problem Framing, Actors & Quantified NFR Budget

Every architecture choice is justified by numbers, not trends. Compute or bound these metrics upfront (state explicit assumptions if exact figures are not yet provided):

1. **Actors & Workload Mix:** Interactive human operators, high-frequency API/EDI integrations, scheduled batch closures (payroll, depreciation, MRP, FX revaluation), and analytical report readers.
2. **Traffic & Throughput Math:**
   - $\text{Avg Read QPS} = \frac{\text{DAU} \times \text{Reads/User/Day}}{86{,}400}$, $\quad \text{Avg Write QPS} = \frac{\text{DAU} \times \text{Writes/User/Day}}{86{,}400}$
   - $\text{Peak QPS} = \text{Avg QPS} \times \text{Peak Multiplier}$ *(use `3x–5x` general SaaS; `10x+` for month-end ERP close, flash sales, or payroll cutoff)*
3. **Storage & 5-Year Growth Projection:**
   - $\text{Annual Hot DB Growth} = \text{Documents/Day} \times 365 \times (\text{Avg Header Bytes} + \text{Lines/Doc} \times \text{Line Bytes}) \times \text{Index Overhead (1.5x–2.0x)}$
   - Separate **Relational OLTP** (journals, orders, inventory ledgers) from **Object Storage** (PDF invoices, attachments, EDI payloads, backups) and **Cold/OLAP Archive**.
4. **Latency, Availability & Recovery Targets:**

| Tier | Availability | Max Downtime/Yr | Typical p95 Read / Write | RPO (Max Data Loss) | RTO (Max Recovery) |
|---|---|---|---|---|---|
| **Internal Tool / MVP** | `99.5%` | `~43.8h` | `<= 300ms` / `<= 600ms` | `<= 1 hour` | `<= 4 hours` |
| **Standard B2B SaaS / Mid-Market ERP** | `99.9%` | `~8.76h` | `<= 150ms` / `<= 300ms` | **`0` committed financial tx** (WAL streaming) | `<= 30–60 min` |
| **Mission-Critical Enterprise / Core Ledger** | `99.99%` | `~52.6m` | `<= 80ms` / `<= 200ms` | **`0` (Sync standby + Multi-AZ)** | `<= 5 min` (Auto-failover) |

---

## Phase 2: Domain Discovery & Bounded Context Map

Partition the system by **business capability and invariant ownership**, never by technical horizontal layers alone:

### Canonical ERP & Enterprise Bounded Contexts
- **`identity-org` (Supporting/Generic):** Users, authentication, tenants, legal entities (`companies`), branches, cost centers, fiscal calendars, RBAC/ABAC policies, SoD rules.
- **`master-data` (Supporting):** Chart of Accounts templates, Business Partners (Customers/Vendors with effective-dated addresses/tax IDs), Item Catalog, Units of Measure (UoM), Tax Codes, Currency & FX Rates.
- **`sales-o2c` (Core — Order-to-Cash):** Quotations -> Sales Orders -> Delivery Instructions -> Customer Invoices -> Credit Notes.
- **`procurement-p2p` (Core — Procure-to-Pay):** Requisitions -> Purchase Orders -> Goods Receipt Notes (GRN) -> 3-Way Match (`PO <-> GRN <-> Vendor Bill`).
- **`inventory-wms` (Core):** Warehouses/Bins, Stock Reservations (ATP), Append-Only Inventory Movements Ledger, Lot/Serial tracking, Cycle Counts, Costing Layers (FIFO / Moving Weighted Average).
- **`manufacturing-mrp` (Core, when applicable):** Multi-level Bills of Materials (BOM), Routings, Work Orders, Raw Material Backflushing, WIP Valuation.
- **`finance-gl` (Core — System of Record):** Chart of Accounts, Immutable Double-Entry General Ledger, AR/AP Sub-Ledgers & Aging, Bank Reconciliation, Tax Ledger, Fiscal Period Close, FX Revaluation.
- **`hr-payroll` (Core/Supporting, when applicable):** Employees, Contracts, Attendance/Leave Ledgers, Payroll Runs & Statutory Deductions -> Summary GL Posting.
- **`reporting-analytics` (Read-Only CQRS/OLAP):** Trial Balance, P&L, Balance Sheet, Cash Flow, Stock Valuation, Executive BI Marts.

### Context Mapping Rules
1. **Single Table Owner:** `sales-o2c` never writes to `inventory_movements` or `journal_entries` directly; it invokes `inventory.public` commands or emits `SalesInvoiceApproved` via the Transactional Outbox for `finance-gl` to post.
2. **Anti-Corruption Layer (ACL):** Wrap every external payment gateway, government e-invoicing API (e.g., ZATCA, Peppol, FatturaPA), bank feed, or legacy ERP behind an adapter translating foreign schemas into clean internal domain types.

---

## Phase 3: Modular Monolith Directory & CI Boundary Blueprint

Structure the repository so module boundaries are visible in the file tree and enforced on every commit:

```text
src/
  shared/                     # Kernel ONLY: UUIDv7, Money(minor, currency), Outbox, TenantContext, Clock, Errors
  modules/
    finance-gl/
      public/                 # ONLY folder other modules may import (Commands, DTOs, Query Facade, Domain Events)
      internal/
        domain/               # Entities, Value Objects, Double-Entry & Period-Lock Invariants (zero ORM imports)
        application/          # Command/Event Handlers, Transaction orchestration
        infrastructure/       # Module-owned DB tables/migrations, Repositories, Outbox producers
        api/                  # HTTP/RPC routes delegating strictly to application handlers
    inventory-wms/
      public/
      internal/ ...
    sales-o2c/
      public/
      internal/ ...
```

**Mechanical Boundary Rule (CI Mandatory):** Configure `dependency-cruiser` (TS/JS), `ArchUnit` (Java/Kotlin), `import-linter` (Python), or `NetArchTest` (.NET) in CI to **fail the build** if `modules/<A>/**` imports anything from `modules/<B>/internal/**` or references `<B>`'s ORM table definitions.

---

## Phase 4: Canonical Data Architecture Rules

Lock these physical schema conventions before creating migration `0001`:

1. **Primary Keys:** Use **`UUIDv7`** (time-ordered UUIDs) for all transactional tables—globally unique across shards/integrations without UUIDv4 random B-tree page-split fragmentation. Keep human-readable gapless document numbers (`INV-2026-000142`) in a separate unique column generated **only at `POSTED` transition** via a per-(tenant, company, fiscal_year, doc_type) locked counter row.
2. **Money & Quantities:** Store money as **exact `NUMERIC(19, 4)`** (or `BIGINT` minor units) paired explicitly with `currency_code CHAR(3)`. Store quantities/UoM factors as `NUMERIC(19, 6)`. **Ban `FLOAT` / `REAL` / `DOUBLE PRECISION`** across financial and stock schemas.
3. **Multi-Tenancy & Multi-Entity Columns:** Every operational table carries `tenant_id` (with PostgreSQL `FORCE ROW LEVEL SECURITY`—see **`ABD-TENANTS`**) and `company_id` (`legal_entity_id`). Composite indexes and unique constraints always lead with `(tenant_id, company_id, ...)`.
4. **Immutability & Soft-Delete Policy:**
   - **Transactional Ledgers & Posted Documents:** Strictly **append-only** (no soft-delete, no hard-delete, no `UPDATE` on financial columns; reverse via contra-entries).
   - **Master Data (`customers`, `items`, `accounts`):** Use `is_active = false` / `archived_at` deactivation flags rather than hard deletes so historical FKs remain intact. Where unique constraints apply to active master records, use partial unique indexes (`WHERE archived_at IS NULL`).
5. **Custom Fields:** Hybrid typed columns + validated `custom_fields JSONB NOT NULL DEFAULT '{}'::jsonb` (never EAV tables).

---

## Phase 5: Phased Vertical-Slice Execution Order

Every greenfield implementation plan must sequence work into testable architectural slices—**never** build 40 CRUD screens before wiring auth, tenancy, ledgers, and outbox infrastructure:

| Slice | Scope | Exit Gate Before Advancing |
|---|---|---|
| **Slice 0: Architectural Spine** | Repo layout + CI boundary linter, `TenantContext` + `FORCE ROW LEVEL SECURITY`, RBAC/ABAC + SoD middleware, `Idempotency-Key` middleware, `outbox_events` + relay worker, W3C tracing, RFC 9457 errors | Cross-tenant break test passes; CI rejects cross-module `internal/` import; outbox relay survives simulated crash |
| **Slice 1: Master Data & Governance Core** | Legal Entities, Fiscal Calendars/Period Lock guard, Currencies/FX service, Chart of Accounts, Partners & Items (with hybrid `JSONB` schema validator + temporal price/tax lookup) | Period lock rejects writes to `HARD_CLOSED` month; temporal tax/price "as-of" query verified |
| **Slice 2: Immutable Ledgers (System of Record)** | Double-Entry General Ledger (`journal_entries` + `journal_lines` + DB zero-sum trigger) & Inventory Movements Ledger + Reservation/ATP engine | Parallel (`x50`) reservation race test proves `0` oversells; unbalanced journal rejected at DB constraint level |
| **Slice 3: Core Operational Lifecycles** | End-to-end vertical workflows (e.g., `Order-to-Cash` or `Procure-to-Pay`) with `Draft -> Submitted -> Approved -> Posted -> Reversed`, master-data snapshotting, and gapless sequence numbering on `POSTED` | Posting generates balanced GL + Inventory ledger entries via Outbox/orchestration; Reversal restores exact net-zero balances; SoD blocks self-approval |
| **Slice 4: CQRS Read Models, Integrations & Ops** | Concurrent Materialized Views / OLAP financial & aging reports, ACL external connectors (webhooks, payments, e-invoicing) with circuit breakers, nightly ledger-vs-projection reconciliation job, backup restore drill | `k6` load test hits p95 latency targets under concurrent report + checkout load; restore drill meets RPO/RTO |

---

## Required Greenfield Deliverable Template

When running in `blueprint` mode, output a structured specification document with these exact sections:

1. **System Context & Quantified NFR Budget** *(Traffic, Storage 1/3/5-yr, Latency p95/p99, SLO, RPO/RTO)*
2. **Architecture Topology & Stack ADRs** *(ADR-001 Topology, ADR-002 Database & Isolation, ADR-003 Async/Outbox, ADR-004 OLTP/OLAP Reporting—each stating Context, Decision, Rejected Alternatives, Trade-offs)*
3. **Bounded Context Map & Module Contracts** *(Modules, owned tables, public commands/queries, domain events, external ACLs)*
4. **Core Data Model, Ledgers & State Machines** *(Key tables, PK/Money/JSONB rules, state transitions, leading composite indexes)*
5. **Consistency, Concurrency & Resilience Controls** *(ACID vs Outbox boundaries, locking rules, `Idempotency-Key`, timeouts, bulkheads, circuit breakers)*
6. **Governance, Security & Compliance Matrix** *(Tenancy, RBAC/ABAC, SoD conflict pairs, fiscal locks, immutable audit log)*
7. **Observability & Reconciliation Runbook** *(SLIs/SLOs, trace propagation, automated invariant reconciliation queries)*
8. **Vertical-Slice Implementation Roadmap & 15-Point Qualification Sign-Off** *(Ordered slices 0..4 with concrete verification gates)*
