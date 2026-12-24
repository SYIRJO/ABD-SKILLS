# Automation Pyramid, CI Tooling, Security & Performance Engineering

Concrete stack tooling, AI-code test rules, adversarial security checks, and load/stress SLO methodology.

---

## 1. Per-Stack Automation Tooling Matrix

| Layer | Purpose & Best Practice | Recommended Stack Tools |
|---|---|---|
| **Unit Testing** | Test pure functions/methods in isolation (`0` network/DB); mock external gateways (`Mocks`). Essential on AI code—never accept `"the AI said it works"`. | **JS/TS:** `Vitest` (supports assertions + TypeScript type checks; runs locally or on StackBlitz), `Jest` · **PHP:** `PHPUnit` · **C#/.NET:** `xUnit` (`.NET 8+`) · **Python:** `pytest` · **Java:** `JUnit` |
| **Integration & API** | Verify real wiring between controllers, routes, queries, DB constraints, and services. Catches bugs where every unit passes separately yet fails together. | **JS/TS:** `Vitest`/`Jest` + **`Supertest`** (HTTP endpoints) · **PHP:** Laravel Testing / `PHPUnit` · **C#/.NET:** `xUnit` + **`WebApplicationFactory`** (ASP.NET Core) · **Java:** Spring Boot Test / RestAssured · **API Suites & CI:** **`Postman`** (API, integration, regression & CI/CD runs) · **Real Infra:** **`Testcontainers`** (ephemeral Docker DB/Redis/queues) |
| **E2E (End-to-End)** | Validate complete user flows through real UI (`Login → Select → Cart → Checkout → Order Saved`). Keep narrow (critical flows only) because UI E2E is slower and more brittle. For agentic Playwright execution (**Planner → Generator → Healer**) and **Google Sheets** reporting, see [playwright-e2e-agents-and-reporting.md](playwright-e2e-agents-and-reporting.md). | **Web:** **`Playwright`** (run across **Chromium**, **Firefox**, and **WebKit**), `Cypress`, `Selenium` · **Mobile:** **`Appium`** (Android/iOS), `XCUITest`, `Espresso` |
| **Compatibility & Mobile** | Test browser engines, viewport responsiveness, device fragmentation, OS versions, throttled networks, battery/interruptions (calls/backgrounding). | Playwright multi-project matrix, **BrowserStack**, **Sauce Labs**, device emulators |
| **Accessibility** | Verify screen-reader tree (labels, ARIA landmarks), keyboard navigation, focus states & WCAG contrast ratios. | **`axe-core`** automated scans + manual keyboard & screen-reader (JAWS/NVDA/VoiceOver) pass |

### Strategic Automation Rule
Do **not** automate 100% inside UI E2E tests. Follow the pyramid: **~70% fast Unit → ~20% Integration/API → ~10% narrow critical-path E2E**, plus manual exploratory/usability sessions for subjective UX and fast-changing UI layouts.

---

## 2. Security Testing Guide (Working != Secure)

Passing every functional Unit, Integration, and E2E test does **not** prove the app is secure. Explicitly run adversarial checks structured by the **OWASP Web Security Testing Guide (WSTG)**:

1. **6 Mandatory OWASP WSTG Dimensions:**
   - **Authentication:** Brute-force/credential stuffing protection, password crypto (`bcrypt`/`Argon2id`), reset token expiry.
   - **Authorization (IDOR / BOLA):** Swapping record IDs in API paths (`/api/users/41` → `/api/users/42`) or attempting admin actions as a lower-privileged role.
   - **Session Management:** Cookie flags (`Secure`, `HttpOnly`, `SameSite`), invalidation on logout/deactivation, session fixation.
   - **Input Validation & Injection:** SQLi (`admin' OR 1=1 --`, `?q=` `UNION SELECT`), XSS, upload polyglots, path traversal.
   - **API Security:** Mass assignment (`{"role":"admin","price":0.01}`), rate-limit enforcement (`429`), CORS allowlists.
   - **Business Logic Abuse:** Concurrency race conditions (`x50` simultaneous requests buying the last ticket/stock), coupon stacking, negative quantities/prices, skipped payment states.
2. **Toolchain & Human Proof Rule:**
   - **SAST (Code Review):** `GitHub CodeQL`, `Semgrep`, `PHPStan`
   - **DAST (Web/API Scan):** `OWASP ZAP`, **`Burp Suite`** (manual interception & parameter tampering)
   - **Never stop at "scanner passed":** Validate scanner findings manually for real exploitability, and test **Business Logic & Permissions** explicitly (scanners alone cannot infer broken business rules). For full pre-launch release gating, execute **`ABD-PUBLISH`**.

---

## 3. Performance Testing Guide (10 Users != 10,000 Users)

Functional suites pass under 1 user while production collapses at 1,000–10,000 concurrent users. Measure **Response Time (`p95`/`p99`)**, **Throughput (req/s)**, **Error Rate (`5xx`/`429`)**, **Concurrent User Capacity**, and **CPU/RAM/DB Connection Saturation**:

| Test Type | What It Measures | Real Trigger / Goal |
|---|---|---|
| **Load Testing** | Behavior under expected normal & peak traffic | Validate `1,000` concurrent checkout users stay below target latency & DB limits |
| **Stress Testing** | Behavior pushed **beyond** normal limits | Find the exact breaking point (`DB pool exhausted`, `OOM`, `503`) |
| **Spike Testing** | Sudden, steep traffic burst (`10x` jump in seconds) | Verify rate limiters, autoscalers, caches & queues absorb flash sales without crashing |
| **Endurance (Soak)** | Stability under sustained load for 12–48 hours | Catch slow memory leaks, unclosed file/DB handles, log disk bloat, and cache drift |
| **Volume Testing** | Large stored dataset impact (`10k–10M` DB rows) | Catch missing DB indexes, unbounded `SELECT *`, and slow deep `OFFSET` queries |

**Tooling:** **`k6`** (JavaScript load scripts), **`Locust`** (Python user behavior swarms), **`JMeter`**, `Gatling`, `LoadRunner`, and **`Postman`** (quick API traffic simulation in CI). Always run against isolated staging infrastructure—**never stress live shared production**.

### 5-Step Load Investigation Protocol (`Measure First, Optimize Second`)
Never guess why an app slows down—follow the request hop-by-hop across Reverse Proxy (`Nginx`/`Caddy`) → App Worker (`PHP-FPM`/`Node`) → Database (`SQLite`/`MySQL`/`Postgres`):

1. **Load Test (Stepped Stages + Abort Thresholds):** Run **`1 VU → 5 VU → 10 VU`** baselines first, then hold stepped ramps (`25 → 50 → 100 VUs`) with **`k6` error thresholds** (`abortOnFail`) so cascading `502`/`503` failures halt safely instead of stalling staging.
2. **Measure All Layers Simultaneously:** Capture `p95` response latency, `req/s`, `HTTP error %`, worker CPU (`%` per logical core), FastCGI/queue wait time, and DB query/lock durations at each stage.
3. **Locate the True Bottleneck (`Follow the Request`):** Separate proxy queue wait, worker execution CPU, and DB query time. *(Example: if DB mean is `1–2 ms` with `0` locks while worker CPU hits `96–98%` and requests queue `1,800+ ms` before PHP starts, causing `502 Bad Gateway` FastCGI refusals—tuning SQL fixes nothing; the bottleneck is single-worker CPU saturation.)*
4. **Plan Targeted Change:** Scale PHP/app workers, offload static/media assets to CDN/WebP, or add response caching matching the proven bottleneck.
5. **Retest Identical Profile:** Re-run the exact stepped `k6` stages after fixing to prove `p95` drop, zero `5xx` errors, and higher VU ceiling.
