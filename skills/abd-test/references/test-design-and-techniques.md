# Test Design Techniques, Planning & STLC Artifacts

Systematic ways to design fewer tests that find more bugs, plus planning & traceability templates.

---

## 1. Software Testing Life Cycle (STLC) & Entry/Exit Gates

| Phase | Core Activities | Exit Gate |
|---|---|---|
| **1. Requirements Analysis** | Identify testable acceptance criteria, ambiguity gaps & risk zones (**Static Testing**) | Testable reqs signed off; high-risk flows flagged |
| **2. Test Planning** | Author **Test Plan** (scope, features in/out, schedule, env/data strategy, tools, roles) | Strategy, env & synthetic test-data rules approved |
| **3. Test Design** | Derive test cases via Black/White-Box techniques; build **RTM** | 100% high-risk requirements mapped to Test IDs |
| **4. Environment Setup** | Provision isolated test DB/containers (`Testcontainers`/ephemeral fixtures — never live prod DB) | Smoke check confirms env healthy |
| **5. Test Execution** | Execute suites, log results, file defects, **Retest** fixes, run **Regression** | Zero unresolved Critical/Major blockers |
| **6. Test Closure** | Measure Coverage & Defect Removal Efficiency (DRE); archive lessons & update Regression bank | Release Exit Criteria met |

**Entry Criteria:** Requirements frozen, code built & unit-tested, isolated test environment + masked/synthetic test data ready.  
**Exit Criteria:** Target requirements & branch coverage reached, all critical journeys pass E2E & regression, `0` open Critical/High security or functional defects.

---

## 2. Black-Box Test Design Techniques (Specification-Driven)

Use these to test behavior cleanly without reading implementation lines—and avoid testing 1,000 redundant inputs:

1. **Equivalence Partitioning (EP):** Split inputs into valid and invalid classes assuming values inside one partition behave identically; test **one** representative per class (e.g., age `18–65` valid; `< 18`, `> 65`, non-numeric invalid).
2. **Boundary Value Analysis (BVA):** Defects cluster at off-by-one edges (`<` vs `<=`). Test exact boundaries: **`min - 1`, `min`, `min + 1`, `max - 1`, `max`, `max + 1`** (plus `0`, `-1`, empty string, `null`, max length + 1).
3. **Decision Table Testing:** Map multi-condition business rules (e.g., *User Tier × Coupon Active × Cart Minimum*) into a truth table where every unique rule combination becomes a test case—catches missed `AND`/`OR` branches in pricing/permissions.
4. **State Transition Testing:** Diagram legal vs illegal states (e.g., Order: `Draft → Pending → Paid → Shipped → Refunded`; Batch: `Open → Closed → Cancelled`) and explicitly write **negative transition tests** trying forbidden jumps (`Paid → Draft`, `Closed → Edit`).
5. **Use-Case / Scenario Testing:** Walk end-to-end actor interactions covering main flow + alternate/exception paths.
6. **Error Guessing & Exploratory (Session-Based):** Time-boxed (e.g., 45–60 min) unscripted hunting guided by experience: duplicate clicks (`x2`), browser Back button mid-payment, huge strings, zero-qty lines, RTL/Unicode edge strings.

---

## 3. White-Box Test Design Techniques (Code-Driven)

Use internal knowledge of code paths to guarantee dead logic or unguarded error branches aren't lurking:

1. **Statement Coverage:** Every executable line runs at least once (baseline only—misses skipped `else` branches!).
2. **Branch / Decision Coverage:** Every `if`, `else`, `switch`, `catch`, and ternary evaluates both `true` and `false`.
3. **Path Coverage:** Independent combinations through complex conditionals.
4. **Loop Testing:** Always exercise loops at **`0` iterations** (empty collection), **`1` iteration**, and **`multiple` (`N`) iterations** (plus max cap).
5. **Cyclomatic Complexity Check:** Count independent decision points (`V(G)`). High cyclomatic complexity signals functions that must be split or covered heavily because AI-generated nested branches hide edge bugs.

---

## 4. Test Documentation Templates & Data Safety

### Minimal Test Case Schema
- **`Test ID` & Title:** Clear requirement mapping
- **`Preconditions`:** Auth role, DB state, config flags
- **`Steps` & `Test Data`:** Reproducible inputs (boundary values, negative inputs)
- **`Expected Result` vs `Actual Result`:** Exact status codes, DB mutations, UI state
- **`Status`:** `Pass | Fail | Blocked` + linked Defect ID

### Requirements Traceability Matrix (RTM)
Track **`Requirement ID → Design/ADR Ref → Test Case IDs → Automated Spec Path → Latest Status`** so no shipped feature or fixed bug lacks an owning automated check.

### Test Data Management
- Use **synthetic fixtures** or **masked/anonymized copies**—never restore unmasked customer PII or point local/CI runners at production databases.
- Reset/isolate per-test transactions cleanly so tests are deterministic and order-independent.
