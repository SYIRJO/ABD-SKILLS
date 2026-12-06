# QA Governance, Triage, Terminology & Metrics

Shared QA vocabulary, defect lifecycle rules, root-cause workflows, and effectiveness metrics.

---

## 1. Critical Distinctions (Use Precise Terms)

| Pair | Difference |
|---|---|
| **Verification vs. Validation** | **Verification** (*Are we building the product right?*): static spec/code reviews, linters, unit checks. **Validation** (*Are we building the right product?*): UAT, E2E against real business needs. |
| **Testing vs. Debugging** | **Testing** detects failures/defects across behaviors; **Debugging** reproduces, isolates root cause in code, fixes it, and re-verifies. |
| **QA vs. QC** | **QA** (preventive process: standards, TDD, CI gates, checklists); **QC** (detective verification: executing tests, finding bugs in builds). |
| **Smoke vs. Sanity vs. Regression vs. Retest** | **Smoke (BVT):** fast build health check (boots, login, main routes). **Sanity:** narrow check that a specific recent change/fix makes sense. **Retest:** verify the exact failed test case now passes. **Regression:** re-run wider automated suite ensuring unrelated flows weren't broken. |
| **Error vs. Fault vs. Defect vs. Failure** | Human **Error** (mistake coding) creates a **Fault/Defect/Bug** in code/spec, which triggers an observable **Failure** when executed. |
| **Alpha vs. Beta** | **Alpha:** internal team testing before external exposure. **Beta:** real users in real environments prior to full rollout. |
| **Test Strategy vs. Test Plan** | **Strategy:** org-wide methodology, tools, risk standards. **Plan:** project/release-specific scope, schedule, deliverables, owners, entry/exit criteria. |

---

## 2. Bug Management: Lifecycle, Severity vs. Priority

### Lifecycle States
`New` → `Assigned` → `Open / In Progress` → `Fixed` → `Verified` *(by QA Retest)* → `Closed` *(or `Reopened` if verification fails or defect regresses)*.

### Severity (System Impact) vs. Priority (Fix Order)
Never conflate impact with urgency:
- **Severity:** `Critical` (crash, data loss, auth bypass, funds corruption) · `Major` (core feature unusable) · `Minor` (works with workaround) · `Trivial` (cosmetic typo).
- **Priority:** `High` (fix immediately / blocks release) · `Medium` (fix in current sprint) · `Low` (backlog when capacity allows).
- *Classic examples:* Typo in checkout brand logo = *Low Severity / High Priority*; crash only under an obsolete flag slated for removal = *Critical Severity / Low Priority*.

---

## 3. Root Cause Analysis (RCA) & Escaped Defects

Whenever a bug escapes to staging/prod, never stop at a surface symptom patch:
1. **5 Whys:** Ask *"why?"* iteratively until the missing invariant, test gap, or process flaw is exposed (e.g., *"Why oversold?" → "Check-then-act outside lock" → "Why uncaught?" → "No parallel x50 concurrency integration test in CI"*).
2. **Fishbone (Ishikawa) / Pareto:** Group systemic defect clusters across *Code*, *Data*, *Env*, *Specs*, and *Test Gap* to attack the 20% root causes producing 80% of incidents.
3. **Permanent Guardrail:** Every fixed bug gets an automated regression test reproducing the exact failure mode *before* closing.

---

## 4. Test Metrics & Tracking

- **Effectiveness:** **Defect Removal Efficiency (DRE)** (`% caught pre-release`), **Requirements Coverage** (`% reqs mapped in RTM`), **Branch/Statement Coverage**, **Defect Density** (`bugs per module` to spot 80/20 clusters).
- **Efficiency:** **Test Execution Time** (keep fast CI commit runs under minutes), **Automation Coverage**, **Flakiness Rate** (quarantine or stabilize brittle UI E2E selectors immediately).
- **Management & Defect Tracking:** Track work items & runs cleanly (`GitHub Issues`/`Actions`, `JIRA`, `Azure DevOps`, `TestRail`/`Zephyr`).
