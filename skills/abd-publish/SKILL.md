---
name: abd-publish
description: "ABD-PUBLISH: Pre-publish security gate, high-scale resilience check, and comprehensive security audit methodology for web apps, APIs, SaaS, ERP, CLI tools, libraries, daemons, mobile backends, and AI-generated ('vibe coded') codebases. Use when asked for ABD-PUBLISH, security guidance, a focused security review, vulnerability research, a pre-launch go/no-go checkup, or a full codebase audit/pen-test before deploying or publishing."
---

# ABD-PUBLISH (Pre-Publish Security Audit)

Find vulnerabilities that violate a real trust boundary, enforce mandatory Do-Not-Deploy pre-publish gates, and give owners source evidence, safe bounded reproduction, priority, and the smallest effective fix. **AI builds for happy paths; shipping securely is your engineering gate.** Never trust client-side checks, AI claims that code is safe, or unverified assumptions about unseen infrastructure.

## Operating modes

Choose the mode matching the request (ask one clarifying question if ambiguous):

1. **Guidance & Targeted Review Mode** *(default)*: For security questions, methodology, focused PR/component reviews, or pre-commit checks. Use only the relevant checklist sections in `checks/` and companion files without creating external audit directories or running all six full-audit phases.
2. **Pre-Publish Fast-Gate Mode**: For pre-launch go/no-go checkups across an app's stack. Run `checks/01` through `checks/05`, verify all **16 Enterprise Hardening Controls + Vibe-Coding & Supply-Chain Red Lines**, run ecosystem/SAST/DAST checks, and block deploy if any Red Line fails.
3. **Full Structured Audit Mode**: When the user asks to audit or pen-test an entire codebase, requests a comprehensive/end-to-end review, or asks for formal audit artifacts. Execute **all six phases** using [RECONNAISSANCE.md](RECONNAISSANCE.md), [HUNTING.md](HUNTING.md), [ATTACK-CLASSES.md](ATTACK-CLASSES.md), [VALIDATION-AND-REPORTING.md](VALIDATION-AND-REPORTING.md), the applicable domain companions, `report-schema.json`, `validate-findings.cjs`, and `validate-coverage-ledger.cjs`.

---

## Core principles (apply in all modes)

- **Require a boundary and result**: Name the lower-trust principal, accepted input/action, intended control, crossed boundary, affected principal/resource, and concrete observed or owner-observable result. Do not elevate missing best practices, guessed config, generic crashes, or self-impact into findings.
- **Use bounded local evidence**: Static tracing establishes source paths; local tests settle runtime behavior inside an OS-enforced sandbox using dummy accounts/fixtures. Stop at the smallest boundary effect (wrong return value, dummy unauthorized record, sanitizer hit).
- **Respect source visibility (`needs_validation`)**: Deployed headers, proxy/CDN routing, IdP policies, WAF/cloud IAM, or external secrets outside the repo are real controls. Never guess them as present or vulnerable—record `needs_validation` with the exact missing fact and safe local or owner-observed plan.
- **Separate priority from certainty**: Only `confirmed` findings get severity. `needs_validation` records have **no severity**. Severity anchors:
  - **critical**: unauthenticated actor gains code execution, full data-store access, or arbitrary account takeover.
  - **high**: actor fully defeats an explicit control with real consequences (auth bypass, cross-tenant read/write, stored XSS affecting other users, authenticated RCE, unauthenticated remote stop of a shared service).
  - **medium**: real boundary violation with limited blast radius, uncommon preconditions, or narrow resource impact.
  - **low**: non-secret internal disclosure or minimal gain requiring sustained effort.
  - **informational**: confirmed minimal-impact observation useful mostly as a prerequisite.
- **Recommend the smallest effective source fix**: Identify the exact invariant the code must enforce and the narrowest patch at the last trusted decision point plus a regression test. In audit-only runs, report fixes without mutating target code unless remediation is explicitly requested.

---

## Universal execution safety & write isolation

Apply these controls whenever executing target-controlled builds, tests, browsers, emulators, fuzzers, or fixtures:

- **Strict sandbox**: no external network (isolated loopback only for local dummy client/server fixtures); empty allowlisted env (no host `HOME`, ambient env, tokens, or shared sockets); read-only target & toolchain; writes confined exclusively to the agent's own `scratch/`; low CPU, memory, process, disk, and wall-clock limits. Never install/fetch dependencies dynamically, probe deployed endpoints, spend paid quota, or stress live/shared services. If any sandbox control is unavailable, stop executing and report `needs_validation`.
- **Full-audit directory layout & write isolation**: Output defaults outside target to `~/security-audit-skill/<repo-name>/run-<N>` (use an in-repo path only if explicitly requested and gitignored). Parent alone creates and writes `run-metadata.json`, `architecture.md`, `coverage-ledger.json`, `findings.json`, `REPORT.md`, `FINDINGS-DETAIL.md`, and `NEEDS-VALIDATION.md`. Each sub-agent gets canonical lowercase ID (`^[a-z0-9][a-z0-9_-]{0,63}$`, non-Windows-device-name) and `<output-dir>/agents/<agent-id>/{scratch,artifacts}/`. Only trusted parent code writes `artifacts/` after sandbox termination using race-safe no-follow descriptor promotion (validate relative path, walk scratch root no-follow, open nonblocking no-follow, `fstat` regular link-count 1 & byte caps, re-`fstat` after copy, exclusive create under no-follow destination traversal — see exact verbatim block in [HUNTING.md](HUNTING.md)).

---

## Step 1: Detect stack, trust boundaries & domain guides

Inspect manifests (`package.json`, `composer.json`, `requirements.txt`, `go.mod`, `Cargo.toml`, `.env.example`, routes, DB schemas, `.github/workflows/`, `Dockerfile`, proxy/IaC configs) and select relevant pre-publish checklists and Cloudflare domain companions:

### Fast Pre-Publish Checklists (`checks/` — 16 Hardening Controls + 20-Point Launch Gate)
1. [checks/01-secrets-git-supply-chain.md](checks/01-secrets-git-supply-chain.md) — Hardcoded secrets, client bundles, git history leak scrub, `.gitignore`, **Secret Rotation (`03`)**, **Dependency/CVE Audit, Nulled/Backdoor Scan, Unused Artifact Removal & Slopsquatting (`15`)**, CI/CD least-privilege.
2. [checks/02-auth-access-sessions.md](checks/02-auth-access-sessions.md) — Route AuthN/AuthZ deny-by-default, least-privilege roles & **staff offboarding**, IDOR/BOLA, password crypto, **TOTP 2FA (`04`)**, **Step-Up Auth (`05`)**, **Session Security (`06`)**, **Brute Force, Distributed Credential Stuffing & Pre-Hash Risk Gate (`07`)**, JWT, Open Redirects, GDPR.
3. [checks/03-input-db-injection.md](checks/03-input-db-injection.md) — Server validation, Mass Assignment, SQLi, **Bounded Cursor/Offset Pagination, DB Indexing & Zero `N+1` Queries**, BaaS RLS (Supabase/Firebase), XSS, CSV/XLSX formula injection, Deserialization, Double-extension + magic-byte uploads & WebP re-encoding/lazy-loading, Path traversal, SSRF, ReDoS, `FOR UPDATE` / atomic TOCTOU locking.
4. [checks/04-api-payments-ai-defense.md](checks/04-api-payments-ai-defense.md) — **HMAC Request Signing (`01`)**, **Replay Nonce Protection (`02`)**, **API & Export Rate Limiting (`08`)**, CORS, CSRF (including cross-site GET checks), GraphQL, server-verified Payments/Webhooks + **`Idempotency-Key`**, **Circuit Breakers**, **AI Cost Abuse (`09`)**, **Prompt Injection (`10`)**, Mobile secrets & deep links.
5. [checks/05-runtime-ops-testing.md](checks/05-runtime-ops-testing.md) — **Security Headers & Strict CSP (`11`)**, Debug/Error sanitization, **Server-Side Backup Encryption (`12`)**, **Pre-Destructive Snapshots & Daily Off-Site Restore Drill (`13`)**, **Security Audit Log (`14`)**, **Emergency Lockdown (`16`)**, DNS (`CAA`, `SPF`+`DKIM`+enforced `DMARC`), TLS/Nginx/Apache/Docker hardening, **15 High-Scale System Design Defenses & Vibe-Coding Speed Rules** (Load Balancing + Horizontal Scaling, CDN + WebP/Lazy Assets + Skeleton UI, Reference Caching + Consistent Hashing, Rate Limiting, Indexing + `N+1` Elimination + Cursor Pagination, Replication/Failover + Eventual vs. Strong Consistency boundaries, Partitioning, Sharding, Message Queues, Idempotency, Microservice trust boundaries, Circuit Breakers, Observability: Logs/Metrics/Traces + **Error Tracking & Spend Alerts**), **Rollback & Live DB Isolation**, SAST + DAST + Owner Live Smoke Checks.
6. [checks/06-business-logic-invariants.md](checks/06-business-logic-invariants.md) — Money, stock, approval and offline-sync invariants: channel parity, effect-keyed guards, permission-follows-write, request-supplied ids and prices, reversal completeness. Run for every ERP, POS or finance app.

### 20-Point Pre-Launch Quick Gate (Cross-Check Matrix)
| Pillar | Mandatory Checks | Checklist Ref |
|---|---|---|
| **Secrets & Supply Chain** | (01) No secrets in frontend bundles; (02) `/.env` & `/.git` blocked (`403`/`404`); (03) Rotate any leaked key immediately; (13) Framework/packages patched; (14) **Delete** unused plugins/themes/dead modules (do not merely disable); (15) Zero pirated/nulled assets or obfuscated backdoors | [01](checks/01-secrets-git-supply-chain.md), [05](checks/05-runtime-ops-testing.md) |
| **Access & Sessions** | (04) 2FA/OTP on admin accounts; (05) Login/reset rate limits (`429`); (06) Least-privilege per-user roles + delete departed staff/contractor logins; (07) Server-side IDOR ownership enforcement | [02](checks/02-auth-access-sessions.md), [04](checks/04-api-payments-ai-defense.md) |
| **Browser & Transport** | (08) HTTPS + HSTS (`includeSubDomains`); (09) Strict CSP (`script-src 'self'`); (10) Anti-clickjacking (`frame-ancestors` + `X-Frame-Options`); (11) `nosniff`, `Referrer-Policy`, `Permissions-Policy`; (12) Cookies with `Secure`, `HttpOnly`, `SameSite` | [02](checks/02-auth-access-sessions.md), [05](checks/05-runtime-ops-testing.md) |
| **App, Data & Ops** | (16) Server-side validation + parameterized queries; (17) Upload type/size/double-ext/magic-byte check + non-executable storage; (18) Generic prod errors + stripped server version headers; (19) Daily encrypted off-site backups + verified restore test; (20) `SPF` + `DKIM` + enforced `DMARC` (`quarantine`/`reject`); + Owner check on `securityheaders.com` (`A`/`A+`) | [03](checks/03-input-db-injection.md), [05](checks/05-runtime-ops-testing.md) |

### Specialized Deep Domain Companions (select whenever that boundary exists in source)
- [ATTACK-CLASSES.md](ATTACK-CLASSES.md) — Core Injection, Access control, Resource/file handling, Cryptography/secrets, Business logic, Feature abuse/data leakage, Chained trust boundaries, Wildcard anomalies, Obvious exposures.
- [WEB-PROTOCOL-AND-AUTH.md](WEB-PROTOCOL-AND-AUTH.md) — Request framing/smuggling, cache poisoning/deception, `Host`/`X-Forwarded-*` trust, OAuth/OIDC, SAML, WebAuthn/passkeys, account linking/recovery, API keys, mTLS.
- [CLIENT-SIDE.md](CLIENT-SIDE.md) — DOM XSS, DOM clobbering, prototype pollution + gadgets, `postMessage`, CSWSH WebSockets, Service Worker cache/scope confusion, browser storage leakage, XS-Leaks, Clickjacking.
- [AI-AND-LLM.md](AI-AND-LLM.md) — RAG/retrieved indirect injection, cross-tenant context bleed, persistent memory poisoning, prompt provenance confusion, tool-argument injection, confused deputy, action-confirmation binding, MCP tool/server identity confusion, unbounded delegated loops.
- [DATA-ISOLATION-AND-LIFECYCLE.md](DATA-ISOLATION-AND-LIFECYCLE.md) — Tenant isolation, composite-key collision, policy/query disagreement, signed-reference overreach, search/cache ACL drift, export/restore authority expansion, soft-delete/tombstone bypass, stale revocation.
- [RESOURCE-EXHAUSTION-AND-AVAILABILITY.md](RESOURCE-EXHAUSTION-AND-AVAILABILITY.md) — Superlinear regex/parsing, decompression bombs, DB fan-out, FD/handle leaks, detached work after cancellation, pre-auth work imbalance, quota bypass, worker starvation, poison-record head-of-line blocking, retry storms.
- [SUPPLY-CHAIN-AND-RELEASE.md](SUPPLY-CHAIN-AND-RELEASE.md) — Dependency namespace confusion, mutable inputs, build-context leaks, PR/workflow expression injection, cache/artifact poisoning, build-to-promotion digest substitution, updater rollback/signature gaps.
- [CLOUD-AND-DEPLOYMENT.md](CLOUD-AND-DEPLOYMENT.md) — Cloud IAM overreach, cross-account role assumption, metadata exposure, proxy/mesh bypass, container host/capability escape, overlay precedence drift, event envelope spoofing, edge-origin mismatch.
- [PROTOCOLS-RPC-AND-MESSAGING.md](PROTOCOLS-RPC-AND-MESSAGING.md) — Message framing/enum confusion, envelope vs body mismatch, gRPC interceptor vs stream gaps, broker topic/routing-key ACLs, dead-letter leaks, duplicate/out-of-order replay, ack/commit ordering defects.
- [DESKTOP-MOBILE-AND-LOCAL-IPC.md](DESKTOP-MOBILE-AND-LOCAL-IPC.md) — Deep-link/app-handoff ambiguity, WebView navigation-origin bridge bypass, IPC peer authentication (Unix/XPC/Binder/D-Bus), exported mobile components, privileged helper TOCTOU, multi-profile logout leakage.
- [MEMORY-SAFETY-AND-BINARY.md](MEMORY-SAFETY-AND-BINARY.md) — OOB read/write, integer overflow/signedness, UAF/double-free, type confusion, refcount races, FFI/ABI layout mismatches, binary search-order/signature TOCTOU, JIT bugs, kernel user-copy races.

---

## Step 2: Run full 6-phase audit protocol (Full Audit Mode only)

In Full Audit Mode, configure `profile` (`quick` = 1 hunter wave + 1 final critic + merged Phase 3/5 single fresh verifier; `standard` = full workflow; `deep` = split per subsystem/lifecycle, critic waves until clean, independent Phase 3 + Phase 5 verifiers, double-pass prior units) and optional agent-invocation `budget` (always apply strict pre-recon budget gate and reserve critics + validation before hunting).

1. **Reconnaissance** ([RECONNAISSANCE.md](RECONNAISSANCE.md)) — Parallel read-only `research` agents (1a Stack/Ops, 1b Principals/Controls, 1c Entry Surfaces/Sinks, 1d Local Execution/Deployment + extra agents for distinct subsystems); compare compatible prior runs; synthesize `<output-dir>/architecture.md` (≤ ~1,000 words) and deterministic `<output-dir>/coverage-ledger.json` (RFC 3986 percent-encoded canonical `coverage_id`s); validate via `node validate-coverage-ledger.cjs`.
2. **Coverage-led hunting waves** ([HUNTING.md](HUNTING.md)) — Assign `planned` units to `general` hunters with verbatim architecture, exact ordinary/companion blocks, exclusions, promotion procedure, and candidate gate; consolidate structured JSON results; run post-wave (plus distinct final-clean in `standard`/`deep`) `research` coverage critic until clean or budget/profile stops.
3. **Candidate validation** ([VALIDATION-AND-REPORTING.md](VALIDATION-AND-REPORTING.md)) — Send every unique consolidated fingerprint (including carried prior confirmations) to a fresh `general` verifier to refute or independently reproduce boundedly.
4. **Structured output** — Write `<output-dir>/findings.json` (`confirmed`, `needs_validation`, `rejected`, strictly matching `report-schema.json`) and validate:
   ```sh
   node <skill-dir>/validate-findings.cjs <output-dir>/findings.json
   node <skill-dir>/validate-coverage-ledger.cjs <output-dir>/coverage-ledger.json
   ```
5. **Independent record verification** — Fresh `research` verifier per `confirmed` and `needs_validation` record; re-validate replacements cleanly before promoting.
6. **Target-neutral reporting** — Derive `REPORT.md`, `FINDINGS-DETAIL.md`, and `NEEDS-VALIDATION.md` strictly from verified final JSON records and ledger counts.

---

## Step 3: Mandatory Do-Not-Deploy Red Lines

**Block launch immediately if ANY verified check fails:**
1. Hardcoded secret, private key, DB password, or `service_role` key in client JS bundle (`main.js`), source, or `git` history (committed `.env`), OR HTTP-exposed `/.env` / `/.git/`.
2. Unauthenticated admin/private route (`/admin`), IDOR cross-user/portal access, dormant departed-staff admin/SSH login, mass assignment of `role`/`balance`/`status` (`{"status":"paid"}`) fields, or missing/permissive DB RLS.
3. Unparameterized SQL (including `?q=` search/filter inputs), unbounded `SELECT *` endpoints or `N+1` query loops lacking pagination caps (`per_page` / cursor pagination) and lookup/filter indexes (`OOM` / `500` DoS at scale), webroot script / double-extension upload (or unresized multi-MB raw image dumps) / HTML/SVG preview XSS, CSV/XLSX formula injection, SSRF reaching internal/metadata IPs, or missing transaction/row locks/`Idempotency-Key` on stock, funds, payments, or coupon redemptions (`x100` replay/stacking).
4. Client-trusted price/discount/payment state (`{"price": 1}`), unverified payment/webhook signature, un-gated AI chatbot tool execution (prompt-injected `refund`/balance changes), `APP_DEBUG=true`/stack traces in prod, `CORS *` with credentials, pirated/nulled/backdoored assets, or critical unpatched/hallucinated packages.

*(For AI-generated / vibe-coded apps, run the **9-Vector Fast Probe**: (1) unauthenticated `/admin` check, (2) public JS bundle `API_KEY`/`sk-live` scan, (3) cart/checkout `price` override test, (4) order `status: "paid"` tamper test, (5) repeated promo/coupon & payment `Idempotency-Key` replay/concurrency test, (6) chatbot prompt-injection refund/tool abuse test, (7) Git `.env` & history check, (8) login `admin' OR 1=1 --`, `?q=` search `UNION SELECT`, and ORM raw-SQL (`FromSqlRaw`/`$queryRawUnsafe`/`DB::raw`) probe, and (9) unbounded `SELECT *` / `N+1` query loops, missing Cursor/Offset pagination & DB indexes, raw unoptimized images, and uncached static lookups.)*

---

## Quick Reference: Rationalizations & Anti-Patterns That Cause Breaches

| Excuse / Anti-pattern | Reality |
|---|---|
| "20 minutes to launch, only check keys & SQL" | Missing RLS, webhook spoofing, TOCTOU double-spend, SSRF, or CORS leaks drain accounts within minutes. |
| "I deleted `.env` in a later commit" | Secrets persist in `git log` until rotated at the provider and scrubbed. |
| "I deactivated the old plugin / disabled the old dev's login" | Disabled plugins/modules stay reachable on disk, and dormant staff accounts or tokens remain a backdoor until deleted. |
| "AI wrote it and said it's secure" | AI ("vibe-coded") apps routinely ship open `/admin` routes, client-bundle `API_KEY`s, committed `.env` files, client-trusted cart `price` / `"status":"paid"` overrides, unthrottled `?code=` coupon loops, prompt-injected chatbot `refund` tools, and `?q=` search SQLi. |
| "Users must log in first" | AuthN without per-record AuthZ (`user_id`/tenant scope) still leaves IDOR wide open. |
| "We rate-limit login at 20/min per IP and lock after 5 tries" | Distributed credential-stuffing bots use 10k+ IPs (1–2 tries each, evading IP/account limits), weaponize hard lockouts to lock out real users, and burn server CPU via un-gated `bcrypt`/`Argon2id` (`503`). Gate `password_verify()` with a cheap risk funnel (TLS fingerprint + failure velocity + device reputation -> low pass, medium CAPTCHA/Turnstile, high drop early). |
| "It runs instant on `localhost` with 40 test items" | AI vibe-coding skips five scale fundamentals: (1) **DB indexes & `N+1` loops** (`100`–`501` per-row queries per request), (2) **Pagination** (unbounded `SELECT *` causes 50–100 MB payloads & `OOM` `500`s at 10k rows; use Offset only for shallow admin pages and **Cursor/Keyset** `WHERE id > last_id LIMIT N` for large feeds), (3) **Image optimization** (serving 5–10 MB raw uploads instead of resizing to **`.webp`/`.avif`** + **`loading="lazy"`**), (4) **Reference caching** (re-querying static categories/configs every view), and (5) **Skeleton loading** (blank white stalls provoking double-clicks/rage-reloads). |
| "I clicked Buy / Redeem sequentially and it only sold 1" | Sequential testing hides **TOCTOU Race Conditions** (`SELECT left -> if (left > 0) -> UPDATE`). Under 2–50 simultaneous requests, a single last ticket/item sells 50 times. Fix with one atomic conditional `UPDATE ... WHERE tickets_left > 0` (check `affected_rows`) or `SELECT ... FOR UPDATE`, and verify with parallel (`x50`) tests. |
| "Just resize to a bigger single server for traffic spikes" | Vertical scaling hits CPU/RAM ceilings and stays a Single Point of Failure. Ship stateless horizontal scaling behind Load Balancers + CDN + Caching (**Consistent Hashing**) + Rate Limits + DB Indexing/Replication (**Eventual Consistency** *never* allowed on auth, balances, stock, or permissions) + Partitioning/Sharding + Async Queues + **`Idempotency-Key`** + **Circuit Breakers** + Microservice mTLS/auth + **Observability** (Logs, Metrics, Traces). |
| Reporting guessed infra/missing best practices as Confirmed | Missing external config is `needs_validation` (no severity); isolated hardening without a reachable boundary belongs in Hardening Notes. |

## Output Contract & Pre-Publish Deslopification (`deslopify`)

Sort findings **Critical → High → Medium → Low → Informational → Needs Validation (no severity) → Passed → Not Applicable**:
- Cite exact repository-relative `file:line` traces, concrete trust boundary, lower-trust principal, bounded local reproduction or exact missing validation plan, smallest effective fix, and actual scanner/test outputs (`composer audit`, `npm audit`, SAST, DAST, unit/E2E, and `.cjs` validators in full audit mode).
- **Prose, Docs & Report Deslopification (`glaforge/deslopify`):** Before publishing or delivering final `REPORT.md`, `FINDINGS-DETAIL.md`, `README.md`, release notes, or user-facing UI/landing copy, inspect against [references/deslopify-style-guide.md](references/deslopify-style-guide.md) (`tropes.fyi`) to strip AI writing tropes across **Word Choice** (`quietly`, `delve`, `leverage`, `robust`, `tapestry`, `serves as`), **Sentence/Paragraph Structure** (`not X, it's Y`, rhetorical `?` fragments, tricolon/anaphora abuse, listicles in prose, gerund litanies), **Tone** (patronizing analogies, grandiose stakes, vague attributions, invented concept labels), **Formatting** (em-dash overuse, bold-first bullets, fancy unicode `→`/smart quotes), and **Composition** (fractal summaries, repeated metaphors, signposted conclusions) while preserving all exact technical facts, file paths, identifiers, and evidence verbatim.
