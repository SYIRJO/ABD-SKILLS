# Scale, Noisy Neighbor Defense, Lifecycle & Audit Gate

## 1. Defending Against the "Noisy Neighbor" Problem
Pooled infrastructure fails when one heavy tenant's bulk import, webhook storm, or unindexed report starves interactive users in other tenants:

1. **Per-Tenant Rate Limiting & Quotas:** Apply distributed token buckets keyed by `(tenant_id, endpoint_class)` (e.g., via Redis) on top of global IP limits, with plan-tier burst/sustained overrides. Return HTTP `429` + `Retry-After` isolated strictly to the noisy tenant.
2. **Queue Shaping (Not Single FIFO):** Never dump bulk imports, webhook retries, and interactive user requests into one flat queue:
   - Classify workloads: **Interactive/Critical** vs **Background Bulk**.
   - Use **weighted fair queues**, **per-tenant concurrency caps**, or **tenant-partitioned topics** so 10,000 queued jobs from Tenant A cannot stall 1 urgent job from Tenant B.
3. **Composite Index Discipline:** Always place `tenant_id` as the **first** column in composite indexes (`(tenant_id, status, created_at)`, `(tenant_id, email)`), so B-tree lookups jump directly to one tenant's slice instead of full-scanning the table (an unindexed pooled table degrades linearly toward `~4.8s+` per query once approaching `1M` rows). Also avoid Schema-per-Tenant past `~1k–2k` customers where schema catalog bloat (`2,000 tenants × 40 tables = 80,000 tables`) slows DB metadata & backups.
4. **Connection Pooling (`PgBouncer` / `RDS Proxy`):** Dedicated schema/DB-per-tenant topologies quickly exhaust PostgreSQL `max_connections`. Pool connections in **transaction mode** (`PgBouncer`) alongside transaction-local `SET LOCAL app.tenant_id`.
5. **Tenant-Relative Observability:** Attach `tenant_id`, `plan_tier`, and `region/plane` to every structured log line, OpenTelemetry span, error alert, and DB slow-query trace. Support must be able to answer in seconds: *"Who is affected? Who is causing pressure? How do we throttle or pause just that tenant?"*

---

## 2. Control Plane vs. Regional Data Plane (Global & Enterprise Pattern)

When enterprise compliance (GDPR, HIPAA, data localization) or latency requires regional or silo placement:
- **Global Control Plane:** Holds global user authentication (`users`), tenant registry & placement routing map (`tenant_id -> region/cluster/tier`), billing & Stripe entitlements, and global feature flags.
- **Regional / Silo Data Planes:** Hold tenant operational data, object storage, background queues, and compute closest to users or residency zones.
- **Boring Tenant Moves (Zero-Downtime Pool -> Silo or Cross-Region):**
  1. **Expand:** Provision target silo/regional schema & dual-write or CDC replication.
  2. **Backfill:** Copy historical records scoped strictly by `tenant_id` with checksum verification.
  3. **Verify:** Assert row counts, balances, and foreign-key parity with `tenant_id` invariants.
  4. **Cutover:** Briefly pause/drain tenant writes (tenant-level control, zero global downtime), flip Control Plane routing pointer + placement feature flag, verify smoke health, then contract old source rows cleanly.
- **Feature Flags as Placement Tools:** Never store flags only in local per-region files. Anchor flags to global tenant identity while evaluating runtime rollout & placement rules consistently across API and background workers.

---

## 3. Tenant Lifecycle: Provisioning & Offboarding

### Idempotent Automated Onboarding
Provisioning must be a single transactional/orchestrated workflow (never manual SQL or support tickets):
1. Create immutable `tenant` record (`UUID` primary key + slug + `placement_hint` + `status`).
2. Create initial owner membership & seed default tenant RBAC roles.
3. Hydrate `tenant_settings` (branding, logo/palette for white-labeling, `CNAME` custom domain + auto-SSL, webhooks, default limits) + bind billing (`stripe_customer_id`, plan tier `Basic`/`Pro`/`Enterprise`, and hard **pre-mutation quotas** checked before every employee/invoice/resource insert, returning an upgrade prompt instead of silent overage).
4. Initialize scoped resources (storage prefix, queue partition if applicable) + log provisioning baseline event.

### Offboarding, Soft-Delete Retention & Tenant-Scoped Recovery
- **Right to Erasure (GDPR):** Support hard export (JSON/CSV bundle scoped strictly to `tenant_id`) followed by deterministic cascade purge across DB tables, cache keys, S3 prefixes, vector namespaces, and search indexes (retaining only legally mandated immutable financial/audit tombstones anonymized per policy).
- **Tenant-Scoped Backup & Restore:** In a pooled DB, restoring an entire database rolls back everyone. Maintain tenant-aware logical export/restore scripts (validated with `tenant_id` ownership checks and dry-run verification) so one customer's accidental mass delete can be recovered without collateral damage.

---

## 4. Common Multi-Tenant Anti-Patterns (Kill on Sight)

| Anti-Pattern | Failure Mode | Required Replacement |
|---|---|---|
| `if ($tenant === 'acme')` in business code | Unmaintainable branches, broken tests, upgrade lock-in | Data-driven `tenant_settings`, plan entitlements, and feature flags |
| Trusting `$_POST['tenant_id']` / `X-Tenant-Id` blindly | Instant cross-tenant IDOR / account takeover | Resolve from verified domain/token and assert user membership server-side |
| App-only `WHERE tenant_id = ?` without DB enforcement | One missed helper, ORM raw query, or background job leaks everything | `FORCE ROW LEVEL SECURITY` (`Pg`) or strict typed `ScopedRepository` |
| Unpartitioned shared FIFO queue + global rate limits | One tenant's import/burst DoSes every other tenant | Per-tenant token buckets + fair/weighted queues + concurrency caps |
| `Ctrl+C / Ctrl+V` codebase/DB cloning per customer | Fixing `1` bug requires patching `100` deployments (`0/100` rollout drift) & upgrading `100` schemas (`v2.0 -> v2.11` nightmare) | Single shared codebase + Pooled/Hybrid tenancy |
| Skipping billing/quota checks on write endpoints | Lowest-tier tenant (`5` staff limit) creates `41` staff & `14k` records on cheapest plan | Enforce atomic pre-insert quota checks bound to Stripe plan tier |
| Retrofitting `tenant_id` after `100+` tables & single-tenant assumptions | Months-long painful rewrite of auth, PKs, uniques, and caches | Establish the `TenantContext` + org primitive on Day 1 |

---

## 5. Technology Stack Reference (2026)
- **Databases & Isolation:** **PostgreSQL** (`FORCE ROW LEVEL SECURITY`, schemas, JSONB — primary default), **Supabase / Neon** (managed Postgres with RLS & branching), **PlanetScale / Vitess** (MySQL horizontal sharding).
- **Pooling & Caching:** **PgBouncer / RDS Proxy**, **Redis** (tenant-prefixed caches, sliding rate limits, queue partitions).
- **Backend Frameworks:** **Node.js / NestJS** (clean async-local-storage request scoping), **Laravel** (global scopes + `BelongsToTenant` + dedicated multi-tenant packages), **Django / FastAPI** (`django-tenants` for schema isolation), **Rails** (`acts_as_tenant`).
- **Edge & Infrastructure:** **Cloudflare for SaaS** (automated custom tenant domains + edge TLS), **Kubernetes** (namespace/pool isolation for enterprise tiers), **AWS / GCP / Azure** multi-region clusters.

---

## 6. 12-Point Multi-Tenant Production Readiness Gate

Verify every point before onboarding paying tenants or signing enterprise/compliance reviews:
1. [ ] Immutable `TenantContext` resolved once per request; AuthN (global) separated cleanly from AuthZ (tenant-scoped).
2. [ ] Zero client-trusted `tenant_id` / `org_id` parameters accepted without server-side membership validation.
3. [ ] Database enforcement active (`FORCE ROW LEVEL SECURITY` + `SET LOCAL` inside tx on Postgres, or mandatory scoped repo + no global `findById()`).
4. [ ] Composite unique constraints and leading indexes scoped by `tenant_id` (`(tenant_id, ...)`).
5. [ ] Cache keys (`t:{id}:...`), S3/file paths (`/tenants/{id}/...`), and AI/RAG vector namespaces strictly prefixed/filtered by tenant.
6. [ ] Background jobs carry `tenant_id`, re-check ownership on dequeue, establish DB tenant context, and scope `Idempotency-Key` by tenant.
7. [ ] Automated tests prove cross-tenant read/write/update/delete, queue replay, and cache-hit isolation fail closed (`403`/`404`).
8. [ ] Per-tenant rate limiting, bulk-vs-interactive queue shaping, and DB connection pooling active against noisy neighbors.
9. [ ] Billing/subscription entitlements (`seats`, `modules`, `AI token caps`) synced directly with runtime `TenantContext`.
10. [ ] Logs, traces, metrics, and audit trails include `tenant_id` with tenant-pause/throttle kill switches.
11. [ ] Automated idempotent onboarding and compliance-ready offboarding/GDPR export + purge verified.
12. [ ] Tenant-scoped backup/restore drill and Pool-to-Silo migration runbook documented (pair security gate with `ABD-PUBLISH` and concurrency/matrix tests with `ABD-TEST`).
