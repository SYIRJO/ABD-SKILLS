# Playwright E2E Test Agents, Visual Evidence & Google Drive/Sheets Reporting

Run real, end-to-end (E2E) browser tests with **Playwright's three official Test Agents** (`playwright-test-planner`, `playwright-test-generator`, `playwright-test-healer`) without external workflow orchestrators (such as n8n), capture full visual test evidence (screenshots, traces, videos, HTML report), archive each run in **Google Drive** under the project name and test date, and log structured test plans and results in **Google Sheets**.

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

## 2. One-Time Project Setup (with Visual Evidence Capture)

1. Verify **Node.js 20+** (`node --version`) inside the target project directory.
2. Initialize Playwright if absent:
   ```bash
   npm init -y # only if package.json is missing
   npm install -D @playwright/test
   npx playwright install chromium
   ```
3. Create `playwright.config.ts` (before initializing agents so the seed test lands in the right folder) with full evidence capture and structured reporters enabled:
   ```ts
   import { defineConfig } from '@playwright/test';

   export default defineConfig({
     testDir: './tests',
     outputDir: 'reports/test-results',
     use: {
       baseURL: process.env.BASE_URL || 'http://localhost:3000',
       screenshot: 'on',              // capture screenshot for every test
       trace: 'retain-on-failure',    // interactive DOM + network + console trace (use 'on' for full audits)
       video: 'retain-on-failure',    // browser video recording on failure (use 'on' for full audits)
     },
     reporter: [
       ['list'],
       ['html', { outputFolder: 'reports/playwright-report', open: 'never' }],
       ['json', { outputFile: 'reports/playwright-results.json' }],
     ],
   });
   ```
   For key milestone proof inside tests (e.g., before/after checkout or form submission), attach full-page screenshots via `await testInfo.attach('milestone-name', { body: await page.screenshot({ fullPage: true }), contentType: 'image/png' })`.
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
- **Zero hardcoded secrets:** Keep credentials, tokens, and API keys strictly in environment variables (`process.env.*`), never in `specs/`, `tests/`, screenshots, traces, Drive uploads, or Google Sheets.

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

## 5. Visual Evidence Pack & Google Drive Archiving

Every verified run produces a self-contained evidence bundle so QA results are auditable—not just pass/fail text.

### Local Evidence Bundle Layout
Package each run under `reports/evidence/<ProjectName>_<YYYY-MM-DD>/` (append `_<HH-mm>` if multiple runs happen on the same day):
- `screenshots/` — per-scenario milestone & final/failure PNG screenshots
- `videos/` — `.webm` browser recordings (at minimum for failures, or all tests on audit runs)
- `traces/` — Playwright `.zip` trace files (openable via `npx playwright show-trace <file>`)
- `playwright-report/` (or `playwright-report.zip`) — self-contained interactive HTML report
- `playwright-results.json` — raw structured execution results
- `QA-Report_<ProjectName>_<YYYY-MM-DD>.md` — concise executive summary documenting scope, pass/fail table, defects, healer edits, and artifact index

### Storing Reports in Google Drive (Project Name + Test Date)
Upload the evidence pack and link the Google Sheet inside a dedicated dated Google Drive folder:

- **Folder Naming Convention:** `<ProjectName> - <YYYY-MM-DD>` (e.g., `AcmeApp - 2026-05-10`; or `AcmeApp - 2026-05-10_14-30` for multiple runs on the same day).
- **Spreadsheet Naming Convention:** `<ProjectName> — E2E QA Report (<YYYY-MM-DD>)` stored inside (or linked from) that Drive folder.
- **Upload Channel (No n8n Required):**
  1. **Preferred — `gdrive` CLI / skill or Google Drive MCP:** Create the `<ProjectName> - <YYYY-MM-DD>` folder (optionally under a parent `QA Reports` folder if the user specifies one), upload `screenshots/`, `videos/`, `traces/`, `playwright-report.zip`, `playwright-results.json`, and `QA-Report_<ProjectName>_<YYYY-MM-DD>.md`, and capture the shareable/direct Drive URLs to paste into the Google Sheet.
  2. **Offline / Unauthenticated Fallback:** Keep the full bundle locally under `reports/evidence/<ProjectName>_<YYYY-MM-DD>/` and report the exact local paths.
- **Privacy Guardrail:** Never set Google Drive folder permissions to public / "anyone with the link" unless the user explicitly instructs it. Never upload secrets, cookies, or unredacted sensitive PII.

---

## 6. Google Sheets QA Report (Plan + Results + Evidence Ledger)

Store the **required test cases** (`specs/*.md`), **latest execution results** (`reports/playwright-results.json`), and **Google Drive evidence links** in a structured 3-tab Google Sheets workbook:

### Tab 1: `Summary`
`Run ID` | `Date/Time` | `Project` | `Environment / Base URL` | `Branch / Commit` | `Total Planned` | `Passed` | `Healed & Passed` | `Failed (App Bug)` | `Blocked` | `Not Tested` | `Pass Rate %` | `Drive Evidence Folder` | `Overall Verdict`

### Tab 2: `Test Cases & Results`
One row per planned scenario (Requirements Traceability Matrix + live status + visual proof):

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
| `Evidence Link (Screenshot / Video / Trace)` | Google Drive URL (or local path) to screenshot, video, or trace |
| `Duration (ms)` | Execution time from Playwright JSON report |
| `Executed At` | ISO timestamp of the latest verified run |

### Tab 3: `Defects & Untested`
`Bug / Gap ID` | `Test ID` | `Category` (`App Bug` / `Blocked` / `Untested Scope`) | `Severity` | `Priority` | `Steps to Reproduce` | `Expected` | `Actual` | `Evidence / Trace Link` | `Owner / Next Action`

### Syncing Results to Google Sheets (No n8n Required)
1. **Preferred — `gsheets` CLI / skill or Google Sheets MCP:** Create `<ProjectName> — E2E QA Report (<YYYY-MM-DD>)` (or update the user's existing spreadsheet ID) with the three tabs, link the Google Drive evidence folder and per-test artifact URLs, and return the link. Never clear/delete existing tabs or share publicly without explicit user approval.
2. **CSV Fallback (Always Available):** Export UTF-8 (with BOM for Arabic/Unicode compatibility) CSV files into `reports/evidence/<ProjectName>_<YYYY-MM-DD>/sheets/` (`summary.csv`, `test-cases-results.csv`, `defects-untested.csv`) for direct import or CI upload via Google Sheets API.

---

## 7. Honest Delivery Report Contract

Every Playwright E2E run ends with a concise, evidence-backed summary (in the user's language):

| Test | Status | Note |
|---|---|---|
| `<scenario>` | `Passed` / `Healed & Passed` / `Failed` / `Blocked` / `Not Tested` | One-sentence factual outcome |

Follow the table with:
1. **Google Drive Evidence Folder Link** (`<ProjectName> - <YYYY-MM-DD>`) — containing screenshots, HTML report, traces, videos, and summary (or local `reports/evidence/...` path if offline).
2. **Google Sheet Link** (`<ProjectName> — E2E QA Report (<YYYY-MM-DD>)`) — or exported CSV paths if offline.
3. **Bugs Found in the App** (steps, expected, actual, plus screenshot/trace link).
4. **Healer Changes** (exact selector/wait repairs made and verified).
5. **Not Tested / Blocked Scope** (explicitly listed—never hidden).

**Hard Truth Rule:** Mark a test `Passed` **only** if you observed it pass in the final `npx playwright test` run. Passing E2E tests prove only the covered flows—never claim the entire application is bug-free.
