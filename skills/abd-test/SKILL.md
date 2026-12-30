---
name: abd-test
description: "Complete Software Testing, QA Strategy, and Test Automation engineering playbook covering the 4-Dimensional Testing Framework, Practical CI/CD Testing Pyramid (Unit, Integration/API, Cross-Browser E2E), Playwright Official E2E Test Agents (Planner, Generator, Healer) with visual evidence (screenshots, traces, videos) archived to Google Drive and Google Sheets QA reporting, Security Testing (OWASP WSTG, ZAP, Burp, CodeQL), Performance Engineering (k6/Locust/JMeter), Black-Box & White-Box test design (EP, BVA, State, Branch), Accessibility (axe-core/WCAG), and Bug Triage/Governance. Use whenever the user mentions ABD-TEST, testing strategy, test plan, Playwright agents, E2E test automation, QA Google Sheets or Google Drive report, QA checklist, writing tests for AI-generated or human code, bug triage, or CI test automation."
---

# ABD-TEST

**"Works once locally" != Tested.** Never assume AI-generated or hand-written code is correct, integrated, scalable, or secure because one manual click succeeded or an AI assured you it works. Build a layered, risk-based test suite where each tier proves a distinct guarantee.

---

## Operating Modes & Reference Routing

Select the mode matching the request (or combine `strategy` + `automate` for new features):

| Mode | When to Use | Reference |
|---|---|---|
| **`strategy`** | Writing a Test Plan, Risk Matrix, Entry/Exit Criteria, or picking test types across SDLC/STLC phases | Inline framework below + [qa-governance-metrics-and-triage.md](references/qa-governance-metrics-and-triage.md) |
| **`design`** | Designing concrete test cases to catch edge-case bugs without redundant bloat (EP, BVA, State, Branch) | [test-design-and-techniques.md](references/test-design-and-techniques.md) |
| **`automate`** | Picking & wiring Unit, Integration/API, Cross-Browser E2E, Mobile, or Accessibility tests into CI/CD | [automation-pyramid-and-tools.md](references/automation-pyramid-and-tools.md) |
| **`e2e-agents`** | Running real Playwright E2E tests via official **Planner -> Generator -> Guarded Healer** agents (no n8n), archiving visual evidence (screenshots, traces, videos, HTML report) in **Google Drive** (`<Project> - <YYYY-MM-DD>`), and publishing results to **Google Sheets** | [playwright-e2e-agents-and-reporting.md](references/playwright-e2e-agents-and-reporting.md) |
| **`perf`** | Stepped Load (`k6` stages), Stress, Spike, Endurance/Soak, Volume & 5-step bottleneck isolation (`Load test -> Measure -> Locate -> Plan -> Retest`) | [automation-pyramid-and-tools.md](references/automation-pyramid-and-tools.md) |
| **`security`** | Adversarial testing (AuthN/Z, IDOR, SQLi, Session, Business Logic via OWASP WSTG, ZAP, Burp, CodeQL); pair with **`ABD-PUBLISH`** before release | [automation-pyramid-and-tools.md](references/automation-pyramid-and-tools.md) |
| **`invariants`** | Testing money, stock, approval and offline-sync rules across **every** write path (web, API, device, import, reversal); run before any ERP/POS/finance release | [06-business-logic-invariants.md](../abd-publish/checks/06-business-logic-invariants.md) |
| **`triage`** | Severity vs Priority classification, Bug Lifecycle, Smoke/Sanity/Regression, and Root Cause Analysis (`5 Whys`) | [qa-governance-metrics-and-triage.md](references/qa-governance-metrics-and-triage.md) |

---

## Core Principles (7 Foundational Laws)

1. **Testing shows presence of defects, never proof of total absence.**
2. **Exhaustive testing is impossible:** Use **Risk-Based Testing** (financial, safety, security, reputational blast radius first) and formal input partitioning.
3. **Shift Left (Test Early):** Write unit & contract tests alongside functions from day one—defects caught in coding cost a fraction of production incidents.
4. **Defect Clustering (80/20 Rule):** Most bugs concentrate in a few complex, frequently changed, or AI-generated glue modules—focus heavier coverage there.
5. **Pesticide Paradox:** Re-running identical assertions forever stops catching new regressions; regularly refresh edge cases, fixtures, and adversarial probes.
6. **Context Drives Mix:** Medical/financial/ERP systems demand heavy automated regression, ACID concurrency tests, and security gating; marketing pages prioritize compatibility, CWV, and accessibility.
7. **Bug-Free != Useful:** Validate requirements and real user journeys (**Validation**: *"Are we building the right product?"*), not only internal implementation fidelity (**Verification**: *"Are we building the product right?"*).

---

## The 4-Dimensional Testing Matrix

Classify every QA activity across four axes so no dimension of quality is forgotten:

1. **Objective:**
   - **Functional (*Does it work?*):** Unit, Integration, System, Smoke/BVT, Sanity, Regression, User Acceptance Testing (UAT).
   - **Non-Functional (*How well does it work?*):** Performance (Load, Stress, Spike, Endurance, Volume), Security, Usability, Compatibility, Accessibility (`axe-core`/WCAG).
2. **Execution Method:** **Manual** (exploratory/session-based, usability, initial UAT) vs. **Automated** (CI unit/API/regression, smoke, load/stress, multi-browser checks).
3. **System Visibility:** **Black-Box** (I/O & specs only) · **White-Box** (branches/paths/code coverage) · **Grey-Box** (DB schema + architecture-informed tests, e.g., cross-service data consistency & IDOR checks).
4. **CI/CD Phase (The Practical Pyramid):**

| Pipeline Stage | Layer & Scope | Tools Highlighted | Cadence & Rule |
|---|---|---|---|
| **1. Local / Every Commit** | **Unit + Static + Type Check** (White-Box isolated logic, mocked I/O) | `Vitest` (JS/TS + types), `Jest`, `PHPUnit`, `xUnit` | Sub-second/fast feedback; mandatory on core business math & state rules |
| **2. Merge / PR Build** | **Integration + API + Smoke** (Module ↔ DB ↔ Service contracts) | `Supertest`, Laravel Testing, `WebApplicationFactory`, `Testcontainers`, `Postman` CI | Proves components wire together cleanly; verifies build stability (**Smoke**) |
| **3. Staging / Pre-Release** | **E2E (Narrow) + Non-Functional Gates** | `Playwright` (Chromium/Firefox/WebKit), `Cypress`, `Appium`, `axe-core`, `OWASP ZAP`/`Burp`/`CodeQL`, `k6`/`Locust`/`JMeter` | Restrict E2E strictly to critical journeys (login, order, pay); pair security scanner runs with manual business-logic checks + concurrency/load tests |
| **4. Post-Release Prod** | **Observability, Canary/Beta & Chaos** | Central logs/metrics/traces, synthetic monitors | Confirm real-user SLOs (`p95`, error rate, resource caps) hold under live traffic |

---

## Quick Risk Triage & Execution Order

When auditing or planning testing for a feature or repo:
1. Define **Risk & Test Plan**: List high-risk modules, Entry/Exit criteria, and **RTM** (Requirements → Test IDs).
2. Derive minimal high-yield test cases using **Equivalence Partitioning + Boundary Value Analysis** ([test-design-and-techniques.md](references/test-design-and-techniques.md))—plus negative auth/concurrency checks for money/stock/auth boundaries.
3. Enforce **Automation Discipline**: Wide unit base → targeted real-DB integration (`Testcontainers`/isolated test DB, never live prod) → narrow critical-path E2E (`Playwright` via **`e2e-agents`**: Planner → Generator → Guarded Healer + Google Drive Evidence Pack & Google Sheets QA Report) → automated regression in CI.
4. Track **Bug Lifecycle** (`Severity` = blast radius vs `Priority` = fix urgency) and run **5 Whys** RCA on any escaped production defect so a regression test locks it out permanently.
