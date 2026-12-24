# Playwright E2E Test Agents & Google Sheets Reporting

Run real, end-to-end (E2E) browser tests with **Playwright's three official Test Agents** (`playwright-test-planner`, `playwright-test-generator`, `playwright-test-healer`) without external workflow orchestrators (such as n8n), and publish structured test plans and execution results to **Google Sheets**.

---

## 1. The Three Official Playwright Agents (Strict Role Separation)

Playwright (`v1.56+`) ships native Test Agents initialized directly inside any project repository:

| Phase | Agent Name | Responsibility | Primary Artifact |
|---|---|---|---|
| **1. Plan** | `playwright-test-planner` | Explores the live app from the seed test and writes independent, structured test scenarios | `specs/<flow>.md` |
| **2. Generate / Execute** | `playwright-test-generator` | Walks each approved scenario in a real browser and generates executable Playwright tests | `tests/<group>/<scenario>.spec.ts` |
| **3. Heal** | `playwright-test-healer` | Investigates failing tests and repairs **test-side** selector/wait issues under strict guardrails | Patched `tests/<group>/<scenario>.spec.ts` |

### Core Discipline Rules
- **Respect role boundaries:** Do not mix planning, authoring, and healing in one unstructured pass. Let each phase produce and verify its own artifact.
- **Native agents first:** When working in a supported loop (`claude`, `vscode`, `opencode`, `codex`), initialize and delegate to the official Playwright agents. Never imitate a missing native agent when setup can be run.
- **Harness fallback:** In environments where the `playwright-test` MCP loop is not loaded, preserve the exact same **3-phase contract (Planner -> Generator -> Guarded Healer)** using isolated subagents or sequential phases, and always execute real tests via `npx playwright test`.

---

## 2. One-Time Project Setup

1. Verify **Node.js 20+** (`node --version`) inside the target project directory.
2. Initialize Playwright if absent:
   ```bash
   npm init -y # only if package.json is missing
   npm install -D @playwright/test
   npx playwright install chromium
   ```
3. Create `playwright.config.ts` (before initializing agents so the seed test lands in the right folder) with:
   - `testDir: './tests'`
   - `use.baseURL` set to the target app URL (or `process.env.BASE_URL`)
   - JSON & HTML reporters enabled so results can be synced to Google Sheets:
     ```ts
     reporter: [
       ['list'],
       ['html', { open: 'never' }],
       ['json', { outputFile: 'reports/playwright-results.json' }],
     ]
     ```
4. Initialize the official Playwright agents for your client loop:
   ```bash
   npx playwright init-agents --loop=claude   # or: vscode, opencode, codex
   ```
   This scaffolds the three agent definitions, `.mcp.json` (`playwright-test` MCP server), and `tests/seed.spec.ts`.
5. Ensure `tests/seed.spec.ts` navigates to the app entry point (`await page.goto('/');`) and performs any safe shared setup (e.g., loading auth state from env vars).
6. If the agents and `.mcp.json` were just created in a client that loads MCP servers only on startup, restart the client in the same project directory and approve the `playwright-test` server before running Step 1.

---

## 3. Pre-Test Safety & Scope Gate

Before running Planner, confirm only what is missing:
- **Target URL & Authorization:** Confirm the URL and that the user is authorized to test it.
- **Focused Scope:** Pick concrete critical flows (e.g., login, checkout, CRUD workflow) rather than "test everything".
- **Requirements / Expected Behavior:** Capture what *should* happen. Without requirements, expected results are guesses based on potentially buggy UI.

### Mandatory Safety Boundaries
- **No destructive live actions:** On production/live sites, never place real orders, process payments, send real emails/SMS/messages, or delete real data.
- **Never bypass bot protection:** Never attempt to solve or bypass CAPTCHAs, Turnstile, or anti-bot gates—stop and mark the scenario **`Blocked`**.
- **Zero hardcoded secrets:** Keep credentials, tokens, and API keys strictly in environment variables (`process.env.*`), never in `specs/`, `tests/`, chat logs, or Google Sheets.

---

## 4. Three-Phase Execution Workflow

### Step 1 — Plan (`playwright-test-planner`)
- Invoke `playwright-test-planner` with: target URL, flow goal, stated requirements, `tests/seed.spec.ts`, and output path (e.g., `specs/<flow>.md`).
- Request **3 to 5 independent scenarios** per flow (unless the user requests more), including **at least one negative / rejection scenario** (invalid input, unauthorized access, boundary failure).
- Review the generated plan and present a concise scenario summary to the user. Explicitly flag any expected result inferred only from observing the site rather than from requirements.
- **Approval Gate:** Wait for user approval of the plan before generating tests, unless the user explicitly requested a full unattended run.

### Step 2 — Generate & Run (`playwright-test-generator`)
- Invoke `playwright-test-generator` **once per approved scenario**, passing the exact scenario specification from `specs/<flow>.md`:
  ```xml
  <test-suite>group name without numbering</test-suite>
  <test-name>scenario name without numbering</test-name>
  <test-file>tests/group/scenario.spec.ts</test-file>
  <seed-file>tests/seed.spec.ts</seed-file>
  <body>exact steps and expected results from the plan</body>
  ```
- Audit each generated `.spec.ts` file: verify every planned step and every expected assertion is present. If anything is missing, send it back to the generator with the exact gap.
- Run the suite directly without AI:
  ```bash
  npx playwright test
  ```

### Step 3 — Triage & Guarded Heal (`playwright-test-healer`)
Run this step **only when a test fails**. First classify the failure:

| Failure Type | Example | Action |
|---|---|---|
| **Test defect** | Renamed button/label, brittle selector, missing wait | Invoke `playwright-test-healer` |
| **Application bug** | Total shows `90` when requirement specifies `100`; HTTP `500` | **Do NOT heal.** Log as a bug (`Failed`) |
| **Environment / Blocked** | Site down, broken staging auth, CAPTCHA/WAF block | **Do NOT heal.** Log as `Blocked` |
| **Ambiguous** | Requirement unclear on expected behavior | Ask the user before touching the test |

#### Strict Healer Guardrails (Mandatory)
1. **Snapshot first:** Save a copy of the failing `.spec.ts` file before healing so you can diff it afterward.
2. **Constrained instruction:** Invoke `playwright-test-healer` on the single failing file with these exact constraints:
   > Repair only how the test locates elements and waits for state. Do NOT change expected business values, do NOT remove or weaken assertions, do NOT delete or skip tests, do NOT use `test.fixme`, and do NOT edit any file outside this test file. If the application itself behaves wrongly, stop and report it.
3. **Post-heal diff audit:** Compare the healed file against the backup. If any assertion was removed, weakened, skipped, or altered to match broken behavior, **restore the backup immediately** and report the failure honestly.
4. **Re-run & retry cap:** Re-run `npx playwright test <file>`. Stop after **2 failed repair attempts** and report the diagnosis.

---

## 5. Google Sheets QA Report (Plan + Results Ledger)

Store both the **required test cases** (from `specs/*.md`) and the **latest execution results** (from `reports/playwright-results.json` + triage/healer notes) in a structured Google Sheets workbook so stakeholders have a living QA record.

### Standard 3-Tab Workbook Schema

#### Tab 1: `Summary`
Single-row-per-run or KPI header block tracking:
`Run ID` | `Date/Time` | `Project` | `Environment / Base URL` | `Branch / Commit` | `Total Planned` | `Passed` | `Healed & Passed` | `Failed (App Bug)` | `Blocked` | `Not Tested` | `Pass Rate %` | `Overall Verdict`

#### Tab 2: `Test Cases & Results`
One row per planned scenario (Requirements Traceability Matrix + live status):

| Column | Purpose |
|---|---|
| `Test ID` | Stable ID (e.g., `E2E-AUTH-01`) |
| `Suite / Flow` | Feature group from `specs/*.md` |
| `Scenario Name` | Concise scenario title |
| `Type` | `Positive` / `Negative` / `Boundary` / `Security` |
| `Requirement Source` | `Requirement` vs `Observed UI` (flags unconfirmed assumptions) |
| `Steps Summary` | Short human-readable steps |
| `Expected Result` | Exact expected outcome from approved plan |
| `Actual Result` | Observed result from latest `npx playwright test` run |
| `Status` | `Passed` · `Healed & Passed` · `Failed` · `Blocked` · `Not Tested` |
| `Spec File` | Relative path (e.g., `tests/auth/login.spec.ts`) |
| `Healer Action` | `None` or exact selector/wait change made by healer |
| `Duration (ms)` | Execution time from Playwright JSON report |
| `Executed At` | ISO timestamp of the latest verified run |

#### Tab 3: `Defects & Untested`
Tracks every application bug and uncovered scope so nothing is hidden:
`Bug / Gap ID` | `Test ID` | `Category` (`App Bug` / `Blocked` / `Untested Scope`) | `Severity` | `Priority` | `Steps to Reproduce` | `Expected` | `Actual` | `Evidence / Trace Path` | `Owner / Next Action`

### Syncing Results to Google Sheets (No n8n Required)

Choose the cleanest available channel in the environment:

1. **Direct Agent CLI / Plugin (`gsheets` skill or Google Sheets MCP — Preferred):**
   - If the user provides an existing spreadsheet URL/ID, append or update the three tabs (`Summary`, `Test Cases & Results`, `Defects & Untested`).
   - If no spreadsheet exists yet, create a new spreadsheet named `<Project> — E2E QA Report`, populate the three tabs with header formatting, and return the link.
   - **Safety rules:** Never clear or delete existing sheets/rows without explicit user confirmation; never share the spreadsheet publicly or broadly unless explicitly asked; never write credentials or PII into cells.
2. **CSV Export + Import Fallback (Always Available):**
   - Generate UTF-8 (with BOM for Arabic/Unicode compatibility) CSV files in `reports/sheets/`:
     - `reports/sheets/summary.csv`
     - `reports/sheets/test-cases-results.csv`
     - `reports/sheets/defects-untested.csv`
   - Import directly via `gsheets` CLI, Google Sheets UI, or a lightweight CI script using the Google Sheets API (`googleapis` with a Service Account stored in CI secrets).

---

## 6. Honest Delivery Report Contract

Every Playwright E2E run ends with a concise, evidence-backed summary (in the user's language) plus the Google Sheets link (or exported CSV paths if Sheets auth was unavailable):

| Test | Status | Note |
|---|---|---|
| `<scenario>` | `Passed` / `Healed & Passed` / `Failed` / `Blocked` / `Not Tested` | One-sentence factual outcome |

Follow the table with:
1. **Google Sheet Link** (or local `reports/sheets/*.csv` paths if offline/unauthenticated).
2. **Bugs Found in the App** (steps, expected, actual).
3. **Healer Changes** (exact selector/wait repairs made and verified).
4. **Not Tested / Blocked Scope** (explicitly listed—never hidden).

**Hard Truth Rule:** Mark a test `Passed` **only** if you observed it pass in the final `npx playwright test` run. Passing E2E tests prove only the covered flows—never claim the entire application is bug-free.
