---
name: abd-tenants
description: "Multi-Tenant SaaS Architecture engineering playbook covering tenancy model selection (Pooled/RLS vs Schema-per-Tenant vs DB-per-Tenant vs Silo/Hybrid), end-to-end tenant context propagation (HTTP, DB RLS, Repositories, Caches, Object Storage, Async Queues, Webhooks, AI/RAG), Noisy Neighbor defense, Control Plane vs Regional Data Plane routing, automated onboarding/offboarding, zero-downtime Pool-to-Silo migrations, and tenant isolation audits. Use whenever the user mentions ABD-TENANTS, multi-tenancy, tenant_id, SaaS isolation, Row-Level Security (RLS), noisy neighbor, silo vs pool, tenant onboarding/offboarding, white-label domains, or B2B workspace separation."
---

# ABD-TENANTS

**"Just add `tenant_id`" is not an architecture.** The moment your second customer asks for separate branding, billing, webhooks, or strict isolation, treating `tenant_id` as optional metadata leaks data into the wrong query, queue, cache key, vector index, or audit log. Build invariant tenant boundaries once so infrastructure can evolve beneath them without rewriting product logic.

---

## Operating Modes & Reference Routing

Select the mode matching the request (or run `audit` when reviewing an existing SaaS codebase):

| Mode | Trigger | Focus & Deliverable | Reference |
|---|---|---|---|
| **`architect`** | Designing a new SaaS or splitting single-tenant | Define tenant primitive (org/workspace/account), pick Pool vs Hybrid vs Silo + stack, plan Control vs Data Plane | Inline Matrix + [scale-lifecycle-and-audit.md](references/scale-lifecycle-and-audit.md) |
| **`isolate`** | Reviewing or implementing DB, API, cache, queue, or AI boundaries | `FORCE ROW LEVEL SECURITY`, repository scoping, storage/cache key prefixes, queue payload/dequeue checks, AI RAG/token caps | [isolation-and-data-boundaries.md](references/isolation-and-data-boundaries.md) |
| **`scale`** | Fixing noisy-neighbor lag, DB connection exhaustion, or queue backlogs | Per-tenant rate limits, queue shaping/partitions, leading `(tenant_id, ...)` indexes, PgBouncer/RDS Proxy, tenant observability | [scale-lifecycle-and-audit.md](references/scale-lifecycle-and-audit.md) |
| **`migrate`** | Moving Pool → Silo/Region or retrofitting single-tenant apps | Expand/backfill/verify/cutover runbook, placement feature flags, GDPR offboarding & tenant-scoped backup/restore | [scale-lifecycle-and-audit.md](references/scale-lifecycle-and-audit.md) |
| **`audit`** | Pre-launch or enterprise compliance review | Full 12-Point Multi-Tenant Gate across Auth, DB, Async, Cache, Storage, Observability, and Lifecycle (pair with `ABD-PUBLISH`) | [isolation-and-data-boundaries.md](references/isolation-and-data-boundaries.md), [scale-lifecycle-and-audit.md](references/scale-lifecycle-and-audit.md) |

---

## Core Invariants (7 Non-Negotiable Laws)

1. **AuthN is Global; AuthZ is Tenant-Scoped:** One user can belong to multiple workspaces. Never collapse identity login into active tenant authorization, and **never** trust a client-supplied `tenant_id` without validating membership/token claims server-side.
2. **Enforce Isolation at the Database Boundary Too:** Application filters alone fail on the first forgotten `WHERE` clause or `findById()`. Use PostgreSQL `FORCE ROW LEVEL SECURITY` (or unscoped-blocked tenant repositories) as the last line of defense.
3. **Internal Queues & Webhooks Are NOT Trusted Boundaries:** The quietest cross-tenant leaks happen in async workers. Every job payload carries `tenant_id`, workers re-verify ownership on dequeue, set DB tenant context, and namespace `Idempotency-Key` by tenant.
4. **Everything Shared Must Be Tenant-Keyed:** Composite indexes lead with `tenant_id`; Redis/cache keys prefix `t:{tenant_id}:...`; object storage paths nest `/{tenant_id}/...`; logs, metrics, and audit trails tag `tenant_id`.
5. **Provisioning Creates Context, Not Just a Row:** Creating a tenant must atomically initialize default RBAC memberships, config/branding, entitlements/quotas, storage/queue namespaces, and observability baseline.
6. **Start Pooled with Escape Hatches:** Do not build dedicated stacks before earning enterprise contracts, and do not hardcode single-region/single-pool assumptions that trap future enterprise upgrades.
7. **Never Hardcode Tenant Branches:** `if (tenant === 'acme')` in application code guarantees rot. Drive branding, limits, compliance tier, and feature flags from data/entitlements.

---

## Tenancy Model Selection Matrix

Isolation is a spectrum (*Apartment Building* vs *Detached House*), not a permanent one-way door:

| Model | Isolation | Infra Cost | Onboarding & Releases | Best Fit |
|---|---|---|---|---|
| **Shared DB + Shared Schema (Pooled + RLS)** | Logical (+ DB RLS engine) | Lowest (`3–5x` cheaper COGS vs Silo; `50–80%` infra savings) | Instant onboarding; single migration/deploy | Default for API-first SaaS, startups, SMB tiers |
| **Shared DB + Schema per Tenant** | Medium (namespace separation) | Moderate | Automated schema migration per tenant; **table explosion** degrades DB above `~1k–2k` tenants (`2k tenants × 40 tables = 80k tables`) | Mid-market teams needing cleaner logical backup/migration |
| **Separate DB per Tenant (Bridge/Silo DB)** | High (physical DB boundary) | High | Needs automated provisioning + routing directory + pooling | Enterprise/compliance tiers (HIPAA, GDPR residency, custom restore) |
| **Single-Tenant Silo (Dedicated Stack)** | Highest (compute + DB isolated) | Highest | Slowest unless fully IaC-automated (Terraform/CDK) | Strict regulated enterprises paying dedicated-stack margins |
| **Hybrid (Pooled SMB + Silo Enterprise)** | Tier-driven (`Placement` config) | Optimized by margin | Control plane routes each tenant to Pooled or Dedicated plane | Mature/scaling B2B SaaS converting enterprise deals |

**Practical Decision Rule:** Start on **Shared DB + Shared Schema + `FORCE ROW LEVEL SECURITY`**, with an explicit `TenantContext` + Control Plane placement hint so premium tenants can later graduate to **Dedicated DB / Regional Data Plane** with zero product-code rewrites.

---

## End-to-End Request & Async Pipeline

```
Client Request (subdomain / custom domain / API key / JWT org_id)
  │
  ▼
[1. Tenant Resolution Middleware] ──▶ Validate user-tenant membership (reject spoofed headers/IDs)
  │                                  Load immutable TenantContext (id, plan, flags, placement, quotas)
  ▼
[2. Noisy Neighbor & Entitlement Gate] ──▶ Per-tenant token bucket + tier feature check
  │
  ├──▶ [Synchronous DB] BEGIN -> SET LOCAL app.tenant_id = '<id>' -> RLS / Scoped Repo -> COMMIT
  ├──▶ [Cache / Files / AI] Keys: t:{id}:... | Paths: /tenants/{id}/... | Vector namespace + token cap
  └──▶ [Async Queue] Enqueue {tenant_id, resource_id, idempotency_key}
                         └─▶ Worker: Re-verify ownership -> Set DB tenant_id -> Execute -> Tag logs/metrics
```

---

## AI / Vibe-Engineering 3-Step Multi-Tenant Build Protocol

Never prompt an AI *"build a multi-tenant SaaS in one shot"* or *"make my single-tenant app serve all customers"* without explicit boundaries—AI will sprinkle manual `WHERE tenant_id = ?` filters and miss a `/reports/export` query 30 days later:

1. **Lock Specs Upfront (Before Codegen):** Define `tenant_id` on every tenant table, leading `tenant_id` indexes (avoiding `~1M` row `4.8s` full-table scans), `FORCE ROW LEVEL SECURITY`, and `memberships(tenant_id, user_id, role)` (`Owner` / `Admin` / `Member`) + global `users` in your spec before generating UI/endpoints.
2. **Build & Verify in 4 Strict Layers:**
   `[1] Tenancy + RLS/Scoped Repo` (verify) → `[2] Tenant RBAC + Multi-Org Switcher` (verify) → `[3] Subdomains / CNAME Custom Domains + Auto-SSL + White-Label Theme` (verify) → `[4] Stripe Mapping + Pre-Mutation Plan Quotas` (verify).
3. **Run Adversarial Cross-Tenant Break Tests:** Require an automated test acting as `user @ tenant_1` trying to `SELECT`, `UPDATE`, and bulk-`EXPORT` a record owned by `tenant_2`—confirming the database/API rejects every attempt (`test: isolation PASS`).

---

## Audit & Review Deliverable Format

When auditing an existing codebase in `audit` mode, inspect routes, middleware, DB schema/migrations, ORM/SQL helpers, cache/S3 wrappers, queue workers, and webhooks. Report findings sorted **Cross-Tenant Data Leak (Critical) → Policy/Context Drift & Async Leaks (High) → Noisy Neighbor / Indexing Gaps (Medium) → Lifecycle/Compliance Debt (Low)** with exact `file:line`, crossed boundary, concrete exploit/leak path, and minimal structural fix.
