# Data Isolation & Tenant Boundary Implementation

## 1. Tenant Resolution & `TenantContext`
Resolve tenant **once** at the HTTP boundary (or worker entrypoint) into an immutable `TenantContext` (`tenantId`, `slug`, `planTier`, `placementRegion`, `dataIsolationMode`, `featureFlags`, `quotas`). Pass that single object everywhere instead of letting services independently query billing tables, Redis flags, and env maps (which causes policy drift).

**Resolution hierarchy:**
1. **Verified API key / JWT `org_id` claim** for API-first SaaS (server maps key -> `tenant_id`).
2. **Subdomain / Custom Domain (`CNAME` + Auto-SSL)** (`alnour.app.com` or `alnour-clinic.com` CNAME'd to the platform) resolved via middleware **before** app code runs, hydrating logo/palette (`White Label`) from `tenants`.
3. **Header / Path Parameter** (`X-Tenant-ID`, `/orgs/{slug}/...`) **MUST** cross-check authenticated user membership (`SELECT 1 FROM tenant_memberships WHERE tenant_id = ? AND user_id = ?`). Never trust raw client `tenant_id`.

**Multi-org users & Tenant RBAC (`memberships`):** Keep `users` global (authentication) and enforce role-based access (`Owner`: billing/account closure; `Admin`: staff management; `Member`: own operational workspace) via `memberships(tenant_id, user_id, role)`. A single user (e.g., a doctor or consultant working across two clinics) uses a workspace switcher dropdown to switch active `TenantContext` safely with scoped session/claims.

---

## 2. Database-Layer Enforcement (Pooled Schema)

### PostgreSQL Row-Level Security (RLS)
`ENABLE ROW LEVEL SECURITY` alone is NOT enough — table owners and superusers bypass it silently. Always apply **`FORCE ROW LEVEL SECURITY`** and connect app traffic as a non-superuser role without `BYPASSRLS`:

```sql
ALTER TABLE invoices ADD COLUMN tenant_id UUID NOT NULL REFERENCES tenants(id);
CREATE INDEX idx_invoices_tenant_created ON invoices (tenant_id, created_at DESC);

ALTER TABLE invoices ENABLE ROW LEVEL SECURITY;
ALTER TABLE invoices FORCE ROW LEVEL SECURITY;

CREATE POLICY tenant_isolation_invoices ON invoices
  USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
```

- **Transaction-scoped setting (PgBouncer-safe):** Always run `SELECT set_config('app.tenant_id', $1, true)` (`is_local = true`, i.e., `SET LOCAL`) inside an explicit transaction block so pooled connections never leak a previous tenant's `SET` value to the next request!
- **`WITH CHECK` matters:** `USING` guards reads/updates/deletes; `WITH CHECK` blocks inserting/updating rows with another tenant's `tenant_id`.

### Non-Postgres / Application-Layer Enforcement (MySQL, SQLite, ORMs)
When database RLS is unavailable:
- **No global `findById($id)`:** Require `$tenantId` on every repository constructor or method signature (`findById(TenantId $t, InvoiceId $id)` -> `WHERE id = ? AND tenant_id = ?`).
- **Audit Export & Reporting Queries First:** Ad-hoc reporting and Excel/PDF export endpoints (`SELECT * FROM reports_export`) are the most frequent victim of a forgotten `WHERE tenant_id = ?` weeks after launch—route exports through the exact same scoped repository/RLS path as CRUD endpoints.
- **Composite Foreign Keys & Uniques:** Make unique constraints `(tenant_id, invoice_number)` or `(tenant_id, email_per_org)` — never global unique slugs/numbers that allow cross-tenant enumeration or collisions. Use `(tenant_id, id)` composite FKs where supported so child rows cannot reference a parent belonging to another tenant.
- **Fail-Closed DB Wrapper / Middleware:** Reject any query touching tenant-owned tables if `TenantContext` is unset unless explicitly executed via a vetted `SystemControlPlane` context (audited & read-minimized).

### Adversarial Isolation Verification (`Break It Yourself`)
Every multi-tenant codebase must ship an automated adversarial test proving:
- Authenticating as `user @ tenant_1` and attempting `SELECT`, `UPDATE`, `DELETE`, and `EXPORT` against a known ID/fixture owned by `tenant_2` returns empty/`403`/`404` and mutates `0` rows—even when invoked via a raw query missing an explicit `WHERE` filter (under Postgres RLS).

---

## 3. Caching, Object Storage & Secrets

| Shared Subsystem | Vulnerability If Global | Required Tenant Boundary |
|---|---|---|
| **Redis / Memcached** | Cache poisoning or reading another org's dashboard under `user:45` or `settings` | Prefix every key `t:{tenant_id}:...` (or `v2:t:{tenant_id}:entity:{id}`); validate payload `tenant_id` on deserialize; scope cache invalidation patterns per tenant |
| **Object Storage (S3/R2)** | Guessable URLs `/uploads/report-99.pdf` or shared export folders | Namespace keys `/tenants/{tenant_id}/{resource}/{uuid}.ext`; never expose raw bucket listing; enforce short-lived pre-signed URLs **after** server-side membership check |
| **OAuth & API Secrets** | Tenant A triggers refresh or uses Tenant B's connected integration credential | Store encrypted credentials keyed by `(tenant_id, integration_id)`; consider per-tenant DEKs (envelope encryption via KMS) for enterprise/regulated tiers |

---

## 4. Async Jobs, Retries & Webhooks

Internal background queues are the #1 overlooked cross-tenant leak path:
1. **Explicit Payload Scope:** Every enqueued job payload must include `tenant_id` alongside `resource_id`, `actor_id`, and `trace_id` — never `{ "postId": 123 }` alone.
2. **Re-Verify Ownership on Dequeue:** Before executing, the worker re-validates that `resource.tenant_id === job.tenant_id` and that the tenant is still active (not suspended/deleted while queued).
3. **Establish Worker Tenant DB Context:** Open a transaction and apply `SET LOCAL app.tenant_id` (or instantiate a fresh scoped repository) cleanly for each job, resetting after completion.
4. **Tenant-Scoped Idempotency Keys:** Key idempotency/dedupe stores on `(tenant_id, idempotency_key)` — otherwise Tenant A's key collides with or blocks Tenant B's legitimate request.
5. **Webhook Outbox Isolation:** Sign outbound webhooks using the specific tenant's webhook secret and verify target endpoint configs belong strictly to that `tenant_id`.

---

## 5. AI, LLM & Vector Pipeline Isolation

For multi-tenant apps running AI auto-replies, agents, RAG, or scheduled LLM workflows:
- **Vector Store / Embeddings:** Enforce mandatory `tenant_id` metadata filters (or dedicated collection/namespace per tenant) at the retrieval layer **before** semantic ranking — never filter only in post-processing after fetching top-K chunks.
- **Prompt / Semantic Caching:** Never share semantic LLM response caches across tenants unless content is strictly public non-tenant documentation.
- **Token & Spend Caps:** Meter input/output tokens and tool calls per `tenant_id`; enforce plan-tier daily/monthly budgets and circuit breakers so one tenant's runaway prompt loop cannot exhaust shared provider rate limits or spend caps.
- **MCP / Tool-Call Confused Deputy Guard:** Every AI tool execution must inherit the active request's verified `TenantContext` — never let model-supplied arguments override `tenant_id`.
